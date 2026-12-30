import { useState } from 'react'
import type { CSSProperties } from 'react'
import type { TabsSnapshot, TabState } from '@shared/types'
import { isStartUrl } from '@shared/url'
import { CloseIcon, GlobeIcon, IncognitoIcon, PlusIcon, StartIcon } from './Icons'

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

function Favicon({
  url,
  start,
  isPrivate
}: {
  url: string | null
  start: boolean
  isPrivate: boolean
}) {
  const [failed, setFailed] = useState(false)
  if (isPrivate) {
    if (!url || failed) return <IncognitoIcon />
    return <img src={url} alt="" draggable={false} onError={() => setFailed(true)} />
  }
  if (start) return <StartIcon />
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
          key={tab.faviconUrl ?? (start ? 'start' : 'none') + (tab.isPrivate ? '-p' : '')}
          url={tab.faviconUrl}
          start={start}
          isPrivate={tab.isPrivate}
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
