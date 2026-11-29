'use client'

/**
 * Daily Roll player: a 30-second timed naming sprint where every 3 answers add 7 seconds and raise the
 * score multiplier up to 5x, stalling for 6 seconds drops a tier, and naming the full list scores a
 * Whiteout time bonus. Progress persists on wall time across reloads and logs the final score once.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import {
  compileDailyRollCategory,
  DAILY_ROLL_MAX_MULT,
  DAILY_ROLL_STALL_S,
  DAILY_ROLL_START_TIME_S,
  DAILY_ROLL_STEP,
  DAILY_ROLL_TIME_BONUS_S,
  dailyRollAnswerPct,
  dailyRollRunKey,
  dailyRollShareText,
  isDailyRollRare,
  matchDailyRollGuess,
  replayDailyRoll,
  type DailyRollMove,
  type DailyRollReplay,
} from '@/lib/daily-roll'
import type { DailyRollPuzzle } from '@/lib/daily/daily-roll'
import { logResult, type GameId } from '@/lib/results'

type DailyRollRun = {
  moves: DailyRollMove[]
  startedAt: number | null
  lastMoveAt: number | null
  over: boolean
}

type LiveState = {
  replay: DailyRollReplay
  mult: number
  prog: number
  stallS: number
  timeLeftS: number
}

const MULT_COLORS = ['#2F7FB5', '#1FA6B8', '#7A5AF0', '#E4532A', '#E8265E'] as const

/** Returns the current wall-clock timestamp in milliseconds. */
function nowMs(): number {
  return Date.now()
}

/** Reads a stored Daily Roll run from localStorage, or returns a fresh run when missing or invalid. */
function restoreRun(key: string, puzzle: DailyRollPuzzle): DailyRollRun {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<DailyRollRun> | null
    if (
      raw &&
      Array.isArray(raw.moves) &&
      raw.moves.every(
        (m) => typeof m?.guess === 'string' && m.guess.trim().length > 0 && Number.isFinite(m.dtS) && m.dtS >= 0,
      ) &&
      (raw.startedAt === null || Number.isFinite(raw.startedAt)) &&
      (raw.lastMoveAt === null || Number.isFinite(raw.lastMoveAt)) &&
      typeof raw.over === 'boolean'
    ) {
      const check = replayDailyRoll(puzzle, raw.moves)
      if (typeof check !== 'string') {
        return raw as DailyRollRun
      }
    }
  } catch {}
  return { moves: [], startedAt: null, lastMoveAt: null, over: false }
}

/** Saves the run to localStorage and logs the finished score when the run ends. */
function persistRun(
  key: string,
  run: DailyRollRun,
  dailyDay: string,
  puzzle: DailyRollPuzzle,
  replay: DailyRollReplay,
): boolean {
  if (run.over) {
    // GameId is extended when daily-roll is registered on the shelf.
    logResult('daily-roll' as GameId, replay.score, replay.n, dailyDay, {
      moves: run.moves,
      n: replay.n,
      solved: replay.whiteoutBonus > 0,
      sourceDate: puzzle.date,
      puzzleId: String(puzzle.editionId),
    })
  }
  try {
    localStorage.setItem(key, JSON.stringify(run))
    return true
  } catch {
    return false
  }
}

/** Computes live multiplier, streak progress, stall timer and remaining clock for a run. */
function computeLiveState(puzzle: DailyRollPuzzle, run: DailyRollRun, now: number): LiveState {
  const replayed = replayDailyRoll(puzzle, run.moves)
  const replay: DailyRollReplay =
    typeof replayed === 'string'
      ? { score: 0, n: 0, maxMult: 1, remainingTimeS: DAILY_ROLL_START_TIME_S, whiteoutBonus: 0, foundNames: [] }
      : replayed

  let mult = 1
  let prog = 0
  let stall = 0
  for (const move of run.moves) {
    if (mult > 1 || prog > 0) {
      stall += move.dtS
      if (stall >= DAILY_ROLL_STALL_S) {
        const drops = Math.floor(stall / DAILY_ROLL_STALL_S)
        mult = Math.max(1, mult - drops)
        prog = 0
        stall = mult > 1 ? stall % DAILY_ROLL_STALL_S : 0
      }
    }
    stall = 0
    prog++
    if (prog >= DAILY_ROLL_STEP) {
      if (mult < DAILY_ROLL_MAX_MULT) {
        mult++
        prog = 0
      } else {
        prog = DAILY_ROLL_STEP
      }
    }
  }

  const dtSinceLast = !run.over && run.lastMoveAt !== null ? Math.max(0, (now - run.lastMoveAt) / 1000) : 0
  if (!run.over && (mult > 1 || prog > 0)) {
    stall += dtSinceLast
    if (stall >= DAILY_ROLL_STALL_S) {
      const drops = Math.floor(stall / DAILY_ROLL_STALL_S)
      mult = Math.max(1, mult - drops)
      prog = 0
      stall = mult > 1 ? stall % DAILY_ROLL_STALL_S : 0
    }
  } else if (run.over) {
    stall = 0
  }

  const timeLeftS = run.over ? replay.remainingTimeS : Math.max(0, replay.remainingTimeS - dtSinceLast)
  return { replay, mult, prog, stallS: stall, timeLeftS }
}

/** Renders the winter hillside and snowball that grows as answers are named. */
function SnowballHill({ count, mult, whiteout }: { count: number; mult: number; whiteout: boolean }) {
  const radius = Math.min(26, 9 + count * 1.1)
  const cx = Math.min(280, 42 + count * 14)
  const slopeY = 34 + (cx / 320) * 32
  const multColor = MULT_COLORS[Math.min(MULT_COLORS.length - 1, Math.max(0, mult - 1))]
  return (
    <svg
      viewBox="0 0 320 84"
      className="h-20 w-full rounded-lg border border-[var(--ink-border)] bg-gradient-to-b from-[#B9DAEE]/40 to-[#EAF3F9]/60 dark:from-[#060F19]/70 dark:to-[#17304C]/70"
      aria-hidden="true"
    >
      <path d="M0 44 Q110 38 220 56 T320 66 L320 84 L0 84 Z" fill="var(--ink-bg)" opacity="0.7" />
      <path d="M0 32 L320 68 L320 84 L0 84 Z" fill="var(--ink-paper)" stroke="var(--ink-border)" strokeWidth="1.2" />
      <circle
        cx={cx}
        cy={slopeY - radius + 3}
        r={radius}
        fill={whiteout ? '#E8F6FF' : '#FFFFFF'}
        stroke={multColor}
        strokeWidth="2.4"
        className="transition-all duration-300"
      />
      <circle cx={cx - radius * 0.28} cy={slopeY - radius - radius * 0.15 + 3} r={radius * 0.22} fill={multColor} opacity="0.25" />
    </svg>
  )
}

/** Plays a timed Daily Roll edition and logs the verified score when finished. */
export default function DailyRollPlay({ puzzle, dailyDay }: { puzzle: DailyRollPuzzle; dailyDay: string }) {
  const key = dailyRollRunKey(dailyDay)
  const compiled = useMemo(() => compileDailyRollCategory(puzzle.category), [puzzle.category])
  const [run, setRun] = useState<DailyRollRun>(() => restoreRun(key, puzzle))
  const [now, setNow] = useState<number>(() => Date.now())
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const live = computeLiveState(puzzle, run, now)
  const poolSize = puzzle.category.numeric ? null : (puzzle.category.answers?.length ?? 0)
  const multColor = MULT_COLORS[Math.min(MULT_COLORS.length - 1, Math.max(0, live.mult - 1))]

  // Re-syncs state if another tab updates the stored run or the day changes.
  useEffect(() => {
    function sync() {
      const restored = restoreRun(key, puzzle)
      setRun(restored)
      setNow(Date.now())
    }
    sync()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key, puzzle])

  // Ticks the wall clock during an active sprint and ends the run when time expires.
  useEffect(() => {
    if (run.startedAt === null || run.over || run.lastMoveAt === null) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      const state = computeLiveState(puzzle, run, t)
      if (state.timeLeftS > 0) return
      const finished: DailyRollRun = { ...run, over: true }
      setRun(finished)
      setNotice('Time is up!')
      persistRun(key, finished, dailyDay, puzzle, state.replay)
    }, 100)
    return () => clearInterval(id)
  }, [run, puzzle, key, dailyDay])

  // Focuses the guess input as soon as the sprint starts.
  useEffect(() => {
    if (run.startedAt !== null && !run.over) inputRef.current?.focus()
  }, [run.startedAt, run.over])

  /** Starts the 30-second clock for this edition. */
  function startRoll() {
    if (run.startedAt !== null || run.over) return
    const t = nowMs()
    const next: DailyRollRun = { moves: [], startedAt: t, lastMoveAt: t, over: false }
    setNow(t)
    setRun(next)
    setNotice('')
    if (!persistRun(key, next, dailyDay, puzzle, live.replay)) {
      setNotice('Progress is available only in this tab.')
    }
  }

  /** Evaluates a submitted guess against the category and updates score, streak and clock. */
  function submitGuess(event: React.FormEvent) {
    event.preventDefault()
    if (run.startedAt === null || run.over || run.lastMoveAt === null) return
    const trimmed = draft.trim()
    if (!trimmed) return

    const t = nowMs()
    const dtS = Math.max(0, (t - run.lastMoveAt) / 1000)
    if (live.replay.remainingTimeS - dtS <= 0) {
      const expired: DailyRollRun = { ...run, over: true }
      setRun(expired)
      setNotice('Time is up!')
      persistRun(key, expired, dailyDay, puzzle, live.replay)
      return
    }

    const foundNamesSet = new Set(live.replay.foundNames)
    const foundSet = new Set(
      live.replay.foundNames.map((name) => compiled.names.indexOf(name)).filter((idx) => idx >= 0),
    )
    const idx = matchDailyRollGuess(compiled, trimmed, foundSet)
    if (idx < 0) {
      setNotice('Not on the list — try another.')
      inputRef.current?.select()
      return
    }
    if (foundSet.has(idx) || (puzzle.category.numeric && foundNamesSet.has(compiled.names[idx]!))) {
      setNotice(`Already named ${compiled.names[idx]}.`)
      inputRef.current?.select()
      return
    }

    const nextMoves = [...run.moves, { guess: trimmed, dtS }]
    const nextReplay = replayDailyRoll(puzzle, nextMoves)
    if (typeof nextReplay === 'string') {
      setNotice(nextReplay)
      return
    }

    const whiteout = nextReplay.whiteoutBonus > 0
    const nextRun: DailyRollRun = {
      startedAt: run.startedAt,
      lastMoveAt: t,
      moves: nextMoves,
      over: whiteout,
    }
    const gained = nextReplay.score - live.replay.score
    const timeAdded = nextMoves.length % DAILY_ROLL_STEP === 0 ? ` · +${DAILY_ROLL_TIME_BONUS_S}s` : ''
    setDraft('')
    setNow(t)
    setRun(nextRun)
    setNotice(whiteout ? `WHITEOUT! +${gained.toLocaleString()} pts` : `${compiled.names[idx]} · +${gained} pts${timeAdded}`)
    if (!persistRun(key, nextRun, dailyDay, puzzle, nextReplay)) {
      setNotice('Progress is available only in this tab.')
    }
  }

  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'
  const share = dailyRollShareText(puzzle, live.replay)
  const missedAnswers =
    run.over && !puzzle.category.numeric && puzzle.category.answers
      ? compiled.names.filter((name) => !live.replay.foundNames.includes(name))
      : []

  return (
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="daily-roll-play">
      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold sm:text-xl">{puzzle.category.name}</h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Edition #{puzzle.editionId} · {puzzle.category.unit}
              {poolSize !== null ? ` (${live.replay.n}/${poolSize})` : ` (${live.replay.n})`}
            </p>
          </div>
          <div className="flex items-center gap-3 tabular-nums">
            <span
              className="rounded-full px-2.5 py-0.5 text-sm font-bold text-white"
              style={{ backgroundColor: multColor }}
            >
              {live.mult}×
            </span>
            <span className="text-lg font-bold">{live.replay.score.toLocaleString()} pts</span>
            <span
              className={`min-w-14 text-right text-lg font-bold ${
                live.timeLeftS <= 8 && run.startedAt !== null && !run.over ? 'text-rose-600' : ''
              }`}
              data-testid="daily-roll-clock"
            >
              {live.timeLeftS.toFixed(1)}s
            </span>
          </div>
        </div>

        <SnowballHill count={live.replay.n} mult={live.mult} whiteout={live.replay.whiteoutBonus > 0} />

        {(live.mult > 1 || live.prog > 0) && !run.over && (
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>
              Streak: {live.prog}/{DAILY_ROLL_STEP} to next tier
            </span>
            <span className="tabular-nums">
              Stall drop in {Math.max(0, DAILY_ROLL_STALL_S - live.stallS).toFixed(1)}s
            </span>
          </div>
        )}
      </div>

      {run.startedAt === null && !run.over && (
        <div className={`${card} space-y-3 text-center`}>
          <p className="text-sm text-[var(--ink-muted)]">
            Name as many as you can in {DAILY_ROLL_START_TIME_S}s. Every {DAILY_ROLL_STEP} answers add +
            {DAILY_ROLL_TIME_BONUS_S}s and raise your multiplier up to {DAILY_ROLL_MAX_MULT}×. Stalling{' '}
            {DAILY_ROLL_STALL_S}s drops a tier.
          </p>
          <button type="button" className={button} data-hotkey="Enter Space" onClick={startRoll}>
            Start roll
          </button>
        </div>
      )}

      {run.startedAt !== null && !run.over && (
        <form onSubmit={submitGuess} className={`${card} flex gap-2`}>
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={puzzle.category.placeholder ?? 'Type an answer, press Enter'}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-11 flex-1 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3 text-base"
          />
          <button type="submit" className={button}>
            Add
          </button>
        </form>
      )}

      {run.over && (
        <div className={`${card} space-y-3 text-center`}>
          {live.replay.whiteoutBonus > 0 && (
            <p className="text-sm font-bold tracking-wide text-sky-600 uppercase">
              🌨️ Whiteout · +{live.replay.whiteoutBonus.toLocaleString()} time bonus
            </p>
          )}
          <h3 className="text-2xl font-bold tabular-nums" data-testid="daily-roll-result">
            {live.replay.score.toLocaleString()} pts
          </h3>
          <p className="text-sm text-[var(--ink-muted)]">
            {live.replay.n} {puzzle.category.unit} · Peak {live.replay.maxMult}×
          </p>
          <p className="text-sm text-[var(--ink-muted)]">
            <SavedNote />
          </p>
          <button
            type="button"
            className={button}
            data-hotkey="s"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setNotice('Result copied.')
              } catch {
                setNotice(share)
              }
            }}
          >
            Share result
          </button>
        </div>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>

      {live.replay.foundNames.length > 0 && (
        <div className={`${card} space-y-2`}>
          <h4 className="text-xs font-semibold tracking-wide text-[var(--ink-muted)] uppercase">
            Named ({live.replay.foundNames.length})
          </h4>
          <ul className="flex flex-wrap gap-1.5">
            {[...live.replay.foundNames].reverse().map((name) => {
              const pct = dailyRollAnswerPct(puzzle.category, name)
              const rare = isDailyRollRare(puzzle.category, name)
              return (
                <li
                  key={name}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                    rare
                      ? 'border-amber-500/60 bg-amber-500/10 font-semibold'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)]'
                  }`}
                >
                  <span>{name}</span>
                  <span className="text-[var(--ink-muted)] tabular-nums">{pct}%</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {missedAnswers.length > 0 && (
        <details className={`${card} text-sm`}>
          <summary className="cursor-pointer font-semibold text-[var(--ink-muted)]">
            Missed answers ({missedAnswers.length})
          </summary>
          <p className="mt-2 leading-relaxed text-[var(--ink-muted)]">{missedAnswers.join(' · ')}</p>
        </details>
      )}
    </section>
  )
}
