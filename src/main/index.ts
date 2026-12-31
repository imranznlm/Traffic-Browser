import { app, components, session } from 'electron'
import { registerPrivilegedSchemes, registerProtocolHandlers } from './protocol'
import { PrivacyEngine } from './privacy'
import { DownloadManager } from './downloads'
import { HistoryStore } from './history'
import { BookmarkStore } from './bookmarks'
import { ZoomStore } from './zoom'
import { WebAppManager } from './webapps'
import { ExtensionManager } from './extensions'
import { WindowController } from './window'

// Keep app data in a dedicated folder under %APPDATA%.
app.setName('Traffic')
app.setPath('userData', `${app.getPath('appData')}\\Traffic`)

// Dev-only: allow inspecting the chrome renderer from external tooling.
if (!app.isPackaged) app.commandLine.appendSwitch('remote-debugging-port', '9222')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

registerPrivilegedSchemes()

const controllers = new Set<WindowController>()
let controller: WindowController | null = null
let privacyEngine: PrivacyEngine | null = null
let downloadManager: DownloadManager | null = null
let historyStore: HistoryStore | null = null
let bookmarkStore: BookmarkStore | null = null
let zoomStore: ZoomStore | null = null
let webAppManager: WebAppManager | null = null
let extensionManager: ExtensionManager | null = null

function createWindow(options?: { privateWindow?: boolean }): WindowController | null {
  if (!privacyEngine || !downloadManager || !historyStore || !bookmarkStore || !zoomStore || !webAppManager || !extensionManager) return null
  const c = new WindowController(
    privacyEngine,
    downloadManager,
    historyStore,
    bookmarkStore,
    zoomStore,
    webAppManager,
    extensionManager,
    { privateWindow: !!options?.privateWindow, onNewPrivateWindow: () => c.tabs?.createPrivate() }
  )
  controllers.add(c)
  c.create()
  if (!options?.privateWindow) controller = c
  return c
}

app.on('second-instance', () => {
  controller?.focus()
})

app.whenReady().then(async () => {
  registerProtocolHandlers()

  privacyEngine = new PrivacyEngine(session.defaultSession)
  void privacyEngine.init()

  downloadManager = new DownloadManager(session.defaultSession)
  downloadManager.init()

  historyStore = new HistoryStore()
  bookmarkStore = new BookmarkStore()
  zoomStore = new ZoomStore()
  webAppManager = new WebAppManager()
  extensionManager = new ExtensionManager()

  // castLabs ECS: install / update the Widevine CDM before opening any window.
  try {
    const ecs = components as typeof components & { start?: (options?: unknown) => void }
    if (ecs) {
      if (typeof ecs.start === 'function') ecs.start()
      await ecs.whenReady()
      console.log('[traffic] components ready:', ecs.status())
    }
  } catch (error) {
    console.error('[traffic] failed to prepare Widevine components:', error)
  }

  // Extensions must be loaded into the (persistent) default session before tabs open.
  await extensionManager.init(session.defaultSession)

  createWindow()
})

app.on('activate', () => {
  if (controller?.win) {
    controller.focus()
  } else {
    createWindow()
  }
})

app.on('before-quit', () => {
  webAppManager?.flush()
})

app.on('window-all-closed', () => {
  // Keep the app alive while web app windows remain open.
  if (process.platform !== 'darwin' && !webAppManager?.hasOpenWindows()) app.quit()
})
