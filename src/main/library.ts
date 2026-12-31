import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { items, latest, source, type Game } from '../shared/games'
import type { GameState, Installed, Job, Release, Settings, Snapshot } from '../shared/types'
import { findExe, unpack, unpackedSize } from './archive'
import { download, sha256, type Fetch } from './download'
import { Failure, faultOf } from './failure'
import { getUv, installTool } from './python'

interface Saved {
  settings: Settings
  releases: Record<string, Release & { etag: string }>
  installed: Record<string, Installed>
  played: Record<string, { ms: number; last: number }>
}

interface Options {
  data: string
  folder: string
  lang: Settings['lang']
  version: string
  fetch: Fetch
  onChange: (s: Snapshot) => void
  onStart?: () => void
  onExit?: () => void
  openWeb?: (g: Game, onClose: () => void) => void
  api?: string
  /** Tests bring their own. */
  uv?: string
  retryMs?: number
  countMs?: number
}

const SLACK = 50 << 20

export class Library {
  private saved: Saved
  private jobs = new Map<string, { job: Job; stop: AbortController }>()
  private turns = new Map<string, Promise<void>>()
  private faults = new Map<string, GameState['fault']>()
  private running = new Map<string, () => void>()
  private clocks = new Map<string, () => void>()
  private queue = Promise.resolve()
  private checking = false
  private online = true
  private free = 0
  private timer?: NodeJS.Timeout

  constructor(private o: Options) {
    fs.mkdirSync(o.data, { recursive: true })
    const fresh: Saved = { settings: { lang: o.lang, folder: o.folder, autoUpdate: false, minimize: true }, releases: {}, installed: {}, played: {} }
    const old = this.read(this.file) ?? this.read(this.backup) ?? {}
    this.saved = { ...fresh, ...old, settings: { ...fresh.settings, ...old.settings } }
    this.repair()
  }

  private get file() { return path.join(this.o.data, 'library.json') }
  private get backup() { return `${this.file}.bak` }

  /** Nothing on the first run, or when the file is damaged. A good one leaves a copy, for the day it is. */
  private read(file: string): Partial<Saved> | undefined {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return
      if (file === this.file) fs.copyFileSync(file, this.backup)
      return saved
    } catch { return undefined }
  }

  /** If the PC went off in the middle of an update, the old version is still there under another name. */
  private repair() {
    for (const { exe, home = path.dirname(exe) } of Object.values(this.saved.installed)) try {
      if (!fs.existsSync(home) && fs.existsSync(`${home}.old`)) fs.renameSync(`${home}.old`, home)
    } catch (e) { console.warn(home, e) }
  }
  get settings() { return this.saved.settings }
  get busy() { return this.running.size > 0 }
  stateOf(id: string) { return this.snapshot().games[id] }
  isRunning(id: string) { return this.running.has(id) }

  private save() {
    const temp = `${this.file}.tmp`
    // A full disk or an antivirus holding the file must not close the app. The next change writes everything again.
    try {
      fs.writeFileSync(temp, JSON.stringify(this.saved, null, 2))
      fs.renameSync(temp, this.file)
    } catch (e) { console.error(e) }
  }

  /** Progress arrives hundreds of times a second; the window needs about ten. */
  private changed(now = true) {
    if (now) { clearTimeout(this.timer); this.timer = undefined; this.o.onChange(this.snapshot()) }
    else this.timer ??= setTimeout(() => this.changed(), 100)
  }

  snapshot(): Snapshot {
    const state = (g: Game): GameState => {
      const installed = this.saved.installed[g.id]
      const { etag: _, ...release } = this.saved.releases[g.id] ?? { etag: '' }
      return {
        release: 'version' in release ? (release as Release) : undefined,
        installed: g.how === 'web' ? { version: '', exe: '', size: 0, at: 0 } : installed && { ...installed, missing: !fs.existsSync(installed.exe) },
        job: this.jobs.get(g.id)?.job,
        running: this.running.has(g.id),
        fault: this.faults.get(g.id),
        played: this.saved.played[g.id]?.ms ?? 0,
        lastPlayed: this.saved.played[g.id]?.last
      }
    }
    return { games: Object.fromEntries(items.map(g => [g.id, state(g)])), settings: this.settings, checking: this.checking, online: this.online, free: this.free, version: this.o.version, windows: process.platform === 'win32' }
  }

  private find(id: string) {
    const g = items.find(x => x.id === id)
    if (!g) throw new Failure('unknown')
    return g
  }

  private async measure() {
    let at = this.settings.folder
    while (!fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at)
    const s = await fs.promises.statfs(at).catch(() => null)
    this.free = s ? s.bavail * s.bsize : Infinity
    return this.free
  }

  async check() {
    if (this.checking) return
    this.checking = true
    this.changed()
    await this.measure()
    const results = await Promise.all(items.filter(g => g.how !== 'web').map(g => this.askRelease(g).then(() => true, e => { if (!this.saved.releases[g.id]) this.faults.set(g.id, faultOf(e)); return false })))
    this.online = results.some(Boolean)
    this.checking = false
    this.save()
    this.changed()
    if (this.settings.autoUpdate) for (const g of items) if (this.outdated(g.id) && !this.running.has(g.id)) void this.install(g.id)
  }

  outdated(id: string) {
    const [release, installed] = [this.saved.releases[id], this.saved.installed[id]]
    return !!release && !!installed && release.version !== installed.version
  }

  private async askRelease(g: Game) {
    const old = this.saved.releases[g.id]
    const res = await this.o.fetch(latest(g, this.o.api), { headers: { Accept: 'application/vnd.github+json', ...(old && { 'If-None-Match': old.etag }) }, signal: AbortSignal.timeout(15000) }).catch(() => { throw new Failure('offline') })
    if (res.status === 304) return this.faults.delete(g.id)
    if (res.status === 403 || res.status === 429) throw new Failure('limit')
    if (!res.ok) throw new Failure(res.status === 404 ? 'missing' : 'offline')
    const r = await res.json()
    const etag = res.headers.get('etag') ?? ''
    if (g.how === 'python') {
      if (!/^[0-9a-f]{40}$/.test(r.sha)) throw new Failure('missing')
      const date = r.commit?.committer?.date ?? ''
      this.saved.releases[g.id] = { version: date.slice(0, 10) || r.sha.slice(0, 7), url: source(g, r.sha), size: 0, sha256: r.sha, notes: '', date, etag }
      return this.faults.delete(g.id)
    }
    const asset = r.assets?.find((a: { name: string }) => /win.*\.zip$/i.test(a.name))
    const digest = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? '')?.[1]
    if (!asset || !digest) throw new Failure('missing')
    this.saved.releases[g.id] = { version: String(r.tag_name).replace(/^v/, ''), url: asset.browser_download_url, size: asset.size, sha256: digest, notes: r.body ?? '', date: r.published_at, etag }
    this.faults.delete(g.id)
  }

  /** One at a time: two downloads at once only make both slower. */
  install(id: string) {
    const g = this.find(id)
    if (g.how === 'web') return Promise.resolve()
    const current = this.jobs.get(id)
    if (current && current.job.step !== 'paused') return Promise.resolve()
    if (this.running.has(id)) { this.faults.set(id, 'running'); this.changed(); return Promise.resolve() }
    const stop = new AbortController()
    this.jobs.set(id, { job: { step: 'queued' }, stop })
    this.faults.delete(id)
    this.changed()
    const turn = this.queue.then(() => this.work(g, stop))
    this.queue = turn
    this.turns.set(id, turn)
    return turn
  }

  private partOf(id: string) { return path.join(this.settings.folder, '.downloads', `${id}.zip`) }

  private async work(g: Game, stop: AbortController) {
    const { signal } = stop
    const set = (job: Job, now = true) => { if (!signal.aborted) { this.jobs.set(g.id, { job, stop }); this.changed(now) } }
    const fresh = path.join(this.settings.folder, `.${g.id}-new`)
    try {
      signal.throwIfAborted()
      const release = this.saved.releases[g.id] ?? (await this.askRelease(g).then(() => this.saved.releases[g.id]))
      if (g.how === 'python') return await this.python(g, release, signal, set)
      const part = this.partOf(g.id)
      await fs.promises.mkdir(path.dirname(part), { recursive: true })
      const label = `${part}.version`
      if ((await fs.promises.readFile(label, 'utf8').catch(() => '')) !== release.sha256) {
        await fs.promises.rm(part, { force: true })
        await fs.promises.writeFile(label, release.sha256)
      }
      const had = (await fs.promises.stat(part).catch(() => null))?.size ?? 0
      if ((await this.measure()) < release.size - had + SLACK) throw new Failure('space')

      let from = { at: performance.now(), done: had }
      let speed = 0
      set({ step: 'download', done: had, total: release.size, speed })
      await download(this.o.fetch, release.url, part, release.size, done => {
        const now = performance.now()
        if (now - from.at > 700) {
          const rate = Math.max(0, done - from.done) / ((now - from.at) / 1000)
          speed = speed ? speed * 0.6 + rate * 0.4 : rate
          from = { at: now, done }
        }
        set({ step: 'download', done, total: release.size, speed }, false)
      }, signal, this.o.retryMs)

      set({ step: 'verify' })
      if ((await sha256(part, signal)) !== release.sha256) { await fs.promises.rm(part, { force: true }); throw new Failure('damaged') }
      const size = await unpackedSize(part)
      if ((await this.measure()) < size + SLACK) throw new Failure('space')

      set({ step: 'unpack', done: 0, total: 1 })
      await fs.promises.rm(fresh, { recursive: true, force: true })
      await unpack(part, fresh, (done, total) => set({ step: 'unpack', done, total }, false), signal)
      const exe = await findExe(fresh, g.title)
      if (this.running.has(g.id)) throw new Failure('running')
      signal.throwIfAborted()
      const home = path.join(this.settings.folder, g.title)
      await this.swap(path.dirname(exe), home)
      await fs.promises.rm(fresh, { recursive: true, force: true })
      this.saved.installed[g.id] = { version: release.version, exe: path.join(home, path.basename(exe)), size, at: Date.now() }
      this.save()
      await Promise.all([fs.promises.rm(part, { force: true }), fs.promises.rm(label, { force: true })])
    } catch (e) {
      if (!signal.aborted) this.faults.set(g.id, faultOf(e))
      await fs.promises.rm(fresh, { recursive: true, force: true }).catch(() => {})
    } finally {
      if (this.jobs.get(g.id)?.stop === stop && this.jobs.get(g.id)?.job.step !== 'paused') this.jobs.delete(g.id)
      await this.measure()
      this.changed()
    }
  }

  private async python(g: Game, release: Release, signal: AbortSignal, set: (job: Job) => void) {
    set({ step: 'prepare' })
    if ((await this.measure()) < 300 << 20) throw new Failure('space')
    const uv = this.o.uv ?? (await getUv(this.o.fetch, path.join(this.settings.folder, '.tools'), signal))
    set({ step: 'setup' })
    const home = path.join(this.settings.folder, g.title)
    const { exe, size } = await installTool(uv, release.url, home, path.join(this.settings.folder, '.tools'), g.repo, signal)
    this.saved.installed[g.id] = { version: release.version, exe, size, at: Date.now(), home }
    this.save()
  }

  /** The old version is only thrown away once the new one is in its place. */
  private async swap(fresh: string, home: string) {
    const old = `${home}.old`
    await fs.promises.rm(old, { recursive: true, force: true })
    const had = fs.existsSync(home)
    if (had) await fs.promises.rename(home, old)
    try { await fs.promises.rename(fresh, home) } catch (e) {
      if (had) await fs.promises.rename(old, home)
      throw e
    }
    await fs.promises.rm(old, { recursive: true, force: true }).catch(() => {})
  }

  async pause(id: string) {
    const j = this.jobs.get(id)
    if (!j || j.job.step !== 'download') return
    j.stop.abort()
    this.jobs.set(id, { ...j, job: { step: 'paused', done: j.job.done, total: j.job.total } })
    this.changed()
  }

  async cancel(id: string) {
    const j = this.jobs.get(id)
    if (!j) return
    j.stop.abort()
    this.jobs.delete(id)
    // Its turn may still be behind another download, and then there is nothing to wait for.
    if (j.job.step !== 'queued') await this.turns.get(id)
    const part = this.partOf(id)
    if (!this.jobs.has(id)) await Promise.all([part, `${part}.version`].map(f => fs.promises.rm(f, { force: true })))
    this.changed()
  }

  async uninstall(id: string) {
    const g = this.find(id)
    const has = this.saved.installed[id]
    if (!has) return
    if (this.running.has(id) || this.jobs.has(id)) { this.faults.set(id, 'running'); return this.changed() }
    const home = has.home ?? path.dirname(has.exe)
    try {
      if (path.basename(home) === g.title) await fs.promises.rm(home, { recursive: true, force: true, maxRetries: 3 })
      delete this.saved.installed[id]
      this.faults.delete(id)
      this.save()
    } catch (e) { this.faults.set(id, faultOf(e)) }
    await this.measure()
    this.changed()
  }

  play(id: string) {
    const g = this.find(id)
    if (this.running.has(id) || this.jobs.get(id)?.job.step === 'unpack') return
    const start = Date.now()
    let counted = start
    const count = () => {
      const now = Date.now()
      this.saved.played[id] = { ms: (this.saved.played[id]?.ms ?? 0) + now - counted, last: now }
      counted = now
    }
    let minute: NodeJS.Timeout | undefined
    const opened = () => {
      this.clocks.set(id, count)
      minute = setInterval(() => { count(); this.save(); this.changed() }, this.o.countMs ?? 60_000)
    }
    const finish = (failed = false) => {
      clearInterval(minute)
      this.clocks.delete(id)
      if (!this.running.delete(id)) return
      if (failed) this.faults.set(id, 'launch')
      else count()
      this.save()
      this.changed()
      this.o.onExit?.()
    }
    if (g.how === 'web') {
      opened()
      this.running.set(id, () => {})
      this.o.openWeb?.(g, finish)
      return this.changed()
    }
    const has = this.saved.installed[id]
    if (!has) return
    if (!fs.existsSync(has.exe)) { this.faults.set(id, 'launch'); return this.changed() }
    this.faults.delete(id)
    // A Python app is a small server that opens the browser, so it ends with Nodo. A game goes on by itself.
    const server = g.how === 'python'
    const child = spawn(has.exe, [], { cwd: path.dirname(has.exe), detached: !server, stdio: 'ignore', windowsHide: server })
    opened()
    this.running.set(id, () => {
      if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
      else child.kill()
    })
    child.once('error', () => finish(true))
    child.once('exit', code => finish(server && !!code && Date.now() - start < 5000))
    child.once('spawn', () => { if (!server) this.o.onStart?.() })
    if (!server) child.unref()
    this.changed()
  }

  /** Writes down the time of what is still open when Nodo closes. */
  close() {
    for (const count of this.clocks.values()) count()
    if (this.clocks.size) this.save()
    this.stopServers()
  }

  /** Only for the apps that Nodo keeps running. */
  stop(id: string) { if (this.find(id).how === 'python') this.running.get(id)?.() }
  stopServers() { for (const g of items) if (g.how === 'python') this.running.get(g.id)?.() }

  exeOf(id: string) { return this.saved.installed[id]?.exe }

  /** Installed games stay where they are; the new folder is for the next ones. */
  set(patch: Partial<Settings>) {
    this.saved.settings = { ...this.settings, ...patch }
    this.save()
    void this.measure().then(() => this.changed())
  }
}
