// Copies the texts and the map of the portfolio, so both always say the same.
// Usage: node tools/sync-portfolio.mjs ../portafolio
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const from = join(process.argv[2] ?? '../portafolio', 'src/data')
const to = 'src/shared'
const between = (text, start, end) => {
  const a = text.indexOf(start), b = text.indexOf(end, a)
  if (a < 0 || b < 0) throw new Error(`Not found: ${start}`)
  return text.slice(a, b + end.length)
}

const content = readFileSync(join(from, 'content.ts'), 'utf8')
const list = between(content, 'export const projects: Project[] = [', '\n];')
  .replace(/\n {2}\{\n {4}id: "nodo",[\s\S]*?\n {2}\},/, '')
  .replace(/`\$\{GITHUB_PROFILE\}([^`]*)`/g, '"https://github.com/cxnieto$1"')
  .replace(/demoUrl: "\//g, 'demoUrl: "https://christian-nieto.vercel.app/')
const projects = readFileSync(join(to, 'projects.ts'), 'utf8')
writeFileSync(join(to, 'projects.ts'), projects.replace(between(projects, 'export const projects: Project[] = [', '\n];'), () => list))

// The launcher is not in its own map, and it only knows the games that it installs.
const map = readFileSync(join(from, 'worldMap.ts'), 'utf8')
const old = readFileSync(join(to, 'worldMap.ts'), 'utf8')
const arcade = text => between(text, '    id: "arcade",', '\n  },')
writeFileSync(join(to, 'worldMap.ts'), map
  .replace(/^import type \{ L \}.*$/m, 'import type { Text } from "./types";')
  .replace(/\bL\b(?=;| \}\[\])/g, 'Text')
  .replace(arcade(map), () => arcade(old))
  .replace(/^ {2}\{ from: "nodo".*\n/m, ''))
