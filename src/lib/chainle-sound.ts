/**
 * Chainle's sound, ported from chainle.io's default chain voice (partial ratios, decays, gains and delays kept).
 * The chain skins' alternate voices and the rattle and count-up tick cues are not ported. Jangle uses 1 partial per
 * ping and at most 6 pings so it stays under the engine's 10-voice cap. The mute key and format match the original
 * ("chainle:muted", "1" when muted, sound on by default).
 */

import { createMute } from '@/lib/clone-mute'
import type { Kit } from '@/lib/sound'

export const chainleMute = createMute('chainle:muted', '1', '0')

type Cue =
  | 'link'
  | 'latch'
  | 'slack'
  | 'miss'
  | 'cast'
  | 'arrive'
  | 'key'
  | 'hover'
  | 'press'
  | 'error'
  | 'grab'
  | 'jangle'
  | 'finale'

const PARTIALS = [1, 2.76, 5.4, 8.93]
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19]

/** Plays a tone like the original's Z(f, {at, gain, attack, decay, type, glideTo}). */
const z = (k: Kit, t: number, f: number, at: number, gain: number, decay: number, type?: OscillatorType, to = 0) =>
  k.tone(t + at, f, decay + 0.002, gain, type, to ? to / f : 1)

/** Plays a noise burst like the original's Hp(e, {at, gain, decay, filter, freq, q}). */
const nz = (
  k: Kit,
  t: number,
  at: number,
  gain: number,
  decay: number,
  filter: BiquadFilterType,
  freq: number,
  q = 0.7,
) => k.hiss(t + at, decay, gain, filter, freq, freq, q)

/** Plays an inharmonic bell stack like the original's Wp(e, f, gain, decay, at). */
const bellStack = (k: Kit, t: number, f: number, gain: number, decay: number, at = 0) =>
  PARTIALS.forEach((r, i) => f * r <= 14000 && z(k, t, f * r, at, gain / (i * 1.6 + 1), decay / (i * 0.7 + 1)))

/** Returns a random factor within +-x of 1. */
const jit = (k: Kit, x: number) => 1 + k.rr(-x, x)

const CUES: Record<Cue, (k: Kit, t: number, e: number) => void> = {
  link: (k, t, e) => {
    bellStack(k, t, 880 * 2 ** ((LADDER[Math.min(e, LADDER.length - 1)] ?? 0) / 12) * jit(k, 0.012), 0.22, 0.07)
    nz(k, t, 0, 0.05, 0.018, 'highpass', 6000)
  },
  latch: (k, t) => {
    z(k, t, 150, 0, 0.5, 0.28, 'sine', 55)
    nz(k, t, 0, 0.35, 0.07, 'bandpass', 2400, 1.2)
    bellStack(k, t, 520, 0.16, 0.5, 0.01)
    ;[1046.5, 1318.5, 1568, 2093].forEach((f, i) => z(k, t, f, 0.06 + i * 0.045, 0.07, 1.6, 'triangle'))
  },
  slack: (k, t) => {
    z(k, t, 220, 0, 0.16, 0.35, 'triangle', 140)
    nz(k, t, 0, 0.08, 0.12, 'lowpass', 700)
  },
  miss: (k, t) => {
    z(k, t, 180, 0, 0.14, 0.3, 'triangle', 90)
    z(k, t, 135, 0.12, 0.1, 0.4, 'triangle', 70)
  },
  cast: (k, t) => {
    nz(k, t, 0, 0.07, 0.22, 'bandpass', 1400, 0.6)
    z(k, t, 660, 0, 0.05, 0.12, 'sine', 990)
  },
  arrive: (k, t) => {
    nz(k, t, 0, 0.05, 0.35, 'bandpass', 900, 0.5)
    bellStack(k, t, 392, 0.05, 0.4, 0.08)
    bellStack(k, t, 587, 0.04, 0.4, 0.16)
  },
  key: (k, t) => nz(k, t, 0, 0.03 * jit(k, 0.3), 0.012, 'highpass', 4500 * jit(k, 0.15)),
  hover: (k, t) => z(k, t, 1760 * jit(k, 0.02), 0, 0.018, 0.05),
  press: (k, t) => {
    z(k, t, 880, 0, 0.09, 0.09, 'sine', 1320)
    nz(k, t, 0, 0.04, 0.02, 'highpass', 5000)
  },
  error: (k, t) =>
    [0, 0.11].forEach((at) => {
      z(k, t, 240, at, 0.14, 0.07, 'triangle', 200)
      nz(k, t, at, 0.09, 0.04, 'bandpass', 700, 1)
    }),
  grab: (k, t) => {
    bellStack(k, t, 640 * jit(k, 0.05), 0.06, 0.18)
    nz(k, t, 0, 0.06, 0.03, 'bandpass', 3200, 1.5)
  },
  jangle: (k, t, e) => {
    const n = 4 + Math.round(e * 2)
    for (let i = 0; i < n; i++) {
      const at = i * 0.028 + k.rr(0, 0.022) + (i / n) ** 1.6 * 0.12,
        a = 1 - i / (n + 1)
      z(k, t, k.rr(1100, 3000), at, (0.03 + e * 0.08) * a, 0.16 + e * 0.12)
      if (i % 2 === 0) nz(k, t, at, (0.02 + e * 0.05) * a, 0.014, 'highpass', 5500 * jit(k, 0.2))
    }
  },
  finale: (k, t, e) => {
    const notes =
      e >= 0.65 ? [523.25, 659.25, 783.99, 1046.5] : e >= 0.3 ? [440, 554.37, 659.25] : [392, 466.16, 587.33]
    notes.forEach((f, i) => z(k, t, f, i * 0.09, 0.08, 1.8, 'triangle'))
    bellStack(k, t, 261.6, 0.08, 1.2, 0.02)
  },
}

/** Plays one of the original's cues (`e` is the link number, release energy or score ratio) when sound is on. */
export const chainleSfx = (cue: Cue, e = 0) => chainleMute.play(`ch-${cue}`, (k, t) => CUES[cue](k, t, e))
