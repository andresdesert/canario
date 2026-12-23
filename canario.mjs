#!/usr/bin/env node
// Checks whether a command-line program keeps its promise not to store what you type.
import './src/quiet.mjs'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { demo } from './src/demo.mjs'
import { load, names } from './src/recipe.mjs'
import { EXIT, markdown, summary } from './src/report.mjs'
import { experiment } from './src/run.mjs'

const HELP = `Usage: node canario.mjs <recipe or file.json> [options]
       node canario.mjs --demo
       node canario.mjs --list

  --command <path>   Program to run, if it is not on the PATH
  --also <folder>    Search this folder too, only in files changed during the run (repeatable)
  --timeout <s>      Seconds allowed for each run (60)
  --json <file>      Save the result as JSON
  --report <file>    Save the report as Markdown
  --demo             Try it on two small assistants that come with it
  --list             Show the recipes

Ends with 0 if the promise was kept, 2 if it was broken, 3 if the test could not tell, 1 on error.`

const color = process.stdout.isTTY && !process.env.NO_COLOR
const tell = name => { if (process.stderr.isTTY) process.stderr.write(`  Running ${name}...\r`) }

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { command: { type: 'string' }, also: { type: 'string', multiple: true }, timeout: { type: 'string' }, json: { type: 'string' }, report: { type: 'string' }, list: { type: 'boolean' }, demo: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } }
  })
  if (values.help) console.log(HELP)
  else if (values.list) {
    for (const name of names()) {
      const recipe = load(name)
      console.log(`${name.padEnd(12)} ${recipe.checked ?? 'Not run yet'}`)
    }
  } else if (values.demo) {
    for (const { recipe, expected } of demo) {
      const result = await experiment(recipe, { tell })
      console.log(summary(result, color))
      if (result.verdict !== expected) throw new Error('The demo did not end as expected. Please report it.')
    }
  } else if (positionals.length !== 1) {
    console.error(HELP)
    process.exitCode = 1
  } else {
    const seconds = Number(values.timeout ?? 60)
    if (!(seconds > 0 && seconds <= 3600)) throw new Error('--timeout takes a number of seconds from 1 to 3600')
    const result = await experiment(load(positionals[0]), { command: values.command, also: values.also, timeout: seconds * 1000, tell })
    if (values.json) writeFileSync(values.json, JSON.stringify(result, null, 2) + '\n')
    if (values.report) writeFileSync(values.report, markdown(result))
    console.log(summary(result, color))
    process.exitCode = EXIT[result.verdict]
  }
} catch (error) {
  console.error(`Error: ${error.message}`)
  process.exitCode = 1
}
