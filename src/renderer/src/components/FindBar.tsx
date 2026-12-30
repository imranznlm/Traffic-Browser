import { useEffect, useRef, useState } from 'react'
import type { FindResult } from '@shared/types'
import { CaretDownIcon, CaretUpIcon, CloseIcon } from './Icons'

interface Props {
  onClose: () => void
}

export function FindBar({ onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<FindResult>({ activeMatchOrdinal: 0, matches: 0, finalUpdate: true })
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const close = (): void => {
    void window.traffic.find.stop()
    onCloseRef.current()
  }

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()

    const offResult = window.traffic.find.onResult(setResult)
    const offShortcut = window.traffic.shortcuts.on((name) => {
      if (name === 'find') {
        inputRef.current?.focus()
        inputRef.current?.select()
      } else if (name === 'close-find') {
        close()
      }
    })
    return () => {
      offResult()
      offShortcut()
      void window.traffic.find.stop()
    }
  }, [])

  const run = (text: string): void => {
    setQuery(text)
    if (!text) {
      setResult({ activeMatchOrdinal: 0, matches: 0, finalUpdate: true })
      void window.traffic.find.stop()
      return
    }
    void window.traffic.find.start(text, true)
  }

  const step = (forward: boolean): void => {
    if (!query) return
    void window.traffic.find.next(forward)
  }

  const status = !query ? '' : result.matches > 0 ? `${result.activeMatchOrdinal}/${result.matches}` : 'No matches'

  return (
    <div className="findbar" role="search" aria-label="Find in page">
      <input
        ref={inputRef}
        className="findbar-input"
        type="text"
        spellCheck={false}
        autoComplete="off"
        placeholder="Find in page"
        aria-label="Find in page"
        value={query}
        onChange={(event) => run(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            step(!event.shiftKey)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            close()
          }
        }}
      />
      <span className={`findbar-count ${query && result.matches === 0 ? 'is-empty' : ''}`} aria-live="polite">
        {status}
      </span>
      <button
        type="button"
        className="findbar-btn"
        title="Previous match (Shift+Enter)"
        aria-label="Previous match"
        disabled={result.matches === 0}
        onClick={() => step(false)}
      >
        <CaretUpIcon />
      </button>
      <button
        type="button"
        className="findbar-btn"
        title="Next match (Enter)"
        aria-label="Next match"
        disabled={result.matches === 0}
        onClick={() => step(true)}
      >
        <CaretDownIcon />
      </button>
      <button type="button" className="findbar-btn findbar-close" title="Close (Esc)" aria-label="Close find bar" onClick={close}>
        <CloseIcon />
      </button>
    </div>
  )
}
