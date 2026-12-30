import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { TabState } from '@shared/types'
import { displayUrl, isStartUrl } from '@shared/url'
import { GlobeIcon, IncognitoIcon, LockIcon } from './Icons'

interface Props {
  tab: TabState | null
  actions?: ReactNode
}

export function Omnibox({ tab, actions }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState('')

  const currentUrl = tab?.url ?? ''
  const isStart = isStartUrl(currentUrl)
  const isPrivate = !!tab?.isPrivate
  const value = focused ? draft : displayUrl(currentUrl)

  useEffect(() => {
    return window.traffic.shortcuts.on((name) => {
      if (name === 'focus-omnibox') inputRef.current?.focus()
    })
  }, [])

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

  return (
    <div className={`omnibox ${focused ? 'is-focused' : ''} ${isPrivate ? 'is-private' : ''}`}>
      <span
        className="omnibox-leading"
        title={isPrivate ? 'Private browsing' : isStart ? 'Search or enter website name' : currentUrl}
      >
        {isPrivate ? <IncognitoIcon /> : tab?.isSecure && !isStart ? <LockIcon /> : <GlobeIcon />}
      </span>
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
