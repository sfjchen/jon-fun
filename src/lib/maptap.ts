/** Replays MapTap globe-tap coordinates against a dated five-round sheet. */

import type { MapTapEdition } from './publisher-editions/formats'

export const MAPTAP_ROUNDS = 5
/** How many times each round's 0-to-100 score counts toward the total, as the publisher weights them. */
export const MAPTAP_WEIGHTS = [1, 1, 2, 3, 3] as const
export const MAPTAP_MAX = 1000
export const MAPTAP_FLOOR_CAP = 80
export const MAPTAP_MAX_DISTANCE_KM = 16250
export const MAPTAP_ZERO_CUTOFF_KM = 16750
export const MAPTAP_RUN_PREFIX = 'maptap:v1'
const EARTH_RADIUS_KM = 6371

export type MapTapCity = MapTapEdition['cities'][number]
/** A tap, with the floor the server found for it once the round is revealed (see `maptap-floor.ts`). */
export type MapTapGuess = { lat: number; lng: number; floor?: number }
export type MapTapRoundResult = { id: string; name: string; distanceKm: number; score: number }

/** Returns the browser storage key for one day's MapTap run. */
export function maptapRunKey(day: string): string {
  return `${MAPTAP_RUN_PREFIX}:${day}:${day}`
}

/** Computes rounded great-circle distance in kilometers using MapTap's Haversine formula. */
export function maptapDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(EARTH_RADIUS_KM * c)
}

/**
 * Converts a kilometer distance into MapTap's 0-to-100 round score. A floor (25 in the target's country, 10 in its
 * continent) rescales the score up from that floor, capped at 80, and never lowers a better distance score.
 */
export function maptapRoundScore(
  distanceKm: number,
  floor = 0,
  cap = MAPTAP_FLOOR_CAP,
): { floatScore: number; score: number } {
  const floatScore =
    distanceKm >= MAPTAP_MAX_DISTANCE_KM
      ? distanceKm < MAPTAP_ZERO_CUTOFF_KM
        ? 0.01
        : 0
      : Math.exp(-(distanceKm / MAPTAP_MAX_DISTANCE_KM) * 3.5)
  const base = Math.round(Math.max(0, Math.min(100, 100 * floatScore)))
  return {
    floatScore,
    score: Math.round(Math.max(base, Math.min(floor + (base / 100) * (100 - floor), cap))),
  }
}

/** Returns the five target cities ordered by `readOrder`. */
export function maptapOrderedCities({ cities, readOrder }: Pick<MapTapEdition, 'cities' | 'readOrder'>): MapTapCity[] {
  const byId = new Map(cities.map((city) => [city.id, city]))
  return readOrder.map((id) => byId.get(id)!)
}

/**
 * Replays five coordinate taps against a MapTap sheet and returns the weighted 0-to-1000 total score. Each tap's
 * `floor` is applied as given, so the server sets it from the outlines before it replays a run.
 */
export function replayMapTap(
  puzzle: Pick<MapTapEdition, 'cities' | 'readOrder' | 'scoring'>,
  taps: readonly MapTapGuess[],
): { score: number; rounds: MapTapRoundResult[] } | string {
  if (taps.length !== MAPTAP_ROUNDS) return 'MapTap needs five taps'
  const ordered = maptapOrderedCities(puzzle)
  const rounds: MapTapRoundResult[] = []
  let total = 0
  for (const [i, tap] of taps.entries()) {
    if (
      !Number.isFinite(tap.lat) ||
      !Number.isFinite(tap.lng) ||
      tap.lat < -90 ||
      tap.lat > 90 ||
      tap.lng < -180 ||
      tap.lng > 180
    ) {
      return 'MapTap tap coordinates must be valid latitude/longitude'
    }
    const city = ordered[i]!
    const distanceKm = maptapDistanceKm(tap.lat, tap.lng, city.lat, city.lng)
    const { score } = maptapRoundScore(distanceKm, tap.floor, puzzle.scoring?.roundScoring.scoreCap)
    total += score * MAPTAP_WEIGHTS[i]!
    rounds.push({ id: city.id, name: city.name, distanceKm, score })
  }
  return { score: total, rounds }
}

/** Formats the share summary for a completed MapTap edition. */
export function maptapShareText(
  puzzle: Pick<MapTapEdition, 'cities' | 'readOrder' | 'scoring'> & { date: string; editionId: number | string },
  taps: readonly MapTapGuess[],
): string {
  const replayed = replayMapTap(puzzle, taps)
  if (typeof replayed === 'string') return ''
  const marks = replayed.rounds
    .map((r) => (r.score === 100 ? '🎯' : r.score >= 80 ? '🟩' : r.score >= 50 ? '🟨' : '🟥'))
    .join('')
  return `MapTap #${puzzle.editionId} · ${puzzle.date}\n${marks}\n${replayed.score}/${MAPTAP_MAX} · sfjc.dev/games/maptap`
}
