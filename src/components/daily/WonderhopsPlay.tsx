'use client'

/**
 * Interactive Wonderhops daily player: 4 directional modes (Sky, Abyss, Past, Future),
 * 7 open-ended prompts per run, 40s Abyss / 30s other-mode hop timers, retry on rejected
 * answers, Wonderhop reveal animations, local run persistence, and score saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey } from '@/lib/daily/saved-run'
import {
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  WONDERHOPS_TIER_META,
  formatWonderhopsYear,
  replayWonderhops,
  scoreWonderhopsAnswer,
  wonderhopsComparisons,
  wonderhopsModeMeta,
  wonderhopsPromptsForDay,
  wonderhopsSecondsForMode,
  type WonderhopsHopResult,
  type WonderhopsMode,
} from '@/lib/wonderhops'
import type { WonderhopsPuzzle } from '@/lib/daily/wonderhops'
import '@/app/games/wonderhops/wonderhops.css'

type Props = {
  puzzle: WonderhopsPuzzle
  dailyDay?: string
  onFinish: (result: {
    score: number
    stats: { solved: number; seconds: number }
    moves: { mode: WonderhopsMode; answers: string[] }
  }) => void
  onReplay?: () => void
  savedScore?: number | null
}

type SavedWonderhopsRun = {
  mode?: WonderhopsMode
  answers?: string[]
  seconds?: number
}

const SHORELINE_STARS = [
  { x: 14, y: 12, delay: '0s' },
  { x: 38, y: 24, delay: '0.6s' },
  { x: 74, y: 10, delay: '1.2s' },
  { x: 112, y: 19, delay: '0.3s' },
  { x: 158, y: 8, delay: '1.5s' },
  { x: 205, y: 22, delay: '0.9s' },
  { x: 248, y: 13, delay: '0.4s' },
  { x: 288, y: 25, delay: '1.1s' },
]

/** Renders an original pixel-art shoreline backdrop with score-linked elevation/depth motion. */
function WonderhopsShoreline({
  mode,
  started,
  score,
  hopsDone,
}: {
  mode: WonderhopsMode
  started: boolean
  score: number
  hopsDone: number
}) {
  const ratio = Math.min(1, Math.max(0, score / WONDERHOPS_MAX_SCORE))
  const progress = Math.min(1, Math.max(0, hopsDone / WONDERHOPS_ROUNDS))
  const beaconOffsetY = !started
    ? 0
    : mode === 'sky'
      ? -Math.round(ratio * 26)
      : mode === 'abyss'
        ? Math.round(ratio * 24)
        : 0
  const beaconOffsetX = !started
    ? 0
    : mode === 'past'
      ? -Math.round(progress * 44)
      : mode === 'future'
        ? Math.round(progress * 44)
        : 0

  return (
    <div className="wh-shoreline" aria-hidden="true">
      <svg viewBox="0 0 320 140" preserveAspectRatio="xMidYMax slice" className="wh-shoreline-svg">
        <defs>
          <linearGradient id="wh-sky-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#070c14" />
            <stop offset="65%" stopColor="#122132" />
            <stop offset="100%" stopColor="#1b3446" />
          </linearGradient>
        </defs>
        <rect width="320" height="140" fill="url(#wh-sky-grad)" />

        {/* Pixel stars */}
        {SHORELINE_STARS.map((star, idx) => (
          <rect
            key={idx}
            x={star.x}
            y={star.y}
            width="2"
            height="2"
            fill="#ece6da"
            className="wh-star"
            style={{ animationDelay: star.delay }}
          />
        ))}

        {/* Crescent moon */}
        <path d="M266 16h8v4h4v10h-4v4h-8v-4h4v-10h-4z" fill="#f4c84a" opacity="0.85" />

        {/* Drifting pixel clouds */}
        <g className="wh-cloud-slow" opacity="0.28" fill="#aeb4bb">
          <rect x="34" y="34" width="28" height="4" />
          <rect x="40" y="30" width="16" height="4" />
          <rect x="190" y="28" width="34" height="4" />
          <rect x="198" y="24" width="18" height="4" />
        </g>

        {/* Score-linked traveler beacon */}
        <g
          className="wh-traveler"
          style={{
            transform: `translate(${beaconOffsetX}px, ${beaconOffsetY}px)`,
          }}
        >
          <rect x="156" y="56" width="8" height="8" fill={mode === 'abyss' ? '#6ea8e0' : '#f4c84a'} opacity="0.88" />
          <rect x="158" y="64" width="4" height="4" fill="#dccfb8" opacity="0.85" />
        </g>

        {/* Distant pixel headland & lighthouse */}
        <path d="M0 94h44v-6h22v-6h18v12h30v6H0z" fill="#101a26" />
        <rect x="52" y="64" width="8" height="18" fill="#dccfb8" opacity="0.7" />
        <rect x="51" y="60" width="10" height="4" fill="#b4645a" />
        <rect x="54" y="62" width="4" height="3" fill="#f4c84a" className="wh-lighthouse-glow" />

        {/* Layered pixel shoreline waves */}
        <rect x="0" y="100" width="320" height="40" fill="#122331" />
        <path d="M0 104h36v2h24v-2h42v2h32v-2h50v2h38v-2h46v2h52v34H0z" fill="#1b3447" className="wh-wave-a" />
        <path d="M0 116h28v2h38v-2h46v2h28v-2h44v2h36v-2h48v2h52v22H0z" fill="#24465a" className="wh-wave-b" />
        <path d="M0 129h48v3h36v-3h52v3h44v-3h58v3h82v8H0z" fill="#9e8f74" opacity="0.32" />
      </svg>
    </div>
  )
}

/** Maps a hop result to Wonderhop's 6 visual rating tiers. */
function hopTier(result: WonderhopsHopResult) {
  return WONDERHOPS_TIER_META[result.tier]
}

/** Restores a completed Wonderhops run from localStorage if present. */
function restoreWonderhopsRun(puzzle: WonderhopsPuzzle, storageKey: string) {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SavedWonderhopsRun | null
    if (!parsed || !parsed.mode || !WONDERHOPS_MODES.includes(parsed.mode) || !Array.isArray(parsed.answers)) {
      return null
    }
    if (parsed.answers.length !== WONDERHOPS_ROUNDS) return null
    const prompts = puzzle.prompts?.[parsed.mode] ?? wonderhopsPromptsForDay(puzzle.date, parsed.mode)
    const replayed = replayWonderhops(puzzle.date, parsed.mode, parsed.answers, prompts)
    return {
      mode: parsed.mode,
      answers: parsed.answers,
      results: replayed.hops,
      seconds: typeof parsed.seconds === 'number' ? parsed.seconds : 0,
    }
  } catch {
    return null
  }
}

export default function WonderhopsPlay({ puzzle, dailyDay, onFinish, onReplay, savedScore }: Props) {
  const playDay = dailyDay ?? puzzle.date
  const storageKey = runKey('wonderhops', playDay, playDay)
  const restored = useMemo(() => restoreWonderhopsRun(puzzle, storageKey), [puzzle, storageKey])

  const [mode, setMode] = useState<WonderhopsMode>(() => restored?.mode ?? 'past')
  const [started, setStarted] = useState<boolean>(() => Boolean(restored))
  const [hopIndex, setHopIndex] = useState<number>(() => (restored ? WONDERHOPS_ROUNDS - 1 : 0))
  const [input, setInput] = useState('')
  const [answers, setAnswers] = useState<string[]>(() => restored?.answers ?? [])
  const [results, setResults] = useState<WonderhopsHopResult[]>(() => restored?.results ?? [])
  const [secondsLeft, setSecondsLeft] = useState<number>(() => wonderhopsSecondsForMode(restored?.mode ?? 'past'))
  const [totalSeconds, setTotalSeconds] = useState<number>(() => restored?.seconds ?? 0)
  const [finished, setFinished] = useState<boolean>(() => Boolean(restored))
  const [hopReveal, setHopReveal] = useState<WonderhopsHopResult | null>(null)
  const [rejectionMsg, setRejectionMsg] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [expandedRow, setExpandedRow] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const nextBtnRef = useRef<HTMLButtonElement>(null)
  const timeoutHandledForHop = useRef<number>(-1)
  const submittedRef = useRef<boolean>(Boolean(restored))

  const modeDuration = wonderhopsSecondsForMode(mode)
  const prompts = useMemo(
    () => puzzle.prompts?.[mode] ?? wonderhopsPromptsForDay(puzzle.date, mode),
    [mode, puzzle.date, puzzle.prompts],
  )
  const currentPrompt = prompts[hopIndex]
  const meta = wonderhopsModeMeta(mode)
  const totalScore = results.reduce((sum, r) => sum + r.score, 0)

  const shareText = useCallback(() => {
    const blocks = results.map((r) => WONDERHOPS_TIER_META[r.tier].emoji).join('')
    return `Wonderhops #${puzzle.editionId} ${meta.symbol} ${meta.label}\n${blocks} ${totalScore}/${WONDERHOPS_MAX_SCORE}\nhttps://sfjc.dev/games/wonderhops?d=${playDay}`
  }, [meta.label, meta.symbol, playDay, puzzle.editionId, results, totalScore])

  const copyResult = useCallback(async () => {
    try {
      await navigator.clipboard?.writeText(shareText())
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }, [shareText])

  const recordHopResult = useCallback(
    (cleanAnswer: string, hopResult: WonderhopsHopResult) => {
      const nextAnswers = [...answers, cleanAnswer]
      const nextResults = [...results, hopResult]
      setAnswers(nextAnswers)
      setResults(nextResults)
      setInput('')
      setRejectionMsg('')
      setHopReveal(hopResult)

      if (hopIndex + 1 >= WONDERHOPS_ROUNDS && !submittedRef.current) {
        submittedRef.current = true
        const finalReplay = replayWonderhops(puzzle.date, mode, nextAnswers, prompts)
        const solved = finalReplay.hops.filter((h) => h.score > 0).length
        try {
          localStorage.setItem(storageKey, JSON.stringify({ mode, answers: nextAnswers, seconds: totalSeconds }))
        } catch {
          // Storage unavailable
        }
        onFinish({
          score: finalReplay.score,
          stats: { solved, seconds: totalSeconds },
          moves: { mode, answers: nextAnswers },
        })
      }
    },
    [answers, hopIndex, mode, onFinish, prompts, puzzle.date, results, storageKey, totalSeconds],
  )

  const advanceFromReveal = useCallback(() => {
    if (!hopReveal) return
    setHopReveal(null)
    if (hopIndex + 1 >= WONDERHOPS_ROUNDS) {
      setFinished(true)
    } else {
      setHopIndex((i) => i + 1)
      setSecondsLeft(wonderhopsSecondsForMode(mode))
    }
  }, [hopIndex, hopReveal, mode])

  // Tick 1-second countdown only while actively answering a hop
  useEffect(() => {
    if (!started || finished || hopReveal) return
    const timer = window.setInterval(() => {
      setTotalSeconds((s) => s + 1)
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [started, finished, hopReveal, hopIndex, mode])

  // Handle hop timeout exactly once when secondsLeft reaches 0
  useEffect(() => {
    if (!started || finished || hopReveal || secondsLeft > 0 || !currentPrompt) return
    if (timeoutHandledForHop.current === hopIndex) return
    timeoutHandledForHop.current = hopIndex
    const timeoutResult = scoreWonderhopsAnswer(currentPrompt, mode, '')
    recordHopResult('', timeoutResult)
  }, [currentPrompt, finished, hopIndex, hopReveal, mode, recordHopResult, secondsLeft, started])

  useEffect(() => {
    if (started && !finished && !hopReveal) inputRef.current?.focus()
    if (started && !finished && hopReveal) nextBtnRef.current?.focus()
  }, [started, finished, hopReveal, hopIndex])

  useEffect(() => {
    if (!finished) return
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return
      }
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        void copyResult()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [copyResult, finished])

  function startRun(nextMode: WonderhopsMode) {
    timeoutHandledForHop.current = -1
    submittedRef.current = false
    setMode(nextMode)
    setStarted(true)
    setHopIndex(0)
    setInput('')
    setAnswers([])
    setResults([])
    setSecondsLeft(wonderhopsSecondsForMode(nextMode))
    setTotalSeconds(0)
    setFinished(false)
    setHopReveal(null)
    setRejectionMsg('')
    setCopied(false)
    setExpandedRow(null)
  }

  function submitHop() {
    if (!currentPrompt || finished || hopReveal) return
    const trimmed = input.trim()
    if (!trimmed) {
      setRejectionMsg('Type an answer before submitting.')
      inputRef.current?.focus()
      return
    }
    const hopResult = scoreWonderhopsAnswer(currentPrompt, mode, trimmed)
    if (!hopResult.accepted) {
      setRejectionMsg(`"${trimmed}" was not accepted (${hopResult.detail.toLowerCase()}) — try another answer.`)
      setInput('')
      inputRef.current?.focus()
      return
    }
    recordHopResult(trimmed, hopResult)
  }

  if (!started) {
    return (
      <div className="wh-stage relative mx-auto max-w-2xl overflow-hidden rounded-sm">
        <WonderhopsShoreline mode={mode} started={false} score={0} hopsDone={0} />
        <div className="wh-panel relative z-10 mx-auto max-w-xl p-5 shadow-2xl sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <span className="wh-etiquette">Wonderhop · Edition #{puzzle.editionId}</span>
            {savedScore != null && (
              <span
                className="wh-pixel rounded-xs border border-[#f4c84a66] bg-[#f4c84a1a] px-2.5 py-1 text-xs"
                style={{ color: 'var(--parfait)' }}
              >
                Best today: {savedScore}/{WONDERHOPS_MAX_SCORE}
              </span>
            )}
          </div>
          <h2 className="wh-question-title mb-2">Choose your direction</h2>
          <p className="mb-5 text-sm leading-relaxed" style={{ color: 'var(--encre-douce)' }}>
            7 open-ended prompts — 30 seconds each (40s in Abyss). Score up to 100 points per hop.
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {WONDERHOPS_MODES.map((m) => {
              const info = wonderhopsModeMeta(m)
              return (
                <button key={m} type="button" onClick={() => startRun(m)} className={`wh-mode-btn mode-${m}`}>
                  <span className="wh-mode-title">
                    {info.symbol} {info.label}
                  </span>
                  <span className="wh-mode-hint">{info.hint}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="wh-stage relative mx-auto max-w-2xl overflow-hidden rounded-sm">
        <WonderhopsShoreline mode={mode} started score={totalScore} hopsDone={results.length} />
        <div className="wh-panel wh-verdict relative z-10 mx-auto max-w-xl p-5 shadow-2xl sm:p-6">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <span className="wh-etiquette">
              {meta.symbol} {meta.label} · Edition #{puzzle.editionId}
            </span>
            <span className="wh-pixel text-3xl font-bold" style={{ color: 'var(--parfait)' }}>
              {totalScore}{' '}
              <small className="text-sm font-normal" style={{ color: 'var(--encre-douce)' }}>
                / {WONDERHOPS_MAX_SCORE}
              </small>
            </span>
          </div>

          <ul className="wh-progression mb-5" aria-label="Hop ratings">
            {results.map((r, i) => {
              const tier = hopTier(r)
              return (
                <li key={r.promptId} className={tier.cls} title={`Hop ${i + 1}: ${tier.label} (+${r.score})`}>
                  {i + 1}
                </li>
              )
            })}
          </ul>

          <ul className="wh-coups mb-6">
            {results.map((r, idx) => {
              const tier = hopTier(r)
              const isOpen = expandedRow === idx
              return (
                <li
                  key={r.promptId}
                  className={tier.cls}
                  onClick={() => setExpandedRow(isOpen ? null : idx)}
                  title="Click to expand prompt"
                >
                  <div className="min-w-0">
                    <div
                      className={isOpen ? 'text-xs' : 'truncate text-xs'}
                      style={{ color: isOpen ? 'var(--encre)' : 'var(--encre-douce)' }}
                    >
                      {idx + 1}. {r.prompt}
                    </div>
                    <div className="truncate font-medium" style={{ color: 'var(--encre)' }}>
                      {r.answer || '—'}{' '}
                      <span className="text-xs font-normal" style={{ color: 'var(--encre-douce)' }}>
                        ({r.detail})
                      </span>
                    </div>
                  </div>
                  <span className="wh-coup-note">{tier.label}</span>
                  <span className="wh-pixel text-right text-base font-semibold" style={{ color: 'var(--encre)' }}>
                    +{r.score}
                  </span>
                </li>
              )
            })}
          </ul>

          <p className="mb-4 text-xs" style={{ color: 'var(--encre-douce)' }}>
            <SavedNote />
          </p>

          <div className="flex flex-wrap gap-3">
            <button type="button" data-hotkey="s" onClick={() => void copyResult()} className="wh-btn wh-btn-or">
              {copied ? 'Copied!' : 'Share result (S)'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStarted(false)
                onReplay?.()
              }}
              className="wh-btn wh-btn-discret"
            >
              Play another mode
            </button>
          </div>
        </div>
      </div>
    )
  }

  const revealTier = hopReveal ? hopTier(hopReveal) : null
  const comparisons = hopReveal && currentPrompt ? wonderhopsComparisons(currentPrompt, mode, hopReveal) : []
  const chronoRatio = Math.max(0, Math.min(1, secondsLeft / modeDuration))
  const chronoCls = secondsLeft <= 3 ? 'wh-chrono urgent critique' : secondsLeft <= 7 ? 'wh-chrono urgent' : 'wh-chrono'

  return (
    <div className="wh-stage relative mx-auto max-w-2xl overflow-hidden rounded-sm">
      <WonderhopsShoreline mode={mode} started score={totalScore} hopsDone={results.length} />
      <div className="relative z-10 mx-auto max-w-xl space-y-3">
        <div key={hopIndex} className="wh-panel wh-question-card p-5 shadow-2xl sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="wh-etiquette">
              {meta.symbol} {meta.label} · Hop {hopIndex + 1}/{WONDERHOPS_ROUNDS}
            </span>
            <span
              className="wh-pixel text-base font-semibold tabular-nums"
              style={{ color: !hopReveal && secondsLeft <= 7 ? 'var(--rate)' : 'var(--encre)' }}
            >
              {hopReveal ? 'Reveal' : `${secondsLeft}s`}
            </span>
          </div>

          <div className="mb-4 flex items-center justify-between gap-3">
            <ul className="wh-progression" aria-label="Hop progress">
              {Array.from({ length: WONDERHOPS_ROUNDS }).map((_, i) => {
                const r = results[i]
                const cls = r ? hopTier(r).cls : i === hopIndex ? 'courante' : ''
                return (
                  <li key={i} className={cls}>
                    {r ? '·' : ''}
                  </li>
                )
              })}
            </ul>
            <span className="wh-pixel text-sm" style={{ color: 'var(--parfait)' }}>
              {totalScore} pts
            </span>
          </div>

          {!hopReveal ? (
            <>
              <div className={`${chronoCls} mb-5`} role="timer" aria-label={`${secondsLeft} seconds left`}>
                <span style={{ transform: `scaleX(${chronoRatio})` }} />
              </div>

              <h3 className="wh-question-title mb-2">{currentPrompt?.prompt}</h3>
              <p className="mb-5 text-xs" style={{ color: 'var(--encre-douce)' }}>
                {meta.hint}
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  submitHop()
                }}
                className="flex gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type your answer..."
                  maxLength={80}
                  className="wh-champ min-w-0 flex-1"
                />
                <button type="submit" className="wh-btn wh-btn-plein">
                  Hop
                </button>
              </form>

              {rejectionMsg && (
                <p role="status" className="mt-2.5 text-xs font-medium" style={{ color: 'var(--rate)' }}>
                  {rejectionMsg}
                </p>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <p className="text-xs font-medium" style={{ color: 'var(--encre-douce)' }}>
                {currentPrompt?.prompt}
              </p>

              {revealTier && (
                <div className={`wh-verdict-trainee ${revealTier.cls}`}>
                  <div className="min-w-0">
                    <div className="wh-pixel text-lg leading-none font-semibold tracking-wider uppercase">
                      {revealTier.label}
                    </div>
                    <div className="text-xs opacity-95">{hopReveal.detail}</div>
                  </div>
                  <div className="wh-pixel shrink-0 text-xl font-bold">+{hopReveal.score}</div>
                </div>
              )}

              {comparisons.length > 0 && (
                <div>
                  <p className="wh-etiquette mb-2">Comparison answers</p>
                  <ol className="wh-coups">
                    {comparisons.map((item) => {
                      const itemTierCls = item.tier ? WONDERHOPS_TIER_META[item.tier].cls : ''
                      const valueText =
                        mode === 'past' || mode === 'future' ? formatWonderhopsYear(item.year) : `${item.popularity}%`
                      return (
                        <li
                          key={`${item.label}-${item.tier ?? 'top'}`}
                          className={`${itemTierCls}${item.isPlayer ? ' wh-compare-player' : ''}`}
                        >
                          <div className="min-w-0 truncate font-medium" style={{ color: 'var(--encre)' }}>
                            {item.label}{' '}
                            {item.isPlayer && (
                              <span className="text-xs font-semibold" style={{ color: 'var(--parfait)' }}>
                                (you)
                              </span>
                            )}
                          </div>
                          <span className="wh-coup-note">
                            {item.tier ? WONDERHOPS_TIER_META[item.tier].label : ''}
                          </span>
                          <span className="wh-pixel text-right text-sm font-semibold" style={{ color: 'var(--encre)' }}>
                            {valueText}
                          </span>
                        </li>
                      )
                    })}
                  </ol>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  ref={nextBtnRef}
                  type="button"
                  onClick={advanceFromReveal}
                  className="wh-btn wh-btn-plein w-full sm:w-auto"
                >
                  {hopIndex + 1 >= WONDERHOPS_ROUNDS ? 'See score' : 'Next hop'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
