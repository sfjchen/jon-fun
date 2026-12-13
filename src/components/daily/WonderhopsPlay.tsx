'use client'

/**
 * Interactive Wonderhops daily player: 4 directional modes (Sky, Abyss, Past, Future),
 * 7 open-ended prompts per run, 40s Abyss / 30s other-mode hop timers, retry on rejected
 * answers, per-hop reveal with other answers before advancing, local persistence, and score saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey } from '@/lib/daily/saved-run'
import {
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  formatWonderhopsPercent,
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
  emoji: string
}

type SavedWonderhopsRun = {
  mode?: WonderhopsMode
  answers?: string[]
  seconds?: number
}

const TIER_META: Record<WonderhopsTier, HopTierMeta> = {
  parfait: { cls: 'note-parfait', label: 'PERFECT', emoji: '⭐' },
  excellent: { cls: 'note-excellent', label: 'EXCELLENT', emoji: '🟩' },
  bien: { cls: 'note-bien', label: 'GREAT', emoji: '🟨' },
  bof: { cls: 'note-bof', label: 'OK', emoji: '🟧' },
  rate: { cls: 'note-rate', label: 'WEAK', emoji: '🟥' },
  temps: { cls: 'note-temps', label: 'TIME', emoji: '⬜' },
}

/** Maps a hop result to Wonderhop's 6 visual rating tiers. */
function hopTier(result: WonderhopsHopResult): HopTierMeta {
  return TIER_META[result.tier]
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
    const replayed = replayWonderhops(parsed.mode, parsed.answers, puzzle.prompts[parsed.mode])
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
  const [rejectionMsg, setRejectionMsg] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [expandedRow, setExpandedRow] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const nextBtnRef = useRef<HTMLButtonElement>(null)
  const timeoutHandledForHop = useRef<number>(-1)

  const modeDuration = wonderhopsSecondsForMode(mode)
  const prompts = puzzle.prompts[mode]
  const currentPrompt = prompts[hopIndex]
  const meta = wonderhopsModeMeta(mode)
  const totalScore = results.reduce((sum, r) => sum + r.score, 0)
  const revealingHop = !finished && results.length === hopIndex + 1 ? results[hopIndex]! : null

  const shareText = useCallback(() => {
    const blocks = results.map((r) => hopTier(r).emoji).join('')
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
      try {
        localStorage.setItem(storageKey, JSON.stringify({ mode, answers, seconds: totalSeconds }))
      } catch {
        // Storage unavailable
      }
      onFinish({
        score: finalReplay.score,
        stats: { solved, seconds: totalSeconds },
        moves: { mode, answers },
      })
    } else {
      setHopIndex((i) => i + 1)
      setSecondsLeft(wonderhopsSecondsForMode(mode))
      setInput('')
      setRejectionMsg('')
    }
  }, [answers, hopIndex, mode, onFinish, prompts, revealingHop, storageKey, totalSeconds])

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
    setCopied(false)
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
    return (
      <div className="wh-panel mx-auto max-w-xl p-6 shadow-2xl">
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
        <p className="mb-6 text-sm leading-relaxed" style={{ color: 'var(--encre-douce)' }}>
          7 open-ended prompts — 30 seconds each (40s in Abyss). Score depends on how your answer fits the mode.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
    )
  }

  if (finished) {
    return (
      <div className="wh-panel wh-verdict mx-auto max-w-xl p-6 shadow-2xl">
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
          <span className="wh-etiquette">
            {meta.symbol} {meta.label} · Hop {hopIndex + 1}/{WONDERHOPS_ROUNDS}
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
