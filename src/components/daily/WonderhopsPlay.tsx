'use client'

/**
 * Interactive Wonderhops daily player: 4 directional modes (Sky, Abyss, Past, Future),
 * 7 open-ended prompts per run, 30-second hop timer, Wonderhop reveal animations, and score saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  WONDERHOPS_SECONDS_PER_HOP,
  replayWonderhops,
  scoreWonderhopsAnswer,
  wonderhopsModeMeta,
  wonderhopsPromptsForDay,
  type WonderhopsHopResult,
  type WonderhopsMode,
} from '@/lib/wonderhops'
import type { WonderhopsPuzzle } from '@/lib/daily/wonderhops'

type Props = {
  puzzle: WonderhopsPuzzle
  onFinish: (result: {
    score: number
    stats: { solved: number; seconds: number }
    moves: { mode: WonderhopsMode; answers: string[] }
  }) => void
  onReplay?: () => void
  savedScore?: number | null
}

type HopTier = {
  cls: 'note-parfait' | 'note-excellent' | 'note-bien' | 'note-bof' | 'note-rate' | 'note-temps'
  label: string
}

/** Maps a hop result to Wonderhop's 6 visual rating tiers. */
function hopTier(result: WonderhopsHopResult): HopTier {
  if (!result.answer.trim() && result.score === 0) return { cls: 'note-temps', label: 'TIME' }
  if (result.score >= 95) return { cls: 'note-parfait', label: 'PERFECT' }
  if (result.score >= 80) return { cls: 'note-excellent', label: 'EXCELLENT' }
  if (result.score >= 60) return { cls: 'note-bien', label: 'GREAT' }
  if (result.score >= 35) return { cls: 'note-bof', label: 'OK' }
  if (result.score > 0) return { cls: 'note-rate', label: 'WEAK' }
  return { cls: 'note-rate', label: 'MISS' }
}

export default function WonderhopsPlay({ puzzle, onFinish, onReplay, savedScore }: Props) {
  const [mode, setMode] = useState<WonderhopsMode>('past')
  const [started, setStarted] = useState(false)
  const [hopIndex, setHopIndex] = useState(0)
  const [input, setInput] = useState('')
  const [answers, setAnswers] = useState<string[]>([])
  const [results, setResults] = useState<WonderhopsHopResult[]>([])
  const [secondsLeft, setSecondsLeft] = useState(WONDERHOPS_SECONDS_PER_HOP)
  const [totalSeconds, setTotalSeconds] = useState(0)
  const [finished, setFinished] = useState(false)
  const [copied, setCopied] = useState(false)
  const [expandedRow, setExpandedRow] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const prompts = useMemo(() => wonderhopsPromptsForDay(puzzle.date, mode), [puzzle.date, mode])
  const currentPrompt = prompts[hopIndex]
  const meta = wonderhopsModeMeta(mode)
  const totalScore = results.reduce((sum, r) => sum + r.score, 0)

  const shareText = useCallback(() => {
    const blocks = results.map((r) => (r.score >= 80 ? '🟩' : r.score >= 45 ? '🟨' : '⬛')).join('')
    return `Wonderhops #${puzzle.editionId} ${meta.symbol} ${meta.label}\n${blocks} ${totalScore}/${WONDERHOPS_MAX_SCORE}`
  }, [meta.label, meta.symbol, puzzle.editionId, results, totalScore])

  const copyResult = useCallback(() => {
    navigator.clipboard?.writeText(shareText())
    setCopied(true)
  }, [shareText])

  useEffect(() => {
    if (!started || finished) return
    const timer = window.setInterval(() => {
      setTotalSeconds((s) => s + 1)
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          submitHop('')
          return WONDERHOPS_SECONDS_PER_HOP
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, finished, hopIndex, mode])

  useEffect(() => {
    if (started && !finished) inputRef.current?.focus()
  }, [started, finished, hopIndex])

  useEffect(() => {
    if (!finished) return
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return
      }
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        copyResult()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [copyResult, finished])

  function startRun(nextMode: WonderhopsMode) {
    setMode(nextMode)
    setStarted(true)
    setHopIndex(0)
    setInput('')
    setAnswers([])
    setResults([])
    setSecondsLeft(WONDERHOPS_SECONDS_PER_HOP)
    setTotalSeconds(0)
    setFinished(false)
    setCopied(false)
    setExpandedRow(null)
  }

  function submitHop(forcedAnswer?: string) {
    if (!currentPrompt || finished) return
    const raw = forcedAnswer !== undefined ? forcedAnswer : input
    const hopResult = scoreWonderhopsAnswer(currentPrompt, mode, raw)
    const nextAnswers = [...answers, raw.trim()]
    const nextResults = [...results, hopResult]
    setAnswers(nextAnswers)
    setResults(nextResults)
    setInput('')

    if (hopIndex + 1 >= WONDERHOPS_ROUNDS) {
      setFinished(true)
      const finalReplay = replayWonderhops(puzzle.date, mode, nextAnswers)
      const solved = finalReplay.hops.filter((h) => h.score > 0).length
      onFinish({
        score: finalReplay.score,
        stats: { solved, seconds: totalSeconds },
        moves: { mode, answers: nextAnswers },
      })
    } else {
      setHopIndex((i) => i + 1)
      setSecondsLeft(WONDERHOPS_SECONDS_PER_HOP)
    }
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
          7 open-ended prompts, 30 seconds each. Score depends on how your answer fits the mode.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {WONDERHOPS_MODES.map((m) => {
            const info = wonderhopsModeMeta(m)
            return (
              <button
                key={m}
                type="button"
                onClick={() => startRun(m)}
                className={`wh-mode-btn mode-${m}`}
              >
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
            {totalScore} <small className="text-sm font-normal" style={{ color: 'var(--encre-douce)' }}>/ {WONDERHOPS_MAX_SCORE}</small>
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

        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={copyResult} className="wh-btn wh-btn-or">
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

  const lastResult = results.length > 0 ? results[results.length - 1] : null
  const lastTier = lastResult ? hopTier(lastResult) : null
  const chronoRatio = Math.max(0, Math.min(1, secondsLeft / WONDERHOPS_SECONDS_PER_HOP))
  const chronoCls =
    secondsLeft <= 3 ? 'wh-chrono urgent critique' : secondsLeft <= 7 ? 'wh-chrono urgent' : 'wh-chrono'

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
            className="wh-champ flex-1"
          />
          <button type="submit" className="wh-btn wh-btn-plein">
            Hop
          </button>
        </form>
      </div>

      {lastResult && lastTier && (
        <div key={`reveal-${results.length}`} className={`wh-verdict-trainee ${lastTier.cls}`}>
          <div className="min-w-0">
            <div className="wh-pixel text-lg font-semibold uppercase tracking-wider leading-none">
              {lastTier.label}
            </div>
            <div className="truncate text-xs opacity-90">
              {lastResult.answer || '—'} · {lastResult.detail}
            </div>
          </div>
          <div className="wh-pixel shrink-0 text-xl font-bold">+{lastResult.score}</div>
        </div>
      )}
    </div>
  )
}
