import { app, protocol } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const PAGES: Record<string, string> = {
  start: 'start.html',
  settings: 'settings.html',
  downloads: 'downloads.html',
  extensions: 'extensions.html',
  history: 'history.html',
  bookmarks: 'bookmarks.html',
  tabs: 'tabs.html',
  apps: 'apps.html'
}

/** Must be called before the app is ready. */
export function registerPrivilegedSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'traffic',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true
      }
    }
  ])
}

export function registerProtocolHandlers(): void {
  protocol.handle('traffic', async (request) => {
    let url: URL
    try {
      url = new URL(request.url)
    } catch {
      return new Response('Bad request', { status: 400 })
    }

    const file = PAGES[url.host]
    if (!file) return new Response('Not found', { status: 404 })

    try {
      const html = await readFile(join(app.getAppPath(), 'resources', file), 'utf-8')
      return new Response(html, {
        headers: { 'content-type': 'text/html; charset=utf-8' }
      })
    } catch (error) {
      return new Response(
        `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px"><h1>Page unavailable</h1><pre>${String(error)}</pre></body>`,
        { status: 500, headers: { 'content-type': 'text/html; charset=utf-8' } }
      )
    }
  })
}
