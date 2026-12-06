'use client'

/**
 * Plain player: seven daily estimation and target-pick rounds scored by log-ratio closeness,
 * Dialed +25 bonuses and Golden Round x2 multipliers. Tracks flight altitude across rounds,
 * persists guesses in localStorage and logs the finished 7-round result once.
 */

import { useEffect, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { storedStreak } from '@/lib/daily'
import type { PlainPuzzle } from '@/lib/daily/plain'
import {
  parsePlainNumber,
  PLAIN_MAX_POINTS,
  PLAIN_ROUNDS,
  plainRoundAltitude,
  plainRunKey,
  plainPercentile,
  plainShareText,
  PLAIN_RUN_PREFIX,
  PLAIN_PERCENT_MAX,
  PLAIN_PERCENT_MIN,
  PLAIN_YEAR_MAX,
  PLAIN_YEAR_MIN,
  replayPlain,
  scorePlainRound,
  type PlainParsedRound,
  type PlainRoundScore,
  type PlainTier,
} from '@/lib/plain'
import { logResult, type GameId } from '@/lib/results'
import './plain.css'

type PlainGuess = string | number | null

const TIER_STYLE: Record<PlainTier, { dot: string; badge: string; emoji: string }> = {
  Dialed: { dot: '#0284c7', badge: 'bg-sky-600 text-white', emoji: '🟦' },
  Close: { dot: '#16a34a', badge: 'bg-emerald-600 text-white', emoji: '🟩' },
  Warm: { dot: '#d97706', badge: 'bg-amber-600 text-white', emoji: '🟨' },
  Cold: { dot: '#ea580c', badge: 'bg-orange-600 text-white', emoji: '🟧' },
  Miss: { dot: '#94a3b8', badge: 'bg-slate-500 text-white', emoji: '⬜' },
}

/** Returns the current wall-clock timestamp in milliseconds. */
function nowMs(): number {
  return Date.now()
}

/** Resolves a stored or typed guess against a parsed round into a positive number, or null when skipped/invalid. */
function resolveGuessValue(round: PlainParsedRound, input: PlainGuess): number | null {
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? input : null
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed) return null
  const candidate = round.candidates.find((c) => c.name.toLowerCase() === trimmed.toLowerCase())
  if (candidate) return candidate.value
  const parsed = parsePlainNumber(trimmed)
  return parsed !== null && parsed > 0 ? parsed : null
}

/** Parses a stored guess list, returning an empty list if malformed. */
function restoreRaw(text: string): PlainGuess[] {
  try {
    const raw: unknown = JSON.parse(text)
    if (
      Array.isArray(raw) &&
      raw.length <= PLAIN_ROUNDS &&
      raw.every((g) => g === null || typeof g === 'string' || (typeof g === 'number' && Number.isFinite(g) && g > 0))
    ) {
      return raw as PlainGuess[]
    }
  } catch {}
  return []
}

/** Reads stored guesses from localStorage, returning an empty list if missing or malformed. */
function restoreMoves(key: string): PlainGuess[] {
  try {
    return restoreRaw(localStorage.getItem(key) ?? '[]')
  } catch {
    return []
  }
}

/** Renders the seven-round flight path and current plane altitude. */
function FlightChart({ roundScores, altitudes }: { roundScores: PlainRoundScore[]; altitudes: number[] }) {
  const w = 320
  const h = 76
  const padX = 18
  const padY = 12
  const maxAlt = Math.max(1000, ...altitudes.map((a) => Math.max(0, a)))
  const minAlt = Math.min(0, ...altitudes)
  const span = Math.max(1, maxAlt - minAlt)
  const ptX = (i: number) => padX + (i / PLAIN_ROUNDS) * (w - padX * 2)
  const ptY = (alt: number) => h - padY - ((alt - minAlt) / span) * (h - padY * 2)

  const points: Array<{ x: number; y: number }> = [{ x: ptX(0), y: ptY(0) }]
  let cum = 0
  for (let i = 0; i < roundScores.length; i++) {
    cum += altitudes[i] ?? 0
    points.push({ x: ptX(i + 1), y: ptY(cum) })
  }
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const last = points[points.length - 1]!

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-20 w-full rounded-xl border border-white/10 bg-[#0b0d12]/80"
      role="img"
      aria-label={`Flight altitude ${cum.toLocaleString()} meters after ${roundScores.length} rounds`}
    >
      <line x1={padX} y1={ptY(0)} x2={w - padX} y2={ptY(0)} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />
      <path d={path} fill="none" stroke="#d8ff2e" strokeWidth="2.2" strokeLinecap="round" />
      {points.slice(1).map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="4" fill={TIER_STYLE[roundScores[i]!.tier].dot} />
      ))}
      <text x={last.x + 6} y={last.y + 4} fontSize="12" aria-hidden="true">
        ✈️
      </text>
    </svg>
  )
}

/** Plays a seven-round Plain sheet and logs the verified score on completion. */
export default function PlainPlay({ puzzle, dailyDay }: { puzzle: PlainPuzzle; dailyDay: string }) {
  const key = plainRunKey(dailyDay)
  const [moves, setMoves] = useState<PlainGuess[]>(() => restoreMoves(key))
  const [started, setStarted] = useState(() => restoreMoves(key).length > 0)
  const [altitudes, setAltitudes] = useState<number[]>(() =>
    restoreMoves(key).map((g, i) => {
      const r = puzzle.parsedRounds[i]!
      const res = scorePlainRound(r.target, resolveGuessValue(r, g), r)
      return plainRoundAltitude(res.points)
    }),
  )
  const [revealRound, setRevealRound] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const roundStartRef = useRef<number>(0)

  // Re-syncs stored moves on day change or cross-tab storage updates.
  useEffect(() => {
    function sync() {
      const next = restoreMoves(key)
      setMoves(next)
      if (next.length > 0) setStarted(true)
      setAltitudes(
        next.map((g, i) => {
          const r = puzzle.parsedRounds[i]!
          const res = scorePlainRound(r.target, resolveGuessValue(r, g), r)
          return plainRoundAltitude(res.points)
        }),
      )
      setRevealRound(null)
    }
    sync()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key, puzzle])

  // Focuses the guess input and marks round start time when entering an unrevealed round.
  useEffect(() => {
    if (revealRound === null && moves.length < PLAIN_ROUNDS) {
      roundStartRef.current = nowMs()
      inputRef.current?.focus()
    }
  }, [revealRound, moves.length])

  const activeIndex = revealRound !== null ? revealRound : moves.length
  const playing = activeIndex < PLAIN_ROUNDS
  const activeRound = playing ? puzzle.parsedRounds[activeIndex]! : null
  const activeRaw = playing ? puzzle.rounds[activeIndex]! : null
  const revealed = revealRound !== null && activeRound !== null

  const roundScores: PlainRoundScore[] = moves.map((g, i) => {
    const r = puzzle.parsedRounds[i]!
    return scorePlainRound(r.target, resolveGuessValue(r, g), r)
  })
  const totalAltitude = altitudes.reduce((sum, a) => sum + a, 0)

  const finishedReplay = moves.length === PLAIN_ROUNDS ? replayPlain(puzzle, moves) : null
  const finalReplay = finishedReplay && typeof finishedReplay !== 'string' ? finishedReplay : null

  /** Records one round guess (or skip), reveals the round score, and logs the final score on round 7. */
  function submitGuess(guess: PlainGuess) {
    if (revealed || moves.length >= PLAIN_ROUNDS || !activeRound) return
    const elapsedS = roundStartRef.current > 0 ? (nowMs() - roundStartRef.current) / 1000 : undefined
    const val = resolveGuessValue(activeRound, guess)
    if (guess !== null && val === null) {
      setNotice('Enter a positive number (e.g. 42, $500, 3.5M).')
      inputRef.current?.select()
      return
    }
    const bad =
      val !== null &&
      (activeRound.yearMode
        ? !Number.isInteger(val) || val < PLAIN_YEAR_MIN || val > PLAIN_YEAR_MAX
        : activeRound.percentMode && (val < PLAIN_PERCENT_MIN || val > PLAIN_PERCENT_MAX))
    if (bad) {
      setNotice(activeRound.yearMode ? 'Enter a year from 1000 to 2100.' : 'Enter a percent from 1 to 100.')
      inputRef.current?.select()
      return
    }

    const round = moves.length
    const res = scorePlainRound(activeRound.target, val, activeRound)
    const nextMoves = [...moves, guess]
    const nextAltitudes = [...altitudes, plainRoundAltitude(res.points, elapsedS, guess === null)]

    if (nextMoves.length === PLAIN_ROUNDS) {
      const replayed = replayPlain(puzzle, nextMoves)
      if (typeof replayed !== 'string') {
        // GameId is extended when plain is registered on the shelf.
        logResult('plain' as GameId, replayed.score, PLAIN_ROUNDS, dailyDay, {
          moves: nextMoves,
          n: PLAIN_ROUNDS,
          max: PLAIN_MAX_POINTS,
          solved: replayed.dialedCount === PLAIN_ROUNDS,
          sourceDate: puzzle.date,
          puzzleId: String(puzzle.editionId),
        })
      }
    }

    setMoves(nextMoves)
    setAltitudes(nextAltitudes)
    setDraft('')
    setNotice('')
    setRevealRound(round)
    try {
      localStorage.setItem(key, JSON.stringify(nextMoves))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  const card = 'plain-card'
  const button = 'plain-cta'
  const [percentile, setPercentile] = useState<number | null>(null)
  // Ranks the finished flight among the day's players from the publisher's curve, for the share text's "Top N%".
  const done = Boolean(finalReplay)
  useEffect(() => {
    if (!done) return
    let live = true
    fetch('/api/daily/plain/curve?d=' + puzzle.date)
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => live && c && setPercentile(plainPercentile(c, totalAltitude)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [done, puzzle.date, totalAltitude])
  const share = finalReplay
    ? plainShareText(
        puzzle,
        finalReplay,
        totalAltitude,
        storedStreak(PLAIN_RUN_PREFIX, dailyDay, (raw) => restoreRaw(raw).length === PLAIN_ROUNDS),
        percentile,
      )
    : ''
  const sortedCandidates = activeRound ? [...activeRound.candidates].sort((a, b) => a.name.localeCompare(b.name)) : []

  const onHome = !started && moves.length === 0

  return (
    <section className="plain-board" data-testid="plain-play">
      <div className="plain-inner">
        {onHome ? (
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#101622] px-5 pt-6 pb-8">
              <svg viewBox="0 0 360 110" className="mb-3 block h-auto w-full" aria-hidden="true">
                <rect x="0" y="72" width="360" height="38" fill="#0b0d12" opacity="0.7" />
                <line x1="0" y1="74" x2="360" y2="74" stroke="rgba(255,255,255,0.22)" strokeDasharray="6 6" strokeWidth="2" />
                <line x1="0" y1="84" x2="360" y2="84" stroke="rgba(255,255,255,0.14)" strokeDasharray="3 5" strokeWidth="1.5" />
                <g transform="translate(110 46)">
                  <path d="M0 16 L44 12 L68 16 L46 20 Z" fill="#f3f5f8" />
                  <path d="M4 16 L-4 2 L8 2 L16 14 Z" fill="#d8ff2e" />
                </g>
              </svg>
              <p className="text-xs font-bold tracking-[0.16em] text-[#9aa3b2] uppercase">
                PLAIN #{puzzle.editionId} · {puzzle.date}
              </p>
              <h2 className="mt-2 text-3xl leading-tight font-extrabold tracking-tight text-white sm:text-4xl">
                Get as close as you can<span className="text-[#d8ff2e]">.</span>
              </h2>
              <p className="mt-2 max-w-md text-sm text-[#9aa3b2]">
                7 targets a day. Name the closest thing you know, and every good answer climbs your plane.
              </p>
              <button
                type="button"
                onClick={() => setStarted(true)}
                data-hotkey="Enter Space"
                className="plain-cta mt-5 w-full flex-col gap-0 py-3"
              >
                <span className="text-base font-extrabold">Play</span>
                <span className="text-xs font-medium opacity-75">7 rounds · about 3 min</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className={`${card} space-y-3`}>
              <div className="flex items-center justify-between gap-3 text-sm font-semibold">
                <span className="text-[#9aa3b2]">#{puzzle.editionId}</span>
                <div className="flex flex-1 items-center gap-1" aria-hidden="true">
                  {Array.from({ length: PLAIN_ROUNDS }, (_, i) => (
                    <span
                      key={i}
                      className={`h-1 flex-1 rounded-full ${
                        i < moves.length ? 'bg-[#d8ff2e]' : i === activeIndex ? 'bg-white' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </div>
                <span className="tabular-nums" data-testid={playing ? undefined : 'plain-result'}>
                  ✈️ {totalAltitude.toLocaleString()} m
                </span>
              </div>
              <FlightChart roundScores={roundScores} altitudes={altitudes} />
            </div>

      {playing && activeRound && activeRaw && (
        <div className={`${card} space-y-3`}>
          <div className="flex flex-wrap items-center gap-2">
            {activeRound.golden && (
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                Golden Round ×2
              </span>
            )}
            {activeRound.finale && (
              <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-xs font-bold text-sky-700 dark:text-sky-300">
                Finale
              </span>
            )}
            {activeRound.yearMode && (
              <span className="rounded-full border border-[var(--ink-border)] px-2.5 py-0.5 text-xs text-[var(--ink-muted)]">
                Guess the Year
              </span>
            )}
          </div>

          <h2 className="text-base leading-snug font-bold sm:text-lg">{activeRound.prompt}</h2>

          {(activeRaw.images ?? []).some((img) => typeof img?.src === 'string' && img.src.length > 0) && (
            <div className="grid gap-2 sm:grid-cols-2">
              {(activeRaw.images ?? [])
                .filter(
                  (img): img is { src: string; alt?: string | null } =>
                    typeof img?.src === 'string' && img.src.length > 0,
                )
                .map((img, i) => (
                  // Publisher round images come from external URLs outside Next image domain config.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={i}
                    src={img.src}
                    alt={img.alt ?? ''}
                    referrerPolicy="no-referrer"
                    className="max-h-48 w-full rounded-lg border border-[var(--ink-border)] object-cover"
                  />
                ))}
            </div>
          )}

          {!revealed ? (
            <div className="space-y-3">
              {sortedCandidates.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {sortedCandidates.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => submitGuess(c.name)}
                      className="min-h-10 rounded-full border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3.5 py-1.5 text-sm font-medium hover:border-[var(--game-color)]"
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  submitGuess(draft)
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    activeRound.yearMode ? 'Enter a year (e.g. 1969)' : 'Enter a number (e.g. 42, $500, 3.5M)'
                  }
                  autoComplete="off"
                  className="min-h-11 min-w-44 flex-1 rounded-xl border border-white/25 bg-[#0b0d12] px-3.5 text-base text-white placeholder:text-[#9aa3b2]"
                />
                <button type="submit" className={button}>
                  ↵
                </button>
                <button
                  type="button"
                  onClick={() => submitGuess(null)}
                  className="min-h-11 rounded-xl border border-white/15 px-4 py-2 text-sm text-[#9aa3b2] hover:text-white"
                >
                  Skip
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-white/15 bg-[#0b0d12]/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`rounded-full px-3 py-0.5 text-xs font-bold ${TIER_STYLE[roundScores[activeIndex]!.tier].badge}`}
                >
                  {roundScores[activeIndex]!.tier}
                </span>
                <span className="font-bold tabular-nums">
                  +{roundScores[activeIndex]!.points} pts
                  {activeRound.golden ? ' (×2)' : ''}
                </span>
              </div>
              <p className="text-xs whitespace-pre-line text-[var(--ink-muted)]">{activeRound.reveal}</p>
              <div className="flex justify-center pt-1">
                <button type="button" className={button} data-hotkey="Enter Space" onClick={() => setRevealRound(null)}>
                  {activeIndex + 1 < PLAIN_ROUNDS ? 'Next round' : 'See result'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!playing && finalReplay && (
        <div className={`${card} space-y-3 text-center`}>
          <h3 className="text-2xl font-bold tabular-nums">
            {finalReplay.score} / {PLAIN_MAX_POINTS}
          </h3>
          <p className="text-sm text-[var(--ink-muted)]">
            {finalReplay.dialedCount} Dialed · {totalAltitude.toLocaleString()} m altitude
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

      {moves.length > 0 && (
        <ol className={`${card} space-y-2 text-sm`}>
          {moves.map((guess, i) => {
            const res = roundScores[i]!
            const round = puzzle.parsedRounds[i]!
            return (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 flex-1 truncate">
                  <span aria-hidden="true">{TIER_STYLE[res.tier].emoji}</span>{' '}
                  <strong>{guess === null ? 'Skipped' : String(guess)}</strong>{' '}
                  <span className="text-[var(--ink-muted)]">· {round.prompt}</span>
                </span>
                <span className="shrink-0 text-[var(--ink-muted)] tabular-nums">{res.points} pts</span>
              </li>
            )
          })}
        </ol>
      )}
          </>
        )}
      </div>
    </section>
  )
}
