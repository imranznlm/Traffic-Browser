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

export type ShortcutName = 'focus-omnibox' | 'find' | 'close-find' | 'toggle-bookmark'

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
}

export interface DownloadsIndicator {
  active: boolean
}

export interface DownloadsApi {
  getState(): Promise<DownloadsIndicator>
  onState(cb: (state: DownloadsIndicator) => void): () => void
}

export interface InternalApi {
  open(page: InternalPage): Promise<void>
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
  extensions: {
    getActions(): Promise<ExtensionAction[]>
    openPopup(id: string, rect: Rect): Promise<void>
    closePopup(): Promise<void>
    onActions(cb: (actions: ExtensionAction[]) => void): () => void
  }
}
