/**
 * Who's More Famous? sounds, ported from the original's Web Audio synth as kit recipes. The clone's own
 * setting uses the original's `wmf:muted` key (default on, '1' means muted) and the sitewide switch must also be on.
 * Reverb sends and the 6 Hz wah vibrato need nodes the kit lacks, so they are approximated or dropped.
 */
import { playSynth, soundOn, type Kit } from '@/lib/sound'

const KEY = 'wmf:muted'

/** Returns whether the clone's sound setting is on. */
export function famousSoundSetting() {
  try {
    return localStorage.getItem(KEY) !== '1'
  } catch {
    return true
  }
}

/** Saves the clone's sound setting. */
export function setFamousSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '0' : '1')
  } catch {}
}

/** Plays a recipe when both the clone's setting and the sitewide switch are on. */
const play = (key: string, f: (k: Kit, t: number) => void) => {
  if (famousSoundSetting() && soundOn()) playSynth(`wmf-${key}`, f)
}

/** Plays a bell note: a triangle with a quieter octave partial. */
const note = (k: Kit, t: number, f: number, dur: number, peak: number, partial = true) => {
  k.tone(t, f, dur, peak, 'triangle')
  if (partial) k.tone(t, f * 2, dur * 0.35, peak * 0.45)
}

/** Plays a falling sine thud with a short high click. */
const kick = (k: Kit, t: number, f0: number, f1: number, peak: number, dur: number, click = true) => {
  k.tone(t, f0, dur, peak, 'sine', f1 / f0)
  if (click) k.hiss(t, 0.012, peak * 0.3, 'highpass', 3000, 3000, 0.7)
}

/** Plays the button tick: a 1800 Hz triangle blip plus a noise click. */
export const tick = () =>
  play('tick', (k, t) => {
    k.tone(t, 1800, 0.035, 0.072, 'triangle')
    const f = k.rr(2400, 2900)
    k.hiss(t, 0.02, 0.175, 'bandpass', f, f, 1.4)
  })

/** Plays the thud after a verdict that already sounded mid-count. */
export const thud = () =>
  play('thud', (k, t) => {
    k.tone(t, 120, 0.18, 0.4, 'sine', 55 / 120)
    k.hiss(t, 0.26, 0.16, 'bandpass', 900, 2600)
  })

/** Plays the correct verdict: a kick, a rising sweep and a chord that widens with the streak. */
export const right = (streak: number) =>
  play('right', (k, t) => {
    const g = 0.42 + 0.04 * Math.min(3, Math.max(0, streak - 1))
    kick(k, t, 170, 65, 0.28, 0.2)
    k.hiss(t, 0.4, 0.07 * g, 'bandpass', 900, 7000)
    const top = [2093, 2637.02].slice(0, Math.min(2, Math.max(0, streak - 1)))
    ;[783.99, 1046.5, 1318.51, 1567.98, ...top].forEach((f, i) =>
      note(k, t + 0.02 + i * 0.045, f, 0.55, 0.2 * g, i < 4),
    )
    ;[2093, 2637.02].forEach((f, i) => k.tone(t + 0.2 + i * 0.07, f, 0.14, 0.05 * g))
  })

/** Plays the wrong verdict: a low kick, a dull noise puff and a falling triangle. */
export const wrong = () =>
  play('wrong', (k, t) => {
    kick(k, t, 130, 48, 0.5, 0.4)
    k.hiss(t, 0.25, 0.04, 'lowpass', 600, 200, 0.7)
    k.tone(t + 0.04, 196, 0.42, 0.1, 'triangle', 123.47 / 196)
  })

const JINGLES = {
  perfect: [1046.5, 1318.51, 1567.98],
  good: [659.25, 783.99, 1046.5],
  half: [587.33, 659.25, 783.99],
  low: [392, 311.13, 261.63],
}

/** Plays the result jingle for a score: three bell notes by tier, or a thud and a sad wah for zero. */
export const result = (score: number, total: number) =>
  play('result', (k, t) => {
    const r = total ? score / total : 0
    if (r > 0) {
      const tier = r === 1 ? 'perfect' : r >= 0.6 ? 'good' : r >= 0.3 ? 'half' : 'low'
      JINGLES[tier].forEach((f, i) => note(k, t + i * 0.11, f, 0.5, 0.092))
      return
    }
    kick(k, t, 120, 60, 0.2, 0.3)
    ;[311.13, 293.66, 277.18, 261.63].forEach((f, i) =>
      k.tone(t + 0.25 + i * 0.3, f, i < 3 ? 0.28 : 0.9, 0.05, 'sawtooth', 0.97),
    )
  })
