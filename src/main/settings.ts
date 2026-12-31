import { app } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_SEARCH_ENGINE } from '@shared/search'
import type { ThemeName } from '@shared/types'

export const THEME_NAMES: readonly ThemeName[] = ['light', 'dark', 'midnight', 'sand', 'system']

export interface Settings {
  protectionEnabled: boolean
  searchEngine: string
  restoreSession: boolean
  autoHibernate: boolean
  theme: ThemeName
  /** Absolute path of the user's Start page background picture, if any. */
  startBackground: string | null
}

const DEFAULTS: Settings = {
  protectionEnabled: true,
  searchEngine: DEFAULT_SEARCH_ENGINE,
  restoreSession: true,
  autoHibernate: true,
  theme: 'light',
  startBackground: null
}

let cache: Settings | null = null

function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

export function getSettings(): Settings {
  if (cache) return cache
  try {
    const parsed = JSON.parse(readFileSync(settingsFile(), 'utf-8')) as Partial<Settings>
    cache = { ...DEFAULTS, ...parsed }
  } catch {
    cache = { ...DEFAULTS }
  }
  return cache
}

export function saveSettings(patch: Partial<Settings>): Settings {
  cache = { ...getSettings(), ...patch }
  try {
    mkdirSync(dirname(settingsFile()), { recursive: true })
    writeFileSync(settingsFile(), JSON.stringify(cache, null, 2), 'utf-8')
  } catch (error) {
    console.error('[traffic] could not save settings:', error)
  }
  return cache
}
