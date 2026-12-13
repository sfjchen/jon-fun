'use client'

/**
 * Daily Roll player: a 30-second timed naming sprint where every 3 answers add 7 seconds and raise the
 * score multiplier up to 5x, stalling for 6 seconds drops a tier, and naming the full list scores a
 * Whiteout time bonus. Matches playdailyroll.com's hillside, level names, floating +7s/level toasts,
 * snowball size & rarest-flake breakdown, and Help modal while keeping shared score sync.
 */

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { siteDay } from '@/lib/daily'
import './daily-roll.css'
import {
  compileDailyRollCategory,
  DAILY_ROLL_MAX_MULT,
  DAILY_ROLL_STALL_S,
  DAILY_ROLL_START_TIME_S,
  DAILY_ROLL_STEP,
  DAILY_ROLL_TIME_BONUS_S,
  dailyRollAnswerPct,
  dailyRollFirstNote,
  dailyRollFirsts,
  dailyRollFlake,
  dailyRollRunKey,
  dailyRollShareText,
  dailyRollSnowball,
  dailyRollStartsAt,
  dailyRollWithRun,
  isDailyRollRare,
  matchDailyRollGuess,
  normalizeDailyRoll,
  replayDailyRoll,
  type DailyRollMove,
  type DailyRollRarity,
  type DailyRollReplay,
} from '@/lib/daily-roll'
import type { DailyRollPuzzle } from '@/lib/daily/daily-roll'
import { logResult } from '@/lib/results'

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
const LEVEL_WORDS = ['', '', 'Rolling', 'Snowballing', 'Avalanche', 'Brain Freeze'] as const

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
    logResult('daily-roll', replay.score, replay.n, dailyDay, {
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

/** Renders the winter hillside, pine silhouettes, falling snow and snowball that grows as answers are named. */
function SnowballHill({
  count,
  mult,
  whiteout,
  active,
  toastText,
}: {
  count: number
  mult: number
  whiteout: boolean
  active: boolean
  toastText: { id: number; text: string } | null
}) {
  const radius = Math.min(24, 9 + count * 1.1)
  const cx = Math.min(282, 42 + count * 13)
  const slopeY = 38 + (cx / 320) * 34
  const multColor = MULT_COLORS[Math.min(MULT_COLORS.length - 1, Math.max(0, mult - 1))]
  const angle = count * 48
  return (
    <div className="relative">
      <svg
        viewBox="0 0 320 96"
        className="h-28 w-full rounded-xl border border-[#1F3954] bg-gradient-to-b from-[#060F19] to-[#17304C]"
        aria-hidden="true"
      >
        <path
          d="M0 54 L46 28 L94 48 L152 22 L214 50 L268 30 L320 52 L320 96 L0 96 Z"
          className="fill-[#1A3450]"
        />
        <path d="M0 52 Q110 42 220 62 T320 72 L320 96 L0 96 Z" className="fill-[#24445F]" />
        {[28, 76, 250, 294].map((tx, idx) => {
          const ty = 42 + (tx / 320) * 28
          return (
            <polygon
              key={idx}
              points={`${tx},${ty - 14} ${tx - 6},${ty} ${tx + 6},${ty}`}
              className="fill-[#2C4C6A]"
            />
          )
        })}
        {active &&
          [36, 92, 148, 204, 260, 302].map((fx, idx) => (
            <circle
              key={idx}
              cx={fx}
              cy={12 + ((idx * 17) % 28)}
              r={1.4}
              className="fill-white/80 motion-safe:animate-pulse"
            />
          ))}
        <path
          d="M0 36 L320 74 L320 96 L0 96 Z"
          className="fill-[#DCE8F1] stroke-[#9FBBD0]"
          strokeWidth="1.4"
        />
        <g transform={`translate(${cx}, ${slopeY - radius + 3})`}>
          <ellipse cx="0" cy={radius - 1} rx={radius * 0.85} ry={3} fill="rgba(15,34,54,0.18)" />
          <circle
            cx="0"
            cy="0"
            r={radius}
            fill={whiteout ? '#E8F6FF' : '#FFFFFF'}
            stroke={multColor}
            strokeWidth="2.5"
            className="transition-all duration-300 motion-reduce:transition-none"
          />
          <g transform={`rotate(${angle})`}>
            <circle cx={-radius * 0.3} cy={-radius * 0.2} r={radius * 0.18} fill={multColor} opacity="0.28" />
            <circle cx={radius * 0.25} cy={radius * 0.22} r={radius * 0.12} fill="#BFD8E8" opacity="0.6" />
          </g>
        </g>
      </svg>

      {toastText && (
        <div
          key={toastText.id}
          className="dr-toast pointer-events-none absolute top-2 left-1/2 rounded-full bg-[#0F2236]/90 px-3 py-1 text-xs font-extrabold text-white shadow-md"
        >
          {toastText.text}
        </div>
      )}
    </div>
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
  const [shakeCount, setShakeCount] = useState(0)
  const [toastText, setToastText] = useState<{ id: number; text: string } | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [giveUpUntil, setGiveUpUntil] = useState(0)
  const [autoAccept, setAutoAccept] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const live = computeLiveState(puzzle, run, now)
  const countdown = run.startedAt === null ? 0 : Math.max(0, Math.ceil((run.startedAt - now) / 1000))
  const confirmingGiveUp = giveUpUntil > now
  const poolSize = puzzle.category.numeric ? null : (puzzle.category.answers?.length ?? 0)
  const multColor = MULT_COLORS[Math.min(MULT_COLORS.length - 1, Math.max(0, live.mult - 1))]
  const snowball = dailyRollSnowball(puzzle.category, live.replay.n)
  const [before, setBefore] = useState<DailyRollRarity | null>(null)
  const firsts = dailyRollFirsts(live.replay.foundNames, before)
  // The publisher counts its own players only: a finished run joins the day's counts, as on its result card.
  const rarity = run.over ? dailyRollWithRun(before, live.replay.foundNames) : before

  // Loads the publisher's counts for the day once, before the run, so first finds compare against other players.
  useEffect(() => {
    let off = false
    fetch('/api/daily/daily-roll/rarity?d=' + puzzle.date)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DailyRollRarity | null) => {
        if (!off && data && typeof data.players === 'number') setBefore(data)
      })
      .catch(() => {})
    return () => {
      off = true
    }
  }, [puzzle.date])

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
    const startsAt = dailyRollStartsAt(t, puzzle.date === siteDay(new Date(t)))
    const next: DailyRollRun = { moves: [], startedAt: startsAt, lastMoveAt: startsAt, over: false }
    setNow(t)
    setRun(next)
    setNotice('')
    if (!persistRun(key, next, dailyDay, puzzle, live.replay)) {
      setNotice('Progress is available only in this tab.')
    }
  }

  /** Evaluates a candidate guess; when `showMiss` is false (auto-accept), ignores non-matches without shaking. */
  function acceptGuess(trimmed: string, showMiss: boolean) {
    if (run.startedAt === null || run.over || run.lastMoveAt === null || !trimmed) return

    const t = nowMs()
    if (t < run.startedAt) return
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
    const idx = matchDailyRollGuess(compiled, trimmed, foundSet, !showMiss)
    if (idx < 0) {
      if (!showMiss) return
      setDraft('')
      setNotice('Not on the list — try another.')
      setShakeCount((c) => c + 1)
      inputRef.current?.select()
      return
    }
    if (foundSet.has(idx) || (puzzle.category.numeric && foundNamesSet.has(compiled.names[idx]!))) {
      if (!showMiss) return
      setDraft('')
      setNotice(`Already named ${compiled.names[idx]}.`)
      setShakeCount((c) => c + 1)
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
    const nextLive = computeLiveState(puzzle, nextRun, t)
    const gained = nextReplay.score - live.replay.score
    const timeAdded = nextMoves.length % DAILY_ROLL_STEP === 0 ? ` · +${DAILY_ROLL_TIME_BONUS_S}s` : ''
    const canonical = compiled.names[idx]!
    const countedAs =
      normalizeDailyRoll(trimmed) !== normalizeDailyRoll(canonical) ? `Counted as ${canonical}` : canonical

    if (whiteout) {
      setToastText({ id: t, text: 'WHITEOUT!' })
    } else if (nextLive.mult > live.mult) {
      setToastText({
        id: t,
        text: `+${DAILY_ROLL_TIME_BONUS_S}s · ${nextLive.mult}× ${LEVEL_WORDS[nextLive.mult] ?? ''}`,
      })
    } else if (nextMoves.length % DAILY_ROLL_STEP === 0) {
      setToastText({ id: t, text: `+${DAILY_ROLL_TIME_BONUS_S}s` })
    }

    setDraft('')
    setNow(t)
    setRun(nextRun)
    setNotice(whiteout ? `WHITEOUT! +${gained.toLocaleString()} pts` : `${countedAs} · +${gained} pts${timeAdded}`)
    if (!persistRun(key, nextRun, dailyDay, puzzle, nextReplay)) {
      setNotice('Progress is available only in this tab.')
    }
  }

  /** Evaluates a submitted guess against the category and updates score, streak and clock. */
  function submitGuess(event: React.FormEvent) {
    event.preventDefault()
    acceptGuess(draft.trim(), true)
  }

  /** Ends a run with its earned score if the player confirms within four seconds. */
  function giveUp() {
    if (run.startedAt === null || run.over || nowMs() >= giveUpUntil) return
    const next = { ...run, over: true }
    setGiveUpUntil(0)
    setHelpOpen(false)
    setRun(next)
    setNotice('Gave up.')
    persistRun(key, next, dailyDay, puzzle, live.replay)
  }

  const card = 'rounded-2xl border border-[#1F3954] bg-[#112236] text-[#E7F0F7] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[#2F7FB5] px-5 py-2 font-semibold text-white hover:brightness-95'
  const share = dailyRollShareText(puzzle, live.replay, rarity, firsts.length)

  const newestFirst = [...live.replay.foundNames].reverse()
  const sortedFound = [
    ...newestFirst.filter((n) => isDailyRollRare(puzzle.category, n, rarity)),
    ...newestFirst.filter((n) => !isDailyRollRare(puzzle.category, n, rarity)),
  ]

  const rarestPick = dailyRollFlake(puzzle.category, compiled.names, live.replay.foundNames, rarity, firsts)

  const missedAnswers =
    run.over && !puzzle.category.numeric && puzzle.category.answers
      ? compiled.names.filter((name) => !live.replay.foundNames.includes(name))
      : []

  const stallPct =
    (live.mult > 1 || live.prog > 0) && !run.over
      ? Math.max(0, Math.min(100, ((DAILY_ROLL_STALL_S - live.stallS) / DAILY_ROLL_STALL_S) * 100))
      : 0

  const preStart = run.startedAt === null && !run.over

  return (
    <section className="dr-board mx-auto w-full max-w-xl space-y-4" data-testid="daily-roll-play">
      {preStart ? (
        <div className="space-y-4">
          {/* Big DAILY ROLL logo with snowball banner */}
          <svg viewBox="0 0 340 104" className="block h-auto w-full max-w-[360px]" role="img" aria-label="Daily Roll">
            <g transform="rotate(6 150 44)">
              <text
                x="10"
                y="52"
                className="dr-display"
                fill="#FFFFFF"
                fontSize="52"
                fontWeight="900"
                letterSpacing="1"
              >
                DAILY
              </text>
              <text
                x="128"
                y="52"
                className="dr-display"
                fill="#8FD3FF"
                stroke="#2C5E9E"
                strokeWidth="1.8"
                fontSize="52"
                fontWeight="900"
                letterSpacing="1"
              >
                ROLL
              </text>
            </g>
            <path d="M0 56 L340 99 L340 104 L0 104 Z" fill="#DCE8F1" />
            <path d="M0 56 L340 99" stroke="#9FBBD0" strokeWidth="2.2" />
            <line x1="224" y1="73" x2="258" y2="77" stroke="#8FD3FF" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="232" y1="80" x2="256" y2="83" stroke="#8FD3FF" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="262" cy="75" r="2.4" fill="#FFFFFF" />
            <circle cx="270" cy="80" r="1.6" fill="#FFFFFF" />
            <circle cx="294" cy="72" r="19" fill="#FFFFFF" stroke="#BFD8E8" strokeWidth="2.2" />
            <circle cx="287" cy="66" r="3.5" fill="#E3EFF7" />
            <circle cx="300" cy="77" r="2.5" fill="#E3EFF7" />
          </svg>

          <div className="flex items-center gap-3 text-xs font-bold tracking-wider text-[#8DA5BB]">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#1F3954] bg-[#112236] text-[#5492E2]"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            </span>
            <Link
              href="/games/archives"
              className="rounded-full border border-[#2C5E9E] bg-[#112236] px-3 py-1 text-[11px] font-extrabold tracking-widest text-[#8FD3FF] uppercase transition hover:border-[#5492E2] hover:text-white"
            >
              ARCHIVE &amp; PACKS
            </Link>
            <span className="text-[#8DA5BB]">#{puzzle.editionId}</span>
          </div>

          <div>
            <p className="text-xs font-bold tracking-widest text-[#8DA5BB] uppercase">
              Today&apos;s category · revealed when you start
            </p>
            <h2 className="dr-display text-4xl font-black tracking-wide text-[#47719B]">???</h2>
          </div>

          <ul className={`${card} space-y-3.5 text-[15px] leading-snug`}>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C324B] text-xs font-extrabold text-[#5492E2]">
                {DAILY_ROLL_START_TIME_S}
              </span>
              <span>
                Name as many as you can. You start with <strong>{DAILY_ROLL_START_TIME_S} seconds</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C324B] text-xs font-extrabold text-[#5492E2]">
                +{DAILY_ROLL_TIME_BONUS_S}
              </span>
              <span>
                Every <strong>{DAILY_ROLL_STEP} answers</strong> adds <strong>{DAILY_ROLL_TIME_BONUS_S} seconds</strong>{' '}
                to the clock.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C324B] text-xs font-extrabold text-[#5492E2]">
                x{DAILY_ROLL_MAX_MULT}
              </span>
              <span>
                Keep it rolling. Every <strong>{DAILY_ROLL_STEP} answers</strong> raises your multiplier, up to x
                {DAILY_ROLL_MAX_MULT}. Stall for {DAILY_ROLL_STALL_S} seconds and you drop a level.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C324B] text-xs font-extrabold text-[#5492E2]">
                ✓
              </span>
              <span>
                Typos are fine, and wrong guesses cost nothing. Your snowball grows with every <strong>correct</strong>{' '}
                answer. Name every answer for a <strong>Whiteout</strong>.
              </span>
            </li>
          </ul>
          <button
            type="button"
            aria-label="Start roll"
            className="min-h-14 w-full cursor-pointer rounded-full bg-[#5492E2] px-6 py-3.5 text-lg font-extrabold text-white shadow-[0_4px_0_#2C5E9E] transition hover:brightness-105 active:translate-y-0.5 active:shadow-none"
            data-hotkey="Enter Space"
            onClick={startRoll}
          >
            Let&apos;s Roll!
          </button>
          <label className="flex min-h-10 cursor-pointer items-center justify-center gap-2 text-sm text-[#8DA5BB] select-none">
            <input
              type="checkbox"
              checked={autoAccept}
              onChange={(e) => setAutoAccept(e.target.checked)}
              className="h-4 w-4 rounded border border-[#4A627A] bg-[#16283B] accent-[#5492E2]"
            />
            <span>Auto-accept answers (no Enter needed)</span>
          </label>
        </div>
      ) : (
        <div className="space-y-3">
          <div className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums">
                <div className="rounded-xl border border-[#1F3954] bg-[#0A1622]/75 px-3 py-1.5 text-left">
                  <p className="text-[10px] font-bold tracking-wider text-[#8DA5BB] uppercase">Time</p>
                  <p
                    className={`text-lg leading-tight font-extrabold ${
                      live.timeLeftS <= 8 && run.startedAt !== null && !run.over ? 'text-[#E4532A]' : ''
                    }`}
                    data-testid="daily-roll-clock"
                  >
                    {Math.ceil(live.timeLeftS)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#1F3954] bg-[#0A1622]/75 px-3 py-1.5 text-left">
                  <p className="text-[10px] font-bold tracking-wider text-[#8DA5BB] uppercase">Named</p>
                  <p className="text-lg leading-tight font-extrabold">{live.replay.n}</p>
                </div>
                <div className="rounded-xl border border-[#1F3954] bg-[#0A1622]/75 px-3 py-1.5 text-left">
                  <p className="text-[10px] font-bold tracking-wider text-[#8DA5BB] uppercase">Score</p>
                  <p className="text-lg leading-tight font-extrabold">{live.replay.score.toLocaleString()}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                aria-label="How to play Daily Roll"
                className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1F3954] text-xs font-bold text-[#8DA5BB] hover:border-[#2F7FB5] hover:text-[#2F7FB5]"
              >
                ?
              </button>
            </div>

            {!run.over && (
              <div className="flex items-center gap-3 rounded-xl border border-[#1F3954] bg-[#0A1622]/75 px-3 py-2">
                <span
                  key={live.mult}
                  className={`dr-display text-2xl leading-none font-black${live.mult > 1 ? ' dr-mult-pop' : ''}`}
                  style={{ color: multColor }}
                >
                  x{live.mult}
                </span>
                <div className="flex-1 space-y-1.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    {Array.from({ length: DAILY_ROLL_STEP }, (_, i) => (
                      <span
                        key={i}
                        className="h-2.5 rounded-sm transition-colors"
                        style={{
                          backgroundColor: i < live.prog ? multColor : '#1C324B',
                        }}
                      />
                    ))}
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[#1F3954]">
                    <div
                      className="h-full rounded-full transition-[width] duration-100 motion-reduce:transition-none"
                      style={{ width: `${stallPct}%`, backgroundColor: '#E4532A' }}
                    />
                  </div>
                </div>
              </div>
            )}

            {!run.over && (
              <div className="text-center">
                <p className="text-xs font-bold tracking-widest text-[#8DA5BB] uppercase">Today&apos;s category</p>
                <h2 className="dr-display text-3xl font-black tracking-tight text-[#5492E2] sm:text-4xl">
                  {puzzle.category.name}
                </h2>
              </div>
            )}

            <SnowballHill
              count={live.replay.n}
              mult={live.mult}
              whiteout={live.replay.whiteoutBonus > 0}
              active={run.startedAt !== null && !run.over}
              toastText={toastText}
            />

            <div className="flex items-center justify-between gap-2">
              <span className="rounded-md bg-[#1C324B] px-2 py-1 text-[11px] font-semibold text-[#8DA5BB]">
                {live.replay.n > 0 ? `⛄ ${snowball.height} · ${snowball.tall}` : 'Size of a marble'}
              </span>
              <span className="text-[11px] text-[#8DA5BB]">
                #{puzzle.editionId} · {puzzle.category.unit}
                {poolSize !== null ? ` (${live.replay.n}/${poolSize})` : ''}
              </span>
            </div>

            {confirmingGiveUp && !run.over && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#1F3954] bg-[#0A1622]/90 px-3 py-2">
                <span className="text-xs font-bold text-[#E7F0F7]">End this round?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={giveUp}
                    className="rounded-full border border-[#1F3954] bg-[#112236] px-3 py-1 text-xs font-bold text-[#8DA5BB] hover:text-white"
                  >
                    End it
                  </button>
                  <button
                    type="button"
                    onClick={() => setGiveUpUntil(0)}
                    className="rounded-full bg-[#5492E2] px-3.5 py-1 text-xs font-bold text-white shadow-[0_2px_0_#2C5E9E]"
                  >
                    Keep playing
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {run.startedAt !== null && !run.over && (
        <div className="space-y-2">
          <form
            key={shakeCount}
            onSubmit={submitGuess}
            className={`flex gap-2 ${shakeCount > 0 ? 'dr-shake' : ''}`}
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => {
                const val = e.target.value
                setDraft(val)
                if (autoAccept) acceptGuess(val.trim(), false)
              }}
              placeholder={puzzle.category.placeholder ?? 'Type an answer, press Enter'}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              readOnly={countdown > 0}
              className="min-h-12 flex-1 rounded-2xl border-2 border-[#67c3f3] bg-[#0E1E2E] px-4 text-sm text-[#E7F0F7] placeholder:text-[#8DA5BB] sm:text-base"
            />
            <button
              type="submit"
              disabled={countdown > 0}
              className="min-h-12 shrink-0 rounded-full bg-[#5492E2] px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#2C5E9E] transition hover:brightness-105 active:translate-y-0.5"
            >
              {countdown || 'Go'}
            </button>
          </form>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setGiveUpUntil(nowMs() + 6000)}
              className="rounded-full border border-[#1F3954] bg-[#112236] px-3.5 py-1.5 text-xs font-bold text-[#8DA5BB] transition hover:border-[#2F7FB5] hover:text-white"
            >
              Give up
            </button>
          </div>
        </div>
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
            {LEVEL_WORDS[live.replay.maxMult] ? ` (${LEVEL_WORDS[live.replay.maxMult]})` : ''}
          </p>
          {rarestPick && (
            <div className="mx-auto max-w-xs rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              <p className="font-bold text-amber-700">❄️ Rarest Flake · {rarestPick.name}</p>
              <p className="text-[var(--ink-muted)]">{rarestPick.note}</p>
            </div>
          )}
          {firsts.length > 0 && <p className="text-sm font-semibold">{dailyRollFirstNote(firsts)}</p>}
          <p className="text-sm text-[var(--ink-muted)]">
            <SavedNote />
          </p>
          <button
            type="button"
            className="rounded-full bg-[#5492E2] px-6 py-2.5 text-sm font-extrabold text-white shadow-[0_3px_0_#2C5E9E] transition hover:brightness-105 active:translate-y-0.5"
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
            {(run.over ? sortedFound : [...live.replay.foundNames].reverse()).map((name) => {
              const pct = dailyRollAnswerPct(puzzle.category, name, rarity)
              const rare = isDailyRollRare(puzzle.category, name, rarity)
              return (
                <li
                  key={name}
                  className={`dr-chip-in inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                    rare
                      ? 'border-amber-500/60 bg-amber-500/10 font-semibold'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)]'
                  }`}
                >
                  <span>{rare ? `❄️ ${name}` : name}</span>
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
          <div className="mt-2 flex flex-wrap gap-1.5">
            {missedAnswers.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--ink-border)] bg-[var(--ink-bg)] px-2.5 py-0.5 text-xs text-[var(--ink-muted)]"
              >
                <span>{name}</span>
                <span className="tabular-nums opacity-75">{dailyRollAnswerPct(puzzle.category, name)}%</span>
              </span>
            ))}
          </div>
        </details>
      )}

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play Daily Roll"
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl border border-[#1F3954] bg-[#112236] p-5 text-[#E7F0F7] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">How to Play Daily Roll</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="rounded-md px-2 py-1 text-sm font-semibold text-[var(--ink-muted)] hover:bg-black/5"
              >
                ✕
              </button>
            </div>
            <p className="text-sm">
              Name as many answers in the category as you can before the <b>30-second</b> clock runs out.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--ink-muted)]">
              <li>
                Every <b>3</b> answers add <b>+7 seconds</b> and raise your multiplier: 2× Rolling, 3× Snowballing, 4×
                Avalanche, 5× Brain Freeze.
              </li>
              <li>
                Stalling for <b>6 seconds</b> drops your multiplier by 1 tier.
              </li>
              <li>
                <b>Whiteout</b> — naming every answer on the list awards +10 points per remaining second.
              </li>
            </ul>
            {run.startedAt !== null && !run.over && (
              <div>
                <button
                  type="button"
                  className={button}
                  disabled={confirmingGiveUp}
                  onClick={() => setGiveUpUntil(nowMs() + 4000)}
                >
                  Give up
                </button>
                {confirmingGiveUp && (
                  <button type="button" className={button} onClick={giveUp}>
                    Confirm give up
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
