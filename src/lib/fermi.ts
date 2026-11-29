/** Replays the three estimation rounds in a Fermi sheet. */

import { fermiErrorFactor, type FermiEdition } from './publisher-editions/formats'

export const FERMI_ROUNDS = 3
export const FERMI_MAX_FACTOR = 1000
export const FERMI_RUN_PREFIX = 'fermi:v1'

export type FermiRound = FermiEdition['rounds'][number]
export type FermiSide = 'high' | 'low' | 'exact'

/** Returns the browser storage key for one day's Fermi run. */
export function fermiRunKey(day: string): string {
  return `${FERMI_RUN_PREFIX}:${day}:${day}`
}

/** Returns whether a guess is above, below or equal to the published answer. */
export function fermiSide(guess: number, answer: number): FermiSide {
  return guess > answer ? 'high' : guess < answer ? 'low' : 'exact'
}

/** Computes the geometric mean error factor, with each round clamped to [1, 1000]. */
export function fermiAverageFactor(factors: readonly number[]): number {
  if (!factors.length) return 1
  const logSum = factors.reduce(
    (sum, factor) =>
      sum + Math.log10(Number.isFinite(factor) ? Math.min(FERMI_MAX_FACTOR, Math.max(1, factor)) : FERMI_MAX_FACTOR),
    0,
  )
  return Math.min(FERMI_MAX_FACTOR, Math.max(1, 10 ** (logSum / factors.length)))
}

const SUFFIX_SCALE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }

/** Parses a positive Fermi estimate, accepting commas, scientific notation and k/m/b/t suffixes. */
export function parseFermiInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/[,\s_]+/g, '')
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([kmbt])?$/i.exec(cleaned)
  if (!match) return null
  const base = Number(match[1])
  const scale = match[2] ? SUFFIX_SCALE[match[2].toLowerCase()]! : 1
  const value = base * scale
  return Number.isFinite(value) && value > 0 ? value : null
}

/** Formats an error factor using Fermi's display precision. */
export function formatFermiFactor(factor: number): string {
  if (!Number.isFinite(factor)) return '—'
  if (factor < 10) return `${factor.toFixed(2)}×`
  if (factor < 100) return `${factor.toFixed(1)}×`
  return `${Math.round(factor).toLocaleString('en-US')}×`
}

/**
 * Replays three positive guesses against a Fermi sheet. Returns the average factor and the board score, which is that
 * factor in whole hundredths (2.37× is 237) since boards store whole numbers, or an error message.
 */
export function replayFermi(
  { rounds }: Pick<FermiEdition, 'rounds'>,
  guesses: readonly number[],
): { score: number; average: number; factors: number[]; sides: FermiSide[] } | string {
  if (guesses.length !== FERMI_ROUNDS) return 'Fermi needs three guesses'
  if (guesses.some((guess) => !Number.isFinite(guess) || guess <= 0)) {
    return 'Fermi guesses must be positive numbers'
  }
  const factors = guesses.map((guess, i) => fermiErrorFactor(guess, rounds[i]!.answer))
  const sides = guesses.map((guess, i) => fermiSide(guess, rounds[i]!.answer))
  const average = fermiAverageFactor(factors)
  return { score: Math.round(average * 100), average, factors, sides }
}

const SIDE_MARK: Record<FermiSide, string> = { high: '↑', low: '↓', exact: '=' }

/** Formats the share summary for a completed Fermi sheet. */
export function fermiShareText(
  puzzle: Pick<FermiEdition, 'rounds'> & { editionId: number | string },
  guesses: readonly number[],
): string {
  const replayed = replayFermi(puzzle, guesses)
  if (typeof replayed === 'string') return ''
  const rows = replayed.factors.map(
    (factor, i) => `${String(i + 1).padStart(2, '0')} ${SIDE_MARK[replayed.sides[i]!]} ${formatFermiFactor(factor)}`,
  )
  return [
    `Fermi · No. ${puzzle.editionId}`,
    ...rows,
    '─────────',
    `${formatFermiFactor(replayed.average)} score`,
    'sfjc.dev/games/fermi',
  ].join('\n')
}
