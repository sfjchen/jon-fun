'use client'

/**
 * Fermi player: three ordered estimation questions from a dated sheet. Matches fermi.gg's 688x512 coral and
 * yellow cards, responsive headline lockup, 3-step How to Play showcase, calculator & scratch pad modal,
 * log-scale reveal plot, and average error factor summary while preserving sfjc.dev's scoring and sync.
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

const LANDED_LABEL: Record<FermiSide, string> = {
  high: 'Too High',
  low: 'Too Low',
  exact: 'Exact',
}

const SIDE_MARK: Record<FermiSide, string> = { high: '>', low: '<', exact: '=' }

const CALC_KEYS: { label: string; token: string; tone: string }[] = [
  { label: '7', token: '7', tone: '' },
  { label: '8', token: '8', tone: '' },
  { label: '9', token: '9', tone: '' },
  { label: '×', token: '×', tone: '!bg-[#FF5E3A] !text-white' },
  { label: '4', token: '4', tone: '' },
  { label: '5', token: '5', tone: '' },
  { label: '6', token: '6', tone: '' },
  { label: '−', token: '-', tone: '!bg-[#4F6DF5] !text-white' },
  { label: '1', token: '1', tone: '' },
  { label: '2', token: '2', tone: '' },
  { label: '3', token: '3', tone: '' },
  { label: '+', token: '+', tone: '!bg-[#18B87A] !text-white' },
  { label: 'π', token: 'π', tone: '' },
  { label: '0', token: '0', tone: '' },
  { label: '.', token: '.', tone: '' },
]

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

/** Formats a positive estimate or answer for compact display. */
function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 1e9 || (Math.abs(value) > 0 && Math.abs(value) < 0.001)) {
    return value.toExponential(2)
  }
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 })
}

/** Renders the round category icon matching fermi.gg's Q1/Q2/Q3 icons. */
function RoundIcon({ index, size = 18 }: { index: number; size?: number }) {
  if (index === 0) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="4.5" />
        <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      </svg>
    )
  }
  if (index === 1) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M10 13a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" />
        <path d="M8 21v-1a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v1" />
        <path d="M15 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" />
        <path d="M17 10h2a2 2 0 0 1 2 2v1" />
        <path d="M5 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" />
        <path d="M3 13v-1a2 2 0 0 1 2 -2h2" />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M8 21h8M12 15v6M17 3l1 7c0 3.012 -2.686 5 -6 5s-6 -1.988 -6 -5l1 -7z" />
    </svg>
  )
}

/** Renders the clean calculator icon matching fermi.gg's circular button icon. */
function CalcIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="4" y="3" width="16" height="18" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="7" y="6" width="10" height="3" rx="0.5" fill="currentColor" />
      <circle cx="8.5" cy="13" r="1" fill="currentColor" />
      <circle cx="12" cy="13" r="1" fill="currentColor" />
      <circle cx="15.5" cy="13" r="1" fill="currentColor" />
      <circle cx="8.5" cy="17" r="1" fill="currentColor" />
      <circle cx="12" cy="17" r="1" fill="currentColor" />
      <circle cx="15.5" cy="17" r="1" fill="currentColor" />
    </svg>
  )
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

/** Renders fermi.gg's 3-step How to Play showcase with tilted illustrative cards below the start screen. */
function HowToPlaySection({ onPlay }: { onPlay: () => void }) {
  const sampleBars = [4, 7, 12, 22, 37, 54, 74, 92, 100, 88, 66, 44, 28, 18, 10, 6]
  return (
    <section className="fermi-howto" aria-labelledby="fermi-howto-title">
      <h2 id="fermi-howto-title" className="fermi-howto-heading">
        <span className="fermi-highlight">How to Play</span>
      </h2>

      <div className="fermi-step-row">
        <div className="fermi-step-text">
          <h3 className="fermi-step-title">
            <span className="fermi-highlight">01. Make your best guess</span>
          </h3>
          <p className="fermi-step-body">
            No Googling. Just napkin math, gut instinct, and a built-in calculator when you need it.
          </p>
        </div>
        <div className="fermi-step-visual" aria-hidden="true">
          <div className="fermi-mock-card fermi-mock-card--q">
            <div className="flex justify-between text-[10px] font-bold tracking-[0.18em] uppercase opacity-85">
              <span>Q1 / 3</span>
              <span className="tracking-normal normal-case">Fermi.gg</span>
            </div>
            <p className="m-0 text-[21px] leading-[1.08] font-bold tracking-tight">
              How many iPhones have been produced since the launch in 2007?
            </p>
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between border-b-2 border-white pb-1.5">
                <span className="text-sm font-bold opacity-70">your guess</span>
                <span className="text-[11px] font-bold tracking-wider uppercase opacity-80">iPhones</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/60">
                  <CalcIcon size={16} />
                </span>
                <span className="rounded-full border border-white/75 px-3.5 py-1 text-[10px] font-extrabold tracking-widest uppercase">
                  Lock it in ↵
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="fermi-step-row fermi-step-row--reversed">
        <div className="fermi-step-text">
          <h3 className="fermi-step-title">
            <span className="fermi-highlight">02. See how close you were</span>
          </h3>
          <p className="fermi-step-body">
            We reveal the answer and score you based on how far off you are, as a multiple of the real answer.
          </p>
        </div>
        <div className="fermi-step-visual" aria-hidden="true">
          <div className="fermi-mock-card fermi-mock-card--r">
            <div className="flex justify-between text-[10px] font-bold tracking-[0.18em] uppercase opacity-85">
              <span>Q1 / 3</span>
              <span className="tracking-normal normal-case">Fermi.gg</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-black/20 p-2.5">
                <p className="m-0 text-[9px] font-bold tracking-widest uppercase opacity-75">You guessed</p>
                <p className="m-0 mt-1 text-xl font-extrabold tabular-nums">1,245</p>
              </div>
              <div className="rounded-xl border-2 border-[#F4D53B] bg-[#fffbf2] p-2.5 text-[#191817]">
                <p className="m-0 text-[9px] font-bold tracking-widest uppercase opacity-60">Answer</p>
                <p className="m-0 mt-1 text-xl font-extrabold tabular-nums">1,800</p>
                <p className="m-0 text-[10px] font-bold opacity-65">Oreos</p>
              </div>
            </div>
            <div>
              <p className="m-0 text-[9px] font-bold tracking-widest uppercase opacity-80">You landed</p>
              <p className="m-0 text-xl font-extrabold text-[#FFE566]">1.45× Too Low</p>
            </div>
            <div className="relative flex h-12 items-end gap-0.5 rounded-lg bg-black/15 px-2 pt-2 pb-1">
              {sampleBars.map((h, idx) => (
                <div key={idx} className="flex-1 rounded-t-sm bg-white/35" style={{ height: `${h}%` }} />
              ))}
              <div className="absolute top-1 bottom-1 left-1/2 w-0.5 border-l border-dashed border-white/80" />
              <div className="absolute top-1 bottom-1 left-[42%] w-0.5 bg-[#FFE566]" />
            </div>
          </div>
        </div>
      </div>

      <div className="fermi-step-row">
        <div className="fermi-step-text">
          <h3 className="fermi-step-title">
            <span className="fermi-highlight">03. Compare with friends</span>
          </h3>
          <p className="fermi-step-body">
            Get your daily score, see how close each round landed, and share your result on your board.
          </p>
        </div>
        <div className="fermi-step-visual" aria-hidden="true">
          <div className="fermi-mock-card fermi-mock-card--s">
            <div className="flex justify-between text-[10px] font-bold opacity-80">
              <span>Fermi No. 005</span>
              <span>July 27, 2026</span>
            </div>
            <div>
              <p className="m-0 text-[10px] font-bold tracking-widest uppercase opacity-65">Score</p>
              <p className="m-0 text-4xl font-extrabold tracking-tight">1.94×</p>
            </div>
            <div className="space-y-1.5 border-t border-black/15 pt-2 text-[11px] font-bold">
              <div className="flex justify-between gap-2">
                <span className="truncate">How many Oreos are eaten daily?</span>
                <span>&lt; 1.45×</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="truncate">Paper bus tickets printed in London?</span>
                <span>&gt; 2.18×</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="truncate">Steps a mail carrier walks a year?</span>
                <span>&lt; 2.30×</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1 text-center text-[10px] font-extrabold tracking-widest uppercase">
              <span className="rounded-full bg-[#191817] py-2 text-[#F4D53B]">Share Result</span>
              <span className="rounded-full border border-[#191817] py-2">Copy Text</span>
            </div>
          </div>
        </div>
      </div>

      <div className="text-center">
        <button
          type="button"
          onClick={onPlay}
          className="min-h-11 cursor-pointer rounded-full bg-[var(--fermi-ink)] px-8 py-3 text-xs font-extrabold tracking-[0.2em] text-[var(--fermi-paper)] uppercase shadow-md transition hover:opacity-90"
        >
          PLAY TODAY →
        </button>
      </div>
    </section>
  )
}

/** Renders fermi.gg's Calculator and Scratch Pad modal sheet. */
function ToolsModal({
  roundIndex,
  calcExpr,
  calcValue,
  scratch,
  tab,
  onTab,
  onCalcChange,
  onScratchChange,
  onUseValue,
  onClose,
}: {
  roundIndex: number
  calcExpr: string
  calcValue: number | null
  scratch: string
  tab: 'calc' | 'scratch'
  onTab: (t: 'calc' | 'scratch') => void
  onCalcChange: (next: string) => void
  onScratchChange: (next: string) => void
  onUseValue: (val: number) => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fermi-modal-backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tab === 'calc' ? 'Calculator' : 'Scratch Pad'}
        className="fermi-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fermi-seg-tabs">
          <button
            type="button"
            onClick={() => onTab('calc')}
            className={`fermi-seg-tab${tab === 'calc' ? ' fermi-seg-tab--active' : ''}`}
          >
            Calculator
          </button>
          <button
            type="button"
            onClick={() => onTab('scratch')}
            className={`fermi-seg-tab${tab === 'scratch' ? ' fermi-seg-tab--active' : ''}`}
          >
            Scratch Pad
          </button>
        </div>

        {tab === 'calc' ? (
          <div>
            <div className="fermi-calc-screen">
              <input
                type="text"
                value={calcExpr}
                onChange={(e) => onCalcChange(e.target.value)}
                placeholder="0"
                aria-label="Calculator expression"
                className="w-full bg-transparent text-right text-2xl font-extrabold text-white placeholder:text-white/75 focus:outline-none"
              />
              {calcValue !== null && calcExpr.trim() !== '' && (
                <p className="m-0 mt-0.5 text-xs font-bold text-white/85 tabular-nums">
                  = {formatQuantity(calcValue)}
                </p>
              )}
            </div>

            <div className="mt-3.5 grid grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => onCalcChange('')}
                className="fermi-calc-key !bg-[#191817] !text-white"
              >
                C
              </button>
              <button
                type="button"
                onClick={() => onCalcChange(calcExpr.slice(0, -1))}
                aria-label="Backspace"
                className="fermi-calc-key text-base"
              >
                ⌫
              </button>
              <button type="button" onClick={() => onCalcChange(calcExpr + '%')} className="fermi-calc-key">
                %
              </button>
              <button
                type="button"
                onClick={() => onCalcChange(calcExpr + '÷')}
                className="fermi-calc-key !bg-[#9D4EDD] !text-white"
              >
                ÷
              </button>

              {CALC_KEYS.map((k) => (
                <button
                  key={k.label}
                  type="button"
                  onClick={() => onCalcChange(calcExpr + k.token)}
                  className={`fermi-calc-key ${k.tone}`}
                >
                  {k.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  if (calcValue !== null) onCalcChange(String(calcValue))
                }}
                className="fermi-calc-key !bg-[#F4D53B] !text-[#191817]"
              >
                =
              </button>
            </div>

            <div className="mt-3.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full px-4 py-2 text-xs font-bold tracking-wider uppercase opacity-70 hover:opacity-100"
              >
                Close
              </button>
              <button
                type="button"
                disabled={calcValue === null || calcValue <= 0}
                onClick={() => {
                  if (calcValue !== null && calcValue > 0) {
                    onUseValue(calcValue)
                    onClose()
                  }
                }}
                className="rounded-full bg-[#FF5E3A] px-5 py-2 text-xs font-extrabold tracking-widest text-white uppercase disabled:opacity-35"
              >
                Use value
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold opacity-70">
              <span>Q{roundIndex + 1}</span>
              <button type="button" onClick={() => onScratchChange('')} className="underline hover:opacity-100">
                Clear
              </button>
            </div>
            <textarea
              rows={7}
              value={scratch}
              onChange={(e) => onScratchChange(e.target.value)}
              placeholder="Jot notes, work things out..."
              aria-label="Scratch pad"
              className="fermi-scratch w-full resize-none rounded-xl border border-black/10 bg-[#fffbf2] p-3 text-[#191817] placeholder:text-[#191817]/40 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#191817] px-5 py-2 text-xs font-extrabold tracking-widest text-white uppercase"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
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

  const copyShare = async () => {
    try {
      await navigator.clipboard.writeText(share)
      setCopied(true)
      setNotice('Result copied.')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setNotice(share)
    }
  }

  return (
    <section className="fermi-board mx-auto w-full" data-testid="fermi-play">
      {!started && moves.length === 0 && (
        <>
          <div className="fermi-square text-center">
            <span className="fermi-card-brand">
              Fermi<span className="font-normal opacity-80">.gg</span>
            </span>
            <span className="fermi-card-num">No. {puzzle.editionId}</span>

            <div className="my-auto flex flex-col items-center justify-center py-4">
              {/* Mobile stacked lockup */}
              <h2 className="m-0 text-[3.05rem] leading-[0.86] font-extrabold tracking-tight sm:hidden">
                Make an
                <br />
                <span className="fermi-hero-word">educated</span>
                <br />
                guess.
              </h2>

              {/* Tablet / desktop wide lockup */}
              <div className="hidden flex-col items-center sm:flex">
                <h2 className="m-0 text-[3.65rem] leading-[0.95] font-extrabold tracking-tight">
                  Make a<span className="fermi-wide-caret" aria-hidden="true" /> guess.
                </h2>
                <span className="fermi-hero-word mt-1">educated</span>
              </div>
            </div>

            <div className="flex flex-col items-center gap-4 pt-4">
              <p className="m-0 text-sm font-bold tracking-[0.08em] opacity-90">
                Fermi #{puzzle.editionId} - {formatFermiDate(puzzle.date)}
              </p>
              <div className="flex items-center justify-center gap-5 opacity-85" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
                    <span className="opacity-65">Q{i + 1}</span>
                    <RoundIcon index={i} size={18} />
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setStarted(true)}
                data-hotkey="Enter Space"
                className="mt-2 min-h-12 cursor-pointer rounded-full bg-white px-8 py-3 text-xs font-extrabold tracking-[0.2em] text-[#FF5E3A] uppercase shadow-md transition hover:brightness-95"
              >
                PLAY TODAY&apos;S →
              </button>
            </div>
          </div>

          <HowToPlaySection onPlay={() => setStarted(true)} />
        </>
      )}

      {(started || moves.length > 0) && playing && round && (
        <div className="fermi-square">
          <span className="fermi-card-brand">
            Fermi<span className="font-normal opacity-80">.gg</span>
          </span>
          <div className="fermi-pager">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wide">
              <span>Q{activeIndex + 1}/3</span>
              <RoundIcon index={activeIndex} size={16} />
            </span>
          </div>
          <span className="fermi-card-num">No. {puzzle.editionId}</span>

          <div className="flex flex-1 flex-col justify-between gap-4 pt-2 sm:gap-6 sm:pt-4">
            {!revealed ? (
              <div className="space-y-2.5 pt-2">
                <h2 className="m-0 text-[26px] leading-[1.12] font-bold tracking-tight sm:text-[34px]">
                  {round.prompt}
                </h2>
                {round.qualifier && <p className="m-0 text-sm text-white/85">{round.qualifier}</p>}
              </div>
            ) : (
              <p className="m-0 truncate text-xs font-semibold text-white/80" title={round.prompt}>
                {round.prompt}
              </p>
            )}

            {!revealed ? (
              <form onSubmit={submitGuess} className="space-y-4">
                <div className="flex items-center gap-3 rounded-[19px] bg-white/18 px-5 py-3.5 focus-within:ring-2 focus-within:ring-white/55">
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
                    className="min-h-9 min-w-0 flex-1 bg-transparent text-[26px] font-bold text-white tabular-nums placeholder:text-[20px] placeholder:font-bold placeholder:text-white/60 focus:outline-none sm:text-[34px]"
                  />
                  <span className="shrink-0 text-xs font-extrabold tracking-wider text-white/80 uppercase">
                    {round.unit}
                  </span>
                </div>

                {parsedDraft !== null && draft.trim() !== String(parsedDraft) && (
                  <p className="m-0 px-2 text-xs font-semibold text-white/90 tabular-nums">
                    = {formatQuantity(parsedDraft)} {round.unit}
                  </p>
                )}

                {inputError && (
                  <p
                    role="alert"
                    className="m-0 rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-[#FFE566]"
                  >
                    {inputError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Open calculator"
                      onClick={() => setToolOpen('calc')}
                      className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-white/60 bg-white/10 text-white transition hover:bg-white/20"
                    >
                      <CalcIcon size={20} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolOpen('scratch')}
                      className="min-h-11 shrink-0 cursor-pointer rounded-full border border-white/50 bg-white/10 px-3 text-[10px] font-bold tracking-widest text-white uppercase hover:bg-white/20"
                    >
                      Scratch
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="min-h-11 shrink-0 cursor-pointer rounded-full border-2 border-white/80 bg-white/10 px-5 py-2.5 text-xs font-extrabold tracking-[0.16em] whitespace-nowrap text-white uppercase hover:bg-white/20"
                  >
                    LOCK IT IN ↵
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4">
                  <div className="rounded-[18px] bg-black/18 px-5 py-3">
                    <p className="m-0 text-[11px] font-extrabold tracking-[0.18em] text-white/75 uppercase">
                      You guessed
                    </p>
                    <p className="m-0 mt-1 text-3xl font-extrabold tabular-nums sm:text-4xl">
                      {revealedGuess !== undefined ? formatQuantity(revealedGuess) : '—'}
                    </p>
                  </div>

                  <div className="rounded-[18px] border-[3px] border-[#F4D53B] bg-[#fffbf2] px-5 py-3 text-[#191817] shadow-md">
                    <p className="m-0 text-[11px] font-extrabold tracking-[0.18em] text-[#5f5b55] uppercase">Answer</p>
                    <p className="m-0 mt-1 text-3xl font-extrabold tabular-nums sm:text-4xl">
                      {formatQuantity(round.answer)}
                    </p>
                    <p className="m-0 mt-0.5 text-xs font-bold text-[#3f3c37]">{round.unit}</p>
                    {(round.source || round.reference) && (
                      <p className="m-0 mt-1 text-[11px] text-[#5f5b55]">
                        Source:{' '}
                        {round.reference ? (
                          <a
                            href={round.reference}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline hover:text-[#191817]"
                          >
                            {round.source ?? round.reference}
                          </a>
                        ) : (
                          round.source
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {revealedFactor !== undefined && revealedSide && revealedGuess !== undefined && (
                  <div className="space-y-2.5">
                    <div>
                      <p className="m-0 text-[11px] font-extrabold tracking-[0.18em] text-white/80 uppercase">
                        You landed
                      </p>
                      <p className="fermi-stamp m-0 mt-0.5 text-[28px] font-extrabold text-[#FFE566] tabular-nums sm:text-3xl">
                        {formatFermiFactor(revealedFactor)} {LANDED_LABEL[revealedSide]}
                      </p>
                    </div>

                    <div className="relative h-[84px] w-full overflow-hidden rounded-xl bg-black/15 px-2 pt-4 pb-5">
                      {crowd && (
                        <div className="absolute inset-x-2 top-4 bottom-5 flex items-end gap-0.5">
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
                        className="absolute top-3 bottom-5 w-0.5 -translate-x-1/2"
                        style={{
                          left: '50%',
                          background:
                            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.85) 0 4px, transparent 4px 8px)',
                        }}
                      />
                      <div
                        className="fermi-marker absolute top-4 bottom-5 w-0.5 bg-[#FFE566]"
                        style={{ left: `${logPlotPercent(revealedGuess, round.answer)}%` }}
                      >
                        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#FFE566] px-1.5 py-0.5 text-[9px] leading-none font-extrabold text-[#191817] uppercase">
                          You
                        </span>
                      </div>
                      <div className="absolute inset-x-2 bottom-1 flex justify-between text-[10px] font-bold text-white/75">
                        <span>÷1,000</span>
                        <span>÷10</span>
                        <span>Answer</span>
                        <span>×10</span>
                        <span>×1,000</span>
                      </div>
                    </div>

                    {crowd?.percentile !== undefined && (
                      <p className="m-0 text-center text-xs font-semibold text-white/85">
                        Better than {Math.round(crowd.percentile)}% of players
                      </p>
                    )}

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/20">
                      <div
                        className="h-full rounded-full bg-[#FFE566] transition-[width] duration-300 motion-reduce:transition-none"
                        style={{ width: `${closenessPercent(revealedFactor)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    aria-label="Open calculator"
                    onClick={() => setToolOpen('calc')}
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-white/60 bg-white/10 text-white hover:bg-white/20"
                  >
                    <CalcIcon size={18} />
                  </button>
                  <button
                    type="button"
                    className="min-h-11 flex-1 cursor-pointer rounded-full bg-white px-6 py-2.5 text-xs font-extrabold tracking-[0.2em] text-[#FF5E3A] uppercase shadow-md hover:brightness-95"
                    data-hotkey="Enter Space"
                    onClick={() => setRevealRound(null)}
                  >
                    {moves.length >= FERMI_ROUNDS
                      ? activeIndex < FERMI_ROUNDS - 1
                        ? 'Back to summary →'
                        : 'See results →'
                      : `Question ${activeIndex + 2} →`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!playing && currentScore !== null && (
        <div className="fermi-square fermi-square--summary">
          <span className="fermi-card-brand">
            Fermi<span className="font-normal opacity-70">.gg</span>
          </span>
          <div className="fermi-pager" aria-label="Jump to question">
            {[0, 1, 2].map((i) => (
              <button
                key={i}
                type="button"
                aria-label={`Inspect question ${i + 1}`}
                onClick={() => setRevealRound(i)}
                className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-1 opacity-75 transition hover:opacity-100"
              >
                <span className="hidden text-[11px] font-bold opacity-65 sm:inline">Q{i + 1}</span>
                <RoundIcon index={i} size={18} />
              </button>
            ))}
          </div>
          <span className="fermi-card-num">No. {puzzle.editionId}</span>

          <div className="grid flex-1 gap-6 pt-3 sm:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] sm:items-start">
            <div className="space-y-4">
              <div>
                <p className="m-0 text-[11px] font-extrabold tracking-[0.18em] uppercase opacity-65">Score</p>
                <h2
                  className="m-0 mt-1 text-[54px] leading-none font-extrabold tracking-tight tabular-nums sm:text-[64px]"
                  data-testid="fermi-result"
                >
                  {formatFermiFactor(currentScore)}
                </h2>
              </div>

              <p className="m-0 text-xs font-semibold opacity-75">
                <SavedNote />
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={copyShare}
                  data-hotkey="s"
                  className="min-h-11 cursor-pointer rounded-full bg-[#191817] px-4 py-2.5 text-[11px] font-extrabold tracking-[0.14em] whitespace-nowrap text-[#F4D53B] uppercase shadow-sm hover:opacity-90"
                >
                  {copied ? 'Copied ✓' : 'Share Result'}
                </button>
                <button
                  type="button"
                  onClick={copyShare}
                  className="min-h-11 cursor-pointer rounded-full border-2 border-[#191817] bg-transparent px-4 py-2.5 text-[11px] font-extrabold tracking-[0.14em] whitespace-nowrap text-[#191817] uppercase hover:bg-black/5"
                >
                  Copy Text
                </button>
              </div>
            </div>

            <div>
              <p className="m-0 mb-2 text-[11px] font-extrabold tracking-[0.18em] uppercase opacity-65">Questions</p>
              <ol className="m-0 list-none divide-y divide-black/15 p-0 text-[13px]">
                {moves.map((guess, i) => {
                  const item = puzzle.rounds[i]!
                  const factor = fermiErrorFactor(guess, item.answer)
                  const side = fermiSide(guess, item.answer)
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => setRevealRound(i)}
                        className="flex w-full cursor-pointer items-baseline justify-between gap-3 py-2.5 text-left transition hover:opacity-75"
                      >
                        <span className="min-w-0 flex-1 font-bold">{item.prompt}</span>
                        <span className="shrink-0 font-extrabold tabular-nums">
                          <span className="mr-1 opacity-55">{SIDE_MARK[side]}</span>
                          {formatFermiFactor(factor)}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>
          </div>
        </div>
      )}

      {toolOpen && (
        <ToolsModal
          roundIndex={activeIndex}
          calcExpr={calcExpr}
          calcValue={calcValue}
          scratch={scratch}
          tab={toolOpen}
          onTab={setToolOpen}
          onCalcChange={setCalcExpr}
          onScratchChange={updateScratch}
          onUseValue={(val) => {
            setDraft(String(val))
            setInputError('')
          }}
          onClose={() => setToolOpen(null)}
        />
      )}

      <p role="status" className="mt-2 min-h-5 text-center text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>
    </section>
  )
}
