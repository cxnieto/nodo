import { useEffect, useRef } from 'react'

export type Press = 'left' | 'right' | 'up' | 'down' | 'ok' | 'back' | 'menu'

const buttons: Record<number, Press> = { 0: 'ok', 1: 'back', 9: 'menu', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }

/** Reads any controller while the window has the focus. Holding a direction repeats it. */
export function usePad(onPress: (p: Press) => void) {
  const handler = useRef(onPress)
  useEffect(() => { handler.current = onPress })
  useEffect(() => {
    const until = new Map<Press, number>()
    let frame = 0
    const read = (now: number) => {
      const down = new Set<Press>()
      if (document.hasFocus()) for (const pad of navigator.getGamepads()) {
        if (!pad) continue
        pad.buttons.forEach((b, i) => { if (b.pressed && buttons[i]) down.add(buttons[i]) })
        const [x = 0, y = 0] = pad.axes
        if (Math.abs(x) > 0.6) down.add(x < 0 ? 'left' : 'right')
        if (Math.abs(y) > 0.6) down.add(y < 0 ? 'up' : 'down')
      }
      for (const p of down) {
        const next = until.get(p)
        if (next === undefined || (now > next && p !== 'ok' && p !== 'back' && p !== 'menu')) {
          until.set(p, now + (next === undefined ? 420 : 130))
          handler.current(p)
        }
      }
      for (const p of until.keys()) if (!down.has(p)) until.delete(p)
      frame = requestAnimationFrame(read)
    }
    frame = requestAnimationFrame(read)
    return () => cancelAnimationFrame(frame)
  }, [])
}
