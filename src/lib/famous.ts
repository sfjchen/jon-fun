/** Replays the ordered comparisons in a Who’s More Famous? sheet. */

import type { FamousEdition } from './publisher-editions/formats'

export const FAMOUS_ROUNDS = 5

/** Counts picks with the greater published total and rejects picks outside their comparison. */
export function replayFamous({ chain }: FamousEdition, picks: readonly string[]): number | string {
  if (picks.length !== FAMOUS_ROUNDS) return 'Who’s More Famous? needs five picks'
  let score = 0
  for (const [i, pick] of picks.entries()) {
    const left = chain[i]!
    const right = chain[i + 1]!
    if (pick !== left.id && pick !== right.id) return 'Pick does not belong to this comparison'
    if (pick === (left.total > right.total ? left.id : right.id)) score++
  }
  return score
}
