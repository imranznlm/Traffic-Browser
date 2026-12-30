import { findBang } from './bangs'

export const START_URL = 'traffic://start/'
export const DEFAULT_SEARCH_URL = 'https://duckduckgo.com/?q=%s'

const SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i
const ALLOWED_SCHEMES = new Set(['http', 'https', 'file', 'traffic', 'about', 'view-source'])
const LOCAL_HOST_RE = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?(\/.*)?$/i
const DOTTED_HOST_RE = /^[^\s/?#@]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i
const BANG_RE = /^!([a-z0-9][a-z0-9._-]*)(?:\s+([\s\S]*))?$/i

export function isStartUrl(url: string | null | undefined): boolean {
  return !!url && url.startsWith(START_URL)
}

/** Turns whatever the user typed in the omnibox into a URL to load (or null for no-op). */
export function resolveInput(raw: string, searchTemplate: string = DEFAULT_SEARCH_URL): string | null {
  const input = raw.trim()
  if (!input) return null

  const bangUrl = resolveBang(input)
  if (bangUrl) return bangUrl

  const schemeMatch = input.match(SCHEME_RE)
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase()
    if (ALLOWED_SCHEMES.has(scheme)) return input
    // "host:port" is not a scheme; anything else with an unknown scheme becomes a search.
    if (!/^[^\s:]+:\d+(\/|$)/.test(input)) return search(input, searchTemplate)
  }

  if (LOCAL_HOST_RE.test(input)) return `http://${input}`
  if (!/\s/.test(input) && DOTTED_HOST_RE.test(input)) return `https://${input}`

  return search(input, searchTemplate)
}

/** Resolves "!trigger query" bangs locally. Returns null when the input is not a known bang. */
export function resolveBang(input: string): string | null {
  const match = input.match(BANG_RE)
  if (!match) return null
  const bang = findBang(match[1])
  if (!bang) return null

  const query = (match[2] ?? '').trim()
  if (!bang.u.includes('%s')) return bang.u

  if (!query) {
    try {
      return `${new URL(bang.u.replace('%s', '')).origin}/`
    } catch {
      return null
    }
  }
  return bang.u.replace('%s', encodeURIComponent(query))
}

function search(query: string, template: string): string {
  const encoded = encodeURIComponent(query)
  return template.includes('%s') ? template.replace('%s', encoded) : `${template}${encoded}`
}

/** Compact address shown in the omnibox when it is not focused. */
export function displayUrl(url: string): string {
  if (!url || url === START_URL) return ''
  if (url.startsWith('traffic:')) return url.replace(/\/$/, '')
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      const rest =
        parsed.pathname === '/' && !parsed.search && !parsed.hash
          ? ''
          : parsed.pathname + parsed.search + parsed.hash
      return `${parsed.host}${rest}`
    }
    return url
  } catch {
    return url
  }
}

/** Hostname without a leading "www." for display in privacy UI. */
export function siteLabel(url: string | null | undefined): string {
  if (!url) return ''
  try {
    const host = new URL(url).hostname
    return host.replace(/^www\./, '')
  } catch {
    return ''
  }
}
