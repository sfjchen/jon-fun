'use client'

/**
 * Interactive Wonderhops daily player: 4 directional modes (Sky, Abyss, Past, Future),
 * 7 open-ended prompts per run, 40s Abyss / 30s other-mode hop timers, retry on rejected
 * answers, per-hop reveal with other answers before advancing, local persistence, and score saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey, type SavedWonderhopsStorage } from '@/lib/daily/saved-run'
import {
  WONDERHOPS_DAY_MAX_SCORE,
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  formatWonderhopsDayShare,
  formatWonderhopsPercent,
  formatWonderhopsShare,
  formatWonderhopsYear,
  replayWonderhops,
  scoreWonderhopsAnswer,
  wonderhopsModeMeta,
  wonderhopsSecondsForMode,
  type WonderhopsHopResult,
  type WonderhopsMode,
  type WonderhopsTier,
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

type HopTierMeta = {
  cls: 'note-parfait' | 'note-excellent' | 'note-bien' | 'note-bof' | 'note-rate' | 'note-temps'
  label: string
}

type CompletedDirectionRun = {
  mode: WonderhopsMode
  answers: string[]
  results: WonderhopsHopResult[]
  score: number
  seconds: number
}

const TIER_META: Record<WonderhopsTier, HopTierMeta> = {
  parfait: { cls: 'note-parfait', label: 'PERFECT' },
  excellent: { cls: 'note-excellent', label: 'EXCELLENT' },
  bien: { cls: 'note-bien', label: 'GREAT' },
  bof: { cls: 'note-bof', label: 'OK' },
  rate: { cls: 'note-rate', label: 'WEAK' },
  temps: { cls: 'note-temps', label: 'TIME' },
}

const ARROW_GRID: Record<WonderhopsMode, readonly string[]> = {
  sky: ['0001000', '0011100', '0111110', '1111111', '0011100', '0011100', '0011100'],
  abyss: ['0011100', '0011100', '0011100', '1111111', '0111110', '0011100', '0001000'],
  past: ['0001000', '0011000', '0111000', '1111111', '0111000', '0011000', '0001000'],
  future: ['0001000', '0001100', '0001110', '1111111', '0001110', '0001100', '0001000'],
}

/** Renders a filled 7x7 pixel-art directional arrow for Sky, Abyss, Past, or Future. */
function DirectionArrow({ mode, size = 24 }: { mode: WonderhopsMode; size?: number }) {
  const rows = ARROW_GRID[mode]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      {rows.map((row, y) =>
        [...row].map((cell, x) => (cell === '1' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} /> : null)),
      )}
    </svg>
  )
}

/** Renders a crisp pixel-art share icon. */
function PixelShareIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x={3} y={0} width={1} height={4} />
      <rect x={2} y={1} width={1} height={1} />
      <rect x={4} y={1} width={1} height={1} />
      <rect x={0} y={4} width={1} height={3} />
      <rect x={6} y={4} width={1} height={3} />
      <rect x={0} y={6} width={7} height={1} />
    </svg>
  )
}

/** Renders an original pixel-art sky-and-sea backdrop behind the Wonderhop menu. */
function WonderhopMenuScene() {
  return (
    <svg
      viewBox="0 0 160 110"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
    >
      {/* Night sky gradient bands */}
      <rect x={0} y={0} width={160} height={28} fill="#090e15" />
      <rect x={0} y={28} width={160} height={26} fill="#0f1b2b" />
      <rect x={0} y={54} width={160} height={24} fill="#16283c" />
      {/* Distant horizon glow */}
      <rect x={0} y={76} width={160} height={4} fill="#234056" />
      {/* Pixel stars */}
      <rect x={14} y={9} width={1} height={1} fill="#ece6da" opacity={0.75} />
      <rect x={31} y={18} width={1} height={1} fill="#f4c84a" opacity={0.8} />
      <rect x={54} y={7} width={1} height={1} fill="#aeb4bb" opacity={0.7} />
      <rect x={82} y={14} width={1} height={1} fill="#ece6da" opacity={0.65} />
      <rect x={106} y={6} width={1} height={1} fill="#f4c84a" opacity={0.85} />
      <rect x={144} y={12} width={1} height={1} fill="#ece6da" opacity={0.7} />
      <rect x={22} y={34} width={1} height={1} fill="#aeb4bb" opacity={0.5} />
      <rect x={68} y={27} width={1} height={1} fill="#ece6da" opacity={0.55} />
      <rect x={121} y={32} width={1} height={1} fill="#aeb4bb" opacity={0.5} />
      {/* Crescent moon */}
      <rect x={132} y={13} width={6} height={8} fill="#f1e6cc" />
      <rect x={131} y={15} width={1} height={4} fill="#f1e6cc" />
      <rect x={135} y={14} width={4} height={6} fill="#090e15" />
      {/* Pixel clouds */}
      <g fill="#233d52" opacity={0.7}>
        <rect x={8} y={44} width={22} height={4} />
        <rect x={12} y={41} width={12} height={3} />
        <rect x={118} y={48} width={28} height={4} />
        <rect x={124} y={45} width={16} height={3} />
        <rect x={52} y={62} width={20} height={3} />
        <rect x={56} y={59} width={10} height={3} />
      </g>
      {/* Floating pixel hot-air balloon */}
      <g className="wh-scene-balloon">
        <rect x={120} y={24} width={8} height={2} fill="#b4645a" />
        <rect x={118} y={26} width={12} height={5} fill="#b4645a" />
        <rect x={121} y={26} width={6} height={5} fill="#efd9b0" />
        <rect x={123} y={26} width={2} height={5} fill="#f4c84a" />
        <rect x={120} y={31} width={8} height={2} fill="#7a3a33" />
        <rect x={122} y={33} width={1} height={3} fill="#aeb4bb" />
        <rect x={125} y={33} width={1} height={3} fill="#aeb4bb" />
        <rect x={122} y={36} width={4} height={3} fill="#9e8f74" />
      </g>
      {/* Ocean surface and deep water */}
      <rect x={0} y={80} width={160} height={10} fill="#1d3d52" />
      <rect x={0} y={90} width={160} height={20} fill="#112433" />
      <rect x={10} y={83} width={14} height={1} fill="#5f93ad" opacity={0.45} />
      <rect x={64} y={86} width={18} height={1} fill="#5f93ad" opacity={0.35} />
      <rect x={122} y={82} width={16} height={1} fill="#5f93ad" opacity={0.45} />
      <rect x={36} y={95} width={20} height={1} fill="#2e4655" opacity={0.5} />
      <rect x={98} y={98} width={24} height={1} fill="#2e4655" opacity={0.5} />
    </svg>
  )
}

/** Maps a hop result to Wonderhop's 6 visual rating tiers. */
function hopTier(result: WonderhopsHopResult): HopTierMeta {
  return TIER_META[result.tier]
}

/** Restores all completed Wonderhops directions for the day from localStorage, preserving legacy saves. */
function restoreWonderhopsState(puzzle: WonderhopsPuzzle, storageKey: string) {
  const empty = {
    runs: {} as Partial<Record<WonderhopsMode, CompletedDirectionRun>>,
    firstMode: null as WonderhopsMode | null,
  }
  if (typeof window === 'undefined') return empty
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return empty
    const parsed = JSON.parse(raw) as SavedWonderhopsStorage | null
    if (!parsed || typeof parsed !== 'object') return empty

    const rawRuns: Partial<Record<WonderhopsMode, { answers: string[]; seconds: number }>> = {}
    if (
      parsed.mode &&
      WONDERHOPS_MODES.includes(parsed.mode) &&
      Array.isArray(parsed.answers) &&
      parsed.answers.length === WONDERHOPS_ROUNDS
    ) {
      rawRuns[parsed.mode] = {
        answers: parsed.answers,
        seconds: typeof parsed.seconds === 'number' ? parsed.seconds : 0,
      }
    }
    if (parsed.runs && typeof parsed.runs === 'object') {
      for (const m of WONDERHOPS_MODES) {
        const entry = parsed.runs[m]
        if (entry && Array.isArray(entry.answers) && entry.answers.length === WONDERHOPS_ROUNDS) {
          rawRuns[m] = {
            answers: entry.answers,
            seconds: typeof entry.seconds === 'number' ? entry.seconds : 0,
          }
        }
      }
    }

    const runs: Partial<Record<WonderhopsMode, CompletedDirectionRun>> = {}
    for (const m of WONDERHOPS_MODES) {
      const entry = rawRuns[m]
      if (!entry) continue
      const replayed = replayWonderhops(m, entry.answers, puzzle.prompts[m])
      runs[m] = {
        mode: m,
        answers: entry.answers,
        results: replayed.hops,
        score: replayed.score,
        seconds: entry.seconds,
      }
    }

    const firstMode =
      parsed.firstMode && runs[parsed.firstMode]
        ? parsed.firstMode
        : parsed.mode && runs[parsed.mode]
          ? parsed.mode
          : (WONDERHOPS_MODES.find((m) => Boolean(runs[m])) ?? null)

    return { runs, firstMode }
  } catch {
    return empty
  }
}

export default function WonderhopsPlay({ puzzle, dailyDay, onFinish, onReplay, savedScore }: Props) {
  const playDay = dailyDay ?? puzzle.date
  const storageKey = runKey('wonderhops', playDay, playDay)
  const restored = useMemo(() => restoreWonderhopsState(puzzle, storageKey), [puzzle, storageKey])

  const [completedRuns, setCompletedRuns] = useState<Partial<Record<WonderhopsMode, CompletedDirectionRun>>>(
    () => restored.runs,
  )
  const [firstMode, setFirstMode] = useState<WonderhopsMode | null>(() => restored.firstMode)

  const [mode, setMode] = useState<WonderhopsMode>('sky')
  const [started, setStarted] = useState<boolean>(false)
  const [hopIndex, setHopIndex] = useState<number>(0)
  const [input, setInput] = useState('')
  const [answers, setAnswers] = useState<string[]>([])
  const [results, setResults] = useState<WonderhopsHopResult[]>([])
  const [secondsLeft, setSecondsLeft] = useState<number>(() => wonderhopsSecondsForMode('sky'))
  const [totalSeconds, setTotalSeconds] = useState<number>(0)
  const [finished, setFinished] = useState<boolean>(false)
  const [rejectionMsg, setRejectionMsg] = useState<string>('')
  const [copiedTarget, setCopiedTarget] = useState<WonderhopsMode | 'day' | null>(null)
  const [expandedRow, setExpandedRow] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const nextBtnRef = useRef<HTMLButtonElement>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const timeoutHandledForHop = useRef<number>(-1)

  const modeDuration = wonderhopsSecondsForMode(mode)
  const prompts = puzzle.prompts[mode]
  const currentPrompt = prompts[hopIndex]
  const meta = wonderhopsModeMeta(mode)
  const totalScore = results.reduce((sum, r) => sum + r.score, 0)
  const revealingHop = !finished && results.length === hopIndex + 1 ? results[hopIndex]! : null

  const playedCount = WONDERHOPS_MODES.filter((m) => Boolean(completedRuns[m])).length
  const dayTotalScore = WONDERHOPS_MODES.reduce((sum, m) => sum + (completedRuns[m]?.score ?? 0), 0)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const markCopied = useCallback((target: WonderhopsMode | 'day') => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    setCopiedTarget(target)
    copyTimerRef.current = setTimeout(() => setCopiedTarget(null), 2000)
  }, [])

  const copyModeShare = useCallback(
    async (targetMode: WonderhopsMode, overrideResults?: readonly WonderhopsHopResult[]) => {
      const hopResults = overrideResults ?? completedRuns[targetMode]?.results
      if (!hopResults) return
      const text = formatWonderhopsShare({
        editionId: puzzle.editionId,
        day: playDay,
        mode: targetMode,
        results: hopResults,
      })
      try {
        await navigator.clipboard?.writeText(text)
        markCopied(targetMode)
      } catch {
        // Clipboard unavailable
      }
    },
    [completedRuns, markCopied, playDay, puzzle.editionId],
  )

  const copyDayShare = useCallback(async () => {
    if (playedCount === 0) return
    const runMap: Partial<Record<WonderhopsMode, readonly WonderhopsHopResult[]>> = {}
    for (const m of WONDERHOPS_MODES) {
      if (completedRuns[m]) runMap[m] = completedRuns[m]!.results
    }
    const text = formatWonderhopsDayShare({
      editionId: puzzle.editionId,
      day: playDay,
      runs: runMap,
    })
    try {
      await navigator.clipboard?.writeText(text)
      markCopied('day')
    } catch {
      // Clipboard unavailable
    }
  }, [completedRuns, markCopied, playDay, playedCount, puzzle.editionId])

  const recordHopResult = useCallback((cleanAnswer: string, hopResult: WonderhopsHopResult) => {
    setAnswers((prev) => [...prev, cleanAnswer])
    setResults((prev) => [...prev, hopResult])
    setInput('')
    setRejectionMsg('')
  }, [])

  const advanceFromReveal = useCallback(() => {
    if (!revealingHop) return
    if (hopIndex + 1 >= WONDERHOPS_ROUNDS) {
      setFinished(true)
      const finalReplay = replayWonderhops(mode, answers, prompts)
      const solved = finalReplay.hops.filter((h) => h.score > 0).length
      const completedRun: CompletedDirectionRun = {
        mode,
        answers,
        results: finalReplay.hops,
        score: finalReplay.score,
        seconds: totalSeconds,
      }
      const nextRuns: Partial<Record<WonderhopsMode, CompletedDirectionRun>> = {
        ...completedRuns,
        [mode]: completedRun,
      }
      const nextFirstMode = firstMode ?? mode
      const rankedRun = nextRuns[nextFirstMode] ?? completedRun
      setCompletedRuns(nextRuns)
      setFirstMode(nextFirstMode)
      try {
        const storedRuns: Partial<Record<WonderhopsMode, { answers: string[]; seconds: number }>> = {}
        for (const m of WONDERHOPS_MODES) {
          const r = nextRuns[m]
          if (r) storedRuns[m] = { answers: r.answers, seconds: r.seconds }
        }
        const payload: SavedWonderhopsStorage = {
          firstMode: nextFirstMode,
          mode: nextFirstMode,
          answers: rankedRun.answers,
          seconds: rankedRun.seconds,
          runs: storedRuns,
        }
        localStorage.setItem(storageKey, JSON.stringify(payload))
      } catch {
        // Storage unavailable
      }
      if (!firstMode) {
        onFinish({
          score: finalReplay.score,
          stats: { solved, seconds: totalSeconds },
          moves: { mode, answers },
        })
      }
    } else {
      setHopIndex((i) => i + 1)
      setSecondsLeft(wonderhopsSecondsForMode(mode))
      setInput('')
      setRejectionMsg('')
    }
  }, [answers, completedRuns, firstMode, hopIndex, mode, onFinish, prompts, revealingHop, storageKey, totalSeconds])

  // Tick 1-second countdown only while actively answering (paused during reveal)
  useEffect(() => {
    if (!started || finished || revealingHop) return
    const timer = window.setInterval(() => {
      setTotalSeconds((s) => s + 1)
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [started, finished, revealingHop, hopIndex, mode])

  // Handle hop timeout exactly once when secondsLeft reaches 0
  useEffect(() => {
    if (!started || finished || revealingHop || secondsLeft > 0 || !currentPrompt) return
    if (timeoutHandledForHop.current === hopIndex) return
    timeoutHandledForHop.current = hopIndex
    const timeoutResult = scoreWonderhopsAnswer(currentPrompt, mode, '')
    recordHopResult('', timeoutResult)
  }, [currentPrompt, finished, hopIndex, mode, recordHopResult, revealingHop, secondsLeft, started])

  useEffect(() => {
    if (!started || finished) return
    if (revealingHop) nextBtnRef.current?.focus()
    else inputRef.current?.focus()
  }, [started, finished, revealingHop, hopIndex])

  function startRun(nextMode: WonderhopsMode) {
    const existing = completedRuns[nextMode]
    if (existing) {
      reviewRun(nextMode)
      return
    }
    timeoutHandledForHop.current = -1
    setMode(nextMode)
    setStarted(true)
    setHopIndex(0)
    setInput('')
    setAnswers([])
    setResults([])
    setSecondsLeft(wonderhopsSecondsForMode(nextMode))
    setTotalSeconds(0)
    setFinished(false)
    setRejectionMsg('')
    setCopiedTarget(null)
    setExpandedRow(null)
  }

  function reviewRun(targetMode: WonderhopsMode) {
    const saved = completedRuns[targetMode]
    if (!saved) return
    timeoutHandledForHop.current = -1
    setMode(targetMode)
    setStarted(true)
    setHopIndex(WONDERHOPS_ROUNDS - 1)
    setInput('')
    setAnswers(saved.answers)
    setResults(saved.results)
    setSecondsLeft(0)
    setTotalSeconds(saved.seconds)
    setFinished(true)
    setRejectionMsg('')
    setCopiedTarget(null)
    setExpandedRow(null)
  }

  function submitHop() {
    if (!currentPrompt || finished || revealingHop) return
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
    const rankedRun = firstMode ? completedRuns[firstMode] : null
    return (
      <div className="wh-menu-stage mx-auto max-w-xl p-4 shadow-2xl sm:p-6">
        <WonderhopMenuScene />
        <div className="relative z-10 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="wh-etiquette" style={{ color: 'var(--encre)', textShadow: '0 1px 2px #000' }}>
              Wonderhop · Edition #{puzzle.editionId}
            </span>
            {rankedRun ? (
              <span
                className="wh-pixel rounded-xs border border-[#f4c84a66] bg-[#090d13cc] px-2.5 py-1 text-xs"
                style={{ color: 'var(--parfait)' }}
              >
                Ranked ({wonderhopsModeMeta(rankedRun.mode).label}): {rankedRun.score}/{WONDERHOPS_MAX_SCORE}
              </span>
            ) : (
              savedScore != null && (
                <span
                  className="wh-pixel rounded-xs border border-[#f4c84a66] bg-[#090d13cc] px-2.5 py-1 text-xs"
                  style={{ color: 'var(--parfait)' }}
                >
                  Best today: {savedScore}/{WONDERHOPS_MAX_SCORE}
                </span>
              )
            )}
          </div>

          <div className="text-center">
            <h2 className="wh-pixel text-3xl font-bold tracking-wider text-[#f1e6cc] uppercase drop-shadow-[0_2px_0_#141a22] sm:text-4xl">
              Today&apos;s games
            </h2>
            <p className="mt-1 text-xs leading-relaxed drop-shadow-[0_1px_2px_#000]" style={{ color: 'var(--creme)' }}>
              7 prompts each · 30s (40s in Abyss)
            </p>
          </div>

          <ul className="grid grid-cols-2 gap-2.5" data-arrows="grab" aria-label="Choose your direction">
            {WONDERHOPS_MODES.map((m) => {
              const info = wonderhopsModeMeta(m)
              const done = completedRuns[m]
              if (done) {
                return (
                  <li key={m} className={`wh-mode-done mode-${m}`} data-testid={`wonderhops-done-${m}`}>
                    <span
                      className="wh-pixel inline-flex items-center gap-1.5 text-xs tracking-wider uppercase"
                      style={{ color: 'var(--encre-douce)' }}
                    >
                      <DirectionArrow mode={m} size={13} />
                      <span>{info.label}</span>
                    </span>
                    <div className="wh-pixel text-xl leading-none font-bold" style={{ color: 'var(--parfait)' }}>
                      {done.score}
                      <small className="ml-1 text-[11px] font-normal" style={{ color: 'var(--encre-douce)' }}>
                        /{WONDERHOPS_MAX_SCORE}
                      </small>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => reviewRun(m)}
                        className="wh-btn wh-btn-discret wh-mode-review tap-pad"
                        aria-label={`Review ${info.label}`}
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyModeShare(m)}
                        className="wh-btn wh-btn-plein wh-mode-share tap-pad inline-flex items-center gap-1"
                        aria-label={`Share ${info.label}`}
                        title={`Share ${info.label}`}
                      >
                        <PixelShareIcon size={13} />
                        {copiedTarget === m && <span>✓</span>}
                      </button>
                    </div>
                  </li>
                )
              }
              return (
                <li key={m} className="grid min-w-0">
                  <button
                    type="button"
                    onClick={() => startRun(m)}
                    className={`wh-mode-btn mode-${m}`}
                    data-testid={`wonderhops-start-${m}`}
                  >
                    <span className="wh-mode-glyph">
                      <DirectionArrow mode={m} size={22} />
                    </span>
                    <span className="wh-mode-title">{info.label}</span>
                    <span className="wh-mode-hint">{info.shortHint}</span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="flex flex-col gap-2 border-t border-[rgba(236,230,218,0.18)] bg-[#090d13b3] p-3 backdrop-blur-xs">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="wh-etiquette" style={{ color: 'var(--encre-douce)' }}>
                {playedCount}/{WONDERHOPS_MODES.length} played
              </span>
              <span className="wh-pixel text-sm font-semibold" style={{ color: 'var(--parfait)' }}>
                {dayTotalScore}/{WONDERHOPS_DAY_MAX_SCORE} pts
              </span>
            </div>
            <button
              type="button"
              data-hotkey={playedCount > 0 ? 's' : undefined}
              disabled={playedCount === 0}
              onClick={() => void copyDayShare()}
              className={
                playedCount > 0
                  ? 'wh-btn wh-btn-or inline-flex min-h-10 w-full items-center justify-center gap-2'
                  : 'wh-btn wh-btn-discret inline-flex min-h-10 w-full items-center justify-center gap-2'
              }
            >
              <PixelShareIcon size={14} />
              <span>
                {copiedTarget === 'day'
                  ? 'Copied my day!'
                  : playedCount > 0
                    ? 'Share my day (S)'
                    : 'Play a direction to share your day'}
              </span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="wh-panel wh-verdict mx-auto max-w-xl p-6 shadow-2xl">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <span className="wh-etiquette inline-flex items-center gap-1.5">
            <DirectionArrow mode={mode} size={13} />
            <span>
              {meta.label} · Edition #{puzzle.editionId}
            </span>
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
                    {r.matchedLabel || r.answer || '—'}{' '}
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
          {firstMode === mode ? (
            <SavedNote />
          ) : (
            <span>Saved locally ({wonderhopsModeMeta(firstMode ?? mode).label} ranks first on the board).</span>
          )}
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            data-hotkey="s"
            onClick={() => void copyModeShare(mode, results)}
            className="wh-btn wh-btn-or inline-flex min-h-10 items-center gap-2"
          >
            <PixelShareIcon size={14} />
            <span>{copiedTarget === mode ? 'Copied!' : 'Share result (S)'}</span>
          </button>
          {playedCount > 1 && (
            <button
              type="button"
              onClick={() => void copyDayShare()}
              className="wh-btn wh-btn-plein inline-flex min-h-10 items-center gap-2"
            >
              <PixelShareIcon size={14} />
              <span>{copiedTarget === 'day' ? 'Copied day!' : 'Share my day'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setStarted(false)
              onReplay?.()
            }}
            className="wh-btn wh-btn-discret min-h-10"
          >
            All directions
          </button>
        </div>
      </div>
    )
  }

  const revealTier = revealingHop ? hopTier(revealingHop) : null
  const chronoRatio = Math.max(0, Math.min(1, secondsLeft / modeDuration))
  const chronoCls = secondsLeft <= 3 ? 'wh-chrono urgent critique' : secondsLeft <= 7 ? 'wh-chrono urgent' : 'wh-chrono'
  const isTimeMode = mode === 'past' || mode === 'future'
  const maxBarP =
    revealingHop && revealingHop.otherAnswers.length > 0
      ? Math.max(0.01, ...revealingHop.otherAnswers.map((o) => o.popularity))
      : 100

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div key={hopIndex} className="wh-panel wh-question-card p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="wh-etiquette inline-flex items-center gap-1.5">
            <DirectionArrow mode={mode} size={13} />
            <span>
              {meta.label} · Hop {hopIndex + 1}/{WONDERHOPS_ROUNDS}
            </span>
          </span>
          <span
            className="wh-pixel text-base font-semibold tabular-nums"
            style={{ color: secondsLeft <= 7 ? 'var(--rate)' : 'var(--encre)' }}
          >
            {secondsLeft}s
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

        <div className={`${chronoCls} mb-5`} role="timer" aria-label={`${secondsLeft} seconds left`}>
          <span style={{ transform: `scaleX(${chronoRatio})` }} />
        </div>

        <h3 className="wh-question-title mb-2">{currentPrompt?.prompt}</h3>
        <p className="mb-5 text-xs" style={{ color: 'var(--encre-douce)' }}>
          {meta.hint}
        </p>

        {!revealingHop ? (
          <>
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
            {revealTier && (
              <div className={`wh-verdict-trainee ${revealTier.cls}`} role="status">
                <div className="min-w-0">
                  <div className="wh-pixel text-lg leading-none font-semibold tracking-wider uppercase">
                    {revealTier.label}
                  </div>
                  <div className="truncate text-xs opacity-90">
                    {revealingHop.matchedLabel || revealingHop.answer || 'No answer'} · {revealingHop.detail}
                  </div>
                </div>
                <div className="wh-pixel shrink-0 text-xl font-bold">+{revealingHop.score}</div>
              </div>
            )}

            {revealingHop.otherAnswers.length > 0 && (
              <div className="space-y-2 border-t border-[rgba(236,230,218,0.14)] pt-3">
                <div className="wh-etiquette" style={{ color: 'var(--encre-douce)' }}>
                  Other answers
                </div>
                <ol className="space-y-1.5 text-xs">
                  {revealingHop.otherAnswers.map((item) => {
                    const itemTier = item.tier ? TIER_META[item.tier] : null
                    const barScale = Math.max(0.03, Math.min(1, item.popularity / maxBarP))
                    return (
                      <li
                        key={`${item.label}-${item.popularity}-${item.year ?? ''}`}
                        className="flex items-center gap-2 rounded-xs px-2 py-1.5"
                        style={{
                          background: item.isMine ? 'rgba(244, 200, 74, 0.12)' : 'rgba(16, 22, 29, 0.65)',
                          borderLeft: item.isMine ? '3px solid var(--parfait)' : '3px solid transparent',
                        }}
                      >
                        {itemTier && (
                          <span
                            className="wh-pixel shrink-0 text-[10px] tracking-wider uppercase"
                            style={{ color: `var(--${item.tier})` }}
                          >
                            {itemTier.label}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate font-medium" style={{ color: 'var(--encre)' }}>
                          {item.label}
                          {item.isMine && (
                            <em className="ml-1 not-italic" style={{ color: 'var(--parfait)' }}>
                              (you)
                            </em>
                          )}
                        </span>
                        {!isTimeMode && (
                          <span className="hidden h-1.5 w-16 shrink-0 overflow-hidden bg-[rgba(236,230,218,0.12)] sm:block">
                            <span
                              className="block h-full"
                              style={{
                                width: `${Math.round(barScale * 100)}%`,
                                background: item.isMine ? 'var(--parfait)' : 'var(--encre-douce)',
                              }}
                            />
                          </span>
                        )}
                        <span className="wh-pixel shrink-0 tabular-nums" style={{ color: 'var(--encre-douce)' }}>
                          {isTimeMode
                            ? item.year !== null
                              ? formatWonderhopsYear(item.year)
                              : '?'
                            : formatWonderhopsPercent(item.popularity)}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )}

            <button
              ref={nextBtnRef}
              type="button"
              onClick={advanceFromReveal}
              className="wh-btn wh-btn-plein w-full justify-center"
            >
              {hopIndex + 1 >= WONDERHOPS_ROUNDS ? 'See score' : 'Next question'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
