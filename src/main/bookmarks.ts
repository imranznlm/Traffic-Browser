import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { BookmarkEntry } from '@shared/types'

export class BookmarkStore {
  private entries: BookmarkEntry[] = []
  private saveTimer: NodeJS.Timeout | null = null

  constructor() {
    this.load()
  }

  private file(): string {
    return join(app.getPath('userData'), 'bookmarks.json')
  }

  private load(): void {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.file(), 'utf-8'))
      if (!Array.isArray(parsed)) return
      this.entries = parsed.filter(
        (entry): entry is BookmarkEntry =>
          !!entry &&
          typeof entry === 'object' &&
          typeof (entry as BookmarkEntry).id === 'string' &&
          typeof (entry as BookmarkEntry).url === 'string' &&
          typeof (entry as BookmarkEntry).title === 'string' &&
          typeof (entry as BookmarkEntry).addedAt === 'number'
      )
    } catch {
      this.entries = []
    }
  }

  list(): BookmarkEntry[] {
    return this.entries.map((entry) => ({ ...entry }))
  }

  findByUrl(url: string): BookmarkEntry | undefined {
    return this.entries.find((entry) => entry.url === url)
  }

  isBookmarked(url: string): boolean {
    return !!this.findByUrl(url)
  }

  /** Adds the bookmark, or removes it if the URL is already saved. Returns the new bookmarked state. */
  toggle(url: string, title: string): boolean {
    if (!/^https?:\/\//i.test(url)) return false
    const existing = this.findByUrl(url)
    if (existing) {
      this.entries = this.entries.filter((entry) => entry.id !== existing.id)
      this.scheduleSave()
      return false
    }
    this.entries.unshift({
      id: randomUUID(),
      url,
      title: (title || hostnameOf(url) || url).trim(),
      addedAt: Date.now()
    })
    this.scheduleSave()
    return true
  }

  remove(id: string): void {
    const next = this.entries.filter((entry) => entry.id !== id)
    if (next.length === this.entries.length) return
    this.entries = next
    this.scheduleSave()
  }

  private scheduleSave(): void {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flush()
    }, 250)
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
      console.error('[traffic] could not save bookmarks:', error)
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
