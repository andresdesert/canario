// Looks for a token in every file below a folder. Read only: SQLite files are opened from a copy.
import { copyFileSync, closeSync, existsSync, lstatSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, sep } from 'node:path'
import zlib from 'node:zlib'
import { look, patterns } from './canary.mjs'

const CHUNK = 1 << 20
const DECODE_LIMIT = 64 << 20
const starts = (buffer, ...bytes) => bytes.every((byte, i) => buffer[i] === byte)

const { DatabaseSync } = await import('node:sqlite').catch(() => ({}))
export const canReadSqlite = Boolean(DatabaseSync)

/** Yields every regular file. Symbolic links are never followed. */
export function* walk(root, skipped = []) {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch (error) {
    skipped.push({ path: root, why: error.code ?? 'unreadable' })
    return
  }
  for (const entry of entries) {
    const path = join(root, entry.name)
    if (entry.isDirectory()) yield* walk(path, skipped)
    else if (entry.isFile()) yield path
  }
}

function searchFile(path, wanted) {
  const found = new Set()
  const partial = new Set()
  const overlap = Math.max(...wanted.map(p => p.bytes.length)) - 1
  const fd = openSync(path, 'r')
  try {
    let tail = Buffer.alloc(0)
    const block = Buffer.alloc(CHUNK)
    for (;;) {
      const size = readSync(fd, block, 0, CHUNK, null)
      if (size === 0) break
      const view = Buffer.concat([tail, block.subarray(0, size)])
      for (const p of wanted) if (view.includes(p.bytes)) (p.partial ? partial : found).add(p.how)
      tail = Buffer.from(view.subarray(Math.max(0, view.length - overlap)))
    }
  } finally {
    closeSync(fd)
  }
  return found.size ? found : partial
}

const CLOSED = [['zip', 0x50, 0x4b, 0x03, 0x04], ['xz', 0xfd, 0x37, 0x7a, 0x58, 0x5a], ['bzip2', 0x42, 0x5a, 0x68], ['7z', 0x37, 0x7a, 0xbc, 0xaf], ['lz4', 0x04, 0x22, 0x4d, 0x18]]

/** `read` is called only when the bytes are needed. */
function unpack(name, head, size, read) {
  const closed = CLOSED.find(([, ...magic]) => starts(head, ...magic))
  if (closed) return { kind: closed[0], why: `${closed[0]} archives are not opened` }
  const kind = starts(head, 0x1f, 0x8b) ? 'gzip' : starts(head, 0x28, 0xb5, 0x2f, 0xfd) ? 'zstd' : name.endsWith('.br') ? 'brotli' : null
  if (!kind) {
    // Two bytes are a weak signature: plain text can start with "x^". If it does not unpack, it was not zlib.
    if (head[0] !== 0x78 || (head[0] * 256 + head[1]) % 31 !== 0 || size > DECODE_LIMIT) return null
    try { return { kind: 'zlib', data: zlib.inflateSync(read(), { maxOutputLength: DECODE_LIMIT * 4, finishFlush: zlib.constants.Z_SYNC_FLUSH }) } } catch { return null }
  }
  if (size > DECODE_LIMIT) return { kind, why: 'too large to unpack' }
  const c = zlib.constants
  const max = { maxOutputLength: DECODE_LIMIT * 4 }
  try {
    const data = read()
    // A log that is still open has no ending. The flush setting accepts that.
    if (kind === 'gzip') return { kind, data: zlib.gunzipSync(data, { ...max, finishFlush: c.Z_SYNC_FLUSH }) }
    if (kind === 'brotli') return { kind, data: zlib.brotliDecompressSync(data, { ...max, finishFlush: c.BROTLI_OPERATION_FLUSH }) }
    if (!zlib.zstdDecompressSync) return { kind, why: 'this Node.js version cannot read zstd' }
    return { kind, data: zlib.zstdDecompressSync(data, { ...max, finishFlush: c.ZSTD_e_flush }) }
  } catch (error) {
    return { kind, why: `could not unpack (${error.code ?? 'error'})` }
  }
}

/** Joins what comes in pieces: each new piece is searched together with the end of the one before. */
function joiner(wanted) {
  const whole = wanted.filter(p => !p.partial)
  const ends = new Map()
  const size = Math.max(...whole.map(p => p.bytes.length))
  return (key, bytes) => {
    const text = Buffer.concat([ends.get(key) ?? Buffer.alloc(0), bytes])
    ends.set(key, Buffer.from(text.subarray(Math.max(0, text.length - size))))
    return look(text, whole).size > 0
  }
}

/** Agents often log an answer as it arrives, a few letters per line. Finds a token split that way. */
function searchPieces(bytes, wanted) {
  const join = joiner(wanted)
  const visit = (value, path) => {
    if (typeof value === 'string') return join(path, Buffer.from(value))
    if (value === null || typeof value !== 'object') return false
    const many = Array.isArray(value)
    return Object.entries(value).some(([key, item]) => visit(item, many ? path : `${path}.${key}`))
  }
  for (const line of bytes.toString('utf8').split('\n')) {
    const text = line.replace(/^data:\s*/, '').trim()
    if (!text.startsWith('{') && !text.startsWith('[')) continue
    try { if (visit(JSON.parse(text), '')) return true } catch { /* not JSON */ }
  }
  return false
}

const quote = name => `"${name.replaceAll('"', '""')}"`

function searchSqlite(path, wanted) {
  const folder = mkdtempSync(join(tmpdir(), 'canario-db-'))
  const where = new Map()
  const trouble = new Set()
  let db
  try {
    const copy = join(folder, basename(path))
    for (const suffix of ['', '-wal']) if (existsSync(path + suffix)) copyFileSync(path + suffix, copy + suffix)
    db = new DatabaseSync(copy)
    const tables = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all()
    for (const { name, sql } of tables) {
      const join = joiner(wanted)
      let rows
      try {
        rows = db.prepare(`SELECT * FROM ${quote(name)}`).iterate()
        for (const row of rows) {
          for (const [column, value] of Object.entries(row)) {
            const bytes = typeof value === 'string' ? Buffer.from(value) : value instanceof Uint8Array ? Buffer.from(value) : null
            if (!bytes) continue
            const packed = typeof value === 'string' ? null : unpack('', bytes, bytes.length, () => bytes)
            if (packed?.why) trouble.add(`${name}.${column}: ${packed.why}`)
            if (look(bytes, wanted).size || (packed?.data && look(packed.data, wanted).size)) {
              const key = `${name}.${column}`
              where.set(key, (where.get(key) ?? 0) + 1)
            } else if (join(column, bytes)) where.set(`${name}.${column}, split across rows`, 1)
          }
        }
      } catch (error) {
        // A virtual table may need a module we lack. Its shadow tables are read on their own.
        if (!/^\s*CREATE\s+VIRTUAL/i.test(sql ?? '')) trouble.add(`table ${name} could not be read (${error.code ?? 'error'})`)
      }
    }
    return { where, why: [...trouble].join('; ') }
  } catch (error) {
    return { where, why: `could not open as SQLite (${error.code ?? 'error'})` }
  } finally {
    try { db?.close() } catch { /* it never opened */ }
    rmSync(folder, { recursive: true, force: true })
  }
}

/**
 * @returns {{hits: {path: string, how: string, rows?: Record<string, number>}[], files: number, blind: {path: string, why: string}[]}}
 *   `blind` lists what could not be read. A clean result with blind spots is not a clean result.
 */
export function scan(root, token, { since = 0 } = {}) {
  const wanted = patterns(token)
  const hits = []
  const blind = []
  let files = 0
  for (const path of walk(root, blind)) {
    const name = relative(root, path).split(sep).join('/')
    try {
      const info = lstatSync(path)
      if (info.mtimeMs < since) continue
      files++
      if (name.includes(token)) hits.push({ path: name, how: 'file name' })
      const head = Buffer.alloc(16)
      const fd = openSync(path, 'r')
      try { readSync(fd, head, 0, 16, 0) } finally { closeSync(fd) }

      const raw = searchFile(path, wanted)
      if (head.toString('latin1') === 'SQLite format 3\0') {
        if (canReadSqlite) {
          const { where, why } = searchSqlite(path, wanted)
          if (why) blind.push({ path: name, why })
          if (where.size) {
            hits.push({ path: name, how: 'SQLite row', rows: Object.fromEntries(where) })
            continue
          }
          if (raw.size) {
            hits.push({ path: name, how: 'SQLite leftovers, in no visible row' })
            continue
          }
        }
      }
      for (const how of raw) hits.push({ path: name, how })
      if (!raw.size && info.size <= DECODE_LIMIT && searchPieces(readFileSync(path), wanted)) hits.push({ path: name, how: 'split across lines' })

      const packed = unpack(path, head, info.size, () => readFileSync(path))
      if (packed?.why) blind.push({ path: name, why: packed.why })
      if (packed?.data) {
        const inside = look(packed.data, wanted)
        if (!inside.size && searchPieces(packed.data, wanted)) inside.add('split across lines')
        for (const how of inside) hits.push({ path: name, how: `${how} inside ${packed.kind}` })
      }
    } catch (error) {
      blind.push({ path: name, why: error.code ?? 'unreadable' })
    }
  }
  return { hits, files, blind }
}
