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

const CHART_W = 240
const CHART_H = 84
const REVEAL_MS = 550

/**
 * Renders a topic photo with its credit line, falling back to an initial badge if the image is unavailable.
 */
function TopicPhoto({ topic }: { topic: FamousTopic }) {
  const [failed, setFailed] = useState(false)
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
          <div className="flex h-full w-full items-center justify-center text-3xl font-bold text-[var(--ink-muted)]">
            {topic.name.slice(0, 1).toUpperCase()}
          </div>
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
  return (
    <div className="space-y-1.5">
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="h-20 w-full rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)]"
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
          <path
            d={leftPath}
            fill="none"
            stroke="#1a73e8"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {showRight && (
          <path
            d={rightPath}
            fill="none"
            stroke="#ea4335"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            className={animateRight ? 'famous-curve-reveal' : undefined}
          />
        )}
      </svg>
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
  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'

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
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="famous-play">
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

      {playing && left && right && (
        <div className={`${card} space-y-3`}>
          <p className="text-center text-sm text-[var(--ink-muted)]">
            {revealed
              ? pickedId === winner?.id
                ? `Correct · ${winner?.name} is more famous.`
                : `Missed · ${winner?.name} is more famous.`
              : 'Which topic had higher Google Trends interest?'}
          </p>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4" data-arrows="grab">
            {[
              { topic: left, side: 'left', hotkey: '1 ArrowLeft', visibleBefore: activeIndex > 0 },
              { topic: right, side: 'right', hotkey: '2 ArrowRight', visibleBefore: false },
            ].map(({ topic, side, hotkey, visibleBefore }) => {
              const isPicked = pickedId === topic.id
              const isWinner = revealed && winner?.id === topic.id
              const borderClass = !revealed
                ? 'border-[var(--ink-border)] hover:border-[var(--game-color)]'
                : isWinner
                  ? 'border-emerald-600 ring-1 ring-emerald-600'
                  : isPicked
                    ? 'border-rose-600 ring-1 ring-rose-600'
                    : 'border-[var(--ink-border)] opacity-80'
              return (
                <button
                  key={`${activeIndex}-${side}`}
                  type="button"
                  disabled={revealed}
                  data-hotkey={revealed ? undefined : hotkey}
                  onClick={() => choose(topic.id)}
                  className={`flex min-h-11 flex-col justify-between gap-2 rounded-xl border bg-[var(--ink-bg)] p-2.5 text-left transition-colors sm:p-3 ${borderClass}`}
                >
                  <TopicPhoto topic={topic} />
                  <div className="space-y-1.5">
                    <h2 className="text-base leading-snug font-bold sm:text-lg">{topic.name}</h2>
                    <span
                      className={`inline-block rounded-md px-2.5 py-0.5 text-sm font-bold tabular-nums sm:text-base ${
                        visibleBefore || revealed
                          ? 'bg-[#202124] text-white dark:bg-[#2b2c30]'
                          : 'border border-[var(--ink-border)] bg-[var(--ink-paper)] text-[#ea4335]'
                      }`}
                    >
                      {displayTotal(topic, visibleBefore)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <TrendChart
            left={left}
            right={right}
            showLeft={activeIndex > 0 || revealed}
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
