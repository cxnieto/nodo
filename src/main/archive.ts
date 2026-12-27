import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { open, type Entry, type ZipFile } from 'yauzl'
import { Failure } from './failure'

const openZip = (file: string) =>
  new Promise<ZipFile>((ok, no) => open(file, { lazyEntries: true, autoClose: true }, (e, zip) => (e ? no(e) : ok(zip))))

/** yauzl already checks the names; this only tells a trick from a broken file. */
const reason = (e: Error) => new Failure(/absolute|relative|invalid char/i.test(e.message) ? 'unsafe' : 'damaged')

/** Unpacks inside `into` only. An entry that points outside, or that is a link, stops everything. */
export async function unpack(file: string, into: string, onProgress: (done: number, total: number) => void, signal: AbortSignal) {
  const root = path.resolve(into)
  const zip = await openZip(file).catch(() => { throw new Failure('damaged') })
  let count = 0
  await new Promise<void>((ok, no) => {
    const fail = (e: unknown) => { zip.close(); no(e) }
    zip.on('error', (e: Error) => fail(reason(e)))
    zip.on('end', () => ok())
    zip.on('entry', (entry: Entry) => {
      const write = async () => {
        signal.throwIfAborted()
        const target = path.resolve(root, entry.fileName)
        const isLink = ((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000
        if (isLink || (target !== root && !target.startsWith(root + path.sep))) throw new Failure('unsafe')
        if (entry.fileName.endsWith('/')) await fs.promises.mkdir(target, { recursive: true })
        else {
          await fs.promises.mkdir(path.dirname(target), { recursive: true })
          const from = await new Promise<NodeJS.ReadableStream>((yes, bad) => zip.openReadStream(entry, (e, s) => (e ? bad(new Failure('damaged')) : yes(s))))
          await pipeline(from, fs.createWriteStream(target), { signal })
        }
        onProgress(++count, zip.entryCount)
        zip.readEntry()
      }
      write().catch(fail)
    })
    zip.readEntry()
  })
}

/** The size once unpacked, to know if it fits before starting. */
export async function unpackedSize(file: string) {
  const zip = await openZip(file).catch(() => { throw new Failure('damaged') })
  return new Promise<number>((ok, no) => {
    let size = 0
    zip.on('entry', (e: Entry) => { size += e.uncompressedSize; zip.readEntry() })
    zip.on('end', () => ok(size))
    zip.on('error', (e: Error) => no(reason(e)))
    zip.readEntry()
  })
}

/** Unity puts the game at the top or one folder down, next to its crash handler. */
export async function findExe(folder: string, title: string) {
  const look = async (at: string, depth: number): Promise<string[]> => {
    const found: string[] = []
    for (const e of await fs.promises.readdir(at, { withFileTypes: true })) {
      const full = path.join(at, e.name)
      if (e.isDirectory()) { if (depth > 0) found.push(...(await look(full, depth - 1))) }
      else if (/\.exe$/i.test(e.name) && !/^UnityCrashHandler/i.test(e.name)) found.push(full)
    }
    return found
  }
  const all = await look(folder, 1)
  const exe = all.find(f => path.basename(f).toLowerCase() === `${title.toLowerCase()}.exe`) ?? all[0]
  if (!exe) throw new Failure('noexe')
  return exe
}
