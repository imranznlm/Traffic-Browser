import { useEffect, useState } from 'react'
import type { SiteInfo, SitePermissionInfo, SitePermissionState } from '@shared/types'
import { CloseIcon, GlobeIcon, IncognitoIcon, LockIcon, ShieldFilledIcon } from './Icons'

function connectionTitle(info: SiteInfo): string {
  if (info.isInternal) return 'Traffic page'
  if (info.secure) return 'Connection is secure'
  if (info.protocol === 'http:') return 'Connection is not secure'
  return 'Site information'
}

function connectionDetail(info: SiteInfo): string {
  if (info.isInternal) return 'This page is built into Traffic and can’t be read by websites.'
  if (info.isPrivate) {
    return info.secure
      ? 'Private tab · this connection is encrypted and history is not saved.'
      : 'Private tab · this connection is not encrypted.'
  }
  if (info.secure) return `Your connection to ${info.host || 'this site'} is encrypted.`
  return `Information you send to ${info.host || 'this site'} could be seen by others.`
}

function PermissionsSection({ info, onChange }: { info: SiteInfo; onChange: (permission: string, state: SitePermissionState) => void }) {
  if (!info.origin) return null
  return (
    <section className="siteinfo-section">
      <div className="siteinfo-section-title">Permissions</div>
      <div className="siteinfo-note">Sensitive permissions stay blocked until you allow them for this site.</div>
      <ul className="siteinfo-perms">
        {info.permissions.map((perm: SitePermissionInfo) => (
          <li key={perm.id} className="siteinfo-perm">
            <div className="siteinfo-perm-text">
              <div className="siteinfo-perm-label">{perm.label}</div>
              <div className="siteinfo-perm-desc">{perm.description}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={perm.state === 'allow'}
              aria-label={`${perm.state === 'allow' ? 'Block' : 'Allow'} ${perm.label} on this site`}
              className={`switch ${perm.state === 'allow' ? 'is-on' : ''}`}
              onClick={() => onChange(perm.id, perm.state === 'allow' ? 'block' : 'allow')}
            >
              <span className="switch-thumb" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SiteInfoBody() {
  const [info, setInfo] = useState<SiteInfo | null>(null)
  const [cleared, setCleared] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const refresh = (): void => {
      void window.traffic.siteInfo.get().then((next) => {
        if (active) setInfo(next)
      })
    }

    refresh()
    const offTabs = window.traffic.tabs.onState(refresh)

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') void window.traffic.siteInfo.closePanel()
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.panel-pop')) return
      void window.traffic.siteInfo.closePanel()
    }
    const onContextMenu = (event: Event): void => event.preventDefault()

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('contextmenu', onContextMenu)

    return () => {
      active = false
      offTabs()
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('contextmenu', onContextMenu)
    }
  }, [])

  const changePermission = (permission: string, state: SitePermissionState): void => {
    setCleared(false)
    void window.traffic.siteInfo.setPermission(permission, state).then((next) => {
      if (next) setInfo(next)
    })
  }

  const clearData = (): void => {
    if (busy) return
    setBusy(true)
    void window.traffic.siteInfo
      .clearData()
      .then((next) => {
        if (next) setInfo(next)
        setCleared(true)
      })
      .finally(() => setBusy(false))
  }

  if (!info) {
    return (
      <div className="panel-pop panel-siteinfo" role="dialog" aria-label="Site information">
        <div className="panel-head">
          <div className="panel-head-icon">
            <GlobeIcon />
          </div>
          <div className="panel-head-text">
            <div className="panel-title">Site information</div>
            <div className="panel-subtitle">No page loaded</div>
          </div>
          <button
            type="button"
            className="panel-close"
            onClick={() => void window.traffic.siteInfo.closePanel()}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="panel-empty">Open a website to see its connection details and permissions.</div>
      </div>
    )
  }

  const showHost = info.host || (info.isInternal ? info.url : 'This page')

  return (
    <div className="panel-pop panel-siteinfo" role="dialog" aria-label="Site information">
      <div className="panel-head">
        <div className={`panel-head-icon ${info.secure || info.isInternal ? '' : 'is-insecure'}`}>
          {info.isPrivate ? <IncognitoIcon /> : info.secure || info.isInternal ? <LockIcon /> : <GlobeIcon />}
        </div>
        <div className="panel-head-text">
          <div className="panel-title" title={showHost}>
            {showHost}
          </div>
          <div className="panel-subtitle">{info.isPrivate ? 'Private tab' : connectionTitle(info)}</div>
        </div>
        <button
          type="button"
          className="panel-close"
          onClick={() => void window.traffic.siteInfo.closePanel()}
          aria-label="Close"
        >
          <CloseIcon />
        </button>
      </div>

      <div className="panel-list siteinfo-scroll">
        <section className={`siteinfo-connection ${info.secure || info.isInternal ? 'is-secure' : 'is-insecure'}`}>
          <div className="siteinfo-connection-icon">
            {info.secure || info.isInternal ? <LockIcon /> : <GlobeIcon />}
          </div>
          <div className="siteinfo-connection-text">
            <div className="siteinfo-connection-title">{connectionTitle(info)}</div>
            <div className="siteinfo-connection-detail">{connectionDetail(info)}</div>
          </div>
        </section>

        <div className="siteinfo-url" title={info.url}>
          {info.url}
        </div>

        {info.blockedCount > 0 && (
          <div className="siteinfo-stat">
            <span className="siteinfo-stat-icon">
              <ShieldFilledIcon />
            </span>
            <span>
              {info.blockedCount} {info.blockedCount === 1 ? 'tracker or ad' : 'trackers & ads'} blocked on this page
            </span>
          </div>
        )}

        <PermissionsSection info={info} onChange={changePermission} />

        {info.origin && (
          <section className="siteinfo-section">
            <div className="siteinfo-section-title">Cookies and site data</div>
            <div className="siteinfo-data-row">
              <div className="siteinfo-perm-text">
                <div className="siteinfo-perm-label">
                  {info.cookieCount === 0
                    ? 'No cookies stored'
                    : `${info.cookieCount} ${info.cookieCount === 1 ? 'cookie' : 'cookies'} stored`}
                </div>
                <div className="siteinfo-perm-desc">
                  {cleared ? 'Site data cleared for this site.' : 'Remove cookies, local storage and cached data for this site.'}
                </div>
              </div>
              <button type="button" className="panel-chip-btn" disabled={busy} onClick={clearData}>
                {busy ? 'Clearing…' : 'Clear data'}
              </button>
            </div>
          </section>
        )}
      </div>

      <div className="siteinfo-foot">
        {info.permissions.length > 0 ? 'Reload the page after changing permissions.' : 'Traffic · private by design'}
      </div>
    </div>
  )
}

/** Rendered inside the transparent popup window that floats above the page views. */
export function SiteInfoPanel() {
  return <SiteInfoBody />
}
