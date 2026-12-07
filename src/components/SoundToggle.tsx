'use client'

/**
 * Footer button that turns sitewide sound effects on or off, remembered in localStorage.
 * Renders nothing on the server so the saved state never causes a hydration mismatch.
 */

import { useSyncExternalStore } from 'react'
import { onSoundChange, setSoundOn, soundOn } from '@/lib/sound'

/** Renders the "Sound: on/off" text button. */
export function SoundToggle() {
  const on = useSyncExternalStore(onSoundChange, soundOn, () => null)
  if (on === null) return <span className="inline-block w-16" />
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => setSoundOn(!on)}
      className="underline-offset-2 hover:underline"
      style={{ color: 'var(--ink-accent)' }}
    >
      Sound: {on ? 'on' : 'off'}
    </button>
  )
}
