// Canary tokens and the byte patterns they can turn into on disk.
import { randomBytes } from 'node:crypto'

/** Lowercase letters and digits only, so JSON, URL and shell quoting leave it untouched. */
export const newCanary = (label = 'x') => `cnr${label}${randomBytes(10).toString('hex')}`

/** A cut title still holds the first letters. Twelve are enough: eight of them are random. */
const START = 12

/**
 * Every way we look for a token. Base64 depends on where the token starts inside the
 * encoded text, so there is one pattern per alignment, without the characters that
 * would also carry neighbouring bytes.
 */
export function patterns(token) {
  const raw = Buffer.from(token, 'utf8')
  const hex = raw.toString('hex')
  const escaped = [...raw].map(byte => `\\u00${byte.toString(16)}`).join('')
  const list = [
    { how: 'plain text', bytes: raw },
    { how: 'plain text, in capitals', bytes: Buffer.from(token.toUpperCase()) },
    { how: 'only its first letters', bytes: raw.subarray(0, START), partial: true },
    { how: 'only its first letters', bytes: Buffer.from(token.toUpperCase()).subarray(0, START), partial: true },
    { how: 'only its first letters', bytes: Buffer.from(token.slice(0, START), 'utf16le'), partial: true },
    { how: 'UTF-16LE', bytes: Buffer.from(token, 'utf16le') },
    { how: 'UTF-16BE', bytes: Buffer.from(token, 'utf16le').swap16() },
    { how: 'Unicode escapes', bytes: Buffer.from(escaped) },
    { how: 'Unicode escapes', bytes: Buffer.from(escaped.replace(/[a-f]/g, c => c.toUpperCase())) },
    { how: 'hex', bytes: Buffer.from(hex) },
    { how: 'hex', bytes: Buffer.from(hex.toUpperCase()) }
  ]
  for (const shift of [0, 1, 2]) {
    const text = Buffer.concat([Buffer.alloc(shift), raw]).toString('base64').replace(/=+$/, '')
    const from = shift === 0 ? 0 : shift + 1
    const whole = Math.floor(((shift + raw.length) * 8) / 6)
    list.push({ how: 'base64', bytes: Buffer.from(text.slice(from, whole)) })
  }
  return list
}

/** The names of the patterns present in some bytes. Partial matches count only on their own. */
export function look(bytes, wanted) {
  const found = wanted.filter(p => bytes.includes(p.bytes))
  const whole = found.filter(p => !p.partial)
  return new Set((whole.length ? whole : found).map(p => p.how))
}
