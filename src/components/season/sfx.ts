/*
 * Sounds for the seasonal doodles, 1 per material, synthesized from the sound engine's kit so they share its key,
 * volume, mute and gesture rules. Each doodle rings under its own rate-limit key, so batting 2 ornaments in a row
 * plays both. `size` runs 0 (small, bright) to 1 (big, low) and `force` 0 (a brush) to 1 (a hard swat).
 */

import { playSynth, type Kit } from '@/lib/sound'

/** Names what a doodle is made of, which picks its sound. */
export type Material =
  | 'glass'
  | 'star'
  | 'jingle'
  | 'clink'
  | 'paper'
  | 'leaf'
  | 'wood'
  | 'pop'
  | 'boing'
  | 'drum'
  | 'gong'
  | 'tick'
  | 'horn'
  | 'whoosh'
  | 'drip'
  | 'pluck'
  | 'chirp'
  | 'coin'
  | 'splash'
  | 'sparkle'
  | 'ghost'
  | 'windchime'
  | 'thud'
  | 'squeak'

type Recipe = (k: Kit, t: number, f: number) => void

/** Pentatonic pitches (C5 up) that sizes map onto, so every doodle stays in the site's key. */
const NOTES = [1046.5, 880, 783.99, 659.25, 587.33, 523.25, 440, 392, 329.63]

/** Maps each material to its recipe, given a base pitch `f` picked from the doodle's size. */
const RECIPES: Record<Material, Recipe> = {
  glass: (k, t, f) => {
    k.bell(t, f, 1.1, 0.11)
    k.tone(t, f * 4.2, 0.12, 0.025, 'sine')
  },
  star: (k, t, f) => {
    k.bell(t, f * 2, 0.6, 0.07)
    k.bell(t + 0.07, f * 2.52, 0.5, 0.05)
    k.tone(t + 0.12, f * 3, 0.25, 0.025, 'triangle')
  },
  jingle: (k, t, f) => {
    for (let i = 0; i < 4; i++) {
      k.tone(t + i * 0.035 + k.rr(0, 0.02), f * k.rr(2.9, 3.3), 0.16, 0.035, 'square')
      k.hiss(t + i * 0.035, 0.05, 0.05, 'highpass', 7000, 7000, 0.7)
    }
  },
  clink: (k, t, f) => {
    k.tone(t, f * 2.4, 0.5, 0.06, 'sine')
    k.tone(t, f * 3.7, 0.3, 0.035, 'sine')
    k.tone(t + 0.09, f * 2.45, 0.4, 0.04, 'sine')
  },
  paper: (k, t) => k.hiss(t, k.rr(0.08, 0.13), 0.16, 'bandpass', k.rr(4200, 5600), k.rr(2600, 3200), 0.9),
  leaf: (k, t) => {
    k.hiss(t, 0.09, 0.08, 'bandpass', k.rr(3000, 4000), 2200, 1.4)
    k.hiss(t + 0.06, 0.12, 0.07, 'bandpass', k.rr(2400, 3200), 1800, 1.4)
  },
  wood: (k, t, f) => {
    k.tone(t, f * 0.75, 0.09, 0.16, 'triangle', 0.9)
    k.hiss(t, 0.03, 0.08, 'bandpass', 1800, 1200, 2)
  },
  pop: (k, t, f) => k.tone(t, f * 0.4, 0.09, 0.17, 'sine', 2.2),
  boing: (k, t, f) => k.tone(t, f * 0.3, 0.38, 0.12, 'triangle', 2.4, 0.01),
  drum: (k, t, f) => {
    k.tone(t, f * 0.18, 0.22, 0.22, 'sine', 0.55)
    k.hiss(t, 0.06, 0.07, 'lowpass', 900, 400, 0.7)
  },
  gong: (k, t, f) => {
    k.tone(t, f * 0.25, 1.6, 0.1, 'sine', 0.985, 0.02)
    k.tone(t, f * 0.25 * 2.76, 1.1, 0.04, 'sine', 0.99, 0.02)
    k.tone(t, f * 0.25 * 5.4, 0.6, 0.02, 'sine', 1, 0.02)
  },
  tick: (k, t) => {
    k.tone(t, 1320, 0.03, 0.06, 'square')
    k.tone(t + 0.14, 1180, 0.03, 0.05, 'square')
  },
  horn: (k, t, f) => {
    k.tone(t, f * 0.5, 0.32, 0.06, 'sawtooth', 1.12, 0.02)
    k.tone(t, f * 0.502, 0.32, 0.04, 'square', 1.12, 0.02)
  },
  whoosh: (k, t) => k.hiss(t, 0.3, 0.12, 'bandpass', 500, 2600, 0.6),
  drip: (k, t, f) => k.tone(t, f * 0.9, 0.12, 0.13, 'sine', 1.9),
  pluck: (k, t, f) => {
    k.tone(t, f * 0.5, 0.5, 0.11, 'triangle', 0.998, 0.002)
    k.tone(t, f, 0.25, 0.04, 'sine')
  },
  chirp: (k, t, f) => {
    k.tone(t, f * 2.6, 0.07, 0.05, 'sine', 1.35)
    k.tone(t + 0.09, f * 2.9, 0.08, 0.05, 'sine', 1.3)
  },
  coin: (k, t, f) => {
    k.tone(t, f * 1.9, 0.08, 0.06, 'square')
    k.tone(t + 0.07, f * 2.53, 0.35, 0.06, 'square')
  },
  splash: (k, t) => {
    k.hiss(t, 0.22, 0.13, 'bandpass', 1200, 400, 0.8)
    k.hiss(t + 0.02, 0.12, 0.05, 'highpass', 5000, 3000, 0.7)
  },
  sparkle: (k, t, f) => {
    for (let i = 0; i < 5; i++) k.tone(t + i * 0.045, f * k.rr(2.4, 4), 0.12, 0.03, 'sine')
  },
  ghost: (k, t, f) => {
    k.tone(t, f * 0.5, 0.7, 0.06, 'sine', 0.7, 0.08)
    k.tone(t + 0.04, f * 0.506, 0.65, 0.04, 'sine', 0.7, 0.08)
  },
  windchime: (k, t, f) => {
    for (let i = 0; i < 3; i++) k.bell(t + i * k.rr(0.08, 0.16), f * [1, 1.335, 1.5][i]! * 1.5, 0.9, 0.05)
  },
  thud: (k, t, f) => {
    k.tone(t, f * 0.15, 0.14, 0.2, 'sine', 0.6)
    k.hiss(t, 0.05, 0.06, 'lowpass', 700, 300, 0.7)
  },
  squeak: (k, t, f) => k.tone(t, f * 1.6, 0.12, 0.05, 'triangle', 1.6, 0.01),
}

/**
 * Plays a doodle's material sound under the key `id`, pitched by `size` and scaled by `force`. Silent until the
 * visitor's first tap or click, like every site sound.
 */
export function ring(id: string, m: Material, size = 0.5, force = 0.6) {
  const s = Math.max(0, Math.min(1, size))
  const f = NOTES[Math.round(s * (NOTES.length - 1))]!
  const gain = 0.35 + 0.65 * Math.max(0, Math.min(1, force))
  playSynth(`season:${id}`, (k, t) => RECIPES[m](k, t, f), { gain })
}
