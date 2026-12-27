import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { apps, games, items, type Game } from '../../shared/games'
import type { Api, Ask, GameState, Snapshot, Text } from '../../shared/types'
import { ProjectMap } from './Map'
import { Programs } from './Programs'
import { usePad } from './pad'
import { ago, bytes, faults, text, time } from './text'

declare global { interface Window { nodo: Api } }
const nodo = window.nodo
const isGame = (g: Game) => games.includes(g)
const outdated = (s: GameState) => !!s.release && !!s.installed && s.release.version !== s.installed.version

export function App() {
  const [state, setState] = useState<Snapshot>()
  const [at, setAt] = useState(0)
  const [shot, setShot] = useState(1)
  const [tab, setTab] = useState<'games' | 'apps' | 'map'>('games')
  const [app, setApp] = useState(apps[0].id)
  const [ask, setAsk] = useState<Ask | null>(null)
  const strip = useRef<HTMLDivElement>(null)
  const main = useRef<HTMLButtonElement>(null)
  const options = useRef<HTMLDialogElement>(null)
  const settings = useRef<HTMLDialogElement>(null)

  const choose = useCallback((i: number, focus = false) => {
    const next = (i + games.length) % games.length
    setAt(next)
    setShot(1)
    const thumb = strip.current?.children[next] as HTMLElement | undefined
    if (focus) thumb?.focus()
    thumb?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [])

  useEffect(() => {
    void nodo.snapshot().then(setState)
    const off = [nodo.onChange(setState), nodo.onFocusGame(id => { const i = games.findIndex(g => g.id === id); setTab(i < 0 ? 'apps' : 'games'); if (i < 0) setApp(id); else choose(i) }), nodo.onAsk(setAsk)]
    return () => off.forEach(f => f())
  }, [choose])

  const lang = state?.settings.lang ?? 'es'
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const say = useMemo(() => (t: Text) => t[lang], [lang])
  const game = games[at]
  const chosen = tab === 'apps' ? apps.find(a => a.id === app)! : game
  const shotUrl = `./games/${game.id}-${shot}.webp`

  usePad(press => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
    if (press === 'menu') return dialog ? dialog.close() : options.current?.showModal()
    if (dialog) {
      if (press === 'back') return dialog.close()
      const items = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input')]
      const i = items.indexOf(document.activeElement as HTMLElement)
      if (press === 'ok') return items[i]?.click()
      return items[(i + (press === 'up' || press === 'left' ? -1 : 1) + items.length) % items.length]?.focus()
    }
    if (tab === 'map' && press !== 'ok') return document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', back: 'Escape' }[press], bubbles: true }))
    if (tab === 'apps') {
      if (press === 'ok') return (document.activeElement?.closest('.programs li button') as HTMLElement | null)?.click()
      const all = [...document.querySelectorAll<HTMLElement>('.programs li button:not(:disabled)')]
      const i = all.indexOf(document.activeElement as HTMLElement)
      return all[(i + (press === 'left' || press === 'up' ? -1 : 1) + all.length) % all.length]?.focus()
    }
    if (press === 'left') choose(at - 1, true)
    if (press === 'right') choose(at + 1, true)
    if (press === 'ok') main.current?.click()
  })

  const onKey = (e: KeyboardEvent) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (move) { e.preventDefault(); choose(at + move, true) }
    if (e.key === 'Enter') { e.preventDefault(); main.current?.click() }
  }

  if (!state) return null
  const updates = items.filter(g => outdated(state.games[g.id]) && !state.games[g.id].job)

  return (
    <div className={`app ${tab}`}>
      {tab === 'games' && <img key={shotUrl} className="shot" src={shotUrl} alt="" />}
      <header>
        <img src="./icon.svg" alt="" width="30" height="30" />
        <h1>Nodo</h1>
        <nav>
          {(['games', 'apps', 'map'] as const).map(v => <button key={v} className="quiet" aria-pressed={tab === v} onClick={() => setTab(v)}>{say(v === 'games' ? text.games : v === 'apps' ? text.appsTab : text.mapTab)}</button>)}
        </nav>
        <div className="tools">
          {updates.length > 0 && <button className="btn small" onClick={() => updates.forEach(g => void nodo.install(g.id))}>{say(text.updateAll)} ({updates.length})</button>}
          <button className="quiet" disabled={state.checking} onClick={() => void nodo.check()}>{say(state.checking ? text.checking : text.check)}</button>
          <button className="quiet" onClick={() => settings.current?.showModal()}>{say(text.settings)}</button>
        </div>
      </header>

      {tab === 'map' ? <ProjectMap snap={state} say={say} actions={(g, ref) => <Actions game={g} s={state.games[g.id]} snap={state} say={say} main={ref} />} mainRef={main} /> : tab === 'apps' ? <Programs snap={state} say={say} at={app} choose={setApp} actions={g => <Actions game={g} s={state.games[g.id]} snap={state} say={say} openOptions={() => { setApp(g.id); options.current?.showModal() }} />} /> : <main>
        {!state.online && !state.checking && <p className="offline" role="status">{say(text.offline)}</p>}
        <div className="stage">
          <Details game={game} s={state.games[game.id]} snap={state} say={say} main={main} openOptions={() => options.current?.showModal()} />
          {game.shots > 1 && (
            <div className="dots" role="group" aria-label={say(text.games)}>
              {Array.from({ length: game.shots }, (_, i) => <button key={i} aria-label={`${game.title} ${i + 1}`} aria-pressed={shot === i + 1} onClick={() => setShot(i + 1)} />)}
            </div>
          )}
        </div>
        <div className="strip" role="group" aria-label={say(text.games)} ref={strip} onKeyDown={onKey}>
          {games.map((g, i) => <Thumb key={g.id} game={g} s={state.games[g.id]} on={i === at} say={say} onClick={() => choose(i)} />)}
        </div>
      </main>}

      <Options ref_={options} game={chosen} s={state.games[chosen.id]} snap={state} say={say} />
      {ask && <Asking key={ask.ask} ask={ask} say={say} done={() => setAsk(null)} />}
      <Settings ref_={settings} snap={state} say={say} />
    </div>
  )
}

export type Say = (t: Text) => string

function Thumb({ game, s, on, say, onClick }: { game: Game; s: GameState; on: boolean; say: Say; onClick: () => void }) {
  const part = s.job && 'total' in s.job ? s.job.done / s.job.total : undefined
  const note = s.running ? say(isGame(game) ? text.playing : text.inUse) : s.job ? say(text[s.job.step]) : outdated(s) ? say(text.update) : s.installed ? say(isGame(game) ? text.play : text.open) : say(text.install)
  return (
    <button className={s.installed ? 'has' : ''} aria-pressed={on} aria-label={`${game.title}, ${note}`} tabIndex={on ? 0 : -1} onClick={onClick}>
      <img src={`./games/${game.id}-thumb.webp`} alt="" />
      <span>{game.title}</span>
      {(s.running || outdated(s)) && <i className={s.running ? 'live' : 'new'} />}
      {part !== undefined && <b style={{ width: `${part * 100}%` }} />}
    </button>
  )
}

function Details({ game, s, snap, say, main, openOptions }: { game: Game; s: GameState; snap: Snapshot; say: Say; main: RefObject<HTMLButtonElement | null>; openOptions: () => void }) {
  return (
    <section className="details">
      <p className="tag">{say(game.tags)}</p>
      <h2>{game.title}</h2>
      <p className="line">{say(game.line)}</p>
      <Actions game={game} s={s} snap={snap} say={say} main={main} openOptions={openOptions} />
    </section>
  )
}

function Actions({ game, s, snap, say, main, openOptions }: { game: Game; s: GameState; snap: Snapshot; say: Say; main?: RefObject<HTMLButtonElement | null>; openOptions?: () => void }) {
  const { lang } = snap.settings
  const { job, installed, release } = s
  const size = release && release.size > 0 ? ` (${bytes(release.size, lang)})` : ''
  const broken = installed?.missing || s.fault === 'launch'
  const word = isGame(game) ? text.play : text.open
  const act: { label: string; run?: () => unknown } = job?.step === 'download'
    ? { label: say(text.pause), run: () => nodo.pause(game.id) }
    : job?.step === 'paused'
      ? { label: say(text.resume), run: () => nodo.install(game.id) }
      : s.running
        ? game.how === 'python' ? { label: say(text.stop), run: () => nodo.stop(game.id) } : { label: say(isGame(game) ? text.playing : text.inUse) }
        : game.how === 'web' || (installed && !broken)
          ? { label: say(word), run: () => nodo.play(game.id) }
          : { label: s.fault && !installed ? say(text.retry) : `${say(broken ? text.repair : text.install)}${size}`, run: () => nodo.install(game.id) }

  return (
    <>
      {job ? <Progress job={job} say={say} lang={lang} /> : game.how !== 'web' && (
        <dl>
          <div><dt>{say(text.version)}</dt><dd>{installed?.version ?? release?.version ?? '…'}</dd></div>
          <div><dt>{say(isGame(game) ? text.played : text.used)}</dt><dd>{s.played ? time(s.played) : say(text.never)}</dd></div>
          {s.lastPlayed && <div><dt>{say(text.last)}</dt><dd>{ago(s.lastPlayed, lang)}</dd></div>}
          {installed && <div><dt>{say(text.size)}</dt><dd>{bytes(installed.size, lang)}</dd></div>}
        </dl>
      )}
      {s.fault && <p className="fault" role="alert">{say(faults[s.fault])}</p>}
      <div className="actions">
        <button ref={main} className="btn" aria-label={isGame(game) ? undefined : `${act.label}: ${game.title}`} disabled={!act.run || (job && !['download', 'paused'].includes(job.step))} onClick={() => void act.run?.()}>{act.label}</button>
        {!job && outdated(s) && !s.running && <button className="btn ghost" onClick={() => void nodo.install(game.id)}>{say(text.update)} {release!.version}{size}</button>}
        {job && <button className="btn ghost" onClick={() => void nodo.cancel(game.id)}>{say(text.cancel)}</button>}
        {!job && openOptions && <button className="btn ghost" onClick={openOptions}>{say(text.manage)}</button>}
      </div>
    </>
  )
}

function Asking({ ask, say, done }: { ask: Ask; say: Say; done: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => box.current?.showModal(), [])
  const answer = (yes: boolean) => { void nodo.answer(ask.ask, yes); done() }
  return (
    <dialog ref={box} aria-labelledby="ask" onCancel={() => answer(false)}>
      <div>
        <h2 id="ask">{say(text.askTitle)} {items.find(g => g.id === ask.id)?.title}</h2>
        <p>{say(text.askText)}</p>
        <div className="pair">
          <button className="btn small ghost" onClick={() => answer(false)}>{say(text.no)}</button>
          <button className="btn small" onClick={() => answer(true)}>{say(text.yes)}</button>
        </div>
      </div>
    </dialog>
  )
}

function Progress({ job, say, lang }: { job: NonNullable<GameState['job']>; say: Say; lang: 'es' | 'en' }) {
  const part = 'total' in job ? job.done / job.total : undefined
  const left = job.step === 'download' && job.speed > 1000 ? (job.total - job.done) / job.speed : undefined
  return (
    <div className="progress">
      <progress value={part} max={1} aria-label={say(text[job.step])} />
      <p>
        <strong>{say(text[job.step])}{part !== undefined && ` ${Math.floor(part * 100)}%`}</strong>
        {(job.step === 'download' || job.step === 'paused') && ` ${bytes(job.done, lang)} ${say(text.of)} ${bytes(job.total, lang)}`}
        {left !== undefined && `, ${(( 'speed' in job ? job.speed : 0) / (1 << 20)).toLocaleString(lang, { maximumFractionDigits: 1 })} MB/s, ${say(text.left)} ${left < 60 ? `${Math.ceil(left)} s` : `${Math.ceil(left / 60)} min`}`}
      </p>
    </div>
  )
}

function Options({ ref_, game, s, snap, say }: { ref_: RefObject<HTMLDialogElement | null>; game: Game; s: GameState; snap: Snapshot; say: Say }) {
  const [asking, setAsking] = useState(false)
  const [made, setMade] = useState(false)
  const close = () => ref_.current?.close()
  return (
    <dialog ref={ref_} aria-label={`${game.title}: ${say(text.manage)}`} onClose={() => { setAsking(false); setMade(false) }} onClick={e => e.target === e.currentTarget && close()}>
      <div>
        <h2>{game.title}</h2>
        {s.installed && game.how !== 'web' && <button className="row" onClick={() => void nodo.openFolder(game.id)}>{say(text.folder)}</button>}
        {s.installed && game.how === 'zip' && snap.windows && <button className="row" disabled={made} onClick={() => void nodo.shortcut(game.id).then(setMade)}>{say(made ? text.shortcutDone : text.shortcut)}</button>}
        <button className="row" onClick={() => void nodo.openPage(game.repo)}>{say(text.page)}</button>
        {s.installed && game.how !== 'web' && !asking && <button className="row bad" onClick={() => setAsking(true)}>{say(text.uninstall)}</button>}
        {asking && (
          <div className="ask">
            <p>{say(isGame(game) ? text.sure : text.sureApp)}</p>
            <button className="btn small danger" autoFocus onClick={() => { void nodo.uninstall(game.id); close() }}>{say(text.uninstall)}</button>
            <button className="btn small ghost" onClick={() => setAsking(false)}>{say(text.cancel)}</button>
          </div>
        )}
        {s.release?.notes && <><h3>{say(text.news)} {s.release.version}</h3><p className="notes">{s.release.notes}</p></>}
        <button className="btn small ghost end" onClick={close}>{say(text.close)}</button>
      </div>
    </dialog>
  )
}

function Settings({ ref_, snap, say }: { ref_: RefObject<HTMLDialogElement | null>; snap: Snapshot; say: Say }) {
  const { settings, free } = snap
  const [copied, setCopied] = useState(false)
  const close = () => ref_.current?.close()
  return (
    <dialog ref={ref_} aria-label={say(text.settings)} onClick={e => e.target === e.currentTarget && close()}>
      <div>
        <h2>{say(text.settings)}</h2>
        <h3>{say(text.library)}</h3>
        <p className="path">{settings.folder}</p>
        <p>{Number.isFinite(free) && free > 0 && `${bytes(free, settings.lang)} ${say(text.free)}. `}{say(text.folderNote)}</p>
        <div className="pair">
          <button className="btn small" onClick={() => void nodo.chooseFolder()}>{say(text.change)}</button>
          <button className="btn small ghost" onClick={() => void nodo.openFolder()}>{say(text.folder)}</button>
        </div>
        <label><input type="checkbox" checked={settings.autoUpdate} onChange={e => void nodo.set({ autoUpdate: e.target.checked })} />{say(text.auto)}</label>
        <label><input type="checkbox" checked={settings.minimize} onChange={e => void nodo.set({ minimize: e.target.checked })} />{say(text.minimize)}</label>
        <h3>{say(text.language)}</h3>
        <div className="pair" role="group" aria-label={say(text.language)}>
          {(['es', 'en'] as const).map(l => <button key={l} className={`btn small ${settings.lang === l ? '' : 'ghost'}`} aria-pressed={settings.lang === l} onClick={() => void nodo.set({ lang: l })}>{l === 'es' ? 'Español' : 'English'}</button>)}
        </div>
        <h3>{say(text.assistant)}</h3>
        <p>{say(text.assistantText)}</p>
        <div className="pair"><button className="btn small ghost" onClick={() => void nodo.assistant().then(nodo.copy).then(() => setCopied(true))}>{say(copied ? text.copied : text.assistantCopy)}</button></div>
        {!snap.windows && <p>{say(text.windowsOnly)}</p>}
        <p className="about">Nodo {snap.version}</p>
        <button className="btn small ghost end" onClick={close}>{say(text.close)}</button>
      </div>
    </dialog>
  )
}
