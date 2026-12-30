import { app, BrowserWindow, session } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { WebAppEntry } from '@shared/types'

/**
 * Lightweight "install as web app" support: a site gets its own standalone
 * browser window (separate from the tabbed browser, using the same hardened
 * default session so blocking and cookie rules still apply).
 */
export class WebAppManager {
  private entries: WebAppEntry[] = []
  private readonly windows = new Map<string, BrowserWindow>()
  private saveTimer: NodeJS.Timeout | null = null

  constructor() {
    this.load()
  }

  private file(): string {
    return join(app.getPath('userData'), 'webapps.json')
  }

  private load(): void {
    try {
      if (!existsSync(this.file())) return
      const parsed = JSON.parse(readFileSync(this.file(), 'utf-8')) as unknown
      if (Array.isArray(parsed)) {
        this.entries = parsed.filter(
          (item): item is WebAppEntry =>
            !!item &&
            typeof item === 'object' &&
            typeof (item as WebAppEntry).id === 'string' &&
            typeof (item as WebAppEntry).url === 'string' &&
            typeof (item as WebAppEntry).name === 'string'
        )
      }
    } catch (error) {
      console.error('[traffic] could not load web apps:', error)
    }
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
      writeFileSync(this.file(), JSON.stringify(this.entries, null, 2), 'utf-8')
    } catch (error) {
      console.error('[traffic] could not save web apps:', error)
    }
  }

  list(): WebAppEntry[] {
    return this.entries.map((entry) => ({ ...entry }))
  }

  hasOpenWindows(): boolean {
    for (const win of this.windows.values()) {
      if (!win.isDestroyed()) return true
    }
    return false
  }

  /** Registers a new app. Existing apps for the same URL are reused. */
  install(url: string, name?: string): WebAppEntry | null {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return null
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const existing = this.entries.find((entry) => entry.url === parsed.toString())
    if (existing) {
      if (name && name !== existing.name) {
        existing.name = name
        this.scheduleSave()
      }
      return { ...existing }
    }
    const entry: WebAppEntry = {
      id: randomUUID(),
      name: (name && name.trim()) || parsed.hostname.replace(/^www\./, ''),
      url: parsed.toString(),
      createdAt: Date.now()
    }
    this.entries.unshift(entry)
    this.scheduleSave()
    return { ...entry }
  }

  remove(id: string): void {
    this.entries = this.entries.filter((entry) => entry.id !== id)
    const win = this.windows.get(id)
    if (win && !win.isDestroyed()) win.close()
    this.windows.delete(id)
    this.scheduleSave()
  }

  /** Opens the app window, or focuses it if it is already open. */
  open(id: string): boolean {
    const entry = this.entries.find((item) => item.id === id)
    if (!entry) return false
    const existing = this.windows.get(id)
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      return true
    }
    const win = new BrowserWindow({
      width: 1040,
      height: 780,
      minWidth: 480,
      minHeight: 360,
      show: false,
      title: entry.name,
      backgroundColor: '#ffffff',
      autoHideMenuBar: true,
      webPreferences: {
        session: session.defaultSession,
        preload: join(__dirname, '../preload/web.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true
      }
    })
    this.windows.set(id, win)
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) win.show()
    })
    win.on('closed', () => {
      if (this.windows.get(id) === win) this.windows.delete(id)
    })
    try {
      win.webContents.setWindowOpenHandler(({ url }) => {
        // Keep navigations inside the app window.
        if (/^https?:\/\//i.test(url) && !win.isDestroyed()) void win.loadURL(url)
        return { action: 'deny' }
      })
    } catch {
      // ignore
    }
    void win.loadURL(entry.url)
    return true
  }
}
