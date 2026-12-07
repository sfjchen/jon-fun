'use client'

/**
 * Footer buttons that turn sitewide sound effects (Shift+M) and, during the holiday season, the music box
 * on or off, remembered in localStorage. Renders nothing on the server so saved state never causes a hydration mismatch.
 */

import { useEffect, useSyncExternalStore } from 'react'
import { carolsFor } from '@/lib/carols'
import { useSeason } from '@/lib/season'
import { musicOn, onSoundChange, setMusicOn, setSongs, setSoundOn, soundOn } from '@/lib/sound'

/** Renders the "Sound: on/off" text button, plus "Music: on/off" while the season theme shows. */
export function SoundToggle() {
  const on = useSyncExternalStore(onSoundChange, soundOn, () => null)
  const mus = useSyncExternalStore(onSoundChange, musicOn, () => null)
  const phase = useSeason()?.phase
  useEffect(() => {
    setSongs(phase ? carolsFor(phase) : null)
    return () => setSongs(null)
  }, [phase])
  if (on === null) return <span className="inline-block w-16" />
  const cls = 'underline-offset-2 hover:underline'
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        title="Shift+M"
        onClick={() => setSoundOn(!on)}
        className={cls}
        style={{ color: 'var(--ink-accent)' }}
      >
        Sound: {on ? 'on' : 'off'}
      </button>
      {phase && on && (
        <>
          {' · '}
          <button
            type="button"
            aria-pressed={!!mus}
            onClick={() => setMusicOn(!mus)}
            className={cls}
            style={{ color: 'var(--ink-accent)' }}
          >
            Music: {mus ? 'on' : 'off'}
          </button>
        </>
      )}
    </>
  )
}
