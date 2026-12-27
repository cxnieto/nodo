// Opens the real app against a pretend GitHub. With REAL=1 it installs Moplight from the real one.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { _electron } from 'playwright-core'
import { ZipFile } from 'yazl'

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nodo-e2e-'))
const shots = process.env.SHOTS
const linux = process.platform === 'linux'
const pack = title => new Promise(ok => {
  const zip = new ZipFile()
  zip.addBuffer(Buffer.from('#!/bin/sh\nsleep 1\n'), `${title}/${title}.exe`, { mode: 0o100755 })
  zip.addBuffer(createHash('shake256', { outputLength: 6_000_000 }).update(title).digest(), `${title}/data.bin`)
  zip.end()
  const parts = []
  zip.outputStream.on('data', b => parts.push(b)).on('end', () => ok(Buffer.concat(parts)))
})
const zips = {}
let version = '1.0'
let down = false
const server = http.createServer(async (req, res) => {
  if (down) return res.destroy()
  if (req.url.includes('/commits/')) {
    const sha = process.env.REAL ? execFileSync('git', ['ls-remote', 'https://github.com/cxnieto/study-tutor', 'refs/heads/main'], { encoding: 'utf8' }).slice(0, 40) : 'a'.repeat(40)
    return res.writeHead(200).end(JSON.stringify({ sha, commit: { committer: { date: '2026-12-23T00:00:00Z' } } }))
  }
  const title = /cxnieto\/([\w-]+)/.exec(req.url)?.[1] ?? /\/([\w-]+)\.zip/.exec(req.url)[1]
  const zip = (zips[title] ??= await pack(title))
  if (!req.url.startsWith('/repos')) {
    res.writeHead(200, { 'content-length': zip.length })
    for (let i = 0; i < zip.length && !res.destroyed; i += 150_000) { res.write(zip.subarray(i, i + 150_000)); await new Promise(r => setTimeout(r, 40)) }
    return res.end()
  }
  const etag = `"${version}"`
  if (req.headers['if-none-match'] === etag) return res.writeHead(304).end()
  const real = process.env.REAL && title === 'Moplight'
  const asset = real
    ? { size: 42070595, digest: 'sha256:ddb09477801b33e456e2030735f1d2e26845af2ca3a3321fe561a8a5cf71e293', browser_download_url: 'https://github.com/cxnieto/Moplight/releases/download/v3.0/Moplight-windows.zip' }
    : { size: zip.length, digest: `sha256:${createHash('sha256').update(zip).digest('hex')}`, browser_download_url: `http://127.0.0.1:${server.address().port}/${title}.zip/${title}` }
  res.writeHead(200, { etag }).end(JSON.stringify({ tag_name: `v${version}`, body: 'Windows build. Unzip it and open the .exe.', published_at: '2026-12-23', assets: [{ name: `${title}-windows.zip`, ...asset }] }))
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))

const env = { ...process.env, NODO_UV: process.env.UV ?? 'uv', NODO_DATA: path.join(work, 'data'), NODO_GAMES: path.join(work, 'games'), NODO_API: `http://127.0.0.1:${server.address().port}` }
const args = linux && process.getuid() === 0 ? ['--no-sandbox', '--disable-gpu', '--lang=es', '.'] : ['--lang=es', '.']
const errors = []
let app, p
const start = async () => {
  app = await _electron.launch({ executablePath: (await import('electron')).default, args, env })
  p = await app.firstWindow()
  p.on('pageerror', e => errors.push(String(e)))
  p.on('console', m => m.type() === 'error' && errors.push(m.text()))
  await p.waitForSelector('.details')
}
const button = name => p.getByRole('button', { name, exact: typeof name === 'string' })
const shot = async name => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: path.join(shots, `${name}.png`) }) } }
const step = async (name, f) => { try { await f(); console.log('ok', name) } catch (e) { await p.screenshot({ path: '/tmp/nodo-fail.png' }).catch(() => {}); console.log(JSON.stringify((await p.evaluate(() => window.nodo.snapshot())).games).slice(0, 900)); throw e } }

await start()
await p.evaluate(() => window.nodo.set({ lang: 'es', minimize: false }))
await step('shows only games', async () => {
  assert.equal(await p.locator('.strip button').count(), 11)
  assert.ok(!(await p.locator('.strip').innerText()).includes('Telar'))
  await p.getByText('1.0', { exact: true }).waitFor()
  await shot('home')
})
await step('arrows and Enter', async () => {
  await p.locator('.strip button').first().focus()
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.locator('.details h2').innerText(), 'Emberwisp')
  await p.keyboard.press('ArrowLeft')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await p.locator('.details h2').innerText(), 'Boomasaur')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('Enter')
  await button('Pausar').waitFor()
})
await step('a second game waits its turn', async () => {
  await p.locator('.strip button').nth(1).click()
  await button(/^Instalar/).click()
  await p.getByText('En espera').first().waitFor()
  await p.locator('.strip button').first().click()
  await p.waitForTimeout(700)
  await shot('download')
})
await step('installs both', async () => {
  await button('Jugar').waitFor({ timeout: 20000 })
  await p.locator('.strip button').nth(1).click()
  await button('Jugar').waitFor({ timeout: 20000 })
  assert.ok(fs.existsSync(path.join(work, 'games', 'Emberwisp', 'Emberwisp.exe')))
})
if (linux) await step('plays and counts the time', async () => {
  fs.chmodSync(path.join(work, 'games', 'Emberwisp', 'Emberwisp.exe'), 0o755)
  await button('Jugar').click()
  await button('En juego').waitFor()
  await button('Jugar').waitFor()
  await p.getByText('1 min', { exact: true }).waitFor()
  await shot('played')
})
await step('sees an update', async () => {
  version = '1.1'
  await button('Buscar actualizaciones').click()
  await button('Actualizar todo (2)').waitFor()
  await shot('update')
  await button(/^Actualizar 1.1/).click()
  await button('Actualizar todo (1)').waitFor({ timeout: 20000 })
})
await step('programs have their own place', async () => {
  await button('Programas').click()
  assert.deepEqual(await p.locator('.programs section').evaluateAll(l => l.map(s => [s.querySelector('h2').textContent, ...[...s.querySelectorAll('h3')].map(h => h.textContent)])), [['Herramientas', 'Telar', 'Study Tutor'], ['Demos de IA', 'Grounded NPC', 'Dreamcart', 'Agent Arena']])
  assert.equal(await p.locator('[data-id=telar] .tag').innerText(), 'IDE de escritorio')
  await p.getByRole('button', { name: /^Instalar.*: Telar$/ }).click()
  await p.getByRole('button', { name: 'Abrir: Telar' }).waitFor({ timeout: 20000 })
  await shot('programs')
  await p.locator('[data-id=telar]').getByRole('button', { name: 'Opciones' }).click()
  await p.getByRole('heading', { name: 'Telar', level: 2 }).waitFor()
  await p.keyboard.press('Escape')
  await button('Juegos').first().click()
})
await step('options, settings and language', async () => {
  await button('Opciones').click()
  await shot('options')
  await p.keyboard.press('Escape')
  await button('Ajustes').click()
  await shot('settings')
  await button('English').click()
  await p.getByRole('heading', { name: 'Settings' }).waitFor()
  await button('Close').last().click()
  await shot('english')
})
await step('uninstalls after asking', async () => {
  await button('Options').click()
  await button('Uninstall').click()
  await p.locator('.ask .danger').click()
  await button(/^Install/).waitFor()
  assert.ok(!fs.existsSync(path.join(work, 'games', 'Emberwisp')))
})
/** Talks to Nodo the way NEO or any other assistant does. */
const assistant = async () => {
  const c = JSON.parse(await p.evaluate(() => window.nodo.assistant())).mcpServers.nodo
  const child = spawn(c.command, c.args, { env: { ...process.env, ...c.env }, stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = new Map()
  createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id) })
  let n = 0
  const ask = (method, params) => new Promise(ok => { waiting.set(++n, ok); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`) })
  const use = async (name, args = {}) => (await ask('tools/call', { name, arguments: args })).result
  return { ask, use, end: () => child.kill() }
}
await step('an assistant can list, open and update, and has to ask to install', async () => {
  const bot = await assistant()
  assert.equal((await bot.ask('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'nodo')
  assert.equal((await bot.ask('tools/list')).result.tools.length, 4)
  assert.match((await bot.use('list_games')).content[0].text, /Games:\nWickwarden: installed, has an update/)
  assert.match((await bot.use('list_games')).content[0].text, /Programs:\nTelar: installed[^\n]*Desktop IDE/)
  assert.equal((await bot.use('open_game', { name: 'chrome' })).isError, true)
  assert.match((await bot.use('open_game', { name: 'clow bonk' })).content[0].text, /Clawbonk is not installed/)
  assert.deepEqual((await bot.use('open_game', { name: 'clawbonk' })).structuredContent, { status: 'not_installed', name: 'Clawbonk' })
  const no = bot.use('install_game', { name: 'Clawbonk' })
  await p.getByRole('heading', { name: 'Your assistant wants to install Clawbonk' }).waitFor()
  await shot('ask')
  await button('No').click()
  assert.equal((await no).isError, true)
  const yes = bot.use('install_game', { name: 'Clawbonk' })
  await button('Yes, install').click()
  assert.match((await yes).content[0].text, /Installing Clawbonk/)
  assert.match((await bot.use('update_games')).content[0].text, /Updating .*Wickwarden/)
  await p.locator('.strip button').nth(5).click()
  await button('Play').waitFor({ timeout: 20000 })
  assert.equal((await bot.ask('nope')).error.code, -32601)
  bot.end()
})
await step('the map walks, installs and shows commands', async () => {
  await button('Map').click()
  await p.keyboard.press('ArrowUp')
  await p.waitForTimeout(1000)
  await shot('map')
  await p.locator('.node').filter({ hasText: 'Will It Break?' }).click()
  await p.getByText('uv tool install https://github.com/cxnieto/will-it-break').waitFor()
  await p.waitForTimeout(900)
  await shot('map-tool')
  await p.locator('.node').filter({ hasText: 'Clawbonk' }).click()
  await p.locator('.card').getByRole('button', { name: 'Play', exact: true }).waitFor()
  await p.waitForTimeout(900)
  await shot('map-game')
  await button('Games').first().click()
})
if (process.env.REAL) await step('installs and runs the real Study Tutor', async () => {
  await button('Programs').click()
  await button(/^Install.*: Study Tutor$/).click()
  await button('Open: Study Tutor').waitFor({ timeout: 120000 })
  await button('Open: Study Tutor').click()
  await button('Close app: Study Tutor').waitFor()
  let page = ''
  for (let i = 0; i < 40 && !page; i++) { await new Promise(r => setTimeout(r, 300)); page = await fetch('http://127.0.0.1:8010').then(r => r.text(), () => '') }
  assert.match(page, /<html/i)
  await shot('study')
  await button('Close app: Study Tutor').click()
  await button('Open: Study Tutor').waitFor()
  assert.equal(await fetch('http://127.0.0.1:8010').then(() => 'open', () => 'closed'), 'closed')
  await button('Games').first().click()
})
if (process.env.REAL) await step('installs the real Moplight', async () => {
  await p.locator('.strip button').nth(8).click()
  await button(/^Install/).click()
  await button('Play').waitFor({ timeout: 120000 })
  const exe = fs.readFileSync(path.join(work, 'games', 'Moplight', 'Moplight.exe'))
  assert.equal(exe.subarray(0, 2).toString(), 'MZ')
  assert.ok(fs.existsSync(path.join(work, 'games', 'Moplight', 'UnityPlayer.dll')))
  await shot('real')
})
await step('works offline after opening it again', async () => {
  await app.close()
  down = true
  await start()
  await p.getByText("You're offline").waitFor()
  await p.locator('.strip button').first().click()
  await button('Play').waitFor()
  await p.setViewportSize({ width: 820, height: 560 }).catch(() => {})
  await shot('offline')
})
await step('the page can only use what it was given', async () => {
  assert.equal(await p.evaluate(() => typeof require + typeof process), 'undefinedundefined')
  assert.match(await p.evaluate(() => window.nodo.play('../../x').catch(e => e.message)), /Unknown game/)
  assert.ok(!JSON.stringify(await p.evaluate(() => window.nodo.snapshot())).includes('key'))
})
await app.close()
server.closeAllConnections()
server.close()
fs.rmSync(work, { recursive: true, force: true })
const real = errors.filter(e => !/ERR_(EMPTY_RESPONSE|CONNECTION)/.test(e))
assert.deepEqual(real, [])
console.log('all good')
