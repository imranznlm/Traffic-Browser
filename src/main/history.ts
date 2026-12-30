import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { HistoryEntry } from '@shared/types'

const MAX_ENTRIES = 3000
const MERGE_WINDOW_MS = 5 * 60 * 1000

/** Persistent browsing history. Never receives private-tab visits (caller filters those). */
export class HistoryStore {
  private entries: HistoryEntry[] = []
  private saveTimer: NodeJS.Timeout | null = null

  constructor() {
    this.load()
  }

  private file(): string {
    return join(app.getPath('userData'), 'history.json')
  }

  private load(): void {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.file(), 'utf-8'))
      if (!Array.isArray(parsed)) return
      this.entries = parsed.filter(
        (entry): entry is HistoryEntry =>
          !!entry &&
          typeof entry === 'object' &&
          typeof (entry as HistoryEntry).id === 'string' &&
          typeof (entry as HistoryEntry).url === 'string' &&
          typeof (entry as HistoryEntry).title === 'string' &&
          typeof (entry as HistoryEntry).visitedAt === 'number' &&
          /^https?:\/\//i.test((entry as HistoryEntry).url)
      )
    } catch {
      this.entries = []
    }
  }

  add(url: string, title: string): void {
    if (!/^https?:\/\//i.test(url)) return
    const cleanTitle = (title || hostnameOf(url) || url).trim()
    const now = Date.now()

    const recent = this.entries[0]
    if (recent && recent.url === url && now - recent.visitedAt < MERGE_WINDOW_MS) {
      recent.visitedAt = now
      recent.title = cleanTitle
      this.scheduleSave()
      return
    }

    const existing = this.entries.findIndex((entry) => entry.url === url)
    if (existing >= 0) this.entries.splice(existing, 1)
    this.entries.unshift({ id: randomUUID(), url, title: cleanTitle, visitedAt: now })
    if (this.entries.length > MAX_ENTRIES) this.entries.length = MAX_ENTRIES
    this.scheduleSave()
  }

  updateTitle(url: string, title: string): void {
    if (!title) return
    const entry = this.entries.find((item) => item.url === url)
    if (entry && entry.title !== title) {
      entry.title = title
      this.scheduleSave()
    }
  }

  list(): HistoryEntry[] {
    return this.entries.map((entry) => ({ ...entry }))
  }

  remove(id: string): void {
    const index = this.entries.findIndex((entry) => entry.id === id)
    if (index < 0) return
    this.entries.splice(index, 1)
    this.scheduleSave()
  }

  clear(): void {
    this.entries = []
    this.scheduleSave()
  }

  private scheduleSave(): void {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flush()
    }, 400)
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    try {
      mkdirSync(dirname(this.file()), { recursive: true })
      writeFileSync(this.file(), JSON.stringify(this.entries), 'utf-8')
    } catch (error) {
      console.error('[traffic] could not save history:', error)
    }
  }
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}
