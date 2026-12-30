import { app, net, session } from 'electron'
import type { Session } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type { ExtensionAction } from '@shared/types'
import { crxToZip, extractZip } from './crx'

export type ExtensionSource = 'unpacked' | 'crx' | 'store'

export interface ExtensionRecord {
  id: string
  name: string
  version: string
  description: string
  path: string
  source: ExtensionSource
  enabled: boolean
  installedAt: number
  storeId?: string
}

export interface ExtensionInfo extends ExtensionRecord {
  manifestVersion: number | null
  icon: string | null
  loaded: boolean
  error: string | null
  /** Relative path of the toolbar popup inside the extension, if it has one. */
  popup: string | null
  actionTitle: string | null
  actionIcon: string | null
}

interface ActionManifest {
  default_icon?: unknown
  default_popup?: string
  default_title?: string
}

interface Manifest {
  manifest_version?: number
  name?: string
  version?: string
  description?: string
  default_locale?: string
  icons?: Record<string, string>
  action?: ActionManifest
  browser_action?: ActionManifest
}

const STORE_ID_PATTERN = /^[a-p]{32}$/

export class ExtensionManager {
  private session: Session | null = null
  private records: ExtensionRecord[] = []
  private errors = new Map<string, string>()

  private get storeFile(): string {
    return join(app.getPath('userData'), 'extensions.json')
  }

  private get extensionsDir(): string {
    return join(app.getPath('userData'), 'extensions')
  }

  constructor() {
    this.loadRecords()
  }

  private loadRecords(): void {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.storeFile, 'utf-8'))
      const list = (parsed as { extensions?: unknown })?.extensions
      if (Array.isArray(list)) {
        this.records = list.filter(
          (r): r is ExtensionRecord =>
            !!r &&
            typeof r === 'object' &&
            typeof (r as ExtensionRecord).id === 'string' &&
            typeof (r as ExtensionRecord).path === 'string' &&
            typeof (r as ExtensionRecord).name === 'string'
        )
      }
    } catch {
      this.records = []
    }
  }

  private persist(): void {
    try {
      writeFileSync(this.storeFile, JSON.stringify({ extensions: this.records }, null, 2), 'utf-8')
    } catch (error) {
      console.error('[traffic] failed to save extensions.json:', error)
    }
  }

  private readManifest(dir: string): Manifest {
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf-8')) as Manifest
    if (!manifest || typeof manifest !== 'object') throw new Error('manifest.json is not an object')
    if (!manifest.name || !manifest.version) throw new Error('manifest.json is missing name or version')
    return this.localize(dir, manifest)
  }

  /** Resolves `__MSG_key__` placeholders using the extension's `_locales` messages. */
  private localize(dir: string, manifest: Manifest): Manifest {
    const name = manifest.name ?? ''
    const description = manifest.description ?? ''
    const title = manifest.action?.default_title ?? manifest.browser_action?.default_title ?? ''
    const hasPlaceholder = (text: string): boolean => text.includes('__MSG_')
    if (!hasPlaceholder(name) && !hasPlaceholder(description) && !hasPlaceholder(title)) return manifest

    const candidates: string[] = []
    const defaultLocale = typeof manifest.default_locale === 'string' ? manifest.default_locale : ''
    if (defaultLocale) candidates.push(defaultLocale, defaultLocale.split('_')[0])
    candidates.push('en', 'en_US')
    for (const locale of candidates) {
      try {
        const file = join(dir, '_locales', locale, 'messages.json')
        const messages = JSON.parse(readFileSync(file, 'utf-8')) as Record<string, { message?: string }>
        const byLower = new Map<string, string>()
        for (const [key, value] of Object.entries(messages)) {
          if (value && typeof value.message === 'string') byLower.set(key.toLowerCase(), value.message)
        }
        const resolveMessage = (text: string): string =>
          text.replace(/__MSG_([A-Za-z0-9_@]+?)__/g, (whole, key: string) => byLower.get(key.toLowerCase()) ?? whole)
        const withTitle = (action: ActionManifest | undefined): ActionManifest | undefined =>
          action && typeof action.default_title === 'string' && action.default_title
            ? { ...action, default_title: resolveMessage(action.default_title) }
            : action
        return {
          ...manifest,
          name: resolveMessage(name),
          description: resolveMessage(description),
          action: withTitle(manifest.action),
          browser_action: withTitle(manifest.browser_action)
        }
      } catch {
        // try the next locale
      }
    }
    return manifest
  }

  private iconFromSet(dir: string, icons: unknown): string | null {
    let map: Record<string, string>
    if (typeof icons === 'string' && icons) {
      map = { '48': icons }
    } else if (icons && typeof icons === 'object' && !Array.isArray(icons)) {
      map = icons as Record<string, string>
    } else {
      return null
    }
    const root = resolve(dir)
    const sizes = Object.keys(map)
      .map((k) => ({ key: k, size: Number(k) || 0, file: map[k] }))
      .filter((i) => typeof i.file === 'string' && i.file)
      .sort((a, b) => {
        // Prefer 48–128px icons, then the closest larger icon.
        const score = (n: number): number => (n >= 48 && n <= 128 ? 0 : n < 48 ? 1 : 2)
        return score(a.size) - score(b.size) || Math.abs(a.size - 64) - Math.abs(b.size - 64)
      })
    for (const { file } of sizes) {
      try {
        const full = resolve(dir, file.replace(/^\/+/, ''))
        if (!full.startsWith(root)) continue
        if (!existsSync(full)) continue
        const ext = full.toLowerCase().split('.').pop() ?? ''
        const mime =
          ext === 'svg'
            ? 'image/svg+xml'
            : ext === 'jpg' || ext === 'jpeg'
              ? 'image/jpeg'
              : ext === 'webp'
                ? 'image/webp'
                : 'image/png'
        const data = readFileSync(full).toString('base64')
        return `data:${mime};base64,${data}`
      } catch {
        // try the next icon
      }
    }
    return null
  }

  /** Loads every enabled extension into the default session (called once at app start). */
  async init(target: Session): Promise<void> {
    this.session = target
    for (const record of this.records) {
      if (!record.enabled) continue
      await this.tryLoad(record)
    }
    this.persistIfChanged()
  }

  private changed = false

  private persistIfChanged(): void {
    if (this.changed) {
      this.changed = false
      this.persist()
    }
  }

  private async tryLoad(record: ExtensionRecord): Promise<boolean> {
    const ses = this.session
    if (!ses) return false
    try {
      if (!existsSync(join(record.path, 'manifest.json'))) {
        throw new Error('Extension folder is missing (was it moved or deleted?)')
      }
      const manifest = this.readManifest(record.path)
      const extension = await ses.extensions.loadExtension(record.path, { allowFileAccess: false })
      if (extension.id !== record.id) {
        record.id = extension.id
        this.changed = true
      }
      const nextName = manifest.name ?? record.name
      const nextVersion = manifest.version ?? record.version
      if (nextName !== record.name || nextVersion !== record.version) {
        record.name = nextName
        record.version = nextVersion
        this.changed = true
      }
      this.errors.delete(record.id)
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.errors.set(record.id, message)
      console.error(`[traffic] failed to load extension "${record.name}":`, message)
      return false
    }
  }

  list(): ExtensionInfo[] {
    const loadedIds = new Set((this.session?.extensions.getAllExtensions() ?? []).map((e) => e.id))
    return this.records.map((record) => {
      let manifest: Manifest | null = null
      try {
        manifest = this.readManifest(record.path)
      } catch {
        manifest = null
      }
      const action = manifest?.action ?? manifest?.browser_action
      let popup: string | null = null
      if (manifest && action && typeof action.default_popup === 'string' && action.default_popup.trim()) {
        try {
          const root = resolve(record.path)
          const raw = action.default_popup.trim().split(/[?#]/)[0].replace(/^\/+/, '')
          const full = resolve(root, raw)
          if (full.startsWith(root) && existsSync(full)) popup = relative(root, full).replace(/\\/g, '/')
        } catch {
          popup = null
        }
      }
      const actionTitle =
        action && typeof action.default_title === 'string' && action.default_title.trim()
          ? action.default_title.trim()
          : null
      return {
        ...record,
        name: manifest?.name ?? record.name,
        description: manifest?.description ?? record.description,
        manifestVersion: manifest?.manifest_version ?? null,
        icon: manifest ? this.iconFromSet(record.path, manifest.icons) : null,
        loaded: loadedIds.has(record.id),
        error: this.errors.get(record.id) ?? null,
        popup,
        actionTitle,
        actionIcon: manifest ? this.iconFromSet(record.path, action?.default_icon) : null
      }
    })
  }

  /** Enabled extensions that expose a toolbar button with a popup. */
  getActions(): ExtensionAction[] {
    const actions: ExtensionAction[] = []
    for (const info of this.list()) {
      if (!info.enabled || !info.loaded || !info.popup) continue
      actions.push({
        id: info.id,
        name: info.name,
        title: info.actionTitle || info.name,
        icon: info.actionIcon ?? info.icon,
        popup: info.popup
      })
    }
    return actions
  }

  private upsert(record: ExtensionRecord): void {
    const index = this.records.findIndex((r) => r.id === record.id)
    if (index >= 0) this.records[index] = record
    else this.records.push(record)
    this.persist()
  }

  /** Loads an unpacked extension straight from a folder. */
  async installUnpacked(dir: string): Promise<{ ok: true; info: ExtensionInfo } | { ok: false; error: string }> {
    try {
      const full = resolve(dir)
      const manifest = this.readManifest(full)
      if (!this.session) throw new Error('Browser is not ready yet')
      const extension = await this.session.extensions.loadExtension(full, { allowFileAccess: false })
      const record: ExtensionRecord = {
        id: extension.id,
        name: manifest.name ?? extension.name,
        version: manifest.version ?? extension.version,
        description: manifest.description ?? '',
        path: full,
        source: 'unpacked',
        enabled: true,
        installedAt: Date.now()
      }
      this.errors.delete(record.id)
      this.upsert(record)
      const info = this.list().find((e) => e.id === record.id)
      return info ? { ok: true, info } : { ok: false, error: 'Extension loaded but could not be listed' }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Unpacks a CRX buffer into the app's extension folder and loads it. */
  async installCrxBuffer(
    buffer: Buffer,
    source: 'crx' | 'store',
    storeId?: string
  ): Promise<{ ok: true; info: ExtensionInfo } | { ok: false; error: string }> {
    const zip = crxToZip(buffer)
    if (!zip) return { ok: false, error: 'Not a valid CRX package' }
    if (!this.session) return { ok: false, error: 'Browser is not ready yet' }
    const dir = join(this.extensionsDir, randomUUID())
    try {
      mkdirSync(dir, { recursive: true })
      extractZip(zip, dir)
      const manifest = this.readManifest(dir)
      const extension = await this.session.extensions.loadExtension(dir, { allowFileAccess: false })
      const record: ExtensionRecord = {
        id: extension.id,
        name: manifest.name ?? extension.name,
        version: manifest.version ?? extension.version,
        description: manifest.description ?? '',
        path: dir,
        source,
        enabled: true,
        installedAt: Date.now(),
        ...(storeId ? { storeId } : {})
      }
      this.errors.delete(record.id)
      // A re-install of the same extension replaces the previous copy.
      const previous = this.records.find((r) => r.id === record.id)
      if (previous && previous.path !== dir) this.removeStoredDir(previous.path)
      this.upsert(record)
      const info = this.list().find((e) => e.id === record.id)
      return info ? { ok: true, info } : { ok: false, error: 'Extension loaded but could not be listed' }
    } catch (error) {
      this.removeStoredDir(dir)
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async installCrxFile(filePath: string): Promise<{ ok: true; info: ExtensionInfo } | { ok: false; error: string }> {
    try {
      return await this.installCrxBuffer(readFileSync(filePath), 'crx')
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Downloads a CRX from the Chrome Web Store update service by extension ID or URL. */
  async installFromStore(input: string): Promise<{ ok: true; info: ExtensionInfo } | { ok: false; error: string }> {
    const match = input.trim().match(/[a-p]{32}/)
    if (!match) return { ok: false, error: 'Could not find a Chrome Web Store extension ID in that link or ID' }
    const storeId = match[0]
    const chromeVersion = process.versions.chrome ?? '130.0.0.0'
    const url =
      'https://clients2.google.com/service/update2/crx?response=redirect&prodversion=' +
      encodeURIComponent(chromeVersion) +
      '&acceptformat=crx2,crx3&x=' +
      encodeURIComponent(`id=${storeId}&uc`)
    try {
      const response = await net.fetch(url, { redirect: 'follow' })
      if (!response.ok) return { ok: false, error: `Chrome Web Store returned HTTP ${response.status}` }
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length < 16) return { ok: false, error: 'Chrome Web Store returned an empty package' }
      return await this.installCrxBuffer(buffer, 'store', storeId)
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async setEnabled(id: string, enabled: boolean): Promise<ExtensionInfo[]> {
    const record = this.records.find((r) => r.id === id)
    if (record && this.session) {
      if (enabled) {
        record.enabled = true
        const ok = await this.tryLoad(record)
        if (!ok) record.enabled = false
      } else {
        try {
          if (this.session.extensions.getExtension(id)) this.session.extensions.removeExtension(id)
        } catch (error) {
          console.error('[traffic] failed to unload extension:', error)
        }
        record.enabled = false
        this.errors.delete(id)
      }
      this.persist()
    }
    return this.list()
  }

  private removeStoredDir(dir: string): void {
    try {
      const root = resolve(this.extensionsDir)
      const target = resolve(dir)
      const rel = relative(root, target)
      if (rel && !rel.startsWith('..') && !rel.includes(':')) rmSync(target, { recursive: true, force: true })
    } catch {
      // best-effort cleanup
    }
  }

  async remove(id: string): Promise<ExtensionInfo[]> {
    const record = this.records.find((r) => r.id === id)
    if (record && this.session) {
      try {
        if (this.session.extensions.getExtension(id)) this.session.extensions.removeExtension(id)
      } catch (error) {
        console.error('[traffic] failed to unload extension:', error)
      }
      if (record.source !== 'unpacked') this.removeStoredDir(record.path)
      this.records = this.records.filter((r) => r.id !== id)
      this.errors.delete(id)
      this.persist()
    }
    return this.list()
  }
}

/** Ensures the session helper used by Electron's extension API is available when needed. */
export function defaultExtensionSession(): Session {
  return session.defaultSession
}
