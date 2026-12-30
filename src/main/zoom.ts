import { app } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
const MIN = LEVELS[0]
const MAX = LEVELS[LEVELS.length - 1]

/** Per-site zoom levels, persisted across sessions. */
export class ZoomStore {
  private map: Record<string, number> = {}
  private saveTimer: NodeJS.Timeout | null = null

  constructor() {
    this.load()
  }

  private file(): string {
    return join(app.getPath('userData'), 'zoom.json')
  }

  private load(): void {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.file(), 'utf-8'))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [host, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof value === 'number' && Number.isFinite(value)) {
            this.map[host] = clamp(value)
          }
        }
      }
    } catch {
      this.map = {}
    }
  }

  get(host: string): number {
    return this.map[host] ?? 1
  }

  set(host: string, factor: number): void {
    if (!host) return
    const next = clamp(factor)
    if (Math.abs(next - 1) < 0.005) delete this.map[host]
    else this.map[host] = next
    this.scheduleSave()
  }

  reset(host: string): number {
    if (host && host in this.map) {
      delete this.map[host]
      this.scheduleSave()
    }
    return 1
  }

  step(host: string, current: number, direction: 1 | -1): number {
    let next: number
    if (direction > 0) {
      next = LEVELS.find((level) => level > current + 0.005) ?? MAX
    } else {
      next = [...LEVELS].reverse().find((level) => level < current - 0.005) ?? MIN
    }
    this.set(host, next)
    return next
  }

  private scheduleSave(): void {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flush()
    }, 300)
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    try {
      mkdirSync(dirname(this.file()), { recursive: true })
      writeFileSync(this.file(), JSON.stringify(this.map, null, 2), 'utf-8')
    } catch (error) {
      console.error('[traffic] could not save zoom levels:', error)
    }
  }
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(MAX, Math.max(MIN, Math.round(value * 100) / 100))
}
