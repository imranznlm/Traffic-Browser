export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface TabState {
  id: string
  title: string
  url: string
  faviconUrl: string | null
  isLoading: boolean
  canGoBack: boolean
  canGoForward: boolean
  isSecure: boolean
  isAudible: boolean
  isPrivate: boolean
  isHibernated: boolean
  groupId: string | null
  groupName: string | null
  groupColor: string | null
  blockedCount: number
  zoomFactor: number
}

export interface TabsSnapshot {
  tabs: TabState[]
  activeTabId: string | null
  splitTabId: string | null
}

export interface TabGroupInfo {
  id: string
  name: string
  color: string
}

export interface WebAppEntry {
  id: string
  name: string
  url: string
  createdAt: number
}

export interface WindowState {
  maximized: boolean
  focused: boolean
  fullScreen: boolean
}

/** User-selectable theme setting; `system` follows the Windows app theme. */
export type ThemeName = 'light' | 'dark' | 'midnight' | 'sand' | 'system'
/** Concrete theme a window should paint with (after resolving `system`). */
export type ResolvedTheme = 'light' | 'dark' | 'midnight' | 'sand'

/** Height/spacing of the tab strip in the title bar. */
export type TabBarDensity = 'compact' | 'standard' | 'relaxed'

/** A Start page favorite shortcut. */
export interface FavoriteEntry {
  id: string
  name: string
  url: string
  /** CSS background value for the fallback letter tile. */
  color: string
}

export interface FavoritesUpdate {
  ok: boolean
  error?: string
  favorites: FavoriteEntry[]
}

export interface ExtensionAction {
  id: string
  name: string
  title: string
  icon: string | null
  popup: string
}

export type TabAction = 'back' | 'forward' | 'reload' | 'stop' | 'home'
export type ZoomAction = 'in' | 'out' | 'reset'

export type ShortcutName = 'focus-omnibox' | 'find' | 'close-find' | 'toggle-bookmark' | 'new-private-window'

export type InternalPage =
  | 'settings'
  | 'downloads'
  | 'extensions'
  | 'history'
  | 'bookmarks'
  | 'tabs'
  | 'apps'

export interface PrivacyState {
  enabled: boolean
  ready: boolean
  totalBlocked: number
}

export interface BlockedDomain {
  hostname: string
  count: number
}

export interface SitePrivacyInfo {
  enabled: boolean
  ready: boolean
  domain: string
  count: number
  domains: BlockedDomain[]
}

export interface HistoryEntry {
  id: string
  url: string
  title: string
  visitedAt: number
}

export interface BookmarkEntry {
  id: string
  url: string
  title: string
  addedAt: number
}

export interface FindResult {
  activeMatchOrdinal: number
  matches: number
  finalUpdate: boolean
}

export interface PrivacyApi {
  getState(): Promise<PrivacyState>
  getSiteInfo(): Promise<SitePrivacyInfo>
  setEnabled(enabled: boolean): Promise<void>
  onState(cb: (state: PrivacyState) => void): () => void
}

export interface ShieldApi {
  toggle(): Promise<void>
  close(): Promise<void>
  onState(cb: (open: boolean) => void): () => void
}

export interface MenuApi {
  show(x: number, y: number): Promise<void>
  showShare(x: number, y: number): Promise<void>
}

export interface DownloadsIndicator {
  active: boolean
}

export type DownloadStatus = 'progressing' | 'completed' | 'cancelled' | 'interrupted'

export interface DownloadInfo {
  id: string
  filename: string
  url: string
  savePath: string
  state: DownloadStatus
  receivedBytes: number
  totalBytes: number
  startedAt: number
}

export interface DownloadsApi {
  getState(): Promise<DownloadsIndicator>
  onState(cb: (state: DownloadsIndicator) => void): () => void
  list(): Promise<DownloadInfo[]>
  open(id: string): Promise<void>
  showInFolder(id: string): Promise<void>
  cancel(id: string): Promise<void>
  togglePanel(): Promise<void>
  closePanel(): Promise<void>
  onPanel(cb: (open: boolean) => void): () => void
}

/** Lean view of an installed extension used by the toolbar popover. */
export interface ExtensionSummary {
  id: string
  name: string
  version: string
  description: string
  enabled: boolean
  loaded: boolean
  error: string | null
  icon: string | null
  actionIcon: string | null
  actionTitle: string | null
  popup: string | null
}

export interface ExtensionsApi {
  getActions(): Promise<ExtensionAction[]>
  openPopup(id: string, rect: Rect): Promise<void>
  closePopup(): Promise<void>
  onActions(cb: (actions: ExtensionAction[]) => void): () => void
  list(): Promise<ExtensionSummary[]>
  setEnabled(id: string, enabled: boolean): Promise<ExtensionSummary[]>
  remove(id: string): Promise<ExtensionSummary[]>
  togglePanel(): Promise<void>
  closePanel(): Promise<void>
  onPanel(cb: (open: boolean) => void): () => void
}

export interface InternalApi {
  open(page: InternalPage): Promise<void>
}

export type SitePermissionState = 'allow' | 'block' | 'default'

export interface SitePermissionInfo {
  id: string
  label: string
  description: string
  state: SitePermissionState
}

export interface SiteInfo {
  url: string
  host: string
  origin: string
  protocol: string
  secure: boolean
  isPrivate: boolean
  isInternal: boolean
  blockedCount: number
  cookieCount: number
  permissions: SitePermissionInfo[]
}

export interface SiteInfoApi {
  get(): Promise<SiteInfo | null>
  setPermission(permission: string, state: SitePermissionState): Promise<SiteInfo | null>
  clearData(): Promise<SiteInfo | null>
  togglePanel(rect: Rect): Promise<void>
  closePanel(): Promise<void>
  onPanel(cb: (open: boolean) => void): () => void
}

export interface BookmarksApi {
  getState(): Promise<BookmarkEntry[]>
  toggle(url: string, title: string): Promise<boolean>
  remove(id: string): Promise<void>
  onState(cb: (bookmarks: BookmarkEntry[]) => void): () => void
}

export interface FindApi {
  start(text: string, forward?: boolean): Promise<void>
  next(forward: boolean): Promise<void>
  stop(): Promise<void>
  onResult(cb: (result: FindResult) => void): () => void
}

export interface TrafficApi {
  window: {
    minimize(): Promise<void>
    toggleMaximize(): Promise<void>
    close(): Promise<void>
    getState(): Promise<WindowState>
    newPrivate(): Promise<void>
    onState(cb: (state: WindowState) => void): () => void
  }
  tabs: {
    getState(): Promise<TabsSnapshot>
    create(url?: string): Promise<void>
    createPrivate(url?: string): Promise<void>
    close(id: string): Promise<void>
    activate(id: string): Promise<void>
    navigate(id: string, input: string): Promise<void>
    action(id: string, action: TabAction): Promise<void>
    zoom(id: string, action: ZoomAction): Promise<void>
    contextMenu(id: string): Promise<void>
    split(id: string): Promise<void>
    exitSplit(): Promise<void>
    sleepBackground(): Promise<void>
    onState(cb: (snapshot: TabsSnapshot) => void): () => void
  }
  privacy: PrivacyApi
  shield: ShieldApi
  menu: MenuApi
  downloads: DownloadsApi
  siteInfo: SiteInfoApi
  internal: InternalApi
  bookmarks: BookmarksApi
  find: FindApi
  layout: {
    setTopHeight(height: number): void
  }
  shortcuts: {
    on(cb: (name: ShortcutName) => void): () => void
  }
  theme: {
    get(): Promise<ResolvedTheme>
    onState(cb: (theme: ResolvedTheme) => void): () => void
  }
  extensions: ExtensionsApi
}
