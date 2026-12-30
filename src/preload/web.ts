// Injected into every web page before its own scripts run (isolated world).
// Kept intentionally conservative: hide obvious automation markers without
// changing values that legitimately vary between browsers, so sites don't break.

import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'

const defineGetter = (target: object, property: string, value: unknown): void => {
  try {
    Object.defineProperty(target, property, { get: () => value, configurable: true })
  } catch {
    // ignore non-configurable properties
  }
}

try {
  if (navigator.webdriver) defineGetter(navigator, 'webdriver', undefined)
} catch {
  // ignore
}

// Only built-in traffic:// pages get the internal admin bridge.
if (location.protocol === 'traffic:') {
  contextBridge.exposeInMainWorld('trafficInternal', {
    getData: () => ipcRenderer.invoke('internal:getData'),
    updateSettings: (patch: Record<string, unknown>) => ipcRenderer.invoke('internal:updateSettings', patch),
    refreshFilters: () => ipcRenderer.invoke('internal:refreshFilters'),
    getDownloads: () => ipcRenderer.invoke('internal:getDownloads'),
    openDownload: (id: string) => ipcRenderer.invoke('internal:openDownload', id),
    showDownload: (id: string) => ipcRenderer.invoke('internal:showDownload', id),
    cancelDownload: (id: string) => ipcRenderer.invoke('internal:cancelDownload', id),
    openFolder: (kind: string) => ipcRenderer.invoke('internal:openFolder', kind),
    getHistory: () => ipcRenderer.invoke('internal:getHistory'),
    removeHistory: (id: string) => ipcRenderer.invoke('internal:removeHistory', id),
    clearHistory: () => ipcRenderer.invoke('internal:clearHistory'),
    getBookmarks: () => ipcRenderer.invoke('internal:getBookmarks'),
    removeBookmark: (id: string) => ipcRenderer.invoke('internal:removeBookmark', id),
    getTabs: () => ipcRenderer.invoke('internal:getTabs'),
    activateTab: (id: string) => ipcRenderer.invoke('internal:activateTab', id),
    closeTab: (id: string) => ipcRenderer.invoke('internal:closeTab', id),
    createTab: () => ipcRenderer.invoke('internal:createTab'),
    getWebApps: () => ipcRenderer.invoke('internal:getWebApps'),
    openWebApp: (id: string) => ipcRenderer.invoke('internal:openWebApp', id),
    removeWebApp: (id: string) => ipcRenderer.invoke('internal:removeWebApp', id),
    installCurrentApp: (url?: string, title?: string) => ipcRenderer.invoke('internal:installCurrentApp', url, title),
    groupTab: (id: string, color: string) => ipcRenderer.invoke('internal:groupTab', id, color),
    ungroupTab: (id: string) => ipcRenderer.invoke('internal:ungroupTab', id),
    getExtensions: () => ipcRenderer.invoke('internal:getExtensions'),
    installExtensionDialog: (kind: string, preselectedPath?: string) =>
      ipcRenderer.invoke('internal:installExtensionDialog', kind, preselectedPath),
    installExtensionFromStore: (input: string) => ipcRenderer.invoke('internal:installExtensionFromStore', input),
    setExtensionEnabled: (id: string, enabled: boolean) =>
      ipcRenderer.invoke('internal:setExtensionEnabled', id, enabled),
    removeExtension: (id: string) => ipcRenderer.invoke('internal:removeExtension', id),
    onThemeChange: (cb: (theme: string) => void) => {
      const listener = (_event: IpcRendererEvent, theme: string): void => cb(theme)
      ipcRenderer.on('theme:changed', listener)
      return () => {
        ipcRenderer.removeListener('theme:changed', listener)
      }
    }
  })
}
