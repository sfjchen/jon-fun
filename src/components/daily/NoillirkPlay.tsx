'use client'
/**
 * Native Classic Daily (Crowdict / Noillirk) player with 10 timed rounds,
 * 5-band rarity scoring, Crowdict UI/animations, automatic sfjc.dev score saving, and keyboard shortcuts.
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

const BAND_COLORS: Record<NoillirkBand, { bg: string; text: string }> = {
  0: { bg: 'var(--band-0)', text: '#ffffff' },
  1: { bg: 'var(--band-1)', text: '#14183a' },
  2: { bg: 'var(--band-2)', text: '#ffffff' },
  3: { bg: 'var(--band-3)', text: '#ffffff' },
  4: { bg: 'var(--band-4)', text: '#14183a' },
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

/** Renders the native Noillirk Classic Daily game with Crowdict styling and transitions. */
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
    const cleaned = isValidNoillirkGuess(input)
    if (!cleaned) {
      setError(`Enter 1-${NOILLIRK_MAX_ANSWER_LENGTH} characters (no links, phone numbers, or @handles).`)
      return
    }
    completeRound(cleaned)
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
  const isTimerWarn = secondsLeft <= 5

  return (
    <div className="mx-auto max-w-2xl space-y-5 py-2">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--edge)] pb-3.5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="nl-display text-3xl font-extrabold text-[var(--ink)]">Noillirk</h1>
            <span className="nl-badge bg-[var(--paper-2)] text-[var(--kicker)] border border-[var(--edge-2)]">
              Classic Daily #{edition}
            </span>
          </div>
          <p className="mt-0.5 text-xs font-medium text-[var(--ink-3)]">{dailyDay} · Crowdict</p>
        </div>
        {phase !== 'ready' && (
          <div className="flex items-center gap-2">
            <span className="nl-hp is-ppl" title="Matched crowd people">
              🧍 {replay?.people ?? 0}/100
            </span>
            <div className="nl-hp">
              <span key={replay?.score ?? 0} className="nl-score-bump">
                {replay?.score ?? 0}
              </span>
              <span className="text-[var(--ink-3)] font-semibold">/ {NOILLIRK_MAX_POINTS}</span>
            </div>
          </div>
        )}
      </div>

      {/* 10-round Crowdict band progress strip */}
      {phase !== 'ready' && (
        <div className="flex items-center justify-center gap-2" aria-label="Round progress">
          {Array.from({ length: NOILLIRK_ROUNDS }, (_, i) => {
            const r = replay?.rounds[i]
            const isCurrent = phase !== 'done' && i === roundIndex
            const played = phase === 'done' || i < roundIndex || (i === roundIndex && phase === 'reveal')
            const bandColor = played
              ? r?.band !== null && r?.band !== undefined
                ? BAND_COLORS[r.band].bg
                : 'var(--miss)'
              : 'transparent'
            return (
              <span
                key={i}
                title={`Round ${i + 1} (${NOILLIRK_WEIGHTS[i]}x)`}
                className={`inline-block h-3.5 w-3.5 rounded-full border transition-all duration-200 ${
                  isCurrent ? 'scale-125 ring-2 ring-[var(--tomato)] ring-offset-2 ring-offset-[var(--paper)]' : ''
                }`}
                style={{
                  backgroundColor: bandColor,
                  borderColor: played ? bandColor : 'var(--edge-2)',
                  opacity: played || isCurrent ? 1 : 0.45,
                }}
              />
            )
          })}
        </div>
      )}

      {/* Ready screen */}
      {phase === 'ready' && (
        <div className="nl-card p-6 sm:p-8 text-center space-y-5">
          <div className="space-y-2">
            <div className="nl-qmeta justify-center">
              <span>10 Prompts</span>
              <span>·</span>
              <span>30s Per Round</span>
              <span>·</span>
              <span>1x–4x Multiplier</span>
            </div>
            <h2 className="nl-display text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">
              Classic Daily #{edition}
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--ink-2)]">
              Name an answer from the crowd. Rarer accepted answers score more points, multiplied by the round weight.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {NOILLIRK_BANDS.map((b) => (
              <span
                key={b.id}
                className="nl-badge"
                style={{ backgroundColor: BAND_COLORS[b.id].bg, color: BAND_COLORS[b.id].text }}
              >
                {b.name} · {b.points}
              </span>
            ))}
          </div>

          <div className="pt-1">
            <button type="button" onClick={() => startRound(0)} className="nl-play">
              Start Game (Enter)
            </button>
          </div>
        </div>
      )}

      {/* Playing screen */}
      {phase === 'playing' && currentPrompt && (
        <div key={`play-${roundIndex}`} className="nl-card nl-qcard p-5 sm:p-6 space-y-5">
          <div className="nl-qmeta">
            <span>
              Round {roundIndex + 1} of {NOILLIRK_ROUNDS}
            </span>
            <span className="nl-mult">{currentWeight}x</span>
            <span className="flex-1" />
            <span className={`nl-hp ${isTimerWarn ? 'is-warn' : ''}`}>{secondsLeft}s</span>
          </div>

          <div className="nl-qbar" data-warn={isTimerWarn ? 'true' : undefined}>
            <i style={{ width: `${timerPct}%` }} />
          </div>

          <div className="py-3 text-center">
            <h2 className="nl-qtext">{currentPrompt.text}</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="nl-field">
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
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>
              <button type="button" onClick={() => completeRound(null)} className="nl-skip shrink-0">
                Skip
              </button>
              <button type="submit" className="nl-go shrink-0">
                Go
              </button>
            </div>
            {error && (
              <p role="alert" className="text-xs font-semibold text-[var(--cobalt)]">
                {error}
              </p>
            )}
          </form>
        </div>
      )}

      {/* Round reveal screen */}
      {phase === 'reveal' && lastRound && (
        <div key={`reveal-${roundIndex}`} className="nl-card nl-chip p-6 space-y-5">
          <div className="nl-qmeta">
            <span>
              Round {roundIndex + 1} · {lastRound.weight}x
            </span>
            <span className="flex-1" />
            {lastRound.band !== null ? (
              <span
                className="nl-badge"
                style={{
                  backgroundColor: BAND_COLORS[lastRound.band].bg,
                  color: BAND_COLORS[lastRound.band].text,
                }}
              >
                {NOILLIRK_BANDS[lastRound.band]?.name}
              </span>
            ) : (
              <span className="nl-badge bg-[var(--miss)] text-[#14183a]">Miss</span>
            )}
          </div>

          <p className="text-sm font-semibold text-[var(--ink-2)]">{currentPrompt?.text ?? lastRound.promptId}</p>

          {lastRound.band !== null ? (
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <div className="nl-ans truncate">{lastRound.canonical}</div>
                <div className="mt-1 text-xs font-semibold text-[var(--ink-3)]">
                  {lastRound.base} base × {lastRound.weight}x · +{lastRound.people} people
                </div>
              </div>
              <div className="nl-plus shrink-0" style={{ color: BAND_COLORS[lastRound.band].bg }}>
                +{lastRound.points}
              </div>
            </div>
          ) : (
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <div className="nl-ans text-[var(--ink-2)]">
                  {lastRound.typed ? `"${lastRound.typed}"` : 'Skipped / Time up'}
                </div>
                <div className="mt-1 text-xs font-semibold text-[var(--ink-3)]">
                  {lastRound.typed ? 'Not on the crowd board' : 'No answer submitted'}
                </div>
              </div>
              <div className="nl-plus shrink-0 text-[var(--miss)]">+0</div>
            </div>
          )}

          {/* Crowdict 5-band rarity bar */}
          <ul className="nl-bandbar" aria-label="Rarity band">
            {NOILLIRK_BANDS.map((b) => {
              const active = lastRound.band === b.id
              return (
                <li
                  key={b.id}
                  title={`${b.name} (${b.points} pts)`}
                  className={active ? 'is-on' : undefined}
                  style={{ backgroundColor: BAND_COLORS[b.id].bg }}
                />
              )
            })}
          </ul>

          <div className="pt-1 text-center">
            <button type="button" onClick={advanceRound} className="nl-play">
              {roundIndex >= NOILLIRK_ROUNDS - 1 ? 'See Results (Enter)' : 'Next Round (Enter)'}
            </button>
          </div>
        </div>
      )}

      {/* Summary screen */}
      {phase === 'done' && replay && (
        <div className="space-y-4">
          <div className="nl-scoreline p-6 text-center space-y-3">
            <div className="inline-flex">
              <span className="nl-badge bg-[var(--tomato)] text-[var(--lamp-ink)]">
                {noillirkTitle(replay.rounds)}
              </span>
            </div>
            <div className="nl-score-big">
              {replay.score.toLocaleString()}{' '}
              <span className="text-lg font-semibold text-[var(--ink-3)]">/ {NOILLIRK_MAX_POINTS.toLocaleString()}</span>
            </div>
            <div className="text-sm font-semibold text-[var(--ink-2)]">
              🧍 {replay.people.toLocaleString()}/100 people · Score saved to sfjc.dev
            </div>
            <div className="pt-2">
              <button type="button" onClick={handleCopyShare} className="nl-play">
                {copied ? 'Copied!' : 'Share Result'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {replay.rounds.map((r, idx) => {
              const bandMeta = r.band !== null ? NOILLIRK_BANDS[r.band] : null
              const bandStyle = r.band !== null ? BAND_COLORS[r.band] : null
              return (
                <div key={r.promptId} className="nl-row flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-[var(--ink)]">
                      {idx + 1}. {puzzle.prompts[idx]?.text ?? r.promptId}
                    </div>
                    <div className="truncate text-xs text-[var(--ink-3)]">
                      {r.canonical ? `${r.canonical} (${r.typed})` : r.typed ? `Miss: ${r.typed}` : 'No answer'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {bandMeta && bandStyle ? (
                      <span
                        className="nl-badge"
                        style={{ backgroundColor: bandStyle.bg, color: bandStyle.text }}
                      >
                        {bandMeta.name}
                      </span>
                    ) : (
                      <span className="nl-badge bg-[var(--miss)]/25 text-[var(--ink-3)]">
                        {NOILLIRK_MISS_CIRCLE} Miss
                      </span>
                    )}
                    <span className="nl-display w-14 text-right text-base font-extrabold text-[var(--ink)]">
                      +{r.points}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
