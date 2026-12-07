'use client'

/**
 * Who’s More Famous? player: opens on the original's home card ("Play today's game") when unstarted, then plays
 * ordered head-to-head comparisons from a dated sheet. Each round pairs the current topic against the next
 * challenger; picking one reveals both totals with a counter, plots the hidden five-year trend series on a shared
 * scale, and advances until the chain is complete.
 */

import { useEffect, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { FamousPuzzle } from '@/lib/daily/famous'
import {
  famousOutcome,
  famousRunKey,
  famousShareText,
  famousTrendPath,
  famousWinner,
  type FamousTopic,
} from '@/lib/famous'
import { logResult } from '@/lib/results'
import * as sfx from './sfx'
import './famous.css'

const CHART_W = 560
const CHART_H = 190
const REVEAL_MS = 550
const CATEGORIES = [
  ['Actors', 'actors'],
  ['Animals', 'animals'],
  ['Food', 'food'],
  ['Music', 'music'],
  ['Places', 'places'],
  ['Sports', 'sport'],
] as const

/** Closes an SVG polyline path down to the chart baseline for translucent area fills. */
function areaPath(linePath: string, width: number, height: number): string {
  return linePath ? `${linePath} L ${width - 6} ${height - 6} L 6 ${height - 6} Z` : ''
}

const TOPIC_PALETTES = [
  ['#1a73e8', '#0d47a1', '#64b5f6'],
  ['#0f9d58', '#065f46', '#6ee7b7'],
  ['#e37400', '#9a3412', '#fdba74'],
  ['#9334e6', '#581c87', '#d8b4fe'],
  ['#d93025', '#7f1d1d', '#fca5a5'],
  ['#00838f', '#134e4a', '#5eead4'],
] as const

/** Hashes a topic name into a deterministic palette index. */
function topicHash(name: string): number {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return h
}

/**
 * Renders a topic photo with its border accent, falling back to an original SVG illustration when unavailable.
 */
function TopicPhoto({ topic, side }: { topic: FamousTopic; side: 'left' | 'right' }) {
  const [failed, setFailed] = useState(false)
  const contain = /\.png(?:$|\?)/i.test(topic.image.src ?? '')
  const h = topicHash(topic.name)
  const [c1, c2, c3] = TOPIC_PALETTES[h % TOPIC_PALETTES.length]!
  const gradId = `famous-art-${h}`
  const peakX = 48 + (h % 64)
  return (
    <div
      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 sm:h-20 sm:w-20 ${contain ? 'bg-[#f1f3f4] p-1' : 'bg-[var(--ink-bg)]'}`}
      style={{ borderColor: side === 'left' ? 'var(--pen-a)' : 'var(--pen-b)' }}
    >
      {!failed && topic.image.src ? (
        // Publisher topic images come from external URLs outside Next image domain config.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={topic.image.src}
          alt={topic.name}
          loading="eager"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`h-full w-full ${contain ? 'object-contain' : 'object-cover'}`}
        />
      ) : (
        <svg viewBox="0 0 160 120" className="h-full w-full" role="img" aria-label={topic.name}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={c1} />
              <stop offset="100%" stopColor={c2} />
            </linearGradient>
          </defs>
          <rect width="160" height="120" fill={`url(#${gradId})`} />
          <circle cx={118 - (h % 40)} cy={32 + (h % 18)} r="16" fill={c3} opacity="0.28" />
          <path d={`M0 120 L0 86 Q${peakX} 56 160 88 L160 120 Z`} fill="#000000" opacity="0.22" />
          <path d="M0 120 L0 98 Q96 82 160 100 L160 120 Z" fill="#000000" opacity="0.22" />
          <text
            x="80"
            y="68"
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#ffffff"
            fontSize="36"
            fontWeight="800"
            opacity="0.92"
          >
            {topic.name.slice(0, 1).toUpperCase()}
          </text>
        </svg>
      )}
    </div>
  )
}

/** Formats large search counts compactly (e.g. 1.7B, 12.3M, 45K) matching whosmorefamous.com. */
function formatSearchCount(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1e4) return `${Math.round(n / 1e3)}K`
  return n.toLocaleString('en-US')
}

/** Returns the end-screen rank label for a completed sheet. */
function famousVerdict(correct: number, total: number): string {
  const ratio = correct / Math.max(1, total)
  if (ratio >= 1) return 'Terminally online'
  if (ratio >= 0.6) return 'Suspiciously informed'
  if (ratio >= 0.3) return 'Aggressively average'
  if (correct >= 1) return 'Confidently wrong'
  return 'Worse than a coin flip'
}

/**
 * Plots one or two five-year weekly trend series on a shared vertical scale, animating the newly revealed curve.
 */
function TrendChart({
  left,
  right,
  showLeft,
  showRight,
  animateRight,
  roundKey,
}: {
  left: FamousTopic
  right: FamousTopic
  showLeft: boolean
  showRight: boolean
  animateRight: boolean
  roundKey: number
}) {
  const maxVal = Math.max(1, ...left.weekly, ...right.weekly)
  const leftPath = famousTrendPath(left.weekly, maxVal, CHART_W, CHART_H)
  const rightPath = famousTrendPath(right.weekly, maxVal, CHART_W, CHART_H)
  const years = ['2022', '2023', '2024', '2025', '2026']
  return (
    <div className="space-y-1">
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="h-auto w-full bg-transparent"
        role="img"
        aria-label={
          showRight
            ? `Trend comparison between ${left.name} and ${right.name}`
            : `Trend curve for ${showLeft ? left.name : 'neither topic'} before reveal`
        }
      >
        {[0.15, 0.4, 0.65, 0.9].map((f) => (
          <line
            key={f}
            x1="6"
            y1={CHART_H * f}
            x2={CHART_W - 6}
            y2={CHART_H * f}
            stroke="var(--line)"
            strokeOpacity="0.6"
          />
        ))}
        {showLeft && (
          <>
            <path d={areaPath(leftPath, CHART_W, CHART_H)} fill="var(--pen-a)" fillOpacity="0.12" />
            <path
              key={`left-${roundKey}`}
              d={leftPath}
              fill="none"
              stroke="var(--pen-a)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              className="famous-curve-reveal"
            />
          </>
        )}
        {showRight && (
          <>
            <path d={areaPath(rightPath, CHART_W, CHART_H)} fill="var(--pen-b)" fillOpacity="0.12" />
            <path
              d={rightPath}
              fill="none"
              stroke="var(--pen-b)"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              className={animateRight ? 'famous-curve-reveal' : undefined}
            />
          </>
        )}
      </svg>
      <div className="flex justify-between px-2 text-[11px] text-[var(--ink-soft)] tabular-nums">
        {years.map((y) => (
          <span key={y}>{y}</span>
        ))}
      </div>
    </div>
  )
}

/**
 * Plays a Who’s More Famous? sheet and syncs the finished score.
 */
export default function FamousPlay({ puzzle, dailyDay }: { puzzle: FamousPuzzle; dailyDay: string }) {
  const key = famousRunKey(dailyDay)
  const rounds = puzzle.chain.length - 1
  const pendingKey = 'pending-result:' + key
  const pending = useRef(false)
  const [moves, setMoves] = useState<string[] | null>(null)
  const [started, setStarted] = useState(false)
  const [revealRound, setRevealRound] = useState<number | null>(null)
  const [revealProgress, setRevealProgress] = useState(1)
  const [helpOpen, setHelpOpen] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [notice, setNotice] = useState('')
  const [sound, setSound] = useState(sfx.famousSoundSetting)
  const heard = useRef<{ round: number; early: boolean } | null>(null)

  useEffect(() => {
    function restore() {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
        const valid =
          Array.isArray(value) &&
          value.length <= rounds &&
          value.every(
            (id, i) => typeof id === 'string' && (id === puzzle.chain[i]?.id || id === puzzle.chain[i + 1]?.id),
          )
        const restored = valid ? (value as string[]) : []
        setMoves(restored)
        if (restored.length > 0) setStarted(true)
      } catch {
        setMoves([])
      }
      setRevealRound(null)
    }
    restore()
    window.addEventListener('storage', restore)
    return () => window.removeEventListener('storage', restore)
  }, [key, puzzle, rounds])

  // Counts up the hidden total over REVEAL_MS when a round is revealed, unless reduced motion is preferred.
  useEffect(() => {
    if (revealRound === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / REVEAL_MS)
      setRevealProgress(1 - Math.pow(1 - t, 3))
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [revealRound])

  // Plays the verdict once per reveal as the count-up passes the visible total (or ends), then a thud if it came early.
  useEffect(() => {
    if (revealRound === null || !moves?.[revealRound]) return
    const a = puzzle.chain[revealRound]!,
      b = puzzle.chain[revealRound + 1]!
    const end = revealProgress >= 1,
      pass = b.total > a.total && revealProgress * b.total >= a.total
    if (heard.current?.round !== revealRound) {
      if (!end && !pass) return
      heard.current = { round: revealRound, early: !end }
      if (moves[revealRound] === famousWinner(a, b).id) {
        let run = 0
        while (
          run <= revealRound &&
          moves[revealRound - run] ===
            famousWinner(puzzle.chain[revealRound - run]!, puzzle.chain[revealRound - run + 1]!).id
        )
          run++
        sfx.right(run)
      } else sfx.wrong()
    }
    if (end && heard.current.early) {
      heard.current.early = false
      sfx.thud()
    }
  }, [revealProgress, revealRound, moves, puzzle])

  const finishedScore = moves ? famousOutcome(puzzle, moves, revealRound !== null) : null
  useEffect(() => {
    if (!moves || finishedScore === null) return
    try {
      if (!pending.current && localStorage.getItem(pendingKey) !== '1') return
    } catch {
      if (!pending.current) return
    }
    logResult('famous', finishedScore, rounds, dailyDay, {
      moves,
      solved: finishedScore === rounds,
      sourceDate: puzzle.date,
      puzzleId: String(puzzle.editionId),
      max: rounds,
    })
    pending.current = false
    try {
      localStorage.removeItem(pendingKey)
    } catch {}
  }, [dailyDay, finishedScore, moves, pendingKey, puzzle.date, puzzle.editionId, rounds])

  if (!moves) return <p>Loading sheet…</p>

  const activeIndex = revealRound !== null ? revealRound : moves.length
  const playing = activeIndex < rounds
  const onHome = !started && moves.length === 0
  const left = playing ? puzzle.chain[activeIndex]! : null
  const right = playing ? puzzle.chain[activeIndex + 1]! : null
  const pickedId = revealRound !== null ? moves[revealRound] : undefined
  const revealed = revealRound !== null && left !== null && right !== null
  const winner = left && right ? famousWinner(left, right) : null

  const correctCount = moves.reduce(
    (sum, pick, i) => sum + (pick === famousWinner(puzzle.chain[i]!, puzzle.chain[i + 1]!).id ? 1 : 0),
    0,
  )
  const share = famousShareText(puzzle, moves)
  const dayNum = Number(puzzle.date.slice(-2)) || 1

  /** Records one comparison pick and reveals the outcome. */
  function choose(pickId: string) {
    if (!moves || revealed || moves.length >= rounds) return
    const round = moves.length
    sfx.tick()
    const next = [...moves, pickId]
    pending.current = next.length === rounds
    setMoves(next)
    setRevealProgress(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0)
    setRevealRound(round)
    try {
      if (pending.current) localStorage.setItem(pendingKey, '1')
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  const displayTotal = (topic: FamousTopic, visibleBefore: boolean) => {
    if (visibleBefore) return formatSearchCount(topic.total)
    if (!revealed) return '88.8M'
    return formatSearchCount(Math.round(topic.total * revealProgress))
  }

  const emojiStrip = moves
    .map((pick, i) => (pick === famousWinner(puzzle.chain[i]!, puzzle.chain[i + 1]!).id ? '🟩' : '🟥'))
    .join('')

  return (
    <section className="famous-board" data-testid="famous-play">
      <div className="famous-inner">
        {onHome ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-[var(--ink-soft)] uppercase">
                <svg width="16" height="12" viewBox="0 0 16 12" fill="none" aria-hidden="true">
                  <path
                    d="M1 10 L5.5 5.5 L9 8 L15 2"
                    stroke="var(--pen-a)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M11.5 2 H15 V5.5"
                    stroke="var(--pen-b)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                SHEET N°{puzzle.editionId}
              </span>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                aria-label="How to play Who's More Famous"
                className="famous-icon-btn"
              >
                ?
              </button>
            </div>
            <h2 className="famous-hero-title mb-2">
              Who&apos;s <span className="text-[var(--pen-a)]">more</span> famous
              <span className="text-[var(--pen-b)]">?</span>
            </h2>
            <p className="text-base leading-snug text-[var(--ink-soft)]">
              Which was <span className="famous-highlight">Googled more</span> worldwide over the past 5 years?
            </p>
            <button
              type="button"
              onClick={() => {
                sfx.tick()
                setStarted(true)
              }}
              className="famous-play-card"
              data-hotkey="Enter Space"
            >
              <div className="space-y-1">
                <p className="text-xl font-extrabold text-[var(--ink)] sm:text-2xl">Play today&apos;s game</p>
                <p className="text-xs leading-relaxed text-[var(--ink-soft)] sm:text-sm">
                  {rounds} rounds, about two minutes, one new game a day.
                </p>
              </div>
              <div className="famous-calendar-tile" aria-hidden="true">
                <span className="famous-calendar-tile__top" />
                <span className="famous-calendar-tile__day">{dayNum}</span>
              </div>
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              {playing && moves.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setStarted(false)}
                  aria-label="Back to home"
                  className="famous-icon-btn"
                >
                  ←
                </button>
              ) : (
                <div className="w-[38px]" />
              )}
              <div className="famous-pill">
                <span className="tabular-nums">
                  {playing ? (
                    <>
                      <span className="font-bold">{activeIndex + 1}</span>
                      <span className="text-[var(--ink-soft)]">/{rounds}</span>
                    </>
                  ) : (
                    <span className="font-bold">Done</span>
                  )}
                </span>
                <div className="flex items-center gap-1" aria-hidden="true">
                  {Array.from({ length: rounds }, (_, i) => {
                    const pick = moves[i]
                    const dot = !pick
                      ? playing && i === activeIndex
                        ? 'bg-[var(--pen-a)]'
                        : 'bg-[var(--line)]'
                      : pick === famousWinner(puzzle.chain[i]!, puzzle.chain[i + 1]!).id
                        ? 'bg-[var(--green)]'
                        : 'bg-[var(--pen-b)]'
                    return (
                      <span key={i} className="inline-flex items-center gap-1">
                        {i > 0 && <span className="famous-dot-line" />}
                        <span className={`h-2 w-2 rounded-full ${dot}`} />
                      </span>
                    )
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={sound}
                  aria-label="Sound"
                  className="famous-icon-btn"
                  onClick={() => {
                    sfx.setFamousSound(!sound)
                    setSound(!sound)
                    if (!sound) sfx.tick()
                  }}
                >
                  <svg
                    width="18"
                    height="15"
                    viewBox="0 0 24 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 7.5 L 7 7.5 L 12 3 L 12 17 L 7 12.5 L 3 12.5 Z" />
                    {sound ? (
                      <path d="M15.5 6.5 C 17.5 8.5, 17.5 11.5, 15.5 13.5 M 18 4 C 21.5 7.5, 21.5 12.5, 18 16" />
                    ) : (
                      <path d="M16 7 L 21 13 M 21 7 L 16 13" />
                    )}
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  aria-label="How to play Who's More Famous"
                  className="famous-icon-btn"
                >
                  ?
                </button>
              </div>
            </div>

            {playing && left && right && (
              <div className="space-y-4 pt-1">
                <p className="text-center text-xs font-semibold tracking-wide text-[var(--ink-soft)]">
                  whosmorefamous.com · Sheet #{puzzle.editionId}
                </p>
                <h2 className="text-center text-2xl leading-tight font-extrabold sm:text-[28px]">
                  {revealed ? (
                    pickedId === winner?.id ? (
                      `Correct · ${winner?.name} is more famous.`
                    ) : (
                      `Missed · ${winner?.name} is more famous.`
                    )
                  ) : (
                    <>
                      Who’s more famous,
                      <br />
                      <span className="text-[var(--pen-a)]">{left.name}</span>{' '}
                      <span className="text-[var(--ink-soft)]">or</span>{' '}
                      <span className="text-[var(--pen-b)]">{right.name}</span>?
                    </>
                  )}
                </h2>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-5" data-arrows="grab">
                  {[
                    { topic: left, side: 'left' as const, hotkey: '1 ArrowLeft', visibleBefore: true },
                    { topic: right, side: 'right' as const, hotkey: '2 ArrowRight', visibleBefore: false },
                  ].map(({ topic, side, hotkey, visibleBefore }) => {
                    const isPicked = pickedId === topic.id
                    const isWinner = revealed && winner?.id === topic.id
                    const stateClass = !revealed
                      ? ''
                      : isWinner
                        ? ' famous-topic-btn--winner'
                        : isPicked
                          ? ' famous-topic-btn--wrong'
                          : ' famous-topic-btn--dim'
                    return (
                      <button
                        key={`${activeIndex}-${side}`}
                        type="button"
                        disabled={revealed}
                        data-hotkey={revealed ? undefined : hotkey}
                        onClick={() => choose(topic.id)}
                        className={`famous-topic-btn${side === 'right' ? ' famous-topic-btn--right-layout' : ''}${stateClass}`}
                      >
                        <TopicPhoto topic={topic} side={side} />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm leading-tight font-bold break-words sm:text-base">{topic.name}</p>
                          <p
                            className={`text-base font-extrabold tabular-nums sm:text-lg ${
                              !visibleBefore && !revealed
                                ? 'famous-counter-pill famous-counter-pill--hidden'
                                : side === 'left'
                                  ? 'text-[var(--pen-a)]'
                                  : 'text-[var(--pen-b)]'
                            }`}
                          >
                            {displayTotal(topic, visibleBefore)}
                          </p>
                          <p className="text-[11px] text-[var(--ink-soft)]">searches</p>
                        </div>
                      </button>
                    )
                  })}
                </div>

                <TrendChart
                  left={left}
                  right={right}
                  showLeft
                  showRight={revealed}
                  animateRight={revealed}
                  roundKey={activeIndex}
                />

                {!revealed && (
                  <p className="text-center text-xs text-[var(--ink-soft)]">Tap the one Googled more, worldwide.</p>
                )}

                {revealed && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      className="famous-cta"
                      data-hotkey="Enter Space"
                      onClick={() => {
                        sfx.tick()
                        if (activeIndex + 1 >= rounds) sfx.result(correctCount, rounds)
                        setRevealRound(null)
                      }}
                    >
                      {activeIndex + 1 < rounds ? 'Next comparison' : 'See result'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {!playing && (
              <div className="famous-card space-y-3 text-center">
                <p className="text-xs font-semibold tracking-wide text-[var(--ink-soft)] uppercase">
                  Sheet #{puzzle.editionId}
                </p>
                <h2 className="text-3xl font-extrabold tabular-nums" data-testid="famous-result">
                  {correctCount}/{rounds}
                </h2>
                <p className="text-sm font-semibold text-[var(--pen-a)]">{famousVerdict(correctCount, rounds)}</p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(share)
                      setCopiedFlash(true)
                      setNotice('Result copied.')
                      setTimeout(() => setCopiedFlash(false), 1200)
                    } catch {
                      setNotice(share)
                    }
                  }}
                  className={`mx-auto block w-full max-w-xs rounded-lg border border-[var(--line)] px-3 py-2 transition-colors ${
                    copiedFlash ? 'bg-[#1a73e8]/15' : 'bg-[var(--paper)] hover:bg-[var(--paper)]/70'
                  }`}
                >
                  <p className="text-xl tracking-widest">{emojiStrip}</p>
                  <p className="mt-1 text-[11px] font-medium text-[var(--pen-a)]">
                    {copiedFlash ? 'Copied!' : 'Tap to copy results'}
                  </p>
                </button>
                <p className="text-sm text-[var(--ink-soft)]">
                  <SavedNote />
                </p>
                <button
                  type="button"
                  className="famous-cta"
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

            {!playing && moves.length > 0 && (
              <ol className="famous-card space-y-2 text-sm">
                {moves.map((pick, i) => {
                  const a = puzzle.chain[i]!
                  const b = puzzle.chain[i + 1]!
                  const win = famousWinner(a, b)
                  const hit = pick === win.id
                  return (
                    <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span>
                        <span aria-hidden="true">{hit ? '🟩' : '🟥'}</span> <strong>{a.name}</strong>{' '}
                        <span className="text-[var(--ink-soft)]">vs</span> <strong>{b.name}</strong>
                      </span>
                      <span className="text-[var(--ink-soft)] tabular-nums">
                        {a.total.toLocaleString('en-US')} – {b.total.toLocaleString('en-US')}
                      </span>
                    </li>
                  )
                })}
              </ol>
            )}
          </>
        )}

        <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-soft)]">
          {notice}
        </p>

        {(onHome || !playing) && (
          <footer className="famous-footer">
            <h2>More categories</h2>
            <ul className="flex flex-wrap gap-2">
              {CATEGORIES.map(([label, slug]) => (
                <li key={slug}>
                  <a className="famous-pill" href={`https://whosmorefamous.com/play/${slug}`}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
            <h2>How to play</h2>
            <p>In each round, pick the topic you think people searched for more worldwide over the past 5 years.</p>
          </footer>
        )}

        {helpOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setHelpOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="How to Play Who's More Famous"
              className="famous-card max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">How to Play</h2>
                <button
                  type="button"
                  onClick={() => setHelpOpen(false)}
                  aria-label="Close help"
                  className="rounded-md px-2 py-1 text-sm font-semibold text-[var(--ink-soft)] hover:bg-[var(--paper)]"
                >
                  ✕
                </button>
              </div>
              <p className="text-sm">
                Pick which of the two topics had higher worldwide Google search interest over the last 5 years.
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--ink-soft)]">
                <li>
                  The <b className="text-[var(--pen-a)]">blue curve</b> shows the first topic’s 5-year weekly interest.
                </li>
                <li>
                  Picking a card reveals the <b className="text-[var(--pen-b)]">red curve</b> and counts up the hidden
                  total.
                </li>
                <li>This daily sheet has {rounds} comparisons; use keys 1 / 2 or Left / Right arrows to pick.</li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
