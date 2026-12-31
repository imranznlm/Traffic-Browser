import { app, BrowserWindow, clipboard, Menu, session, shell, WebContentsView } from 'electron'
import type { Event as ElectronEvent, Input, MenuItemConstructorOptions, Session } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { resolveInput, START_URL } from '@shared/url'
import { searchTemplateFor } from '@shared/search'
import type { Rect, TabAction, TabGroupInfo, TabsSnapshot, TabState, ZoomAction } from '@shared/types'
import type { PrivacyEngine } from './privacy'
import type { ZoomStore } from './zoom'
import { getSettings } from './settings'
import { DEFAULT_ALLOWED_PERMISSIONS, originOf, permissionStore } from './permissions'

interface Tab {
  id: string
  view: WebContentsView | null
  state: TabState
  lastActiveAt: number
}

export interface TabHooks {
  /** A normal (non-private) page finished navigating. */
  onVisit(url: string, title: string): void
  /** A page title changed; lets history keep titles fresh. */
  onTitle(url: string, title: string): void
  /** Tabs, URLs, titles or the active tab changed; used to persist the session. */
  onTabsChanged(): void
}

export interface RestorableTab {
  url: string
  title: string
  groupId?: string
  groupName?: string
  groupColor?: string
}

export interface RestorableSession {
  tabs: RestorableTab[]
  activeIndex: number
}

const GROUP_COLORS: Record<string, { label: string; hex: string }> = {
  blue: { label: 'Blue', hex: '#3f83f8' },
  purple: { label: 'Purple', hex: '#8b5cf6' },
  green: { label: 'Green', hex: '#2fa96b' },
  orange: { label: 'Orange', hex: '#f08c2e' },
  pink: { label: 'Pink', hex: '#e0568a' },
  grey: { label: 'Grey', hex: '#8e8e93' }
}

/** Inactive tabs are put to sleep after this long (when auto-hibernation is on). */
const HIBERNATE_AFTER_MS = 30 * 60 * 1000
const SPLIT_GAP = 6

export class TabManager {
  private tabs: Tab[] = []
  private activeId: string | null = null
  private splitTabId: string | null = null
  private closedUrls: string[] = []
  private readonly viewSession: Session
  private readonly privateSession: Session
  private findActive = false
  private readonly groups = new Map<string, TabGroupInfo>()
  private hibernateTimer: NodeJS.Timeout | null = null

  constructor(
    private readonly win: BrowserWindow,
    private readonly getContentRect: () => Rect,
    private readonly onEmpty: () => void,
    private readonly privacy: PrivacyEngine,
    private readonly zoomStore: ZoomStore,
    private readonly hooks: TabHooks
  ) {
    this.viewSession = session.defaultSession
    // No "persist:" prefix: an in-memory session whose cookies, cache and storage vanish on exit.
    this.privateSession = session.fromPartition('traffic-private')
    this.configureSession(this.viewSession)
    this.configureSession(this.privateSession)

    this.hibernateTimer = setInterval(() => this.autoHibernate(), 60_000)
    this.hibernateTimer.unref?.()
    win.on('closed', () => {
      if (this.hibernateTimer) {
        clearInterval(this.hibernateTimer)
        this.hibernateTimer = null
      }
    })
  }

  private configureSession(target: Session): void {
    // Present ourselves as a regular Chromium browser: drop the app + Electron tokens.
    const ua = app.userAgentFallback
      .replace(/\sTraffic\/[\d.]+/g, '')
      .replace(/\sElectron\/[\d.]+/g, '')
    target.setUserAgent(ua)

    // Per-site decisions come from the site information panel (lock icon in the address bar).
    // Undecided sensitive permissions are denied; harmless ones are always allowed.
    target.setPermissionRequestHandler((wc, permission, callback, details) => {
      const origin = originOf(details?.requestingUrl) || originOf(wc?.getURL())
      if (origin) {
        const decision = permissionStore.get(origin, permission)
        if (decision === 'allow') return callback(true)
        if (decision === 'block') return callback(false)
      }
      callback(DEFAULT_ALLOWED_PERMISSIONS.has(permission))
    })
    target.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
      const origin = originOf(requestingOrigin) || originOf(wc?.getURL())
      if (origin) {
        const decision = permissionStore.get(origin, permission)
        if (decision === 'allow') return true
        if (decision === 'block') return false
      }
      return DEFAULT_ALLOWED_PERMISSIONS.has(permission)
    })
  }

  create(url: string = START_URL, options: { activate?: boolean; isPrivate?: boolean } = {}): string {
    const isPrivate = !!options.isPrivate
    const id = randomUUID()
    const tab: Tab = {
      id,
      view: null,
      lastActiveAt: Date.now(),
      state: {
        id,
        title: isPrivate ? 'New Private Tab' : 'New Tab',
        url,
        faviconUrl: null,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        isSecure: url.startsWith('https://') || url.startsWith('traffic://'),
        isAudible: false,
        isPrivate,
        isHibernated: false,
        groupId: null,
        groupName: null,
        groupColor: null,
        blockedCount: 0,
        zoomFactor: 1
      }
    }

    this.tabs.push(tab)
    this.createView(tab)

    if (options.activate !== false) {
      this.activate(tab.id)
    } else {
      this.emit()
    }

    tab.view?.webContents.loadURL(url).catch(() => {})
    this.hooks.onTabsChanged()
    return tab.id
  }

  createPrivate(url?: string): string {
    return this.create(url ?? START_URL, { isPrivate: true })
  }

  private createView(tab: Tab): void {
    const isPrivate = tab.state.isPrivate
    const view = new WebContentsView({
      webPreferences: {
        session: isPrivate ? this.privateSession : this.viewSession,
        preload: join(__dirname, '../preload/web.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webSecurity: true,
        spellcheck: true
      }
    })
    view.setBackgroundColor(isPrivate ? '#1c1b29' : '#ffffff')
    view.setVisible(false)
    try {
      // Electron disables visual pinch zoom by default. Enable pinch-to-zoom up to
      // 500%; the minimum must stay at 1 or Chromium initializes the page zoomed out.
      void view.webContents.setVisualZoomLevelLimits(1, 5).catch(() => {})
    } catch {
      // not fatal
    }
    try {
      // Don't expose local IPs through WebRTC.
      view.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    } catch {
      // not fatal
    }
    this.win.contentView.addChildView(view)
    tab.view = view
    this.wire(tab)
  }

  /** Recreates the page view of a hibernated tab. */
  private wake(tab: Tab, loadUrl?: string): void {
    if (tab.view) return
    this.createView(tab)
    tab.state.isHibernated = false
    tab.lastActiveAt = Date.now()
    const target = loadUrl ?? (tab.state.url || START_URL)
    const view = tab.view as WebContentsView | null
    if (!view) return
    view.setBounds(this.getContentRect())
    view.setVisible(tab.id === this.activeId || tab.id === this.splitTabId)
    view.webContents.loadURL(target).catch(() => {})
    this.emit()
  }

  /** Frees a background tab's page view while keeping the tab, its title and its URL. */
  hibernate(tab: Tab): void {
    if (!tab.view || tab.id === this.activeId || tab.id === this.splitTabId) return
    const view = tab.view
    const wcId = view.webContents.id
    tab.view = null
    this.privacy.resetTab(wcId)
    try {
      this.win.contentView.removeChildView(view)
    } catch {
      // already detached
    }
    try {
      if (!view.webContents.isDestroyed()) view.webContents.close()
    } catch {
      // already gone
    }
    tab.state.isHibernated = true
    tab.state.isLoading = false
    tab.state.isAudible = false
    tab.state.canGoBack = false
    tab.state.canGoForward = false
    tab.state.blockedCount = 0
    this.emit()
  }

  hibernateBackground(): void {
    for (const tab of [...this.tabs]) {
      if (tab.id === this.activeId || tab.id === this.splitTabId) continue
      if (tab.view) this.hibernate(tab)
    }
  }

  private autoHibernate(): void {
    if (this.win.isDestroyed()) {
      if (this.hibernateTimer) {
        clearInterval(this.hibernateTimer)
        this.hibernateTimer = null
      }
      return
    }
    if (!getSettings().autoHibernate) return
    const cutoff = Date.now() - HIBERNATE_AFTER_MS
    for (const tab of [...this.tabs]) {
      if (tab.id === this.activeId || tab.id === this.splitTabId) continue
      if (!tab.view || tab.state.isLoading || tab.state.isAudible) continue
      if (tab.lastActiveAt <= cutoff) this.hibernate(tab)
    }
  }

  /** Rebuilds tabs from a saved session. Falls back to a fresh tab when nothing is restorable. */
  restoreSession(saved: RestorableSession): void {
    const valid = saved.tabs.filter((tab) => /^https?:\/\//i.test(tab.url))
    if (valid.length === 0) {
      this.create()
      return
    }
    const created: Tab[] = []
    for (const item of valid) {
      const id = this.create(item.url, { activate: false })
      const tab = this.find(id)
      if (!tab) continue
      if (item.groupId && item.groupName && item.groupColor) {
        tab.state.groupId = item.groupId
        tab.state.groupName = item.groupName
        tab.state.groupColor = item.groupColor
        if (!this.groups.has(item.groupId)) {
          this.groups.set(item.groupId, { id: item.groupId, name: item.groupName, color: item.groupColor })
        }
      }
      created.push(tab)
    }
    const target = created[Math.min(Math.max(0, saved.activeIndex), created.length - 1)]
    if (target) this.activate(target.id)
  }

  /** Non-private http(s) tabs in their current order, for session restore. */
  getRestorable(): RestorableSession {
    const tabs: (RestorableTab & { id: string })[] = []
    for (const tab of this.tabs) {
      if (tab.state.isPrivate) continue
      const liveUrl = tab.view && !tab.view.webContents.isDestroyed() ? tab.view.webContents.getURL() : ''
      const url = /^https?:\/\//i.test(liveUrl) ? liveUrl : tab.state.url
      if (!/^https?:\/\//i.test(url)) continue
      const entry: RestorableTab & { id: string } = { id: tab.id, url, title: tab.state.title }
      if (tab.state.groupId && tab.state.groupName && tab.state.groupColor) {
        entry.groupId = tab.state.groupId
        entry.groupName = tab.state.groupName
        entry.groupColor = tab.state.groupColor
      }
      tabs.push(entry)
    }
    const activeIndex = tabs.findIndex((tab) => tab.id === this.activeId)
    return {
      tabs: tabs.map(({ url, title, groupId, groupName, groupColor }) => ({
        url,
        title,
        ...(groupId && groupName && groupColor ? { groupId, groupName, groupColor } : {})
      })),
      activeIndex: activeIndex >= 0 ? activeIndex : 0
    }
  }

  reopenClosed(): void {
    const url = this.closedUrls.pop()
    if (url) this.create(url)
  }

  activate(id: string): void {
    const next = this.find(id)
    if (!next) return

    const previous = this.activeTab()
    if (previous && previous.id !== id) {
      previous.view?.setVisible(false)
      if (this.findActive) {
        try {
          previous.view?.webContents.stopFindInPage('clearSelection')
        } catch {
          // tab may already be gone
        }
        this.findActive = false
        if (!this.win.isDestroyed()) this.win.webContents.send('shortcut', 'close-find')
      }
    }

    // Activating a different tab always leaves split view.
    if (this.splitTabId && this.activeId !== id) {
      const oldPartner = this.find(this.splitTabId)
      if (oldPartner && oldPartner.id !== id) oldPartner.view?.setVisible(false)
      this.splitTabId = null
    }

    this.activeId = id
    next.lastActiveAt = Date.now()
    if (!next.view) this.wake(next)

    this.layout()
    next.view?.setVisible(true)
    // Keep focus in the chrome omnibox for new/start tabs so the user can type immediately.
    // For normal pages, focus the web content so keyboard/scroll works as expected.
    const isStart = next.state.url === START_URL || next.state.url === '' || next.state.url === 'about:blank'
    if (!this.win.isDestroyed()) {
      if (isStart) {
        this.win.webContents.focus()
        this.win.webContents.send('shortcut', 'focus-omnibox')
        setTimeout(() => {
          if (this.win.isDestroyed()) return
          this.win.webContents.focus()
          this.win.webContents.send('shortcut', 'focus-omnibox')
        }, 60)
      } else {
        next.view?.webContents.focus()
      }
    }
    this.emit()
    this.hooks.onTabsChanged()
  }

  close(id: string): void {
    const index = this.tabs.findIndex((t) => t.id === id)
    if (index < 0) return

    if (this.splitTabId === id || this.activeId === id) this.clearSplit()

    const [tab] = this.tabs.splice(index, 1)
    const wcId = tab.view && !tab.view.webContents.isDestroyed() ? tab.view.webContents.id : null
    const closingUrl =
      tab.view && !tab.view.webContents.isDestroyed() ? tab.view.webContents.getURL() : tab.state.url
    if (closingUrl && closingUrl !== START_URL) {
      this.closedUrls.push(closingUrl)
      if (this.closedUrls.length > 25) this.closedUrls.shift()
    }

    if (wcId) this.privacy.resetTab(wcId)
    if (tab.view) {
      if (!this.win.isDestroyed()) {
        try {
          this.win.contentView.removeChildView(tab.view)
        } catch {
          // already detached
        }
      }
      try {
        if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close()
      } catch {
        // already gone
      }
      tab.view = null
    }
    this.pruneGroups()

    if (this.tabs.length === 0) {
      this.activeId = null
      this.emit()
      this.onEmpty()
      return
    }

    if (this.activeId === id) {
      this.activeId = null
      if (this.findActive) {
        this.findActive = false
        if (!this.win.isDestroyed()) this.win.webContents.send('shortcut', 'close-find')
      }
      const fallback = this.tabs[index] ?? this.tabs[index - 1]
      this.activate(fallback.id)
    } else {
      this.emit()
    }
    this.hooks.onTabsChanged()
  }

  /** Opens (or focuses) one of the built-in traffic:// pages. */
  openInternalPage(url: string): void {
    const existing = this.tabs.find((tab) => {
      if (!tab.view || tab.view.webContents.isDestroyed()) return false
      const current = tab.view.webContents.getURL()
      return current === url || current === url.replace(/\/$/, '')
    })
    if (existing) {
      this.activate(existing.id)
      return
    }
    this.create(url)
  }

  navigate(id: string, input: string): void {
    const tab = this.find(id)
    if (!tab) return
    const url = resolveInput(input, searchTemplateFor(getSettings().searchEngine))
    if (!url) return
    if (!tab.view) {
      tab.state.url = url
      this.wake(tab, url)
      return
    }
    const wc = tab.view.webContents
    if (url === wc.getURL()) {
      wc.reload()
    } else {
      wc.loadURL(url).catch(() => {})
    }
  }

  action(id: string, action: TabAction): void {
    const tab = this.find(id)
    if (!tab) return
    if (!tab.view) {
      this.wake(tab)
      return
    }
    const wc = tab.view.webContents
    switch (action) {
      case 'back':
        if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
        break
      case 'forward':
        if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward()
        break
      case 'reload':
        wc.reload()
        break
      case 'stop':
        wc.stop()
        break
      case 'home':
        wc.loadURL(START_URL).catch(() => {})
        break
    }
  }

  zoom(id: string, action: ZoomAction): void {
    const tab = this.find(id)
    if (!tab || !tab.view || tab.view.webContents.isDestroyed()) return
    const wc = tab.view.webContents
    const host = hostOf(wc.getURL())
    if (!host) return
    const next =
      action === 'reset'
        ? this.zoomStore.reset(host)
        : this.zoomStore.step(host, wc.getZoomFactor(), action === 'in' ? 1 : -1)
    try {
      wc.setZoomFactor(next)
    } catch {
      // ignore
    }
    tab.state.zoomFactor = next
    this.emit()
  }

  /* ---------- Tab groups ---------- */

  listGroups(): TabGroupInfo[] {
    return [...this.groups.values()].map((group) => ({ ...group }))
  }

  private createGroup(colorKey: string): TabGroupInfo {
    const palette = GROUP_COLORS[colorKey] ?? GROUP_COLORS.blue
    const names = new Set([...this.groups.values()].map((group) => group.name))
    let name = palette.label
    let n = 2
    while (names.has(name)) {
      name = `${palette.label} ${n}`
      n += 1
    }
    const group: TabGroupInfo = { id: randomUUID(), name, color: palette.hex }
    this.groups.set(group.id, group)
    return group
  }

  /** Adds a tab to the first group of the given colour, creating it when needed. */
  groupTab(tabId: string, colorKey: string): void {
    const key = String(colorKey ?? '').toLowerCase()
    const palette = GROUP_COLORS[key]
    if (!palette) return
    const existing = [...this.groups.values()].find((group) => group.color === palette.hex)
    const group = existing ?? this.createGroup(key)
    this.assignGroup(tabId, group.id)
  }

  ungroupTab(tabId: string): void {
    this.assignGroup(tabId, null)
  }

  private assignGroup(tabId: string, groupId: string | null): void {
    const tab = this.find(tabId)
    if (!tab) return
    if (!groupId) {
      tab.state.groupId = null
      tab.state.groupName = null
      tab.state.groupColor = null
      this.pruneGroups()
      this.emit()
      this.hooks.onTabsChanged()
      return
    }
    const group = this.groups.get(groupId)
    if (!group) return
    tab.state.groupId = group.id
    tab.state.groupName = group.name
    tab.state.groupColor = group.color
    this.emit()
    this.hooks.onTabsChanged()
  }

  private pruneGroups(): void {
    const used = new Set(this.tabs.map((tab) => tab.state.groupId).filter((id): id is string => !!id))
    for (const id of [...this.groups.keys()]) {
      if (!used.has(id)) this.groups.delete(id)
    }
  }

  /* ---------- Split view ---------- */

  private splitPartner(): Tab | undefined {
    if (!this.splitTabId || this.splitTabId === this.activeId) return undefined
    const tab = this.find(this.splitTabId)
    return tab?.view ? tab : undefined
  }

  splitWith(otherId: string): void {
    const active = this.activeTab()
    const other = this.find(otherId)
    if (!active || !other || other.id === active.id) return
    if (!other.view) this.wake(other)
    if (!other.view) return
    this.splitTabId = other.id
    this.layout()
    this.emit()
  }

  exitSplit(): void {
    if (!this.splitTabId) return
    this.clearSplit()
    this.layout()
    this.emit()
  }

  private clearSplit(): void {
    const partner = this.splitTabId ? this.find(this.splitTabId) : undefined
    if (partner && partner.id !== this.activeId) partner.view?.setVisible(false)
    this.splitTabId = null
  }

  /* ---------- Find in page ---------- */

  findStart(text: string, forward = true): void {
    const active = this.activeTab()
    if (!active?.view || !text) return
    this.findActive = true
    active.view.webContents.findInPage(text, { forward, findNext: false })
  }

  findNext(text: string, forward: boolean): void {
    const active = this.activeTab()
    if (!active?.view || !text) return
    this.findActive = true
    active.view.webContents.findInPage(text, { forward, findNext: true })
  }

  stopFind(): void {
    this.findActive = false
    const active = this.activeTab()
    if (!active?.view) return
    try {
      active.view.webContents.stopFindInPage('clearSelection')
    } catch {
      // ignore
    }
  }

  layout(): void {
    const active = this.activeTab()
    if (!active) return
    const rect = this.getContentRect()
    const partner = this.splitPartner()

    if (partner && active.view && partner.view) {
      const half = Math.max(0, Math.floor((rect.width - SPLIT_GAP) / 2))
      active.view.setBounds({ x: rect.x, y: rect.y, width: half, height: rect.height })
      partner.view.setBounds({
        x: rect.x + half + SPLIT_GAP,
        y: rect.y,
        width: Math.max(0, rect.width - half - SPLIT_GAP),
        height: rect.height
      })
      active.view.setVisible(true)
      partner.view.setVisible(true)
      return
    }

    if (partner?.view) partner.view.setVisible(false)
    if (active.view) active.view.setBounds(rect)
  }

  /** URL currently shown by the tab owning this webContents (used for third-party cookie checks). */
  getPageUrl(wcId: number): string | null {
    const tab = this.tabs.find((t) => t.view && !t.view.webContents.isDestroyed() && t.view.webContents.id === wcId)
    return tab?.view ? tab.view.webContents.getURL() : null
  }

  getActiveInfo(): { wcId: number; url: string; isPrivate: boolean } | null {
    const active = this.activeTab()
    if (!active?.view || active.view.webContents.isDestroyed()) return null
    return { wcId: active.view.webContents.id, url: active.view.webContents.getURL(), isPrivate: active.state.isPrivate }
  }

  onBlocked(wcId: number): void {
    const tab = this.tabs.find((t) => t.view && !t.view.webContents.isDestroyed() && t.view.webContents.id === wcId)
    if (!tab) return
    tab.state.blockedCount = this.privacy.getCount(wcId)
    this.emit()
  }

  refreshPrivacy(): void {
    for (const tab of this.tabs) {
      if (!tab.view || tab.view.webContents.isDestroyed()) continue
      tab.state.blockedCount = this.privacy.getCount(tab.view.webContents.id)
    }
    this.emit()
  }

  focus(): void {
    if (this.win.isDestroyed()) return
    if (this.win.isMinimized()) this.win.restore()
    this.win.show()
    this.win.focus()
  }

  snapshot(): TabsSnapshot {
    return {
      tabs: this.tabs.map((t) => ({ ...t.state })),
      activeTabId: this.activeId,
      splitTabId: this.splitTabId
    }
  }

  private activeTab(): Tab | undefined {
    return this.activeId ? this.find(this.activeId) : undefined
  }

  private find(id: string): Tab | undefined {
    return this.tabs.find((t) => t.id === id)
  }

  private emit(): void {
    if (this.win.isDestroyed()) return
    this.win.webContents.send('tabs:state', this.snapshot())
  }

  private refresh(tab: Tab): void {
    this.sync(tab)
    this.emit()
  }

  private sync(tab: Tab): void {
    if (!tab.view) return
    const wc = tab.view.webContents
    if (wc.isDestroyed()) return
    const url = wc.getURL()
    const title = wc.getTitle()
    if (title) tab.state.title = title
    tab.state.canGoBack = wc.navigationHistory.canGoBack()
    tab.state.canGoForward = wc.navigationHistory.canGoForward()
    tab.state.isLoading = wc.isLoading()
    tab.state.isAudible = wc.isCurrentlyAudible()
    tab.state.isSecure = url.startsWith('https://') || url.startsWith('traffic://')
    tab.state.blockedCount = this.privacy.getCount(wc.id)
    try {
      tab.state.zoomFactor = wc.getZoomFactor()
    } catch {
      // ignore
    }
  }

  private applyStoredZoom(tab: Tab): void {
    if (!tab.view) return
    const wc = tab.view.webContents
    if (wc.isDestroyed()) return
    const host = hostOf(wc.getURL())
    const factor = host ? this.zoomStore.get(host) : 1
    try {
      if (Math.abs(wc.getZoomFactor() - factor) > 0.005) wc.setZoomFactor(factor)
      tab.state.zoomFactor = factor
    } catch {
      // ignore
    }
  }

  private recordVisit(tab: Tab): void {
    if (tab.state.isPrivate || !tab.view || tab.view.webContents.isDestroyed()) return
    const url = tab.view.webContents.getURL()
    if (!/^https?:\/\//i.test(url)) return
    this.hooks.onVisit(url, tab.view.webContents.getTitle() || tab.state.title)
  }

  private wire(tab: Tab): void {
    const view = tab.view
    if (!view) return
    const wc = view.webContents

    wc.on('page-title-updated', (_event, title) => {
      if (tab.view !== view) return
      tab.state.title = title || 'Untitled'
      if (!tab.state.isPrivate && tab.view && /^https?:\/\//i.test(wc.getURL())) {
        this.hooks.onTitle(wc.getURL(), tab.state.title)
      }
      this.emit()
      this.hooks.onTabsChanged()
    })

    wc.on('page-favicon-updated', (_event, favicons) => {
      if (tab.view !== view) return
      tab.state.faviconUrl = favicons[0] ?? null
      this.emit()
    })

    wc.on('did-start-loading', () => {
      if (tab.view !== view) return
      tab.state.isLoading = true
      this.refresh(tab)
    })

    wc.on('did-stop-loading', () => {
      if (tab.view !== view) return
      tab.state.isLoading = false
      this.refresh(tab)
      this.applyStoredZoom(tab)
      this.recordVisit(tab)
      this.hooks.onTabsChanged()
    })

    wc.on('did-start-navigation', (_event, url, _isInPlace, isMainFrame) => {
      if (tab.view !== view || !isMainFrame) return
      tab.state.url = url
      tab.state.faviconUrl = null
      tab.state.isSecure = url.startsWith('https://') || url.startsWith('traffic://')
      this.refresh(tab)
    })

    wc.on('did-navigate', (_event, url) => {
      if (tab.view !== view) return
      tab.state.url = url
      tab.state.faviconUrl = url === START_URL ? null : tab.state.faviconUrl
      this.refresh(tab)
      this.applyStoredZoom(tab)
      this.emit()
      this.hooks.onTabsChanged()
    })

    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (tab.view !== view || !isMainFrame) return
      tab.state.url = url
      this.refresh(tab)
      this.recordVisit(tab)
      this.hooks.onTabsChanged()
    })

    wc.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
      if (tab.view !== view || !isMainFrame || errorCode === -3) return // -3 = ERR_ABORTED
      tab.state.isLoading = false
      tab.state.url = validatedURL || tab.state.url
      this.refresh(tab)
    })

    wc.on('render-process-gone', () => {
      if (tab.view !== view) return
      tab.state.isLoading = false
      this.refresh(tab)
    })

    wc.on('found-in-page', (_event, result) => {
      if (tab.id !== this.activeId || this.win.isDestroyed()) return
      this.win.webContents.send('find:result', {
        activeMatchOrdinal: result.activeMatchOrdinal ?? 0,
        matches: result.matches ?? 0,
        finalUpdate: !!result.finalUpdate
      })
    })

    wc.on('zoom-changed', (_event, direction) => {
      // Whether Chromium already applied the wheel zoom or is just asking, reconcile after it settles.
      setTimeout(() => {
        if (wc.isDestroyed() || tab.view !== view) return
        const host = hostOf(wc.getURL())
        if (!host) return
        const factor = wc.getZoomFactor()
        if (Math.abs(factor - tab.state.zoomFactor) > 0.005) {
          this.zoomStore.set(host, factor)
          tab.state.zoomFactor = factor
          this.emit()
        } else {
          this.zoom(tab.id, direction === 'in' ? 'in' : 'out')
        }
      }, 30)
    })

    wc.setWindowOpenHandler((details) => {
      const isPopup = !!details.features && /(width|height|popup)\s*=/.test(details.features)
      if (isPopup) {
        // OAuth / login popups keep window.opener by becoming a real child window.
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            parent: this.win,
            autoHideMenuBar: true,
            backgroundColor: tab.state.isPrivate ? '#1c1b29' : '#ffffff',
            webPreferences: {
              session: tab.state.isPrivate ? this.privateSession : this.viewSession,
              sandbox: true,
              contextIsolation: true
            }
          }
        }
      }
      this.create(details.url, {
        activate: details.disposition !== 'background-tab',
        isPrivate: tab.state.isPrivate
      })
      return { action: 'deny' }
    })

    wc.on('context-menu', (_event, params) => this.showContextMenu(tab, params))
    wc.on('before-input-event', (event, input) => this.handleInput(event, input))
  }

  /** Native context menu for a tab in the tab strip. */
  showTabMenu(tabId: string): void {
    const tab = this.find(tabId)
    if (!tab) return
    const active = this.activeTab()
    const isActive = tab.id === this.activeId
    const template: MenuItemConstructorOptions[] = []

    template.push(
      { label: 'New Tab', click: () => this.create() },
      {
        label: 'Reload',
        click: () => {
          if (!tab.view) this.wake(tab)
          else tab.view.webContents.reload()
        }
      },
      {
        label: 'Duplicate',
        click: () => {
          const url = tab.view && !tab.view.webContents.isDestroyed() ? tab.view.webContents.getURL() : tab.state.url
          this.create(url && url !== START_URL ? url : undefined, { isPrivate: tab.state.isPrivate })
        }
      },
      { type: 'separator' }
    )

    const existing = [...this.groups.values()]
    const groupSubmenu: MenuItemConstructorOptions[] = existing.map((group) => ({
      label: group.name,
      type: 'checkbox',
      checked: tab.state.groupId === group.id,
      click: () => this.assignGroup(tab.id, tab.state.groupId === group.id ? null : group.id)
    }))
    if (existing.length > 0) groupSubmenu.push({ type: 'separator' })
    for (const [key, palette] of Object.entries(GROUP_COLORS)) {
      groupSubmenu.push({
        label: `New group — ${palette.label}`,
        click: () => this.assignGroup(tab.id, this.createGroup(key).id)
      })
    }
    template.push({ label: 'Add to Group', submenu: groupSubmenu })
    if (tab.state.groupId) {
      template.push({ label: 'Remove from Group', click: () => this.assignGroup(tab.id, null) })
    }

    template.push({ type: 'separator' })

    if (this.splitTabId) {
      template.push({ label: 'Exit Split View', click: () => this.exitSplit() })
    }
    if (!isActive) {
      template.push({
        label: 'Open in Split View with Active Tab',
        enabled: !this.splitTabId && !!active,
        click: () => this.splitWith(tab.id)
      })
    } else if (!this.splitTabId) {
      const others = this.tabs.filter((t) => t.id !== tab.id)
      if (others.length > 0) {
        template.push({
          label: 'Split with',
          submenu: others.map((other) => ({
            label: other.state.title || other.state.url || 'New Tab',
            click: () => this.splitWith(other.id)
          }))
        })
      }
    }

    template.push({ type: 'separator' })

    if (!isActive && tab.view) {
      template.push({ label: 'Sleep Tab', click: () => this.hibernate(tab) })
    }
    if (isActive) {
      template.push({
        label: 'Sleep Background Tabs',
        enabled: this.tabs.some((t) => t.id !== tab.id && t.id !== this.splitTabId && !!t.view),
        click: () => this.hibernateBackground()
      })
    }

    template.push(
      { type: 'separator' },
      { label: 'Close Tab', click: () => this.close(tab.id) },
      {
        label: 'Close Other Tabs',
        enabled: this.tabs.length > 1,
        click: () => {
          for (const other of [...this.tabs]) {
            if (other.id !== tab.id) this.close(other.id)
          }
        }
      }
    )

    Menu.buildFromTemplate(template).popup({ window: this.win })
  }

  private showContextMenu(tab: Tab, params: Electron.ContextMenuParams): void {
    if (!tab.view) return
    const wc = tab.view.webContents
    const template: MenuItemConstructorOptions[] = []

    if (params.linkURL) {
      template.push(
        { label: 'Open Link in New Tab', click: () => this.create(params.linkURL) },
        { label: 'Open Link in Background Tab', click: () => this.create(params.linkURL, { activate: false }) },
        {
          label: 'Open Link in New Private Tab',
          click: () => this.createPrivate(params.linkURL)
        },
        { label: 'Copy Link Address', click: () => clipboard.writeText(params.linkURL) },
        { type: 'separator' }
      )
    }

    if (params.mediaType === 'image' && params.srcURL) {
      template.push(
        { label: 'Open Image in New Tab', click: () => this.create(params.srcURL) },
        { label: 'Copy Image', click: () => wc.copyImageAt(params.x, params.y) },
        { label: 'Save Image As…', click: () => wc.downloadURL(params.srcURL) },
        { type: 'separator' }
      )
    }

    if (params.isEditable) {
      template.push(
        { label: 'Undo', role: 'undo', enabled: params.editFlags.canUndo },
        { label: 'Redo', role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { label: 'Cut', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'Copy', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'Paste', role: 'paste', enabled: params.editFlags.canPaste },
        { label: 'Select All', role: 'selectAll', enabled: params.editFlags.canSelectAll },
        { type: 'separator' }
      )
    } else if (params.selectionText) {
      template.push({ label: 'Copy', role: 'copy' }, { type: 'separator' })
    }

    template.push(
      {
        label: 'Back',
        enabled: wc.navigationHistory.canGoBack(),
        click: () => wc.navigationHistory.goBack()
      },
      {
        label: 'Forward',
        enabled: wc.navigationHistory.canGoForward(),
        click: () => wc.navigationHistory.goForward()
      },
      { label: 'Reload', click: () => wc.reload() },
      { type: 'separator' },
      { label: 'Copy Page Address', click: () => clipboard.writeText(wc.getURL()) },
      { label: 'Open in Default Browser', click: () => void shell.openExternal(wc.getURL()) },
      { type: 'separator' },
      { label: 'Inspect Element', click: () => wc.inspectElement(params.x, params.y) }
    )

    Menu.buildFromTemplate(template).popup({ window: this.win })
  }

  private handleInput(event: ElectronEvent, input: Input): void {
    if (input.type !== 'keyDown') return
    const ctrl = input.control || input.meta
    const key = input.key.toLowerCase()
    const active = this.activeTab()

    if ((ctrl && key === 'l') || key === 'f6') {
      event.preventDefault()
      this.win.webContents.send('shortcut', 'focus-omnibox')
      this.win.webContents.focus()
      return
    }

    if (ctrl && input.shift && key === 'a') {
      event.preventDefault()
      this.openInternalPage('traffic://tabs/')
      return
    }

    if (ctrl && input.shift && key === 't') {
      event.preventDefault()
      this.reopenClosed()
      return
    }

    if (ctrl && input.shift && key === 'n') {
      event.preventDefault()
      this.win.webContents.send('shortcut', 'new-private-window')
      return
    }

    if (ctrl && input.shift && key === 'p') {
      event.preventDefault()
      this.createPrivate()
      return
    }

    if (ctrl && key === 'j') {
      event.preventDefault()
      this.openInternalPage('traffic://downloads/')
      return
    }

    if (ctrl && !input.shift && key === 'h') {
      event.preventDefault()
      this.openInternalPage('traffic://history/')
      return
    }

    if (ctrl && input.shift && key === 'o') {
      event.preventDefault()
      this.openInternalPage('traffic://bookmarks/')
      return
    }

    if (ctrl && key === 'd') {
      event.preventDefault()
      this.win.webContents.send('shortcut', 'toggle-bookmark')
      return
    }

    if (ctrl && key === 'f') {
      event.preventDefault()
      this.win.webContents.send('shortcut', 'find')
      this.win.webContents.focus()
      return
    }

    if (key === 'escape' && this.findActive) {
      event.preventDefault()
      this.stopFind()
      this.win.webContents.send('shortcut', 'close-find')
      return
    }

    if (ctrl && (key === '=' || key === '+')) {
      event.preventDefault()
      if (active) this.zoom(active.id, 'in')
      return
    }

    if (ctrl && key === '-') {
      event.preventDefault()
      if (active) this.zoom(active.id, 'out')
      return
    }

    if (ctrl && key === '0') {
      event.preventDefault()
      if (active) this.zoom(active.id, 'reset')
      return
    }

    if (ctrl && !input.shift && key === 't') {
      event.preventDefault()
      this.create()
      return
    }

    if ((ctrl && key === 'w') || (ctrl && key === 'f4')) {
      event.preventDefault()
      if (active) this.close(active.id)
      return
    }

    if (ctrl && key === 'tab') {
      event.preventDefault()
      this.cycle(input.shift ? -1 : 1)
      return
    }

    if (ctrl && /^[1-9]$/.test(key)) {
      event.preventDefault()
      const target = key === '9' ? this.tabs[this.tabs.length - 1] : this.tabs[Number(key) - 1]
      if (target) this.activate(target.id)
      return
    }

    if (input.alt && (key === 'arrowleft' || key === 'arrowright')) {
      event.preventDefault()
      if (active) this.action(active.id, key === 'arrowleft' ? 'back' : 'forward')
      return
    }

    if (key === 'f5' || (ctrl && key === 'r')) {
      event.preventDefault()
      if (active) this.action(active.id, 'reload')
    }
  }

  private cycle(direction: 1 | -1): void {
    if (!this.activeId || this.tabs.length < 2) return
    const index = this.tabs.findIndex((t) => t.id === this.activeId)
    const next = this.tabs[(index + direction + this.tabs.length) % this.tabs.length]
    this.activate(next.id)
  }
}

function hostOf(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    return parsed.hostname
  } catch {
    return ''
  }
}
