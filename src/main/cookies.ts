import type { OnBeforeSendHeadersListenerDetails, Session } from 'electron'
import { getDomain } from 'tldts-experimental'

/**
 * Blocks cookies on cross-site subresource requests by stripping the Cookie request header.
 * Main-frame navigations and same-site requests are untouched.
 */
export function installThirdPartyCookieBlocking(
  session: Session,
  getPageUrl: (wcId: number) => string | null
): void {
  session.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details: OnBeforeSendHeadersListenerDetails, callback) => {
      const headers = details.requestHeaders
      try {
        if (isThirdParty(details, getPageUrl)) {
          for (const name of Object.keys(headers)) {
            if (name.toLowerCase() === 'cookie') delete headers[name]
          }
        }
      } catch {
        // never break a request because of privacy logic
      }
      callback({ requestHeaders: headers })
    }
  )
}

function isThirdParty(
  details: OnBeforeSendHeadersListenerDetails,
  getPageUrl: (wcId: number) => string | null
): boolean {
  if (details.resourceType === 'mainFrame') return false
  const wcId = (details as { webContentsId?: number }).webContentsId
  if (!wcId) return false
  const pageUrl = getPageUrl(wcId)
  if (!pageUrl || !/^https?:/i.test(pageUrl)) return false

  let requestHost: string
  let pageHost: string
  try {
    requestHost = new URL(details.url).hostname
    pageHost = new URL(pageUrl).hostname
  } catch {
    return false
  }
  if (requestHost === pageHost) return false

  const requestSite = getDomain(requestHost)
  const pageSite = getDomain(pageHost)
  if (!requestSite || !pageSite) return false
  return requestSite !== pageSite
}
