/**
 * Shared game logic, constants, and replay scoring for Statlas.
 */
import type { StatlasRound } from '@/lib/publisher-editions/formats'

export const STATLAS_ROUNDS = 5
export const STATLAS_POINTS_PER_ROUND = 100
export const STATLAS_MAX_SCORE = STATLAS_ROUNDS * STATLAS_POINTS_PER_ROUND
export const STATLAS_NORTH_DURATION_MS = 650

export type StatlasVec3 = [number, number, number]

const RAD = Math.PI / 180

/** Computes the dot product of two 3D vectors. */
export function dotVec3(a: StatlasVec3, b: StatlasVec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/** Computes the cross product of two 3D vectors. */
export function crossVec3(a: StatlasVec3, b: StatlasVec3): StatlasVec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/** Normalizes a 3D vector to unit length. */
export function unitVec3(a: StatlasVec3): StatlasVec3 {
  const n = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}

/** Rotates vector `v` around unit `axis` by `theta` radians via Rodrigues' formula. */
export function rotateVec3(v: StatlasVec3, axis: StatlasVec3, theta: number): StatlasVec3 {
  const c = Math.cos(theta)
  const s = Math.sin(theta)
  const k = dotVec3(axis, v) * (1 - c)
  const cr = crossVec3(axis, v)
  return [v[0] * c + cr[0] * s + axis[0] * k, v[1] * c + cr[1] * s + axis[1] * k, v[2] * c + cr[2] * s + axis[2] * k]
}

/** Converts geographic (lat, lon) in degrees to a unit sphere vector. */
export function latLonToVec3(lat: number, lon: number): StatlasVec3 {
  const phi = lat * RAD
  const lam = lon * RAD
  const cp = Math.cos(phi)
  return [cp * Math.cos(lam), Math.sin(phi), cp * Math.sin(lam)]
}

/** Converts a unit sphere vector back to geographic (lat, lon) in degrees. */
export function vec3ToLatLon(p: StatlasVec3): { lat: number; lon: number } {
  const u = unitVec3(p)
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, u[1]))) / RAD,
    lon: Math.atan2(u[2], u[0]) / RAD,
  }
}

/** Computes the local geographic north tangent vector at unit point `p`, matching GlobeTrotter.north. */
export function northOfVec3(p: StatlasVec3): StatlasVec3 {
  const nx = -p[0] * p[1]
  const ny = 1 - p[1] * p[1]
  const nz = -p[2] * p[1]
  const n = Math.hypot(nx, ny, nz)
  return n > 1e-7 ? [nx / n, ny / n, nz / n] : [1, 0, 0]
}

/** Orbits camera `(front, up)` by `(dx, dy)` radians using parallel transport, matching GlobeTrotter.orbitCamera. */
export function orbitStatlasCamera(
  front: StatlasVec3,
  up: StatlasVec3,
  dx: number,
  dy: number,
): { front: StatlasVec3; up: StatlasVec3 } {
  const right = unitVec3(crossVec3(front, up))
  const nextFront = unitVec3(rotateVec3(rotateVec3(front, up, dx), right, dy))
  const rotatedUp = rotateVec3(up, right, dy)
  const d = dotVec3(rotatedUp, nextFront)
  const orthoUp = unitVec3([
    rotatedUp[0] - nextFront[0] * d,
    rotatedUp[1] - nextFront[1] * d,
    rotatedUp[2] - nextFront[2] * d,
  ])
  return { front: nextFront, up: orthoUp }
}

/** Returns the signed roll angle in radians from `up` to true geographic north around `front`. */
export function statlasNorthRoll(front: StatlasVec3, up: StatlasVec3): number {
  const targetUp = northOfVec3(front)
  return Math.atan2(dotVec3(front, crossVec3(up, targetUp)), dotVec3(up, targetUp))
}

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
