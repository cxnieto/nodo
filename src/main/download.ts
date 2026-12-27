import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { Failure } from './failure'

export type Fetch = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<Response>

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((ok, no) => {
    const t = setTimeout(ok, ms)
    signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason) }, { once: true })
  })

const sizeOf = async (file: string) => (await fs.promises.stat(file).catch(() => null))?.size ?? 0

/** Downloads to `file`, carrying on from what is already there. Retries when the connection drops. */
export async function download(fetch: Fetch, url: string, file: string, total: number, onProgress: (done: number) => void, signal: AbortSignal, retryMs = 1000) {
  for (let miss = 0; ; ) {
    let done = await sizeOf(file)
    if (done === total) return
    if (done > total) { await fs.promises.rm(file, { force: true }); done = 0 }
    const start = done
    try {
      const res = await fetch(url, { headers: done ? { Range: `bytes=${done}-` } : {}, signal })
      if (res.status === 404) throw new Failure('missing')
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
      if (res.status !== 206) done = 0
      const out = await fs.promises.open(file, done ? 'a' : 'w')
      try {
        for await (const chunk of res.body) {
          await out.write(chunk)
          onProgress((done += chunk.length))
        }
      } finally { await out.close() }
      if (done >= total) return
      throw new Error('cut off')
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof Failure || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
      miss = done > start ? 1 : miss + 1
      if (miss > 4) throw new Failure('offline')
      await wait(retryMs * 2 ** (miss - 1), signal)
    }
  }
}

export async function sha256(file: string, signal: AbortSignal) {
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(file, { signal, highWaterMark: 1 << 20 })) hash.update(chunk)
  return hash.digest('hex')
}
