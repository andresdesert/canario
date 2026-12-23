// Two small assistants to try Canario without installing anything. One keeps its promise and the other only says so.
import { fileURLToPath } from 'node:url'

const program = fileURLToPath(new URL('./assistant.mjs', import.meta.url))
const assistant = (name, mode) => ({
  name,
  command: process.execPath,
  version: [program, '--version'],
  args: [program, mode, '{{option}}', '{{prompt}}'],
  env: { API: '{{url}}' },
  promise: { args: ['--no-save'], text: '"Nothing you type is saved."', source: 'src/assistant.mjs' },
  after: [program, '--list']
})

export const demo = [
  { recipe: assistant('An assistant that keeps its word', 'honest'), expected: 'kept' },
  { recipe: assistant('An assistant that only says so', 'hidden'), expected: 'broken' }
]
