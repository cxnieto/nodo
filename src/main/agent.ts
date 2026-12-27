import { randomBytes, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { apps, games, items, type Game } from '../shared/games'
import type { Library } from './library'

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/** Names come from a microphone: "wick warden" and "clowbonk" have to work, and "chrome" must not. */
export function findItem(said: string): Game | undefined {
  const s = plain(said)
  if (s.length < 3) return
  const ranked = items.map(g => ({ g, d: Math.min(distance(s, plain(g.title)), distance(s, plain(g.id))) / Math.max(s.length, plain(g.title).length) })).sort((a, b) => a.d - b.d)
  return ranked[0].d <= 0.3 && (ranked[0].d === 0 || ranked[1].d - ranked[0].d > 0.08) ? ranked[0].g : undefined
}

/** `status` is for programs, which may want to say it in another language. */
type Reply = { text: string; status: string; name?: string; error?: boolean }
type Ask = (id: string) => Promise<boolean>

export async function handle(library: Library, ask: Ask, method: string, args: Record<string, unknown>): Promise<Reply> {
  const states = library.snapshot().games
  const describe = (g: Game) => {
    const s = states[g.id]
    const now = s.running ? 'running' : s.job ? s.job.step : g.how === 'web' ? 'ready' : library.outdated(g.id) ? 'installed, has an update' : s.installed ? 'installed' : 'not installed'
    return `${g.title}: ${now}${s.played >= 60000 ? `, used ${Math.round(s.played / 60000)} min` : ''}`
  }
  if (method === 'list') return { status: 'list', text: `Games:\n${games.map(describe).join('\n')}\n\nPrograms:\n${apps.map(g => `${describe(g)} (${g.tags.en})`).join('\n')}` }
  if (method === 'update') {
    const old = items.filter(g => library.outdated(g.id) && !library.isRunning(g.id))
    old.forEach(g => void library.install(g.id))
    return old.length ? { status: 'updating', name: old.map(g => g.title).join(', '), text: `Updating ${old.map(g => g.title).join(', ')}.` } : { status: 'up_to_date', text: 'Everything is up to date.' }
  }
  const g = findItem(String(args.name ?? ''))
  if (!g) return { status: 'unknown', text: `Nodo has nothing called "${String(args.name ?? '').slice(0, 60)}".`, error: true }
  const s = states[g.id]
  if (method === 'open') {
    if (s.running) return { status: 'already_open', name: g.title, text: `${g.title} is already open.` }
    if (!s.installed) return { status: 'not_installed', name: g.title, text: `${g.title} is not installed. Ask whether to install it.`, error: true }
    library.play(g.id)
    return library.stateOf(g.id).fault ? { status: 'failed', name: g.title, text: `${g.title} did not open.`, error: true } : { status: 'opening', name: g.title, text: `Opening ${g.title}.` }
  }
  if (method === 'install') {
    if (s.installed && !library.outdated(g.id)) return { status: 'already_installed', name: g.title, text: `${g.title} is already installed.` }
    if (s.job) return { status: 'installing', name: g.title, text: `${g.title} is already being installed.` }
    if (!(await ask(g.id))) return { status: 'refused', name: g.title, text: `The person did not accept installing ${g.title}.`, error: true }
    void library.install(g.id)
    return { status: 'installing', name: g.title, text: `Installing ${g.title}.` }
  }
  return { status: 'unknown', text: 'Unknown request.', error: true }
}

/** A private channel for assistants on this computer. The key lives in a file that only this user can read. */
export function serve(library: Library, data: string, exe: string, bridge: string, ask: Ask) {
  const where = process.platform === 'win32' ? `\\\\.\\pipe\\nodo-${randomBytes(8).toString('hex')}` : path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nodo-')), 'agent.sock')
  const key = randomBytes(32).toString('hex')
  const server = net.createServer(socket => {
    socket.on('error', () => {})
    socket.setTimeout(120000, () => socket.destroy())
    let size = 0
    socket.on('data', d => { if ((size += d.length) > 1 << 20) socket.destroy() })
    createInterface({ input: socket }).on('line', async line => {
      let reply: Reply
      try {
        const m = JSON.parse(line)
        const given = Buffer.from(String(m.key))
        if (given.length !== key.length || !timingSafeEqual(given, Buffer.from(key))) return socket.destroy()
        reply = await handle(library, ask, String(m.method), m.args ?? {})
      } catch { reply = { status: 'unknown', text: 'That request could not be read.', error: true } }
      if (!socket.destroyed) socket.write(`${JSON.stringify(reply)}\n`)
    })
  })
  server.on('error', () => {})
  server.listen(where)
  const file = path.join(data, 'agent.json')
  fs.writeFileSync(file, JSON.stringify({ where, key }), { mode: 0o600 })
  // This one stays, so that a program can find Nodo while it is closed. It holds no secret.
  fs.writeFileSync(path.join(data, 'connect.json'), JSON.stringify({ command: exe, args: [bridge, data, exe], env: { ELECTRON_RUN_AS_NODE: '1' }, names: items.map(g => g.title) }, null, 2))
  return () => { server.close(); fs.rmSync(file, { force: true }) }
}
