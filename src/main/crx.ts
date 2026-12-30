import { inflateRawSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, normalize, sep } from 'node:path'

const CRX_MAGIC = 'Cr24'

/**
 * Extracts the ZIP payload out of a CRX2/CRX3 package (as served by the Chrome
 * Web Store update endpoint). Returns null when the buffer is not a CRX file.
 */
export function crxToZip(buffer: Buffer): Buffer | null {
  if (buffer.length < 16 || buffer.toString('latin1', 0, 4) !== CRX_MAGIC) return null
  const version = buffer.readUInt32LE(4)
  if (version === 2) {
    const pubKeyLen = buffer.readUInt32LE(8)
    const sigLen = buffer.readUInt32LE(12)
    const offset = 16 + pubKeyLen + sigLen
    return offset < buffer.length ? buffer.subarray(offset) : null
  }
  if (version === 3) {
    const headerSize = buffer.readUInt32LE(8)
    const offset = 12 + headerSize
    return offset < buffer.length ? buffer.subarray(offset) : null
  }
  return null
}

interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  localHeaderOffset: number
}

function findEndOfCentralDirectory(zip: Buffer): number {
  // EOCD is at least 22 bytes and may be followed by a comment of up to 65535 bytes.
  const min = Math.max(0, zip.length - 22 - 0xffff)
  for (let i = zip.length - 22; i >= min; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) return i
  }
  return -1
}

function readEntries(zip: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(zip)
  if (eocd < 0) throw new Error('Not a valid ZIP archive')
  const count = zip.readUInt16LE(eocd + 10)
  let offset = zip.readUInt32LE(eocd + 16)
  const entries: ZipEntry[] = []
  for (let i = 0; i < count; i++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory')
    }
    const method = zip.readUInt16LE(offset + 10)
    const compressedSize = zip.readUInt32LE(offset + 20)
    const nameLen = zip.readUInt16LE(offset + 28)
    const extraLen = zip.readUInt16LE(offset + 30)
    const commentLen = zip.readUInt16LE(offset + 32)
    const localHeaderOffset = zip.readUInt32LE(offset + 42)
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLen)
    entries.push({ name, method, compressedSize, localHeaderOffset })
    offset += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

/** Safely resolves a ZIP entry name under `destDir`, rejecting path traversal. */
function safeJoin(destDir: string, entryName: string): string | null {
  const cleaned = entryName.replace(/\\/g, '/')
  if (!cleaned || cleaned.startsWith('/') || /^[a-zA-Z]:/.test(cleaned)) return null
  const target = normalize(join(destDir, cleaned))
  const root = normalize(destDir + sep)
  if (target !== normalize(destDir) && !target.startsWith(root)) return null
  return target
}

/** Extracts a ZIP buffer into `destDir`. Returns the number of files written. */
export function extractZip(zip: Buffer, destDir: string): number {
  const entries = readEntries(zip)
  let written = 0
  for (const entry of entries) {
    if (entry.name.endsWith('/')) continue
    const target = safeJoin(destDir, entry.name)
    if (!target) throw new Error(`Unsafe path in archive: ${entry.name}`)
    const lh = entry.localHeaderOffset
    if (lh + 30 > zip.length || zip.readUInt32LE(lh) !== 0x04034b50) {
      throw new Error('Corrupt ZIP local header')
    }
    const nameLen = zip.readUInt16LE(lh + 26)
    const extraLen = zip.readUInt16LE(lh + 28)
    const dataStart = lh + 30 + nameLen + extraLen
    const dataEnd = dataStart + entry.compressedSize
    if (dataEnd > zip.length) throw new Error('Truncated ZIP entry')
    const raw = zip.subarray(dataStart, dataEnd)
    let content: Buffer
    if (entry.method === 0) content = Buffer.from(raw)
    else if (entry.method === 8) content = inflateRawSync(raw)
    else throw new Error(`Unsupported ZIP compression method ${entry.method}`)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
    written++
  }
  return written
}
