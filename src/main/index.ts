import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, session, shell } from 'electron'
import path from 'node:path'
import { items, type Game } from '../shared/games'
import { serve } from './agent'
import { Library } from './library'

if (process.env.NODO_DATA) app.setPath('userData', process.env.NODO_DATA)
app.setAppUserModelId('com.cxnieto.nodo')

let win: BrowserWindow | null = null
let library: Library

/** `Nodo.exe --play wickwarden` opens a game straight away. Shortcuts use it, and so can other programs. */
const wanted = (argv: string[]) => {
  const id = argv[argv.indexOf('--play') + 1]?.toLowerCase()
  return argv.includes('--play') && items.some(g => g.id === id) ? id : undefined
}

const known = (id: unknown): string => {
  if (typeof id !== 'string' || !items.some(g => g.id === id)) throw new Error('Unknown game')
  return id
}

const asks = new Map<number, (yes: boolean) => void>()
let lastAsk = 0

/** Shows the question in the window and waits a minute. No answer means no. */
function ask(id: string) {
  const n = ++lastAsk
  return new Promise<boolean>(ok => {
    const end = (yes: boolean) => { clearTimeout(timer); asks.delete(n); ok(yes) }
    const timer = setTimeout(() => { end(false); win?.webContents.send('ask', null) }, 60000)
    asks.set(n, end)
    open()
    win?.webContents.send('ask', { ask: n, id })
  })
}

/** The web demos get a window of their own, without access to anything of Nodo. */
function openWeb(g: Game, onClose: () => void) {
  const w = new BrowserWindow({ width: 1200, height: 820, title: g.title, backgroundColor: '#0a0f1e', icon: icon(), webPreferences: { sandbox: true, partition: 'web' } })
  const home = new URL(g.url!)
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(home.href)) e.preventDefault() })
  w.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' } })
  w.on('closed', onClose)
  void w.loadURL(home.href).catch(() => {})
}

const icon = () => path.join(app.getAppPath(), 'resources', 'icon.png')
const bridge = () => (app.isPackaged ? path.join(process.resourcesPath, 'mcp.mjs') : path.join(app.getAppPath(), 'resources', 'mcp.mjs'))

function open(id?: string) {
  if (win?.isMinimized()) win.restore()
  win?.show()
  win?.focus()
  if (!id) return
  win?.webContents.send('focus-game', id)
  library.play(id)
}

const api: Record<string, (...a: unknown[]) => unknown> = {
  snapshot: () => library.snapshot(),
  check: () => library.check(),
  install: id => void library.install(known(id)),
  pause: id => library.pause(known(id)),
  cancel: id => library.cancel(known(id)),
  uninstall: id => library.uninstall(known(id)),
  play: id => library.play(known(id)),
  stop: id => library.stop(known(id)),
  answer: (n, yes) => asks.get(Number(n))?.(yes === true),
  assistant: () => JSON.stringify({ mcpServers: { nodo: { command: process.execPath, args: [bridge(), app.getPath('userData'), process.execPath], env: { ELECTRON_RUN_AS_NODE: '1' } } } }, null, 2),
  copy: text => clipboard.writeText(String(text).slice(0, 4000)),
  openFolder: id => {
    const exe = id === undefined ? undefined : library.exeOf(known(id))
    if (exe) shell.showItemInFolder(exe)
    else void shell.openPath(library.settings.folder)
  },
  openPage: name => { if (typeof name === 'string' && /^[\w.-]+$/.test(name)) return shell.openExternal(`https://github.com/cxnieto/${name}`) },
  shortcut: id => {
    const g = items.find(x => x.id === known(id))!
    const icon = library.exeOf(g.id)
    if (process.platform !== 'win32' || !icon) return false
    return shell.writeShortcutLink(path.join(app.getPath('desktop'), `${g.title}.lnk`), { target: process.execPath, args: `--play ${g.id}`, icon, iconIndex: 0, description: g.title })
  },
  chooseFolder: async () => {
    const r = await dialog.showOpenDialog(win!, { defaultPath: library.settings.folder, properties: ['openDirectory', 'createDirectory'] })
    if (r.filePaths[0]) library.set({ folder: path.basename(r.filePaths[0]) === 'Nodo' ? r.filePaths[0] : path.join(r.filePaths[0], 'Nodo') })
  },
  set: patch => {
    const { lang, autoUpdate, minimize } = patch as Record<string, unknown>
    library.set({ ...((lang === 'es' || lang === 'en') && { lang }), ...(typeof autoUpdate === 'boolean' && { autoUpdate }), ...(typeof minimize === 'boolean' && { minimize }) })
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 780, minWidth: 820, minHeight: 560, show: false, backgroundColor: '#04060d',
    titleBarStyle: 'hidden', titleBarOverlay: process.platform === 'win32' ? { color: '#00000000', symbolColor: '#ffffff', height: 56 } : false,
    icon: icon(),
    webPreferences: { preload: path.join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true }
  })
  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => { win = null; app.quit() })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(path.join(import.meta.dirname, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (_e, argv) => open(wanted(argv)))
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false))
    library = new Library({
      data: app.getPath('userData'),
      folder: process.env.NODO_GAMES ?? path.join(process.env.LOCALAPPDATA ?? app.getPath('home'), 'Nodo Games'),
      lang: app.getLocale().startsWith('es') ? 'es' : 'en',
      version: app.getVersion(),
      api: process.env.NODO_API,
      uv: process.env.NODO_UV,
      openWeb,
      fetch: (url, init) => net.fetch(url, init),
      onChange: s => win?.webContents.send('change', s),
      onStart: () => { if (library.settings.minimize) win?.minimize() },
      onExit: () => { if (library.settings.minimize && !library.busy && win?.isMinimized()) win.restore() }
    })
    ipcMain.handle('api', (e, name: string, ...args: unknown[]) => {
      if (e.senderFrame !== win?.webContents.mainFrame || !Object.hasOwn(api, name)) throw new Error('Not allowed')
      return api[name](...args)
    })
    createWindow()
    const stopServing = serve(library, app.getPath('userData'), process.execPath, bridge(), ask)
    app.on('will-quit', () => { stopServing(); library.stopServers() })
    void library.check()
    const id = wanted(process.argv)
    if (id) win?.webContents.once('did-finish-load', () => open(id))
  })
}
