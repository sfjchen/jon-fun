/**
 * Watches all ported publisher games for script, stylesheet, CSS rule-block, JS rule-token, data-shape and
 * scoring-probe changes, and validates captured publisher-edition/v1 files against their schemas.
 *
 * Usage:
 *   npx tsx scripts/originals-watch.mts [--archive-dir DIR] [--validate-dir DIR] [--no-fail-on-change]
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import {
  describeDataShape,
  diffWatchSnapshots,
  extractAssets,
  extractCssRuleNames,
  extractScriptTokens,
  missingOrbsPuzzleCss,
  validateCapturedDirectory,
  WATCH_GAMES,
  type GameWatchEntry,
  type WatchSnapshot,
} from '../src/lib/originals-watch'

const args = process.argv.slice(2)
function flagValue(name: string): string | undefined {
  const idx = args.indexOf(name)
  return idx >= 0 ? args[idx + 1] : undefined
}

const archiveDir = flagValue('--archive-dir')
const validateDir = flagValue('--validate-dir')
const failOnChange = !args.includes('--no-fail-on-change')
const outDir = archiveDir ?? process.env.ORIGINALS_WATCH ?? path.join(homedir(), 'dev/logs/originals-watch')

const PAIR = { anchors: ['fence', 'fighter'], answers: [{ word: 'cage', points: 1000 }], accepted: [] }
const get = (url: string) =>
  fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) })

const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })

// 1. Validates captured editions if --validate-dir is given. A failure exits 1 after the watch has run and saved.
let formatFailed = false
if (validateDir) {
  const { checked, failures } = validateCapturedDirectory(validateDir)
  console.log(`Validated ${checked} captured edition(s) in ${validateDir}`)
  for (const f of failures) console.error(`FORMAT CHECK FAILED ${f.file}: ${f.error}`)
  formatFailed = failures.length > 0
}

// Orbs puzzles that dailyorbs.com styles and orbs-puzzles.css lacks. Any one fails the run, so it is ported that day.
let orbsCssMissing: string[] = []

// 2. Capture today's scripts, stylesheets, rule blocks, script tokens, and data shapes (1 request at a time).
const games: Record<string, GameWatchEntry> = {}
for (const [game, url] of Object.entries(WATCH_GAMES)) {
  try {
    const res = await get(url)
    if (!res.ok) {
      console.warn(`WARN ${game} page HTTP ${res.status}`)
      continue
    }
    const html = await res.text()
    const { scripts, stylesheets } = extractAssets(html, url)

    const cssRules: Record<string, string[]> = {}
    for (const cssPath of stylesheets.slice(0, 6)) {
      try {
        const cssRes = await get(new URL(cssPath, url).href)
        if (!cssRes.ok) continue
        const css = await cssRes.text()
        cssRules[cssPath] = extractCssRuleNames(css)
        if (game === 'orbs' && css.includes('data-puzzle-id'))
          orbsCssMissing = missingOrbsPuzzleCss(css, readFileSync('src/components/daily/orbs-puzzles.css', 'utf8'))
      } catch {
        // Ignore transient single-asset fetch errors.
      }
    }

    const scriptTokens: Record<string, string[]> = {}
    for (const jsPath of scripts.filter((s) => !/vendor|chunk-vendors|polyfill/i.test(s)).slice(0, 6)) {
      try {
        const jsRes = await get(new URL(jsPath, url).href)
        if (jsRes.ok) scriptTokens[jsPath] = extractScriptTokens(await jsRes.text())
      } catch {
        // Ignore transient single-asset fetch errors.
      }
    }

    let dataShape: string[] | undefined
    if (validateDir) {
      const editionPath = path.join(validateDir, game, `${day}.json`)
      if (existsSync(editionPath)) {
        dataShape = describeDataShape(JSON.parse(readFileSync(editionPath, 'utf8')))
      }
    }

    games[game] = { scripts, stylesheets, cssRules, scriptTokens, ...(dataShape ? { dataShape } : {}) }
  } catch (err) {
    console.warn(`WARN ${game} watch error: ${err instanceof Error ? err.message : String(err)}`)
  }
}

const probes: Record<string, string> = {}
for (const guess of ['ring', 'gate', 'boxer', 'wire', 'banana']) {
  try {
    const r = await get(`https://chainle.io/api/score?guess=${guess}&pair=${encodeURIComponent(JSON.stringify(PAIR))}`)
    probes[`chainle points ${guess}`] = r.ok
      ? String(((await r.json()) as { points: number }).points)
      : `error ${r.status}`
  } catch (err) {
    probes[`chainle points ${guess}`] = `error ${err instanceof Error ? err.message : String(err)}`
  }
}

const snap: WatchSnapshot = { day, games, probes }

mkdirSync(outDir, { recursive: true })
const before = readdirSync(outDir)
  .filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f) && f <= `${day}.json`)
  .sort()
  .at(-1)

// A snapshot saved before 2026-11-30 holds only script names and probes, so it counts as no snapshot.
const read: Partial<WatchSnapshot> | null = before ? JSON.parse(readFileSync(path.join(outDir, before), 'utf8')) : null
const prev = read?.games && read.probes ? (read as WatchSnapshot) : null
writeFileSync(path.join(outDir, `${day}.json`), JSON.stringify(snap, null, 1))

const diffs = prev ? diffWatchSnapshots(prev, snap) : []
if (!prev) console.log(`first snapshot saved for ${day} (${Object.keys(games).length} games)`)
else if (!diffs.length) console.log(`no change since ${before!.slice(0, 10)} (${Object.keys(games).length} games)`)
for (const d of diffs) {
  console.log(`CHANGED ${d.scope} [${d.kind}]${d.file ? ` (${d.file})` : ''}`)
  if (d.added.length)
    console.log(`  + ${d.added.slice(0, 20).join(', ')}${d.added.length > 20 ? ` (+${d.added.length - 20} more)` : ''}`)
  if (d.removed.length)
    console.log(
      `  - ${d.removed.slice(0, 20).join(', ')}${d.removed.length > 20 ? ` (-${d.removed.length - 20} more)` : ''}`,
    )
}

if (orbsCssMissing.length)
  console.log(`ORBS PUZZLE CSS MISSING, run node scripts/port-orbs-css.mjs: ${orbsCssMissing.join(', ')}`)
process.exitCode = formatFailed || orbsCssMissing.length ? 1 : failOnChange && diffs.length ? 2 : 0
