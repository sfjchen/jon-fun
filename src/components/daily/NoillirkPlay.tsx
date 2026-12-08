'use client'
/**
 * Native Classic Daily (Crowdict / Noillirk) player with 10 timed rounds,
 * 5-band rarity scoring, automatic sfjc.dev score saving, and keyboard shortcuts.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { logResult } from '@/lib/results'
import {
  NOILLIRK_BANDS,
  NOILLIRK_MAX_ANSWER_LENGTH,
  NOILLIRK_MAX_POINTS,
  NOILLIRK_MISS_CIRCLE,
  NOILLIRK_ROUNDS,
  NOILLIRK_ROUND_MS,
  NOILLIRK_WEIGHTS,
  isValidNoillirkGuess,
  matchNoillirkAnswer,
  noillirkEditionNumber,
  noillirkPeople,
  noillirkRunKey,
  noillirkShareText,
  noillirkTitle,
  replayNoillirk,
  type NoillirkBand,
  type NoillirkRoundResult,
} from '@/lib/noillirk'
import type { NoillirkPuzzle } from '@/lib/daily/noillirk'

type Phase = 'ready' | 'playing' | 'reveal' | 'done'

interface SavedRun {
  answers: (string | null)[]
  phase: Phase
  roundIndex: number
  savedScore?: boolean
}

const BAND_STYLES: Record<NoillirkBand, { bg: string; border: string; text: string }> = {
  0: { bg: 'bg-emerald-500/15', border: 'border-emerald-500/40', text: 'text-emerald-700 dark:text-emerald-300' },
  1: { bg: 'bg-amber-400/15', border: 'border-amber-400/40', text: 'text-amber-700 dark:text-amber-300' },
  2: { bg: 'bg-orange-500/15', border: 'border-orange-500/40', text: 'text-orange-700 dark:text-orange-300' },
  3: { bg: 'bg-purple-500/15', border: 'border-purple-500/40', text: 'text-purple-700 dark:text-purple-300' },
  4: { bg: 'bg-sky-500/15', border: 'border-sky-500/40', text: 'text-sky-700 dark:text-sky-300' },
}

const MISS_STYLE = {
  bg: 'bg-zinc-500/10',
  border: 'border-zinc-400/30',
  text: 'text-zinc-600 dark:text-zinc-400',
}

/** Loads a saved Noillirk run from localStorage for the given day. */
function loadSavedRun(day: string): SavedRun | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(noillirkRunKey(day))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedRun>
    if (!Array.isArray(parsed.answers) || parsed.answers.length !== NOILLIRK_ROUNDS) return null
    return {
      answers: parsed.answers.map((a) => (typeof a === 'string' ? a : null)),
      phase: parsed.phase === 'done' ? 'done' : 'ready',
      roundIndex: typeof parsed.roundIndex === 'number' ? parsed.roundIndex : 0,
      savedScore: Boolean(parsed.savedScore),
    }
  } catch {
    return null
  }
}

/** Persists the current Noillirk run to localStorage. */
function persistRun(day: string, run: SavedRun) {
  try {
    localStorage.setItem(noillirkRunKey(day), JSON.stringify(run))
  } catch {
    // Ignore storage quota errors
  }
}

/** Renders the native Noillirk Classic Daily game. */
export default function NoillirkPlay({ puzzle, dailyDay }: { puzzle: NoillirkPuzzle; dailyDay: string }) {
  const initial = useMemo(() => loadSavedRun(dailyDay), [dailyDay])
  const [phase, setPhase] = useState<Phase>(() => (initial?.phase === 'done' ? 'done' : 'ready'))
  const [roundIndex, setRoundIndex] = useState<number>(() => (initial?.phase === 'done' ? NOILLIRK_ROUNDS - 1 : 0))
  const [answers, setAnswers] = useState<(string | null)[]>(() =>
    initial?.answers ?? Array.from({ length: NOILLIRK_ROUNDS }, () => null),
  )
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msLeft, setMsLeft] = useState(NOILLIRK_ROUND_MS)
  const [copied, setCopied] = useState(false)
  const [lastRound, setLastRound] = useState<NoillirkRoundResult | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const roundEndsAtRef = useRef<number>(0)
  const savedScoreRef = useRef<boolean>(initial?.savedScore ?? false)

  const edition = useMemo(() => noillirkEditionNumber(dailyDay), [dailyDay])
  const replay = useMemo(() => {
    const res = replayNoillirk(puzzle, answers)
    return typeof res === 'string' ? null : res
  }, [puzzle, answers])

  const completeRound = useCallback(
    (rawGuess: string | null) => {
      const prompt = puzzle.prompts[roundIndex]
      if (!prompt) return
      const weight = NOILLIRK_WEIGHTS[roundIndex] ?? 1
      const matched = rawGuess ? matchNoillirkAnswer(prompt, rawGuess) : null
      const band = matched ? matched.band : null
      const base = band !== null ? (NOILLIRK_BANDS[band]?.points ?? 0) : 0
      const points = base * weight
      const roundResult: NoillirkRoundResult = {
        promptId: prompt.id,
        typed: rawGuess ?? '',
        canonical: matched?.canonical ?? null,
        band,
        base,
        weight,
        points,
        people: noillirkPeople(points),
      }

      setAnswers((prev) => {
        const next = [...prev]
        next[roundIndex] = rawGuess
        const isLast = roundIndex >= NOILLIRK_ROUNDS - 1
        if (isLast) {
          const finalReplay = replayNoillirk(puzzle, next)
          if (typeof finalReplay !== 'string' && !savedScoreRef.current) {
            savedScoreRef.current = true
            logResult('noillirk', finalReplay.score, NOILLIRK_ROUNDS, dailyDay, {
              moves: { answers: next, boardVersion: puzzle.boardVersion },
            })
          }
          persistRun(dailyDay, { answers: next, phase: 'done', roundIndex, savedScore: true })
        }
        return next
      })

      setLastRound(roundResult)
      setError(null)
      setInput('')
      setPhase('reveal')
    },
    [dailyDay, puzzle, roundIndex],
  )

  const startRound = useCallback((idx: number) => {
    setRoundIndex(idx)
    setInput('')
    setError(null)
    setLastRound(null)
    setMsLeft(NOILLIRK_ROUND_MS)
    roundEndsAtRef.current = Date.now() + NOILLIRK_ROUND_MS
    setPhase('playing')
  }, [])

  const advanceRound = useCallback(() => {
    if (roundIndex >= NOILLIRK_ROUNDS - 1) {
      setPhase('done')
    } else {
      startRound(roundIndex + 1)
    }
  }, [roundIndex, startRound])

  // Countdown timer during active round
  useEffect(() => {
    if (phase !== 'playing') return
    const id = setInterval(() => {
      const remaining = Math.max(0, roundEndsAtRef.current - Date.now())
      setMsLeft(remaining)
      if (remaining <= 0) {
        clearInterval(id)
        completeRound(null)
      }
    }, 100)
    return () => clearInterval(id)
  }, [phase, completeRound])

  // Auto-focus input when a round starts
  useEffect(() => {
    if (phase === 'playing') {
      inputRef.current?.focus()
    }
  }, [phase, roundIndex])

  // Keyboard shortcuts: Enter to start or advance
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Enter') return
      if (phase === 'ready') {
        e.preventDefault()
        startRound(0)
      } else if (phase === 'reveal') {
        e.preventDefault()
        advanceRound()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, startRound, advanceRound])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (phase !== 'playing') return
    const err = isValidNoillirkGuess(input)
    if (err) {
      setError(err)
      return
    }
    completeRound(input.trim())
  }

  async function handleCopyShare() {
    if (!replay) return
    const text = noillirkShareText(puzzle, replay)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }

  const currentPrompt = puzzle.prompts[roundIndex]
  const currentWeight = NOILLIRK_WEIGHTS[roundIndex] ?? 1
  const secondsLeft = Math.ceil(msLeft / 1000)
  const timerPct = Math.max(0, Math.min(100, (msLeft / NOILLIRK_ROUND_MS) * 100))

  return (
    <div className="mx-auto max-w-2xl space-y-5 py-2">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ink-border)] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-lora text-2xl font-bold">Noillirk</h1>
            <span className="rounded-full border border-[var(--ink-border)] px-2 py-0.5 text-xs text-[var(--ink-muted)]">
              Classic Daily #{edition}
            </span>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">{dailyDay} · Crowdict</p>
        </div>
        {phase !== 'ready' && (
          <div className="text-right">
            <div className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">Score</div>
            <div className="font-mono text-xl font-bold">
              {replay?.score ?? 0} <span className="text-sm font-normal text-[var(--ink-muted)]">/ {NOILLIRK_MAX_POINTS}</span>
            </div>
          </div>
        )}
      </div>

      {/* Progress dots */}
      {phase !== 'ready' && (
        <div className="flex items-center justify-center gap-1.5" aria-label="Round progress">
          {Array.from({ length: NOILLIRK_ROUNDS }, (_, i) => {
            const r = replay?.rounds[i]
            const isCurrent = phase !== 'done' && i === roundIndex
            const played = phase === 'done' || i < roundIndex || (i === roundIndex && phase === 'reveal')
            const dot = played
              ? r?.band !== null && r?.band !== undefined
                ? (NOILLIRK_BANDS[r.band]?.circle ?? NOILLIRK_MISS_CIRCLE)
                : NOILLIRK_MISS_CIRCLE
              : '⚪'
            return (
              <span
                key={i}
                title={`Round ${i + 1} (${NOILLIRK_WEIGHTS[i]}x)`}
                className={`text-base transition-transform ${isCurrent ? 'scale-125' : 'opacity-85'}`}
              >
                {dot}
              </span>
            )
          })}
        </div>
      )}

      {/* Ready screen */}
      {phase === 'ready' && (
        <div className="rounded-2xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-6 text-center shadow-sm space-y-4">
          <h2 className="font-lora text-xl font-semibold">Classic Daily #{edition}</h2>
          <p className="text-sm text-[var(--ink-muted)]">
            10 prompts, 30 seconds each. Name an answer from the crowd — rarer accepted answers score more points,
            multiplied by the round weight (1x to 4x).
          </p>
          <div className="flex flex-wrap justify-center gap-2 text-xs">
            {NOILLIRK_BANDS.map((b, idx) => (
              <span key={idx} className="rounded-full border border-[var(--ink-border)] px-2.5 py-1">
                {b.circle} {b.points} pts
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => startRound(0)}
            className="mt-2 rounded-xl bg-neutral-900 px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-neutral-900"
          >
            Start Game (Enter)
          </button>
        </div>
      )}

      {/* Playing screen */}
      {phase === 'playing' && currentPrompt && (
        <div className="rounded-2xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
            <span>
              Round {roundIndex + 1} of {NOILLIRK_ROUNDS}
            </span>
            <span className="rounded-full border border-[var(--ink-border)] px-2.5 py-0.5 font-semibold text-[var(--ink)]">
              {currentWeight}x weight
            </span>
            <span className={`font-mono text-sm font-bold ${secondsLeft <= 5 ? 'text-red-500' : ''}`}>
              {secondsLeft}s
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ink-border)]/40">
            <div
              className={`h-full transition-all duration-100 ${secondsLeft <= 5 ? 'bg-red-500' : 'bg-[var(--ink)]'}`}
              style={{ width: `${timerPct}%` }}
            />
          </div>

          <div className="py-2 text-center">
            <h2 className="font-lora text-xl font-bold sm:text-2xl">{currentPrompt.text}</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              ref={inputRef}
              type="text"
              value={input}
              maxLength={NOILLIRK_MAX_ANSWER_LENGTH}
              onChange={(e) => {
                setInput(e.target.value)
                if (error) setError(null)
              }}
              placeholder="Type your answer..."
              className="w-full rounded-xl border border-[var(--ink-border)] bg-transparent px-4 py-3 text-base outline-none focus:border-[var(--ink)]"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
            {error && (
              <p role="alert" className="text-xs text-red-500">
                {error}
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => completeRound(null)}
                className="rounded-xl border border-[var(--ink-border)] px-4 py-2.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Skip
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--ink)] px-6 py-2.5 text-sm font-semibold text-[var(--ink-paper)] transition hover:opacity-90"
              >
                Submit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Round reveal screen */}
      {phase === 'reveal' && lastRound && (
        <div
          className={`rounded-2xl border p-6 text-center shadow-sm space-y-4 ${
            lastRound.band !== null ? `${BAND_STYLES[lastRound.band].bg} ${BAND_STYLES[lastRound.band].border}` : `${MISS_STYLE.bg} ${MISS_STYLE.border}`
          }`}
        >
          <div className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">
            Round {roundIndex + 1} · {lastRound.weight}x
          </div>
          <h2 className="font-lora text-lg font-semibold">{currentPrompt?.text ?? lastRound.promptId}</h2>
          {lastRound.band !== null ? (
            <div className="space-y-1">
              <div className="text-3xl">{NOILLIRK_BANDS[lastRound.band]?.circle ?? NOILLIRK_MISS_CIRCLE}</div>
              <div className={`text-lg font-bold ${BAND_STYLES[lastRound.band].text}`}>
                {lastRound.canonical} — +{lastRound.points} pts
              </div>
              <div className="text-xs text-[var(--ink-muted)]">
                {NOILLIRK_BANDS[lastRound.band]?.points ?? 0} base × {lastRound.weight}x
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="text-3xl">{NOILLIRK_MISS_CIRCLE}</div>
              <div className={`text-base font-semibold ${MISS_STYLE.text}`}>
                {lastRound.typed ? `"${lastRound.typed}" was not on the board` : 'Skipped / Time up'} — 0 pts
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={advanceRound}
            className="rounded-xl bg-[var(--ink)] px-6 py-2.5 text-sm font-semibold text-[var(--ink-paper)] transition hover:opacity-90"
          >
            {roundIndex >= NOILLIRK_ROUNDS - 1 ? 'See Results (Enter)' : 'Next Round (Enter)'}
          </button>
        </div>
      )}

      {/* Summary screen */}
      {phase === 'done' && replay && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-6 text-center shadow-sm space-y-3">
            <div className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">
              {noillirkTitle(replay.rounds)}
            </div>
            <div className="font-mono text-4xl font-bold">
              {replay.score} <span className="text-lg font-normal text-[var(--ink-muted)]">/ {NOILLIRK_MAX_POINTS}</span>
            </div>
            <div className="text-sm text-[var(--ink-muted)]">
              {replay.people.toLocaleString()} people · Score saved to sfjc.dev
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={handleCopyShare}
                className="rounded-xl bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-paper)] transition hover:opacity-90"
              >
                {copied ? 'Copied!' : 'Share Result'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {replay.rounds.map((r, idx) => (
              <div
                key={r.promptId}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {idx + 1}. {puzzle.prompts[idx]?.text ?? r.promptId}
                  </div>
                  <div className="truncate text-xs text-[var(--ink-muted)]">
                    {r.canonical ? `${r.canonical} (${r.typed})` : r.typed ? `Miss: ${r.typed}` : 'No answer'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span>{r.band !== null ? (NOILLIRK_BANDS[r.band]?.circle ?? NOILLIRK_MISS_CIRCLE) : NOILLIRK_MISS_CIRCLE}</span>
                  <span className="w-12 text-right font-mono font-semibold">+{r.points}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
