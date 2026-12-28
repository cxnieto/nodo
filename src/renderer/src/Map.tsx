import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { games, items, type Game } from '../../shared/games'
import { bend, buildLayout, edges, neighbors, route, type MapNode } from '../../shared/layout'
import { commandFor, projects } from '../../shared/projects'
import type { Snapshot } from '../../shared/types'
import { bridges, families, familyOf } from '../../shared/worldMap'
import type { Say } from './App'
import { text } from './text'

const { nodes, width, height } = buildLayout()
const headings: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
/** The token rests on the rim of a hub, so it doesn't cover the name. */
const rest = (n: MapNode) => (n.kind === 'hub' ? [n.x + 40, n.y - 40] : [n.x, n.y])
const nameOf = (id: string) => projects.find(p => p.id === id)?.title ?? games.find(g => g.id === id)?.title ?? id

export function ProjectMap({ snap, say, actions, mainRef }: { snap: Snapshot; say: Say; actions: (g: Game, ref: RefObject<HTMLButtonElement | null>) => ReactNode; mainRef: RefObject<HTMLButtonElement | null> }) {
  const [selected, setSelected] = useState('arcade')
  const [trail, setTrail] = useState<string[]>([])
  const token = useRef<SVGGElement>(null)
  const frame = useRef(0)
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  const place = (x: number, y: number) => token.current?.setAttribute('transform', `translate(${x} ${y})`)
  useLayoutEffect(() => {
    const [x, y] = rest(nodes.get('arcade')!)
    place(x, y)
    buttons.current.get('arcade')?.focus({ preventScroll: true })
    return () => cancelAnimationFrame(frame.current)
  }, [])

  const travel = (id: string) => {
    if (id === selected) return
    const path = route(selected, id)
    cancelAnimationFrame(frame.current)
    setSelected(id)
    setTrail(path)
    const end = rest(nodes.get(id)!)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return place(end[0], end[1])
    const points: [number, number][] = [[nodes.get(path[0])!.x, nodes.get(path[0])!.y]]
    for (let i = 1; i < path.length; i++) {
      const [p, q] = [nodes.get(path[i - 1])!, nodes.get(path[i])!]
      const kind = edges.find(e => (e.a === p.id && e.b === q.id) || (e.b === p.id && e.a === q.id))!.kind
      const [cx, cy] = bend(p, q, kind, width, height)
      for (let k = 0.1; k < 1.05; k += 0.1) points.push([(1 - k) ** 2 * p.x + 2 * k * (1 - k) * cx + k * k * q.x, (1 - k) ** 2 * p.y + 2 * k * (1 - k) * cy + k * k * q.y])
    }
    const legs = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
    const total = legs.reduce((a, b) => a + b, 0)
    const time = Math.min(900, Math.max(320, total * 1.3))
    let start = 0
    const step = (now: number) => {
      start ||= now
      const k = Math.min(1, (now - start) / time)
      if (k === 1) return place(end[0], end[1])
      let left = (1 - (1 - k) ** 3) * total
      let i = 0
      while (i < legs.length - 1 && left > legs[i]) left -= legs[i++]
      const part = Math.min(1, left / legs[i])
      place(points[i][0] + (points[i + 1][0] - points[i][0]) * part, points[i][1] + (points[i + 1][1] - points[i][1]) * part)
      frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); mainRef.current?.click(); return }
    const heading = headings[e.key]
    if (!heading) return
    e.preventDefault()
    const from = nodes.get(selected)!
    const best = (ids: Iterable<string>) => {
      let found = ''
      let score = Infinity
      for (const id of ids) {
        const n = nodes.get(id)!
        if (id === selected) continue
        const [dx, dy] = [n.x - from.x, n.y - from.y]
        const d = Math.hypot(dx, dy)
        const along = (dx * heading[0] + dy * heading[1]) / d
        if (along > 0.45 && d / along ** 2 < score) { score = d / along ** 2; found = id }
      }
      return found
    }
    const next = best(neighbors.get(selected) ?? []) || best(nodes.keys())
    if (!next) return
    travel(next)
    buttons.current.get(next)?.focus({ preventScroll: true })
  }

  const near = new Set([selected, ...(neighbors.get(selected) ?? [])])
  const onTrail = (a: string, b: string) => trail.some((id, i) => i > 0 && ((trail[i - 1] === a && id === b) || (trail[i - 1] === b && id === a)))
  const labelOf = (n: MapNode) => (n.kind === 'hub' ? say(families.find(f => f.id === n.family)!.name) : n.label)

  return (
    <div className="world">
      <ProjectCard id={selected} say={say} actions={actions} mainRef={mainRef} travel={travel} />
      <div className="frame">
        <div className="map" role="group" aria-label={say(text.mapLabel)} onKeyDown={onKey}>
          <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            {edges.map(({ a, b, kind }) => {
              const [p, q] = [nodes.get(a)!, nodes.get(b)!]
              return <path key={`${a}-${b}`} d={`M${p.x} ${p.y}Q${bend(p, q, kind, width, height)} ${q.x} ${q.y}`} data-family={q.family} className={`${kind} ${selected === a || selected === b ? 'lit' : ''} ${onTrail(a, b) ? 'trail' : ''}`} />
            })}
          </svg>
          {[...nodes.values()].map(n => {
            const s = snap.games[n.id]
            const ready = s?.installed && !s.installed.missing
            return (
              <button key={n.id} type="button" data-family={n.family} aria-pressed={selected === n.id} tabIndex={selected === n.id ? 0 : -1}
                className={`node ${n.kind} ${near.has(n.id) ? 'near' : ''} ${ready ? 'ready' : ''}`} style={{ left: `${(n.x / width) * 100}%`, top: `${(n.y / height) * 100}%` }}
                ref={el => { if (el) buttons.current.set(n.id, el); else buttons.current.delete(n.id) }} onClick={() => travel(n.id)} onDoubleClick={() => mainRef.current?.click()}>
                {n.kind === 'game' ? <img src={`./games/${n.id}-thumb.webp`} alt="" /> : n.kind === 'project' && <i aria-hidden="true" />}
                <span>{labelOf(n)}</span>
              </button>
            )
          })}
          <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="over"><g ref={token}><circle r="10" /></g></svg>
        </div>
        <p className="hint">{say(text.mapHint)}</p>
      </div>
    </div>
  )
}

function ProjectCard({ id, say, actions, mainRef, travel }: { id: string; say: Say; actions: (g: Game, ref: RefObject<HTMLButtonElement | null>) => ReactNode; mainRef: RefObject<HTMLButtonElement | null>; travel: (id: string) => void }) {
  const [copied, setCopied] = useState('')
  const family = families.find(f => f.id === familyOf.get(id))!
  const project = projects.find(p => p.id === id)
  const item = items.find(g => g.id === id)
  const links = bridges.filter(b => b.from === id || b.to === id)
  const command = commandFor(id)
  const repo = project?.repoUrl?.split('/').at(-1) ?? item?.repo ?? (id === 'neo' ? 'neo' : undefined)
  useEffect(() => { if (!item) mainRef.current = null }, [item, mainRef])
  return (
    <section className="card" data-family={family.id} aria-live="polite">
      <h2>{item?.title ?? project?.title ?? say(family.name)}</h2>
      <p>{item ? say(item.line) : project ? say(project.description) : say(family.blurb)}</p>
      {links.map(b => (
        <p key={b.from + b.to} className="link">
          {b.from === id && `${say(b.how)} `}
          <button onClick={() => travel(b.from === id ? b.to : b.from)}>{nameOf(b.from === id ? b.to : b.from)}</button>
          {b.to === id && ` ${say(b.how)} ${nameOf(id)}`}
        </p>
      ))}
      {item && actions(item, mainRef)}
      {!item && command && (
        <div className="command">
          <p>{say(text.command)}</p>
          <code>{command.install}</code>
          <button className="btn small ghost" onClick={() => void window.nodo.copy(command.install).then(() => setCopied(id))}>{say(copied === id ? text.copied : text.copy)}</button>
        </div>
      )}
      {repo ? <button className="quiet code" onClick={() => void window.nodo.openPage(repo)}>{say(text.code)}</button> : project && <p className="private">{say(text.private)}</p>}
    </section>
  )
}
