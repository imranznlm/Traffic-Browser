import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const base = {
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true
} as const

export function BackIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M10.2 3.2 5.4 8l4.8 4.8" />
    </svg>
  )
}

export function ForwardIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M5.8 3.2 10.6 8l-4.8 4.8" />
    </svg>
  )
}

export function ReloadIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.6} {...props}>
      <path d="M13.1 8a5.1 5.1 0 1 1-1.5-3.6" />
      <path d="M13.2 2.9v2.7h-2.7" />
    </svg>
  )
}

export function StopIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.8} {...props}>
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={2.1} {...props}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  )
}

export function GlobeIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.35} {...props}>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M2.4 8h11.2" />
      <path d="M8 2.4c1.7 1.6 2.6 3.4 2.6 5.6S9.7 12 8 13.6C6.3 12 5.4 10.2 5.4 8S6.3 4 8 2.4z" />
    </svg>
  )
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.4} {...props}>
      <rect x="3.4" y="7.2" width="9.2" height="6.2" rx="1.6" />
      <path d="M5.5 7.2V5.4a2.5 2.5 0 0 1 5 0v1.8" />
    </svg>
  )
}

export function ShieldIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.5} {...props}>
      <path d="M8 1.9 13 3.7v4c0 3-2 5.3-5 6.4-3-1.1-5-3.4-5-6.4v-4L8 1.9z" />
      <path d="M5.9 8.1 7.3 9.5l2.9-3" />
    </svg>
  )
}

export function ShieldFilledIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden {...props}>
      <path
        d="M8 1.4 13.4 3.4v4.3c0 3.2-2.2 5.6-5.4 6.9-3.2-1.3-5.4-3.7-5.4-6.9V3.4L8 1.4z"
        fill="currentColor"
      />
      <path
        d="M5.7 8.1 7.3 9.7l3.1-3.3"
        fill="none"
        stroke="rgba(0,0,0,0.35)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.6} {...props}>
      <path d="M8 2.4v7.4" />
      <path d="M4.9 6.8 8 9.9l3.1-3.1" />
      <path d="M2.8 12.4v.6c0 .5.4.8.8.8h8.8c.4 0 .8-.3.8-.8v-.6" />
    </svg>
  )
}

export function PuzzleIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.5} {...props}>
      <path d="M6.5 3.2c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5V4h1.8c.5 0 .9.4.9.9v1.8h.8c.8 0 1.5.7 1.5 1.5s-.7 1.5-1.5 1.5h-.8v1.8c0 .5-.4.9-.9.9H9.5v-.8c0-.8-.7-1.5-1.5-1.5S6.5 11 6.5 11.8v.8H4.7c-.5 0-.9-.4-.9-.9V9.9H3c-.8 0-1.5-.7-1.5-1.5S2.2 6.9 3 6.9h.8V5.1c0-.5.4-.9.9-.9h1.8v-1z" />
    </svg>
  )
}

export function MenuIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.6} {...props}>
      <path d="M3 4.5h10M3 8h10M3 11.5h10" />
    </svg>
  )
}

export function StarIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.45} {...props}>
      <path d="M8 2.2l1.8 3.65 4.03.59-2.92 2.84.69 4.02L8 11.4l-3.6 1.9.69-4.02L2.17 6.44l4.03-.59L8 2.2z" />
    </svg>
  )
}

export function StarFilledIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden {...props}>
      <path
        d="M8 2.2l1.8 3.65 4.03.59-2.92 2.84.69 4.02L8 11.4l-3.6 1.9.69-4.02L2.17 6.44l4.03-.59L8 2.2z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IncognitoIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.4} {...props}>
      <path d="M2.2 8.2 4.3 3.5c.2-.4.5-.6.9-.6h5.6c.4 0 .7.2.9.6l2.1 4.7" />
      <path d="M1.8 8.2h12.4" />
      <path d="M3.1 11.5a1.6 1.6 0 1 0 3.2 0" />
      <path d="M9.7 11.5a1.6 1.6 0 1 0 3.2 0" />
      <path d="M6.3 11.5h3.4" />
    </svg>
  )
}

export function CaretUpIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M4.2 9.8 8 6l3.8 3.8" />
    </svg>
  )
}

export function CaretDownIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M4.2 6.2 8 10l3.8-3.8" />
    </svg>
  )
}

export function StartIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden {...props}>
      <circle cx="8" cy="8" r="6.6" fill="#2f7cf6" />
      <path d="M11 5 9 9 5 11l2-4z" fill="#ffffff" />
      <circle cx="8" cy="8" r="0.85" fill="#2f7cf6" />
    </svg>
  )
}

export function ShareIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={1.5} {...props}>
      <path d="M8 2.4v7.1" />
      <path d="M5.4 4.8 8 2.2l2.6 2.6" />
      <path d="M3.2 8.8v3.1c0 .7.6 1.3 1.3 1.3h7c.7 0 1.3-.6 1.3-1.3V8.8" />
    </svg>
  )
}
