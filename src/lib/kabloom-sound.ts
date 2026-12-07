/**
 * Kabloom's sound, ported from kabloom.io's synthesized cue table (notes, durations, volumes and delays kept).
 * Its room reverb has no kit equivalent and brown noise becomes plain lowpassed noise.
 * kaboom plays the original's eruption.mp3 from /sounds/kabloom/eruption.mp3, falling back to the synth
 * recipe if audio playback fails. The mute key and format match the original ("kb-sound", "off" when muted,
 * sound on by default).
 */

import { createMute } from '@/lib/clone-mute'
import { soundOn, soundVol, type Kit } from '@/lib/sound'

export const kabloomMute = createMute('kb-sound', 'off', 'on')

type Cue = 'click' | 'tick' | 'stamp' | 'laugh' | 'nope' | 'survive' | 'kaboom' | 'summit'

/** Returns the frequency of a MIDI note. */
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)

/** Plays a square (or given type) blip like the original's J(freq, dur, {type, vol, to, at}). */
const bp = (k: Kit, t: number, f: number, dur: number, vol: number, type: OscillatorType = 'square', to = f, at = 0) =>
  k.tone(t + at, f, dur, vol, type, to / f)

/** Plays lowpassed noise like the original's vd(dur, {vol, from, to, at}). */
const noise = (k: Kit, t: number, dur: number, vol: number, from: number, to = from, at = 0) =>
  k.hiss(t + at, dur, vol, 'lowpass', from, to)

/** Plays a sine thump like the original's Y(from, to, dur, vol, at). */
const thump = (k: Kit, t: number, from: number, to: number, dur: number, vol: number, at = 0) =>
  k.tone(t + at, from, dur, vol, 'sine', to / from)

const CUES: Record<Cue, (k: Kit, t: number) => void> = {
  click: (k, t) => bp(k, t, hz(84), 0.04, 0.05),
  tick: (k, t) => bp(k, t, hz(96), 0.03, 0.04),
  stamp: (k, t) => {
    noise(k, t, 0.09, 0.2, 520, 110)
    bp(k, t, 96, 0.09, 0.12, 'triangle', 58)
  },
  laugh: (k, t) =>
    [0, 1, 2, 3].forEach((i) => {
      bp(k, t, 220 - i * 18, 0.09, 0.05, 'square', 160 - i * 14, 0.14 + i * 0.14)
      noise(k, t, 0.05, 0.04, 1400, 600, 0.14 + i * 0.14)
    }),
  nope: (k, t) => {
    bp(k, t, hz(55), 0.07, 0.07, 'triangle')
    bp(k, t, hz(51), 0.11, 0.07, 'triangle', hz(51), 0.08)
  },
  survive: (k, t) => {
    bp(k, t, hz(72), 0.08, 0.07)
    bp(k, t, hz(76), 0.08, 0.07, 'square', hz(76), 0.08)
    bp(k, t, hz(79), 0.16, 0.07, 'square', hz(79), 0.16)
  },
  kaboom: (k, t) => {
    thump(k, t, 92, 30, 0.9, 0.85)
    k.hiss(t, 0.28, 0.5, 'bandpass', 1800, 1800, 0.8)
    noise(k, t, 1.7, 0.42, 2600, 90)
    noise(k, t, 2.4, 0.45, 340, 40)
    thump(k, t, 64, 24, 1.1, 0.6, 0.42)
    noise(k, t, 1.3, 0.26, 1200, 70, 0.42)
    noise(k, t, 6.5, 0.34, 240, 50, 0.25)
  },
  summit: (k, t) => {
    ;[72, 76, 79, 84].forEach((n, i) => bp(k, t, hz(n), 0.14, 0.08, 'square', hz(n), i * 0.11))
    bp(k, t, hz(88), 0.5, 0.08, 'square', hz(88), 0.44)
  },
}

/** Plays one of the original's cues when the clone's own switch and the sitewide sound are on. */
export const kabloomSfx = (cue: Cue) => {
  if (cue === 'kaboom' && kabloomMute.get() && soundOn() && typeof Audio !== 'undefined') {
    try {
      const a = new Audio('/sounds/kabloom/eruption.mp3')
      a.volume = Math.max(0, Math.min(1, soundVol()))
      void a.play().catch(() => kabloomMute.play('kb-kaboom', CUES.kaboom))
      return
    } catch {
      /* fall through to synth */
    }
  }
  kabloomMute.play(`kb-${cue}`, CUES[cue])
}
