/**
 * Scores Chainle guesses. Editions from `CHAINLE_SPACE_FROM` follow chainle.io's own formula over its word space,
 * older ones keep their published points, and an opted-in sheet keeps its archive-based partial credit.
 */

import type { Edition } from './daily/chainle'

export type ChainleRound = Edition['pairs'][number] & { related?: readonly string[] }

export const CHAINLE_ARCHIVE_SCORING = 'archive-links-v1'
/** The scoring that follows the original, and the first edition it ranks. Earlier days were ranked without it. */
export const CHAINLE_SPACE_SCORING = 'numberbatch-v1',
  CHAINLE_SPACE_FROM = '2026-11-30'
const DIM = 300

/**
 * The original's word space: the row of each guessable word in `vectors` (300 signed bytes a word) and the lists
 * that tie a word to its other forms, its other spellings, and the look-alikes that are unrelated to it.
 */
export type ChainleSpace = {
  rows: ReadonlyMap<string, number>
  vectors: Int8Array
  families: ReadonlyMap<string, readonly string[]>
  kin: ReadonlyMap<string, readonly string[]>
  variants: ReadonlyMap<string, readonly string[]>
  unrelated: ReadonlyMap<string, readonly string[]>
}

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

/** Totals 5 scored rounds after the last reveal. A refused or unscored word cannot finish a run. */
export function chainleOutcome(points: readonly (number | string | null)[], revealing: boolean) {
  if (revealing || points.length !== 5 || !points.every((p) => typeof p === 'number')) return null
  const score = points.reduce((sum, p) => sum + p, 0)
  return { score, stats: { n: 5, solved: score === 5000 } }
}

/**
 * Scores a guess as chainle.io does, or returns why the original would turn the word away without using the guess.
 * Each clue's reach is the guess's closeness to it over the best answer's, raised to 0.7, and the points are 1,000
 * times the harmonic mean of the reaches, so a word must link every clue. With 3 clues the weakest reach is lifted
 * to 0.25 plus three quarters of itself. A word also takes the best score among its other forms and spellings.
 * The best answer comes to 1,000 by the formula, and a round whose clues are outside the space scores published
 * points only.
 */
export function chainleSpacePoints(space: ChainleSpace, pair: ChainleRound, guess: string): number | string {
  const word = guess.trim().toLowerCase()
  const { anchors } = pair
  const clues = anchors.map((anchor) => space.rows.get(anchor))
  const top = space.rows.get(pair.answers[0]!.word)
  if (top === undefined || clues.includes(undefined)) return chainlePoints(pair, word)
  if (!/^[a-z]+$/.test(word)) return 'One word, letters only.'
  // Rounds the cosine of 2 rows as the original stores it: the square of a 16-bit square root, never negative.
  const closeness = (a: number, b: number) => {
    let dot = 0,
      aa = 0,
      bb = 0
    for (let k = 0; k < DIM; k++) {
      const x = space.vectors[a * DIM + k]!,
        y = space.vectors[b * DIM + k]!
      dot += x * y
      aa += x * x
      bb += y * y
    }
    const norm = Math.sqrt(aa) * Math.sqrt(bb)
    const root = Math.round(Math.sqrt(Math.min(Math.max(norm > 0 ? dot / norm : 0, 0), 1)) * 65535) / 65535
    return root * root
  }
  const near = (a: string, b: string) =>
    (a === b ||
      (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))) ||
      [a + 's', a + 'es'].includes(b) ||
      [b + 's', b + 'es'].includes(a)) &&
    !space.unrelated.get(a)?.includes(b)
  const respelt = (a: string, b: string) => space.variants.get(a)?.includes(b) ?? false
  const kin = (a: string, b: string) =>
    anchors.length === 1 &&
    [b, ...(space.kin.get(b) ?? [])].some((form) => form === a || space.kin.get(a)?.includes(form))
  if (anchors.some((anchor) => near(word, anchor))) return 'Too close to a clue word. Try a different word.'
  if (anchors.some((anchor) => respelt(word, anchor))) return 'Another spelling of a clue word. Try a different word.'
  if (kin(word, anchors[0]!)) return 'Another form of the clue. Try a different word.'
  if (!space.rows.has(word)) return 'Not in the word list. No names or plurals.'
  const full = clues.map((clue) => closeness(top, clue!))
  let best = 0
  for (const label of [word, ...(space.variants.get(word) ?? [])]) {
    if (label !== word && anchors.some((anchor) => near(label, anchor) || respelt(label, anchor) || kin(label, anchor)))
      continue
    const floor = Math.max(0, ...pair.accepted.filter((answer) => answer.word === label).map((a) => a.points)) / 1000
    for (const form of [label, ...(space.families.get(label) ?? [])]) {
      const row = space.rows.get(form)
      if (row === undefined || (form !== label && anchors.some((anchor) => near(form, anchor) || kin(form, anchor))))
        continue
      const reach = clues.map((clue, i) =>
        Math.max(Math.min(Math.max(closeness(row, clue!) / Math.max(full[i]!, 0.05), 0), 1) ** 0.7, floor),
      )
      if (reach.length === 3) {
        const low = Math.min(...reach)
        reach[reach.indexOf(low)] = 0.25 + 0.75 * low
      }
      if (reach.every((r) => r > 0))
        best = Math.max(best, Math.round((1000 * reach.length) / reach.reduce((sum, r) => sum + 1 / r, 0)))
    }
  }
  return best
}
