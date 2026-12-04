'use client'

/**
 * Contexto player: unlimited single-word semantic similarity guesses against the daily secret word,
 * matching contexto.me's warm cream/slate palette, green/yellow/red similarity bars, sorted history,
 * hint difficulty modes, give-up flow, and scaled emoji share summary.
 */

import { useEffect, useState, type FormEvent } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import {
  contextoColor,
  contextoRunKey,
  contextoShareText,
  contextoTipDistance,
  normalizeContextoGuess,
  replayContexto,
  type ContextoResolvedGuess,
  type ContextoTipMode,
} from '@/lib/contexto'
import type { ContextoPuzzle } from '@/lib/daily/contexto'
import { logResult } from '@/lib/results'
import './contexto.css'

type StoredContextoRun = {
  guesses: ContextoResolvedGuess[]
  gaveUp?: boolean
}

const TIP_MODE_KEY = 'sfjc_contexto_tip_mode'

/** Computes the visual bar fill percentage (1–100%) from a 0-based rank distance. */
function barWidthPct(distance: number): number {
  if (distance === 0) return 100
  const pct = 100 * (1 - Math.log(distance + 1) / Math.log(40000))
  return Math.max(1, Math.min(100, Math.round(pct)))
}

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

/** Renders a single Contexto guess row with its scaled similarity bar and 1-based rank. */
function GuessRow({ guess, current }: { guess: ContextoResolvedGuess; current?: boolean }) {
  const color = contextoColor(guess.distance)
  const width = barWidthPct(guess.distance)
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

/** Plays a dated Contexto edition and logs the finished score. */
export default function ContextoPlay({ puzzle, dailyDay }: { puzzle: ContextoPuzzle; dailyDay: string }) {
  const key = contextoRunKey(dailyDay)
  const [run, setRun] = useState<StoredContextoRun | null>(null)
  const [lastWord, setLastWord] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [confirmGiveUp, setConfirmGiveUp] = useState(false)
  const [tipMode, setTipMode] = useState<ContextoTipMode>('medium')
  const [copiedFlash, setCopiedFlash] = useState(false)

  useEffect(() => {
    function sync() {
      setRun(restoreRun(localStorage.getItem(key)))
      try {
        const savedMode = localStorage.getItem(TIP_MODE_KEY)
        if (savedMode === 'easy' || savedMode === 'medium' || savedMode === 'hard') setTipMode(savedMode)
      } catch {}
    }
    sync()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])

  if (!run) return <p>Loading puzzle…</p>

  const guesses = run.guesses
  const gaveUp = Boolean(run.gaveUp)
  const solved = guesses.some((g) => g.distance === 0) && !gaveUp
  const finished = solved || gaveUp
  const hintsUsed = guesses.filter((g) => g.hint).length
  const attempts = guesses.length - hintsUsed
  const sorted = [...guesses].sort((a, b) => a.distance - b.distance)
  const currentGuess = lastWord ? guesses.find((g) => g.word === lastWord) : guesses.at(-1)
  const secretWord = puzzle.words[0] ?? ''
  const share = finished ? contextoShareText(puzzle.editionId, guesses, { gaveUp }) : ''

  /** Saves updated guesses/gaveUp state and logs the finished run when solved or surrendered. */
  function commitRun(nextGuesses: ContextoResolvedGuess[], nextGaveUp = false) {
    const nextRun: StoredContextoRun = { guesses: nextGuesses, ...(nextGaveUp ? { gaveUp: true } : {}) }
    const isSolved = nextGuesses.some((g) => g.distance === 0) && !nextGaveUp
    if (isSolved || nextGaveUp) {
      const replayed = replayContexto(nextGuesses, { gaveUp: nextGaveUp })
      if (typeof replayed !== 'string') {
        logResult('contexto', replayed.score, replayed.guesses, dailyDay, {
          moves: {
            guesses: nextGuesses.map((g) => ({ word: g.word, ...(g.hint ? { hint: true } : {}) })),
            ...(nextGaveUp ? { gaveUp: true } : {}),
          },
          n: replayed.guesses,
          solved: replayed.solved,
          sourceDate: puzzle.date,
          puzzleId: String(puzzle.editionId),
        })
      }
    }
    setRun(nextRun)
    try {
      localStorage.setItem(key, JSON.stringify(nextRun))
    } catch {
      setMessage('Progress is available only in this tab.')
    }
  }

  /** Submits one word guess against /api/daily/contexto/guess. */
  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!run || busy || finished) return
    const word = normalizeContextoGuess(draft)
    if (!word) {
      setMessage('Type just one word.')
      return
    }
    const existing = guesses.find((g) => g.word === word)
    if (existing) {
      setLastWord(existing.word)
      setMessage(`The word "${existing.word}" was already guessed.`)
      setDraft('')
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
      const dup = guesses.find((g) => g.word === data.lemma)
      if (dup) {
        setLastWord(dup.word)
        setMessage(`The word "${dup.word}" was already guessed.`)
        setDraft('')
        return
      }
      const nextGuess: ContextoResolvedGuess = { word: data.lemma, distance: data.distance }
      setLastWord(nextGuess.word)
      setDraft('')
      commitRun([...guesses, nextGuess], false)
    } catch {
      setMessage('Could not check that word right now. Try again.')
    } finally {
      setBusy(false)
    }
  }

  /** Reveals a ranked hint word using Contexto's easy/medium/hard distance rule. */
  function giveHint() {
    if (finished || busy) return
    const dist = contextoTipDistance(
      guesses.map((g) => g.distance),
      tipMode,
    )
    const hintWord = puzzle.words[dist]
    if (!hintWord || guesses.some((g) => g.word === hintWord)) {
      setMessage('No more hints available.')
      return
    }
    setMenuOpen(false)
    setLastWord(hintWord)
    setMessage('')
    commitRun([...guesses, { word: hintWord, distance: dist, hint: true }], false)
  }

  /** Surrenders the current game and reveals the secret word. */
  function handleGiveUp() {
    if (finished || busy) return
    setConfirmGiveUp(false)
    setMenuOpen(false)
    commitRun(guesses, true)
  }

  return (
    <section className="contexto-board" data-testid="contexto-play">
      <div className="contexto-inner">
        <header className="flex items-center justify-between py-2">
          <div className="w-9" />
          <h1 className="contexto-title">Contexto</h1>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Game menu"
              aria-expanded={menuOpen}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-xl font-bold hover:bg-[var(--surface-color)]"
            >
              ⋮
            </button>
            {menuOpen && (
              <div className="contexto-modal absolute top-10 right-0 z-30 w-52 space-y-1 p-2 text-sm font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    setHelpOpen(true)
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left hover:bg-[var(--bg-darker-color)]"
                >
                  <span>?</span>
                  <span>How to play</span>
                </button>
                {!finished && (
                  <>
                    <button
                      type="button"
                      onClick={giveHint}
                      className="flex w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left hover:bg-[var(--bg-darker-color)]"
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
                      className="flex w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left text-[var(--danger-color)] hover:bg-[var(--bg-darker-color)]"
                    >
                      <span>🏳️</span>
                      <span>Give up</span>
                    </button>
                  </>
                )}
                <div className="border-t border-[var(--text-color)]/15 pt-1.5">
                  <p className="px-3 py-1 text-[11px] tracking-wider uppercase opacity-65">Hint difficulty</p>
                  {(['easy', 'medium', 'hard'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setTipMode(mode)
                        try {
                          localStorage.setItem(TIP_MODE_KEY, mode)
                        } catch {}
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between rounded px-3 py-1.5 text-left capitalize hover:bg-[var(--bg-darker-color)] ${
                        tipMode === mode ? 'text-[var(--accent-color)]' : ''
                      }`}
                    >
                      <span>{mode}</span>
                      {tipMode === mode && <span>✓</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </header>

        <div className="flex items-center justify-between px-1 text-xs font-bold tracking-wide uppercase">
          <span>
            GAME: <strong className="text-sm font-black">#{puzzle.editionId}</strong>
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
              {solved ? 'Congrats!' : 'Better luck next time!'}
            </h2>
            <p className="text-sm font-semibold">
              {solved ? (
                <>
                  You got it in <strong>{attempts}</strong> {attempts === 1 ? 'guess' : 'guesses'}
                  {hintsUsed > 0 ? ` and ${hintsUsed} ${hintsUsed === 1 ? 'hint' : 'hints'}` : ''}.
                </>
              ) : (
                <>
                  The secret word was <strong className="uppercase">{secretWord}</strong>.
                </>
              )}
            </p>
            <p className="text-xs opacity-75">
              <SavedNote />
            </p>
            <div className="flex justify-center">
              <button
                type="button"
                data-hotkey="s"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(share)
                    setCopiedFlash(true)
                    setMessage('Result copied.')
                    setTimeout(() => setCopiedFlash(false), 1500)
                  } catch {
                    setMessage(share)
                  }
                }}
                className="min-h-10 cursor-pointer rounded-md bg-[var(--accent-color)] px-5 py-2 text-sm font-extrabold text-[var(--on-accent-color)] hover:opacity-90"
              >
                {copiedFlash ? 'Copied!' : 'Share'}
              </button>
            </div>
          </div>
        )}

        {!finished && (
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
              spellCheck={false}
              disabled={busy}
              className="contexto-word"
            />
          </form>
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
              The words were sorted by an artificial intelligence algorithm according to how similar they were to the
              secret word.
            </p>
            <p>After submitting a word, you will see its position. The secret word is number 1.</p>
          </div>
        ) : (
          <div className="space-y-3 pb-5">
            {currentGuess && !finished && (
              <div>
                <GuessRow guess={currentGuess} current />
              </div>
            )}
            <div aria-label="Guess history">
              {sorted.map((g) => (
                <GuessRow key={g.word} guess={g} />
              ))}
            </div>
          </div>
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
                className="cursor-pointer px-2 py-1 text-base font-bold"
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
                className="cursor-pointer rounded-md border border-[var(--text-color)] px-4 py-2 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGiveUp}
                className="cursor-pointer rounded-md bg-[var(--danger-color)] px-4 py-2 text-sm font-bold text-white"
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
