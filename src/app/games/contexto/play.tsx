'use client'

/**
 * Contexto player: opens on contexto.me's home screen (logo, Daily game card with week strip and
 * Previous games archive, Unlimited random past edition) when unstarted without a specific ?d= date,
 * and plays up to 500 single-word semantic similarity guesses with three-band bars, hint modes,
 * sort order, closest-words modal, give-up flow, and scaled emoji share summary.
 */

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import {
  CONTEXTO_MAX_GUESSES,
  contextoBarWidthPct,
  contextoChartLines,
  contextoColor,
  contextoDateLabel,
  contextoRunKey,
  contextoShareText,
  contextoTipDistance,
  normalizeContextoGuess,
  replayContexto,
  type ContextoResolvedGuess,
  type ContextoTipMode,
} from '@/lib/contexto'
import { firstDay, shiftDay, siteDay } from '@/lib/daily'
import type { ContextoPuzzle } from '@/lib/daily/contexto'
import { logResult } from '@/lib/results'
import './contexto.css'

type StoredContextoRun = {
  guesses: ContextoResolvedGuess[]
  gaveUp?: boolean
}

type SortOrder = 'similarity' | 'guess'
type DayState = 'won' | 'started' | 'gaveUp' | 'available' | 'unavailable'

const TIP_MODE_KEY = 'sfjc_contexto_tip_mode'
const SORT_ORDER_KEY = 'sfjc_contexto_sort_order'
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/** Restores a persisted Contexto run from localStorage. */
function restoreRun(raw: string | null): StoredContextoRun {
  if (!raw) return { guesses: [] }
  try {
    const parsed = JSON.parse(raw) as Partial<StoredContextoRun> | null
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.guesses)) return { guesses: [] }
    const valid = parsed.guesses.every(
      (g) =>
        g &&
        typeof g === 'object' &&
        typeof g.word === 'string' &&
        typeof g.distance === 'number' &&
        Number.isInteger(g.distance) &&
        g.distance >= 0,
    )
    return valid ? { guesses: parsed.guesses, gaveUp: Boolean(parsed.gaveUp) } : { guesses: [] }
  } catch {
    return { guesses: [] }
  }
}

/** Reports whether a Contexto run has reached a terminal solved or surrendered state. */
function isRunFinished(run: StoredContextoRun): boolean {
  return Boolean(run.gaveUp) || run.guesses.some((g) => g.distance === 0)
}

/** Reads the latest Contexto run from localStorage without throwing when storage is blocked. */
function readStoredRun(key: string, fallback: StoredContextoRun): StoredContextoRun {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? { guesses: [] } : restoreRun(raw)
  } catch {
    return fallback
  }
}

/** Reads the saved status of one calendar day for the home week strip. */
function readDayState(day: string, today: string): DayState {
  if (day < firstDay('contexto') || day > today) return 'unavailable'
  try {
    const run = restoreRun(localStorage.getItem(contextoRunKey(day)))
    if (run.gaveUp) return 'gaveUp'
    if (run.guesses.some((g) => g.distance === 0)) return 'won'
    if (run.guesses.length > 0) return 'started'
  } catch {}
  return 'available'
}

/** Returns the CSS background color for a cell in the home screen's 7-day week strip. */
function weekCellBg(state: DayState): string {
  if (state === 'won') return 'var(--calendar-won-color)'
  if (state === 'started') return 'var(--calendar-started-color)'
  if (state === 'gaveUp') return 'var(--calendar-given-up-color)'
  if (state === 'available') return 'var(--bg-darker-color)'
  return 'transparent'
}

/** Picks a random unplayed past edition date for the Unlimited card, or falls back to any past edition. */
function pickUnlimitedDay(today: string): string {
  const first = firstDay('contexto')
  const allPast: string[] = []
  for (let d = shiftDay(today, -1); d >= first; d = shiftDay(d, -1)) allPast.push(d)
  if (!allPast.length) return today
  const open = allPast.filter((d) => {
    const s = readDayState(d, today)
    return s === 'available' || s === 'started'
  })
  const pool = open.length ? open : allPast
  return pool[Math.floor(Math.random() * pool.length)]!
}

/** Renders Contexto's three stacked similarity-bar logo mark. */
function ContextoLogo({ size = 50 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 420 420" fill="none" aria-hidden="true">
      <rect x="10" y="10" width="400" height="115" rx="30" fill="#B5E2DC" />
      <rect x="10" y="153" width="300" height="115" rx="30" fill="#F4DA92" />
      <rect x="10" y="295" width="200" height="115" rx="30" fill="#F7C0B5" />
    </svg>
  )
}

/** Renders a single Contexto guess row with its scaled similarity bar and 1-based rank. */
function GuessRow({ guess, current }: { guess: ContextoResolvedGuess; current?: boolean }) {
  const color = contextoColor(guess.distance)
  const width = contextoBarWidthPct(guess.distance)
  return (
    <div className={`contexto-row-wrap${current ? ' contexto-row-wrap--current' : ''}`}>
      <div className="contexto-outer-bar" aria-hidden="true">
        <div className={`contexto-inner-bar contexto-inner-bar--${color}`} style={{ width: `${width}%` }} />
      </div>
      <div className="contexto-row">
        <span className="inline-flex items-center gap-1.5 truncate">
          <span>{guess.word}</span>
          {guess.hint && (
            <span className="text-xs opacity-75" title="Hint" aria-label="hint">
              💡
            </span>
          )}
        </span>
        <span className="shrink-0">{guess.distance + 1}</span>
      </div>
    </div>
  )
}

/** Renders Contexto's opening home screen with Daily game week strip, Previous games, and Unlimited launcher. */
function ContextoHome({
  dailyDay,
  onPlayDaily,
  onOpenDay,
}: {
  dailyDay: string
  onPlayDaily: () => void
  onOpenDay: (day: string) => void
}) {
  const today = siteDay()
  const weekday = new Date(`${dailyDay}T12:00:00Z`).getUTCDay()
  const weekStart = shiftDay(dailyDay, -weekday)
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(weekStart, i)
    const state = readDayState(day, today)
    return { day, label: WEEKDAY_NAMES[i]!, num: Number(day.slice(-2)), state }
  })

  return (
    <div className="contexto-home" data-testid="contexto-home">
      <div className="contexto-home-logo">
        <ContextoLogo size={50} />
      </div>
      <h1 className="contexto-title">Contexto</h1>
      <p className="contexto-home-desc">Find the secret word</p>

      <div className="contexto-home-card">
        <div className="contexto-home-row">
          <span className="contexto-home-card-title">Daily game</span>
          <span className="contexto-home-date">{contextoDateLabel(dailyDay)}</span>
          <button type="button" onClick={onPlayDaily} data-hotkey="Enter Space" className="contexto-btn">
            Play
          </button>
        </div>
        <hr className="contexto-home-divider" />
        <div className="contexto-week-grid" aria-label="This week">
          {weekDays.map(({ day, label, num, state }) => {
            const available = state !== 'unavailable'
            const isSelected = day === dailyDay
            return (
              <button
                key={day}
                type="button"
                disabled={!available}
                aria-label={`${label} ${day}`}
                onClick={() => (isSelected ? onPlayDaily() : onOpenDay(day))}
                className={`contexto-week-cell ${
                  available ? 'contexto-week-cell--available' : 'contexto-week-cell--unavailable'
                }`}
                style={{ backgroundColor: weekCellBg(state) }}
              >
                <span className="text-xs leading-tight">{label}</span>
                <span className={`text-base leading-tight ${isSelected ? 'font-black' : 'font-bold'}`}>{num}</span>
              </button>
            )
          })}
        </div>
        <Link href="/games/contexto/archive" className="contexto-btn contexto-btn--full">
          <svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
            <path d="M200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-40q0-17 11.5-28.5T280-880q17 0 28.5 11.5T320-840v40h320v-40q0-17 11.5-28.5T680-880q17 0 28.5 11.5T720-840v40h40q33 0 56.5 23.5T840-720v560q0 33-23.5 56.5T760-80H200Zm0-80h560v-400H200v400Zm0-480h560v-80H200v80Z" />
          </svg>
          <span>Previous games</span>
        </Link>
      </div>

      <div className="contexto-home-card">
        <div className="contexto-home-row">
          <span className="contexto-home-card-title">
            <span>Unlimited</span>
            <svg width="20" height="20" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
              <path d="M220-260q-92 0-156-64T0-480q0-92 64-156t156-64q44 0 85 17t73 48l102 102 102-102q32-31 73-48t85-17q92 0 156 64t64 156q0 92-64 156t-156 64q-44 0-85-17t-73-48L480-435 378-333q-32 31-73 48t-85 17Zm0-80q27 0 52-10.5t44-29.5l104-100-104-100q-19-19-44-29.5T220-620q-58 0-99 41t-41 99q0 58 41 99t99 41Zm520 0q58 0 99-41t41-99q0-58-41-99t-99-41q-27 0-52 10.5T644-580L540-480l104 100q19 19 44 29.5t52 10.5Z" />
            </svg>
          </span>
          <button
            type="button"
            onClick={() => {
              const target = pickUnlimitedDay(today)
              if (target === dailyDay) onPlayDaily()
              else onOpenDay(target)
            }}
            className="contexto-btn"
          >
            Play
          </button>
        </div>
      </div>
    </div>
  )
}

/** Plays a dated Contexto edition and logs the finished score. */
export default function ContextoPlay({ puzzle, dailyDay }: { puzzle: ContextoPuzzle; dailyDay: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const hasExplicitDay = Boolean(searchParams.get('d'))
  const key = contextoRunKey(dailyDay)
  const initializedKey = useRef<string | null>(null)
  const [run, setRun] = useState<StoredContextoRun | null>(null)
  const [started, setStarted] = useState(hasExplicitDay)
  const [lastWord, setLastWord] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [closestOpen, setClosestOpen] = useState(false)
  const [confirmGiveUp, setConfirmGiveUp] = useState(false)
  const [tipMode, setTipMode] = useState<ContextoTipMode>('easy')
  const [sortOrder, setSortOrder] = useState<SortOrder>('similarity')
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [shareFallback, setShareFallback] = useState('')

  useEffect(() => {
    function sync(fromStorageEvent = false) {
      const restored = restoreRun(localStorage.getItem(key))
      setRun(restored)
      if (!fromStorageEvent && initializedKey.current !== key) {
        initializedKey.current = key
        setStarted(hasExplicitDay || restored.guesses.length > 0 || Boolean(restored.gaveUp))
      } else if (fromStorageEvent && isRunFinished(restored)) {
        setStarted(true)
      }
      try {
        const savedMode = localStorage.getItem(TIP_MODE_KEY)
        if (savedMode === 'easy' || savedMode === 'medium' || savedMode === 'hard') setTipMode(savedMode)
        const savedOrder = localStorage.getItem(SORT_ORDER_KEY)
        if (savedOrder === 'similarity' || savedOrder === 'guess') setSortOrder(savedOrder)
      } catch {}
    }
    sync(false)
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === key || e.key === TIP_MODE_KEY || e.key === SORT_ORDER_KEY) sync(true)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key, hasExplicitDay])

  useEffect(() => {
    if (!menuOpen && !helpOpen && !settingsOpen && !closestOpen && !confirmGiveUp) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      setHelpOpen(false)
      setSettingsOpen(false)
      setClosestOpen(false)
      setConfirmGiveUp(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen, helpOpen, settingsOpen, closestOpen, confirmGiveUp])

  if (!run) return <p>Loading puzzle…</p>

  const guesses = run.guesses
  const gaveUp = Boolean(run.gaveUp)
  const solved = guesses.some((g) => g.distance === 0) && !gaveUp
  const finished = solved || gaveUp
  const atGuessLimit = guesses.length >= CONTEXTO_MAX_GUESSES && !finished
  const onHome = !started

  const hintsUsed = guesses.filter((g) => g.hint).length
  const attempts = guesses.length - hintsUsed
  const ordered = sortOrder === 'similarity' ? [...guesses].sort((a, b) => a.distance - b.distance) : guesses
  const currentGuess = lastWord ? guesses.find((g) => g.word === lastWord) : guesses.at(-1)
  const secretWord = puzzle.words[0] ?? ''
  const share = finished ? contextoShareText(dailyDay, guesses, { gaveUp }) : ''
  const chartLines = finished ? contextoChartLines(guesses) : []
  const guessedSet = new Set(guesses.map((g) => g.word))

  /** Merges an update against the latest stored run so concurrent tabs never overwrite a finished game. */
  function commitRun(addedGuess: ContextoResolvedGuess | null, nextGaveUp = false) {
    const latest = readStoredRun(key, run ?? { guesses: [] })
    if (isRunFinished(latest)) {
      setRun(latest)
      setStarted(true)
      return
    }
    if (addedGuess) {
      const existing = latest.guesses.find((g) => g.word === addedGuess.word)
      if (existing) {
        setRun(latest)
        setLastWord(existing.word)
        setMessage(`The word "${existing.word}" was already guessed.`)
        return
      }
      if (latest.guesses.length >= CONTEXTO_MAX_GUESSES) {
        setRun(latest)
        setMessage(`Maximum of ${CONTEXTO_MAX_GUESSES} guesses reached. Give up to finish this run.`)
        return
      }
    }
    const nextGuesses = addedGuess ? [...latest.guesses, addedGuess] : latest.guesses
    const nextRun: StoredContextoRun = { guesses: nextGuesses, ...(nextGaveUp ? { gaveUp: true } : {}) }
    const isSolved = nextGuesses.some((g) => g.distance === 0) && !nextGaveUp
    if (isSolved || nextGaveUp) {
      const replayed = replayContexto(nextGuesses, { gaveUp: nextGaveUp })
      if (typeof replayed === 'string') {
        setMessage(replayed)
        return
      }
      logResult('contexto', replayed.score, replayed.guesses, dailyDay, {
        moves: {
          guesses: nextGuesses.map((g) => ({
            word: g.word,
            distance: g.distance,
            ...(g.hint ? { hint: true } : {}),
          })),
          ...(nextGaveUp ? { gaveUp: true } : {}),
        },
        n: replayed.guesses,
        solved: replayed.solved,
        sourceDate: puzzle.date,
        puzzleId: String(puzzle.editionId),
      })
    }
    setRun(nextRun)
    if (addedGuess) setLastWord(addedGuess.word)
    try {
      localStorage.setItem(key, JSON.stringify(nextRun))
    } catch {
      setMessage('Progress is available only in this tab.')
    }
  }

  /** Submits one word guess against /api/daily/contexto/guess. */
  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!run || busy || finished || atGuessLimit) return
    const latestBefore = readStoredRun(key, run)
    if (isRunFinished(latestBefore)) {
      setRun(latestBefore)
      return
    }
    const word = normalizeContextoGuess(draft)
    if (!word) {
      setMessage('Type just one word.')
      return
    }
    const existing = latestBefore.guesses.find((g) => g.word === word)
    if (existing) {
      setRun(latestBefore)
      setLastWord(existing.word)
      setMessage(`The word "${existing.word}" was already guessed.`)
      setDraft('')
      return
    }
    if (latestBefore.guesses.length >= CONTEXTO_MAX_GUESSES) {
      setRun(latestBefore)
      setMessage(`Maximum of ${CONTEXTO_MAX_GUESSES} guesses reached. Give up to finish this run.`)
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const params = new URLSearchParams({ d: dailyDay, w: word })
      const res = await fetch(`/api/daily/contexto/guess?${params}`, { signal: AbortSignal.timeout(10000) })
      const data = (await res.json()) as { lemma?: string; distance?: number; error?: string }
      if (!res.ok || typeof data.lemma !== 'string' || typeof data.distance !== 'number') {
        setMessage(data.error ?? "I don't know that word.")
        return
      }
      setDraft('')
      commitRun({ word: data.lemma, distance: data.distance }, false)
    } catch {
      setMessage('Could not check that word right now. Try again.')
    } finally {
      setBusy(false)
    }
  }

  /** Reveals a ranked hint word using Contexto's easy/medium/hard distance rule. */
  function giveHint() {
    if (finished || busy || atGuessLimit) return
    const latest = readStoredRun(key, run ?? { guesses: [] })
    if (isRunFinished(latest)) {
      setRun(latest)
      setMenuOpen(false)
      return
    }
    if (latest.guesses.length >= CONTEXTO_MAX_GUESSES) {
      setRun(latest)
      setMenuOpen(false)
      setMessage(`Maximum of ${CONTEXTO_MAX_GUESSES} guesses reached. Give up to finish this run.`)
      return
    }
    const dist = contextoTipDistance(
      latest.guesses.map((g) => g.distance),
      tipMode,
    )
    const hintWord = puzzle.words[dist]
    if (!hintWord || latest.guesses.some((g) => g.word === hintWord)) {
      setMessage('No more hints available.')
      return
    }
    setMenuOpen(false)
    setMessage('')
    commitRun({ word: hintWord, distance: dist, hint: true }, false)
  }

  /** Surrenders the current game and reveals the secret word. */
  function handleGiveUp() {
    if (finished || busy) return
    setConfirmGiveUp(false)
    setMenuOpen(false)
    commitRun(null, true)
  }

  /** Copies the share summary or reveals a selectable fallback box when clipboard access fails. */
  async function handleShare() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(share)
      setShareStatus('copied')
      setShareFallback('')
      setMessage('Result copied.')
      setTimeout(() => setShareStatus('idle'), 1500)
    } catch {
      setShareStatus('failed')
      setShareFallback(share)
    }
  }

  return (
    <section className="contexto-board" data-testid="contexto-play">
      <div className="contexto-inner">
        {onHome ? (
          <ContextoHome
            dailyDay={dailyDay}
            onPlayDaily={() => setStarted(true)}
            onOpenDay={(target) => router.push(`/games/contexto?d=${target}`)}
          />
        ) : (
          <>
            <header className="flex items-center justify-between py-2">
              <button
                type="button"
                onClick={() => setStarted(false)}
                aria-label="Back to home"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-xl font-bold hover:bg-[var(--surface-color)]"
              >
                ←
              </button>
              <h1 className="contexto-title">Contexto</h1>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-label="Game menu"
                  aria-expanded={menuOpen}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md text-xl font-bold hover:bg-[var(--surface-color)]"
                >
                  ⋮
                </button>
                {menuOpen && (
                  <div className="contexto-modal absolute top-11 right-0 z-30 w-52 space-y-1 p-2 text-sm font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        setHelpOpen(true)
                      }}
                      className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left hover:bg-[var(--bg-darker-color)]"
                    >
                      <span>?</span>
                      <span>How to play</span>
                    </button>
                    {!finished && (
                      <>
                        <button
                          type="button"
                          onClick={giveHint}
                          disabled={atGuessLimit}
                          className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left hover:bg-[var(--bg-darker-color)] disabled:cursor-default disabled:opacity-40"
                        >
                          <span>💡</span>
                          <span>Hint ({tipMode})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false)
                            setConfirmGiveUp(true)
                          }}
                          className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left text-[var(--danger-color)] hover:bg-[var(--bg-darker-color)]"
                        >
                          <span>🏳️</span>
                          <span>Give up</span>
                        </button>
                      </>
                    )}
                    {finished && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          setClosestOpen(true)
                        }}
                        className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left hover:bg-[var(--bg-darker-color)]"
                      >
                        <span>👁</span>
                        <span>Closest words</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        setSettingsOpen(true)
                      }}
                      className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left hover:bg-[var(--bg-darker-color)]"
                    >
                      <span>⚙</span>
                      <span>Settings</span>
                    </button>
                  </div>
                )}
              </div>
            </header>

            <div className="flex items-center justify-between px-1 text-xs font-bold tracking-wide uppercase">
              <span>
                {contextoDateLabel(dailyDay)} · <strong className="text-sm font-black">#{puzzle.editionId}</strong>
              </span>
              <span className="flex items-center gap-3">
                <span>
                  GUESSES: <strong className="text-sm font-black">{attempts}</strong>
                </span>
                {hintsUsed > 0 && (
                  <span>
                    HINTS: <strong className="text-sm font-black">{hintsUsed}</strong>
                  </span>
                )}
              </span>
            </div>

            {finished && (
              <div className="contexto-card my-3 space-y-3 text-center">
                <h2 className="text-xl font-black" data-testid="contexto-result">
                  {solved ? 'Congrats!' : 'Better luck in the next one!'}
                </h2>
                <p className="text-sm font-semibold">
                  {solved ? 'You got it in ' : 'You gave up in '}
                  <strong>{attempts}</strong> guesses
                  {hintsUsed > 0 ? (
                    <>
                      {' '}
                      and <strong>{hintsUsed}</strong> hints
                    </>
                  ) : null}
                  .
                </p>
                {!solved && (
                  <p className="text-sm font-semibold">
                    The word was <strong className="uppercase">{secretWord}</strong>.
                  </p>
                )}
                <pre className="mx-auto w-fit text-left font-sans text-sm leading-snug font-bold">
                  {chartLines.join('\n')}
                </pre>
                <p className="text-xs opacity-75">
                  <SavedNote />
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    data-hotkey="s"
                    data-testid="contexto-share-btn"
                    onClick={handleShare}
                    className="contexto-btn"
                  >
                    {shareStatus === 'copied'
                      ? 'Copied!'
                      : shareStatus === 'failed'
                        ? 'Copy failed — see below'
                        : gaveUp
                          ? 'Share anyway'
                          : 'Share'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setClosestOpen(true)}
                    className="min-h-10 cursor-pointer rounded-[10px] border border-[var(--text-color)]/30 px-4 py-2 text-sm font-bold hover:bg-[var(--bg-darker-color)]"
                  >
                    Closest words
                  </button>
                </div>
                {shareFallback && (
                  <pre
                    data-testid="contexto-share-fallback"
                    className="rounded-md bg-[var(--bg-lighter-color)] p-3 text-left font-sans text-xs whitespace-pre-wrap select-all"
                  >
                    {shareFallback}
                  </pre>
                )}
              </div>
            )}

            {!finished && !atGuessLimit && (
              <form onSubmit={handleSubmit}>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    if (message) setMessage('')
                  }}
                  placeholder={busy ? 'checking…' : 'type a word'}
                  aria-label="Type a word"
                  autoComplete="off"
                  autoCapitalize="none"
                  enterKeyHint="send"
                  spellCheck={false}
                  readOnly={busy}
                  aria-busy={busy}
                  className="contexto-word"
                />
              </form>
            )}

            {atGuessLimit && (
              <div className="contexto-card my-3 flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                <span>Maximum of {CONTEXTO_MAX_GUESSES} guesses reached.</span>
                <button
                  type="button"
                  onClick={() => setConfirmGiveUp(true)}
                  className="min-h-10 cursor-pointer rounded-md bg-[var(--danger-color)] px-4 py-2 text-sm font-bold text-white"
                >
                  Give up
                </button>
              </div>
            )}

            {message && (
              <p role="status" className="mb-3 px-1 text-sm font-bold text-[var(--danger-color)]">
                {message}
              </p>
            )}

            {guesses.length === 0 && !finished ? (
              <div className="contexto-card mt-1 space-y-3 text-sm leading-relaxed">
                <h2 className="flex items-center gap-2 text-base font-extrabold">
                  <span aria-hidden="true">?</span>
                  <span>How to play</span>
                </h2>
                <p>Find the secret word. You have unlimited guesses.</p>
                <p>
                  The words were sorted by an artificial intelligence algorithm according to how similar they were to
                  the secret word.
                </p>
                <p>After submitting a word, you will see its position. The secret word is number 1.</p>
                <p>
                  The algorithm analyzed thousands of texts. It uses the context in which words are used to calculate
                  the similarity between them.
                </p>
              </div>
            ) : (
              <div className="space-y-3 pb-5">
                {currentGuess && !finished && (
                  <div>
                    <GuessRow guess={currentGuess} current />
                  </div>
                )}
                <div aria-label="Guess history">
                  {ordered.map((g) => (
                    <GuessRow key={g.word} guess={g} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to play Contexto"
            className="contexto-modal w-full max-w-md space-y-3 text-sm leading-relaxed"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">How to play</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="min-h-10 min-w-10 cursor-pointer px-2 py-1 text-base font-bold"
              >
                ✕
              </button>
            </div>
            <p>Find the secret word. You have unlimited guesses.</p>
            <p>
              The words were sorted by an artificial intelligence algorithm according to how similar they were to the
              secret word.
            </p>
            <p>After submitting a word, you will see its position. The secret word is number 1.</p>
            <p>
              The algorithm analyzed thousands of texts. It uses the context in which words are used to calculate the
              similarity between them.
            </p>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Contexto settings"
            className="contexto-modal w-full max-w-md space-y-4 text-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">Settings</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="min-h-10 min-w-10 cursor-pointer px-2 py-1 text-base font-bold"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-black tracking-wider uppercase opacity-70">Hints</p>
              {(
                [
                  ['easy', 'Easy', "The hint's position will be half the position of your closest word"],
                  ['medium', 'Medium', "The hint's position will be one less than your closest word"],
                  ['hard', 'Hard', "The hint's position will be random"],
                ] as const
              ).map(([mode, label, desc]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setTipMode(mode)
                    try {
                      localStorage.setItem(TIP_MODE_KEY, mode)
                    } catch {}
                  }}
                  className={`flex min-h-10 w-full cursor-pointer items-start justify-between gap-2 rounded-lg p-2.5 text-left hover:bg-[var(--bg-darker-color)] ${
                    tipMode === mode ? 'bg-[var(--bg-darker-color)]' : ''
                  }`}
                >
                  <span>
                    <span className="block font-extrabold">{label}</span>
                    <span className="block text-xs font-normal opacity-80">{desc}</span>
                  </span>
                  {tipMode === mode && <span className="font-black text-[var(--accent-color)]">✓</span>}
                </button>
              ))}
            </div>
            <div className="space-y-2 border-t border-[var(--text-color)]/15 pt-3">
              <p className="text-xs font-black tracking-wider uppercase opacity-70">Sort by</p>
              {(
                [
                  ['similarity', 'Similarity'],
                  ['guess', 'Guess order'],
                ] as const
              ).map(([order, label]) => (
                <button
                  key={order}
                  type="button"
                  onClick={() => {
                    setSortOrder(order)
                    try {
                      localStorage.setItem(SORT_ORDER_KEY, order)
                    } catch {}
                  }}
                  className={`flex min-h-10 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left font-bold hover:bg-[var(--bg-darker-color)] ${
                    sortOrder === order ? 'bg-[var(--bg-darker-color)]' : ''
                  }`}
                >
                  <span>{label}</span>
                  {sortOrder === order && <span className="font-black text-[var(--accent-color)]">✓</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {closestOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onClick={() => setClosestOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Closest words"
            className="contexto-modal flex max-h-[80dvh] w-full max-w-md flex-col gap-3 text-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">Closest words</h2>
              <button
                type="button"
                onClick={() => setClosestOpen(false)}
                aria-label="Close closest words"
                className="min-h-10 min-w-10 cursor-pointer px-2 py-1 text-base font-bold"
              >
                ✕
              </button>
            </div>
            <p className="font-semibold">These were the {puzzle.words.length} closest words:</p>
            <div className="overflow-y-auto pr-1">
              {puzzle.words.map((w, i) => (
                <GuessRow key={w} guess={{ word: w, distance: i }} current={guessedSet.has(w)} />
              ))}
            </div>
          </div>
        </div>
      )}

      {confirmGiveUp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onClick={() => setConfirmGiveUp(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Give up confirmation"
            className="contexto-modal w-full max-w-sm space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-base font-bold">Are you sure you want to give up?</p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmGiveUp(false)}
                className="min-h-10 cursor-pointer rounded-md border border-[var(--text-color)] px-4 py-2 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGiveUp}
                className="min-h-10 cursor-pointer rounded-md bg-[var(--danger-color)] px-4 py-2 text-sm font-bold text-white"
              >
                Give up
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
