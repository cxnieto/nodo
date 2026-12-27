import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { unpack } from './archive'
import { download, sha256, type Fetch } from './download'
import { Failure } from './failure'

/** uv brings its own Python, so nothing has to be installed before. */
const UV = 'https://api.github.com/repos/astral-sh/uv/releases/latest'

export async function getUv(fetch: Fetch, tools: string, signal: AbortSignal) {
  const exe = path.join(tools, 'uv', 'uv.exe')
  if (fs.existsSync(exe)) return exe
  const res = await fetch(UV, { signal }).catch(() => { throw new Failure('offline') })
  if (!res.ok) throw new Failure(res.status === 403 ? 'limit' : 'offline')
  const asset = (await res.json()).assets?.find((a: { name: string }) => a.name === 'uv-x86_64-pc-windows-msvc.zip')
  const digest = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? '')?.[1]
  if (!digest) throw new Failure('missing')
  const file = path.join(tools, 'uv.zip')
  await fs.promises.mkdir(tools, { recursive: true })
  await fs.promises.rm(file, { force: true })
  await download(fetch, asset.browser_download_url, file, asset.size, () => {}, signal)
  if ((await sha256(file, signal)) !== digest) throw new Failure('damaged')
  await unpack(file, path.join(tools, 'uv'), () => {}, signal)
  await fs.promises.rm(file, { force: true })
  if (!fs.existsSync(exe)) throw new Failure('noexe')
  return exe
}

async function folderSize(at: string): Promise<number> {
  let size = 0
  for (const e of await fs.promises.readdir(at, { withFileTypes: true, recursive: true }).catch(() => []))
    if (e.isFile()) size += (await fs.promises.stat(path.join(e.parentPath, e.name)).catch(() => null))?.size ?? 0
  return size
}

/** Everything goes inside the folder of Nodo: the app, its Python and what was downloaded. */
export async function installTool(uv: string, url: string, home: string, tools: string, name: string, signal: AbortSignal) {
  const bin = path.join(home, 'bin')
  const env = { ...process.env, UV_TOOL_DIR: path.join(home, 'tools'), UV_TOOL_BIN_DIR: bin, UV_PYTHON_INSTALL_DIR: path.join(tools, 'python'), UV_CACHE_DIR: path.join(tools, 'cache'), UV_NO_CONFIG: '1' }
  await new Promise<void>((ok, no) => {
    const child = spawn(uv, ['tool', 'install', '--force', '--no-progress', url], { env, signal, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let said = ''
    child.stderr.on('data', d => { said = (said + d).slice(-4000) })
    child.once('error', no)
    child.once('exit', code => (code === 0 ? ok() : no(new Failure(/connect|dns|network|timed out|Failed to (fetch|download)/i.test(said) ? 'offline' : 'unknown'))))
  })
  const exe = path.join(bin, process.platform === 'win32' ? `${name}.exe` : name)
  if (!fs.existsSync(exe)) throw new Failure('noexe')
  return { exe, size: await folderSize(home) }
}
