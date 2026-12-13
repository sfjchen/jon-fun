/**
 * Ports the per-puzzle rules dailyorbs.com ships with each new puzzle into src/components/daily/orbs-puzzles.css.
 * Without its rules a new puzzle falls back to the generic layout, which overflows a phone screen (Law & Order II's 3
 * stacked category buttons pushed its row names off screen on 2026-12-13). Rules for puzzles the file already has are
 * left alone, so hand-tuned rules stay. originals-watch fails the daily capture run while any puzzle is missing.
 *
 * Usage: node scripts/port-orbs-css.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import postcss from 'postcss'

const FILE = 'src/components/daily/orbs-puzzles.css'
const get = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error(`${url} HTTP ${res.status}`)
  return res.text()
}

const html = await get('https://dailyorbs.com/')
const sheets = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map((m) => m[1])
const upstream = (await Promise.all(sheets.map((s) => get(new URL(s, 'https://dailyorbs.com/').href)))).join('\n')
let css = readFileSync(FILE, 'utf8')
const have = new Set([...css.matchAll(/data-puzzle-id='([\w-]+)'/g)].map((m) => m[1]))

// Groups each missing puzzle's rules in stylesheet order, merging neighbors under the same @media query. Selectors
// take this file's quoting, and the original's div rows become this site's li rows.
const blocks = new Map()
postcss.parse(upstream).walkRules((rule) => {
  const id = rule.selector.match(/data-puzzle-id=['"]?([\w-]+)/)?.[1]
  if (!id || have.has(id)) return
  const sel = rule.selector
    .replace(/data-puzzle-id=['"]?([\w-]+)['"]?\]/g, "data-puzzle-id='$1']")
    .replace(/\.cat-list>div\+div/g, '.cat-list > li + li')
  const text = `${sel} {${rule.nodes.map(String).join(';')}}`
  const media = rule.parent.type === 'atrule' ? `@${rule.parent.name} ${rule.parent.params}` : ''
  const list = blocks.get(id) ?? blocks.set(id, []).get(id)
  if (list.at(-1)?.media === media) list.at(-1).rules.push(text)
  else list.push({ media, rules: [text] })
})

// Inserts each puzzle's rules in the per-puzzle section at its alphabetical place.
for (const [id, list] of [...blocks].sort(([a], [b]) => a.localeCompare(b))) {
  const start = css.indexOf('/* Per-puzzle stylesheet rules')
  const section = css.slice(start, css.indexOf('/* Site extra: previous'))
  const next = [...section.matchAll(/^\S.*?data-puzzle-id='([\w-]+)'/gm)].find((m) => m[1] > id)
  const at = start + (next ? section.lastIndexOf('\n', next.index) + 1 : section.length)
  const text = list.map((b) => (b.media ? `${b.media} {${b.rules.join('\n')}}` : b.rules.join('\n'))).join('\n')
  css = css.slice(0, at) + text + '\n\n' + css.slice(at)
}
writeFileSync(FILE, css)
if (blocks.size) execFileSync('npx', ['prettier', '--write', FILE], { stdio: 'inherit' })
console.log(
  blocks.size ? `Ported ${[...blocks.keys()].join(', ')}` : 'Every dailyorbs.com puzzle already has its rules',
)
