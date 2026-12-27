import type { Fault } from '../shared/types'

export class Failure extends Error {
  constructor(readonly fault: Fault) { super(fault) }
}

export function faultOf(e: unknown): Fault {
  if (e instanceof Failure) return e.fault
  const code = (e as NodeJS.ErrnoException)?.code
  if (code === 'ENOSPC') return 'space'
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS' || code === 'EBUSY') return 'write'
  return 'unknown'
}
