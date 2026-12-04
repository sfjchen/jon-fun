import { z } from 'zod'

const choices = z
  .object({
    type: z.enum(['split', 'ranking', 'underdog', 'pie']),
    text: z.string(),
    options: z.array(z.string()).min(2).max(4),
    crowd: z.array(z.number().min(0).max(100)).min(2).max(4),
  })
  .refine((q) => q.options.length === q.crowd.length)
const typical = z.object({
  type: z.literal('typical'),
  text: z.string(),
  unit: z.string().optional(),
  median: z.number(),
})
export const headcountEdition = z.object({
  date: z.string(),
  number: z.number().int().positive(),
  questions: z.array(z.union([choices, typical])).length(5),
})
export type Party = z.infer<typeof headcountEdition>
export type Question = Party['questions'][number]
export type Guess = number[]
export const rooms = ['Kitchen', 'Living Room', 'Backyard', 'Basement', 'Rooftop']
const bounded = (points: number) => Math.max(0, Math.min(20, Math.round(points)))

/** Divides 100 whole percentage points across the slices, giving any remainder to the first slices. */
export function initialPie(size: number): Guess {
  return Array.from({ length: size }, (_, i) => Math.floor(100 / size) + Number(i < 100 % size))
}

/** Returns a completed party's result after the last reveal, or null while it is still in progress. */
export function headcountOutcome(points: readonly number[], revealing: boolean) {
  if (points.length !== rooms.length || revealing) return null
  return { score: points.reduce((sum, pts) => sum + pts, 0), stats: { n: rooms.length, solved: true } }
}

/** Crowd shares within this many points count as a tie (publisher's Xs). */
const TIE = 2
/** Parties before #5 scored rankings and underdogs by plain rank (publisher's Vo). */
const EARLY = 5
/** From party #41 a ranking's ties chain into groups (publisher's ap). */
const CHAINED = 41

/** Orders option indexes by crowd share, largest first, earlier option first on equal shares (publisher's Ge). */
const byCrowd = (crowd: number[]) => crowd.map((_, i) => i).sort((a, b) => crowd[b]! - crowd[a]! || a - b)

/**
 * Scores 1 room out of 20 as headcountgame.com's own script does (its Jr and helpers), or returns null for a guess
 * that does not fit the room. Party number n picks the rule set the publisher used that night: before #5 rankings
 * pay 5, 3, 2 by exact place and underdogs 20, 13, 6 by rank; from #5 ties within 2 points share places; from #41
 * those ties chain into groups.
 */
export function roomPoints(q: Question, guess: Guess, n: number): number | null {
  const first = guess[0]
  if (first === undefined || !guess.every(Number.isFinite)) return null
  if (q.type === 'typical') {
    if (guess.length !== 1 || first < 0) return null
    const a = first + 1,
      b = Math.abs(q.median) + 1
    const ratio = Math.max(a, b) / Math.min(a, b)
    return bounded(20 * (1 - Math.log(ratio / 1.15) / Math.log(5 / 1.15)))
  }
  if (!guess.every(Number.isInteger)) return null
  if (q.type === 'split')
    return guess.length === 1 && first >= 0 && first <= 100
      ? bounded(20 - Math.max(0, Math.abs(first - q.crowd[0]!) - 3) / 2.4)
      : null
  if (q.type === 'underdog') {
    if (guess.length !== 1 || q.crowd[first] === undefined) return null
    if (n < EARLY) {
      const order = byCrowd(q.crowd)
      return [20, 13, 6][order.length - 1 - order.indexOf(first)] ?? 0
    }
    const gap = q.crowd[first]! - Math.min(...q.crowd)
    return gap <= TIE ? 20 : bounded(20 - gap)
  }
  if (guess.length !== q.options.length) return null
  if (q.type === 'pie') {
    if (guess.some((x) => x < 0) || guess.reduce((a, b) => a + b, 0) !== 100) return null
    const misplaced = guess.reduce((sum, x, i) => sum + Math.abs(x - q.crowd[i]!), 0) / 2
    return bounded(20 - Math.max(0, misplaced - 4) / 2)
  }
  if (new Set(guess).size !== guess.length || guess.some((x) => q.crowd[x] === undefined)) return null
  const order = byCrowd(q.crowd)
  const early = n < EARLY
  const pay = early ? [5, 3, 2] : [5, 3]
  // From #41 each place joins the group of the place above it when their shares tie.
  const group: number[] = []
  for (const [i, v] of order.entries())
    group.push(i && Math.abs(q.crowd[v]! - q.crowd[order[i - 1]!]!) <= TIE ? group[i - 1]! : i)
  return guess.reduce((sum, option, position) => {
    const mine = group[order.indexOf(option)]
    const places = order.flatMap((v, i) =>
      n >= CHAINED
        ? group[i] === mine
          ? [i]
          : []
        : v === option || (!early && Math.abs(q.crowd[v]! - q.crowd[option]!) <= TIE)
          ? [i]
          : [],
    )
    return sum + (pay[Math.min(...places.map((i) => Math.abs(i - position)))] ?? 0)
  }, 0)
}
