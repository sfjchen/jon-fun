/**
 * Replays Worldle country guesses with distance, bearing, proximity and 6-guess scoring. Rules checked against the
 * publisher's bundle worldle.teuteuf.fr/static/js/main.fe140e7f.js (see tests/worldle.test.ts).
 */

import countries from '../../data/worldle/countries.json'

export const WORLDLE_MAX_GUESSES = 6
export const WORLDLE_MAX_DISTANCE = 20_000_000
export const WORLDLE_RUN_PREFIX = 'worldle:v1'
const EARTH_RADIUS = 6_378_137
const COMPASS: readonly WorldleDirection[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

export type WorldleCountry = {
  code: string
  name: string
  latitude: number
  longitude: number
}

export type WorldleDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'

export const WORLDLE_ARROW: Record<WorldleDirection, string> = {
  N: '⬆️',
  NE: '↗️',
  E: '➡️',
  SE: '↘️',
  S: '⬇️',
  SW: '↙️',
  W: '⬅️',
  NW: '↖️',
}

export type WorldleAttempt = {
  code: string
  name: string
  distance: number
  direction: WorldleDirection
  proximity: number
}

export const WORLDLE_COUNTRIES: readonly WorldleCountry[] = countries

const COUNTRY_BY_CODE = new Map(WORLDLE_COUNTRIES.map((country) => [country.code, country]))

/** Returns the browser storage key for one day's Worldle run. */
export function worldleRunKey(day: string): string {
  return `${WORLDLE_RUN_PREFIX}:${day}:${day}`
}

/** Returns the territory metadata for an ISO-like two-letter code. */
export function worldleCountry(code: string): WorldleCountry | undefined {
  return COUNTRY_BY_CODE.get(code.trim().toUpperCase())
}

/** Returns the publisher's silhouette SVG URL for a territory code. */
export function worldleShapeUrl(code: string): string {
  return `https://cdn-assets.teuteuf.fr/data/common/country-shapes/${code.toLowerCase()}.svg`
}

/** Computes spherical surface distance in meters matching Worldle's geolib calculation. */
export function worldleDistance(from: WorldleCountry, to: WorldleCountry): number {
  if (from.code === to.code) return 0
  const rad = Math.PI / 180
  const lat1 = from.latitude * rad
  const lat2 = to.latitude * rad
  const dLon = (to.longitude - from.longitude) * rad
  const cos = Math.min(
    1,
    Math.max(-1, Math.sin(lat1) * Math.sin(lat2) + Math.cos(lat1) * Math.cos(lat2) * Math.cos(dLon)),
  )
  return Math.round(Math.acos(cos) * EARTH_RADIUS)
}

/** Computes the 8-point rhumb-line compass direction from a guess to the target territory. */
export function worldleDirection(from: WorldleCountry, to: WorldleCountry): WorldleDirection {
  const rad = Math.PI / 180
  const lat1 = from.latitude * rad
  const lat2 = to.latitude * rad
  let dLon = (to.longitude - from.longitude) * rad
  if (Math.abs(dLon) > Math.PI) {
    dLon = dLon > 0 ? -(2 * Math.PI - dLon) : 2 * Math.PI + dLon
  }
  const dPhi = Math.log(Math.tan(lat2 / 2 + Math.PI / 4) / Math.tan(lat1 / 2 + Math.PI / 4))
  const bearing = ((Math.atan2(dLon, dPhi) * 180) / Math.PI + 360) % 360
  return COMPASS[Math.round(bearing / 45) % 8]!
}

/** Converts a distance in meters into Worldle's integer proximity percentage (0 to 100). */
export function worldleProximity(distanceMeters: number): number {
  return Math.floor((Math.max(WORLDLE_MAX_DISTANCE - distanceMeters, 0) / WORLDLE_MAX_DISTANCE) * 100)
}

/** Formats a proximity percentage as five Worldle emoji squares. */
export function worldleSquares(proximity: number): string {
  const green = Math.floor(proximity / 20)
  const yellow = proximity - 20 * green >= 10 ? 1 : 0
  return '🟩'.repeat(green) + '🟨'.repeat(yellow) + '⬛'.repeat(5 - green - yellow)
}

/**
 * Replays ordered Worldle country-code guesses against a target territory. Scores 7 minus guess count on a win (6
 * down to 1) and 0 on a 6-guess loss, or returns an error message when the run is invalid or unfinished.
 */
export function replayWorldle(
  targetCode: string,
  guesses: readonly string[],
): { score: number; solved: boolean; attempts: WorldleAttempt[] } | string {
  const target = worldleCountry(targetCode)
  if (!target) return 'Unknown Worldle target territory'
  if (guesses.length === 0 || guesses.length > WORLDLE_MAX_GUESSES) {
    return 'Worldle needs 1 to 6 guesses'
  }
  const seen = new Set<string>()
  const attempts: WorldleAttempt[] = []
  let solved = false
  for (const [i, raw] of guesses.entries()) {
    if (solved) return 'Worldle cannot accept guesses after solving'
    const guess = worldleCountry(raw)
    if (!guess) return `Unknown Worldle country: ${raw}`
    if (seen.has(guess.code)) return `Duplicate Worldle guess: ${guess.code}`
    seen.add(guess.code)
    const distance = worldleDistance(guess, target)
    attempts.push({
      code: guess.code,
      name: guess.name,
      distance,
      direction: worldleDirection(guess, target),
      proximity: worldleProximity(distance),
    })
    if (guess.code === target.code) {
      solved = true
      if (i !== guesses.length - 1) return 'Worldle cannot accept guesses after solving'
    }
  }
  if (!solved && guesses.length < WORLDLE_MAX_GUESSES) return 'Worldle run is unfinished'
  return {
    score: solved ? WORLDLE_MAX_GUESSES + 1 - guesses.length : 0,
    solved,
    attempts,
  }
}

/**
 * Formats the share summary for a completed Worldle edition like the publisher's own text: header with the edition
 * number (days since 2022-01-21), DD.MM.YYYY date, guess count and best proximity, then one row of squares plus
 * direction arrow (a party popper on the hit) per guess. The publisher's streak and bonus lines are left out.
 */
export function worldleShareText(puzzle: { date: string; countryCode: string }, guesses: readonly string[]): string {
  const replayed = replayWorldle(puzzle.countryCode, guesses)
  if (typeof replayed === 'string') return ''
  const num = Math.floor((Date.parse(puzzle.date) - Date.parse('2022-01-21')) / 86_400_000)
  const [y, m, d] = puzzle.date.split('-')
  const best = Math.max(...replayed.attempts.map((a) => a.proximity))
  const rows = replayed.attempts.map(
    (a) => worldleSquares(a.proximity) + (a.distance === 0 ? '🎉' : WORLDLE_ARROW[a.direction]),
  )
  const n = replayed.solved ? guesses.length : 'X'
  return [
    `#Worldle #${num} (${d}.${m}.${y}) ${n}/${WORLDLE_MAX_GUESSES} (${best}%)`,
    ...rows,
    'sfjc.dev/games/worldle',
  ].join('\n')
}
