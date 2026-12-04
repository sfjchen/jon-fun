/** Replays the three estimation rounds in a Fermi sheet. */

import { z } from 'zod'
import { fermiErrorFactor, type FermiEdition } from './publisher-editions/formats'
import { formatFactor as formatFermiFactor } from './results'

export { formatFermiFactor }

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

export const FERMI_MAX_DIGITS = 18
export const FERMI_STOPWATCH_DIGITS = 6
export const FERMI_UNIT_KEY = 'fermi:units'

const unitSystem = z.enum(['imperial', 'metric'])
export type FermiUnitSystem = z.infer<typeof unitSystem>

export const fermiMove = z.union([
  z.number().positive().finite(),
  z.strictObject({
    input: z.string().regex(new RegExp(`^\\d{1,${FERMI_MAX_DIGITS}}$`)),
    system: unitSystem,
  }),
])
export type FermiMove = z.infer<typeof fermiMove>

const TIME_UNITS = new Map([
  ['second', 1],
  ['seconds', 1],
  ['minute', 60],
  ['minutes', 60],
  ['hour', 3600],
  ['hours', 3600],
])

const ALTERNATE_UNITS = new Map<string, [string, number, FermiUnitSystem]>([
  ['feet', ['meters', 0.3048, 'imperial']],
  ['inches', ['centimeters', 2.54, 'imperial']],
  ['miles', ['kilometers', 1.609344, 'imperial']],
  ['mph', ['km/h', 1.609344, 'imperial']],
  ['lbs', ['kilograms', 0.45359237, 'imperial']],
  ['pounds', ['kilograms', 0.45359237, 'imperial']],
  ['tons', ['tonnes', 0.90718474, 'imperial']],
  ['gallons', ['liters', 3.785411784, 'imperial']],
  ['square feet', ['square meters', 0.09290304, 'imperial']],
  ['kilometers', ['miles', 1 / 1.609344, 'metric']],
  ['km/h', ['mph', 1 / 1.609344, 'metric']],
  ['meters', ['feet', 1 / 0.3048, 'metric']],
  ['centimeters', ['inches', 1 / 2.54, 'metric']],
  ['liters', ['gallons', 1 / 3.785411784, 'metric']],
  ['square meters', ['square feet', 1 / 0.09290304, 'metric']],
  ['kilograms', ['lbs', 1 / 0.45359237, 'metric']],
  ['tonnes', ['tons', 1 / 0.90718474, 'metric']],
  ['metric tons', ['tons', 1 / 0.90718474, 'metric']],
])

/** Uses the saved preference first, then the publisher's browser-language rule. */
export function fermiUnitSystem(languages: readonly string[], saved: string | null): FermiUnitSystem {
  if (saved === 'imperial' || saved === 'metric') return saved
  return languages.some((language) => /-(US|LR|MM)\b/i.test(language)) ? 'imperial' : 'metric'
}

/** Returns seconds per published time unit when the stopwatch is enabled. */
export function fermiClockScale(round: FermiRound): number | undefined {
  return round.stopwatch === true ? TIME_UNITS.get(round.unit.trim().toLowerCase()) : undefined
}

/** Returns the displayed unit, conversion factor and toggle availability. */
export function fermiUnit(round: FermiRound, system: FermiUnitSystem) {
  const alternate = round.fixedUnit === true || fermiClockScale(round) ? undefined : ALTERNATE_UNITS.get(round.unit)
  return {
    label: alternate && alternate[2] !== system ? alternate[0] : round.unit,
    factor: alternate && alternate[2] !== system ? alternate[1] : 1,
    canSwap: alternate !== undefined,
  }
}

/** Rounds a converted reveal value using the publisher's reveal precision. */
function roundFermiDisplay(value: number, precision: number): number {
  if (!Number.isFinite(value) || value === 0) return value
  const scale = 10 ** (precision - Math.ceil(Math.log10(Math.abs(value))))
  return Math.round(value * scale) / scale
}

/** Converts reveal values to the selected system and applies the singular answer label. */
export function fermiReveal(round: FermiRound, guess: number, system: FermiUnitSystem) {
  const { label, factor } = fermiUnit(round, system)
  const name = factor === 1 && round.answer === 1 && typeof round.unitOne === 'string' ? round.unitOne : label
  return {
    label: name.charAt(0).toUpperCase() + name.slice(1),
    guess: factor === 1 ? guess : roundFermiDisplay(guess * factor, 12),
    answer: factor === 1 ? round.answer : roundFermiDisplay(round.answer * factor, 3),
    swapped: factor !== 1,
  }
}

/** Parses the publisher's positive integer input or converts a right-aligned clock to the archived unit. */
export function parseFermiInput(raw: string, round: FermiRound, system: FermiUnitSystem): number | null {
  const scale = fermiClockScale(round)
  const limit = scale ? FERMI_STOPWATCH_DIGITS : FERMI_MAX_DIGITS
  if (!/^\d+$/.test(raw) || raw.length > limit || !/[1-9]/.test(raw)) return null
  if (scale) {
    const digits = raw.padStart(FERMI_STOPWATCH_DIGITS, '0')
    return (Number(digits.slice(0, 2)) * 3600 + Number(digits.slice(2, 4)) * 60 + Number(digits.slice(4))) / scale
  }
  return Number.parseInt(raw, 10) / fermiUnit(round, system).factor
}

/** Resolves new input moves and already-saved guesses to the archived units. */
export function fermiGuess(round: FermiRound, move: FermiMove): number | null {
  if (typeof move === 'number') return Number.isFinite(move) && move > 0 ? move : null
  return parseFermiInput(move.input, round, move.system)
}

/**
 * Replays three positive guesses against a Fermi sheet. Returns the average factor and the board score, which is that
 * factor in whole hundredths (2.37× is 237) since boards store whole numbers, or an error message.
 */
export function replayFermi(
  { rounds }: Pick<FermiEdition, 'rounds'>,
  moves: readonly FermiMove[],
): { score: number; average: number; factors: number[]; sides: FermiSide[] } | string {
  if (moves.length !== FERMI_ROUNDS) return 'Fermi needs three guesses'
  const guesses = moves.map((move, i) => fermiGuess(rounds[i]!, move))
  if (guesses.some((guess) => guess === null)) {
    return 'Fermi guesses must be positive numbers'
  }
  const factors = guesses.map((guess, i) => fermiErrorFactor(guess!, rounds[i]!.answer))
  const sides = guesses.map((guess, i) => fermiSide(guess!, rounds[i]!.answer))
  const average = fermiAverageFactor(factors)
  return { score: Math.round(average * 100), average, factors, sides }
}

const SIDE_MARK: Record<FermiSide, string> = { high: '↑', low: '↓', exact: '=' }

/** Formats the share summary for a completed Fermi sheet. */
export function fermiShareText(
  puzzle: Pick<FermiEdition, 'rounds'> & { editionId: number | string },
  moves: readonly FermiMove[],
): string {
  const replayed = replayFermi(puzzle, moves)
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
