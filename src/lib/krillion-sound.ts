/**
 * Krillion's sound, ported from krillion.io's synthesized cue table (frequencies, durations, peaks and delays kept).
 * The original's per-tone lowpass has no kit equivalent and is dropped; its noise bursts that pair a lowpass with a
 * highpass become a bandpass at their geometric mean. The mute key and format match the original ("krillion-muted",
 * "1" when muted, sound on by default).
 */

import { createMute } from '@/lib/clone-mute'
import type { Kit } from '@/lib/sound'

export const krillionMute = createMute('krillion-muted', '1', '0')

type Cue =
  | 'submit'
  | 'reject'
  | 'tierline'
  | 'sink'
  | 'land_small'
  | 'land_big'
  | 'krillion'
  | 'miss'
  | 'tick'
  | 'surface'
  | 'descend'
  | 'begin'

/** Plays an arpeggio of triangle notes `step` seconds apart. */
const arp = (k: Kit, t: number, fs: number[], step: number, dur: number, peak: number) =>
  fs.forEach((f, i) => k.tone(t + i * step, f, dur, peak, 'triangle'))

const CUES: Record<Cue, (k: Kit, t: number) => void> = {
  submit: (k, t) => k.tone(t, 1150, 0.16, 0.16),
  reject: (k, t) => {
    k.hiss(t, 0.22, 0.2, 'lowpass', 420, 420)
    k.tone(t, 150, 0.36, 0.22, 'sine', 62 / 150)
  },
  tierline: (k, t) => k.tone(t, 780, 0.07, 0.13, 'triangle', 2),
  sink: (k, t) => {
    k.tone(t, 1150, 0.7, 0.1)
    k.hiss(t, 1.3, 0.16, 'lowpass', 1400, 180)
    k.tone(t, 300, 1.3, 0.1, 'sine', 60 / 300)
  },
  land_small: (k, t) => {
    k.tone(t, 140, 0.25, 0.28, 'sine', 0.5)
    k.hiss(t, 0.14, 0.1, 'lowpass', 500, 500)
  },
  land_big: (k, t) => {
    k.tone(t, 80, 0.6, 0.38, 'sine', 45 / 80)
    k.hiss(t + 0.02, 0.7, 0.18, 'lowpass', 900, 200)
    k.tone(t + 0.15, 523, 0.4, 0.09, 'triangle')
  },
  krillion: (k, t) => {
    k.tone(t, 60, 1.2, 0.34, 'sine', 40 / 60)
    arp(k, t, [784, 988, 1175, 1568], 0.13, 0.7, 0.15)
    k.hiss(t + 0.3, 1.4, 0.05, 'bandpass', 1732, 1732, 1.2)
  },
  miss: (k, t) => {
    k.tone(t, 220, 0.7, 0.24, 'sine', 52 / 220)
    k.hiss(t + 0.05, 0.5, 0.14, 'lowpass', 400, 400)
  },
  tick: (k, t) => {
    k.tone(t, 880, 0.07, 0.16)
    k.tone(t + 0.12, 880, 0.05, 0.06)
  },
  surface: (k, t) => {
    k.hiss(t, 1.6, 0.16, 'lowpass', 300, 3000)
    k.tone(t, 80, 1.5, 0.08, 'sine', 600 / 80)
  },
  descend: (k, t) => {
    k.hiss(t, 1.1, 0.15, 'lowpass', 2000, 240)
    k.tone(t, 110, 1.2, 0.32, 'sine', 48 / 110)
    k.tone(t, 784, 0.5, 0.12, 'triangle')
    k.tone(t + 0.22, 523, 0.75, 0.12, 'triangle')
  },
  begin: (k, t) => CUES.descend(k, t),
}

/** Plays one of the original's cues when the clone's own switch and the sitewide sound are on. */
export const krillionSfx = (cue: Cue) => krillionMute.play(`kr-${cue}`, CUES[cue])
