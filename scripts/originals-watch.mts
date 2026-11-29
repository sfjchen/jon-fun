/**
 * Watches the originals whose judging runs outside our reach for a change, so our copies can follow.
 *
 * Usage: npx tsx scripts/originals-watch.mts
 *
 * Saves 1 snapshot a day in $ORIGINALS_WATCH or ~/dev/logs/originals-watch/<day>.json and prints what differs
 * from the snapshot before it, exiting with 2 on any difference. Kabloom, Orbs, Headcount and Anthropeum judge in
 * the page's script, so the snapshot holds their script file names (a new name is a new build, to be read for a
 * judging change). Chainle scores on its server, so the snapshot holds its points for fixed guesses. Krillion has
 * its own probes in `krillion-probes.mts`.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const DIR = process.env.ORIGINALS_WATCH ?? path.join(homedir(), 'dev/logs/originals-watch')
const PAGES = {
  kabloom: 'https://kabloom.io/play/daily',
  orbs: 'https://dailyorbs.com/',
  headcount: 'https://headcountgame.com/',
  anthropeum: 'https://anthropeum.com/',
  chainle: 'https://chainle.io/',
}
const PAIR = { anchors: ['fence', 'fighter'], answers: [{ word: 'cage', points: 1000 }], accepted: [] }
const get = (url: string) =>
  fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) })
const snap: Record<string, string> = {}
for (const [game, url] of Object.entries(PAGES)) {
  const html = await (await get(url)).text()
  snap[`${game} scripts`] = [...new Set(html.match(/\/assets\/[\w.-]+\.js/g))].sort().join(' ') || 'none found'
}
for (const guess of ['ring', 'gate', 'boxer', 'wire', 'banana']) {
  const r = await get(`https://chainle.io/api/score?guess=${guess}&pair=${encodeURIComponent(JSON.stringify(PAIR))}`)
  snap[`chainle points ${guess}`] = r.ok ? String(((await r.json()) as { points: number }).points) : `error ${r.status}`
}
mkdirSync(DIR, { recursive: true })
const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
// Compares with the newest snapshot, today's included, so a second run on 1 day still reports a change.
const before = readdirSync(DIR)
  .filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f) && f <= `${day}.json`)
  .sort()
  .at(-1)
const old: Record<string, string> = before ? JSON.parse(readFileSync(path.join(DIR, before), 'utf8')) : {}
writeFileSync(path.join(DIR, `${day}.json`), JSON.stringify(snap, null, 1))
const changed = Object.keys(snap).filter((k) => before && old[k] !== snap[k])
for (const k of changed) console.log(`CHANGED ${k}\n  was ${old[k]}\n  now ${snap[k]}`)
if (!changed.length) console.log(before ? `no change since ${before.slice(0, 10)}` : `first snapshot saved for ${day}`)
process.exitCode = changed.length ? 2 : 0
