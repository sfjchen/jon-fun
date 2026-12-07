'use client'

/**
 * Asks for the 2 things a player needs, each right after they finish a game, as a small card at the bottom of the
 * page: first a name, so the score saves, then nudges, so friends can ping them. A guest who finished a game before
 * gets the name ask as a bar at the top on later visits, in the page flow so it never covers a game. "Not now" hides
 * the name ask for the visit. The nudge ask comes back on a growing gap (1, 2, 4, 7, 14 days) until nudges are on,
 * then stops for good.
 */

import { useEffect, useRef, useState } from 'react'
import { enableNudges, usePushStatus } from '@/lib/push'
import { GAME_DONE, getPlayer, pendingResults, PUBLIC_GROUP, setPlayer } from '@/lib/results'
import { ensureSyncIdentity } from '@/lib/syncIdentity'
import { usePlayer } from '@/lib/use-player'
import { playSound } from '@/lib/sound'

const SKIPPED = 'sfjc_name_prompt_skipped'
const PLAYED = 'sfjc_played'
const NUDGE_ASK = 'sfjc_nudge_ask'
/** Days to wait after each nudge ask. The asks stop after the last gap, or after 2 on an iPhone outside the app. */
const NUDGE_GAPS = [1, 2, 4, 7, 14]
const IOS_ASKS = 2
/** Lets the game's own finish screen show first. */
const ASK_DELAY_MS = 1200
const DAY_MS = 86_400_000

/**
 * Returns whether a nudge ask is due, and books the next one when it is. Storage errors (private browsing) skip it.
 */
function takeNudgeAsk(ios: boolean): boolean {
  try {
    const a = JSON.parse(localStorage.getItem(NUDGE_ASK) ?? '{"n":0,"next":0}') as { n: number; next: number }
    if (a.n >= (ios ? IOS_ASKS : NUDGE_GAPS.length) || Date.now() < a.next) return false
    localStorage.setItem(NUDGE_ASK, JSON.stringify({ n: a.n + 1, next: Date.now() + NUDGE_GAPS[a.n]! * DAY_MS }))
    return true
  } catch {
    return false
  }
}

const card =
  'fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-md flex-wrap ' +
  'items-center gap-2 rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-3 text-sm ' +
  'text-[var(--ink-text)] shadow-[0_6px_20px_rgba(0,0,0,0.12)]'
const bar =
  'mx-auto mb-3 flex w-full max-w-4xl flex-none flex-wrap items-center gap-2 rounded-xl border ' +
  'border-[var(--ink-border)] bg-[var(--ink-paper)] px-3 py-2 text-sm text-[var(--ink-text)]'
const btn = 'min-h-9 rounded border border-[var(--ink-border)] px-3 font-semibold'

/** Returns whether the name ask was skipped this visit. Storage errors (private browsing) count as not skipped. */
function skipped(): boolean {
  try {
    return sessionStorage.getItem(SKIPPED) === '1'
  } catch {
    return false
  }
}

/**
 * Renders the name or nudge card when one is due, on every page that plays or syncs under the player's name.
 */
export default function NamePrompt() {
  const player = usePlayer()
  const push = usePushStatus(player)
  const [ask, setAsk] = useState<'top' | 'name' | 'nudge' | null>(null)
  const [draft, setDraft] = useState('')
  const [note, setNote] = useState('')
  const pushRef = useRef(push)

  useEffect(() => {
    pushRef.current = push
  }, [push])

  useEffect(() => {
    /* A guest who already finished a game gets the name ask on arrival, once the device cookie had its chance. */
    let live = true
    void ensureSyncIdentity().finally(() => {
      if (!live || getPlayer() || skipped()) return
      let played = false
      try {
        played = pendingResults() > 0 || localStorage.getItem(PLAYED) === '1'
      } catch {}
      if (played) setAsk((a) => a ?? 'top')
    })
    /* Each finished game may bring the name ask, or for a named player a due nudge ask. */
    let timer = 0
    const done = () => {
      try {
        localStorage.setItem(PLAYED, '1')
      } catch {}
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!getPlayer()) {
          if (!skipped()) setAsk('name')
          return
        }
        const s = pushRef.current
        if ((s === 'off' || s === 'install') && takeNudgeAsk(s === 'install')) setAsk('nudge')
      }, ASK_DELAY_MS)
    }
    window.addEventListener(GAME_DONE, done)
    return () => {
      live = false
      window.clearTimeout(timer)
      window.removeEventListener(GAME_DONE, done)
    }
  }, [])

  /** Shows a short confirmation (or an error, for longer), then closes the card. */
  const finish = (text: string, ms = 1500) => {
    setNote(text)
    window.setTimeout(() => {
      setAsk(null)
      setNote('')
    }, ms)
  }

  if (note) {
    return (
      <p role="status" className={ask === 'top' ? bar : card}>
        {note}
      </p>
    )
  }
  if ((ask === 'name' || ask === 'top') && !player) {
    return (
      <form
        data-testid="name-prompt"
        className={ask === 'top' ? bar : card}
        onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim()) return
          setPlayer({ name: draft.trim(), group: PUBLIC_GROUP })
          playSound('correct')
          finish('Saved.')
        }}
      >
        <p className={ask === 'top' ? 'mr-auto' : 'w-full'}>Add a name to save your score.</p>
        <input
          aria-label="Name to play as"
          autoComplete="nickname"
          autoCapitalize="words"
          maxLength={24}
          required
          placeholder="Your name"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="min-w-0 flex-1 rounded border border-[var(--ink-border)] bg-[var(--ink-bg)] px-2 py-1.5"
        />
        <button type="submit" className={btn}>
          Save name
        </button>
        <button
          type="button"
          className="min-h-9 px-1 underline"
          onClick={() => {
            try {
              sessionStorage.setItem(SKIPPED, '1')
            } catch {}
            setAsk(null)
          }}
        >
          Not now
        </button>
      </form>
    )
  }
  if (ask === 'nudge' && player && (push === 'off' || push === 'install')) {
    return (
      <div data-testid="nudge-prompt" role="region" aria-label="Nudges" className={card}>
        <p className="mr-auto">
          {push === 'off' ? 'Let friends nudge you to play?' : 'Add sfjc.dev to your Home Screen for nudges.'}
        </p>
        {push === 'off' && (
          <button
            type="button"
            className={btn}
            onClick={() =>
              void enableNudges(player).then((err) => {
                playSound(err ? 'wrong' : 'correct')
                if (err) finish(err, 5000)
                else finish('Nudges on.')
              })
            }
          >
            Turn on
          </button>
        )}
        <button type="button" className="min-h-9 px-1 underline" onClick={() => setAsk(null)}>
          {push === 'off' ? 'Not now' : 'Got it'}
        </button>
      </div>
    )
  }
  return null
}
