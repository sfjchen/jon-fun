/** Scores Chainle guesses with published points and versioned archive-based partial credit. */

import type { Edition } from './daily/chainle'

export type ChainleRound = Edition['pairs'][number] & { related?: readonly string[] }

export const CHAINLE_ARCHIVE_SCORING = 'archive-links-v1'

/** Indexes direct links between a clue and its positive-scoring published answers in either direction. */
export function chainleLinks(archive: readonly Edition[]): Map<string, Set<string>> {
  const links = new Map<string, Set<string>>()
  for (const { pairs } of archive) {
    for (const { anchors, answers, accepted } of pairs) {
      for (const clue of anchors) {
        const anchor = clue.trim().toLowerCase()
        for (const { word, points } of [...answers, ...accepted]) {
          const answer = word.trim().toLowerCase()
          if (points === 0 || anchor === answer) continue
          const fromAnchor = links.get(anchor) ?? new Set<string>()
          const fromAnswer = links.get(answer) ?? new Set<string>()
          fromAnchor.add(answer)
          fromAnswer.add(anchor)
          links.set(anchor, fromAnchor)
          links.set(answer, fromAnswer)
        }
      }
    }
  }
  return links
}

/** Finds archive words with a direct link to every clue, excluding the clues themselves. */
export function chainleRelated({ anchors }: ChainleRound, links: ReadonlyMap<string, ReadonlySet<string>>): string[] {
  const clues = anchors.map((anchor) => anchor.trim().toLowerCase())
  const candidates = links.get(clues[0]!)
  if (!candidates) return []
  return [...candidates].filter((word) => !clues.includes(word) && clues.every((clue) => links.get(clue)?.has(word)))
}

/** Keeps exact published scores and awards 500 for a supported unlisted guess in an opted-in edition. */
export function chainlePoints(pair: ChainleRound, guess: string): number {
  const key = guess.trim().toLowerCase()
  const published = [...pair.answers, ...pair.accepted].find((answer) => answer.word.toLowerCase() === key)
  return published?.points ?? (pair.related?.includes(key) ? 500 : 0)
}
