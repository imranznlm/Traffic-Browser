import { useState } from 'react'
import type { CSSProperties } from 'react'
import type { TabsSnapshot, TabState } from '@shared/types'
import { isStartUrl } from '@shared/url'
import { CloseIcon, DownloadIcon, GlobeIcon, IncognitoIcon, PlusIcon, PuzzleIcon, StartIcon, StarIcon } from './Icons'

interface Props {
  snapshot: TabsSnapshot
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onNew: () => void
}

export function TabBar({ snapshot, onActivate, onClose, onNew }: Props) {
  return (
    <div className="tabbar">
      <div className="tabs" role="tablist" aria-label="Tabs">
        {snapshot.tabs.map((tab, index) => {
          const previous = index > 0 ? snapshot.tabs[index - 1] : null
          const active = tab.id === snapshot.activeTabId
          const inSplit = !!snapshot.splitTabId && (active || tab.id === snapshot.splitTabId)
          return (
            <TabItem
              key={tab.id}
              tab={tab}
              active={active}
              inSplit={inSplit}
              startsGroup={!!tab.groupId && previous?.groupId !== tab.groupId}
              continuesGroup={!!tab.groupId && previous?.groupId === tab.groupId}
              onActivate={onActivate}
              onClose={onClose}
            />
          )
        })}
      </div>
      <button type="button" className="tab-new" onClick={onNew} title="New Tab (Ctrl+T)" aria-label="New Tab">
        <PlusIcon />
      </button>
    </div>
  )
}

function InternalPageIcon({ pageUrl }: { pageUrl: string }) {
  const p = pageUrl.replace(/^traffic:\/\//i, '').replace(/\/.*$/, '').toLowerCase()
  if (p === 'downloads') return <DownloadIcon />
  if (p === 'extensions') return <PuzzleIcon />
  if (p === 'bookmarks') return <StarIcon />
  if (p === 'settings') return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.8v1.1M8 13.1v1.1M14.2 8h-1.1M2.9 8H1.8M12.4 3.6l-.8.8M4.4 11.6l-.8.8M12.4 12.4l-.8-.8M4.4 4.4l-.8-.8" />
    </svg>
  )
  if (p === 'history') return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="5.8" />
      <path d="M8 4.6V8l2.2 1.3" />
    </svg>
  )
  if (p === 'tabs') return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.2" y="2.8" width="7.2" height="6.2" rx="1.2" />
      <path d="M5.2 6.2h7.2a1.2 1.2 0 0 1 1.2 1.2v4.6a1.2 1.2 0 0 1-1.2 1.2H6.4a1.2 1.2 0 0 1-1.2-1.2V6.2z" />
    </svg>
  )
  if (p === 'apps') return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.2" y="2.2" width="4.6" height="4.6" rx="1" />
      <rect x="9.2" y="2.2" width="4.6" height="4.6" rx="1" />
      <rect x="2.2" y="9.2" width="4.6" height="4.6" rx="1" />
      <rect x="9.2" y="9.2" width="4.6" height="4.6" rx="1" />
    </svg>
  )
  return <GlobeIcon />
}

function Favicon({
  url,
  start,
  isPrivate,
  pageUrl
}: {
  url: string | null
  start: boolean
  isPrivate: boolean
  pageUrl: string
}) {
  const [failed, setFailed] = useState(false)
  if (isPrivate) {
    if (!url || failed) return <IncognitoIcon />
    return <img src={url} alt="" draggable={false} onError={() => setFailed(true)} />
  }
  if (start) return <StartIcon />
  if (pageUrl && pageUrl.startsWith('traffic://')) return <InternalPageIcon pageUrl={pageUrl} />
  if (!url || failed) return <GlobeIcon />
  return <img src={url} alt="" draggable={false} onError={() => setFailed(true)} />
}

function TabItem({
  tab,
  active,
  inSplit,
  startsGroup,
  continuesGroup,
  onActivate,
  onClose
}: {
  tab: TabState
  active: boolean
  inSplit: boolean
  startsGroup: boolean
  continuesGroup: boolean
  onActivate: (id: string) => void
  onClose: (id: string) => void
}) {
  const start = isStartUrl(tab.url)
  const title = tab.title || (start ? 'Start Page' : 'New Tab')
  const tooltip = tab.groupName ? `${title} — ${tab.groupName} group` : title
  const style = tab.groupColor ? ({ '--group-color': tab.groupColor } as CSSProperties) : undefined

  return (
    <div
      className={[
        'tab',
        active ? 'is-active' : '',
        tab.isPrivate ? 'is-private' : '',
        tab.groupId ? 'is-grouped' : '',
        tab.isHibernated ? 'is-hibernated' : '',
        inSplit ? 'is-split' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      style={style}
      role="tab"
      aria-selected={active}
      title={tab.isHibernated ? `${tooltip} (sleeping)` : tooltip}
      onClick={() => onActivate(tab.id)}
      onContextMenu={(event) => {
        event.preventDefault()
        void window.traffic.tabs.contextMenu(tab.id)
      }}
      onAuxClick={(event) => {
        if (event.button === 1) {
          event.preventDefault()
          onClose(tab.id)
        }
      }}
    >
      {startsGroup && (
        <span className="tab-group-chip" aria-label={`Group ${tab.groupName ?? ''}`}>
          {tab.groupName}
        </span>
      )}
      {continuesGroup && <span className="tab-group-dot" aria-hidden />}
      <span className="tab-favicon">
        <Favicon
          key={tab.faviconUrl ?? (start ? 'start' : tab.url || 'none') + (tab.isPrivate ? '-p' : '')}
          url={tab.faviconUrl}
          start={start}
          isPrivate={tab.isPrivate}
          pageUrl={tab.url}
        />
      </span>
      <span className="tab-title">{title}</span>
      {inSplit && (
        <span className="tab-split-icon" aria-label="Split view" title="Split view">
          <svg viewBox="0 0 16 16" aria-hidden>
            <rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 2.8v10.4" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </span>
      )}
      {tab.isHibernated && (
        <span className="tab-sleep-icon" aria-label="Sleeping" title="Sleeping — click to wake">
          <svg viewBox="0 0 16 16" aria-hidden>
            <path
              d="M12.6 10.2A5.6 5.6 0 0 1 5.8 3.4a5.8 5.8 0 1 0 6.8 6.8z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}
      {tab.isAudible && (
        <span className="tab-audio" aria-label="Playing audio" title="Playing audio">
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M6 3.5 3 6H1.5v4H3l3 2.5v-9z" fill="currentColor" />
            <path
              d="M9.5 5.5a3.5 3.5 0 0 1 0 5M11.5 3.8a6 6 0 0 1 0 8.4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </svg>
        </span>
      )}
      <button
        type="button"
        className="tab-close"
        aria-label={`Close ${title}`}
        title="Close Tab"
        onClick={(event) => {
          event.stopPropagation()
          onClose(tab.id)
        }}
      >
        <CloseIcon />
      </button>
    </div>
  )
}
