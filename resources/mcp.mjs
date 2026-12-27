// MCP server for Nodo. It runs with the Node that Nodo already brings, reads stdin and answers on stdout.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { createInterface } from 'node:readline'

const [data, exe] = process.argv.slice(2)
const name = { type: 'object', properties: { name: { type: 'string', description: 'Name of the game or app, such as "Wickwarden".' } }, required: ['name'], additionalProperties: false }
const none = { type: 'object', properties: {}, additionalProperties: false }
const tools = [
  { name: 'list_games', description: 'Lists the games and, apart, the programs in Nodo (Telar is an IDE, not a game), and whether each one is installed, running or has an update.', inputSchema: none, annotations: { readOnlyHint: true }, method: 'list' },
  { name: 'open_game', description: 'Opens an installed game or app.', inputSchema: name, method: 'open' },
  { name: 'install_game', description: 'Asks the person, in the Nodo window, for permission to install a game or app. It waits for the answer.', inputSchema: name, method: 'install' },
  { name: 'update_games', description: 'Updates every installed game and app that has a new version.', inputSchema: none, method: 'update' }
]

const read = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'agent.json'), 'utf8')) } catch { return null } }

const talk = (to, message) => new Promise((ok, no) => {
  const socket = net.connect(to.where)
  let text = ''
  socket.on('connect', () => socket.write(`${JSON.stringify({ key: to.key, ...message })}\n`))
  socket.on('data', d => { text += d; if (text.includes('\n')) { socket.end(); ok(JSON.parse(text)) } })
  socket.on('error', no)
  socket.on('close', () => no(new Error('closed')))
})

async function call(message) {
  for (let i = 0; ; i++) {
    const to = read()
    if (to) try { return await talk(to, message) } catch { /* the file can be left over from a session that was cut */ }
    if (i === 0) {
      const env = { ...process.env }
      delete env.ELECTRON_RUN_AS_NODE
      spawn(exe, [], { detached: true, stdio: 'ignore', env }).on('error', () => {}).unref()
    }
    if (i > 40) return { status: 'closed', text: 'Nodo did not open.', error: true }
    await new Promise(r => setTimeout(r, 500))
  }
}

const send = m => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)

async function answer(m) {
  if (m.method === 'initialize') return { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'nodo', version: '1.0.0' } }
  if (m.method === 'ping') return {}
  if (m.method === 'tools/list') return { tools: tools.map(({ method: _, ...t }) => t) }
  if (m.method === 'tools/call') {
    const tool = tools.find(t => t.name === m.params?.name)
    if (!tool) throw { code: -32602, message: 'Unknown tool' }
    const r = await call({ method: tool.method, args: m.params.arguments ?? {} })
    return { content: [{ type: 'text', text: r.text }], structuredContent: { status: r.status, ...(r.name && { name: r.name }) }, isError: !!r.error }
  }
  throw { code: -32601, message: 'Method not found' }
}

createInterface({ input: process.stdin }).on('line', async line => {
  if (!line.trim()) return
  let m
  try { m = JSON.parse(line) } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }) }
  if (m.id === undefined) return
  try { send({ id: m.id, result: await answer(m) }) } catch (e) { send({ id: m.id, error: { code: e.code ?? -32603, message: e.message ?? 'Internal error' } }) }
})
