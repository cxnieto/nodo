import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { ZipFile } from 'yazl'
import { Library } from '../src/main/library'
import type { Snapshot } from '../src/shared/types'

const id = 'moplight'
const linux = process.platform !== 'win32'
let dir: string, server: http.Server, api: string, last: Snapshot
/** What the pretend GitHub does. Each test changes it. */
let gh: { version: string; zip: Buffer; digest?: string; limit?: boolean; cut: number[]; noRange?: boolean; slow?: number; hits: { range?: string }[]; asked: number; same: number }

const pack = (files: Record<string, string | Buffer>, mode = 0o100755) =>
  new Promise<Buffer>(ok => {
    const zip = new ZipFile()
    for (const [name, body] of Object.entries(files)) zip.addBuffer(Buffer.from(body), name, { mode })
    zip.end()
    const parts: Buffer[] = []
    zip.outputStream.on('data', (b: Buffer) => parts.push(b)).on('end', () => ok(Buffer.concat(parts)))
  })
const big = createHash('shake256', { outputLength: 400_000 }).update('nodo').digest()
const build = (v: string) => pack({ 'Moplight/Moplight.exe': `#!/bin/sh\necho ${v} > ran.txt\nsleep 0.2\n`, 'Moplight/UnityCrashHandler64.exe': 'x', 'Moplight/data.bin': big })

const make = () => new Library({ data: path.join(dir, 'data'), folder: path.join(dir, 'games'), lang: 'es', version: '1', fetch: (u, i) => fetch(u, i), onChange: s => { last = s }, api, retryMs: 5 })
const game = () => last.games[id]
const exe = () => path.join(dir, 'games', 'Moplight', 'Moplight.exe')
const until = async (f: () => boolean) => { for (let i = 0; i < 600 && !f(); i++) await new Promise(r => setTimeout(r, 5)); expect(f()).toBe(true) }

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodo-'))
  gh = { version: '1.0', zip: await build('1.0'), cut: [], hits: [], asked: 0, same: 0 }
  server = http.createServer(async (req, res) => {
    if (req.url!.startsWith('/repos/')) {
      gh.asked++
      if (gh.limit) return res.writeHead(403).end()
      const etag = `"${gh.version}"`
      if (req.headers['if-none-match'] === etag) { gh.same++; return res.writeHead(304).end() }
      if (req.url!.includes('/commits/')) return res.writeHead(200, { etag }).end(JSON.stringify({ sha: 'a'.repeat(40), commit: { committer: { date: '2026-12-23T00:00:00Z' } } }))
      const sum = gh.digest ?? createHash('sha256').update(gh.zip).digest('hex')
      return res.writeHead(200, { etag }).end(JSON.stringify({ tag_name: `v${gh.version}`, body: 'Notas', published_at: '2026-12-23', assets: [{ name: 'Moplight-windows.zip', size: gh.zip.length, digest: `sha256:${sum}`, browser_download_url: `${api}/file` }] }))
    }
    gh.hits.push({ range: req.headers.range })
    const from = gh.noRange ? 0 : Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
    const body = gh.zip.subarray(from)
    res.writeHead(from ? 206 : 200, { 'content-length': body.length })
    const stop = gh.cut.shift()
    if (stop !== undefined) return void res.write(body.subarray(0, stop), () => setTimeout(() => res.destroy(), 5))
    if (gh.slow) for (let i = 0; i < body.length; i += 20_000) { if (res.destroyed) return; res.write(body.subarray(i, i + 20_000)); await new Promise(r => setTimeout(r, gh.slow)) }
    res.end(gh.slow ? undefined : body)
  })
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok))
  api = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterEach(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('installs, remembers it and leaves nothing behind', async () => {
  const lib = make()
  await lib.check()
  await lib.install(id)
  expect(game()).toMatchObject({ installed: { version: '1.0', missing: false }, fault: undefined, job: undefined })
  expect(fs.readFileSync(path.join(dir, 'games', 'Moplight', 'data.bin')).equals(big)).toBe(true)
  expect(fs.readdirSync(path.join(dir, 'games', '.downloads'))).toEqual([])
  expect(fs.readdirSync(path.join(dir, 'games')).sort()).toEqual(['.downloads', 'Moplight'])
  expect(make().snapshot().games[id].installed?.version).toBe('1.0')
})

test('carries on when the connection drops, without asking for the same bytes', async () => {
  gh.cut = [50_000, 1000, 30_000]
  const lib = make()
  await lib.check()
  await lib.install(id)
  expect(game().installed?.version).toBe('1.0')
  expect(gh.hits.length).toBe(4)
  expect(gh.hits.slice(1).every(h => /bytes=[1-9]/.test(h.range ?? ''))).toBe(true)
})

test('starts over when the server ignores the range', async () => {
  gh.cut = [50_000]
  gh.noRange = true
  const lib = make()
  await lib.check()
  await lib.install(id)
  expect(game().installed?.version).toBe('1.0')
})

test('gives up after several failures but keeps what it had', async () => {
  gh.cut = [60_000, 0, 0, 0, 0, 0, 0]
  const lib = make()
  await lib.check()
  await lib.install(id)
  expect(game()).toMatchObject({ fault: 'offline', installed: undefined })
  gh.cut = []
  gh.hits = []
  await lib.install(id)
  expect(game()).toMatchObject({ fault: undefined, installed: { version: '1.0' } })
  expect(gh.hits[0].range).toBe('bytes=60000-')
})

test('a damaged file is deleted and never installed', async () => {
  gh.digest = '0'.repeat(64)
  const lib = make()
  await lib.check()
  await lib.install(id)
  expect(game()).toMatchObject({ fault: 'damaged', installed: undefined })
  expect(fs.existsSync(path.join(dir, 'games', 'Moplight'))).toBe(false)
  expect(fs.readdirSync(path.join(dir, 'games', '.downloads')).filter(f => f.endsWith('.zip'))).toEqual([])
})

test('a file that writes outside its folder is refused', async () => {
  const zip = await pack({ 'Moplight/Moplight.exe': 'x', 'aa/aa/evil.txt': 'x' })
  for (let i = zip.indexOf('aa/aa/evil.txt'); i >= 0; i = zip.indexOf('aa/aa/evil.txt', i + 1)) zip.write('../../evil.txt', i)
  gh.zip = zip
  const lib = make()
  await lib.check()
  await lib.install(id)
  expect(game()).toMatchObject({ fault: 'unsafe', installed: undefined })
  expect(fs.existsSync(path.join(dir, 'evil.txt'))).toBe(false)
})

test('links inside the file are refused', async () => {
  gh.zip = await pack({ 'Moplight/Moplight.exe': '/etc/passwd' }, 0o120777)
  const lib = make()
  await lib.check()
  await lib.install(id)
  expect(game().fault).toBe('unsafe')
})

test('updating swaps the version, and a failed update keeps the old one', async () => {
  const lib = make()
  await lib.check()
  await lib.install(id)
  gh = { ...gh, version: '2.0', zip: await build('2.0'), digest: '0'.repeat(64) }
  await lib.check()
  expect(lib.outdated(id)).toBe(true)
  await lib.install(id)
  expect(game()).toMatchObject({ fault: 'damaged', installed: { version: '1.0', missing: false } })
  expect(fs.readFileSync(exe(), 'utf8')).toContain('1.0')
  gh = { ...gh, version: '2.1', digest: undefined }
  await lib.check()
  await lib.install(id)
  expect(game()).toMatchObject({ fault: undefined, installed: { version: '2.1' } })
  expect(fs.readFileSync(exe(), 'utf8')).toContain('2.0')
  expect(fs.existsSync(path.join(dir, 'games', 'Moplight.old'))).toBe(false)
})

test('a new release throws away the half of the old one', async () => {
  gh.cut = [60_000, 0, 0, 0, 0, 0, 0]
  const lib = make()
  await lib.check()
  await lib.install(id)
  gh = { ...gh, version: '2.0', zip: await build('2.0'), cut: [], hits: [] }
  await lib.check()
  await lib.install(id)
  expect(gh.hits[0].range).toBeUndefined()
  expect(game()).toMatchObject({ fault: undefined, installed: { version: '2.0' } })
})

test('pauses, resumes and cancels', async () => {
  gh.slow = 15
  const lib = make()
  await lib.check()
  void lib.install(id)
  await until(() => game().job?.step === 'download' && (game().job as { done: number }).done > 40_000)
  await lib.pause(id)
  expect(game().job?.step).toBe('paused')
  gh.hits = []
  await lib.install(id)
  expect(gh.hits[0].range).toMatch(/bytes=[1-9]/)
  expect(game()).toMatchObject({ job: undefined, installed: { version: '1.0' } })
  await lib.uninstall(id)
  expect(game().installed).toBeUndefined()
  expect(fs.existsSync(path.join(dir, 'games', 'Moplight'))).toBe(false)
  void lib.install(id)
  await until(() => game().job?.step === 'download')
  await lib.cancel(id)
  expect(game()).toMatchObject({ job: undefined, fault: undefined, installed: undefined })
  expect(fs.readdirSync(path.join(dir, 'games', '.downloads'))).toEqual([])
})

test('offline shows what is known, and the limit of GitHub has its own message', async () => {
  const lib = make()
  await lib.check()
  await lib.check()
  expect(gh.same).toBe(gh.asked / 2)
  gh.limit = true
  const other = new Library({ data: path.join(dir, 'other'), folder: path.join(dir, 'games'), lang: 'es', version: '1', fetch: (u, i) => fetch(u, i), onChange: s => { last = s }, api })
  await other.check()
  expect(last).toMatchObject({ online: false, games: { [id]: { fault: 'limit' } } })
  await lib.check()
  expect(last).toMatchObject({ online: false, games: { [id]: { fault: undefined, release: { version: '1.0' } } } })
})

test('uninstalling deletes only the folder of the game', async () => {
  const lib = make()
  await lib.check()
  await lib.install(id)
  fs.writeFileSync(path.join(dir, 'games', 'mine.txt'), 'x')
  const old = lib.settings.folder
  lib.set({ folder: path.join(dir, 'elsewhere') })
  await lib.uninstall(id)
  expect(fs.existsSync(path.join(old, 'Moplight'))).toBe(false)
  expect(fs.existsSync(path.join(old, 'mine.txt'))).toBe(true)
})

test('a damaged settings file does not stop the app', () => {
  fs.mkdirSync(path.join(dir, 'data'))
  fs.writeFileSync(path.join(dir, 'data', 'library.json'), '{"settings":')
  expect(make().settings.lang).toBe('es')
})

test('a damaged library comes back from its copy', async () => {
  const lib = make()
  await lib.check()
  await lib.install(id)
  make()
  fs.writeFileSync(path.join(dir, 'data', 'library.json'), 'null')
  expect(make().snapshot().games[id].installed).toMatchObject({ version: '1.0', missing: false })
})

test('an update cut in the middle gives the old version back', async () => {
  const lib = make()
  await lib.check()
  await lib.install(id)
  const home = path.dirname(exe())
  fs.renameSync(home, `${home}.old`)
  expect(make().snapshot().games[id].installed?.missing).toBe(false)
})

test('a file that cannot be written does not close the app', async () => {
  const lib = make()
  fs.mkdirSync(path.join(dir, 'data', 'library.json'))
  lib.set({ autoUpdate: true })
  expect(lib.settings.autoUpdate).toBe(true)
})

test.runIf(linux)('the time is written while the game is open, and when Nodo closes first', async () => {
  const lib = new Library({ data: path.join(dir, 'data'), folder: path.join(dir, 'games'), lang: 'es', version: '1', fetch: (u, i) => fetch(u, i), onChange: s => { last = s }, api, countMs: 40 })
  await lib.check()
  await lib.install(id)
  fs.writeFileSync(exe(), '#!/bin/sh\nsleep 0.6\n')
  fs.chmodSync(exe(), 0o755)
  const written = () => JSON.parse(fs.readFileSync(path.join(dir, 'data', 'library.json'), 'utf8')).played[id]?.ms ?? 0
  lib.play(id)
  await until(() => written() >= 80)
  const before = written()
  await new Promise(r => setTimeout(r, 20))
  lib.close()
  expect(written()).toBeGreaterThan(before)
  await until(() => !game().running)
  // Counted by parts, it is still the time of one session.
  expect(game().played).toBeLessThan(1200)
})

test.runIf(linux)('plays, counts the time and blocks an update meanwhile', async () => {
  const lib = make()
  await lib.check()
  await lib.install(id)
  fs.chmodSync(exe(), 0o755)
  lib.play(id)
  expect(game().running).toBe(true)
  await lib.install(id)
  expect(game().fault).toBe('running')
  await until(() => !game().running)
  expect(game().played).toBeGreaterThan(150)
  expect(fs.readFileSync(path.join(dir, 'games', 'Moplight', 'ran.txt'), 'utf8').trim()).toBe('1.0')
  fs.rmSync(exe())
  lib.play(id)
  expect(game()).toMatchObject({ fault: 'launch', running: false })
})
