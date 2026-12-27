import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

const listen = (channel: string) => (listener: (value: any) => void) => {
  const on = (_e: unknown, value: unknown) => listener(value)
  ipcRenderer.on(channel, on)
  return () => void ipcRenderer.off(channel, on)
}

const calls = ['snapshot', 'check', 'install', 'pause', 'cancel', 'uninstall', 'play', 'stop', 'answer', 'assistant', 'copy', 'openFolder', 'openPage', 'shortcut', 'chooseFolder', 'set'] as const

contextBridge.exposeInMainWorld('nodo', {
  ...Object.fromEntries(calls.map(name => [name, (...args: unknown[]) => ipcRenderer.invoke('api', name, ...args)])),
  onChange: listen('change'),
  onAsk: listen('ask'),
  onFocusGame: listen('focus-game')
} as unknown as Api)
