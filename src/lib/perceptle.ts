/**
 * Replays Perceptle's five daily perception tests (Count, Track, Angle, Tempo, Split)
 * using the publisher's Gaussian error-to-score curve, Friday sigmas and letter grades.
 * Checked against the game bundle of perceptle.net (perceptle.growagardenonline.com/game/assets/game-*.js): xt (edition
 * number), Et (Friday from #14), Rn and its sigma table, In (curve), $t (grades), ge (mean) and zn (share text).
 * The error measures and the seeded stimuli are in perceptle-stimuli.ts.
 */

import { perceptleEventIds, type PerceptleEdition, type PerceptleEventId } from './publisher-editions/formats'

export const PERCEPTLE_EPOCH = '2026-07-18'
export const PERCEPTLE_FRIDAY_MIN_EDITION = 14
export const PERCEPTLE_RUN_PREFIX = 'perceptle:v1'
export const PERCEPTLE_EVENTS = perceptleEventIds
export const PERCEPTLE_COUNT_MAX_LENGTH = 3

export type PerceptleVariant = 'normal' | 'friday'
export type PerceptleGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F'

export const PERCEPTLE_META: Record<PerceptleEventId, { emoji: string; name: string }> = {
  count: { emoji: '🔢', name: 'Count' },
  predict: { emoji: '🎯', name: 'Track' },
  level: { emoji: '📐', name: 'Angle' },
  tempo: { emoji: '🥁', name: 'Tempo' },
  split: { emoji: '✂️', name: 'Split' },
}

export const PERCEPTLE_SIGMA: Record<PerceptleEventId, { normal: number; friday: number }> = {
  count: { normal: 0.2, friday: 0.32 },
  predict: { normal: 60, friday: 90 },
  level: { normal: 8, friday: 14 },
  tempo: { normal: 60, friday: 85 },
  split: { normal: 0.05, friday: 0.1 },
}

/** Returns the browser storage key for one day's Perceptle run. */
export function perceptleRunKey(day: string): string {
  return `${PERCEPTLE_RUN_PREFIX}:${day}:${day}`
}

/** Computes Perceptle's 1-based edition number from the 2026-07-18 epoch. */
export function perceptlePuzzleNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  const [ey, em, ed] = PERCEPTLE_EPOCH.split('-').map(Number)
  return Math.round((Date.UTC(y!, m! - 1, d!) - Date.UTC(ey!, em! - 1, ed!)) / 86400000) + 1
}

/** Returns whether a UTC date uses Friday mode (Fridays from edition #14 onward). */
export function perceptleVariant(day: string): PerceptleVariant {
  const [y, m, d] = day.split('-').map(Number)
  const utcDay = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()
  if (utcDay !== 5) return 'normal'
  return perceptlePuzzleNumber(day) >= PERCEPTLE_FRIDAY_MIN_EDITION ? 'friday' : 'normal'
}

/** Maps a 0..100 score to Perceptle's letter grade. */
export function perceptleGrade(score: number): PerceptleGrade {
  if (score >= 95) return 'S'
  if (score >= 85) return 'A'
  if (score >= 70) return 'B'
  if (score >= 55) return 'C'
  if (score >= 40) return 'D'
  return 'F'
}

/** Parses the Count form's 3-character non-negative guess. */
export function perceptleCountGuess(raw: string): number | null {
  const guess = Number.parseInt(raw.slice(0, PERCEPTLE_COUNT_MAX_LENGTH).trim(), 10)
  return Number.isFinite(guess) && guess >= 0 ? guess : null
}

/** Scores a single perception event from its raw error and variant sigma. */
export function scorePerceptleEvent(id: PerceptleEventId, rawError: number, variant: PerceptleVariant): number {
  const sigma = PERCEPTLE_SIGMA[id][variant]
  return Math.round(100 * Math.exp(-0.5 * (rawError / sigma) ** 2))
}

/** Replays all 5 Perceptle raw errors into per-event scores, mean total and grade. */
export function replayPerceptle(edition: PerceptleEdition, rawErrors: readonly number[]) {
  if (rawErrors.length !== PERCEPTLE_EVENTS.length) return 'Perceptle requires five event errors'
  const scores: number[] = []
  for (const [i, id] of edition.events.entries()) {
    const err = rawErrors[i]!
    if (!Number.isFinite(err) || err < 0) return 'Perceptle error must be non-negative'
    scores.push(scorePerceptleEvent(id, err, edition.variant))
  }
  const total = Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
  return { total, grade: perceptleGrade(total), scores }
}

/** Formats the share summary for a completed Perceptle sheet. */
export function perceptleShareText(
  puzzle: { editionId: number | string; variant: PerceptleVariant; events: readonly PerceptleEventId[] },
  scores: readonly number[],
): string {
  const total = Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
  const row = puzzle.events.map((id, i) => `${PERCEPTLE_META[id].emoji} ${scores[i] ?? 0}`).join('  ')
  const suffix = puzzle.variant === 'friday' ? ' 🃏' : ''
  return `Perceptle #${puzzle.editionId}${suffix} - ${perceptleGrade(total)} (${total})\n${row}\nsfjc.dev/games/perceptle`
}
