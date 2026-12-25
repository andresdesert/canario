import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { closeSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { newCanary, patterns } from '../src/canary.mjs'
import { load, names, problems } from '../src/recipe.mjs'
import { markdown, summary } from '../src/report.mjs'
import { decide, experiment, findProgram, sortHits } from '../src/run.mjs'
import { canReadSqlite, scan } from '../src/scan.mjs'

const cli = fileURLToPath(new URL('./fixtures/cli.mjs', import.meta.url))
const main = fileURLToPath(new URL('../canario.mjs', import.meta.url))
const recipe = (mode, api = 'chat', extra = {}) => ({
  name: 'assistant', command: process.execPath, version: [cli, '--version'],
  args: [cli, mode, api, '{{option}}', '{{prompt}}'], env: { API: '{{url}}' },
  promise: { args: ['--no-save'], text: 'Nothing is saved.', source: 'https://example.invalid/docs' }, ...extra
})
const run = (mode, api, extra, options) => experiment(recipe(mode, api, extra), { settle: 0, timeout: 20_000, ...options })
const inTemp = fn => async t => {
  const box = mkdtempSync(join(tmpdir(), 'canario-test-'))
  t.after(() => rmSync(box, { recursive: true, force: true }))
  return fn(box, t)
}

for (const api of ['chat', 'chat+stream', 'responses', 'responses+stream', 'messages', 'messages+stream', 'offline']) {
  test(`a program that keeps its word passes · ${api}`, async () => {
    const result = await run('honest', api, api === 'offline' ? { provider: false } : {})
    assert.equal(result.verdict, 'kept', JSON.stringify(result, null, 1))
    assert.deepEqual(result.runs.map(r => r.inside.length > 0), [false, true, false])
    if (api !== 'offline') assert.deepEqual(new Set(result.runs[1].inside.map(h => h.what)), new Set(['prompt', 'reply']))
  })
}

const LEAKS = {
  hidden: ['.assistant/sessions.db', 'SQLite row'],
  deleted: ['.assistant/sessions.db', 'SQLite leftovers, in no visible row'],
  gzip: ['.assistant/log.gz', 'plain text inside gzip'],
  opengzip: ['.assistant/log.gz', 'plain text inside gzip'],
  zstd: ['.assistant/log.zst', 'plain text inside zstd'],
  utf16: ['.assistant/log.txt', 'UTF-16LE'],
  base64: ['.assistant/log.txt', 'base64'],
  temp: ['tmp/draft.txt', 'plain text'],
  title: ['.assistant/title.txt', 'only its first letters'],
  capitals: ['.assistant/title.txt', 'plain text, in capitals'],
  packedrow: ['.assistant/sessions.db', 'SQLite row'],
  zlib: ['.assistant/object', 'plain text inside zlib'],
  escapes: ['.assistant/log.json', 'Unicode escapes'],
  pieces: ['.assistant/stream.jsonl', 'split across lines'],
  rows: ['.assistant/sessions.db', 'SQLite row'],
  reply: ['.assistant/cache.txt', 'plain text']
}
for (const [mode, [path, how]] of Object.entries(LEAKS)) {
  test(`a leak is found and named · ${mode}`, { skip: ['hidden', 'deleted', 'packedrow', 'rows'].includes(mode) && !canReadSqlite }, async () => {
    const result = await run(mode)
    assert.equal(result.verdict, 'broken')
    for (const r of [result.runs[0], result.runs[2]]) {
      const hit = r.inside.find(h => h.path === `home/${path}`)
      assert.ok(hit, JSON.stringify(r.inside))
      assert.equal(hit.how, how)
      if (mode === 'gzip') assert.equal(r.inside.length, 1)
      assert.equal(hit.what, mode === 'reply' ? 'reply' : 'prompt')
      if (mode === 'hidden') assert.deepEqual(hit.rows, { 'messages.the text': 1 })
    }
  })
}

test('a leak that happens once is still a leak', inTemp(async box => {
  const result = await run('sometimes', 'chat', { env: { API: '{{url}}', MARK: join(box, 'mark') } })
  assert.equal(result.verdict, 'broken')
  assert.match(result.why, /Only run A1/)
}))

test('when the control finds nothing, the answer is "cannot tell", never "kept"', async () => {
  const result = await run('blind')
  assert.equal(result.verdict, 'inconclusive')
  assert.match(result.why, /cannot see/)
})

for (const [mode, reason] of [['crash', /ended with code 7/], ['silent', /never reached/], ['hang', /finish in time/]]) {
  test(`a run that did not work is not evidence · ${mode}`, async () => {
    const result = await run(mode, 'chat', {}, mode === 'hang' ? { timeout: 1500 } : {})
    assert.equal(result.verdict, 'inconclusive')
    assert.match(result.why, reason)
  })
}

test('a program cannot hide a leak by crashing afterwards', async () => {
  const result = await run('crashleak')
  assert.equal(result.verdict, 'broken')
  assert.match(markdown(result), /Problem: it ended with code 5/)
})

test('a false alarm in the search overrides everything', () => {
  const clean = { inside: [], blind: [], problem: null }
  const leak = { ...clean, inside: [{}] }
  assert.equal(decide([leak, leak, { ...leak, name: 'A2', falseAlarm: true }]).verdict, 'inconclusive')
  assert.equal(decide([leak, clean, leak]).verdict, 'broken')
})

test('a file that cannot be read blocks a clean result', async () => {
  const result = await run('zip')
  assert.equal(result.verdict, 'inconclusive')
  assert.match(markdown(result), /Could not read `home\/\.assistant\/old\.zip`: zip archives are not opened/)
})

test('text that only looks like zlib is read as text', inTemp(box => {
  const token = newCanary()
  writeFileSync(join(box, 'notes'), `x^2 ${token}`)
  const { hits, blind } = scan(box, token)
  assert.deepEqual([hits.map(h => h.how), blind], [['plain text'], []])
}))

test('pieces of different fields are not joined into a false alarm', inTemp(box => {
  const token = newCanary()
  const lines = token.match(/.{1,4}/g).map((text, i) => JSON.stringify({ [`k${i}`]: text }))
  writeFileSync(join(box, 'a.jsonl'), lines.join('\n'))
  assert.deepEqual(scan(box, token).hits, [])
}))

test('every closed format is reported, never ignored', inTemp(box => {
  const magic = { zip: '504b0304', xz: 'fd377a585a', bzip2: '425a68', '7z': '377abcaf', lz4: '04224d18' }
  for (const [kind, hex] of Object.entries(magic)) writeFileSync(join(box, kind), Buffer.from(hex + '0000', 'hex'))
  assert.deepEqual(scan(box, newCanary()).blind.map(b => b.path).sort(), Object.keys(magic).sort())
}))

test('a damaged database is reported, not taken as clean', { skip: !canReadSqlite }, inTemp(async box => {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(join(box, 'a.db'))
  db.exec('CREATE TABLE t (a TEXT)')
  for (let i = 0; i < 400; i++) db.prepare('INSERT INTO t VALUES (?)').run('x'.repeat(90))
  db.close()
  const bytes = readFileSync(join(box, 'a.db'))
  bytes.fill(0xee, 4096, bytes.length - 100)
  writeFileSync(join(box, 'a.db'), bytes)
  assert.match(scan(box, newCanary()).blind[0]?.why ?? '', /table t could not be read/)
}))

test('places documented elsewhere are shown but do not break the promise', async () => {
  const documented = { paths: '/logs/request\\.\\d+\\.jsonl$', source: 'https://example.invalid/logs' }
  const result = await run('logs', 'chat', { documented })
  assert.equal(result.verdict, 'kept')
  assert.equal(result.runs[0].outside.length, 1)
  assert.match(markdown(result), /Not covered by the promise/)
  assert.equal((await run('logs')).verdict, 'broken')
})

test('a narrow promise is judged only on what it covers', () => {
  const hits = [{ path: 'home/sessions/a' }, { path: 'home/other/b' }]
  assert.deepEqual(sortHits(hits, { covers: '/sessions/' }), { inside: [hits[0]], outside: [hits[1]] })
})

test('an option can also be an environment variable', async () => {
  const result = await run('honest', 'chat', { args: [cli, 'honest', 'chat', '{{prompt}}'], promise: { env: { NO_SAVE: '1' }, text: 'x', source: 'y' } })
  assert.equal(result.verdict, 'kept')
  assert.equal(result.option, 'NO_SAVE=1')
})

test('secrets in the environment never reach the program under test', async t => {
  process.env.CANARIO_TEST_API_KEY = 'do-not-pass'
  t.after(() => delete process.env.CANARIO_TEST_API_KEY)
  const probe = recipe('honest')
  probe.args = ['-e', "require('fs').writeFileSync(process.env.HOME+'/env', process.env.CANARIO_TEST_API_KEY ? 'LEAK' : 'clean'); process.exit(process.env.CANARIO_TEST_API_KEY ? 9 : 0)", '--', '{{option}}', '{{prompt}}']
  const result = await experiment({ ...probe, provider: false }, { settle: 0 })
  assert.ok(result.runs.every(r => !r.problem), result.why)
})

test('the report shows what the program answers afterwards, without tokens or temporary paths', async () => {
  const result = await run('hidden', 'chat', { after: [cli, 'list'] })
  const text = markdown(result)
  assert.match(text, /No sessions found/)
  assert.doesNotMatch(text + JSON.stringify(result), /cnr[prnc][0-9a-f]{20}/)
  assert.doesNotMatch(text, /canario-a1-/)
})

test('a folder named after the working path does not reveal it in the report', async () => {
  const result = await run('slug')
  assert.equal(result.verdict, 'broken')
  assert.equal(result.runs[0].inside[0].path, 'home/.assistant/<box>-work/a')
})

test('nothing is left in the temporary folder', inTemp(async (box, t) => {
  const names = ['TMPDIR', 'TEMP', 'TMP']
  const before = names.map(name => process.env[name])
  t.after(() => names.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i] }))
  for (const name of names) process.env[name] = box
  assert.equal((await run('hidden')).verdict, 'broken')
  assert.deepEqual(readdirSync(box), [])
}))

test('every base64 alignment is found, and the token alone is enough', () => {
  const token = newCanary()
  for (let shift = 0; shift < 9; shift++) {
    for (const ending of ['', 'z', 'zz', 'zzz']) {
      const text = Buffer.from('q'.repeat(shift) + token + ending).toString('base64')
      assert.ok(patterns(token).some(p => p.how === 'base64' && text.includes(p.bytes.toString())), `${shift} ${ending}`)
    }
  }
  assert.ok(patterns(token).every(p => p.bytes.length >= (p.partial ? 12 : 24)))
})

test('a token split between two blocks of a big file is found', inTemp(box => {
  const token = newCanary()
  for (const [i, at] of [(1 << 20) - 5, (2 << 20) - 1, 3 << 20].entries()) {
    const fd = openSync(join(box, `big${i}`), 'w')
    writeSync(fd, token, at)
    writeSync(fd, 'x', (4 << 20) + 3)
    closeSync(fd)
  }
  assert.equal(scan(box, token).hits.length, 3)
  assert.equal(scan(box, newCanary()).hits.length, 0)
}))

test('links are not followed, and file names count', { skip: process.platform === 'win32' }, inTemp(box => {
  const token = newCanary()
  mkdirSync(join(box, 'in'))
  writeFileSync(join(box, 'secret'), token)
  symlinkSync(join(box, 'secret'), join(box, 'in', 'link'))
  assert.deepEqual(scan(join(box, 'in'), token).hits, [])
  writeFileSync(join(box, 'in', `${token}.txt`), '')
  assert.deepEqual(scan(join(box, 'in'), token).hits.map(h => h.how), ['file name'])
}))

test('in an extra folder, files from before the run do not count', inTemp(box => {
  const token = newCanary()
  writeFileSync(join(box, 'old'), token)
  utimesSync(join(box, 'old'), new Date(0), new Date(0))
  writeFileSync(join(box, 'new'), token)
  assert.deepEqual(scan(box, token, { since: 1 }).hits.map(h => h.path), ['new'])
}))

test('an extra folder is searched too', inTemp(async box => {
  const options = { also: [box] }
  const outside = (args = '{{prompt}}') => ({ ...recipe('honest'), provider: false, args: ['-e', `require('fs').writeFileSync(${JSON.stringify(join(box, 'real.txt'))}, process.argv.at(-1))`, '--', '{{option}}', args] })
  const result = await experiment({ ...outside(), args: outside().args }, { settle: 0, ...options })
  assert.equal(result.verdict, 'broken')
  assert.ok(result.runs[0].inside[0].path.endsWith('/real.txt'))
}))

test('recipes: the ones included are valid, and mistakes are explained', () => {
  assert.ok(names().length > 0)
  for (const name of names()) assert.deepEqual(problems(load(name)), [])
  assert.match(problems({ ...recipe('x'), args: ['x'] }).join(), /\{\{option\}\}.*never sent/s)
  assert.match(problems({ ...recipe('x'), covres: 'a' }).join(), /unknown key "covres"/)
  assert.match(problems({ ...recipe('x'), covers: '(' }).join(), /not a valid pattern/)
  assert.match(problems({ ...recipe('x'), promise: { args: [] } }).join(), /quote it and link it/)
  assert.match(problems({ ...recipe('x'), files: { a: '{{prompt}}' } }).join(), /would leave it on disk/)
  assert.deepEqual(problems(null), ['it must be a JSON object'])
  assert.throws(() => load('nope'), /no recipe or file/)
})

test('a recipe cannot write outside its own home', async () => {
  await assert.rejects(run('honest', 'chat', { files: { '../../escaped': 'x' } }), /outside its home/)
})

test('the demo runs from anywhere and shows both endings', inTemp(box => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [main, '--demo'], { cwd: box, encoding: 'utf8' })
  assert.equal(status, 0, stderr)
  assert.equal(stderr, '')
  assert.match(stdout, /KEPT[\s\S]*No sessions found[\s\S]*BROKEN/)
  assert.doesNotMatch(stdout, /\x1b|cnr[prnc][0-9a-f]{20}/)
}))

test('the summary says what happened in each run', async () => {
  const text = summary(await run('hidden', 'chat', { after: [cli, 'list'] }), false)
  assert.match(text, /A1 +option on +text found in 1 file/)
  assert.match(text, /B +option off, control/)
  assert.match(text, /sessions\.db, as SQLite row/)
  assert.match(summary(await run('crash')), /A1 +option on +it ended with code 7/)
  assert.match(summary(await run('hidden'), true), /\x1b\[1;31mBROKEN/)
})

test('exit codes tell a script what happened', inTemp(box => {
  const code = (...args) => spawnSync(process.execPath, ['--no-warnings', main, ...args], { encoding: 'utf8' })
  const file = (mode, extra) => {
    const path = join(box, `${mode}.json`)
    writeFileSync(path, JSON.stringify(recipe(mode, 'chat', extra)))
    return path
  }
  assert.equal(code(file('honest')).status, 0)
  assert.equal(code(file('utf16')).status, 2)
  assert.equal(code(file('blind')).status, 3)
  const missing = code(file('honest', { command: 'no-such-program-here' }))
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /Could not find the program/)
  assert.equal(code().status, 1)
  assert.equal(code(file('honest'), '--timeout', '0').status, 1)
  const out = join(box, 'r')
  code(file('utf16'), '--json', `${out}.json`, '--report', `${out}.md`)
  assert.equal(JSON.parse(readFileSync(`${out}.json`, 'utf8')).verdict, 'broken')
  assert.match(readFileSync(`${out}.md`, 'utf8'), /^# BROKEN/)
  assert.match(execFileSync(process.execPath, ['--no-warnings', main, '--help'], { encoding: 'utf8' }), /Usage/)
  assert.equal(findProgram('no-such-program-here'), null)
}))

test('Goose session scope follows the database control and excludes both kinds of log', () => {
  const archived = file => JSON.parse(readFileSync(new URL('../results/goose-versions/' + file, import.meta.url), 'utf8'))
  const comparison = archived('recipe.json')
  assert.deepEqual(problems(comparison), [])
  assert.equal(load('goose').covers, comparison.covers)
  const main = JSON.parse(readFileSync(new URL('../results/goose.json', import.meta.url), 'utf8'))
  for (const run of main.runs) {
    const { inside, outside } = sortHits([...run.inside, ...run.outside], load('goose'))
    assert.deepEqual(inside, run.inside)
    assert.deepEqual(outside, run.outside)
    assert.deepEqual(new Set(inside.filter(hit => hit.rows?.['messages.content_json']).map(hit => hit.what)), new Set(['prompt', 'reply']))
  }
  const direct = readFileSync(new URL('../results/goose-versions/directo-salida.txt', import.meta.url), 'utf8').trim().split(/\r?\n/)
  assert.equal(direct.length, 9)
  for (const version of ['1.12.0', '1.13.0', '1.64.0']) {
    const original = archived(version + '.json')
    const evidence = direct.filter(line => line.startsWith(version + ' '))
    assert.equal(evidence.length, 3)
    assert.equal(original.version, version)
    assert.deepEqual(original.runs.map(r => r.option), [true, false, true])
    const reviewed = original.runs.map((run, index) => {
      assert.equal(run.problem, null)
      assert.deepEqual(run.blind, [])
      const line = evidence[index]
      assert.ok(line.includes(run.option ? '--no-session' : '(sin opcion)'))
      assert.ok(line.includes('codigo 0'))
      const all = [...run.inside, ...run.outside]
      const { inside, outside } = sortHits(all, comparison)
      const database = inside.filter(h => h.path.endsWith('/sessions/sessions.db') && h.rows?.['messages.content_json'])
      const stored = all.some(h => h.path.endsWith('/sessions/sessions.db') && h.rows?.['messages.content_json'])
      assert.equal(stored, !run.option || version !== '1.12.0')
      assert.ok(line.includes(stored ? 'filas con la marca: 1' : 'no existe sessions.db'))
      if (version !== '1.12.0') assert.ok(line.includes(run.option ? "'hidden'" : "'user'"))
      assert.deepEqual(new Set(database.map(h => h.what)), new Set(stored ? ['prompt', 'reply'] : []))
      assert.equal(inside.length > 0, stored)
      assert.ok(inside.every(h => h.path.includes('/sessions/')))
      const excludedLogs = run.inside.filter(h => h.path.includes('/logs/cli/'))
      assert.deepEqual(inside, run.inside.filter(h => !excludedLogs.includes(h)))
      assert.equal(excludedLogs.length, version === '1.64.0' ? 0 : 1)
      assert.ok(outside.some(h => h.path.includes('/logs/llm_request.') && h.what === 'prompt'))
      assert.ok(outside.every(h => h.path.includes('/logs/')))
      assert.equal(inside.length + outside.length, all.length)
      return { ...run, inside, outside }
    })
    assert.equal(decide(reviewed).verdict, version === '1.12.0' ? 'kept' : 'broken')
  }
})

test('the README is true: its example works and its results match the recipes', () => {
  for (const [file, words] of [['README.md', { Kept: 'Kept', Broken: 'Broken', on: 'on' }], ['README.es.md', { Kept: 'Cumple', Broken: 'No cumple', on: 'en' }]]) {
    const text = readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8')
    assert.deepEqual(problems(JSON.parse(/```json\n([\s\S]*?)```/.exec(text)[1])), [])
    for (const name of names()) {
      const row = text.split('\n').find(line => line.startsWith(`| \`${name}\` |`))
      const { checked } = load(name)
      const verdict = checked.split(' ')[0]
      if (verdict in words) {
        const evidence = JSON.parse(readFileSync(fileURLToPath(new URL(`../results/${name}.json`, import.meta.url)), 'utf8'))
        assert.equal(evidence.verdict, verdict.toLowerCase())
        assert.ok(checked.includes(/[\d.]+\d(-\w+\.\d+)?/.exec(evidence.version)[0]), `${name}: ${evidence.version}`)
        assert.equal(evidence.date.slice(0, 10), checked.slice(-10))
        assert.ok(row.includes(`(results/${name}.md)`))
        assert.ok(row.includes(`[${checked.replace(verdict, words[verdict]).replace(' on ', ` ${words.on} `)}]`), `${file}: ${name}`)
      }
      else assert.match(row, /Not run yet|sin correr/)
    }
  }
})
