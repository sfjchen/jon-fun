'use client'
import { useEffect, useRef, useState } from 'react'
import { ensureSyncIdentity } from '@/lib/syncIdentity'
import { setPlayer } from '@/lib/results'
import { usePlayer } from '@/lib/use-player'
import { playSound } from '@/lib/sound'

export function PencilIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15z" />
    </svg>
  )
}
/**
 * Small, shared name editor: a tap on the name turns it into a field in place. Enter or tapping away saves, Escape
 * cancels, and a save immediately applies across the device.
 */
export default function PlayerName() {
  const player = usePlayer()
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState('')
  const input = useRef<HTMLInputElement>(null),
    cancel = useRef(false)
  useEffect(() => {
    void ensureSyncIdentity()
  }, [])
  useEffect(() => {
    if (editing) {
      input.current?.focus()
      input.current?.select()
    }
  }, [editing])
  if (editing)
    return (
      <form
        className="player-name-editor inline-flex max-w-full items-center text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          input.current?.blur()
        }}
      >
        <input
          ref={input}
          aria-label="Your name"
          autoComplete="nickname"
          autoCapitalize="words"
          maxLength={24}
          required
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            cancel.current = true
            e.currentTarget.blur()
          }}
          // Saves a changed name when the field loses focus, so tapping anywhere else keeps the edit.
          onBlur={() => {
            const name = draft.trim()
            if (!cancel.current && name && name !== player?.name) {
              setPlayer({ name, group: player?.group ?? 'public' })
              playSound('correct')
            }
            cancel.current = false
            setEditing(false)
          }}
          className="w-32 min-w-0 rounded border bg-[var(--ink-bg)] px-2 py-1"
        />
      </form>
    )
  return (
    <span className="inline-flex min-w-0 items-center text-sm" data-testid="device-player-name">
      {/* The name itself opens the editor, its dotted underline the only hint, and a nameless device shows "Add name". */}
      <button
        type="button"
        aria-label={player ? 'Edit your name' : 'Add your name'}
        title={player ? 'Edit your name' : 'Add your name'}
        className="inline-flex h-8 min-w-0 items-center rounded px-0.5 focus-visible:outline-2"
        onClick={() => {
          setDraft(player?.name ?? '')
          setEditing(true)
        }}
      >
        <span
          className={
            'max-w-36 truncate underline decoration-dotted underline-offset-4 hover:decoration-solid ' +
            (player ? '' : 'opacity-70')
          }
        >
          {player?.name ?? 'Add name'}
        </span>
      </button>
    </span>
  )
}
