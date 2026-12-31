import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, session, shell, webContents } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { TabManager } from './tabs'
import { favoriteStore } from './favorites'
import { installThirdPartyCookieBlocking } from './cookies'
import type { PrivacyEngine } from './privacy'
import type { DownloadManager } from './downloads'
import type { HistoryStore } from './history'
import type { BookmarkStore } from './bookmarks'
import type { ZoomStore } from './zoom'
import type { WebAppManager } from './webapps'
import type { ExtensionManager } from './extensions'
import { loadSession, saveSession } from './sessionStore'
import { getSettings, saveSettings, THEME_NAMES } from './settings'
import { SITE_PERMISSIONS, SITE_PERMISSION_IDS, originOf, permissionStore } from './permissions'
import type { PermissionDecision } from './permissions'
import { SEARCH_ENGINES } from '@shared/search'
import type {
  DownloadInfo,
  DownloadsIndicator,
  ExtensionSummary,
  InternalPage,
  SiteInfo,
  PrivacyState,
  Rect,
  ResolvedTheme,
  SitePrivacyInfo,
  TabAction,
  ThemeName,
  WindowState,
  ZoomAction
} from '@shared/types'

const HANDLED_CHANNELS = [
  'window:minimize',
  'window:toggleMaximize',
  'window:close',
  'window:getState',
  'window:newPrivate',
  'tabs:getState',
  'tabs:create',
  'tabs:createPrivate',
  'tabs:close',
  'tabs:activate',
  'tabs:navigate',
  'tabs:action',
  'tabs:zoom',
  'tabs:contextMenu',
  'tabs:split',
  'tabs:exitSplit',
  'tabs:sleepBackground',
  'privacy:getState',
  'privacy:getSiteInfo',
  'privacy:setEnabled',
  'shield:toggle',
  'shield:close',
  'menu:show',
  'menu:showShare',
  'downloads:getState',
  'downloads:list',
  'downloads:open',
  'downloads:showInFolder',
  'downloads:cancel',
  'downloads:panel:toggle',
  'downloads:panel:close',
  'bookmarks:getState',
  'bookmarks:toggle',
  'bookmarks:remove',
  'find:start',
  'find:next',
  'find:stop',
  'internal:open',
  'internal:getData',
  'internal:updateSettings',
  'internal:refreshFilters',
  'internal:getDownloads',
  'internal:openDownload',
  'internal:showDownload',
  'internal:cancelDownload',
  'internal:openFolder',
  'internal:getHistory',
  'internal:removeHistory',
  'internal:clearHistory',
  'internal:getBookmarks',
  'internal:removeBookmark',
  'internal:getTabs',
  'internal:activateTab',
  'internal:closeTab',
  'internal:createTab',
  'internal:switchTab',
  'internal:getFavorites',
  'internal:addFavorite',
  'internal:removeFavorite',
  'internal:getStartBackground',
  'internal:chooseStartBackground',
  'internal:clearStartBackground',
  'internal:getWebApps',
  'internal:openWebApp',
  'internal:removeWebApp',
  'internal:installCurrentApp',
  'internal:groupTab',
  'internal:ungroupTab',
  'internal:getExtensions',
  'internal:installExtensionDialog',
  'internal:installExtensionFromStore',
  'internal:setExtensionEnabled',
  'internal:removeExtension',
  'theme:get',
  'extensions:getActions',
  'extensions:openPopup',
  'extensions:closePopup',
  'extensions:list',
  'extensions:setEnabled',
  'extensions:remove',
  'extensions:panel:toggle',
  'extensions:panel:close',
  'siteInfo:get',
  'siteInfo:setPermission',
  'siteInfo:clearData',
  'siteInfo:panel:toggle',
  'siteInfo:panel:close'
]

type PanelKind = 'downloads' | 'extensions' | 'siteinfo'

const INTERNAL_URLS: Record<InternalPage, string> = {
  settings: 'traffic://settings/',
  downloads: 'traffic://downloads/',
  extensions: 'traffic://extensions/',
  history: 'traffic://history/',
  bookmarks: 'traffic://bookmarks/',
  tabs: 'traffic://tabs/',
  apps: 'traffic://apps/'
}

const SHIELD_OVERLAY_WIDTH = 380
const SHIELD_OVERLAY_HEIGHT = 480
const PRIVATE_PARTITION = 'traffic-private'
const EXTENSION_POPUP_WIDTH = 380
const EXTENSION_POPUP_HEIGHT = 520
const PANEL_WIDTH: Record<PanelKind, number> = { downloads: 380, extensions: 340, siteinfo: 380 }
const PANEL_HEIGHT: Record<PanelKind, number> = { downloads: 440, extensions: 420, siteinfo: 580 }
const PANEL_CHANNEL: Record<PanelKind, string> = {
  downloads: 'downloads:panel',
  extensions: 'extensions:panel',
  siteinfo: 'siteInfo:panel'
}

function isThemeName(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEME_NAMES as readonly string[]).includes(value)
}

function isDarkTheme(theme: ResolvedTheme): boolean {
  return theme === 'dark' || theme === 'midnight'
}

function themeWindowBackground(theme: ResolvedTheme): string {
  if (theme === 'dark') return '#232328'
  if (theme === 'midnight') return '#141a28'
  if (theme === 'sand') return '#f3ebdf'
  return '#f3f3f5'
}

function themeSourceFor(setting: ThemeName): 'system' | 'light' | 'dark' {
  if (setting === 'system') return 'system'
  return isDarkTheme(setting as ResolvedTheme) ? 'dark' : 'light'
}

export class WindowController {
  win: BrowserWindow | null = null
  tabs: TabManager | null = null
  private topHeight = 77
  private ipcRegistered = false
  private static readonly all = new Set<WindowController>()
  private static globalIpcRegistered = false
  private static fromEvent(event: Electron.IpcMainInvokeEvent): WindowController | null {
    const wcId = event.sender.id
    for (const c of WindowController.all) {
      if (c.win && !c.win.isDestroyed() && c.win.webContents.id === wcId) return c
    }
    // fallback: focused window
    for (const c of WindowController.all) {
      if (c.win && !c.win.isDestroyed() && c.win.isFocused()) return c
    }
    return [...WindowController.all][0] ?? null
  }
  private cookiesInstalled = false
  private shieldWin: BrowserWindow | null = null
  private shieldOpenedAt = 0
  private shieldClosedAt = 0
  private sessionSaveTimer: NodeJS.Timeout | null = null
  private extensionPopup: BrowserWindow | null = null
  private extensionPopupId: string | null = null
  private extensionPopupClosedId: string | null = null
  private extensionPopupClosedAt = 0
  private panelWin: BrowserWindow | null = null
  private panelKind: PanelKind | null = null
  private panelOpenedAt = 0
  private panelClosedAt = 0
  private panelClosedKind: PanelKind | null = null
  private themeListenerInstalled = false

  private readonly privateWindow: boolean
  private readonly onNewPrivateWindow: () => void

  constructor(
    private readonly privacy: PrivacyEngine,
    private readonly downloads: DownloadManager,
    private readonly history: HistoryStore,
    private readonly bookmarks: BookmarkStore,
    private readonly zoom: ZoomStore,
    private readonly webapps: WebAppManager,
    private readonly extensions: ExtensionManager,
    options?: { privateWindow?: boolean; onNewPrivateWindow?: () => void }
  ) {
    this.privateWindow = !!options?.privateWindow
    this.onNewPrivateWindow = options?.onNewPrivateWindow ?? (() => {})
  }

  create(): void {
    WindowController.all.add(this)
    this.applyThemeSource()
    const win = new BrowserWindow({
      width: 1280,
      height: 840,
      minWidth: 620,
      minHeight: 420,
      frame: false,
      show: false,
      backgroundColor: themeWindowBackground(this.resolvedTheme()),
      title: 'Traffic',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: false,
        spellcheck: false
      }
    })
    this.win = win

    this.tabs = new TabManager(
      win,
      () => this.contentRect(),
      () => {
        if (!win.isDestroyed()) win.close()
      },
      this.privacy,
      this.zoom,
      {
        onVisit: (url, title) => this.history.add(url, title),
        onTitle: (url, title) => this.history.updateTitle(url, title),
        onTabsChanged: () => this.scheduleSessionSave()
      }
    )

    if (!this.cookiesInstalled) {
      const getPageUrl = (wcId: number): string | null => this.tabs?.getPageUrl(wcId) ?? null
      installThirdPartyCookieBlocking(session.defaultSession, getPageUrl)
      const privateSession = session.fromPartition(PRIVATE_PARTITION)
      installThirdPartyCookieBlocking(privateSession, getPageUrl)
      // Protection (ad/tracker blocking) also covers the in-memory private session.
      this.privacy.addSession(privateSession)
      this.cookiesInstalled = true
    }

    this.privacy.setUpdateHandler(({ wcId }) => {
      if (wcId) this.tabs?.onBlocked(wcId)
      else this.tabs?.refreshPrivacy()
      this.emitPrivacyState()
    })
    this.downloads.setUpdateHandler(() => this.emitDownloadsState())

    win.once('ready-to-show', () => {
      win.show()
      this.emitWindowState()
    })

    const emitState = (): void => this.emitWindowState()
    win.on('maximize', emitState)
    win.on('unmaximize', emitState)
    win.on('enter-full-screen', emitState)
    win.on('leave-full-screen', emitState)
    win.on('focus', () => {
      emitState()
      if (this.shieldWin && Date.now() - this.shieldOpenedAt > 150) {
        this.closeShieldOverlay(true)
      }
      if (this.panelWin && Date.now() - this.panelOpenedAt > 150) {
        this.closePanel(true)
      }
    })
    win.on('blur', emitState)
    win.on('restore', emitState)
    win.on('resize', () => {
      this.tabs?.layout()
      this.closeShieldOverlay()
      this.closeExtensionPopup()
      this.closePanel()
    })
    win.on('move', () => {
      this.closeShieldOverlay()
      this.closeExtensionPopup()
      this.closePanel()
    })
    win.on('minimize', () => {
      this.closeShieldOverlay()
      this.closeExtensionPopup()
      this.closePanel()
    })
    win.on('close', () => this.saveSessionNow())
    win.on('closed', () => {
      this.closeShieldOverlay()
      this.closeExtensionPopup()
      this.closePanel()
      this.win = null
      this.tabs = null
      WindowController.all.delete(this)
      this.unregisterIpc()
      this.history.flush()
      this.bookmarks.flush()
      this.zoom.flush()
      this.webapps.flush()
    })

    if (!this.themeListenerInstalled) {
      this.themeListenerInstalled = true
      // Follow Windows light/dark changes while the "Auto" theme is selected.
      nativeTheme.on('updated', () => {
        if (getSettings().theme === 'system') this.emitTheme()
      })
    }

    // F12 toggles DevTools for the browser chrome (handy during development).
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        win.webContents.toggleDevTools()
        event.preventDefault()
      }
    })

    this.registerIpc()

    if (process.env['ELECTRON_RENDERER_URL']) {
      void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'))
    }

    if (this.privateWindow) {
      this.tabs.createPrivate()
    } else {
      const saved = getSettings().restoreSession ? loadSession() : null
      if (saved && saved.tabs.length > 0) {
        this.tabs.restoreSession({ tabs: saved.tabs, activeIndex: saved.activeIndex })
      } else {
        this.tabs.create()
      }
    }
    this.emitPrivacyState()
    this.emitDownloadsState()
  }

  focus(): void {
    this.tabs?.focus()
  }

  private scheduleSessionSave(): void {
    if (this.sessionSaveTimer) return
    this.sessionSaveTimer = setTimeout(() => {
      this.sessionSaveTimer = null
      this.saveSessionNow()
    }, 600)
  }

  private saveSessionNow(): void {
    if (this.sessionSaveTimer) {
      clearTimeout(this.sessionSaveTimer)
      this.sessionSaveTimer = null
    }
    const tabs = this.tabs
    if (!tabs) return
    const restorable = tabs.getRestorable()
    saveSession({ ...restorable, savedAt: Date.now() })
  }

  private contentRect(): Rect {
    const win = this.win
    if (!win || win.isDestroyed()) return { x: 0, y: 0, width: 0, height: 0 }
    const [width, height] = win.getContentSize()
    return { x: 0, y: this.topHeight, width, height: Math.max(0, height - this.topHeight) }
  }

  private emitPrivacyState(): void {
    const state = this.privacy.getState()
    const win = this.win
    if (win && !win.isDestroyed()) win.webContents.send('privacy:state', state)
    if (this.shieldWin && !this.shieldWin.isDestroyed()) this.shieldWin.webContents.send('privacy:state', state)
  }

  private emitWindowState(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    const state: WindowState = {
      maximized: win.isMaximized(),
      focused: win.isFocused(),
      fullScreen: win.isFullScreen()
    }
    win.webContents.send('window:state', state)
  }

  private emitShieldState(open: boolean): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    win.webContents.send('shield:state', open)
  }

  private emitDownloadsState(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    const state: DownloadsIndicator = { active: this.downloads.hasActive() }
    win.webContents.send('downloads:state', state)
    if (this.panelWin && !this.panelWin.isDestroyed() && this.panelKind === 'downloads') {
      this.panelWin.webContents.send('downloads:state', state)
    }
  }

  private emitBookmarksState(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    win.webContents.send('bookmarks:state', this.bookmarks.list())
  }

  /* ---------- Shield popover overlay (rendered above tab views) ---------- */

  private toggleShieldOverlay(): void {
    if (this.shieldWin && !this.shieldWin.isDestroyed()) {
      this.closeShieldOverlay()
      return
    }
    if (Date.now() - this.shieldClosedAt < 300) return
    this.openShieldOverlay()
  }

  private openShieldOverlay(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    if (this.shieldWin && !this.shieldWin.isDestroyed()) return

    const bounds = win.getContentBounds()
    const popup = new BrowserWindow({
      parent: win,
      width: SHIELD_OVERLAY_WIDTH,
      height: SHIELD_OVERLAY_HEIGHT,
      x: Math.round(bounds.x + bounds.width - SHIELD_OVERLAY_WIDTH - 6),
      y: Math.round(bounds.y + 70),
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      roundedCorners: false,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: false,
        spellcheck: false
      }
    })
    this.shieldWin = popup
    this.shieldOpenedAt = Date.now()

    popup.once('ready-to-show', () => {
      if (popup.isDestroyed()) return
      popup.showInactive()
      popup.moveTop()
    })
    popup.on('closed', () => {
      if (this.shieldWin === popup) this.shieldWin = null
      this.emitShieldState(false)
    })
    popup.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault()
        this.closeShieldOverlay()
      }
    })

    if (process.env['ELECTRON_RENDERER_URL']) {
      void popup.loadURL(`${process.env['ELECTRON_RENDERER_URL']}?overlay=shield`)
    } else {
      void popup.loadFile(join(__dirname, '../renderer/index.html'), { query: { overlay: 'shield' } })
    }
    this.emitShieldState(true)
  }

  private closeShieldOverlay(fromFocus = false): void {
    const popup = this.shieldWin
    if (!popup) return
    this.shieldWin = null
    if (fromFocus) this.shieldClosedAt = Date.now()
    if (!popup.isDestroyed()) popup.close()
    this.emitShieldState(false)
  }

  /* ---------- Toolbar popover panels (downloads / extensions) ---------- */

  private emitPanelState(kind: PanelKind, open: boolean): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    win.webContents.send(PANEL_CHANNEL[kind], open)
  }

  private togglePanel(kind: PanelKind, rect?: Rect): void {
    if (this.panelWin && !this.panelWin.isDestroyed()) {
      const same = this.panelKind === kind
      this.closePanel()
      if (same) return
    } else if (this.panelClosedKind === kind && Date.now() - this.panelClosedAt < 300) {
      // The click that focused the main window already closed this panel.
      this.panelClosedKind = null
      return
    }
    this.openPanel(kind, rect)
  }

  private openPanel(kind: PanelKind, rect?: Rect): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    if (this.panelWin && !this.panelWin.isDestroyed()) this.closePanel()

    const width = PANEL_WIDTH[kind]
    const height = PANEL_HEIGHT[kind]
    const bounds = win.getContentBounds()
    let x = Math.round(bounds.x + bounds.width - width - 6)
    let y = Math.round(bounds.y + 70)
    if (rect && Number.isFinite(rect.x) && Number.isFinite(rect.y)) {
      // Anchor under the clicked toolbar element (e.g. the lock icon in the omnibox).
      x = Math.round(bounds.x + rect.x - 12)
      y = Math.round(bounds.y + rect.y + (Number.isFinite(rect.height) ? rect.height : 0) + 8)
    }
    x = Math.max(bounds.x + 6, Math.min(x, bounds.x + bounds.width - width - 6))
    y = Math.max(bounds.y + 6, Math.min(y, bounds.y + bounds.height - height - 6))
    const popup = new BrowserWindow({
      parent: win,
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      roundedCorners: false,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: false,
        spellcheck: false
      }
    })
    this.panelWin = popup
    this.panelKind = kind
    this.panelOpenedAt = Date.now()

    popup.once('ready-to-show', () => {
      if (popup.isDestroyed()) return
      popup.showInactive()
      popup.moveTop()
    })
    popup.on('closed', () => {
      if (this.panelWin === popup) {
        this.panelWin = null
        this.panelKind = null
      }
      this.emitPanelState(kind, false)
    })
    popup.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault()
        this.closePanel()
      }
    })

    if (process.env['ELECTRON_RENDERER_URL']) {
      void popup.loadURL(`${process.env['ELECTRON_RENDERER_URL']}?overlay=${kind}-panel`)
    } else {
      void popup.loadFile(join(__dirname, '../renderer/index.html'), { query: { overlay: `${kind}-panel` } })
    }
    this.emitPanelState(kind, true)
  }

  /* ---------- Site information (lock icon in the address bar) ---------- */

  private async buildSiteInfo(): Promise<SiteInfo | null> {
    const active = this.tabs?.getActiveInfo()
    if (!active) return null
    const { url, isPrivate } = active

    let protocol = ''
    let host = ''
    try {
      const parsed = new URL(url)
      protocol = parsed.protocol
      host = parsed.hostname
    } catch {
      // keep defaults for malformed URLs
    }

    const isInternal = protocol === 'traffic:'
    const origin = originOf(url)
    const secure = protocol === 'https:' || isInternal

    const snapshot = this.tabs?.snapshot()
    const activeTab = snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId)
    const targetSession = isPrivate ? session.fromPartition(PRIVATE_PARTITION) : session.defaultSession

    let cookieCount = 0
    if (origin) {
      try {
        cookieCount = (await targetSession.cookies.get({ url: origin })).length
      } catch {
        cookieCount = 0
      }
    }

    const permissions = origin
      ? SITE_PERMISSIONS.map((entry) => ({
          id: entry.id,
          label: entry.label,
          description: entry.description,
          state: permissionStore.get(origin, entry.id)
        }))
      : []

    return {
      url,
      host,
      origin,
      protocol,
      secure,
      isPrivate,
      isInternal,
      blockedCount: activeTab?.blockedCount ?? 0,
      cookieCount,
      permissions
    }
  }

  private async setSitePermission(permission: unknown, state: unknown): Promise<SiteInfo | null> {
    if (typeof permission !== 'string' || !SITE_PERMISSION_IDS.has(permission)) return this.buildSiteInfo()
    if (state !== 'allow' && state !== 'block' && state !== 'default') return this.buildSiteInfo()
    const active = this.tabs?.getActiveInfo()
    const origin = originOf(active?.url)
    if (!origin) return this.buildSiteInfo()
    permissionStore.set(origin, permission, state as PermissionDecision)
    return this.buildSiteInfo()
  }

  private async clearSiteData(): Promise<SiteInfo | null> {
    const active = this.tabs?.getActiveInfo()
    const origin = originOf(active?.url)
    if (active && origin) {
      const targetSession = active.isPrivate
        ? session.fromPartition(PRIVATE_PARTITION)
        : session.defaultSession
      try {
        await targetSession.clearStorageData({ origin })
      } catch (error) {
        console.error('[traffic] failed to clear site data:', error)
      }
    }
    return this.buildSiteInfo()
  }

  private closePanel(fromFocus = false): void {
    const popup = this.panelWin
    if (!popup) return
    // Ignore the focus bounce that happens right as the panel is being shown.
    if (fromFocus && Date.now() - this.panelOpenedAt < 150) return
    const kind = this.panelKind
    this.panelWin = null
    this.panelKind = null
    this.panelClosedKind = kind
    this.panelClosedAt = Date.now()
    if (!popup.isDestroyed()) popup.close()
    if (kind) this.emitPanelState(kind, false)
  }

  /* ---------- Themes ---------- */

  private resolvedTheme(): ResolvedTheme {
    const setting = getSettings().theme
    if (setting === 'system') return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
    return setting === 'dark' || setting === 'midnight' || setting === 'sand' ? setting : 'light'
  }

  private applyThemeSource(): void {
    const setting = getSettings().theme
    nativeTheme.themeSource = themeSourceFor(isThemeName(setting) ? setting : 'light')
  }

  private emitTheme(): void {
    const theme = this.resolvedTheme()
    const win = this.win
    if (win && !win.isDestroyed()) win.webContents.send('theme:state', theme)
    if (this.shieldWin && !this.shieldWin.isDestroyed()) this.shieldWin.webContents.send('theme:state', theme)
    if (this.extensionPopup && !this.extensionPopup.isDestroyed()) {
      this.extensionPopup.webContents.send('theme:state', theme)
    }
    if (this.panelWin && !this.panelWin.isDestroyed()) {
      this.panelWin.webContents.send('theme:state', theme)
    }
    // Internal pages (Start, Settings, ...) listen for the resolved theme via the internal bridge.
    for (const contents of webContents.getAllWebContents()) {
      if (!contents.isDestroyed()) contents.send('theme:changed', theme)
    }
  }

  /** Re-applies the saved theme after the setting changed. */
  private applyTheme(): void {
    this.applyThemeSource()
    const win = this.win
    if (win && !win.isDestroyed()) win.setBackgroundColor(themeWindowBackground(this.resolvedTheme()))
    this.emitTheme()
  }

  /* ---------- Extension popups (frameless child windows above tab views) ---------- */

  private emitExtensionActions(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    const actions = this.extensions.getActions()
    win.webContents.send('extensions:actions', actions)
    if (this.panelWin && !this.panelWin.isDestroyed() && this.panelKind === 'extensions') {
      this.panelWin.webContents.send('extensions:actions', actions)
    }
  }

  private readonly onPagePointerDown = (): void => {
    this.closePanel()
    this.closeShieldOverlay()
  }

  private extensionSummaries(): ExtensionSummary[] {
    return this.extensions.list().map((info) => ({
      id: info.id,
      name: info.name,
      version: info.version,
      description: info.description,
      enabled: info.enabled,
      loaded: info.loaded,
      error: info.error,
      icon: info.icon,
      actionIcon: info.actionIcon,
      actionTitle: info.actionTitle,
      popup: info.popup
    }))
  }

  private openExtensionPopup(id: string, rect: { x: number; y: number; width: number; height: number }): void {
    const win = this.win
    if (!win || win.isDestroyed()) return

    // Clicking the same toolbar button while its popup is open toggles it closed:
    // the popup blurred (and closed) when the main window took the click, so treat
    // a click right after closing the same popup as a toggle.
    if (!this.extensionPopup && this.extensionPopupClosedId === id && Date.now() - this.extensionPopupClosedAt < 320) {
      this.extensionPopupClosedId = null
      return
    }
    if (this.extensionPopup && !this.extensionPopup.isDestroyed()) {
      const same = this.extensionPopupId === id
      this.closeExtensionPopup()
      if (same) return
    }

    const action = this.extensions.getActions().find((entry) => entry.id === id)
    if (!action) return

    const bounds = win.getContentBounds()
    const rx = Number.isFinite(rect?.x) ? rect.x : bounds.width
    const rw = Number.isFinite(rect?.width) ? rect.width : 0
    const bottom = Number.isFinite(rect?.y)
      ? rect.y + (Number.isFinite(rect?.height) ? rect.height : 0)
      : 70
    const x = Math.max(
      bounds.x + 6,
      Math.min(Math.round(bounds.x + rx + rw - EXTENSION_POPUP_WIDTH), bounds.x + bounds.width - EXTENSION_POPUP_WIDTH - 6)
    )
    const y = Math.round(bounds.y + bottom + 6)

    const popup = new BrowserWindow({
      parent: win,
      width: EXTENSION_POPUP_WIDTH,
      height: EXTENSION_POPUP_HEIGHT,
      x,
      y,
      frame: false,
      show: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      title: action.title,
      backgroundColor: isDarkTheme(this.resolvedTheme()) ? '#202024' : '#ffffff',
      webPreferences: {
        session: session.defaultSession,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false
      }
    })
    this.extensionPopup = popup
    this.extensionPopupId = id

    popup.once('ready-to-show', () => {
      if (popup.isDestroyed()) return
      popup.show()
      popup.focus()
    })
    // Shrink/grow the window to the extension's own content, like Chrome does.
    popup.webContents.once('did-finish-load', () => {
      if (popup.isDestroyed()) return
      void popup.webContents
        .executeJavaScript(
          `(() => {
            const body = document.body
            if (!body) return { w: 0, h: 0 }
            const cs = getComputedStyle(body)
            const px = (v) => parseFloat(v) || 0
            const range = document.createRange()
            range.selectNodeContents(body)
            const rect = range.getBoundingClientRect()
            return {
              w: Math.ceil(rect.width + px(cs.paddingLeft) + px(cs.paddingRight) + px(cs.marginLeft) + px(cs.marginRight)),
              h: Math.ceil(rect.height + px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.marginTop) + px(cs.marginBottom))
            }
          })()`
        )
        .then((size: { w?: number; h?: number }) => {
          if (popup.isDestroyed()) return
          const w = Math.max(140, Math.min(Number(size?.w) || EXTENSION_POPUP_WIDTH, 760))
          const h = Math.max(50, Math.min(Number(size?.h) || EXTENSION_POPUP_HEIGHT, 620))
          popup.setContentSize(w, h)
          const nx = Math.max(
            bounds.x + 6,
            Math.min(Math.round(bounds.x + rx + rw - w), bounds.x + bounds.width - w - 6)
          )
          popup.setPosition(nx, y)
        })
        .catch(() => {
          // keep the default popup size
        })
    })
    popup.on('blur', () => {
      if (this.extensionPopup === popup) this.closeExtensionPopup()
    })
    popup.on('closed', () => {
      if (this.extensionPopup === popup) {
        this.extensionPopup = null
        this.extensionPopupId = null
      }
    })
    popup.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault()
        this.closeExtensionPopup()
      }
    })
    popup.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        this.tabs?.create(url)
        this.closeExtensionPopup()
      }
      return { action: 'deny' }
    })

    const target = `chrome-extension://${id}/${action.popup.replace(/^\/+/, '')}`
    void popup.loadURL(target).catch((error) => {
      console.error('[traffic] failed to open extension popup:', error)
      if (this.extensionPopup === popup) this.closeExtensionPopup()
    })
  }

  private closeExtensionPopup(): void {
    const popup = this.extensionPopup
    if (!popup) return
    this.extensionPopupClosedId = this.extensionPopupId
    this.extensionPopupClosedAt = Date.now()
    this.extensionPopup = null
    this.extensionPopupId = null
    if (!popup.isDestroyed()) popup.close()
  }

  /* ---------- Internal pages & menu ---------- */

  private openInternal(page: InternalPage): void {
    this.closePanel()
    const url = INTERNAL_URLS[page]
    if (url) this.tabs?.openInternalPage(url)
  }

  private zoomActive(action: ZoomAction): void {
    const activeId = this.tabs?.snapshot().activeTabId
    if (activeId) this.tabs?.zoom(activeId, action)
  }

  private canInstallCurrentApp(): boolean {
    const snapshot = this.tabs?.snapshot()
    const active = snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId)
    return !!active && /^https?:/i.test(active.url)
  }

  private splitViewMenuItem(): MenuItemConstructorOptions {
    const snapshot = this.tabs?.snapshot()
    const activeId = snapshot?.activeTabId
    const others = (snapshot?.tabs ?? []).filter((tab) => tab.id !== activeId)
    const submenu: MenuItemConstructorOptions[] = []
    if (snapshot?.splitTabId) {
      submenu.push({ label: 'Exit Split View', click: () => this.tabs?.exitSplit() })
      if (others.length > 0) submenu.push({ type: 'separator' })
    }
    if (others.length === 0) {
      submenu.push({ label: 'No other tabs to split with', enabled: false })
    } else {
      submenu.push({
        label: 'Split Active Tab With',
        enabled: !snapshot?.splitTabId,
        submenu: others.map((tab) => ({
          label: tab.title || tab.url || 'New Tab',
          click: () => this.tabs?.splitWith(tab.id)
        }))
      })
    }
    return { label: 'Split View', submenu }
  }

  /** Installs the active page as an app and opens its standalone window. */
  private installCurrentApp(): void {
    const snapshot = this.tabs?.snapshot()
    const active = snapshot?.tabs.find((tab) => tab.id === snapshot.activeTabId)
    if (!active || !/^https?:/i.test(active.url)) return
    const entry = this.webapps.install(active.url, active.title)
    if (entry) this.webapps.open(entry.id)
  }

  /** URL of the saved Start page background picture (with a cache-busting version). */
  private startBackgroundInfo(): { url: string | null } {
    const file = getSettings().startBackground
    if (!file || !existsSync(file)) return { url: null }
    let version = Date.now()
    try {
      version = Math.floor(statSync(file).mtimeMs)
    } catch {
      // keep timestamp fallback
    }
    return { url: `traffic://start-background/current?v=${version}` }
  }

  private async chooseStartBackground(): Promise<{
    ok: boolean
    canceled?: boolean
    error?: string
    url?: string | null
  }> {
    const win = this.win
    if (!win || win.isDestroyed()) return { ok: false, error: 'Window unavailable' }
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose a background picture',
      buttonLabel: 'Use picture',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'] }]
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true }

    const source = result.filePaths[0]
    const ext = extname(source).toLowerCase()
    const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']
    if (!allowed.includes(ext)) return { ok: false, error: 'Unsupported image format' }

    let size = 0
    try {
      size = statSync(source).size
    } catch {
      return { ok: false, error: 'Could not read that picture' }
    }
    if (size <= 0) return { ok: false, error: 'That picture is empty' }
    if (size > 40 * 1024 * 1024) return { ok: false, error: 'Pick a picture smaller than 40 MB' }

    try {
      const dir = join(app.getPath('userData'), 'start-backgrounds')
      mkdirSync(dir, { recursive: true })
      const dest = join(dir, `background-${Date.now()}${ext}`)
      copyFileSync(source, dest)
      const previous = getSettings().startBackground
      saveSettings({ startBackground: dest })
      if (previous && previous !== dest) {
        try {
          rmSync(previous, { force: true })
        } catch {
          // best-effort cleanup
        }
      }
      return { ok: true, url: this.startBackgroundInfo().url }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not save that picture' }
    }
  }

  private clearStartBackground(): { ok: boolean; url: null } {
    const previous = getSettings().startBackground
    saveSettings({ startBackground: null })
    if (previous) {
      try {
        rmSync(previous, { force: true })
      } catch {
        // best-effort cleanup
      }
    }
    return { ok: true, url: null }
  }

  private internalData(): Record<string, unknown> {
    return {
      settings: getSettings(),
      privacy: this.privacy.getState(),
      version: app.getVersion(),
      versions: { electron: process.versions.electron, chrome: process.versions.chrome },
      searchEngines: SEARCH_ENGINES,
      userData: app.getPath('userData')
    }
  }

  private registerIpc(): void {
    if (WindowController.globalIpcRegistered) return
    WindowController.globalIpcRegistered = true

    ipcMain.handle('window:minimize', () => {
      this.win?.minimize()
    })
    ipcMain.handle('window:toggleMaximize', () => {
      const win = this.win
      if (!win) return
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    })
    ipcMain.handle('window:close', () => {
      this.win?.close()
    })
    ipcMain.handle('window:newPrivate', () => {
      this.onNewPrivateWindow()
    })

    ipcMain.handle('window:getState', (): WindowState => {
      const win = this.win
      return {
        maximized: !!win?.isMaximized(),
        focused: !!win?.isFocused(),
        fullScreen: !!win?.isFullScreen()
      }
    })

    ipcMain.handle('theme:get', (): ResolvedTheme => this.resolvedTheme())
    ipcMain.handle('extensions:getActions', () => this.extensions.getActions())
    ipcMain.handle('extensions:openPopup', (_event, id: unknown, rect: unknown) => {
      if (typeof id !== 'string') return
      const r = (rect && typeof rect === 'object' ? rect : {}) as Record<string, unknown>
      this.openExtensionPopup(id, {
        x: Number(r.x),
        y: Number(r.y),
        width: Number(r.width),
        height: Number(r.height)
      })
    })
    ipcMain.handle('extensions:closePopup', () => this.closeExtensionPopup())

    ipcMain.handle('tabs:getState', () => {
      return this.tabs?.snapshot() ?? { tabs: [], activeTabId: null, splitTabId: null }
    })
    ipcMain.handle('tabs:create', (_event, url?: string) => {
      this.closeShieldOverlay()
      this.tabs?.create(typeof url === 'string' && url ? url : undefined)
    })
    ipcMain.handle('tabs:createPrivate', (_event, url?: string) => {
      this.closeShieldOverlay()
      this.tabs?.createPrivate(typeof url === 'string' && url ? url : undefined)
    })
    ipcMain.handle('tabs:close', (_event, id: string) => {
      this.tabs?.close(id)
    })
    ipcMain.handle('tabs:activate', (_event, id: string) => {
      this.tabs?.activate(id)
    })
    ipcMain.handle('tabs:navigate', (_event, id: string, input: string) => {
      this.tabs?.navigate(id, input)
    })
    ipcMain.handle('tabs:action', (_event, id: string, action: TabAction) => {
      this.tabs?.action(id, action)
    })
    ipcMain.handle('tabs:zoom', (_event, id: string, action: ZoomAction) => {
      if (action === 'in' || action === 'out' || action === 'reset') this.tabs?.zoom(id, action)
    })
    ipcMain.handle('tabs:contextMenu', (_event, id: string) => {
      if (typeof id === 'string') this.tabs?.showTabMenu(id)
    })
    ipcMain.handle('tabs:split', (_event, id: string) => {
      if (typeof id === 'string') this.tabs?.splitWith(id)
    })
    ipcMain.handle('tabs:exitSplit', () => {
      this.tabs?.exitSplit()
    })
    ipcMain.handle('tabs:sleepBackground', () => {
      this.tabs?.hibernateBackground()
    })

    ipcMain.handle('privacy:getState', (): PrivacyState => this.privacy.getState())
    ipcMain.handle('privacy:getSiteInfo', (): SitePrivacyInfo => {
      const active = this.tabs?.getActiveInfo()
      if (!active) {
        return { ...this.privacy.getState(), domain: '', count: 0, domains: [] }
      }
      return this.privacy.getSiteInfo(active.wcId, active.url)
    })
    ipcMain.handle('privacy:setEnabled', async (_event, enabled: boolean) => {
      await this.privacy.setEnabled(!!enabled)
    })

    ipcMain.handle('shield:toggle', () => this.toggleShieldOverlay())
    ipcMain.handle('shield:close', () => this.closeShieldOverlay())

    ipcMain.handle('menu:showShare', (_event, anchor: { x?: number; y?: number }) => {
      const win = this.win
      if (!win || win.isDestroyed()) return
      const snap = this.tabs?.snapshot()
      const active = snap?.tabs.find((t) => t.id === snap.activeTabId)
      const url = active?.url ?? ''
      const title = active?.title ?? ''
      const canShare = !!url && /^https?:/i.test(url)
      const template: MenuItemConstructorOptions[] = [
        {
          label: 'Copy Link',
          enabled: !!url,
          click: () => {
            if (url) clipboard.writeText(url)
          }
        },
        {
          label: 'Copy Title',
          enabled: !!title,
          click: () => {
            if (title) clipboard.writeText(title)
          }
        },
        { type: 'separator' },
        {
          label: 'Open in Default Browser',
          enabled: canShare,
          click: () => {
            if (canShare) void shell.openExternal(url)
          }
        }
      ]
      Menu.buildFromTemplate(template).popup({
        window: win,
        x: Math.round(Number(anchor?.x) || 0),
        y: Math.round(Number(anchor?.y) || 0)
      })
    })

    ipcMain.handle('menu:show', (_event, anchor: { x?: number; y?: number }) => {
      const win = this.win
      if (!win || win.isDestroyed()) return
      const template: MenuItemConstructorOptions[] = [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => this.tabs?.create() },
        {
          label: 'New Private Tab',
          accelerator: 'CmdOrCtrl+Shift+P',
          click: () => this.tabs?.createPrivate()
        },
        { type: 'separator' },
        {
          label: 'Tab Overview',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => this.openInternal('tabs')
        },
        this.splitViewMenuItem(),
        {
          label: 'Sleep Background Tabs',
          click: () => this.tabs?.hibernateBackground()
        },
        { type: 'separator' },
        { label: 'History', accelerator: 'CmdOrCtrl+H', click: () => this.openInternal('history') },
        { label: 'Bookmarks', accelerator: 'CmdOrCtrl+Shift+O', click: () => this.openInternal('bookmarks') },
        { label: 'Downloads', accelerator: 'CmdOrCtrl+J', click: () => this.openInternal('downloads') },
        { label: 'Extensions', click: () => this.openInternal('extensions') },
        { label: 'Apps', click: () => this.openInternal('apps') },
        {
          label: 'Install Current Page as App',
          enabled: this.canInstallCurrentApp(),
          click: () => this.installCurrentApp()
        },
        { type: 'separator' },
        {
          label: 'Zoom',
          submenu: [
            { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => this.zoomActive('in') },
            { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => this.zoomActive('out') },
            { label: 'Reset Zoom', accelerator: 'CmdOrCtrl+0', click: () => this.zoomActive('reset') }
          ]
        },
        { type: 'separator' },
        { label: 'Settings', click: () => this.openInternal('settings') },
        { type: 'separator' },
        { label: 'Quit Traffic', role: 'quit' }
      ]
      Menu.buildFromTemplate(template).popup({
        window: win,
        x: Math.round(Number(anchor?.x) || 0),
        y: Math.round(Number(anchor?.y) || 0)
      })
    })

    ipcMain.handle('downloads:getState', (): DownloadsIndicator => ({ active: this.downloads.hasActive() }))
    ipcMain.handle('downloads:list', (): DownloadInfo[] => this.downloads.list())
    ipcMain.handle('downloads:open', (_event, id: unknown) => {
      if (typeof id === 'string') this.downloads.open(id)
    })
    ipcMain.handle('downloads:showInFolder', (_event, id: unknown) => {
      if (typeof id === 'string') this.downloads.showInFolder(id)
    })
    ipcMain.handle('downloads:cancel', (_event, id: unknown) => {
      if (typeof id === 'string') this.downloads.cancel(id)
    })
    ipcMain.handle('downloads:panel:toggle', () => this.togglePanel('downloads'))
    ipcMain.handle('downloads:panel:close', () => this.closePanel())

    ipcMain.handle('extensions:list', (): ExtensionSummary[] => this.extensionSummaries())
    ipcMain.handle('extensions:setEnabled', async (_event, id: unknown, enabled: unknown) => {
      if (typeof id !== 'string') return this.extensionSummaries()
      await this.extensions.setEnabled(id, !!enabled)
      this.emitExtensionActions()
      return this.extensionSummaries()
    })
    ipcMain.handle('extensions:remove', async (_event, id: unknown) => {
      if (typeof id !== 'string') return this.extensionSummaries()
      await this.extensions.remove(id)
      this.emitExtensionActions()
      return this.extensionSummaries()
    })
    ipcMain.handle('extensions:panel:toggle', () => this.togglePanel('extensions'))
    ipcMain.handle('extensions:panel:close', () => this.closePanel())

    ipcMain.handle('siteInfo:get', () => this.buildSiteInfo())
    ipcMain.handle('siteInfo:setPermission', (_event, permission: unknown, state: unknown) =>
      this.setSitePermission(permission, state)
    )
    ipcMain.handle('siteInfo:clearData', () => this.clearSiteData())
    ipcMain.handle('siteInfo:panel:toggle', (_event, rect: unknown) => {
      const r = (rect && typeof rect === 'object' ? rect : {}) as Record<string, unknown>
      this.togglePanel('siteinfo', {
        x: Number(r.x),
        y: Number(r.y),
        width: Number(r.width),
        height: Number(r.height)
      })
    })
    ipcMain.handle('siteInfo:panel:close', () => this.closePanel())

    ipcMain.handle('bookmarks:getState', () => this.bookmarks.list())
    ipcMain.handle('bookmarks:toggle', (_event, url: string, title: string) => {
      const added = this.bookmarks.toggle(String(url ?? ''), String(title ?? ''))
      this.emitBookmarksState()
      return added
    })
    ipcMain.handle('bookmarks:remove', (_event, id: string) => {
      this.bookmarks.remove(String(id ?? ''))
      this.emitBookmarksState()
    })

    ipcMain.handle('find:start', (_event, text: string, forward?: boolean) => {
      this.tabs?.findStart(String(text ?? ''), forward !== false)
    })
    ipcMain.handle('find:next', (_event, text: string, forward: boolean) => {
      this.tabs?.findNext(String(text ?? ''), !!forward)
    })
    ipcMain.handle('find:stop', () => {
      this.tabs?.stopFind()
    })

    ipcMain.handle('internal:open', (_event, page: InternalPage) => {
      this.closeShieldOverlay()
      this.closePanel()
      this.openInternal(page)
    })
    ipcMain.handle('internal:getData', () => this.internalData())
    ipcMain.handle('internal:updateSettings', async (_event, patch: Record<string, unknown>) => {
      if (patch && typeof patch === 'object') {
        if ('protectionEnabled' in patch) await this.privacy.setEnabled(!!patch.protectionEnabled)
        if (typeof patch.searchEngine === 'string' && SEARCH_ENGINES.some((engine) => engine.id === patch.searchEngine)) {
          saveSettings({ searchEngine: patch.searchEngine })
        }
        if ('restoreSession' in patch) saveSettings({ restoreSession: !!patch.restoreSession })
        if ('autoHibernate' in patch) saveSettings({ autoHibernate: !!patch.autoHibernate })
        if ('theme' in patch && isThemeName(patch.theme)) {
          saveSettings({ theme: patch.theme })
          this.applyTheme()
        }
      }
      return this.internalData()
    })
    ipcMain.handle('internal:refreshFilters', async () => {
      await this.privacy.reload()
      return this.internalData()
    })
    ipcMain.handle('internal:getDownloads', () => this.downloads.list())
    ipcMain.handle('internal:openDownload', (_event, id: string) => this.downloads.open(id))
    ipcMain.handle('internal:showDownload', (_event, id: string) => this.downloads.showInFolder(id))
    ipcMain.handle('internal:cancelDownload', (_event, id: string) => this.downloads.cancel(id))
    ipcMain.handle('internal:openFolder', (_event, kind: string) => {
      if (kind === 'downloads') void shell.openPath(app.getPath('downloads'))
      else if (kind === 'userData') void shell.openPath(app.getPath('userData'))
    })

    ipcMain.handle('internal:getHistory', () => this.history.list())
    ipcMain.handle('internal:removeHistory', (_event, id: string) => {
      this.history.remove(String(id ?? ''))
    })
    ipcMain.handle('internal:clearHistory', () => {
      this.history.clear()
    })
    ipcMain.handle('internal:getBookmarks', () => this.bookmarks.list())
    ipcMain.handle('internal:removeBookmark', (_event, id: string) => {
      this.bookmarks.remove(String(id ?? ''))
      this.emitBookmarksState()
    })

    ipcMain.handle('internal:getTabs', () => this.tabs?.snapshot() ?? { tabs: [], activeTabId: null, splitTabId: null })
    ipcMain.handle('internal:activateTab', (_event, id: string) => {
      if (typeof id !== 'string') return
      const snapshot = this.tabs?.snapshot()
      if (!snapshot || id === snapshot.activeTabId) return
      const current = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId)
      const fromOverview = !!current && /^traffic:\/\/tabs\/?$/i.test(current.url)
      this.tabs?.activate(id)
      // Clicking a card in the Tab Overview switches away and closes the overview page.
      if (fromOverview && current) this.tabs?.close(current.id)
    })
    ipcMain.handle('internal:closeTab', (_event, id: string) => {
      if (typeof id === 'string') this.tabs?.close(id)
    })
    ipcMain.handle('internal:createTab', () => {
      this.tabs?.create()
    })
    ipcMain.handle('internal:groupTab', (_event, id: string, color: string) => {
      if (typeof id === 'string' && typeof color === 'string') this.tabs?.groupTab(id, color)
    })
    ipcMain.handle('internal:ungroupTab', (_event, id: string) => {
      if (typeof id === 'string') this.tabs?.ungroupTab(id)
    })

    ipcMain.handle('internal:getFavorites', () => favoriteStore.list())
    ipcMain.handle('internal:addFavorite', (_event, name: unknown, url: unknown) =>
      favoriteStore.add(String(name ?? ''), String(url ?? ''))
    )
    ipcMain.handle('internal:removeFavorite', (_event, id: unknown) => ({
      ok: true,
      favorites: favoriteStore.remove(String(id ?? ''))
    }))
    ipcMain.handle('internal:getStartBackground', () => this.startBackgroundInfo())
    ipcMain.handle('internal:chooseStartBackground', () => this.chooseStartBackground())
    ipcMain.handle('internal:clearStartBackground', () => this.clearStartBackground())

    ipcMain.handle('internal:getWebApps', () => this.webapps.list())
    ipcMain.handle('internal:openWebApp', (_event, id: string) => {
      if (typeof id === 'string') this.webapps.open(id)
      return this.webapps.list()
    })
    ipcMain.handle('internal:removeWebApp', (_event, id: string) => {
      if (typeof id === 'string') this.webapps.remove(id)
      return this.webapps.list()
    })
    ipcMain.handle('internal:installCurrentApp', (_event, url?: unknown, title?: unknown) => {
      if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
        const entry = this.webapps.install(url, typeof title === 'string' ? title : undefined)
        if (entry) this.webapps.open(entry.id)
      } else {
        this.installCurrentApp()
      }
      return this.webapps.list()
    })

    ipcMain.handle('internal:getExtensions', () => this.extensions.list())
    ipcMain.handle('internal:installExtensionDialog', async (_event, kind: string, preselectedPath?: unknown) => {
      const win = this.win
      if (!win || win.isDestroyed()) return { ok: false, error: 'Window unavailable' }
      if (kind === 'unpacked') {
        let dir = typeof preselectedPath === 'string' && preselectedPath ? preselectedPath : ''
        if (!dir) {
          const result = await dialog.showOpenDialog(win, {
            title: 'Choose an unpacked extension folder',
            buttonLabel: 'Load extension',
            properties: ['openDirectory']
          })
          if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true }
          dir = result.filePaths[0]
        }
        const result = await this.extensions.installUnpacked(dir)
        this.emitExtensionActions()
        return result
      }
      let file = typeof preselectedPath === 'string' && preselectedPath ? preselectedPath : ''
      if (!file) {
        const result = await dialog.showOpenDialog(win, {
          title: 'Choose a CRX extension package',
          buttonLabel: 'Install',
          properties: ['openFile'],
          filters: [{ name: 'Chrome extension', extensions: ['crx'] }]
        })
        if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true }
        file = result.filePaths[0]
      }
      const result = await this.extensions.installCrxFile(file)
      this.emitExtensionActions()
      return result
    })
    ipcMain.handle('internal:installExtensionFromStore', async (_event, input: unknown) => {
      if (typeof input !== 'string' || !input.trim()) return { ok: false, error: 'Enter an extension ID or Chrome Web Store link' }
      const result = await this.extensions.installFromStore(input)
      this.emitExtensionActions()
      return result
    })
    ipcMain.handle('internal:setExtensionEnabled', async (_event, id: unknown, enabled: unknown) => {
      if (typeof id !== 'string') return this.extensions.list()
      const list = await this.extensions.setEnabled(id, !!enabled)
      this.emitExtensionActions()
      return list
    })
    ipcMain.handle('internal:removeExtension', async (_event, id: unknown) => {
      if (typeof id !== 'string') return this.extensions.list()
      const list = await this.extensions.remove(id)
      this.emitExtensionActions()
      return list
    })

    ipcMain.on('page:pointerdown', this.onPagePointerDown)

    ipcMain.on('layout:setTopHeight', (_event, height: number) => {
      if (typeof height !== 'number' || !Number.isFinite(height)) return
      const next = Math.max(0, Math.round(height))
      if (next === this.topHeight) return
      this.topHeight = next
      this.tabs?.layout()
    })
  }

  private unregisterIpc(): void {
    if (!this.ipcRegistered) return
    this.ipcRegistered = false
    for (const channel of HANDLED_CHANNELS) ipcMain.removeHandler(channel)
    ipcMain.removeListener('page:pointerdown', this.onPagePointerDown)
    ipcMain.removeAllListeners('layout:setTopHeight')
  }
}
