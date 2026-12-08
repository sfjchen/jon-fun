'use client'

/**
 * Interactive Wonderhops daily player: 4 directional modes (Sky, Abyss, Past, Future),
 * 7 open-ended prompts per run, 30-second hop timer, and automatic score saving.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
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
  const inputRef = useRef<HTMLInputElement>(null)

  const prompts = useMemo(() => wonderhopsPromptsForDay(puzzle.date, mode), [puzzle.date, mode])
  const currentPrompt = prompts[hopIndex]
  const meta = wonderhopsModeMeta(mode)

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

  const totalScore = results.reduce((sum, r) => sum + r.score, 0)

  function shareText() {
    const blocks = results.map((r) => (r.score >= 80 ? '🟩' : r.score >= 45 ? '🟨' : '⬛')).join('')
    return `Wonderhops #${puzzle.editionId} ${meta.symbol} ${meta.label}\n${blocks} ${totalScore}/${WONDERHOPS_MAX_SCORE}`
  }

  if (!started) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-[#090E15] p-6 text-slate-100 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-widest text-sky-400">
            Edition #{puzzle.editionId}
          </span>
          {savedScore != null && (
            <span className="rounded-full bg-emerald-950/70 px-3 py-1 text-xs font-medium text-emerald-300">
              Best today: {savedScore}/{WONDERHOPS_MAX_SCORE}
            </span>
          )}
        </div>
        <h2 className="mb-2 text-2xl font-bold tracking-tight">Choose your direction</h2>
        <p className="mb-6 text-sm text-slate-400">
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
                className="flex flex-col items-start rounded-xl border border-slate-700/80 bg-slate-900/70 p-4 text-left transition hover:border-sky-400 hover:bg-slate-800/80"
              >
                <span className="mb-1 text-lg font-bold text-sky-300">
                  {info.symbol} {info.label}
                </span>
                <span className="text-xs text-slate-400">{info.hint}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-[#090E15] p-6 text-slate-100 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-sm font-semibold text-sky-300">
            {meta.symbol} {meta.label} · #{puzzle.editionId}
          </span>
          <span className="text-2xl font-extrabold text-emerald-400">
            {totalScore} / {WONDERHOPS_MAX_SCORE}
          </span>
        </div>
        <div className="mb-6 space-y-2">
          {results.map((r, idx) => (
            <div
              key={r.promptId}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-sm"
            >
              <div className="min-w-0 pr-3">
                <div className="truncate text-xs text-slate-400">
                  {idx + 1}. {r.prompt}
                </div>
                <div className="truncate font-medium text-slate-100">
                  {r.answer || '—'} <span className="text-xs text-slate-400">({r.detail})</span>
                </div>
              </div>
              <span className="shrink-0 font-bold text-sky-300">+{r.score}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(shareText())
              setCopied(true)
            }}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            {copied ? 'Copied!' : 'Share result'}
          </button>
          <button
            type="button"
            onClick={() => {
              setStarted(false)
              onReplay?.()
            }}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
          >
            Play another mode
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-[#090E15] p-6 text-slate-100 shadow-xl">
      <div className="mb-4 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
        <span className="text-sky-300">
          {meta.symbol} {meta.label} · Hop {hopIndex + 1}/{WONDERHOPS_ROUNDS}
        </span>
        <span className={secondsLeft <= 7 ? 'text-rose-400' : 'text-slate-300'}>
          {secondsLeft}s
        </span>
      </div>
      <div className="mb-5 flex gap-1.5">
        {Array.from({ length: WONDERHOPS_ROUNDS }).map((_, i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded-full ${
              i < hopIndex ? 'bg-sky-400' : i === hopIndex ? 'bg-sky-200' : 'bg-slate-800'
            }`}
          />
        ))}
      </div>
      <h3 className="mb-2 text-xl font-bold text-white">{currentPrompt?.prompt}</h3>
      <p className="mb-5 text-xs text-slate-400">{meta.hint}</p>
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
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-base text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-xl bg-sky-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-sky-400"
        >
          Hop
        </button>
      </form>
      {results.length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-800/80 bg-slate-900/40 px-3 py-2 text-xs text-slate-400">
          Last hop: <span className="text-slate-200">{results[results.length - 1]?.detail}</span>
        </div>
      )}
    </div>
  )
}
