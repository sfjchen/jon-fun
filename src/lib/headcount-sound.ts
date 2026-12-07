/**
 * Headcount's sound, ported from headcountgame.com's `sounds` table and its tone, chime, hit and party renderers
 * (frequencies, durations, gains, note gaps and kick timing kept). The meow has a filter the kit lacks, so it is left
 * out with the cues for the original's eggs and underdog bar knockouts (knock, thump, dance, alarm, sign, knockout).
 * The mute key and format match the original
 * ("rtr.sound", JSON false when muted, sound on by default).
 */

import { createMute } from '@/lib/clone-mute'
import type { Kit } from '@/lib/sound'

export const headcountMute = createMute('rtr.sound', 'false', 'true')

type Cue = 'door' | 'click' | 'tick' | 'near' | 'miss' | 'ooh' | 'boom' | 'reveal' | 'great' | 'perfect'

/** Returns a renderer that plays a chime of notes `gap` seconds apart; the last note is full volume, others 0.8. */
const chime = (notes: number[], gap: number, dur: number, gain: number) => (k: Kit, t: number) =>
  notes.forEach((f, i) => k.tone(t + i * gap, f, dur, gain * (i === notes.length - 1 ? 1 : 0.8), 'triangle'))

/** Plays the party loop: bandpassed crowd noise under a kick on every beat that fades out over the clip. */
const party = (dur: number, gain: number, bpm: number) => (k: Kit, t: number) => {
  k.hiss(t, dur, gain * 0.9, 'bandpass', 650, 650, 0.8)
  for (let u = 0.05; u < dur - 0.2; u += 60 / bpm)
    k.tone(t + u, 110, 0.18, gain * 1.6 * (1 - u / dur), 'sine', 45 / 110)
}

const CUES: Record<Cue, (k: Kit, t: number) => void> = {
  door: party(1.9, 0.45, 124),
  click: (k, t) => k.tone(t, 880, 0.06, 0.18),
  tick: (k, t) => k.tone(t, 1500, 0.02, 0.09),
  near: (k, t) => k.tone(t, 600, 0.04, 0.12, 'square'),
  miss: (k, t) => k.tone(t, 440, 0.35, 0.3, 'triangle', 0.5),
  ooh: (k, t) => k.tone(t, 392, 0.4, 0.3, 'triangle', 659 / 392),
  boom: (k, t) => {
    k.hiss(t, 0.6, 0.8, 'bandpass', 350, 350, 0.7)
    k.tone(t, 220, 0.6, 0.8 * 0.8, 'triangle', 82 / 220)
  },
  reveal: chime([523, 659, 784], 0.07, 0.4, 0.2),
  great: chime([523, 659, 784, 1047], 0.065, 0.5, 0.21),
  perfect: chime([523, 659, 784, 1047, 1319], 0.06, 0.7, 0.22),
}

/** Plays one of the original's cues when the clone's own switch and the sitewide sound are on. */
export const headcountSfx = (cue: Cue) => headcountMute.play(`hc-${cue}`, CUES[cue])

/** Flips the clone's sound switch; turning it on confirms with a click, as in the original. */
export const toggleHeadcountSound = () => {
  headcountMute.set(!headcountMute.get())
  headcountSfx('click')
}
