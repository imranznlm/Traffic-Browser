import { useEffect, useState } from 'react'
import type { PrivacyState, SitePrivacyInfo, TabState } from '@shared/types'
import { CloseIcon, ShieldFilledIcon, ShieldIcon } from './Icons'

interface ButtonProps {
  tab: TabState | null
  state: PrivacyState
  open: boolean
  onToggle: () => void
}

export function ShieldButton({ tab, state, open, onToggle }: ButtonProps) {
  const count = tab?.blockedCount ?? 0
  return (
    <button
      type="button"
      className={`shield-chip ${count > 0 ? 'has-blocks' : ''} ${open ? 'is-open' : ''} ${
        state.enabled ? '' : 'is-off'
      }`}
      onClick={onToggle}
      title="Privacy Report"
      aria-label="Privacy Report"
      aria-expanded={open}
    >
      <ShieldIcon />
      {count > 0 && <span className="shield-chip-count">{count > 999 ? '999+' : count}</span>}
    </button>
  )
}

interface PanelProps {
  info: SitePrivacyInfo | null
  state: PrivacyState
  onToggleProtection: (enabled: boolean) => void
  onClose: () => void
}

function ShieldPanel({ info, state, onToggleProtection, onClose }: PanelProps) {
  const count = info?.count ?? 0
  const domain = info?.domain || 'No site loaded'

  return (
    <div className="shield-pop" role="dialog" aria-label="Privacy Report">
      <div className="shield-pop-head">
        <div className="shield-emblem">
          <ShieldFilledIcon />
        </div>
        <div className="shield-head-text">
          <div className="shield-pop-title">Privacy Report</div>
          <div className="shield-pop-domain">{domain}</div>
        </div>
        <button type="button" className="shield-close" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>

      <div className="shield-stat">
        <span className="shield-stat-number">{count}</span>
        <span className="shield-stat-label">
          {count === 1 ? 'tracker or ad blocked' : 'trackers & ads blocked'}
          <br />
          on this page
        </span>
      </div>

      {!info?.ready && <div className="shield-note">Preparing filter lists…</div>}

      {info && info.domains.length > 0 && (
        <ul className="shield-list">
          {info.domains.map((entry) => (
            <li key={entry.hostname}>
              <span className="shield-host">{entry.hostname}</span>
              <span className="shield-host-count">{entry.count}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="shield-toggle-row">
        <div>
          <div className="shield-toggle-title">Protection</div>
          <div className="shield-toggle-sub">Ads, trackers &amp; cookie banners</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={state.enabled}
          aria-label="Toggle protection"
          className={`switch ${state.enabled ? 'is-on' : ''}`}
          onClick={() => onToggleProtection(!state.enabled)}
        >
          <span className="switch-thumb" />
        </button>
      </div>

      {state.enabled && (
        <div className="shield-foot">
          {state.totalBlocked.toLocaleString()} blocked since launch · uBlock · EasyList · EasyPrivacy
        </div>
      )}
      {!state.enabled && <div className="shield-foot">Protection is paused — ads and trackers can load</div>}
    </div>
  )
}

/** Rendered inside the transparent popup window that floats above the page views. */
export function ShieldOverlay() {
  const [state, setState] = useState<PrivacyState>({ enabled: true, ready: false, totalBlocked: 0 })
  const [info, setInfo] = useState<SitePrivacyInfo | null>(null)

  useEffect(() => {
    let active = true
    const refresh = (): void => {
      void window.traffic.privacy.getSiteInfo().then((next) => {
        if (active) setInfo(next)
      })
    }

    refresh()
    void window.traffic.privacy.getState().then((next) => {
      if (active) setState(next)
    })
    const offState = window.traffic.privacy.onState((next) => {
      setState(next)
      refresh()
    })
    const timer = window.setInterval(refresh, 1200)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') void window.traffic.shield.close()
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.shield-pop')) return
      void window.traffic.shield.close()
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('contextmenu', (event) => event.preventDefault())

    return () => {
      active = false
      offState()
      window.clearInterval(timer)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [])

  return (
    <ShieldPanel
      info={info}
      state={state}
      onToggleProtection={(enabled) => {
        void window.traffic.privacy.setEnabled(enabled)
      }}
      onClose={() => void window.traffic.shield.close()}
    />
  )
}
