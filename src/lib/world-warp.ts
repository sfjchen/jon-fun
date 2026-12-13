/**
 * Game rules, types, and move replay for World Warp, where players identify which statistic
 * a cartogram-warped world map represents across 5 daily rounds.
 */

export const WORLD_WARP_ROUNDS = 5
export const WORLD_WARP_CHOICES = 4
export const WORLD_WARP_POINTS_PER_ROUND = 100
export const WORLD_WARP_MAX_POINTS = WORLD_WARP_ROUNDS * WORLD_WARP_POINTS_PER_ROUND

export type WorldWarpChoice = {
  id: string
  title: string
  year: number | null
  unit: string | null
  topic: string | null
  organization: string | null
  explanation: string | null
}

export type WorldWarpCountry = {
  d: string
  enlarged?: boolean
  targetShare?: number | null
}

export type WorldWarpCountryMeta = {
  name: string
  continent: string
}

export type WorldWarpRound = {
  number: number
  width: number
  height: number
  countries: Record<string, WorldWarpCountry>
  correctIndex: number
  choices: WorldWarpChoice[]
}

export type WorldWarpPuzzle = {
  day: string
  countryMeta: Record<string, WorldWarpCountryMeta>
  rounds: WorldWarpRound[]
  referenceCountries?: Record<string, string>
}

/**
 * Replays a sequence of 5 choice indices (0..3) against the round answers and returns
 * the per-round correctness, total correct count, and score (0..5).
 */
export function replayWorldWarp(
  rounds: Pick<WorldWarpRound, 'correctIndex'>[],
  picks: number[],
): { score: number; correctCount: number; results: boolean[] } | string {
  if (rounds.length !== WORLD_WARP_ROUNDS) return 'Invalid World Warp puzzle'
  if (picks.length !== WORLD_WARP_ROUNDS) return 'Expected 5 round picks'
  const results: boolean[] = []
  let correctCount = 0
  for (let i = 0; i < WORLD_WARP_ROUNDS; i++) {
    const pick = picks[i]
    const round = rounds[i]
    if (pick === undefined || !round || !Number.isInteger(pick) || pick < 0 || pick >= WORLD_WARP_CHOICES) {
      return `Invalid choice index at round ${i + 1}`
    }
    const ok = pick === round.correctIndex
    if (ok) correctCount++
    results.push(ok)
  }
  return { score: correctCount, correctCount, results }
}
