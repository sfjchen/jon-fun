/**
 * Shared game logic, constants, and replay scoring for Statlas.
 */
import type { StatlasRound } from '@/lib/publisher-editions/formats'

export const STATLAS_ROUNDS = 5
export const STATLAS_POINTS_PER_ROUND = 100
export const STATLAS_MAX_SCORE = STATLAS_ROUNDS * STATLAS_POINTS_PER_ROUND

export const STATLAS_NIGHT_RAMP: [number, number, number][] = [
  [0.21, 0.21, 0.33],
  [0.38, 0.38, 0.58],
  [0.62, 0.62, 0.84],
  [0.9, 0.9, 0.98],
]

/** Computes the 1-based Statlas edition number from its 2026-11-28 launch date. */
export function statlasEditionNumber(day: string): number {
  const start = Date.UTC(2026, 10, 28)
  const [y, m, d] = day.split('-').map(Number)
  const target = Date.UTC(y!, m! - 1, d!)
  return Math.max(1, Math.floor((target - start) / 86_400_000) + 1)
}

/** Replays a completed Statlas run against the day's rounds and returns the verified score. */
export function replayStatlas(rounds: StatlasRound[], guesses: string[]) {
  if (rounds.length !== STATLAS_ROUNDS) {
    throw new Error(`Expected ${STATLAS_ROUNDS} Statlas rounds`)
  }
  if (guesses.length !== STATLAS_ROUNDS) {
    throw new Error(`Expected ${STATLAS_ROUNDS} Statlas guesses`)
  }
  const answers = rounds.map((round, index) => {
    const guess = guesses[index]
    const valid = round.choices.some((choice) => choice.id === guess)
    if (!valid) {
      throw new Error(`Invalid Statlas choice "${guess}" for round ${index + 1}`)
    }
    return guess === round.answer.id
  })
  const correctCount = answers.filter(Boolean).length
  return {
    answers,
    correctCount,
    score: correctCount * STATLAS_POINTS_PER_ROUND,
    maxScore: STATLAS_MAX_SCORE,
    completed: correctCount === STATLAS_ROUNDS,
  }
}
