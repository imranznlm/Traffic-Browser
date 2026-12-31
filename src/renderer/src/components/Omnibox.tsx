import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Rect, TabState } from '@shared/types'
import { displayUrl, isStartUrl } from '@shared/url'
import { GlobeIcon, IncognitoIcon, LockIcon } from './Icons'

interface Props {
  tab: TabState | null
  actions?: ReactNode
  siteInfoOpen?: boolean
  onSiteInfoClick?: (rect: Rect) => void
  /** When true, the address bar will be focused automatically (e.g., after opening a new tab) */
  autoFocus?: boolean
  /** Called after the automatic focus is applied, so parent can reset the flag */
  onAutoFocusDone?: () => void
}

export function Omnibox({ tab, actions, siteInfoOpen, onSiteInfoClick, autoFocus, onAutoFocusDone }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState('')

  const currentUrl = tab?.url ?? ''
  const isStart = isStartUrl(currentUrl)
  const isPrivate = !!tab?.isPrivate
  const value = focused ? draft : displayUrl(currentUrl)

  useEffect(() => {
    return window.traffic.shortcuts.on((name) => {
      if (name === 'focus-omnibox') {
        const el = inputRef.current
        if (el) {
          el.focus()
          el.select()
        }
      }
    })
  }, [])

  // Auto‑focus when requested (e.g., after a new tab is opened)
  useEffect(() => {
    if (!autoFocus) return
    const focus = () => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      el.select()
    }
    focus()
    const t1 = window.setTimeout(focus, 0)
    const t2 = window.setTimeout(() => {
      focus()
      onAutoFocusDone?.()
    }, 60)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [autoFocus, onAutoFocusDone])

  // Like Safari: opening a new tab / start page puts the caret in the address field.
  useEffect(() => {
    if (!tab) return
    if (isStartUrl(tab.url)) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
      return () => window.clearTimeout(timer)
    }
  }, [tab?.id])

  const handleFocus = (): void => {
    setDraft(isStartUrl(tab?.url) ? '' : currentUrl)
    setFocused(true)
    requestAnimationFrame(() => inputRef.current?.select())
  }

  const handleBlur = (): void => {
    setFocused(false)
    setDraft('')
  }

  const submit = (): void => {
    if (!tab) return
    const input = draft.trim()
    if (!input) return
    inputRef.current?.blur()
    void window.traffic.tabs.navigate(tab.id, input)
  }

  const canInspect = !!tab && !isStart
  const leadingTitle = isPrivate
    ? 'Private browsing'
    : isStart
      ? 'Search or enter website name'
      : currentUrl

  return (
    <div className={`omnibox ${focused ? 'is-focused' : ''} ${isPrivate ? 'is-private' : ''}`}>
      <button
        type="button"
        className={`omnibox-leading ${canInspect ? 'is-clickable' : ''} ${siteInfoOpen ? 'is-open' : ''}`}
        title={canInspect ? 'View site information' : leadingTitle}
        aria-label={canInspect ? 'View site information' : leadingTitle}
        aria-haspopup={canInspect ? 'dialog' : undefined}
        aria-expanded={canInspect ? !!siteInfoOpen : undefined}
        disabled={!canInspect}
        onClick={(event) => {
          if (!onSiteInfoClick) return
          const rect = event.currentTarget.getBoundingClientRect()
          onSiteInfoClick({ x: rect.left, y: rect.top, width: rect.width, height: rect.height })
        }}
      >
        {isPrivate ? <IncognitoIcon /> : tab?.isSecure && !isStart ? <LockIcon /> : <GlobeIcon />}
      </button>
      <input
        ref={inputRef}
        className="omnibox-input"
        type="text"
        spellCheck={false}
        autoComplete="off"
        placeholder={isPrivate ? 'Search privately or enter website name' : 'Search or enter website name'}
        value={value}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            submit()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            inputRef.current?.blur()
          }
        }}
      />
      {actions}
    </div>
  )
}
