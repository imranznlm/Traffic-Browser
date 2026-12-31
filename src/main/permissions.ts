import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type PermissionDecision = 'allow' | 'block' | 'default'

export interface SitePermissionDefinition {
  id: string
  label: string
  description: string
}

/** Permissions exposed in the site information panel. */
export const SITE_PERMISSIONS: readonly SitePermissionDefinition[] = [
  { id: 'media', label: 'Camera & microphone', description: 'Use your camera and microphone on this site' },
  { id: 'geolocation', label: 'Location', description: 'Know your approximate location' },
  { id: 'notifications', label: 'Notifications', description: 'Send you notifications' },
  { id: 'clipboard-read', label: 'Clipboard', description: 'Read text and images from your clipboard' },
  { id: 'midiSysex', label: 'MIDI devices', description: 'Control and reprogram MIDI devices' }
]

export const SITE_PERMISSION_IDS = new Set(SITE_PERMISSIONS.map((entry) => entry.id))

/** Permissions that are always harmless and don't need an explicit user decision. */
export const DEFAULT_ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write'])

type Decisions = Record<string, Record<string, 'allow' | 'block'>>

/** Resolves a URL (or bare origin) into a canonical origin key, e.g. `https://example.com`. */
export function originOf(url: string | undefined | null): string {
  if (!url) return ''
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    return parsed.origin
  } catch {
    return ''
  }
}

class PermissionStore {
  private decisions: Decisions = {}
  private loaded = false

  private get file(): string {
    return join(app.getPath('userData'), 'permissions.json')
  }

  private load(): void {
    if (this.loaded) return
    this.loaded = true
    try {
      if (!existsSync(this.file)) return
      const parsed: unknown = JSON.parse(readFileSync(this.file, 'utf-8'))
      const sites = (parsed as { sites?: unknown })?.sites
      if (sites && typeof sites === 'object' && !Array.isArray(sites)) {
        const next: Decisions = {}
        for (const [origin, perms] of Object.entries(sites as Record<string, unknown>)) {
          if (!perms || typeof perms !== 'object') continue
          const clean: Record<string, 'allow' | 'block'> = {}
          for (const [perm, value] of Object.entries(perms as Record<string, unknown>)) {
            if (value === 'allow' || value === 'block') clean[perm] = value
          }
          if (Object.keys(clean).length > 0) next[origin] = clean
        }
        this.decisions = next
      }
    } catch {
      this.decisions = {}
    }
  }

  private persist(): void {
    try {
      writeFileSync(this.file, JSON.stringify({ sites: this.decisions }, null, 2), 'utf-8')
    } catch (error) {
      console.error('[traffic] failed to save permissions.json:', error)
    }
  }

  get(origin: string, permission: string): PermissionDecision {
    if (!origin) return 'default'
    this.load()
    const value = this.decisions[origin]?.[permission]
    return value === 'allow' || value === 'block' ? value : 'default'
  }

  set(origin: string, permission: string, decision: PermissionDecision): void {
    if (!origin || !SITE_PERMISSION_IDS.has(permission)) return
    this.load()
    const current = this.decisions[origin] ?? {}
    if (decision === 'default') delete current[permission]
    else current[permission] = decision
    if (Object.keys(current).length === 0) delete this.decisions[origin]
    else this.decisions[origin] = current
    this.persist()
  }

  /** True when the site has explicitly been granted the permission. */
  isAllowed(origin: string, permission: string): boolean {
    return this.get(origin, permission) === 'allow'
  }

  /** True when the site has explicitly been blocked or left at the default (deny) state. */
  isBlocked(origin: string, permission: string): boolean {
    return this.get(origin, permission) !== 'allow'
  }
}

export const permissionStore = new PermissionStore()
