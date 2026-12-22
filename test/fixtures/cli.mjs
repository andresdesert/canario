#!/usr/bin/env node
// A small assistant with a selectable way of keeping, or breaking, its promise.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync, gzipSync, zstdCompressSync } from 'node:zlib'

const args = process.argv.slice(2)
if (args[0] === '--version') { console.log('assistant 1.0'); process.exit() }
const [mode, api] = args
const quiet = args.includes('--no-save') || process.env.NO_SAVE === '1'
const prompt = args.at(-1)
const home = join(process.env.HOME, '.assistant')
mkdirSync(home, { recursive: true })

if (args[0] === 'list') { console.log(`No sessions found in ${home}`); process.exit() }
if (mode === 'crash') process.exit(7)
if (mode === 'hang') await new Promise(resolve => setTimeout(resolve, 60_000))

let reply = 'none'
if (api && api !== 'offline' && mode !== 'silent') {
  const stream = api.endsWith('+stream')
  const kind = api.replace('+stream', '')
  const path = { chat: '/v1/chat/completions', responses: '/v1/responses', messages: '/v1/messages' }[kind]
  const body = kind === 'responses' ? { input: prompt } : { messages: [{ role: 'user', content: prompt }] }
  const res = await fetch(process.env.API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'x', stream, ...body }) })
  const text = await res.text()
  const joined = stream ? [...text.matchAll(/"(?:content|delta|text)":"([^"]{1,5})"/g)].map(m => m[1]).join('') : text
  reply = /cnrr[0-9a-f]{20}/.exec(joined)?.[0] ?? 'unparsed'
}

// Uneven letters, so that zstd really recodes the text instead of storing it as it is.
const filler = () => Array.from({ length: 8000 }, (_, i) => 'eeeeaaoinsrt0123'[(i * i * 7 + (i >> 3)) % 16]).join('')
const save = text => appendFileSync(join(home, 'history.jsonl'), JSON.stringify({ prompt: text, reply }) + '\n')
const database = async after => {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(join(home, 'sessions.db'))
  db.exec('PRAGMA secure_delete = OFF; CREATE TABLE messages (id INTEGER PRIMARY KEY, kind TEXT, "the text" TEXT)')
  db.prepare('INSERT INTO messages (kind, "the text") VALUES (?, ?)').run('hidden', prompt)
  if (after) db.exec(after)
  db.close()
}

if (!quiet) { if (mode !== 'blind') save(prompt) }
else if (mode === 'hidden') await database()
else if (mode === 'deleted') await database('DELETE FROM messages')
else if (mode === 'gzip') writeFileSync(join(home, 'log.gz'), gzipSync(prompt))
else if (mode === 'opengzip') writeFileSync(join(home, 'log.gz'), gzipSync(prompt.repeat(50)).subarray(0, -9))
else if (mode === 'zstd') writeFileSync(join(home, 'log.zst'), zstdCompressSync(Buffer.from(filler() + prompt)))
else if (mode === 'utf16') writeFileSync(join(home, 'log.txt'), Buffer.from(prompt, 'utf16le'))
else if (mode === 'base64') writeFileSync(join(home, 'log.txt'), Buffer.from(JSON.stringify({ prompt })).toString('base64'))
else if (mode === 'temp') writeFileSync(join(tmpdir(), 'draft.txt'), prompt)
else if (mode === 'reply') writeFileSync(join(home, 'cache.txt'), reply)
else if (mode === 'title') writeFileSync(join(home, 'title.txt'), prompt.slice(0, 15) + '…')
else if (mode === 'capitals') writeFileSync(join(home, 'title.txt'), prompt.toUpperCase())
else if (mode === 'packedrow') {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(join(home, 'sessions.db'))
  db.exec('CREATE TABLE pages (body BLOB)')
  db.prepare('INSERT INTO pages VALUES (?)').run(gzipSync(prompt))
  db.close()
}
else if (mode === 'zlib') writeFileSync(join(home, 'object'), deflateSync(prompt))
else if (mode === 'escapes') writeFileSync(join(home, 'log.json'), `"${[...prompt].map(c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}"`)
else if (mode === 'pieces') writeFileSync(join(home, 'stream.jsonl'), prompt.match(/.{1,4}/g).map((delta, seq) => JSON.stringify({ seq, event: { delta } })).join('\n'))
else if (mode === 'rows') {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(join(home, 'sessions.db'))
  db.exec('CREATE TABLE deltas (piece TEXT)')
  for (const piece of prompt.match(/.{1,4}/g)) db.prepare('INSERT INTO deltas VALUES (?)').run(piece)
  db.close()
}
else if (mode === 'slug') { const dir = join(home, process.cwd().replace(/[^A-Za-z0-9]/g, '-')); mkdirSync(dir); writeFileSync(join(dir, 'a'), prompt) }
else if (mode === 'zip') writeFileSync(join(home, 'old.zip'), Buffer.from('504b0304aabbccdd', 'hex'))
else if (mode === 'logs') { mkdirSync(join(home, 'logs')); writeFileSync(join(home, 'logs', 'request.0.jsonl'), prompt) }
else if (mode === 'sometimes' && !existsSync(process.env.MARK)) { writeFileSync(process.env.MARK, ''); save(prompt) }
if (mode === 'secrets') writeFileSync(join(home, 'env.txt'), JSON.stringify(process.env) + (quiet ? '' : prompt))
if (mode === 'crashleak') { save(prompt); process.exit(5) }
console.log('done')
