/** Replays Travle country-to-country route guesses against a dated adjacency graph. */

import countries from '../../data/travle/countries.json'
import type { TravleEdition } from './publisher-editions/formats'

export const TRAVLE_EXTRA_GUESSES = 5
export const TRAVLE_RUN_PREFIX = 'travle:v1'

export type TravleMark = 'green' | 'orange' | 'red'
export type TravleAttempt = { code: string; name: string; mark: TravleMark }

const COUNTRY_NAMES: Record<string, string> = countries

/** Returns the browser storage key for one day's Travle run. */
export function travleRunKey(day: string): string {
  return `${TRAVLE_RUN_PREFIX}:${day}:${day}`
}

/** Returns the display name for a Travle territory code. */
export function travleCountryName(code: string): string {
  return COUNTRY_NAMES[code] ?? code
}

/** Returns the minimum intermediate guesses required for a Travle route. */
export function travleMinGuesses(distance: number): number {
  return Math.max(1, distance - 1)
}

/** Returns the maximum guesses allowed for a Travle route. */
export function travleMaxGuesses(distance: number): number {
  return travleMinGuesses(distance) + TRAVLE_EXTRA_GUESSES
}

/** Extracts the base territory code from an adjacency node key (for example `CHE#1` -> `CHE`). */
function nodeCode(node: string): string {
  return node.split('#')[0]!
}

/** Lists all guessable territory codes present as `#`-qualified country nodes in the adjacency graph. */
export function travleValidCodes(puzzle: Pick<TravleEdition, 'start' | 'target' | 'adjacency'>): string[] {
  const codes = new Set<string>()
  for (const key of Object.keys(puzzle.adjacency)) {
    if (!key.includes('#')) continue
    const code = nodeCode(key)
    if (code !== puzzle.start && code !== puzzle.target) codes.add(code)
  }
  return [...codes].sort((a, b) => travleCountryName(a).localeCompare(travleCountryName(b)))
}

/** Computes minimum unguessed intermediate countries needed to connect `start` to `target` via 0-1 BFS. */
function remainingSteps(
  puzzle: Pick<TravleEdition, 'start' | 'target' | 'adjacency'>,
  guessed: ReadonlySet<string>,
): number {
  const dist = new Map<string, number>()
  const deque: string[] = []
  for (const node of Object.keys(puzzle.adjacency)) {
    if (nodeCode(node) === puzzle.start) {
      dist.set(node, 0)
      deque.push(node)
    }
  }
  while (deque.length > 0) {
    const cur = deque.shift()!
    const curCost = dist.get(cur)!
    for (const next of puzzle.adjacency[cur] ?? []) {
      const code = nodeCode(next)
      if (code === puzzle.target) return curCost
      if (!next.includes('#')) continue
      const stepCost = code === puzzle.start || guessed.has(code) ? 0 : 1
      const nextCost = curCost + stepCost
      const prevCost = dist.get(next)
      if (prevCost === undefined || nextCost < prevCost) {
        dist.set(next, nextCost)
        if (stepCost === 0) deque.unshift(next)
        else deque.push(next)
      }
    }
  }
  return Infinity
}

/** Returns whether a candidate code borders `start`, `target`, or any already-guessed territory. */
function touchesActiveFrontier(
  puzzle: Pick<TravleEdition, 'start' | 'target' | 'adjacency'>,
  guessed: ReadonlySet<string>,
  candidate: string,
): boolean {
  for (const [node, neighbors] of Object.entries(puzzle.adjacency)) {
    const code = nodeCode(node)
    if (code !== puzzle.start && code !== puzzle.target && !guessed.has(code)) continue
    if (neighbors.some((neighbor) => nodeCode(neighbor) === candidate)) return true
  }
  return false
}

/**
 * Replays partial or finished Travle country-code guesses against a dated route. Returns attempts, solved state,
 * remaining optimal steps, extra guesses, and score (`maxGuesses + 1 - guesses.length` on win, `0` on loss).
 */
export function travleProgress(
  puzzle: Pick<TravleEdition, 'start' | 'target' | 'distance' | 'adjacency'>,
  guesses: readonly string[],
): { score: number; solved: boolean; extra: number; remaining: number; attempts: TravleAttempt[] } | string {
  const minGuesses = travleMinGuesses(puzzle.distance)
  const maxGuesses = travleMaxGuesses(puzzle.distance)
  if (guesses.length > maxGuesses) {
    return `Travle needs 1 to ${maxGuesses} guesses`
  }
  const valid = new Set(travleValidCodes(puzzle))
  const guessed = new Set<string>()
  const attempts: TravleAttempt[] = []
  let solved = false
  let remaining = remainingSteps(puzzle, guessed)

  for (const [i, raw] of guesses.entries()) {
    if (solved) return 'Travle cannot accept guesses after solving'
    const code = raw.trim().toUpperCase()
    if (!valid.has(code)) return `Unknown Travle country: ${raw}`
    if (guessed.has(code)) return `Duplicate Travle guess: ${code}`
    const touches = touchesActiveFrontier(puzzle, guessed, code)
    guessed.add(code)
    const nextRemaining = remainingSteps(puzzle, guessed)
    const mark: TravleMark = nextRemaining < remaining ? 'green' : touches ? 'orange' : 'red'
    remaining = nextRemaining
    attempts.push({ code, name: travleCountryName(code), mark })
    if (remaining === 0) {
      solved = true
      if (i !== guesses.length - 1) return 'Travle cannot accept guesses after solving'
    }
  }

  return {
    score: solved ? maxGuesses + 1 - guesses.length : 0,
    solved,
    extra: Math.max(0, guesses.length - minGuesses),
    remaining,
    attempts,
  }
}

/**
 * Replays ordered Travle country-code guesses against a dated route. Scores `maxGuesses + 1 - guesses.length` on a
 * win (`6` for optimal `+0` down to `1` for `+5`) and `0` on a loss, or returns an error message when invalid.
 */
export function replayTravle(
  puzzle: Pick<TravleEdition, 'start' | 'target' | 'distance' | 'adjacency'>,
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

const MARK_EMOJI: Record<TravleMark, string> = { green: '✅', orange: '🟧', red: '🟥' }

/** Formats the share summary for a completed Travle edition. */
export function travleShareText(
  puzzle: Pick<TravleEdition, 'start' | 'target' | 'distance' | 'adjacency'> & { editionId: number | string },
  guesses: readonly string[],
): string {
  const replayed = replayTravle(puzzle, guesses)
  if (typeof replayed === 'string') return ''
  const maxGuesses = travleMaxGuesses(puzzle.distance)
  const header = replayed.solved
    ? `#travle #${puzzle.editionId} +${replayed.extra}`
    : `#travle #${puzzle.editionId} X/${maxGuesses}`
  const marks = replayed.attempts.map((attempt) => MARK_EMOJI[attempt.mark]).join('')
  return `${header}\n${marks}\nsfjc.dev/games/travle`
}
