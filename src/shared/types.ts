export type Lang = 'es' | 'en'
export type Text = Record<Lang, string>

/** Codes instead of sentences, so the window can say them in its own language. */
export type Fault = 'offline' | 'limit' | 'missing' | 'space' | 'damaged' | 'unsafe' | 'noexe' | 'running' | 'write' | 'launch' | 'unknown'

export interface Release { version: string; url: string; size: number; sha256: string; notes: string; date: string }

export interface Installed { version: string; exe: string; size: number; at: number; missing?: boolean; home?: string }

export type Job =
  | { step: 'queued' }
  | { step: 'download'; done: number; total: number; speed: number }
  | { step: 'paused'; done: number; total: number }
  | { step: 'verify' }
  | { step: 'unpack'; done: number; total: number }
  | { step: 'prepare' }
  | { step: 'setup' }

export interface GameState { release?: Release; installed?: Installed; job?: Job; running: boolean; fault?: Fault; played: number; lastPlayed?: number }

export interface Settings { lang: Lang; folder: string; autoUpdate: boolean; minimize: boolean }

export interface Snapshot { games: Record<string, GameState>; settings: Settings; checking: boolean; online: boolean; free: number; version: string; windows: boolean }

/** An assistant wants to install something, and only a person can say yes. */
export interface Ask { ask: number; id: string }

export interface Api {
  snapshot(): Promise<Snapshot>
  onChange(listener: (s: Snapshot) => void): () => void
  onFocusGame(listener: (id: string) => void): () => void
  check(): Promise<void>
  install(id: string): Promise<void>
  pause(id: string): Promise<void>
  cancel(id: string): Promise<void>
  uninstall(id: string): Promise<void>
  play(id: string): Promise<void>
  stop(id: string): Promise<void>
  answer(ask: number, yes: boolean): Promise<void>
  onAsk(listener: (a: Ask) => void): () => void
  assistant(): Promise<string>
  copy(text: string): Promise<void>
  openFolder(id?: string): Promise<void>
  openPage(id: string): Promise<void>
  shortcut(id: string): Promise<boolean>
  chooseFolder(): Promise<void>
  set(patch: Partial<Pick<Settings, 'lang' | 'autoUpdate' | 'minimize'>>): Promise<void>
}
