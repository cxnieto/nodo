import type { ReactNode } from 'react'
import { groups, type Game } from '../../shared/games'
import type { Snapshot } from '../../shared/types'
import type { Say } from './App'
import { text } from './text'

/** Programs are tools, not games: they show what they are for, and nothing plays behind them. */
export function Programs({ snap, say, at, choose, actions }: { snap: Snapshot; say: Say; at: string; choose: (id: string) => void; actions: (g: Game) => ReactNode }) {
  return (
    <main className="programs">
      {!snap.online && !snap.checking && <p className="offline" role="status">{say(text.offlineApps)}</p>}
      {groups.map(({ name, line, list }) => (
        <section key={name.en}>
          <h2>{say(name)}</h2>
          <p>{say(line)}</p>
          <ul>
            {list.map(g => (
              <li key={g.id} data-id={g.id} className={at === g.id ? 'at' : ''} tabIndex={-1} onFocus={() => at !== g.id && choose(g.id)} onPointerDown={() => choose(g.id)}>
                <img src={`./games/${g.id}-1.webp`} alt="" />
                <div>
                  <h3>{g.title}</h3>
                  <p className="tag">{say(g.tags)}</p>
                  <p className="line">{say(g.line)}</p>
                  {actions(g)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}
