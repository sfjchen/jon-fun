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
  replayWonderhops,
  scoreWonderhopsAnswer,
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

type HopTier = {
  cls: 'note-parfait' | 'note-excellent' | 'note-bien' | 'note-bof' | 'note-rate' | 'note-temps'
  label: string
}

type SavedWonderhopsRun = {
  mode?: WonderhopsMode
  answers?: string[]
  seconds?: number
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
  const [rejectionMsg, setRejectionMsg] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [expandedRow, setExpandedRow] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const timeoutHandledForHop = useRef<number>(-1)

  const modeDuration = wonderhopsSecondsForMode(mode)
  const prompts = useMemo(
    () => puzzle.prompts?.[mode] ?? wonderhopsPromptsForDay(puzzle.date, mode),
    [mode, puzzle.date, puzzle.prompts],
  )
  const currentPrompt = prompts[hopIndex]
  const meta = wonderhopsModeMeta(mode)
  const totalScore = results.reduce((sum, r) => sum + r.score, 0)

  const shareText = useCallback(() => {
    const blocks = results
      .map((r) =>
        r.score >= 95
          ? '🟨'
          : r.score >= 80
            ? '🟪'
            : r.score >= 60
              ? '🟦'
              : r.score >= 35
                ? '🟩'
                : r.score > 0
                  ? '🟥'
                  : '⬛',
      )
      .join('')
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

  const advanceWithResult = useCallback(
    (cleanAnswer: string, hopResult: WonderhopsHopResult) => {
      const nextAnswers = [...answers, cleanAnswer]
      const nextResults = [...results, hopResult]
      setAnswers(nextAnswers)
      setResults(nextResults)
      setInput('')
      setRejectionMsg('')

      if (hopIndex + 1 >= WONDERHOPS_ROUNDS) {
        setFinished(true)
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
      } else {
        setHopIndex((i) => i + 1)
        setSecondsLeft(wonderhopsSecondsForMode(mode))
      }
    },
    [answers, hopIndex, mode, onFinish, prompts, puzzle.date, results, storageKey, totalSeconds],
  )

  // Tick 1-second countdown without triggering state transitions inside state updater
  useEffect(() => {
    if (!started || finished) return
    const timer = window.setInterval(() => {
      setTotalSeconds((s) => s + 1)
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [started, finished, hopIndex, mode])

  // Handle hop timeout exactly once when secondsLeft reaches 0
  useEffect(() => {
    if (!started || finished || secondsLeft > 0 || !currentPrompt) return
    if (timeoutHandledForHop.current === hopIndex) return
    timeoutHandledForHop.current = hopIndex
    const timeoutResult = scoreWonderhopsAnswer(currentPrompt, mode, '')
    advanceWithResult('', timeoutResult)
  }, [advanceWithResult, currentPrompt, finished, hopIndex, mode, secondsLeft, started])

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
    if (!currentPrompt || finished) return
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
    advanceWithResult(trimmed, hopResult)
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
    )
  }

  const lastResult = results.length > 0 ? results[results.length - 1] : null
  const lastTier = lastResult ? hopTier(lastResult) : null
  const chronoRatio = Math.max(0, Math.min(1, secondsLeft / modeDuration))
  const chronoCls = secondsLeft <= 3 ? 'wh-chrono urgent critique' : secondsLeft <= 7 ? 'wh-chrono urgent' : 'wh-chrono'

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
      </div>

      {lastResult && lastTier && (
        <div key={`reveal-${results.length}`} className={`wh-verdict-trainee ${lastTier.cls}`}>
          <div className="min-w-0">
            <div className="wh-pixel text-lg leading-none font-semibold tracking-wider uppercase">{lastTier.label}</div>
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
