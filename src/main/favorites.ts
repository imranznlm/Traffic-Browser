import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { FavoriteEntry } from '@shared/types'

interface StoredFavorite {
  id: string
  name: string
  url: string
  color: string
}

const DEFAULT_FAVORITES: StoredFavorite[] = [
  { id: 'google', name: 'Google', url: 'https://www.google.com', color: 'linear-gradient(160deg, #5a9bff, #1a73e8)' },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com', color: 'linear-gradient(160deg, #ff4d5e, #e01e37)' },
  { id: 'gmail', name: 'Gmail', url: 'https://mail.google.com', color: 'linear-gradient(160deg, #ff7a6b, #d93025)' },
  { id: 'github', name: 'GitHub', url: 'https://github.com', color: 'linear-gradient(160deg, #4b5563, #1f2937)' },
  { id: 'wikipedia', name: 'Wikipedia', url: 'https://www.wikipedia.org', color: 'linear-gradient(160deg, #8a8f98, #54595d)' },
  { id: 'reddit', name: 'Reddit', url: 'https://www.reddit.com', color: 'linear-gradient(160deg, #ff7a3d, #ff4500)' },
  { id: 'x', name: 'X', url: 'https://x.com', color: 'linear-gradient(160deg, #3a3a3c, #111111)' },
  { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com', color: 'linear-gradient(160deg, #ff8d6b, #de5833)' },
  { id: 'amazon', name: 'Amazon', url: 'https://www.amazon.com', color: 'linear-gradient(160deg, #ffbe4d, #f59e0b)' },
  { id: 'netflix', name: 'Netflix', url: 'https://www.netflix.com', color: 'linear-gradient(160deg, #ff4a4a, #d90429)' }
]

const TILE_PALETTE = [
  'linear-gradient(160deg, #5a9bff, #1a73e8)',
  'linear-gradient(160deg, #ff4d5e, #e01e37)',
  'linear-gradient(160deg, #ff8d6b, #de5833)',
  'linear-gradient(160deg, #4ade80, #15803d)',
  'linear-gradient(160deg, #a78bfa, #6d28d9)',
  'linear-gradient(160deg, #f472b6, #be185d)',
  'linear-gradient(160deg, #38bdf8, #0369a1)',
  'linear-gradient(160deg, #fbbf24, #b45309)',
  'linear-gradient(160deg, #8a8f98, #54595d)',
  'linear-gradient(160deg, #4b5563, #1f2937)'
]

const MAX_FAVORITES = 60
const MAX_NAME_LENGTH = 60
const MAX_URL_LENGTH = 2048

function normalizeUrl(raw: string): string | null {
  let input = raw.trim()
  if (!input) return null
  if (!/^[a-z][a-z0-9+.-]*:/i.test(input)) {
    // Bare hosts like "example.com" or "localhost:3000" get https.
    input = input.startsWith('http://') ? input : `https://${input.replace(/^\/+/, '')}`
  }
  try {
    const parsed = new URL(input)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!parsed.hostname) return null
    return parsed.toString()
  } catch {
    return null
  }
}

function defaultName(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '')
    return host || url
  } catch {
    return url
  }
}

function pickColor(url: string): string {
  let hash = 0
  for (let i = 0; i < url.length; i += 1) hash = (hash * 31 + url.charCodeAt(i)) >>> 0
  return TILE_PALETTE[hash % TILE_PALETTE.length]
}

class FavoriteStore {
  private favorites: StoredFavorite[] | null = null

  private get file(): string {
    return join(app.getPath('userData'), 'favorites.json')
  }

  private load(): StoredFavorite[] {
    if (this.favorites) return this.favorites
    try {
      if (existsSync(this.file)) {
        const parsed: unknown = JSON.parse(readFileSync(this.file, 'utf-8'))
        const list = (parsed as { favorites?: unknown })?.favorites
        if (Array.isArray(list)) {
          const clean: StoredFavorite[] = []
          for (const item of list) {
            if (!item || typeof item !== 'object') continue
            const entry = item as Partial<StoredFavorite>
            if (typeof entry.id !== 'string' || typeof entry.url !== 'string') continue
            clean.push({
              id: entry.id,
              name: typeof entry.name === 'string' && entry.name ? entry.name : defaultName(entry.url),
              url: entry.url,
              color: typeof entry.color === 'string' && entry.color ? entry.color : pickColor(entry.url)
            })
          }
          this.favorites = clean
          return clean
        }
      }
    } catch {
      // fall through to defaults
    }
    this.favorites = DEFAULT_FAVORITES.map((entry) => ({ ...entry }))
    return this.favorites
  }

  private persist(): void {
    if (!this.favorites) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(this.file, JSON.stringify({ favorites: this.favorites }, null, 2), 'utf-8')
    } catch (error) {
      console.error('[traffic] failed to save favorites.json:', error)
    }
  }

  list(): FavoriteEntry[] {
    return this.load().map((entry) => ({ ...entry }))
  }

  add(rawName: string, rawUrl: string): { ok: true; favorite: FavoriteEntry; favorites: FavoriteEntry[] } | { ok: false; error: string; favorites: FavoriteEntry[] } {
    const url = normalizeUrl(String(rawUrl ?? ''))
    if (!url) return { ok: false, error: 'Enter a valid website address, for example example.com', favorites: this.list() }
    if (url.length > MAX_URL_LENGTH) return { ok: false, error: 'That address is too long', favorites: this.list() }

    const favorites = this.load()
    if (favorites.length >= MAX_FAVORITES) {
      return { ok: false, error: `You can keep up to ${MAX_FAVORITES} favorites`, favorites: this.list() }
    }
    const existing = favorites.find((entry) => entry.url === url)
    if (existing) return { ok: false, error: `${existing.name} is already in your favorites`, favorites: this.list() }

    const name = String(rawName ?? '').trim().slice(0, MAX_NAME_LENGTH) || defaultName(url)
    const favorite: StoredFavorite = { id: randomUUID(), name, url, color: pickColor(url) }
    favorites.push(favorite)
    this.persist()
    return { ok: true, favorite: { ...favorite }, favorites: this.list() }
  }

  remove(id: string): FavoriteEntry[] {
    const favorites = this.load()
    const next = favorites.filter((entry) => entry.id !== String(id ?? ''))
    if (next.length !== favorites.length) {
      this.favorites = next
      this.persist()
    }
    return this.list()
  }
}

export const favoriteStore = new FavoriteStore()
