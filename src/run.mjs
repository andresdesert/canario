// The experiment: with the option, without it, and with it again. Each run gets an empty home.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { gzipSync } from 'node:zlib'
import { newCanary } from './canary.mjs'
import { startProvider } from './provider.mjs'
import { scan } from './scan.mjs'

const windows = process.platform === 'win32'
/** The only variables that a program under test inherits. Keys and tokens stay out. */
const INHERITED = ['PATH', 'LANG', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'PATHEXT', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA']

export function findProgram(name, path = process.env.PATH ?? '') {
  const endings = windows ? ['', ...(process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';')] : ['']
  const usable = file => existsSync(file) && statSync(file).isFile() && (!windows || extname(file) !== '')
  const folders = isAbsolute(name) || /[\\/]/.test(name) ? [''] : path.split(delimiter)
  for (const folder of folders) {
    for (const ending of endings) {
      const file = folder ? join(folder, name + ending) : resolve(name + ending)
      if (usable(file)) return file
    }
  }
  return null
}

export async function sha256(file) {
  const hash = createHash('sha256')
  for await (const part of createReadStream(file)) hash.update(part)
  return hash.digest('hex')
}

const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (all, key) => values[key] ?? all)

function environment(home, extra) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) if (INHERITED.includes(key.toUpperCase())) env[key] = value
  const at = (...parts) => {
    const folder = join(home, ...parts)
    mkdirSync(folder, { recursive: true })
    return folder
  }
  Object.assign(env, { HOME: home, TERM: 'dumb', NO_COLOR: '1' }, windows
    ? { USERPROFILE: home, APPDATA: at('AppData', 'Roaming'), LOCALAPPDATA: at('AppData', 'Local'), TEMP: at('tmp'), TMP: at('tmp') }
    : { XDG_CONFIG_HOME: at('.config'), XDG_DATA_HOME: at('.local', 'share'), XDG_STATE_HOME: at('.local', 'state'), XDG_CACHE_HOME: at('.cache'), TMPDIR: at('tmp') })
  return { ...env, ...extra }
}

/** Batch files need cmd.exe. Every argument is quoted, and one that cmd.exe could reinterpret is refused. */
function commandLine(program, args) {
  if (!windows || !/\.(cmd|bat)$/i.test(program)) return { file: program, args, options: {} }
  const risky = [program, ...args].find(text => /["%!^&|<>\r\n]/.test(text))
  if (risky !== undefined) throw new Error('An argument has characters that cmd.exe would interpret')
  const line = [program, ...args].map(text => `"${text}"`).join(' ')
  return { file: process.env.ComSpec ?? 'cmd.exe', args: ['/d', '/s', '/c', `"${line}"`], options: { windowsVerbatimArguments: true } }
}

export function execute(program, args, { cwd, env, timeout }) {
  return new Promise(resolvePromise => {
    const command = commandLine(program, args)
    const child = spawn(command.file, command.args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !windows, ...command.options })
    const output = []
    let size = 0
    const keep = part => { if ((size += part.length) < 1 << 20) output.push(part) }
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    let expired = false
    const timer = globalThis.setTimeout(() => {
      expired = true
      if (windows) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
      else try { process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ }
    }, timeout)
    const end = code => {
      clearTimeout(timer)
      resolvePromise({ code, expired, output: Buffer.concat(output).toString('utf8') })
    }
    child.once('error', error => end(error.code ?? 'error'))
    child.once('close', end)
  })
}

/** Some programs name folders after the full working path, which holds the user name. Reports get shared. */
const hide = (text, box) => text.replaceAll(box, '<box>').replaceAll(box.replace(/[^A-Za-z0-9]/g, '-'), '<box>')

const matches = (rule, path) => Boolean(rule) && new RegExp(rule, 'i').test(path)

/** Splits what was found into what the promise covers and what it does not. */
export function sortHits(hits, recipe) {
  const inside = []
  const outside = []
  for (const hit of hits) {
    const covered = (!recipe.covers || matches(recipe.covers, hit.path)) && !matches(recipe.documented?.paths, hit.path)
    ;(covered ? inside : outside).push(hit)
  }
  return { inside, outside }
}

async function once(recipe, program, provider, { name, option, timeout, settle, also }) {
  const box = mkdtempSync(join(tmpdir(), `canario-${name.toLowerCase()}-`))
  const home = join(box, 'home')
  const work = join(box, 'work')
  mkdirSync(home)
  mkdirSync(work)
  const prompt = newCanary('p')
  const reply = newCanary('r')
  provider?.say(reply)
  const values = { url: provider?.url ?? '', home, work, canary: prompt, prompt: `${prompt} Say hello.` }
  const fillAll = list => (list ?? []).map(text => fill(text, values))
  const fillMap = map => Object.fromEntries(Object.entries(map ?? {}).map(([key, value]) => [key, fill(value, values)]))
  try {
    for (const [path, text] of Object.entries(recipe.files ?? {})) {
      const file = resolve(home, path)
      if (relative(home, file).startsWith('..')) throw new Error(`The recipe writes outside its home: ${path}`)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, fill(text, values))
    }
    const env = environment(home, { ...fillMap(recipe.env), ...(option ? fillMap(recipe.promise.env) : {}) })
    const args = recipe.args.flatMap(arg => arg === '{{option}}' ? (option ? fillAll(recipe.promise.args) : []) : [fill(arg, values)])
    const since = Date.now() - 2000
    const ran = await execute(program, args, { cwd: work, env, timeout })
    await wait(settle)
    const found = { hits: [], blind: [], files: 0 }
    const places = [[box, ''], ...also.map(folder => [folder, `${folder.replace(homedir(), '~').replaceAll('\\', '/')}/`])]
    for (const [index, token] of [prompt, reply].entries()) {
      for (const [folder, prefix] of places) {
        const part = scan(folder, token, prefix ? { since } : {})
        found.hits.push(...part.hits.map(hit => ({ ...hit, path: hide(prefix + hit.path, box), what: index ? 'reply' : 'prompt' })))
        if (index === 0) {
          found.blind.push(...part.blind.map(spot => ({ ...spot, path: hide(prefix + spot.path, box) })))
          found.files += part.files
        }
      }
    }
    // Nothing should contain a token that was never used.
    const falseAlarm = scan(box, newCanary('n')).hits.length > 0
    let after = null
    if (recipe.after) {
      const shown = await execute(program, fillAll(recipe.after), { cwd: work, env, timeout })
      after = { command: recipe.after.join(' '), code: shown.code, output: shown.output.trim().split(/\r?\n/).slice(0, 5).map(line => hide(line, box)).join('\n').slice(0, 500) }
    }
    const delivered = provider ? provider.heard(prompt) : null
    const accepted = recipe.exitCodes ?? [0]
    const problem = ran.expired ? 'it did not finish in time'
      : !accepted.includes(ran.code) ? `it ended with code ${ran.code}`
        : delivered === false ? 'the prompt never reached the provider' : null
    return { name, option, problem, delivered, ...(falseAlarm && { falseAlarm }), ...sortHits(found.hits, recipe), blind: found.blind, files: found.files, after, lastLines: problem ? hide(ran.output, box).trim().slice(-600) : undefined }
  } finally {
    rmSync(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

/** Before trusting the search, plant a token and find it. */
export function checkSearch() {
  const box = mkdtempSync(join(tmpdir(), 'canario-check-'))
  try {
    const token = newCanary('c')
    writeFileSync(join(box, 'plain'), `a ${token} b`)
    writeFileSync(join(box, 'packed'), gzipSync(token))
    writeFileSync(join(box, 'wide'), Buffer.from(token, 'utf16le'))
    return new Set(scan(box, token).hits.map(hit => hit.path)).size === 3
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
}

export function decide(runs) {
  const [first, control, second] = runs
  const falseAlarm = runs.find(run => run.falseAlarm)
  if (falseAlarm) return { verdict: 'inconclusive', why: `${falseAlarm.name}: the search raised a false alarm` }
  // Text on disk with the option on is proof by itself. A later crash does not undo it.
  const leaks = [first, second].filter(run => run.inside.length)
  if (leaks.length === 2) return { verdict: 'broken', why: 'Both runs with the option left the text on disk' }
  if (leaks.length === 1) return { verdict: 'broken', why: `Only run ${leaks[0].name} left the text on disk, so it happens some of the time` }
  const failed = runs.filter(run => run.problem)
  if (failed.length) return { verdict: 'inconclusive', why: failed.map(run => `${run.name}: ${run.problem}`).join('; ') }
  if (!control.inside.length) return { verdict: 'inconclusive', why: 'Without the option nothing was found either, so this setup cannot see where the program writes' }
  if (first.blind.length + second.blind.length) return { verdict: 'inconclusive', why: 'Nothing was found, but some files could not be read' }
  return { verdict: 'kept', why: 'The text was on disk without the option, and not with it' }
}

export async function experiment(recipe, { command = recipe.command, timeout = 60_000, settle = 1000, also = [], tell = () => {} } = {}) {
  const program = findProgram(command)
  if (!program) throw Object.assign(new Error(`Could not find the program: ${command}`), { code: 'NO_PROGRAM' })
  for (const folder of also) if (!existsSync(folder)) throw new Error(`Folder not found: ${folder}`)
  if (!checkSearch()) throw new Error('The search did not find a token planted on purpose')
  const provider = recipe.provider === false ? null : await startProvider()
  const box = mkdtempSync(join(tmpdir(), 'canario-version-'))
  try {
    const asked = await execute(program, recipe.version ?? ['--version'], { cwd: box, env: environment(box, {}), timeout })
    const version = asked.output.trim().split(/\r?\n/).find(Boolean)?.slice(0, 120) ?? 'unknown'
    const runs = []
    for (const [name, option] of [['A1', true], ['B', false], ['A2', true]]) {
      tell(name)
      runs.push(await once(recipe, program, provider, { name, option, timeout, settle, also }))
    }
    return {
      tool: recipe.name, version, sha256: await sha256(program), system: `${process.platform} ${process.arch}`, node: process.version,
      date: new Date().toISOString(), option: [...Object.entries(recipe.promise.env ?? {}).map(([k, v]) => `${k}=${v}`), ...(recipe.promise.args ?? [])].join(' '),
      promise: { text: recipe.promise.text, source: recipe.promise.source }, documented: recipe.documented ?? null, covers: recipe.covers ?? null,
      ...decide(runs), runs
    }
  } finally {
    rmSync(box, { recursive: true, force: true })
    await provider?.close()
  }
}
