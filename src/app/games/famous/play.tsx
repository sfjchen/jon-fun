'use client'

/**
 * Who’s More Famous? player: five ordered head-to-head comparisons from a dated sheet. Each round pairs the current
 * topic against the next challenger; picking one reveals both totals with a counter, plots the hidden five-year trend
 * series on a shared scale, and advances until the five-round chain is complete.
 */

import { useEffect, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { FamousPuzzle } from '@/lib/daily/famous'
import {
  FAMOUS_ROUNDS,
  famousRunKey,
  famousShareText,
  famousTrendPath,
  famousWinner,
  type FamousTopic,
} from '@/lib/famous'
import { logResult } from '@/lib/results'
import './famous.css'

const CHART_W = 240
const CHART_H = 84
const REVEAL_MS = 550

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

function topicHash(name: string): number {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return h
}

/**
 * Renders a topic photo with its credit line, falling back to an original SVG illustration when unavailable.
 */
function TopicPhoto({ topic }: { topic: FamousTopic }) {
  const [failed, setFailed] = useState(false)
  const h = topicHash(topic.name)
  const [c1, c2, c3] = TOPIC_PALETTES[h % TOPIC_PALETTES.length]!
  const gradId = `famous-art-${h}`
  const peakX = 48 + (h % 64)
  return (
    <div className="space-y-1">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)]">
        {!failed && topic.image.src ? (
          // Publisher topic images come from external URLs outside Next image domain config.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={topic.image.src}
            alt={topic.name}
            loading="eager"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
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
      {(topic.image.credit || topic.image.license) && (
        <p className="truncate text-[11px] text-[var(--ink-muted)]">
          {[topic.image.credit, topic.image.license].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  )
}

/**
 * Plots one or two five-year weekly trend series on a shared vertical scale, animating the newly revealed curve.
 */
function famousVerdict(correct: number, total: number): string {
  const ratio = correct / Math.max(1, total)
  if (ratio >= 1) return 'Terminally online'
  if (ratio >= 0.6) return 'Suspiciously informed'
  if (ratio >= 0.3) return 'Aggressively average'
  if (correct >= 1) return 'Confidently wrong'
  return 'Worse than a coin flip'
}

function TrendChart({
  left,
  right,
  showLeft,
  showRight,
  animateRight,
}: {
  left: FamousTopic
  right: FamousTopic
  showLeft: boolean
  showRight: boolean
  animateRight: boolean
}) {
  const maxVal = Math.max(1, ...left.weekly, ...right.weekly)
  const leftPath = famousTrendPath(left.weekly, maxVal, CHART_W, CHART_H)
  const rightPath = famousTrendPath(right.weekly, maxVal, CHART_W, CHART_H)
  const years = ['2022', '2023', '2024', '2025', '2026']
  return (
    <div className="space-y-1">
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="h-24 w-full bg-transparent"
        role="img"
        aria-label={
          showRight
            ? `Trend comparison between ${left.name} and ${right.name}`
            : `Trend curve for ${showLeft ? left.name : 'neither topic'} before reveal`
        }
      >
        <line
          x1="6"
          y1={CHART_H * 0.25}
          x2={CHART_W - 6}
          y2={CHART_H * 0.25}
          stroke="var(--ink-border)"
          strokeOpacity="0.45"
        />
        <line
          x1="6"
          y1={CHART_H * 0.5}
          x2={CHART_W - 6}
          y2={CHART_H * 0.5}
          stroke="var(--ink-border)"
          strokeDasharray="3 3"
        />
        <line
          x1="6"
          y1={CHART_H * 0.75}
          x2={CHART_W - 6}
          y2={CHART_H * 0.75}
          stroke="var(--ink-border)"
          strokeOpacity="0.45"
        />
        {showLeft && (
          <>
            <path d={areaPath(leftPath, CHART_W, CHART_H)} fill="var(--pen-a)" fillOpacity="0.1" />
            <path
              d={leftPath}
              fill="none"
              stroke="var(--pen-a)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
        {showRight && (
          <>
            <path d={areaPath(rightPath, CHART_W, CHART_H)} fill="var(--pen-b)" fillOpacity="0.1" />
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
      <div className="flex justify-between px-1 text-[10px] text-[var(--ink-muted)] tabular-nums">
        {years.map((y) => (
          <span key={y}>{y}</span>
        ))}
      </div>
      <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
        <span className="flex items-center gap-1.5 truncate">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#1a73e8]" />
          <span className="truncate">{left.name}</span>
        </span>
        <span className="text-[10px] opacity-70">5-yr weekly interest</span>
        <span className="flex items-center gap-1.5 truncate">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#ea4335]" />
          <span className="truncate">{showRight ? right.name : '?'}</span>
        </span>
      </div>
    </div>
  )
}

/**
 * Plays a five-round Who’s More Famous? sheet and syncs the finished score.
 */
export default function FamousPlay({ puzzle, dailyDay }: { puzzle: FamousPuzzle; dailyDay: string }) {
  const key = famousRunKey(dailyDay)
  const [moves, setMoves] = useState<string[] | null>(null)
  const [started, setStarted] = useState(false)
  const [revealRound, setRevealRound] = useState<number | null>(null)
  const [revealProgress, setRevealProgress] = useState(1)
  const [helpOpen, setHelpOpen] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function restore() {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
        const valid =
          Array.isArray(value) &&
          value.length <= FAMOUS_ROUNDS &&
          value.every(
            (id, i) => typeof id === 'string' && (id === puzzle.chain[i]?.id || id === puzzle.chain[i + 1]?.id),
          )
        setMoves(valid ? (value as string[]) : [])
      } catch {
        setMoves([])
      }
      setRevealRound(null)
    }
    restore()
    window.addEventListener('storage', restore)
    return () => window.removeEventListener('storage', restore)
  }, [key, puzzle])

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

  if (!moves) return <p>Loading sheet…</p>

  const activeIndex = revealRound !== null ? revealRound : moves.length
  const playing = activeIndex < FAMOUS_ROUNDS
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
  const card = 'famous-card'
  const button = 'famous-cta'

  /** Records one comparison pick, reveals the outcome, and logs the final score on round 5. */
  function choose(pickId: string) {
    if (!moves || revealed || moves.length >= FAMOUS_ROUNDS) return
    const round = moves.length
    const next = [...moves, pickId]
    if (next.length === FAMOUS_ROUNDS) {
      const finalScore = next.reduce(
        (sum, id, i) => sum + (id === famousWinner(puzzle.chain[i]!, puzzle.chain[i + 1]!).id ? 1 : 0),
        0,
      )
      logResult('famous', finalScore, FAMOUS_ROUNDS, dailyDay, {
        moves: next,
        solved: finalScore === FAMOUS_ROUNDS,
        sourceDate: puzzle.date,
        puzzleId: String(puzzle.editionId),
        max: FAMOUS_ROUNDS,
      })
    }
    setMoves(next)
    setRevealProgress(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0)
    setRevealRound(round)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  const displayTotal = (topic: FamousTopic, visibleBefore: boolean) => {
    if (visibleBefore) return topic.total.toLocaleString('en-US')
    if (!revealed) return '?'
    return Math.round(topic.total * revealProgress).toLocaleString('en-US')
  }

  const emojiStrip = moves
    .map((pick, i) => (pick === famousWinner(puzzle.chain[i]!, puzzle.chain[i + 1]!).id ? '🟩' : '🟥'))
    .join('')

  return (
    <section className="famous-board" data-testid="famous-play">
      <div className={`${card} flex items-center justify-between gap-2 py-3 font-semibold`}>
        <p>{playing ? `${activeIndex + 1}/${FAMOUS_ROUNDS}` : 'Finished'}</p>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {Array.from({ length: FAMOUS_ROUNDS }, (_, i) => {
            const pick = moves[i]
            if (!pick) {
              return (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full ${
                    playing && i === activeIndex ? 'bg-[#1a73e8]' : 'bg-[var(--ink-border)]'
                  }`}
                />
              )
            }
            const hit = pick === famousWinner(puzzle.chain[i]!, puzzle.chain[i + 1]!).id
            return <span key={i} className={`h-2.5 w-2.5 rounded-full ${hit ? 'bg-[#34a853]' : 'bg-[#ea4335]'}`} />
          })}
        </div>
        <div className="flex items-center gap-2">
          <p className="tabular-nums" data-testid={playing ? undefined : 'famous-result'}>
            {correctCount}/{FAMOUS_ROUNDS}
          </p>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play Who's More Famous"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--ink-border)] text-xs font-bold text-[var(--ink-muted)] hover:border-[#1a73e8] hover:text-[#1a73e8]"
          >
            ?
          </button>
        </div>
      </div>

      {!started && moves.length === 0 && (
        <div className={`${card} space-y-3 py-6 text-center`}>
          <p className="text-xs font-bold tracking-wider text-[#1a73e8] uppercase">
            Who&apos;s More Famous? · #{puzzle.editionId}
          </p>
          <h2 className="text-2xl font-bold">5 search-trend comparisons</h2>
          <p className="mx-auto max-w-sm text-sm text-[var(--ink-muted)]">
            Pick the topic with higher Google Trends interest over the last 5 years. The winner stays on as the next
            comparison.
          </p>
          <button
            type="button"
            onClick={() => setStarted(true)}
            data-hotkey="Enter Space"
            className="min-h-11 cursor-pointer rounded-full bg-[#1a73e8] px-6 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Start game
          </button>
        </div>
      )}

      {(started || moves.length > 0) && playing && left && right && (
        <div className={`${card} space-y-3`}>
          <p className="text-center text-base font-bold sm:text-lg">
            {revealed ? (
              pickedId === winner?.id ? (
                `Correct · ${winner?.name} is more famous.`
              ) : (
                `Missed · ${winner?.name} is more famous.`
              )
            ) : (
              <>
                Who’s more famous, <span className="text-[var(--pen-a)]">{left.name}</span> or{' '}
                <span className="text-[var(--pen-b)]">{right.name}</span>?
              </>
            )}
          </p>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4" data-arrows="grab">
            {[
              { topic: left, side: 'left', hotkey: '1 ArrowLeft', visibleBefore: true },
              { topic: right, side: 'right', hotkey: '2 ArrowRight', visibleBefore: false },
            ].map(({ topic, side, hotkey, visibleBefore }) => {
              const isPicked = pickedId === topic.id
              const isWinner = revealed && winner?.id === topic.id
              const stateClass = !revealed
                ? side === 'left'
                  ? ' famous-topic-btn--left'
                  : ' famous-topic-btn--right'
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
                  className={`famous-topic-btn${stateClass}`}
                >
                  <TopicPhoto topic={topic} />
                  <div className="space-y-1">
                    <h2 className="text-base leading-snug font-bold sm:text-lg">{topic.name}</h2>
                    <span
                      className={`famous-counter-pill${visibleBefore || revealed ? '' : ' famous-counter-pill--hidden'}`}
                    >
                      {displayTotal(topic, visibleBefore)}
                    </span>
                    <span className="block text-[11px] text-[var(--ink-muted)]">searches</span>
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
          />

          {revealed && (
            <div className="flex justify-center pt-1">
              <button type="button" className={button} data-hotkey="Enter Space" onClick={() => setRevealRound(null)}>
                {activeIndex + 1 < FAMOUS_ROUNDS ? 'Next comparison' : 'See result'}
              </button>
            </div>
          )}
        </div>
      )}

      {!playing && (
        <div className={`${card} space-y-3 text-center`}>
          <p className="text-xs font-semibold tracking-wide text-[var(--ink-muted)] uppercase">
            Sheet #{puzzle.editionId}
          </p>
          <h2 className="text-2xl font-bold tabular-nums">
            {correctCount} of {FAMOUS_ROUNDS}
          </h2>
          <p className="text-sm font-semibold text-[var(--pen-a)]">{famousVerdict(correctCount, FAMOUS_ROUNDS)}</p>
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
            className={`mx-auto block w-full max-w-xs rounded-lg border border-[var(--ink-border)] px-3 py-2 transition-colors ${
              copiedFlash ? 'bg-[#1a73e8]/15' : 'bg-[var(--ink-bg)] hover:bg-[var(--ink-bg)]/70'
            }`}
          >
            <p className="text-xl tracking-widest">{emojiStrip}</p>
            <p className="mt-1 text-[11px] font-medium text-[#1a73e8]">
              {copiedFlash ? 'Copied!' : 'Tap to copy results'}
            </p>
          </button>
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

      {moves.length > 0 && (
        <ol className={`${card} space-y-2 text-sm`}>
          {moves.map((pick, i) => {
            const a = puzzle.chain[i]!
            const b = puzzle.chain[i + 1]!
            const win = famousWinner(a, b)
            const hit = pick === win.id
            return (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span>
                  <span aria-hidden="true">{hit ? '🟩' : '🟥'}</span> <strong>{a.name}</strong>{' '}
                  <span className="text-[var(--ink-muted)]">vs</span> <strong>{b.name}</strong>
                </span>
                <span className="text-[var(--ink-muted)] tabular-nums">
                  {a.total.toLocaleString('en-US')} – {b.total.toLocaleString('en-US')}
                </span>
              </li>
            )
          })}
        </ol>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play Who's More Famous"
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">How to Play</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="rounded-md px-2 py-1 text-sm font-semibold text-[var(--ink-muted)] hover:bg-[var(--ink-bg)]"
              >
                ✕
              </button>
            </div>
            <p className="text-sm">
              Pick which of the two topics had higher worldwide Google search interest over the last 5 years.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--ink-muted)]">
              <li>
                The <b className="text-[#1a73e8]">blue curve</b> shows the first topic’s 5-year weekly interest.
              </li>
              <li>
                Picking a card reveals the <b className="text-[#ea4335]">red curve</b> and counts up the hidden total.
              </li>
              <li>A daily sheet has 5 comparisons; use keys 1 / 2 or Left / Right arrows to pick.</li>
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
