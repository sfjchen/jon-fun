/**
 * Perceptle's seeded stimuli and error measures: the hash + mulberry32 generator, the five test generators drawn in the
 * publisher's order from one generator seeded with the plain date, and each test's raw error. Checked against the
 * game bundle of perceptle.net (served from perceptle.growagardenonline.com/game/assets/game-*.js): classes me (rng),
 * generators _e, Ze, Ge, Mn, pn, and the error measures Fe, Ke, je/He, wn, mn.
 */

import type { PerceptleVariant } from './perceptle'

const DEG = Math.PI / 180

export type Rng = {
  next: () => number
  range: (a: number, b: number) => number
  int: (a: number, b: number) => number
  pick: <T>(arr: readonly T[]) => T
  bool: () => boolean
  sign: () => 1 | -1
}

/** Creates a deterministic PRNG matching Perceptle's hash + mulberry32 generator. */
export function makeRng(seed: string): Rng {
  let a = 1779033703
  let b = 3144134277
  let c = 1013904242
  let d = 2773480762
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i)
    a = b ^ Math.imul(a ^ ch, 597399067)
    b = c ^ Math.imul(b ^ ch, 2869860233)
    c = d ^ Math.imul(c ^ ch, 951274213)
    d = a ^ Math.imul(d ^ ch, 2716044179)
  }
  a = Math.imul(c ^ (a >>> 18), 597399067)
  b = Math.imul(d ^ (b >>> 22), 2869860233)
  c = Math.imul(a ^ (c >>> 17), 951274213)
  d = Math.imul(b ^ (d >>> 19), 2716044179)
  let state = (a ^ b ^ c ^ d) | 0
  const next = () => {
    state = (state + 1831565813) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => Math.floor(lo + (hi + 1 - lo) * next()),
    pick: (arr) => arr[Math.floor(arr.length * next())]!,
    bool: () => next() < 0.5,
    sign: () => (next() < 0.5 ? 1 : -1),
  }
}

/** Reflects a value inside [lo, hi] for bouncing dots and ricocheting balls. */
export function bounceCoord(val: number, lo: number, hi: number): number {
  const span = hi - lo
  if (span <= 0) return lo
  const mod = (((val - lo) % (2 * span)) + 2 * span) % (2 * span)
  return lo + (mod <= span ? mod : 2 * span - mod)
}

export function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

export type CountStimulus = {
  n: number
  dots: Array<{ x: number; y: number }>
  vel: Array<{ x: number; y: number }>
  durationMs: number
}

export type TrackStimulus = {
  x0: number
  vx: number
  vy: number
  g: number
  T: number
  landingX: number
  bounces: number
}

export type AngleStimulus = {
  targetAngle: number
  frameAngle: number
  stripeOffsets: number[]
}

export type TempoStimulus = {
  bpm: number
  T: number
}

export type SplitStimulus = {
  label: string
  fromLeft: boolean
  x1: number
  x2: number
  targetX: number
}

/** Lays out n dots at least 16 apart, or returns null when a dot finds no free spot in 2,000 tries. */
function countLayout(rng: Rng, n: number): Array<{ x: number; y: number }> | null {
  const dots: Array<{ x: number; y: number }> = []
  for (let i = 0; i < n; i++) {
    let placed = false
    for (let attempt = 0; attempt < 2000 && !placed; attempt++) {
      const x = rng.range(55, 745)
      const y = rng.range(55, 445)
      placed = dots.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= 256)
      if (placed) dots.push({ x, y })
    }
    if (!placed) return null
  }
  return dots
}

/** Generates Count dots and optional Friday drift velocities, retrying a failed layout as the publisher does. */
export function genCount(rng: Rng, variant: PerceptleVariant): CountStimulus {
  const n = rng.int(45, 85)
  for (let attempt = 0; attempt < 100; attempt++) {
    const dots = countLayout(rng, n)
    if (!dots) continue
    const vel = dots.map(() => {
      if (variant !== 'friday') return { x: 0, y: 0 }
      const a = rng.range(0, 2 * Math.PI)
      const speed = rng.range(34, 76)
      return { x: Math.cos(a) * speed, y: Math.sin(a) * speed }
    })
    return { n, dots, vel, durationMs: variant === 'friday' ? 2600 : 2000 }
  }
  throw new Error('Perceptle count layout failed')
}

/** Generates Track projectile parameters and landing X. */
export function genTrack(rng: Rng, variant: PerceptleVariant): TrackStimulus {
  const friday = variant === 'friday'
  const g = friday ? 420 : 900
  for (let attempt = 0; attempt < 1000; attempt++) {
    const x0 = rng.range(60, 140)
    const speed = friday ? rng.range(560, 860) : rng.range(520, 650)
    const ang = (friday ? rng.range(42, 66) : rng.range(50, 70)) * DEG
    const vx = speed * Math.cos(ang)
    const vy = speed * Math.sin(ang)
    const T = (2 * vy) / g
    const rawX = x0 + vx * T
    if (450 - (vy * vy) / (2 * g) < 30) continue
    if (!friday) {
      if (rawX >= 450 && rawX <= 760) return { x0, vx, vy, g, T, landingX: rawX, bounces: 0 }
      continue
    }
    const dist = Math.abs(rawX - x0)
    const firstWall = rawX > x0 ? 776 - x0 : x0 - 24
    const bounces = dist <= firstWall ? 0 : 1 + Math.floor((dist - firstWall) / (776 - 24))
    const landingX = bounceCoord(rawX, 24, 776)
    if (bounces >= 1 && landingX >= 80 && landingX <= 720 && Math.abs(landingX - x0) > 120 && T <= 3) {
      return { x0, vx, vy, g, T, landingX, bounces }
    }
  }
  return { x0: 100, vx: 260, vy: 500, g, T: 1000 / g, landingX: 520, bounces: 0 }
}

/** Generates Angle target degrees and tilted background frame. */
export function genAngle(rng: Rng, variant: PerceptleVariant): AngleStimulus {
  const targetAngle = variant === 'friday' ? rng.int(400, 1040) : rng.int(5, 355)
  const frameAngle = rng.sign() * rng.range(8, 15)
  const stripeCount = rng.int(2, 3)
  const stripeOffsets = Array.from({ length: stripeCount }, () => rng.range(-190, 190))
  return { targetAngle, frameAngle, stripeOffsets }
}

/** Generates Tempo BPM and beat period in milliseconds. */
export function genTempo(rng: Rng): TempoStimulus {
  const bpm = rng.int(75, 130)
  return { bpm, T: 60000 / bpm }
}

/** Generates Split target fraction/percent and line bounds. */
export function genSplit(rng: Rng, variant: PerceptleVariant): SplitStimulus {
  const friday = variant === 'friday'
  const fracs: Array<[number, number]> = []
  for (let d = 3; d <= 15; d++) {
    for (let n = 1; n < d; n++) {
      const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y))
      if (gcd(n, d) !== 1 || n * 2 === d) continue
      if (n / d >= 0.15 && n / d <= 0.85) fracs.push([n, d])
    }
  }
  const fridayFracs: Array<[number, number]> = [
    [6, 5],
    [5, 4],
    [9, 7],
    [4, 3],
    [11, 8],
    [7, 5],
    [3, 2],
    [8, 5],
  ]
  // The publisher draws this roll on Fridays too, where it is unused.
  const roll = rng.next()
  const usePct = !friday && roll < 0.25
  let num: number
  let den: number
  if (usePct) {
    den = 100
    const v = rng.int(15, 84)
    num = v >= 50 ? v + 1 : v
  } else {
    ;[num, den] = rng.pick(friday ? fridayFracs : fracs)
  }
  const fromLeft = rng.bool()
  const x1 = friday ? 240 : 100
  const x2 = friday ? 560 : 700
  const ratio = num / den
  const targetX = fromLeft ? x1 + ratio * (x2 - x1) : x2 - ratio * (x2 - x1)
  return {
    label: usePct ? `${num}%` : `${num}/${den}`,
    fromLeft,
    x1,
    x2,
    targetX,
  }
}

/** Draws the day's 5 stimuli in the publisher's order from 1 generator seeded with the plain date. */
export function perceptleStimuli(seed: string, variant: PerceptleVariant) {
  const rng = makeRng(seed)
  const count = genCount(rng, variant)
  const track = genTrack(rng, variant)
  const angle = genAngle(rng, variant)
  const tempo = genTempo(rng)
  return { count, track, angle, tempo, split: genSplit(rng, variant) }
}

/** Returns Count's raw error: how far the guess is from the dot count, as a share of it. */
export function countError(guess: number, n: number): number {
  return Math.abs(guess - n) / n
}

/** Returns Track's raw error: the distance in pixels from the click to the landing spot. */
export function trackError(clickX: number, landingX: number): number {
  return Math.abs(clickX - landingX)
}

/** Returns Angle's raw error in degrees: the short way round on normal days, the unwound turns on Fridays. */
export function angleError(finalDeg: number, target: number, friday: boolean): number {
  return friday ? Math.abs(finalDeg - target) : Math.min(normDeg(finalDeg - target), 360 - normDeg(finalDeg - target))
}

/** Returns Split's raw error: the distance from the mark to the target as a share of the line length. */
export function splitError(markX: number, targetX: number, span: number): number {
  return Math.abs(markX - targetX) / span
}

/**
 * Returns Tempo's raw error in ms, 0.6 * drift + 0.4 * jitter. The silent taps are compared with the beats that would
 * have followed the last one (shifted by the mean offset of the guided taps), after removing whole-beat slips.
 */
export function tempoError(
  beats: readonly number[],
  guided: readonly number[],
  silent: readonly number[],
  T: number,
  offsetBeats: number,
) {
  const lastBeat = beats[beats.length - 1] ?? 0
  let anchor = lastBeat
  if (guided.length > 0) {
    const offsets = guided.map((tap) => {
      let best = Infinity
      for (const b of beats) {
        if (Math.abs(tap - b) < Math.abs(best)) best = tap - b
      }
      return best
    })
    anchor = lastBeat + offsets.reduce((s, v) => s + v, 0) / offsets.length
  }
  const diffs = silent.map((tap, i) => tap - (anchor + (i + offsetBeats) * T))
  const mean = diffs.reduce((s, v) => s + v, 0) / diffs.length
  const slip = Math.round(mean / T)
  const adj = diffs.map((d) => d - slip * T)
  const driftVal = mean - slip * T
  const drift = Math.abs(driftVal)
  const jitter = Math.sqrt(adj.reduce((s, v) => s + (v - driftVal) ** 2, 0) / adj.length)
  return { rawErr: 0.6 * drift + 0.4 * jitter, drift, jitter }
}
