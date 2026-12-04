/** Replays the ordered comparisons in a Who’s More Famous? sheet. */

import type { FamousEdition } from './publisher-editions/formats'

export const FAMOUS_ROUNDS = 5
export const FAMOUS_MAX_ROUNDS = 7
export const FAMOUS_RUN_PREFIX = 'famous:v1'

export type FamousTopic = FamousEdition['chain'][number]

/** Returns the publisher's daily round count for the sheet date. */
export function famousRounds(day: string): number {
  return day >= '2026-12-05' ? FAMOUS_MAX_ROUNDS : FAMOUS_ROUNDS
}

/** Returns the browser storage key for one day's Who’s More Famous? run. */
export function famousRunKey(day: string): string {
  return `${FAMOUS_RUN_PREFIX}:${day}:${day}`
}

/** Returns the topic with the greater published total in a pair. */
export function famousWinner(left: FamousTopic, right: FamousTopic): FamousTopic {
  return right.total > left.total ? right : left
}

/** Counts picks with the greater published total and rejects picks outside their comparison. */
export function replayFamous({ chain }: FamousEdition, picks: readonly string[]): number | string {
  if (picks.length !== chain.length - 1) return 'Who’s More Famous? needs one pick in each comparison'
  let score = 0
  for (const [i, pick] of picks.entries()) {
    const left = chain[i]!
    const right = chain[i + 1]!
    if (pick !== left.id && pick !== right.id) return 'Pick does not belong to this comparison'
    if (pick === famousWinner(left, right).id) score++
  }
  return score
}

/** Returns the final score once a completed sheet has left the last reveal. */
export function famousOutcome(puzzle: FamousEdition, picks: readonly string[], revealing: boolean) {
  if (revealing) return null
  const score = replayFamous(puzzle, picks)
  return typeof score === 'number' ? score : null
}

/** Formats the share summary for a completed Who’s More Famous? sheet. */
export function famousShareText(
  puzzle: Pick<FamousEdition, 'chain'> & { date: string; editionId: number | string },
  picks: readonly string[],
): string {
  const rounds = puzzle.chain.length - 1
  const marks = picks
    .slice(0, rounds)
    .map((pick, i) => (pick === famousWinner(puzzle.chain[i]!, puzzle.chain[i + 1]!).id ? '🟩' : '🟥'))
    .join('')
  const score = replayFamous(puzzle, picks)
  return `Who’s More Famous? #${puzzle.editionId} · ${puzzle.date}\n${marks}\n${typeof score === 'number' ? score : 0}/${rounds} · sfjc.dev/games/famous`
}

/** Builds an SVG polyline path for a topic's weekly trend series against a shared maximum. */
export function famousTrendPath(
  weekly: readonly number[],
  maxVal: number,
  width: number,
  height: number,
  pad = 6,
): string {
  if (weekly.length === 0) return ''
  const ceil = Math.max(1, maxVal)
  const innerW = Math.max(1, width - pad * 2)
  const innerH = Math.max(1, height - pad * 2)
  return weekly
    .map((v, i) => {
      const x = weekly.length === 1 ? pad + innerW / 2 : pad + (i / (weekly.length - 1)) * innerW
      const y = pad + (1 - Math.max(0, v) / ceil) * innerH
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}
