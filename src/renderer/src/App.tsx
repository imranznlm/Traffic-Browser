import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { BookmarkEntry, ExtensionAction, PrivacyState, Rect, TabsSnapshot, WindowState } from '@shared/types'
import { TrafficLights } from './components/TrafficLights'
import { Omnibox } from './components/Omnibox'
import { TabBar } from './components/TabBar'
import { ShieldButton } from './components/Shield'
import { FindBar } from './components/FindBar'
import {
  BackIcon,
  DownloadIcon,
  ForwardIcon,
  MenuIcon,
  PuzzleIcon,
  ReloadIcon,
  ShareIcon,
  StarFilledIcon,
  StarIcon,
  StopIcon
} from './components/Icons'

export default function App() {
  const [snapshot, setSnapshot] = useState<TabsSnapshot>({ tabs: [], activeTabId: null, splitTabId: null })
  const [winState, setWinState] = useState<WindowState>({ maximized: false, focused: true, fullScreen: false })
  const [privacy, setPrivacy] = useState<PrivacyState>({ enabled: true, ready: false, totalBlocked: 0 })
  const [shieldOpen, setShieldOpen] = useState(false)
  const [downloadsActive, setDownloadsActive] = useState(false)
  const [downloadsPanelOpen, setDownloadsPanelOpen] = useState(false)
  const [extensionsPanelOpen, setExtensionsPanelOpen] = useState(false)
  const [siteInfoOpen, setSiteInfoOpen] = useState(false)
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>([])
  const [extensionActions, setExtensionActions] = useState<ExtensionAction[]>([])
  const [findOpen, setFindOpen] = useState(false)
  const [focusOmnibox, setFocusOmnibox] = useState(false)
  const headerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const offTabs = window.traffic.tabs.onState(setSnapshot)
    const offWin = window.traffic.window.onState(setWinState)
    const offPrivacy = window.traffic.privacy.onState(setPrivacy)
    const offShield = window.traffic.shield.onState(setShieldOpen)
    const offDownloads = window.traffic.downloads.onState((state) => setDownloadsActive(state.active))
    const offBookmarks = window.traffic.bookmarks.onState(setBookmarks)
    const offExtensionActions = window.traffic.extensions.onActions(setExtensionActions)
    const offDownloadsPanel = window.traffic.downloads.onPanel(setDownloadsPanelOpen)
    const offExtensionsPanel = window.traffic.extensions.onPanel(setExtensionsPanelOpen)
    const offSiteInfo = window.traffic.siteInfo.onPanel(setSiteInfoOpen)
    void window.traffic.tabs.getState().then(setSnapshot)
    void window.traffic.window.getState().then(setWinState)
    void window.traffic.privacy.getState().then(setPrivacy)
    void window.traffic.downloads.getState().then((state) => setDownloadsActive(state.active))
    void window.traffic.bookmarks.getState().then(setBookmarks)
    void window.traffic.extensions.getActions().then(setExtensionActions)
    return () => {
      offTabs()
      offWin()
      offPrivacy()
      offShield()
      offDownloads()
      offBookmarks()
      offExtensionActions()
      offDownloadsPanel()
      offExtensionsPanel()
      offSiteInfo()
    }
  }, [])

  const toggleSiteInfo = useCallback((rect: Rect) => {
    void window.traffic.siteInfo.togglePanel(rect)
  }, [])

  // Escape while the site information panel is open (even when focus stays in the chrome).
  useEffect(() => {
    if (!siteInfoOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') void window.traffic.siteInfo.closePanel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [siteInfoOpen])

  // Clicking anywhere in the browser chrome dismisses any open popover.
  const anyPopoverOpen = shieldOpen || downloadsPanelOpen || extensionsPanelOpen || siteInfoOpen
  useEffect(() => {
    if (!anyPopoverOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null
      // The shield button toggles itself in its click handler; don't pre-close it here.
      if (shieldOpen && !target?.closest('.shield-chip')) void window.traffic.shield.close()
      if (downloadsPanelOpen) void window.traffic.downloads.closePanel()
      if (extensionsPanelOpen) void window.traffic.extensions.closePanel()
      if (siteInfoOpen) void window.traffic.siteInfo.closePanel()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [shieldOpen, downloadsPanelOpen, extensionsPanelOpen, siteInfoOpen, anyPopoverOpen])

  const toggleShield = useCallback(() => {
    void window.traffic.shield.toggle()
  }, [])

  // Tell the main process where the web content starts so tab views can be positioned under the chrome.
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const report = (): void => window.traffic.layout.setTopHeight(Math.round(el.getBoundingClientRect().height))
    report()
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const activeTab = snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null
  const isHttp = !!activeTab && /^https?:/i.test(activeTab.url)
  const isBookmarked = !!activeTab && bookmarks.some((entry) => entry.url === activeTab.url)

  const createTab = useCallback(() => {
    setFocusOmnibox(true)
    void window.traffic.tabs.create()
  }, [])
  const closeTab = useCallback((id: string) => void window.traffic.tabs.close(id), [])
  const activateTab = useCallback((id: string) => void window.traffic.tabs.activate(id), [])

  const toggleBookmark = useCallback(() => {
    if (!activeTab || !/^https?:/i.test(activeTab.url)) return
    void window.traffic.bookmarks.toggle(activeTab.url, activeTab.title)
  }, [activeTab])

  // Switching tabs closes the find bar (main also stops the search session).
  useEffect(() => {
    setFindOpen(false)
  }, [activeTab?.id])

  // Shortcut events forwarded from the page views (the main process owns keys pressed inside pages).
  useEffect(() => {
    return window.traffic.shortcuts.on((name) => {
      if (name === 'find') {
        setFindOpen(true)
      } else if (name === 'close-find') {
        setFindOpen(false)
      } else if (name === 'toggle-bookmark') {
        toggleBookmark()
      } else if (name === 'new-private-window') {
        void window.traffic.window.newPrivate()
      }
    })
  }, [toggleBookmark])

  // Shortcuts while focus is inside the browser chrome (tab views handle their own in main).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const ctrl = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      const active = snapshot.activeTabId

      if (event.key === 'Escape' && findOpen) {
        event.preventDefault()
        void window.traffic.find.stop()
        setFindOpen(false)
      } else if (ctrl && !event.shiftKey && key === 't') {
        event.preventDefault()
        setFocusOmnibox(true)
        void window.traffic.tabs.create()
      } else if (ctrl && event.shiftKey && key === 'p') {
        event.preventDefault()
        setFocusOmnibox(true)
        void window.traffic.tabs.createPrivate()
      } else if (ctrl && event.shiftKey && key === 'n') {
        event.preventDefault()
        void window.traffic.window.newPrivate()
      } else if (ctrl && event.shiftKey && key === 't') {
        event.preventDefault()
      } else if (ctrl && key === 'w') {
        event.preventDefault()
        if (active) void window.traffic.tabs.close(active)
      } else if (ctrl && key === 'j') {
        event.preventDefault()
        void window.traffic.internal.open('downloads')
      } else if (ctrl && !event.shiftKey && key === 'h') {
        event.preventDefault()
        void window.traffic.internal.open('history')
      } else if (ctrl && event.shiftKey && key === 'o') {
        event.preventDefault()
        void window.traffic.internal.open('bookmarks')
      } else if (ctrl && event.shiftKey && key === 'a') {
        event.preventDefault()
        void window.traffic.internal.open('tabs')
      } else if (ctrl && key === 'd') {
        event.preventDefault()
        toggleBookmark()
      } else if (ctrl && key === 'f') {
        event.preventDefault()
        setFindOpen(true)
      } else if (ctrl && (key === '=' || key === '+')) {
        event.preventDefault()
        if (active) void window.traffic.tabs.zoom(active, 'in')
      } else if (ctrl && key === '-') {
        event.preventDefault()
        if (active) void window.traffic.tabs.zoom(active, 'out')
      } else if (ctrl && key === '0') {
        event.preventDefault()
        if (active) void window.traffic.tabs.zoom(active, 'reset')
      } else if ((ctrl && key === 'r') || key === 'f5') {
        event.preventDefault()
        if (active) void window.traffic.tabs.action(active, 'reload')
      } else if (ctrl && key === 'tab') {
        event.preventDefault()
        if (!active || snapshot.tabs.length < 2) return
        const index = snapshot.tabs.findIndex((tab) => tab.id === active)
        const step = event.shiftKey ? -1 : 1
        const next = snapshot.tabs[(index + step + snapshot.tabs.length) % snapshot.tabs.length]
        void window.traffic.tabs.activate(next.id)
      } else if (event.altKey && (key === 'arrowleft' || key === 'arrowright') && active) {
        event.preventDefault()
        void window.traffic.tabs.action(active, key === 'arrowleft' ? 'back' : 'forward')
      } else if (ctrl && /^[1-9]$/.test(key)) {
        const target = key === '9' ? snapshot.tabs[snapshot.tabs.length - 1] : snapshot.tabs[Number(key) - 1]
        if (target) {
          event.preventDefault()
          void window.traffic.tabs.activate(target.id)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [snapshot, findOpen, toggleBookmark])

  const handleDoubleClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).closest('button, input, [role="tab"]')) return
    void window.traffic.window.toggleMaximize()
  }

  const openMenu = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    void window.traffic.menu.show(Math.round(rect.right - 4), Math.round(rect.bottom + 4))
  }

  const openExtension = useCallback((action: ExtensionAction, event: ReactMouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    void window.traffic.extensions.openPopup(action.id, {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height
    })
  }, [])

  const zoomed = !!activeTab && Math.abs(activeTab.zoomFactor - 1) > 0.01

  return (
    <div
      className={`app ${winState.focused ? '' : 'window-inactive'} ${activeTab?.isPrivate ? 'private-active' : ''}`}
    >
      <header className="chrome" ref={headerRef}>
        <div className="titlebar" onDoubleClick={handleDoubleClick}>
          <TrafficLights focused={winState.focused} maximized={winState.maximized} />
          <TabBar snapshot={snapshot} onActivate={activateTab} onClose={closeTab} onNew={createTab} />
          <div className="titlebar-drag" aria-hidden="true" />
        </div>

        <div className="toolbar" onDoubleClick={handleDoubleClick}>
          <div className="nav-buttons">
            <button
              type="button"
              className="tool-btn"
              disabled={!activeTab?.canGoBack}
              title="Back (Alt+←)"
              aria-label="Back"
              onClick={() => activeTab && void window.traffic.tabs.action(activeTab.id, 'back')}
            >
              <BackIcon />
            </button>
            <button
              type="button"
              className="tool-btn"
              disabled={!activeTab?.canGoForward}
              title="Forward (Alt+→)"
              aria-label="Forward"
              onClick={() => activeTab && void window.traffic.tabs.action(activeTab.id, 'forward')}
            >
              <ForwardIcon />
            </button>
            <button
              type="button"
              className="tool-btn"
              disabled={!activeTab}
              title={activeTab?.isLoading ? 'Stop loading' : 'Reload (Ctrl+R)'}
              aria-label={activeTab?.isLoading ? 'Stop loading' : 'Reload'}
              onClick={() =>
                activeTab && void window.traffic.tabs.action(activeTab.id, activeTab.isLoading ? 'stop' : 'reload')
              }
            >
              {activeTab?.isLoading ? <StopIcon /> : <ReloadIcon />}
            </button>
          </div>

          <Omnibox
            tab={activeTab}
            siteInfoOpen={siteInfoOpen}
            onSiteInfoClick={toggleSiteInfo} autoFocus={focusOmnibox} onAutoFocusDone={() => setFocusOmnibox(false)}
            actions={
              <>
                {zoomed && activeTab && (
                  <button
                    type="button"
                    className="zoom-chip"
                    title="Reset zoom (Ctrl+0)"
                    aria-label={`Zoom ${Math.round(activeTab.zoomFactor * 100)} percent, click to reset`}
                    onClick={() => void window.traffic.tabs.zoom(activeTab.id, 'reset')}
                  >
                    {Math.round(activeTab.zoomFactor * 100)}%
                  </button>
                )}
                {isHttp && (
                  <>
                    <button
                      type="button"
                      className="omni-star"
                      title="Share"
                      aria-label="Share"
                      onClick={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect()
                        void window.traffic.menu.showShare(Math.round(rect.right - 4), Math.round(rect.bottom + 4))
                      }}
                    >
                      <ShareIcon />
                    </button>
                    <button
                      type="button"
                      className={`omni-star ${isBookmarked ? 'is-active' : ''}`}
                      title={isBookmarked ? 'Remove bookmark (Ctrl+D)' : 'Bookmark this page (Ctrl+D)'}
                      aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                      aria-pressed={isBookmarked}
                      onClick={toggleBookmark}
                    >
                      {isBookmarked ? <StarFilledIcon /> : <StarIcon />}
                    </button>
                  </>
                )}
                <ShieldButton tab={activeTab} state={privacy} open={shieldOpen} onToggle={toggleShield} />
              </>
            }
          />

          <div className="toolbar-actions">
            {extensionActions.map((action) => (
              <button
                key={action.id}
                type="button"
                className="tool-btn ext-btn"
                title={action.title}
                aria-label={action.title}
                onClick={(event) => openExtension(action, event)}
              >
                {action.icon ? <img src={action.icon} alt="" draggable={false} /> : <PuzzleIcon />}
              </button>
            ))}
            <button
              type="button"
              className={`tool-btn ${downloadsActive ? 'has-dot' : ''} ${downloadsPanelOpen ? 'is-open' : ''}`}
              title="Downloads (Ctrl+J)"
              aria-label="Downloads"
              aria-haspopup="dialog"
              aria-expanded={downloadsPanelOpen}
              onClick={() => void window.traffic.downloads.togglePanel()}
            >
              <DownloadIcon />
            </button>
            <button
              type="button"
              className={`tool-btn ${extensionsPanelOpen ? 'is-open' : ''}`}
              title="Extensions"
              aria-label="Extensions"
              aria-haspopup="dialog"
              aria-expanded={extensionsPanelOpen}
              onClick={() => void window.traffic.extensions.togglePanel()}
            >
              <PuzzleIcon />
            </button>
            <button type="button" className="tool-btn" title="Menu" aria-label="Menu" onClick={openMenu}>
              <MenuIcon />
            </button>
          </div>
        </div>

        {findOpen && <FindBar onClose={() => setFindOpen(false)} />}
      </header>
    </div>
  )
}
