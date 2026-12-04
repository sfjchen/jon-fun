/**
 * Replays Travle country-to-country route guesses against the publisher's adjacency graph. The route search, guess
 * marks, guess limit and share text follow travle.earth's own bundle (_app/immutable/chunks/DeeQRfRl.js: classes `Fn`
 * graph and `is` game rules, `Te` marks), checked on random inputs in tests/travle.test.ts.
 */

import countries from '../../data/travle/countries.json'
import countryAliases from '../../data/travle/country-aliases.json'
import type { TravleEdition } from './publisher-editions/formats'

export const TRAVLE_RUN_PREFIX = 'travle:v1'
export const TRAVLE_MAX_SCORE = 9

export type TravleMark = 'perfect' | 'near' | 'good' | 'poor'
export type TravleAttempt = { code: string; name: string; mark: TravleMark }
export type TravleRoute = Pick<TravleEdition, 'start' | 'target' | 'distance' | 'adjacency'> & {
  avoid?: string[] | undefined
}

const COUNTRY_NAMES: Record<string, string> = countries
const COUNTRY_ALIASES: Record<string, readonly string[]> = countryAliases
// Continent entries of the publisher's country list. They are not regions, so they are never guessable.
const CONTINENTS = new Set(['AAA', 'ABB', 'EEE', 'FFF', 'NNN', 'SRR', 'UUU'])
const MARK_EMOJI: Record<TravleMark, string> = { perfect: '✅', near: '🟩', good: '🟧', poor: '🟥' }

/** Normalizes a country name like travle.earth's guess box (`M`: NFD, strip combining marks and non-alphanumeric). */
export function normalizeTravleName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()
}

const NAME_TO_CODES = new Map<string, string[]>()
for (const [code, name] of Object.entries(COUNTRY_NAMES)) {
  if (CONTINENTS.has(code)) continue
  for (const label of [name, ...(COUNTRY_ALIASES[code] ?? [])]) {
    const key = normalizeTravleName(label)
    if (!key) continue
    const list = NAME_TO_CODES.get(key)
    if (!list) NAME_TO_CODES.set(key, [code])
    else if (!list.includes(code)) list.push(code)
  }
}

/** Returns the publisher's translated country names for a Travle territory code. */
export function travleCountryAliases(code: string): readonly string[] {
  return COUNTRY_ALIASES[code] ?? []
}

/**
 * Resolves a 3-letter territory code or an English/translated country name (case- and accent-insensitive) to its
 * canonical Travle territory code, or `null` when unknown or outside `validCodes`.
 */
export function resolveTravleCountry(raw: string, validCodes?: ReadonlySet<string>): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const upper = trimmed.toUpperCase()
  if (!CONTINENTS.has(upper) && upper in COUNTRY_NAMES) {
    return !validCodes || validCodes.has(upper) ? upper : null
  }
  const matches = NAME_TO_CODES.get(normalizeTravleName(trimmed))
  if (!matches) return null
  if (!validCodes) return matches[0] ?? null
  return matches.find((code) => validCodes.has(code)) ?? null
}

/** Filters unguessed Travle countries matching `query` across English and translated names without accents. */
export function matchingTravleCountries<T extends { code: string; name: string }>(
  countriesList: readonly T[],
  query: string,
  guessedCodes: ReadonlySet<string>,
  limit = 8,
): T[] {
  const needle = normalizeTravleName(query)
  if (!needle) return []
  const starts: T[] = []
  const contains: T[] = []
  for (const country of countriesList) {
    if (guessedCodes.has(country.code)) continue
    const names = [country.name, ...travleCountryAliases(country.code)].map(normalizeTravleName)
    if (names.some((hay) => hay.startsWith(needle))) starts.push(country)
    else if (names.some((hay) => hay.includes(needle))) contains.push(country)
  }
  return [...starts, ...contains].slice(0, limit)
}

type Graph = { adj: Map<string, string[]>; pieces: Map<string, string[]>; disjoint: Set<string> }

/** Returns the browser storage key for one day's Travle run. */
export function travleRunKey(day: string): string {
  return `${TRAVLE_RUN_PREFIX}:${day}:${day}`
}

/** Returns the display name for a Travle territory code. */
export function travleCountryName(code: string): string {
  return COUNTRY_NAMES[code] ?? code
}

/** Returns the country code of a graph piece (for example `AGO#2` -> `AGO`). */
function nodeCode(node: string): string {
  return node.split('#')[0]!
}

/** Returns the shortest route's intermediate country count (the publisher's route length minus 1). */
export function travleMinGuesses(distance: number): number {
  return distance - 1
}

/** Returns the guess limit (the publisher's `possibleGuesses` for the default mode) for a route. */
export function travleMaxGuesses(distance: number): number {
  const min = travleMinGuesses(distance)
  return min + (min <= 3 ? 4 : min <= 6 ? 5 : min <= 9 ? 6 : min <= 12 ? 7 : 8)
}

/** Lists all guessable territory codes: every region except the continents, the route ends and avoided countries. */
export function travleValidCodes(puzzle: Pick<TravleRoute, 'start' | 'target' | 'avoid'>): string[] {
  const skip = new Set([puzzle.start, puzzle.target, ...(puzzle.avoid ?? [])])
  return Object.keys(COUNTRY_NAMES)
    .filter((code) => !CONTINENTS.has(code) && !skip.has(code))
    .sort((a, b) => travleCountryName(a).localeCompare(travleCountryName(b)))
}

/** Builds the piece graph like the publisher's `fromRegionIDs`, then drops the avoided countries. */
function buildGraph(puzzle: TravleRoute): Graph {
  const vals = new Set(Object.values(puzzle.adjacency).flat())
  const adj = new Map<string, string[]>()
  const all = new Set(
    Object.keys(COUNTRY_NAMES)
      .filter((c) => !CONTINENTS.has(c))
      .map((c) => `${c}#1`),
  )
  for (const [k, v] of Object.entries(puzzle.adjacency)) {
    if (!vals.has(k)) continue
    adj.set(k, [...v])
    all.add(k)
  }
  const pieces = new Map<string, string[]>()
  for (const p of all) pieces.set(nodeCode(p), [...(pieces.get(nodeCode(p)) ?? []), p])
  const disjoint = new Set<string>()
  for (const [code, ps] of pieces) if (ps.filter((p) => adj.get(p)?.length).length > 1) disjoint.add(code)
  for (const code of puzzle.avoid ?? []) {
    for (const p of pieces.get(code) ?? []) {
      for (const n of adj.get(p) ?? [])
        adj.set(
          n,
          (adj.get(n) ?? []).filter((x) => x !== p),
        )
      adj.delete(p)
    }
  }
  return { adj, pieces, disjoint }
}

/**
 * Returns how many countries a route from `start` to `target` still needs, not counting `free` ones (the publisher's
 * `minimumGuessesToJoin`: its queue search with free moves through free or already crossed countries), or NaN when no
 * route exists.
 */
function joinCost(g: Graph, start: string, target: string, free: ReadonlySet<string>): number {
  const key = (p: string, k: string[]) => JSON.stringify([p, k])
  const parent = new Map<string, [string, string[]]>()
  const seen = new Set<string>()
  const queue: [string, string[], string[]][] = (g.pieces.get(start) ?? []).map((p) => [p, [], []])
  let hit: [string, string[]] | undefined
  while (queue.length > 0) {
    const [m, i, used] = queue.shift()!
    const w: [string, string[]] = [m, i]
    if (seen.has(key(m, i))) continue
    seen.add(key(m, i))
    const code = nodeCode(m)
    if (code === target) {
      hit = w
      break
    }
    const nextUsed = [...used]
    const k = [...i]
    if (g.disjoint.has(code)) {
      if (used.includes(m)) continue
      nextUsed.push(m)
      if (!k.includes(code)) k.push(code)
    }
    for (const o of g.adj.get(m) ?? []) {
      if (nextUsed.includes(o) || seen.has(key(o, k))) continue
      if (!parent.has(key(o, k))) parent.set(key(o, k), w)
      const entry: [string, string[], string[]] = [o, k, nextUsed]
      if (free.has(nodeCode(o)) || k.includes(nodeCode(o))) queue.unshift(entry)
      else queue.push(entry)
    }
  }
  const path: string[] = []
  for (let u = hit; u; u = parent.get(key(u[0], u[1]))) path.push(u[0])
  path.reverse()
  if (path.length === 0 || nodeCode(path[0]!) !== start) return NaN
  const countriesOnPath = [...new Set(path.map(nodeCode))]
  return countriesOnPath.filter((c) => !free.has(c)).length
}

/**
 * Replays partial or finished Travle country-code guesses against a dated route. Returns attempts with the
 * publisher's marks (perfect: shortens the route and joins the start, near: shortens it, good: keeps it within 1,
 * poor: otherwise), solved state, extra guesses over the shortest route, the countries still missing, whether every
 * guess joined the start, and the score (`TRAVLE_MAX_SCORE - extra` on a win, `0` on a loss), or an error message.
 */
export function travleProgress(
  puzzle: TravleRoute,
  guesses: readonly string[],
):
  | { score: number; solved: boolean; extra: number; remaining: number; perfect: boolean; attempts: TravleAttempt[] }
  | string {
  const minGuesses = travleMinGuesses(puzzle.distance)
  const maxGuesses = travleMaxGuesses(puzzle.distance)
  if (guesses.length > maxGuesses) return `Travle needs 1 to ${maxGuesses} guesses`
  const g = buildGraph(puzzle)
  const valid = new Set(travleValidCodes(puzzle))
  const free = new Set([puzzle.start, puzzle.target])
  const attempts: TravleAttempt[] = []
  let solved = false
  let perfect = true
  let remaining = joinCost(g, puzzle.start, puzzle.target, free)
  for (const [i, raw] of guesses.entries()) {
    if (solved) return 'Travle cannot accept guesses after solving'
    const code = resolveTravleCountry(raw, valid)
    if (!code) return `Unknown Travle country: ${raw}`
    if (free.has(code)) return `Duplicate Travle guess: ${code}`
    const before = remaining
    free.add(code)
    remaining = joinCost(g, puzzle.start, puzzle.target, free)
    const fromStart = joinCost(g, puzzle.start, code, free)
    let mark: TravleMark = 'poor'
    if (remaining - before === -1) mark = fromStart === 0 ? 'perfect' : 'near'
    else if (fromStart + joinCost(g, code, puzzle.target, free) <= before + 1) mark = 'good'
    if (fromStart !== 0) perfect = false
    attempts.push({ code, name: travleCountryName(code), mark })
    if (remaining === 0) {
      solved = true
      if (i !== guesses.length - 1) return 'Travle cannot accept guesses after solving'
    }
  }
  const extra = Math.max(0, guesses.length - minGuesses)
  return { score: solved ? TRAVLE_MAX_SCORE - extra : 0, solved, extra, remaining, perfect, attempts }
}

/**
 * Replays ordered Travle country-code guesses against a dated route. Scores `TRAVLE_MAX_SCORE - extra` on a win and `0` on
 * a loss at the guess limit, or returns an error message when the run is invalid or unfinished.
 */
export function replayTravle(
  puzzle: TravleRoute,
  guesses: readonly string[],
): { score: number; solved: boolean; extra: number; attempts: TravleAttempt[] } | string {
  const maxGuesses = travleMaxGuesses(puzzle.distance)
  if (guesses.length === 0 || guesses.length > maxGuesses) {
    return `Travle needs 1 to ${maxGuesses} guesses`
  }
  const progress = travleProgress(puzzle, guesses)
  if (typeof progress === 'string') return progress
  if (!progress.solved && guesses.length < maxGuesses) return 'Travle run is unfinished'
  return {
    score: progress.score,
    solved: progress.solved,
    extra: progress.extra,
    attempts: progress.attempts,
  }
}

/**
 * Formats the share summary for a completed Travle edition like the publisher's own text: `#travle #<edition>` then
 * `+<extra>` on a win or `(<n> away)` on a loss, then `(<n> hint)` or `(<n> hints)` when hints were used, else
 * `(Perfect)` on a clean win, one emoji per guess, then the site link. The hard-mode and bonus parts are left out.
 */
export function travleShareText(
  puzzle: TravleRoute & { editionId: number | string },
  guesses: readonly string[],
  hints = 0,
): string {
  const progress = travleProgress(puzzle, guesses)
  if (typeof progress === 'string' || (!progress.solved && guesses.length < travleMaxGuesses(puzzle.distance)))
    return ''
  const head = progress.solved ? [`+${progress.extra}`] : [`(${progress.remaining} away)`]
  if (hints > 0) head.push(`(${hints} hint${hints === 1 ? '' : 's'})`)
  else if (progress.solved && progress.perfect && progress.extra === 0) head.push('(Perfect)')
  return [
    `#travle #${puzzle.editionId} ${head.join(' ')}`,
    progress.attempts.map((a) => MARK_EMOJI[a.mark]).join(''),
    'sfjc.dev/games/travle',
  ].join('\n')
}
