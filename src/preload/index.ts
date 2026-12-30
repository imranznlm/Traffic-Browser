import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type {
  BookmarkEntry,
  DownloadsIndicator,
  ExtensionAction,
  FindResult,
  InternalPage,
  PrivacyState,
  Rect,
  ResolvedTheme,
  ShortcutName,
  TabAction,
  TabsSnapshot,
  TrafficApi,
  WindowState,
  ZoomAction
} from '@shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: TrafficApi = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    close: () => ipcRenderer.invoke('window:close'),
    getState: () => ipcRenderer.invoke('window:getState'),
    onState: (cb) => subscribe<WindowState>('window:state', cb)
  },
  tabs: {
    getState: () => ipcRenderer.invoke('tabs:getState'),
    create: (url) => ipcRenderer.invoke('tabs:create', url),
    createPrivate: (url) => ipcRenderer.invoke('tabs:createPrivate', url),
    close: (id) => ipcRenderer.invoke('tabs:close', id),
    activate: (id) => ipcRenderer.invoke('tabs:activate', id),
    navigate: (id, input) => ipcRenderer.invoke('tabs:navigate', id, input),
    action: (id, action: TabAction) => ipcRenderer.invoke('tabs:action', id, action),
    zoom: (id, action: ZoomAction) => ipcRenderer.invoke('tabs:zoom', id, action),
    contextMenu: (id) => ipcRenderer.invoke('tabs:contextMenu', id),
    split: (id) => ipcRenderer.invoke('tabs:split', id),
    exitSplit: () => ipcRenderer.invoke('tabs:exitSplit'),
    sleepBackground: () => ipcRenderer.invoke('tabs:sleepBackground'),
    onState: (cb) => subscribe<TabsSnapshot>('tabs:state', cb)
  },
  privacy: {
    getState: () => ipcRenderer.invoke('privacy:getState'),
    getSiteInfo: () => ipcRenderer.invoke('privacy:getSiteInfo'),
    setEnabled: (enabled) => ipcRenderer.invoke('privacy:setEnabled', enabled),
    onState: (cb) => subscribe<PrivacyState>('privacy:state', cb)
  },
  shield: {
    toggle: () => ipcRenderer.invoke('shield:toggle'),
    close: () => ipcRenderer.invoke('shield:close'),
    onState: (cb) => subscribe<boolean>('shield:state', cb)
  },
  menu: {
    show: (x, y) => ipcRenderer.invoke('menu:show', { x, y })
  },
  downloads: {
    getState: () => ipcRenderer.invoke('downloads:getState'),
    onState: (cb) => subscribe<DownloadsIndicator>('downloads:state', cb)
  },
  internal: {
    open: (page: InternalPage) => ipcRenderer.invoke('internal:open', page)
  },
  bookmarks: {
    getState: () => ipcRenderer.invoke('bookmarks:getState'),
    toggle: (url, title) => ipcRenderer.invoke('bookmarks:toggle', url, title),
    remove: (id) => ipcRenderer.invoke('bookmarks:remove', id),
    onState: (cb) => subscribe<BookmarkEntry[]>('bookmarks:state', cb)
  },
  find: {
    start: (text, forward) => ipcRenderer.invoke('find:start', text, forward ?? true),
    next: (forward) => ipcRenderer.invoke('find:next', forward),
    stop: () => ipcRenderer.invoke('find:stop'),
    onResult: (cb) => subscribe<FindResult>('find:result', cb)
  },
  layout: {
    setTopHeight: (height) => ipcRenderer.send('layout:setTopHeight', height)
  },
  shortcuts: {
    on: (cb) => subscribe<ShortcutName>('shortcut', cb)
  },
  theme: {
    get: () => ipcRenderer.invoke('theme:get'),
    onState: (cb) => subscribe<ResolvedTheme>('theme:state', cb)
  },
  extensions: {
    getActions: () => ipcRenderer.invoke('extensions:getActions'),
    openPopup: (id: string, rect: Rect) => ipcRenderer.invoke('extensions:openPopup', id, rect),
    closePopup: () => ipcRenderer.invoke('extensions:closePopup'),
    onActions: (cb) => subscribe<ExtensionAction[]>('extensions:actions', cb)
  }
}

contextBridge.exposeInMainWorld('traffic', api)
