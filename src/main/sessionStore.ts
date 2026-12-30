import { app } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export interface SavedTab {
  url: string
  title: string
  groupId?: string
  groupName?: string
  groupColor?: string
}

export interface SavedSession {
  tabs: SavedTab[]
  activeIndex: number
  savedAt: number
}

function sessionFile(): string {
  return join(app.getPath('userData'), 'session.json')
}

export function loadSession(): SavedSession | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(sessionFile(), 'utf-8'))
    if (!parsed || typeof parsed !== 'object') return null
    const candidate = parsed as Partial<SavedSession>
    if (!Array.isArray(candidate.tabs)) return null
    const tabs = candidate.tabs.filter(
      (tab): tab is SavedTab =>
        !!tab &&
        typeof tab === 'object' &&
        typeof (tab as SavedTab).url === 'string' &&
        /^https?:\/\//i.test((tab as SavedTab).url)
    )
    if (tabs.length === 0) return null
    const activeIndex =
      typeof candidate.activeIndex === 'number' && candidate.activeIndex >= 0 && candidate.activeIndex < tabs.length
        ? Math.floor(candidate.activeIndex)
        : 0
    return { tabs, activeIndex, savedAt: typeof candidate.savedAt === 'number' ? candidate.savedAt : 0 }
  } catch {
    return null
  }
}

export function saveSession(session: SavedSession): void {
  try {
    mkdirSync(dirname(sessionFile()), { recursive: true })
    writeFileSync(sessionFile(), JSON.stringify(session), 'utf-8')
  } catch (error) {
    console.error('[traffic] could not save session:', error)
  }
}
