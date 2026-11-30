/**
 * Replays Poople four-letter word ladders from the daily starting word to "poop",
 * validating single-letter steps against the edition's dictionary and computing steps over par.
 * Checked against the bundle of poople.io (index-*.js): ff (one letter apart), v0 (a guess counts when it is in the
 * word list xE, has 4 letters and is 1 letter from the last word), the win at "poop", par jt(start word) from xE,
 * Zt/Wl (day number and start word), and the share text built in p0.
 */

import type { PoopleEdition } from './publisher-editions/formats'

export const POOPLE_TARGET = 'poop'
export const POOPLE_RUN_PREFIX = 'poople:v1'

export type PoopleReplay = {
  steps: number
  overPar: number
  path: string[]
}

/** Returns the browser storage key for one day's Poople run. */
export function poopleRunKey(day: string): string {
  return `${POOPLE_RUN_PREFIX}:${day}:${day}`
}

/** Reports whether two 4-letter words differ in exactly one letter position. */
export function poopleIsOneLetterDiff(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diffs = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diffs++
  }
  return diffs === 1
}

/** Replays a Poople word ladder and returns step count and steps over par. */
export function replayPoople(edition: PoopleEdition, rawPath: readonly string[]): PoopleReplay | string {
  if (rawPath.length < 2) return 'Poople requires at least two words'
  const path = rawPath.map((w) => w.trim().toLowerCase())
  if (path[0] !== edition.startWord) return 'Poople path must begin with the daily starting word'
  if (path[path.length - 1] !== POOPLE_TARGET) return 'Poople path must end at poop'

  const dict = new Set(edition.dictionary)
  dict.add(POOPLE_TARGET)
  dict.add(edition.startWord)

  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1]!
    const cur = path[i]!
    // The game ends at the first "poop", so nothing can follow it.
    if (prev === POOPLE_TARGET) return 'Poople path continues after poop'
    if (!/^[a-z]{4}$/.test(cur) || !dict.has(cur)) return `"${cur}" is not in the Poople word list`
    if (!poopleIsOneLetterDiff(prev, cur)) return 'Each Poople step must change exactly one letter'
  }

  const steps = path.length - 1
  return { steps, overPar: steps - edition.par, path }
}

/** Formats the share summary as the publisher does: steps over par, then a brown square for each letter that matches poop. */
export function poopleShareText(puzzle: { editionId: number | string; par: number }, replay: PoopleReplay): string {
  const grid = replay.path.map((w) => [...w].map((c, i) => (c === POOPLE_TARGET[i] ? '🟫' : '⬜')).join(''))
  return `Poople #${puzzle.editionId} ${replay.steps}/${puzzle.par}\n${grid.join('\n')}\n\nsfjc.dev/games/poople`
}
