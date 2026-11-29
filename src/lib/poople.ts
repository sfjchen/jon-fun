/**
 * Replays Poople four-letter word ladders from the daily starting word to "poop",
 * validating single-letter steps against the edition's dictionary and computing steps over par.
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
    if (!/^[a-z]{4}$/.test(cur) || !dict.has(cur)) return `"${cur}" is not in the Poople word list`
    if (!poopleIsOneLetterDiff(prev, cur)) return 'Each Poople step must change exactly one letter'
  }

  const steps = path.length - 1
  return { steps, overPar: steps - edition.par, path }
}

/** Formats the share summary for a completed Poople sheet. */
export function poopleShareText(
  puzzle: { date: string; editionId: number | string; startWord: string; par: number },
  replay: PoopleReplay,
): string {
  const delta = replay.overPar === 0 ? 'par' : replay.overPar > 0 ? `+${replay.overPar}` : String(replay.overPar)
  return `Poople #${puzzle.editionId} · ${puzzle.date}\n${puzzle.startWord.toUpperCase()} → POOP in ${replay.steps} (${delta})\nsfjc.dev/games/poople`
}
