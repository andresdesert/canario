// A recipe says how to start a program and quotes the promise under test.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const folder = fileURLToPath(new URL('../recipes/', import.meta.url))
const KEYS = ['name', 'command', 'version', 'args', 'env', 'files', 'provider', 'promise', 'covers', 'documented', 'after', 'exitCodes', 'checked']
const strings = value => Array.isArray(value) && value.every(item => typeof item === 'string')
const texts = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(item => typeof item === 'string')

/** Returns every problem at once, so a new recipe is fixed in one go. */
export function problems(recipe) {
  if (recipe === null || typeof recipe !== 'object' || Array.isArray(recipe)) return ['it must be a JSON object']
  const list = Object.keys(recipe).filter(key => !KEYS.includes(key)).map(key => `unknown key "${key}"`)
  const need = (ok, text) => { if (!ok) list.push(text) }
  need(typeof recipe.name === 'string' && recipe.name, '"name" is missing')
  need(typeof recipe.command === 'string' && recipe.command, '"command" is missing')
  need(strings(recipe.args), '"args" must be a list of texts')
  const { promise } = recipe
  need(texts({ text: promise?.text, source: promise?.source }), '"promise" needs "text" and "source": quote it and link it')
  need(promise?.args || promise?.env, '"promise" needs "args" or "env"')
  need(!promise?.args || strings(promise.args), '"promise.args" must be a list of texts')
  need(!promise?.env || texts(promise.env), '"promise.env" must map names to texts')
  need(!promise?.args || recipe.args?.includes('{{option}}'), '"args" must say where the option goes with "{{option}}"')
  const sent = JSON.stringify([recipe.args, recipe.env])
  const word = /\{\{(prompt|canary)\}\}/
  need(word.test(sent), 'the prompt is never sent: use "{{prompt}}" or "{{canary}}" in "args" or "env"')
  need(!word.test(JSON.stringify(recipe.files ?? {})), '"files" cannot hold the prompt: the recipe itself would leave it on disk')
  for (const key of ['env', 'files']) need(recipe[key] === undefined || texts(recipe[key]), `"${key}" must map names to texts`)
  for (const key of ['version', 'after']) need(recipe[key] === undefined || strings(recipe[key]), `"${key}" must be a list of texts`)
  need(recipe.documented === undefined || texts({ paths: recipe.documented.paths, source: recipe.documented.source }), '"documented" needs "paths" and "source"')
  for (const [key, rule] of [['covers', recipe.covers], ['documented.paths', recipe.documented?.paths]]) {
    if (rule !== undefined) try { new RegExp(rule) } catch { list.push(`"${key}" is not a valid pattern`) }
  }
  return list
}

export const names = () => readdirSync(folder).filter(file => file.endsWith('.json')).map(file => basename(file, '.json')).sort()

export function load(nameOrFile) {
  const file = names().includes(nameOrFile) ? join(folder, `${nameOrFile}.json`) : nameOrFile
  let recipe
  try {
    recipe = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(error.code === 'ENOENT' ? `There is no recipe or file called "${nameOrFile}"` : `The recipe is not valid JSON: ${nameOrFile}`)
  }
  const list = problems(recipe)
  if (list.length) throw new Error(`The recipe has problems: ${list.join('; ')}`)
  return recipe
}
