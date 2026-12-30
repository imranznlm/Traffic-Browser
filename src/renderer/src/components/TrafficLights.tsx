interface Props {
  focused: boolean
  maximized: boolean
}

export function TrafficLights({ focused, maximized }: Props) {
  return (
    <div className="traffic-lights" role="group" aria-label="Window controls">
      <button
        type="button"
        className="tl tl-close"
        aria-label="Close"
        title="Close"
        onClick={() => void window.traffic.window.close()}
      >
        <svg viewBox="0 0 10 10" aria-hidden>
          <path d="M2.7 2.7 7.3 7.3M7.3 2.7 2.7 7.3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className="tl tl-min"
        aria-label="Minimize"
        title="Minimize"
        onClick={() => void window.traffic.window.minimize()}
      >
        <svg viewBox="0 0 10 10" aria-hidden>
          <path d="M2.4 5h5.2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className="tl tl-max"
        aria-label={maximized ? 'Restore' : 'Maximize'}
        title={maximized ? 'Restore' : 'Zoom'}
        onClick={() => void window.traffic.window.toggleMaximize()}
      >
        {maximized ? (
          <svg viewBox="0 0 10 10" aria-hidden>
            <path
              d="M5 1.6 8.4 5H1.6L5 1.6zM5 8.4 1.6 5h6.8L5 8.4z"
              fill="currentColor"
            />
          </svg>
        ) : (
          <svg viewBox="0 0 10 10" aria-hidden>
            <path d="M2.2 5.4V2.2h3.2L2.2 5.4zM7.8 4.6V7.8H4.6l3.2-3.2z" fill="currentColor" />
          </svg>
        )}
      </button>
    </div>
  )
}
