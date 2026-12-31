import { useEffect, useState } from 'react'
import type { DownloadInfo } from '@shared/types'
import { CloseIcon, DownloadIcon } from './Icons'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function metaText(item: DownloadInfo): string {
  if (item.state === 'progressing') {
    const total = item.totalBytes > 0 ? ` of ${formatBytes(item.totalBytes)}` : ''
    return `Downloading ${formatBytes(item.receivedBytes)}${total}`
  }
  if (item.state === 'completed') {
    const host = hostOf(item.url)
    return `${formatBytes(item.receivedBytes)} · Completed${host ? ` · ${host}` : ''}`
  }
  if (item.state === 'cancelled') return 'Cancelled'
  return 'Failed'
}

function progressPercent(item: DownloadInfo): number {
  if (item.state !== 'progressing' || item.totalBytes <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)))
}

function DownloadsPanelBody() {
  const [items, setItems] = useState<DownloadInfo[]>([])

  useEffect(() => {
    let active = true
    const refresh = (): void => {
      void window.traffic.downloads.list().then((next) => {
        if (active) setItems(next)
      })
    }

    refresh()
    const offState = window.traffic.downloads.onState(refresh)
    const timer = window.setInterval(refresh, 800)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') void window.traffic.downloads.closePanel()
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.panel-pop')) return
      void window.traffic.downloads.closePanel()
    }
    const onContextMenu = (event: Event): void => event.preventDefault()

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('contextmenu', onContextMenu)

    return () => {
      active = false
      offState()
      window.clearInterval(timer)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('contextmenu', onContextMenu)
    }
  }, [])

  const openAll = (): void => {
    void window.traffic.internal.open('downloads').catch(() => {})
  }

  return (
    <div className="panel-pop" role="dialog" aria-label="Downloads">
      <div className="panel-head">
        <div className="panel-head-icon">
          <DownloadIcon />
        </div>
        <div className="panel-head-text">
          <div className="panel-title">Downloads</div>
          <div className="panel-subtitle">
            {items.length === 0
              ? 'Nothing downloaded yet'
              : items.some((item) => item.state === 'progressing')
                ? 'Download in progress'
                : `${items.length} recent ${items.length === 1 ? 'item' : 'items'}`}
          </div>
        </div>
        <button
          type="button"
          className="panel-close"
          onClick={() => void window.traffic.downloads.closePanel()}
          aria-label="Close"
        >
          <CloseIcon />
        </button>
      </div>

      {items.length === 0 ? (
        <div className="panel-empty">Files you download will appear here.</div>
      ) : (
        <ul className="panel-list">
          {items.slice(0, 12).map((item) => {
            const percent = progressPercent(item)
            return (
              <li key={item.id} className={`panel-row download-row state-${item.state}`}>
                <div className="panel-row-main">
                  <div className="panel-row-title" title={item.filename}>
                    {item.filename}
                  </div>
                  <div className="panel-row-meta" title={item.savePath}>
                    {metaText(item)}
                  </div>
                  {item.state === 'progressing' && (
                    <div className="panel-progress" aria-hidden="true">
                      <span style={{ width: `${percent}%` }} />
                    </div>
                  )}
                </div>
                <div className="panel-row-actions">
                  {item.state === 'completed' && (
                    <button
                      type="button"
                      className="panel-chip-btn"
                      onClick={() => void window.traffic.downloads.open(item.id)}
                    >
                      Open
                    </button>
                  )}
                  {item.state === 'progressing' ? (
                    <button
                      type="button"
                      className="panel-chip-btn"
                      onClick={() => void window.traffic.downloads.cancel(item.id)}
                    >
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="panel-chip-btn"
                      onClick={() => void window.traffic.downloads.showInFolder(item.id)}
                    >
                      Folder
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <button type="button" className="panel-foot-btn" onClick={openAll}>
        Show all downloads
      </button>
    </div>
  )
}

/** Rendered inside the transparent popup window that floats above the page views. */
export function DownloadsPanel() {
  return <DownloadsPanelBody />
}
