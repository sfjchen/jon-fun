'use client'

/**
 * Fermi player: three ordered estimation questions from a dated sheet. Matches fermi.gg's coral card,
 * built-in calculator and scratch pad, log-scale reveal plot, and average error factor summary while
 * preserving sfjc.dev's scoring, persistence, and sync.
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
import './fermi.css'

const SIDE_LABEL: Record<FermiSide, string> = {
  high: 'Too high · ↑',
  low: 'Too low · ↓',
  exact: 'Exact · =',
}

const SIDE_ARROW: Record<FermiSide, string> = { high: '↑', low: '↓', exact: '=' }

/** Formats YYYY-MM-DD as "December 1, 2026" matching fermi.gg. */
function formatFermiDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return date
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}

const CALC_KEYS = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['0', '.', 'e', '+'],
  ['(', ')', 'π', '%'],
] as const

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

/** Evaluates a simple arithmetic calculator expression safely without eval. */
function evaluateCalc(raw: string): number | null {
  const cleaned = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, String(Math.PI))
    .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')
    .replace(/\s+/g, '')
  if (!cleaned || !/^[0-9+\-*/().eE]+$/.test(cleaned)) return null
  const tokens: (number | string)[] = []
  let i = 0
  while (i < cleaned.length) {
    const ch = cleaned[i]!
    const prev = tokens[tokens.length - 1]
    const unary = (ch === '-' || ch === '+') && (tokens.length === 0 || (typeof prev === 'string' && prev !== ')'))
    if (unary || (ch >= '0' && ch <= '9') || ch === '.') {
      const rest = cleaned.slice(i)
      const match = rest.match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/)
      if (!match) return null
      const num = Number(match[0])
      if (!Number.isFinite(num)) return null
      tokens.push(num)
      i += match[0].length
    } else if ('+-*/()'.includes(ch)) {
      tokens.push(ch)
      i += 1
    } else {
      return null
    }
  }

  let pos = 0
  function parseExpr(): number | null {
    let left = parseTerm()
    if (left === null) return null
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++]
      const right = parseTerm()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }
  function parseTerm(): number | null {
    let left = parseFactor()
    if (left === null) return null
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++]
      const right = parseFactor()
      if (right === null) return null
      if (op === '/' && right === 0) return null
      left = op === '*' ? left * right : left / right
    }
    return left
  }
  function parseFactor(): number | null {
    const tok = tokens[pos]
    if (typeof tok === 'number') {
      pos++
      return tok
    }
    if (tok === '(') {
      pos++
      const inner = parseExpr()
      if (inner === null || tokens[pos] !== ')') return null
      pos++
      return inner
    }
    return null
  }

  const out = parseExpr()
  if (out === null || pos !== tokens.length || !Number.isFinite(out)) return null
  return out
}

/** Extracts optional crowd histogram bars and percentile if present on a round object. */
function crowdInfo(round: Record<string, unknown>): { bars: number[]; percentile?: number } | null {
  const rawBars = round.histogram ?? round.crowdHistogram ?? round.buckets
  if (!Array.isArray(rawBars) || rawBars.length < 3 || !rawBars.every((n) => typeof n === 'number' && n >= 0)) {
    return null
  }
  const pct = typeof round.percentile === 'number' && Number.isFinite(round.percentile) ? round.percentile : undefined
  return pct !== undefined ? { bars: rawBars, percentile: pct } : { bars: rawBars }
}

/** Computes the 0–100 horizontal position of a guess on a ±3-decade log10 plot centered on the answer. */
function logPlotPercent(guess: number, answer: number): number {
  if (guess <= 0 || answer <= 0) return 50
  const decades = Math.log10(guess / answer)
  const clamped = Math.max(-3, Math.min(3, decades))
  return 50 + (clamped / 3) * 45
}

/** Plays a three-round Fermi sheet and syncs the finished average error factor. */
export default function FermiPlay({ puzzle, dailyDay }: { puzzle: FermiPuzzle; dailyDay: string }) {
  const key = fermiRunKey(dailyDay)
  const padKey = `${key}:scratch`
  const [moves, setMoves] = useState<number[] | null>(null)
  const [started, setStarted] = useState(false)
  const [revealRound, setRevealRound] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [inputError, setInputError] = useState('')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const [toolOpen, setToolOpen] = useState<'calc' | 'scratch' | null>(null)
  const [calcExpr, setCalcExpr] = useState('')
  const [scratch, setScratch] = useState('')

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
      try {
        setScratch(localStorage.getItem(padKey) ?? '')
      } catch {
        setScratch('')
      }
      setRevealRound(null)
      setDraft('')
      setInputError('')
    }
    const changed = (e: StorageEvent) => {
      if (e.key === key) restore()
    }
    restore()
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [key, padKey])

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
  const crowd = revealed ? crowdInfo(round as unknown as Record<string, unknown>) : null

  const parsedDraft = parseFermiInput(draft)
  const calcValue = evaluateCalc(calcExpr)

  const card = 'rounded-2xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'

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

  function updateScratch(text: string) {
    setScratch(text)
    try {
      localStorage.setItem(padKey, text)
    } catch {
      // Ignore storage quota errors for scratch notes.
    }
  }

  return (
    <section className="fermi-board mx-auto w-full max-w-xl space-y-4" data-testid="fermi-play">
      {(started || moves.length > 0) && (
        <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: FERMI_ROUNDS }, (_, i) => {
              const done = i < moves.length && !(revealed && i === revealRound)
              const current = i === activeIndex
              return (
                <span
                  key={i}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                    current
                      ? 'bg-[#FF5E3A] text-white'
                      : done
                        ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[var(--ink-bg)] text-[var(--ink-muted)]'
                  }`}
                >
                  0{i + 1}
                </span>
              )
            })}
          </div>
          <p className="text-sm text-[var(--ink-muted)]">No. {puzzle.editionId}</p>
          <p className="tabular-nums" data-testid={playing ? undefined : 'fermi-result'}>
            {currentScore !== null ? formatFermiFactor(currentScore) : '—'}
          </p>
        </div>
      )}

      {!started && moves.length === 0 && (
        <>
          <div className="rounded-[24px] bg-[#FF5E3A] p-6 text-center text-white shadow-lg sm:p-8">
            <div className="flex items-center justify-between text-xs font-extrabold tracking-wide text-white/90">
              <span>Fermi.gg</span>
              <span>No. {puzzle.editionId}</span>
            </div>
            <h2 className="mt-5 text-[2.35rem] leading-[0.88] font-extrabold tracking-tight sm:text-5xl">
              Make an
              <br />
              <span className="fermi-hero-word">educated</span>
              <br />
              guess.
            </h2>
            <p className="mt-5 text-xs font-bold tracking-wide text-white/95">
              Fermi #{puzzle.editionId} - {formatFermiDate(puzzle.date)}
            </p>
            <div className="mt-3 flex items-center justify-center gap-5 text-xs font-bold text-white/90" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5">
                Q1
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <circle cx="8" cy="8" r="6" />
                  <circle cx="8" cy="8" r="3" />
                  <circle cx="8" cy="8" r="0.8" fill="currentColor" />
                </svg>
              </span>
              <span className="inline-flex items-center gap-1.5">
                Q2
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M2 11h12M3 11V7a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v4M5 6V4h6v2" />
                </svg>
              </span>
              <span className="inline-flex items-center gap-1.5">
                Q3
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M5 2h6l-.8 4.5a2.2 2.2 0 0 1-4.4 0L5 2ZM8 8.5V14M5.5 14h5" />
                </svg>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setStarted(true)}
              data-hotkey="Enter Space"
              className="mt-6 min-h-11 cursor-pointer rounded-full bg-white px-7 py-2.5 text-xs font-extrabold tracking-widest text-[#FF5E3A] uppercase shadow-md transition hover:brightness-95"
            >
              PLAY TODAY&apos;S →
            </button>
          </div>

          <div className="pt-2 text-center">
            <h3 className="fermi-howto-title">How to Play</h3>
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              Three estimation questions a day. Score by geometric mean error factor — 1.00× is exact.
            </p>
          </div>
        </>
      )}

      {(started || moves.length > 0) && playing && round && (
        <div className="rounded-[24px] bg-[#FF5E3A] p-5 text-white shadow-lg transition-colors duration-300 sm:p-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold tracking-wide text-white/90">
              <span>Fermi.gg</span>
              <span>
                Q{activeIndex + 1}/{FERMI_ROUNDS}
              </span>
              {!revealed ? (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setToolOpen((cur) => (cur === 'calc' ? null : 'calc'))}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase transition ${
                      toolOpen === 'calc' ? 'bg-[#FFE566] text-[#191817]' : 'bg-black/20 text-white hover:bg-black/30'
                    }`}
                  >
                    Calc
                  </button>
                  <button
                    type="button"
                    onClick={() => setToolOpen((cur) => (cur === 'scratch' ? null : 'scratch'))}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase transition ${
                      toolOpen === 'scratch'
                        ? 'bg-[#FFE566] text-[#191817]'
                        : 'bg-black/20 text-white hover:bg-black/30'
                    }`}
                  >
                    Scratch
                  </button>
                </div>
              ) : (
                <span>No. {puzzle.editionId}</span>
              )}
            </div>
            <h2 className="pt-1 text-2xl leading-snug font-extrabold tracking-tight sm:text-3xl">{round.prompt}</h2>
            {round.qualifier && <p className="text-sm text-white/85">{round.qualifier}</p>}
          </div>

          {!revealed ? (
            <div className="mt-5 space-y-3">
              {toolOpen === 'calc' && (
                <div className="rounded-2xl bg-[#191817]/90 p-3.5 text-white shadow-inner">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={calcExpr}
                      onChange={(e) => setCalcExpr(e.target.value)}
                      placeholder="e.g. 330e6 * 2.5"
                      aria-label="Calculator expression"
                      className="min-w-0 flex-1 rounded-lg bg-white/10 px-2.5 py-1.5 font-mono text-sm text-white placeholder:text-white/40 focus:outline-none"
                    />
                    <span className="shrink-0 font-mono text-sm font-bold text-[#FFE566] tabular-nums">
                      {calcValue !== null ? `= ${formatQuantity(calcValue)}` : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {CALC_KEYS.flat().map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setCalcExpr((prev) => prev + k)}
                        className="h-9 rounded-lg bg-white/10 font-mono text-sm font-bold hover:bg-white/20"
                      >
                        {k}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setCalcExpr('')}
                      className="h-9 rounded-lg bg-white/10 text-xs font-bold uppercase hover:bg-white/20"
                    >
                      C
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalcExpr((prev) => prev.slice(0, -1))}
                      className="h-9 rounded-lg bg-white/10 text-sm font-bold hover:bg-white/20"
                    >
                      ⌫
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (calcValue !== null) setCalcExpr(String(calcValue))
                      }}
                      className="h-9 rounded-lg bg-white/20 font-mono text-sm font-bold hover:bg-white/30"
                    >
                      =
                    </button>
                    <button
                      type="button"
                      disabled={calcValue === null || calcValue <= 0}
                      onClick={() => {
                        if (calcValue !== null && calcValue > 0) {
                          setDraft(String(calcValue))
                          setInputError('')
                        }
                      }}
                      className="h-9 rounded-lg bg-[#FFE566] text-xs font-extrabold text-[#191817] uppercase disabled:opacity-40"
                    >
                      Use
                    </button>
                  </div>
                </div>
              )}

              {toolOpen === 'scratch' && (
                <div className="rounded-2xl bg-[#191817]/90 p-3.5 text-white shadow-inner">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold tracking-wide text-white/70 uppercase">
                    <span>Scratch pad</span>
                    <button
                      type="button"
                      onClick={() => updateScratch('')}
                      className="text-white/70 underline hover:text-white"
                    >
                      Clear
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={scratch}
                    onChange={(e) => updateScratch(e.target.value)}
                    placeholder="Break down your estimate…"
                    aria-label="Scratch pad"
                    className="fermi-scratch w-full resize-y rounded-lg bg-white/10 p-2.5 text-white placeholder:text-white/40 focus:outline-none"
                  />
                </div>
              )}

              <form onSubmit={submitGuess} className="space-y-3">
                <div className="flex items-center gap-2 rounded-2xl bg-white/25 px-4 py-2.5 focus-within:ring-2 focus-within:ring-[#FFE566]">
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
                    placeholder="your guess"
                    className="min-h-8 min-w-0 flex-1 bg-transparent text-lg font-bold text-white tabular-nums placeholder:font-bold placeholder:text-white/65 focus:outline-none"
                  />
                  <span className="shrink-0 border-b border-dotted border-white/60 text-xs font-extrabold tracking-wider text-white/90 uppercase">
                    {round.unit}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-label="Toggle calculator"
                    onClick={() => setToolOpen((cur) => (cur === 'calc' ? null : 'calc'))}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-white/60 bg-white/10 text-base text-white hover:bg-white/20"
                  >
                    ⌗
                  </button>
                  <button
                    type="submit"
                    className="min-h-11 rounded-full border border-white/75 bg-white/10 px-6 py-2 text-xs font-extrabold tracking-widest text-white uppercase hover:bg-white/20"
                  >
                    LOCK IT IN ↵
                  </button>
                </div>

                {parsedDraft !== null && draft.trim() !== String(parsedDraft) && (
                  <p className="px-2 text-xs font-semibold text-white/90 tabular-nums">
                    = {formatQuantity(parsedDraft)} {round.unit}
                  </p>
                )}

                {inputError && (
                  <p role="alert" className="rounded-lg bg-black/25 px-3 py-1.5 text-sm font-semibold text-[#FFE566]">
                    {inputError}
                  </p>
                )}
              </form>
            </div>
          ) : (
            <div className="mt-5 space-y-4 rounded-2xl bg-black/20 p-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-bold tracking-wide text-white/70 uppercase">Your estimate</p>
                  <p className="text-xl font-extrabold tabular-nums">
                    {revealedGuess !== undefined ? formatQuantity(revealedGuess) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold tracking-wide text-white/70 uppercase">Official answer</p>
                  <p className="text-xl font-extrabold text-[#FFE566] tabular-nums">{formatQuantity(round.answer)}</p>
                </div>
              </div>

              {revealedFactor !== undefined && revealedSide && revealedGuess !== undefined && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm font-bold">
                    <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-xs tracking-wide uppercase">
                      {SIDE_LABEL[revealedSide]}
                    </span>
                    <span className="fermi-stamp rounded-lg border-2 border-[#FFE566] bg-black/25 px-2.5 py-0.5 text-lg font-extrabold text-[#FFE566] tabular-nums">
                      {formatFermiFactor(revealedFactor)}
                    </span>
                  </div>

                  {/* Log-scale plot centered on official answer (50%), with crowd histogram when available */}
                  <div className="relative h-24 w-full overflow-hidden rounded-xl bg-black/20 px-2 pt-3 pb-5">
                    {crowd && (
                      <div className="absolute inset-x-2 top-3 bottom-5 flex items-end gap-0.5">
                        {crowd.bars.map((count, idx) => {
                          const maxBar = Math.max(1, ...crowd.bars)
                          return (
                            <div key={idx} className="flex h-full min-w-0 flex-1 items-end">
                              <div
                                className="w-full rounded-t-sm bg-white/30"
                                style={{ height: `${Math.max(4, (count / maxBar) * 100)}%` }}
                              />
                            </div>
                          )
                        })}
                      </div>
                    )}
                    <div
                      className="absolute top-2 bottom-5 w-0.5 -translate-x-1/2"
                      style={{
                        left: '50%',
                        background:
                          'repeating-linear-gradient(to bottom, rgba(255,255,255,0.85) 0 4px, transparent 4px 8px)',
                      }}
                    />
                    <div
                      className="fermi-marker absolute top-3 bottom-5 w-0.5 bg-[#FFE566]"
                      style={{ left: `${logPlotPercent(revealedGuess, round.answer)}%` }}
                    >
                      <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-[#FFE566] px-1.5 py-0.5 text-[9px] leading-none font-extrabold text-[#191817] uppercase">
                        You
                      </span>
                    </div>
                    <div className="absolute inset-x-2 bottom-1 flex justify-between text-[10px] font-bold text-white/70">
                      <span>÷1,000</span>
                      <span>÷10</span>
                      <span>Answer</span>
                      <span>×10</span>
                      <span>×1,000</span>
                    </div>
                  </div>

                  {crowd?.percentile !== undefined && (
                    <p className="text-center text-xs font-semibold text-white/85">
                      Better than {Math.round(crowd.percentile)}% of players
                    </p>
                  )}

                  <div className="h-2 w-full overflow-hidden rounded-full bg-black/25">
                    <div
                      className="h-full rounded-full bg-[#FFE566] transition-[width] duration-300 motion-reduce:transition-none"
                      style={{ width: `${closenessPercent(revealedFactor)}%` }}
                    />
                  </div>
                </div>
              )}

              {(round.source || round.reference) && (
                <p className="text-xs text-white/80">
                  Source:{' '}
                  {round.reference ? (
                    <a
                      href={round.reference}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-white"
                    >
                      {round.source ?? round.reference}
                    </a>
                  ) : (
                    round.source
                  )}
                </p>
              )}

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  className="min-h-11 rounded-full bg-[#FFE566] px-6 py-2 text-sm font-extrabold tracking-wider text-[#191817] uppercase shadow-md hover:brightness-95"
                  data-hotkey="Enter Space"
                  onClick={() => setRevealRound(null)}
                >
                  {moves.length >= FERMI_ROUNDS
                    ? 'See result'
                    : activeIndex + 1 < FERMI_ROUNDS
                      ? 'Next question'
                      : 'See result'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!playing && currentScore !== null && (
        <div className="space-y-3 rounded-[24px] bg-[#FF5E3A] p-6 text-center text-white shadow-lg">
          <p className="text-xs font-extrabold tracking-widest text-white/80 uppercase">Average error factor</p>
          <h2 className="text-4xl font-extrabold tracking-tight text-[#FFE566] tabular-nums">
            {formatFermiFactor(currentScore)}
          </h2>
          <p className="text-sm text-white/90">
            <SavedNote />
          </p>
          <button
            type="button"
            className="min-h-11 rounded-full bg-[#FFE566] px-6 py-2 text-sm font-extrabold tracking-wider text-[#191817] uppercase shadow-md hover:brightness-95"
            data-hotkey="s"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setCopied(true)
                setNotice('Result copied.')
                setTimeout(() => setCopied(false), 2000)
              } catch {
                setNotice(share)
              }
            }}
          >
            {copied ? 'Copied ✓' : 'Share result'}
          </button>
        </div>
      )}

      {moves.length > 0 && (
        <ol className={`${card} space-y-1 text-sm`}>
          {moves.map((guess, i) => {
            const item = puzzle.rounds[i]!
            const factor = fermiErrorFactor(guess, item.answer)
            const side = fermiSide(guess, item.answer)
            const viewing = revealRound === i
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setRevealRound(viewing && moves.length >= FERMI_ROUNDS ? null : i)}
                  className={`flex w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-[var(--ink-bg)] ${
                    viewing ? 'bg-[var(--ink-bg)] ring-1 ring-[#FF5E3A]' : ''
                  }`}
                >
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
                </button>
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
