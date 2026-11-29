'use client'

/**
 * Fermi player: three ordered estimation questions from a dated sheet. Each round takes one positive numeric guess,
 * reveals the official answer with its error factor and direction, and scores the geometric mean error factor across
 * all three rounds (1.00× is exact; lower is better).
 */

import { useEffect, useState, type FormEvent } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { FermiPuzzle } from '@/lib/daily/fermi'
import {
  FERMI_MAX_FACTOR,
  FERMI_ROUNDS,
  fermiAverageFactor,
  fermiRunKey,
  fermiShareText,
  fermiSide,
  formatFermiFactor,
  parseFermiInput,
  replayFermi,
  type FermiSide,
} from '@/lib/fermi'
import { fermiErrorFactor } from '@/lib/publisher-editions/formats'
import { logResult } from '@/lib/results'

const SIDE_LABEL: Record<FermiSide, string> = {
  high: 'Too high · ↑',
  low: 'Too low · ↓',
  exact: 'Exact · =',
}

const SIDE_ARROW: Record<FermiSide, string> = { high: '↑', low: '↓', exact: '=' }

/** Formats a positive estimate or answer for compact display. */
function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 1e9 || (Math.abs(value) > 0 && Math.abs(value) < 0.001)) {
    return value.toExponential(2)
  }
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 })
}

/** Returns a 0–100 closeness percentage on a log10 scale from 1000× (0%) down to 1× (100%). */
function closenessPercent(factor: number): number {
  const clamped = Math.min(FERMI_MAX_FACTOR, Math.max(1, factor))
  const ratio = 1 - Math.log10(clamped) / Math.log10(FERMI_MAX_FACTOR)
  return Math.round(ratio * 100)
}

/** Plays a three-round Fermi sheet and syncs the finished average error factor. */
export default function FermiPlay({ puzzle, dailyDay }: { puzzle: FermiPuzzle; dailyDay: string }) {
  const key = fermiRunKey(dailyDay)
  const [moves, setMoves] = useState<number[] | null>(null)
  const [revealRound, setRevealRound] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [inputError, setInputError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function restore() {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
        const valid =
          Array.isArray(value) &&
          value.length <= FERMI_ROUNDS &&
          value.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
        setMoves(valid ? (value as number[]) : [])
      } catch {
        setMoves([])
      }
      setRevealRound(null)
      setDraft('')
      setInputError('')
    }
    /** Reloads the run when another tab or a synced device changed it, leaving a draft alone otherwise. */
    const changed = (e: StorageEvent) => {
      if (e.key === key) restore()
    }
    restore()
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [key])

  if (!moves) return <p>Loading sheet…</p>

  const activeIndex = revealRound !== null ? revealRound : moves.length
  const playing = activeIndex < FERMI_ROUNDS
  const round = playing ? puzzle.rounds[activeIndex]! : null
  const revealed = revealRound !== null && round !== null

  const factors = moves.map((guess, i) => fermiErrorFactor(guess, puzzle.rounds[i]!.answer))
  const currentScore = factors.length > 0 ? fermiAverageFactor(factors) : null
  const share = fermiShareText(puzzle, moves)

  const revealedGuess = revealed ? moves[revealRound] : undefined
  const revealedFactor =
    revealed && revealedGuess !== undefined ? fermiErrorFactor(revealedGuess, round.answer) : undefined
  const revealedSide = revealed && revealedGuess !== undefined ? fermiSide(revealedGuess, round.answer) : undefined

  const parsedDraft = parseFermiInput(draft)
  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'

  /** Records one positive estimate, reveals the official answer, and logs the final score on round 3. */
  function submitGuess(event: FormEvent) {
    event.preventDefault()
    if (!moves || revealed || moves.length >= FERMI_ROUNDS) return
    const guess = parseFermiInput(draft)
    if (guess === null) {
      setInputError('Enter a positive number (e.g. 2500, 2.5k, or 1e4).')
      return
    }
    setInputError('')
    const roundIdx = moves.length
    const next = [...moves, guess]
    if (next.length === FERMI_ROUNDS) {
      const replayed = replayFermi(puzzle, next)
      if (typeof replayed !== 'string') {
        logResult('fermi', replayed.score, FERMI_ROUNDS, dailyDay, {
          moves: next,
          solved: replayed.factors.every((factor) => factor === 1),
          sourceDate: puzzle.date,
          puzzleId: String(puzzle.editionId),
        })
      }
    }
    setMoves(next)
    setDraft('')
    setRevealRound(roundIdx)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  return (
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="fermi-play">
      <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
        <p>{playing ? `${activeIndex + 1}/${FERMI_ROUNDS}` : 'Finished'}</p>
        <p className="text-sm text-[var(--ink-muted)]">No. {puzzle.editionId}</p>
        <p className="tabular-nums" data-testid={playing ? undefined : 'fermi-result'}>
          {currentScore !== null ? formatFermiFactor(currentScore) : '—'}
        </p>
      </div>

      {playing && round && (
        <div className={`${card} space-y-4`}>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-wide text-[var(--ink-muted)] uppercase">
              Question {activeIndex + 1} of {FERMI_ROUNDS} · {round.unit}
            </p>
            <h2 className="text-lg leading-snug font-bold sm:text-xl">{round.prompt}</h2>
            {round.qualifier && <p className="text-sm text-[var(--ink-muted)]">{round.qualifier}</p>}
          </div>

          {!revealed ? (
            <form onSubmit={submitGuess} className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="sr-only" htmlFor="fermi-guess-input">
                  Your estimate in {round.unit}
                </label>
                <input
                  id="fermi-guess-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    if (inputError) setInputError('')
                  }}
                  placeholder={`Estimate (${round.unit})`}
                  className="min-h-11 flex-1 rounded-xl border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3.5 py-2 text-base tabular-nums focus:border-[var(--game-color)] focus:outline-none"
                />
                <button type="submit" className={button}>
                  Lock in
                </button>
              </div>

              {parsedDraft !== null && draft.trim() !== String(parsedDraft) && (
                <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                  = {formatQuantity(parsedDraft)} {round.unit}
                </p>
              )}

              {inputError && (
                <p role="alert" className="text-sm text-rose-600">
                  {inputError}
                </p>
              )}
            </form>
          ) : (
            <div className="space-y-3 rounded-xl border border-[var(--ink-border)] bg-[var(--ink-bg)] p-3.5 sm:p-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Your estimate</p>
                  <p className="text-lg font-bold tabular-nums">
                    {revealedGuess !== undefined ? formatQuantity(revealedGuess) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Official answer</p>
                  <p className="text-lg font-bold tabular-nums" style={{ color: 'var(--game-color)' }}>
                    {formatQuantity(round.answer)}
                  </p>
                </div>
              </div>

              {revealedFactor !== undefined && revealedSide && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span>{SIDE_LABEL[revealedSide]}</span>
                    <span className="tabular-nums">{formatFermiFactor(revealedFactor)}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ink-paper)]">
                    <div
                      className="h-full rounded-full bg-[var(--game-color)] transition-[width] duration-300 motion-reduce:transition-none"
                      style={{ width: `${closenessPercent(revealedFactor)}%` }}
                    />
                  </div>
                </div>
              )}

              {(round.source || round.reference) && (
                <p className="text-xs text-[var(--ink-muted)]">
                  Source:{' '}
                  {round.reference ? (
                    <a
                      href={round.reference}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-[var(--ink-text)]"
                    >
                      {round.source ?? round.reference}
                    </a>
                  ) : (
                    round.source
                  )}
                </p>
              )}

              <div className="flex justify-center pt-1">
                <button type="button" className={button} data-hotkey="Enter Space" onClick={() => setRevealRound(null)}>
                  {activeIndex + 1 < FERMI_ROUNDS ? 'Next question' : 'See result'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!playing && currentScore !== null && (
        <div className={`${card} space-y-3 text-center`}>
          <p className="text-xs font-semibold tracking-wide text-[var(--ink-muted)] uppercase">Average error factor</p>
          <h2 className="text-3xl font-bold tabular-nums">{formatFermiFactor(currentScore)}</h2>
          <p className="text-sm text-[var(--ink-muted)]">
            <SavedNote />
          </p>
          <button
            type="button"
            className={button}
            data-hotkey="s"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setNotice('Result copied.')
              } catch {
                setNotice(share)
              }
            }}
          >
            Share result
          </button>
        </div>
      )}

      {moves.length > 0 && (
        <ol className={`${card} space-y-2 text-sm`}>
          {moves.map((guess, i) => {
            const item = puzzle.rounds[i]!
            const factor = fermiErrorFactor(guess, item.answer)
            const side = fermiSide(guess, item.answer)
            return (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="min-w-0 flex-1 truncate">
                  <span className="mr-1.5 font-semibold text-[var(--ink-muted)]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span>{item.prompt}</span>
                </span>
                <span className="shrink-0 text-[var(--ink-muted)] tabular-nums">
                  {formatQuantity(guess)} vs {formatQuantity(item.answer)} {item.unit} · {SIDE_ARROW[side]}{' '}
                  <strong className="text-[var(--ink-text)]">{formatFermiFactor(factor)}</strong>
                </span>
              </li>
            )
          })}
        </ol>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>
    </section>
  )
}
