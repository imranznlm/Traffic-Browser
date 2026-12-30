import { app } from 'electron'
import type { Session } from 'electron'
import { ElectronBlocker } from '@ghostery/adblocker-electron'
import { existsSync, promises as fs, statSync } from 'node:fs'
import { join } from 'node:path'
import type { PrivacyState, SitePrivacyInfo } from '@shared/types'
import { getSettings, saveSettings } from './settings'

/** Filter lists: uBlock Origin filters + privacy, EasyList, EasyPrivacy, cookie banners and Peter Lowe's ad servers. */
const FILTER_LISTS = [
  'https://ublockorigin.github.io/uAssets/filters/filters.txt',
  'https://ublockorigin.github.io/uAssets/filters/privacy.txt',
  'https://ublockorigin.github.io/uAssets/filters/annoyances-cookies.txt',
  'https://easylist.to/easylist/easylist.txt',
  'https://easylist.to/easylist/easyprivacy.txt',
  'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt',
  'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext'
]

const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const NOTIFY_DELAY_MS = 120

interface TabCounters {
  count: number
  hosts: Map<string, number>
}

type UpdateReason = { wcId?: number }

export class PrivacyEngine {
  private engine: ElectronBlocker | null = null
  private ready = false
  private enabled: boolean
  private totalBlocked = 0
  private readonly counters = new Map<number, TabCounters>()
  private readonly dirty = new Set<number>()
  private notifyTimer: NodeJS.Timeout | null = null
  private loading: Promise<void> | null = null
  private readonly sessions: Session[] = []
  /** Extra sessions wired manually because Ghostery only supports one primary blocker context. */
  private readonly extraSessions = new Map<Session, { preloadScriptId: string | null }>()
  private onUpdate: (reason: UpdateReason) => void = () => {}

  constructor(session: Session) {
    this.enabled = getSettings().protectionEnabled
    this.sessions.push(session)
  }

  /** Registers another session (e.g. the in-memory private browsing session) for blocking. */
  addSession(session: Session): void {
    if (this.sessions.includes(session)) return
    this.sessions.push(session)
    const engine = this.engine
    if (engine && this.enabled) this.enableProtectionFor(session, engine)
  }

  private get primarySession(): Session {
    return this.sessions[0]
  }

  private enableProtectionFor(session: Session, engine: ElectronBlocker): void {
    try {
      if (session === this.primarySession) {
        if (!engine.isBlockingEnabled(session)) engine.enableBlockingInSession(session)
        return
      }
      // Ghostery registers its cosmetic-filter IPC handlers globally, so a second
      // `enableBlockingInSession` throws ("second handler"). Those handlers are
      // already live from the primary session; here we only add the per-session
      // preload script and network filters (which are what block ads/trackers).
      if (this.extraSessions.has(session)) return
      const state: { preloadScriptId: string | null } = { preloadScriptId: null }
      try {
        state.preloadScriptId = session.registerPreloadScript({
          type: 'frame',
          filePath: join(app.getAppPath(), 'node_modules', '@ghostery', 'adblocker-electron-preload', 'dist', 'index.cjs')
        })
      } catch (error) {
        console.error('[traffic] could not register cosmetic-filter preload on extra session:', error)
      }
      this.extraSessions.set(session, state)
      session.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (details, callback) =>
        engine.onHeadersReceived(details, callback)
      )
      session.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) =>
        engine.onBeforeRequest(details, callback)
      )
    } catch (error) {
      console.error('[traffic] could not enable protection on session:', error)
    }
  }

  private disableProtectionFor(session: Session, engine: ElectronBlocker): void {
    try {
      if (engine.isBlockingEnabled(session)) {
        engine.disableBlockingInSession(session)
        return
      }
      const state = this.extraSessions.get(session)
      if (!state) return
      session.webRequest.onHeadersReceived(null)
      session.webRequest.onBeforeRequest(null)
      if (state.preloadScriptId) {
        try {
          session.unregisterPreloadScript(state.preloadScriptId)
        } catch {
          // preload already gone
        }
      }
      this.extraSessions.delete(session)
    } catch (error) {
      console.error('[traffic] could not disable protection on session:', error)
    }
  }

  setUpdateHandler(handler: (reason: UpdateReason) => void): void {
    this.onUpdate = handler
  }

  async init(): Promise<void> {
    if (this.loading) return this.loading
    this.loading = this.load()
    try {
      await this.loading
    } finally {
      this.loading = null
    }
  }

  private async load(): Promise<void> {
    try {
      const engine = await this.loadEngine()
      this.detachEngine()
      this.attach(engine)
      this.engine = engine

      if (this.enabled) {
        for (const session of this.sessions) this.enableProtectionFor(session, engine)
      }
      this.ready = true
      this.notify({})
    } catch (error) {
      console.error('[traffic] privacy engine failed to load:', error)
    }
  }

  /** Drops the cached build and downloads fresh filter lists. */
  async reload(): Promise<void> {
    if (this.loading) return this.loading
    this.ready = false
    this.detachEngine()
    try {
      await fs.rm(cachePath(), { force: true })
    } catch {
      // ignore
    }
    this.notify({})
    return this.init()
  }

  private detachEngine(): void {
    const engine = this.engine
    if (!engine) return
    this.engine = null
    for (const session of this.sessions) this.disableProtectionFor(session, engine)
  }

  getState(): PrivacyState {
    return { enabled: this.enabled, ready: this.ready, totalBlocked: this.totalBlocked }
  }

  getCount(wcId: number): number {
    return this.counters.get(wcId)?.count ?? 0
  }

  getSiteInfo(wcId: number, pageUrl: string): SitePrivacyInfo {
    const entry = this.counters.get(wcId)
    const domains = entry
      ? [...entry.hosts.entries()]
          .map(([hostname, count]) => ({ hostname, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 6)
      : []
    return {
      enabled: this.enabled,
      ready: this.ready,
      domain: pageUrl.startsWith('traffic:') ? 'Traffic' : hostnameOf(pageUrl),
      count: entry?.count ?? 0,
      domains
    }
  }

  resetTab(wcId: number): void {
    this.counters.delete(wcId)
    this.dirty.delete(wcId)
  }

  async setEnabled(enabled: boolean): Promise<void> {
    this.enabled = enabled
    saveSettings({ protectionEnabled: enabled })
    const engine = this.engine
    if (engine) {
      for (const session of this.sessions) {
        if (enabled) this.enableProtectionFor(session, engine)
        else this.disableProtectionFor(session, engine)
      }
    }
    this.notify({})
  }

  private async loadEngine(): Promise<ElectronBlocker> {
    const file = cachePath()
    await fs.mkdir(join(app.getPath('userData'), 'privacy'), { recursive: true })

    const caching = { path: file, read: fs.readFile, write: fs.writeFile }
    const cacheFresh = existsSync(file) && Date.now() - statSync(file).mtimeMs < CACHE_MAX_AGE_MS
    if (cacheFresh) {
      try {
        const bytes = await fs.readFile(file)
        return ElectronBlocker.deserialize(new Uint8Array(bytes))
      } catch {
        // corrupt cache: rebuild below
      }
    }

    try {
      const engine = await ElectronBlocker.fromLists(fetch, FILTER_LISTS, {}, caching)
      return engine
    } catch (error) {
      console.warn('[traffic] custom filter lists failed, falling back to prebuilt engine:', error)
      return ElectronBlocker.fromPrebuiltFull(fetch, caching)
    }
  }

  private attach(engine: ElectronBlocker): void {
    engine.on('request-blocked', (request) => {
      this.record(request.tabId, request.url)
    })
    engine.on('request-redirected', (request) => {
      this.record(request.tabId, request.url)
    })
  }

  private record(wcId: number | undefined, url: string): void {
    if (!wcId) return
    const hostname = hostnameOf(url)
    if (!hostname) return

    let entry = this.counters.get(wcId)
    if (!entry) {
      entry = { count: 0, hosts: new Map() }
      this.counters.set(wcId, entry)
    }
    entry.count += 1
    entry.hosts.set(hostname, (entry.hosts.get(hostname) ?? 0) + 1)
    this.totalBlocked += 1

    this.dirty.add(wcId)
    if (this.notifyTimer) return
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null
      for (const id of this.dirty) {
        this.notify({ wcId: id })
      }
      this.dirty.clear()
    }, NOTIFY_DELAY_MS)
  }

  private notify(reason: UpdateReason): void {
    try {
      this.onUpdate(reason)
    } catch (error) {
      console.error('[traffic] privacy update handler failed:', error)
    }
  }
}

function cachePath(): string {
  return join(app.getPath('userData'), 'privacy', 'engine.bin')
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}
