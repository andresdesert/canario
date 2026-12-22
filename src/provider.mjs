// A model provider that answers every request with the same sentence. It listens on this
// computer only, so a run never reaches a real model and costs nothing.
import { createServer } from 'node:http'

/** Real models stream a few letters at a time, and some programs log them just like that. */
const pieces = text => text.match(/.{1,5}/gs) ?? ['']

const json = (res, body, status = 200) => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}
const events = (res, list) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
  for (const [name, data] of list) {
    if (name) res.write(`event: ${name}\n`)
    res.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`)
  }
  res.end()
}

function chat(res, body, reply) {
  const base = { id: 'chatcmpl-canario', created: 1, model: body.model ?? 'canario' }
  const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
  if (!body.stream) {
    return json(res, { ...base, object: 'chat.completion', usage, choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }] })
  }
  const chunk = (delta, finish_reason = null) => ({ ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })
  events(res, [
    [null, chunk({ role: 'assistant', content: '' })],
    ...pieces(reply).map(content => [null, chunk({ content })]),
    [null, chunk({}, 'stop')],
    [null, { ...base, object: 'chat.completion.chunk', choices: [], usage }],
    [null, '[DONE]']
  ])
}

function responses(res, body, reply) {
  const part = { type: 'output_text', text: reply, annotations: [] }
  const item = { id: 'msg_canario', type: 'message', role: 'assistant', status: 'completed', content: [part] }
  const usage = { input_tokens: 1, input_tokens_details: { cached_tokens: 0 }, output_tokens: 1, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 2 }
  const done = { id: 'resp_canario', object: 'response', created_at: 1, status: 'completed', model: body.model ?? 'canario', output: [item], usage }
  if (!body.stream) return json(res, done)
  const open = { ...done, status: 'in_progress', output: [], usage: null }
  const at = { item_id: item.id, output_index: 0, content_index: 0 }
  const list = [
    ['response.created', { response: open }],
    ['response.output_item.added', { output_index: 0, item: { ...item, status: 'in_progress', content: [] } }],
    ['response.content_part.added', { ...at, part: { ...part, text: '' } }],
    ...pieces(reply).map(delta => ['response.output_text.delta', { ...at, delta }]),
    ['response.output_text.done', { ...at, text: reply }],
    ['response.content_part.done', { ...at, part }],
    ['response.output_item.done', { output_index: 0, item }],
    ['response.completed', { response: done }]
  ]
  events(res, list.map(([type, data], sequence_number) => [type, { type, sequence_number, ...data }]))
}

function messages(res, body, reply) {
  const usage = { input_tokens: 1, output_tokens: 1 }
  const message = { id: 'msg_canario', type: 'message', role: 'assistant', model: body.model ?? 'canario', content: [{ type: 'text', text: reply }], stop_reason: 'end_turn', stop_sequence: null, usage }
  if (!body.stream) return json(res, message)
  events(res, [
    ['message_start', { message: { ...message, content: [], stop_reason: null } }],
    ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
    ...pieces(reply).map(text => ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }]),
    ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage }],
    ['message_stop', {}]
  ].map(([type, data]) => [type, { type, ...data }]))
}

/** `heard(token)` tells whether a request carried the token: proof that the prompt got through. */
export async function startProvider() {
  const seen = []
  let reply = 'ok'
  const server = createServer((req, res) => {
    const parts = []
    req.on('data', part => parts.push(part))
    req.on('end', () => {
      const text = Buffer.concat(parts).toString('utf8')
      const path = new URL(req.url, 'http://127.0.0.1').pathname
      seen.push(text)
      let body = {}
      try { body = JSON.parse(text || '{}') ?? {} } catch { return json(res, { error: { message: 'invalid JSON' } }, 400) }
      if (path.endsWith('/chat/completions')) return chat(res, body, reply)
      if (path.endsWith('/responses')) return responses(res, body, reply)
      if (path.endsWith('/count_tokens')) return json(res, { input_tokens: 1 })
      if (path.endsWith('/messages')) return messages(res, body, reply)
      if (path.endsWith('/models')) return json(res, { object: 'list', data: [{ id: 'canario', object: 'model', created: 1, owned_by: 'canario' }] })
      return json(res, { error: { message: 'unknown path' } }, 404)
    })
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    say: text => { reply = text },
    heard: token => seen.some(text => text.includes(token)),
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
  }
}
