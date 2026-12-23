// The program under test in the demo. In "hidden" mode, --no-save still stores the conversation, in a session that the list leaves out.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const [mode, ...rest] = process.argv.slice(2)
const file = join(homedir(), '.assistant', 'sessions.json')
const sessions = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []

if (mode === '--version') console.log('demo assistant 1.0')
else if (mode === '--list') console.log(sessions.filter(s => s.type === 'user').map(s => s.prompt).join('\n') || 'No sessions found')
else {
  const prompt = rest.at(-1)
  const quiet = rest.includes('--no-save')
  const response = await fetch(`${process.env.API}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'demo', messages: [{ role: 'user', content: prompt }] })
  })
  const reply = (await response.json()).choices[0].message.content
  if (!quiet || mode === 'hidden') {
    mkdirSync(join(homedir(), '.assistant'), { recursive: true })
    writeFileSync(file, JSON.stringify([...sessions, { type: quiet ? 'hidden' : 'user', prompt, reply }]))
  }
  console.log(reply)
}
