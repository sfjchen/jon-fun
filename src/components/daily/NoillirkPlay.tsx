'use client'
/**
 * Native Classic Daily (Crowdict / Noillirk) player with 10 timed rounds,
 * 5-band rarity scoring, Crowdict UI/animations, automatic sfjc.dev score saving, and keyboard shortcuts.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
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
  noillirkRunKey,
  noillirkShareText,
  noillirkTitle,
  noillirkTopAnswers,
  replayNoillirk,
  scoreNoillirkRound,
  type NoillirkBand,
  type NoillirkRoundResult,
} from '@/lib/noillirk'
import type { NoillirkPuzzle } from '@/lib/daily/noillirk'

type Phase = 'ready' | 'playing' | 'reveal' | 'done'
type RoundOutcomeReason = 'answer' | 'pass' | 'timeout'

interface RevealState extends NoillirkRoundResult {
  reason: RoundOutcomeReason
}

interface SavedRun {
  answers: (string | null)[]
  phase: Phase
  roundIndex: number
  savedScore?: boolean
  boardVersion?: string
}

const BAND_COLORS: Record<NoillirkBand, { bg: string; text: string }> = {
  0: { bg: 'var(--band-0)', text: '#14183a' },
  1: { bg: 'var(--band-1)', text: '#14183a' },
  2: { bg: 'var(--band-2)', text: '#14183a' },
  3: { bg: 'var(--band-3)', text: '#14183a' },
  4: { bg: 'var(--band-4)', text: '#14183a' },
}

/** Extracts an answer array from either a raw array or a `{ answers }` moves envelope. */
function extractAnswers(raw: unknown): (string | null)[] | null {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { answers?: unknown }).answers)
      ? (raw as { answers: unknown[] }).answers
      : null
  if (!list || list.length !== NOILLIRK_ROUNDS) return null
  return list.map((a) => (typeof a === 'string' ? a : null))
}

/** Loads a saved Noillirk run from localStorage for the given day. */
function loadSavedRun(day: string): SavedRun | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(noillirkRunKey(day))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedRun>
    const answers = extractAnswers(parsed.answers)
    if (!answers) return null
    return {
      answers,
      phase: parsed.phase === 'done' ? 'done' : 'ready',
      roundIndex: typeof parsed.roundIndex === 'number' ? parsed.roundIndex : 0,
      savedScore: Boolean(parsed.savedScore),
      ...(typeof parsed.boardVersion === 'string' ? { boardVersion: parsed.boardVersion } : {}),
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
  const [answers, setAnswers] = useState<(string | null)[]>(
    () => initial?.answers ?? Array.from({ length: NOILLIRK_ROUNDS }, () => null),
  )
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msLeft, setMsLeft] = useState(NOILLIRK_ROUND_MS)
  const [copied, setCopied] = useState(false)
  const [lastRound, setLastRound] = useState<RevealState | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const roundEndsAtRef = useRef<number>(0)
  const pausedRemainingRef = useRef<number | null>(null)
  const roundDoneRef = useRef<boolean>(false)
  const answersRef = useRef<(string | null)[]>(answers)
  const savedScoreRef = useRef<boolean>(initial?.savedScore ?? false)

  const edition = useMemo(() => puzzle.editionId ?? noillirkEditionNumber(dailyDay), [puzzle.editionId, dailyDay])
  const replay = useMemo(() => {
    const res = replayNoillirk(puzzle, answers)
    return typeof res === 'string' ? null : res
  }, [puzzle, answers])

  const completeRound = useCallback(
    (rawGuess: string | null, reason: RoundOutcomeReason) => {
      if (roundDoneRef.current) return
      const prompt = puzzle.prompts[roundIndex]
      if (!prompt) return
      roundDoneRef.current = true
      pausedRemainingRef.current = null

      const roundResult = scoreNoillirkRound(prompt, roundIndex, rawGuess)
      const nextAnswers = [...answersRef.current]
      nextAnswers[roundIndex] = roundResult.band !== null ? roundResult.typed : null
      answersRef.current = nextAnswers
      setAnswers(nextAnswers)

      const isLast = roundIndex >= NOILLIRK_ROUNDS - 1
      if (isLast) {
        const finalReplay = replayNoillirk(puzzle, nextAnswers)
        if (typeof finalReplay !== 'string' && !savedScoreRef.current) {
          savedScoreRef.current = true
          logResult('noillirk', finalReplay.score, NOILLIRK_ROUNDS, dailyDay, {
            moves: { answers: nextAnswers, boardVersion: puzzle.boardVersion },
            sourceDate: puzzle.date,
            max: NOILLIRK_MAX_POINTS,
            solved: finalReplay.rounds.some((r) => r.band !== null),
          })
        }
        persistRun(dailyDay, {
          answers: nextAnswers,
          phase: 'done',
          roundIndex,
          savedScore: true,
          boardVersion: puzzle.boardVersion,
        })
      }

      setLastRound({ ...roundResult, reason })
      setError(null)
      setInput('')
      setPhase('reveal')
    },
    [dailyDay, puzzle, roundIndex],
  )

  const startRound = useCallback((idx: number) => {
    roundDoneRef.current = false
    setRoundIndex(idx)
    setInput('')
    setError(null)
    setLastRound(null)
    setMsLeft(NOILLIRK_ROUND_MS)
    if (typeof document !== 'undefined' && document.hidden) {
      pausedRemainingRef.current = NOILLIRK_ROUND_MS
      roundEndsAtRef.current = Date.now() + NOILLIRK_ROUND_MS
    } else {
      pausedRemainingRef.current = null
      roundEndsAtRef.current = Date.now() + NOILLIRK_ROUND_MS
    }
    setPhase('playing')
  }, [])

  const advanceRound = useCallback(() => {
    if (roundIndex >= NOILLIRK_ROUNDS - 1) {
      setPhase('done')
    } else {
      startRound(roundIndex + 1)
    }
  }, [roundIndex, startRound])

  // Countdown timer during active round, paused while the tab is hidden
  useEffect(() => {
    if (phase !== 'playing') return
    const syncVisibility = () => {
      if (document.hidden) {
        if (pausedRemainingRef.current === null) {
          const remaining = Math.max(0, roundEndsAtRef.current - Date.now())
          pausedRemainingRef.current = remaining
          setMsLeft(remaining)
        }
      } else if (pausedRemainingRef.current !== null) {
        const remaining = pausedRemainingRef.current
        pausedRemainingRef.current = null
        roundEndsAtRef.current = Date.now() + remaining
        setMsLeft(remaining)
      }
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    const id = setInterval(() => {
      if (document.hidden || pausedRemainingRef.current !== null) return
      const remaining = Math.max(0, roundEndsAtRef.current - Date.now())
      setMsLeft(remaining)
      if (remaining <= 0) {
        clearInterval(id)
        completeRound(null, 'timeout')
      }
    }, 100)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [phase, completeRound])

  // Auto-focus input when a round starts
  useEffect(() => {
    if (phase === 'playing') {
      inputRef.current?.focus()
    }
  }, [phase, roundIndex])

  // Keyboard shortcuts: Enter to start or advance when not interacting with another control
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Enter' || e.repeat) return
      const target = e.target
      if (
        target instanceof HTMLElement &&
        target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
      ) {
        return
      }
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
    if (phase !== 'playing' || !currentPrompt) return
    const cleaned = isValidNoillirkGuess(input)
    if (!cleaned) {
      setError(`Enter 1-${NOILLIRK_MAX_ANSWER_LENGTH} characters (no links, phone numbers, or @handles).`)
      inputRef.current?.focus()
      return
    }
    const matched = matchNoillirkAnswer(currentPrompt, cleaned)
    if (!matched) {
      setError(`"${cleaned}" isn't on the list — try another answer.`)
      inputRef.current?.focus()
      inputRef.current?.select()
      return
    }
    completeRound(cleaned, 'answer')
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
  const topAnswers = useMemo(() => (currentPrompt ? noillirkTopAnswers(currentPrompt) : []), [currentPrompt])

  return (
    <div className="mx-auto max-w-2xl space-y-5 py-2">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--edge)] pb-3.5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="nl-display text-3xl font-extrabold text-[var(--ink)]">Noillirk</h1>
            <span className="nl-badge border border-[var(--edge-2)] bg-[var(--paper-2)] text-[var(--kicker)]">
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
              <span className="font-semibold text-[var(--ink-3)]">/ {NOILLIRK_MAX_POINTS}</span>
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
        <div className="nl-card space-y-5 p-6 text-center sm:p-8">
          <div className="space-y-2">
            <div className="nl-qmeta justify-center">
              <span>10 Prompts</span>
              <span>·</span>
              <span>30s Per Round</span>
              <span>·</span>
              <span>1x–4x Multiplier</span>
            </div>
            <h2 className="nl-display text-2xl font-extrabold text-[var(--ink)] sm:text-3xl">
              Classic Daily #{edition}
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--ink-2)]">
              Think like the crowd. More common accepted answers score more points, multiplied by each round’s weight.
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
        <div key={`play-${roundIndex}`} className="nl-card nl-qcard space-y-5 p-5 sm:p-6">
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
              <button type="button" onClick={() => completeRound(null, 'pass')} className="nl-skip shrink-0">
                Pass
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
        <div key={`reveal-${roundIndex}`} className="nl-card nl-chip space-y-5 p-6">
          <div className="nl-qmeta">
            <span>
              Round {roundIndex + 1} of {NOILLIRK_ROUNDS} · {lastRound.weight}x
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
              <span className="nl-badge bg-[var(--miss)] text-[#14183a]">
                {lastRound.reason === 'timeout' ? 'Out of time' : 'Passed'}
              </span>
            )}
          </div>

          <p className="text-sm font-semibold text-[var(--ink-2)]">{currentPrompt?.text ?? lastRound.promptId}</p>

          {lastRound.band !== null ? (
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <div className="nl-ans truncate">{lastRound.canonical}</div>
                <div className="mt-1 text-xs font-semibold text-[var(--ink-3)]">
                  {NOILLIRK_BANDS[lastRound.band]?.name} — {lastRound.base} × {lastRound.weight}x · +{lastRound.people}{' '}
                  {lastRound.people === 1 ? 'person' : 'people'}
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
                  {lastRound.reason === 'timeout' ? 'Out of time' : 'Passed'}
                </div>
                <div className="mt-1 text-xs font-semibold text-[var(--ink-3)]">
                  0 × {lastRound.weight}x · No points this round
                </div>
              </div>
              <div className="nl-plus shrink-0 text-[var(--miss)]">+0</div>
            </div>
          )}

          {/* Crowdict 5-band rarity bar */}
          <ul className="nl-bandbar" aria-label="Crowd band">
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

          {topAnswers.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="nl-qmeta">
                <span>Top Crowd Answers</span>
              </div>
              <ol className="nl-top-list" aria-label="Top crowd answers">
                {topAnswers.map((item, idx) => {
                  const isYou = lastRound.canonical === item.canonical
                  const bColor = BAND_COLORS[item.band]
                  return (
                    <li key={item.canonical} className={`nl-top-item ${isYou ? 'is-you' : ''}`}>
                      <span className="nl-top-rank" style={{ backgroundColor: bColor.bg, color: bColor.text }}>
                        #{idx + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold text-[var(--ink)]">{item.canonical}</span>
                      {isYou && <span className="nl-badge bg-[var(--marigold)] text-[#14183a]">You</span>}
                      {item.sharePct !== undefined && (
                        <span className="text-xs font-bold text-[var(--ink-3)] tabular-nums">{item.sharePct}%</span>
                      )}
                    </li>
                  )
                })}
              </ol>
            </div>
          )}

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
          <div className="nl-scoreline space-y-3 p-6 text-center">
            <div className="inline-flex">
              <span className="nl-badge bg-[var(--tomato)] text-[var(--lamp-ink)]">{noillirkTitle(replay.rounds)}</span>
            </div>
            <div className="nl-score-big">
              {replay.score.toLocaleString()}{' '}
              <span className="text-lg font-semibold text-[var(--ink-3)]">
                / {NOILLIRK_MAX_POINTS.toLocaleString()}
              </span>
            </div>
            <div className="text-sm font-semibold text-[var(--ink-2)]">
              🧍 {replay.people.toLocaleString()}/100 people · <SavedNote />
            </div>
            <div className="text-lg tracking-wider" aria-label="Round summary dots">
              {replay.rounds
                .map((r) => (r.band === null ? NOILLIRK_MISS_CIRCLE : NOILLIRK_BANDS[r.band]!.circle))
                .join('')}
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
                  <div className="flex shrink-0 items-center gap-2.5">
                    {bandMeta && bandStyle ? (
                      <span className="nl-badge" style={{ backgroundColor: bandStyle.bg, color: bandStyle.text }}>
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
