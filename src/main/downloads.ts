import { app, shell } from 'electron'
import type { DownloadItem, Session } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { basename, extname, join } from 'node:path'

export type DownloadStatus = 'progressing' | 'completed' | 'cancelled' | 'interrupted'

export interface DownloadInfo {
  id: string
  filename: string
  url: string
  savePath: string
  state: DownloadStatus
  receivedBytes: number
  totalBytes: number
  startedAt: number
}

interface Entry {
  info: DownloadInfo
  item: DownloadItem
}

const MAX_ITEMS = 100

export class DownloadManager {
  private readonly entries = new Map<string, Entry>()
  private onUpdate: () => void = () => {}

  constructor(private readonly session: Session) {}

  init(): void {
    this.session.on('will-download', (_event, item) => this.handle(item))
  }

  setUpdateHandler(handler: () => void): void {
    this.onUpdate = handler
  }

  list(): DownloadInfo[] {
    return [...this.entries.values()]
      .map((entry) => ({ ...entry.info }))
      .sort((a, b) => b.startedAt - a.startedAt)
  }

  hasActive(): boolean {
    for (const entry of this.entries.values()) {
      if (entry.info.state === 'progressing') return true
    }
    return false
  }

  open(id: string): void {
    const entry = this.entries.get(id)
    if (entry?.info.state === 'completed') void shell.openPath(entry.info.savePath)
  }

  showInFolder(id: string): void {
    const entry = this.entries.get(id)
    if (entry) shell.showItemInFolder(entry.info.savePath)
  }

  cancel(id: string): void {
    const entry = this.entries.get(id)
    if (entry && entry.info.state === 'progressing') entry.item.cancel()
  }

  private handle(item: DownloadItem): void {
    const dir = app.getPath('downloads')
    try {
      mkdirSync(dir, { recursive: true })
    } catch {
      // let Electron report the failure through item state
    }

    const desired = item.getFilename() || 'download'
    const fullPath = uniquePath(dir, desired)
    item.setSavePath(fullPath)

    const info: DownloadInfo = {
      id: randomUUID(),
      filename: basename(fullPath),
      url: item.getURL(),
      savePath: fullPath,
      state: 'progressing',
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
      startedAt: Date.now()
    }
    const entry: Entry = { info, item }
    this.entries.set(info.id, entry)

    item.on('updated', (_event, state) => {
      info.receivedBytes = item.getReceivedBytes()
      info.totalBytes = item.getTotalBytes()
      info.state = state === 'interrupted' ? 'interrupted' : 'progressing'
      this.emit()
    })

    item.on('done', (_event, state) => {
      info.receivedBytes = item.getReceivedBytes()
      info.totalBytes = item.getTotalBytes()
      info.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted'
      this.emit()
    })

    this.trim()
    this.emit()
  }

  private trim(): void {
    if (this.entries.size <= MAX_ITEMS) return
    const sorted = [...this.entries.values()].sort((a, b) => a.info.startedAt - b.info.startedAt)
    for (const entry of sorted.slice(0, this.entries.size - MAX_ITEMS)) {
      if (entry.info.state !== 'progressing') this.entries.delete(entry.info.id)
    }
  }

  private emit(): void {
    try {
      this.onUpdate()
    } catch (error) {
      console.error('[traffic] download update handler failed:', error)
    }
  }
}

function uniquePath(dir: string, filename: string): string {
  const safe = filename.replace(/[\\/:*?"<>|]/g, '_')
  const ext = extname(safe)
  const stem = ext ? safe.slice(0, -ext.length) : safe
  let candidate = join(dir, safe)
  let index = 1
  while (existsSync(candidate)) {
    candidate = join(dir, `${stem} (${index})${ext}`)
    index += 1
  }
  return candidate
}
