import { useEffect, useState } from 'react'
import type { ExtensionSummary } from '@shared/types'
import { CloseIcon, PuzzleIcon } from './Icons'

function ExtensionsPanelBody() {
  const [extensions, setExtensions] = useState<ExtensionSummary[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const refresh = (): void => {
      void window.traffic.extensions.list().then((next) => {
        if (!active) return
        setExtensions(next)
        setLoaded(true)
      })
    }

    refresh()
    const offActions = window.traffic.extensions.onActions(refresh)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') void window.traffic.extensions.closePanel()
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.panel-pop')) return
      void window.traffic.extensions.closePanel()
    }
    const onContextMenu = (event: Event): void => event.preventDefault()

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('contextmenu', onContextMenu)

    return () => {
      active = false
      offActions()
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('contextmenu', onContextMenu)
    }
  }, [])

  const toggleExtension = (entry: ExtensionSummary): void => {
    if (busyId) return
    setBusyId(entry.id)
    void window.traffic.extensions
      .setEnabled(entry.id, !entry.enabled)
      .then(setExtensions)
      .finally(() => setBusyId(null))
  }

  const openAll = (): void => {
    void window.traffic.internal.open('extensions').catch(() => {})
  }

  return (
    <div className="panel-pop panel-pop-sm" role="dialog" aria-label="Extensions">
      <div className="panel-head">
        <div className="panel-head-icon">
          <PuzzleIcon />
        </div>
        <div className="panel-head-text">
          <div className="panel-title">Extensions</div>
          <div className="panel-subtitle">
            {extensions.length === 0
              ? 'No extensions installed'
              : `${extensions.length} installed · ${extensions.filter((entry) => entry.enabled).length} enabled`}
          </div>
        </div>
        <button
          type="button"
          className="panel-close"
          onClick={() => void window.traffic.extensions.closePanel()}
          aria-label="Close"
        >
          <CloseIcon />
        </button>
      </div>

      {loaded && extensions.length === 0 ? (
        <div className="panel-empty">Extensions you add will appear here.</div>
      ) : (
        <ul className="panel-list">
          {extensions.map((entry) => {
            const icon = entry.actionIcon ?? entry.icon
            return (
              <li key={entry.id} className={`panel-row ext-row ${entry.enabled ? '' : 'is-off'}`}>
                <div className="ext-row-icon">
                  {icon ? <img src={icon} alt="" draggable={false} /> : <PuzzleIcon />}
                </div>
                <div className="panel-row-main">
                  <div className="panel-row-title" title={entry.name}>
                    {entry.name}
                  </div>
                  <div className="panel-row-meta">
                    {entry.error ? entry.error : `v${entry.version}${entry.enabled ? '' : ' · Disabled'}`}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={entry.enabled}
                  aria-label={`${entry.enabled ? 'Disable' : 'Enable'} ${entry.name}`}
                  className={`switch ${entry.enabled ? 'is-on' : ''}`}
                  disabled={busyId === entry.id}
                  onClick={() => toggleExtension(entry)}
                >
                  <span className="switch-thumb" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <button type="button" className="panel-foot-btn" onClick={openAll}>
        Manage extensions
      </button>
    </div>
  )
}

/** Rendered inside the transparent popup window that floats above the page views. */
export function ExtensionsPanel() {
  return <ExtensionsPanelBody />
}
