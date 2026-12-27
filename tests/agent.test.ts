import { expect, test } from 'vitest'
import { findItem } from '../src/main/agent'

test.each([['Wickwarden', 'wickwarden'], ['wick warden', 'wickwarden'], ['clowbonk', 'clawbonk'], ['Grid flare', 'gridflare'], ['moon fletch', 'moonfletch'], ['spin wake', 'spinwake'], ['bumasaur', 'boomasaur'], ['study tutor', 'study-tutor'], ['agente arena', 'agent-arena'], ['émber wisp', 'emberwisp']])('%s is %s', (said, id) => {
  expect(findItem(said)?.id).toBe(id)
})

test.each(['chrome', 'spotify', 'el navegador', 'calculadora', '', 'a', 'warden', 'moon', 'steam', 'fortnite', 'word', 'terminal'])('%s is nothing of Nodo', said => {
  expect(findItem(said)).toBeUndefined()
})
