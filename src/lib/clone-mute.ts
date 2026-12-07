/**
 * Per-clone sound switch for publisher games whose original ships its own mute toggle. Each clone keeps the
 * original's localStorage key and value format. A cue plays only when this switch is on and the sitewide sound
 * setting (checked inside playSynth) is on too.
 */

import { useSyncExternalStore } from 'react'
import { playSynth, type Kit, type PlayOpts } from '@/lib/sound'

/**
 * Creates a mute store for one clone: `key` holds `off` when sound is off and `on` when it is on, sound defaults
 * to on, and `play` runs a kit recipe only while the switch is on.
 */
export function createMute(key: string, off: string, on: string) {
  let cur: boolean | null = null
  const subs = new Set<() => void>()
  const get = () => {
    if (cur === null) {
      try {
        cur = localStorage.getItem(key) !== off
      } catch {
        cur = true
      }
    }
    return cur
  }
  return {
    get,
    /** Turns the switch on or off, saves it, and notifies subscribers. */
    set(v: boolean) {
      cur = v
      try {
        localStorage.setItem(key, v ? on : off)
      } catch {
        /* storage blocked */
      }
      subs.forEach((f) => f())
    },
    /** Subscribes to switch changes; returns an unsubscribe function. */
    sub(f: () => void) {
      subs.add(f)
      return () => {
        subs.delete(f)
      }
    },
    /** Plays a kit recipe under its own key when the switch is on. */
    play(k: string, f: (kit: Kit, t: number) => void, o?: PlayOpts) {
      if (get()) playSynth(k, f, o)
    },
  }
}

/** Reads a clone's switch in render; the server and first client render both see on. */
export function useMute(m: ReturnType<typeof createMute>) {
  return useSyncExternalStore(m.sub, m.get, () => true)
}
