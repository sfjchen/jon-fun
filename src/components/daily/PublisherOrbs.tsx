'use client'

/**
 * Plays the publisher's 4 Daily Orbs puzzles for a date. Every scoring attempt is kept, so a day whose orbs are all
 * final is sent to the boards and the server replays it for the score. A round then goes on for fun.
 */

import Link from 'next/link'
import { SavedNote } from '@/components/daily/ScoreSync'
import { useSearchParams } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import DayNav, { action } from '@/components/daily/DayNav'
import PublisherOrbsText, { orbsHintText, type HintAnswers } from '@/components/daily/PublisherOrbsText'
import { playableDay, shiftDay } from '@/lib/daily'
import { GAME_KEYS } from '@/lib/game-keys'
import { usePlayDay } from '@/lib/play-day'
import {
  answerText,
  ORB_COLORS,
  ORB_LIVES,
  ORBS_INPUT_LIMIT,
  ORBS_WIN,
  orbsAnswerName,
  orbsClueIds,
  orbsDayCounts,
  orbsDone,
  orbsOrbCount,
  orbsResultMoves,
  orbsScored,
  orbsSlotted,
  orbsTyped,
  playOrbs,
  PUBLISHER_ORBS_FIRST_DAY,
  PUBLISHER_ORBS_RANKED_FROM,
  replayOrbs,
  type OrbColor,
  type OrbsMove,
  type OrbsMoves,
  type OrbsRun,
  type PublisherOrbsEdition,
  type PublisherPuzzle,
} from '@/lib/publisher-orbs'
import { GAMES, getPlayer, logResult, markStarted } from '@/lib/results'
import { STATE_PULLED } from '@/lib/stateSync'
import './orbs-puzzles.css'

const path = '/games/orbs'
const ORB_HEX: Record<OrbColor, string> = {
  orange: '#ff8a00',
  green: '#4caf50',
  blue: '#42a5f5',
  purple: '#ab47bc',
}
const panel = 'rounded-[8px] border border-[var(--base-subtle)] bg-[var(--surface-raised)] p-3 sm:p-4'
/** Plays 1 attempt and tells whether the input mask refused it. */
type Check = (move: OrbsMove) => boolean | undefined
type Progress = OrbsRun

const editionHref = (day: string, color?: OrbColor) => path + '?d=' + day + (color ? '&puzzle=' + color : '')

function OrbSvg({
  color,
  filled = false,
  dashed = false,
  trophy = false,
}: {
  color: string
  filled?: boolean
  dashed?: boolean
  trophy?: boolean
}) {
  return (
    <svg className="orb-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="10.5"
        fill={filled ? color : 'var(--color-bg, #ffffff)'}
        stroke={color}
        strokeWidth="3"
        strokeDasharray={dashed ? '3 2.5' : undefined}
      />
      {trophy && (
        <g
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          transform="translate(12 12) scale(0.6) translate(-12 -12)"
        >
          <path d="M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978" />
          <path d="M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978" />
          <path d="M18 9h1.5a1 1 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z" />
          <path d="M6 9H4.5a1 1 0 0 1 0-5H6" />
        </g>
      )}
    </svg>
  )
}

function HeartSvg({ color, remaining }: { color: string; remaining: boolean }) {
  return (
    <svg className="heart-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <g transform="translate(12, 12) scale(0.6364, 0.6667) translate(0, -2.75)">
        <path
          d="M0,17 C 0,17 -0.047,16.06 -1.077,14.499 -2.209,12.784 -3.908,11.101 -6.567,8.816 -9.051,6.681 -11.885,4.414 -13.764,1.899 -15.678,-0.663 -16.458,-3.319 -15.738,-5.954 -15.034,-8.537 -12.96,-10.635 -10.392,-11.5 -7.777,-12.381 -5.187,-11.833 -3.249,-10.399 -1.302,-8.959 -0.438,-7 -0.144,-5.861 0.152,-4.713 -0.152,-4.713 0.144,-5.861 0.438,-7 1.302,-8.959 3.249,-10.399 5.187,-11.833 7.777,-12.381 10.392,-11.5 12.96,-10.635 15.034,-8.537 15.738,-5.954 16.458,-3.319 15.678,-0.663 13.764,1.899 11.885,4.414 9.051,6.681 6.567,8.816 3.908,11.101 2.209,12.784 1.077,14.499 0.047,16.06 0,17 0,17z"
          fill={remaining ? color : 'none'}
          stroke={remaining ? color : 'var(--orb-unwon-color, #b0b0b0)'}
          strokeWidth="4.7"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}

function DailyOrbDots({
  playable,
  progress,
}: {
  playable: Record<OrbColor, PublisherPuzzle>
  progress: Record<OrbColor, Progress>
}) {
  const won: OrbColor[] = []
  for (const slot of ORB_COLORS) {
    const count = orbsOrbCount(playable[slot], progress[slot])
    for (let i = 0; i < count; i++) won.push(slot)
  }
  const total = won.length
  const winTarget = 6
  const hasWin = total >= winTarget
  const primarySlots = Array.from({ length: Math.max(winTarget, total) }, (_, i) => won[i] ?? null)
  return (
    <div className="daily-orb-counter">
      <div className="daily-orb-dots" role="img" aria-label={`${total} of 12 daily orbs${hasWin ? ', daily win' : ''}`}>
        <span className="daily-orb-group" aria-hidden="true">
          {primarySlots.slice(0, winTarget).map((slot, i) =>
            hasWin && i === winTarget - 1 ? (
              <span key="trophy" className="daily-orb-trophy" title="Daily win">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978" />
                  <path d="M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978" />
                  <path d="M18 9h1.5a1 1 0 0 0 0-5H18" />
                  <path d="M4 22h16" />
                  <path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z" />
                  <path d="M6 9H4.5a1 1 0 0 1 0-5H6" />
                </svg>
              </span>
            ) : (
              <span key={i} className={`daily-orb-slot ${slot ? 'filled' : ''}`}>
                <OrbSvg
                  color={slot ? ORB_HEX[slot] : 'var(--orb-unwon-color, #b0b0b0)'}
                  filled={Boolean(slot)}
                  dashed={!slot}
                  trophy={!slot && i === winTarget - 1}
                />
              </span>
            ),
          )}
        </span>
        {primarySlots.length > winTarget && (
          <span className="daily-orb-group" aria-hidden="true">
            {primarySlots.slice(winTarget).map((slot, i) => (
              <span key={i} className="daily-orb-slot filled">
                <OrbSvg color={slot ? ORB_HEX[slot] : 'var(--orb-unwon-color, #b0b0b0)'} filled />
              </span>
            ))}
          </span>
        )}
      </div>
    </div>
  )
}

function ProgressMarks({
  puzzle,
  progress,
  color,
  orbClassName,
  heartClassName,
}: {
  puzzle: PublisherPuzzle
  progress: Progress
  color: OrbColor
  orbClassName?: string
  heartClassName?: string
}) {
  const orbs = orbsOrbCount(puzzle, progress)
  const remaining = ORB_LIVES - progress.misses
  const lastHeart = remaining === 1 && !orbsScored(puzzle, progress)
  const hex = ORB_HEX[color]
  return (
    <>
      <div className={orbClassName ?? 'tile-header-local-orbs'} role="img" aria-label={orbs + ' of 3 orbs'}>
        {[0, 1, 2].map((i) => (
          <span key={i} className="tile-orb-wrap">
            <OrbSvg color={hex} filled={i < orbs} />
          </span>
        ))}
      </div>
      {puzzle.type !== 'long-list' && (
        <div
          className={(heartClassName ?? 'tile-header-local-hearts') + (lastHeart ? ' orbs-last-heart' : '')}
          role="img"
          aria-label={remaining + ' of 3 lives'}
        >
          {[0, 1, 2].map((i) => (
            <span key={i} className="tile-heart-wrap">
              <HeartSvg color={hex} remaining={i < remaining} />
            </span>
          ))}
        </div>
      )}
    </>
  )
}

/**
 * Reads a saved round. A round saved when a clue with several answers still scored as 1 holds ids the clue no longer
 * has, so it is replayed from its attempts, or starts over when they no longer replay.
 */
function loadProgress(key: string, puzzle: PublisherPuzzle): Progress {
  const empty: Progress = { correct: [], misses: 0, moves: [] }
  try {
    const run = JSON.parse(localStorage.getItem(key) ?? 'null') as Progress | null
    if (
      run &&
      Array.isArray(run.correct) &&
      Number.isInteger(run.misses) &&
      run.misses >= 0 &&
      run.misses <= ORB_LIVES
    ) {
      const ids = puzzle.type === 'themed' ? puzzle.clues.flatMap(orbsClueIds) : run.correct
      return run.correct.every((id) => ids.includes(id)) ? run : (replayOrbs(puzzle, run.moves ?? []) ?? empty)
    }
  } catch {}
  return empty
}

function Tile({
  text,
  selected,
  fading,
  disabled,
  ghost,
  onClick,
}: {
  text: string
  selected?: boolean
  fading?: boolean
  disabled?: boolean
  ghost?: boolean
  onClick: () => void
}) {
  if (ghost) {
    return (
      <div className="bijection-card-slot">
        <div className="bijection-card bijection-card-ghost" aria-hidden="true">
          <span className="bijection-card-text">
            <PublisherOrbsText text={text} />
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="bijection-card-slot">
      <button
        className={'bijection-card' + (selected ? ' selected' : '') + (fading ? ' fading' : '')}
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onClick}
      >
        <span className="bijection-card-text">
          <PublisherOrbsText text={text} />
        </span>
      </button>
    </div>
  )
}

/** A missed guess that the player can flag as should-be-accepted. */
type FlagTarget = { key: string; defaultMessage: string; label: string }

/** What every kind of round is drawn from: its state, whether it is over, and the way to play an attempt. */
type Play<T extends PublisherPuzzle['type']> = {
  puzzle: Extract<PublisherPuzzle, { type: T }>
  run: Progress
  over: boolean
  check: Check
  flagged: Record<string, string>
  onFlag: (target: FlagTarget) => void
}
const missed = 'text-[var(--color-text-muted)]'

/** Renders the speech-bubble icon the publisher shows on flaggable misses. */
function FlagIcon() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="inline-block shrink-0"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  )
}

/**
 * Lists the guesses of a written round or clue the way the original does: the answers found, the accepted
 * non-answers, the misses with the line shown for each, and once the round is over the answers not found.
 */
function Guesses({
  found,
  accepted,
  wrong,
  left,
  flagged,
  flagTarget,
  onFlag,
}: Record<'found' | 'accepted' | 'wrong' | 'left', string[]> & {
  flagged: Record<string, string>
  flagTarget: (text: string) => FlagTarget
  onFlag: (target: FlagTarget) => void
}) {
  const chips = [
    ...found.map((text) => ({ text, mark: '✓', tone: 'font-semibold', miss: false })),
    ...accepted.map((text) => ({ text, mark: '○', tone: '', miss: false })),
    ...wrong.map((text) => ({ text, mark: '✗', tone: missed, miss: true })),
    ...left.map((text) => ({ text, mark: '', tone: missed + ' border-dashed', miss: false })),
  ]
  if (!chips.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5 text-sm">
      {chips.map(({ text, mark, tone, miss }, index) => {
        const target = miss ? flagTarget(text) : undefined
        const saved = target ? Boolean(flagged[target.key]) : false
        return (
          <li key={index} className={'orbs-chip-enter rounded-lg border border-[var(--ink-border)] px-2 py-1 ' + tone}>
            {target ? (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-left hover:text-[var(--ink-text)]"
                aria-label={`"${text}" - tap to flag as should-be-accepted`}
                onClick={() => onFlag(target)}
              >
                <span>
                  <PublisherOrbsText text={text} /> {mark}
                </span>
                <FlagIcon />
                {saved && <span className="text-xs font-medium text-[var(--ink-text)]">Flagged</span>}
              </button>
            ) : (
              <>
                <PublisherOrbsText text={text} /> {mark}
              </>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Collects a written round's or clue's guesses for `Guesses` from the run: `clue` is the clue's id, '' for a round
 * without clues.
 */
function guessesOf(
  run: Progress,
  clue: string,
  answers: Answer[],
  neutral: Answer[] | undefined,
  found: boolean[],
  over: boolean,
) {
  const kept = (run.neutral ?? []).flatMap(([from, name]) => (from === clue ? [name] : []))
  return {
    found: answers.filter((_, i) => found[i]).map(answerText),
    accepted: (neutral ?? []).filter((answer) => kept.includes(orbsAnswerName(answer))).map(answerText),
    wrong: (run.wrong ?? []).flatMap(([from, guess, name, shown]) =>
      from === clue ? [shown ?? name ?? guess ?? ''] : [],
    ),
    left: over ? answers.filter((_, i) => !found[i]).map(answerText) : [],
  }
}

const sortText = (text: string) => text.replace(/^\{\{[^}]+\}\}\s*/, '').toLowerCase()

/** Orders a matching column by explicit sort keys when present, or alphabetically ignoring leading markers. */
function sortedColumn(pairs: Extract<PublisherPuzzle, { type: 'bijection' }>['pairs'], side: 'A' | 'B'): string[] {
  const key = side === 'A' ? 'itemA' : 'itemB'
  const sort = side === 'A' ? 'sortA' : 'sortB'
  const byValue = new Map(pairs.map((pair) => [pair[key], pair]))
  return [...new Set(pairs.map((pair) => pair[key]))].sort((a, b) => {
    const da = byValue.get(a)?.[sort]
    const db = byValue.get(b)?.[sort]
    return da !== undefined && db !== undefined ? da - db : sortText(a).localeCompare(sortText(b))
  })
}

/**
 * A matching round: 2 columns of tiles to pair, then the pairs matched with the publisher's note on each, the wrong
 * pairs tried, and once the round is over the pairs missed.
 */
function Matching({ puzzle, run, over, check, flagged, onFlag }: Play<'bijection'>) {
  type Pair = Extract<PublisherPuzzle, { type: 'bijection' }>['pairs'][number]
  const [selection, select] = useState<{ side: 'itemA' | 'itemB'; text: string }>()
  const [pendingPair, setPendingPair] = useState<{ a: string; b: string; ok: boolean } | null>(null)
  const [transitPair, setTransitPair] = useState<Pair | null>(null)
  const [wrongFlash, setWrongFlash] = useState(false)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const separator = puzzle.separator ?? '→'
  const remaining = puzzle.pairs.filter((pair) => !run.correct.includes(pair.id))
  const left = sortedColumn(remaining, 'A')
  const right = sortedColumn(remaining, 'B')
  const wrong = puzzle.original ? (run.wrong ?? []) : []
  // A wrong or neutral pair already tried cannot be picked again.
  const tried = (side: 'itemA' | 'itemB', text: string) =>
    !!selection &&
    selection.side !== side &&
    [...wrong, ...(run.neutral ?? [])].some(([a, b]) =>
      side === 'itemA' ? a === text && b === selection.text : a === selection.text && b === text,
    )

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers) clearTimeout(timer)
    }
  }, [])

  function schedule(fn: () => void, ms: number) {
    const id = setTimeout(fn, ms)
    timersRef.current.push(id)
  }

  /** Picks a tile, or with a tile of the other column picked plays the pair. */
  function tap(side: 'itemA' | 'itemB', text: string) {
    if (pendingPair) return
    if (!selection || selection.side === side) {
      select(selection?.text === text && selection.side === side ? undefined : { side, text })
      return
    }
    const pair: [string, string] = side === 'itemA' ? [text, selection.text] : [selection.text, text]
    const matchedPair = remaining.find((p) => p.itemA === pair[0] && p.itemB === pair[1])
    const ok = Boolean(matchedPair)
    select(undefined)
    for (const timer of timersRef.current) clearTimeout(timer)
    timersRef.current = []
    setPendingPair({ a: pair[0], b: pair[1], ok })
    if (matchedPair) {
      schedule(() => setTransitPair(matchedPair), 100)
      schedule(() => {
        check(pair)
        setPendingPair(null)
      }, 500)
      schedule(() => setTransitPair(null), 1200)
      return
    }
    schedule(() => {
      setWrongFlash(true)
      check(pair)
    }, 100)
    schedule(() => {
      setWrongFlash(false)
      setPendingPair(null)
    }, 600)
  }
  // The pairs missed come in the order of the column the publisher reveals by.
  const order = puzzle.revealOrder === 'B' ? right : left
  const rest = over
    ? [...remaining].sort(
        (a, b) =>
          order.indexOf(puzzle.revealOrder === 'B' ? a.itemB : a.itemA) -
          order.indexOf(puzzle.revealOrder === 'B' ? b.itemB : b.itemA),
      )
    : []
  // Lists the matched pairs newest first, so the fact just earned shows at the top and earlier ones move down.
  const matched = run.correct.flatMap((id) => puzzle.pairs.find((pair) => pair.id === id) ?? []).reverse()

  return (
    <>
      {!over && (
        <div className="bijection-container" data-arrows="grab">
          <div className="bijection-blob bijection-blob-a">
            <div className="bijection-blob-cards">
              {left.map((text) => (
                <Tile
                  key={text}
                  text={text}
                  ghost={(selection?.side === 'itemA' && selection.text === text) || pendingPair?.a === text}
                  disabled={tried('itemA', text)}
                  onClick={() => tap('itemA', text)}
                />
              ))}
            </div>
          </div>
          <div className={'bijection-strip' + (wrongFlash ? ' wrong-flash' : '')}>
            {transitPair && (
              <div className="bijection-pair bijection-pair-transit" aria-hidden="true">
                <div className="bijection-pair-items">
                  <span className="bijection-pair-text">
                    <PublisherOrbsText
                      text={transitPair.matchedDisplay ?? transitPair.itemA + ' ' + separator + ' ' + transitPair.itemB}
                    />{' '}
                    ✓
                  </span>
                </div>
                {transitPair.display && (
                  <div className="bijection-pair-etymology">
                    <PublisherOrbsText block text={transitPair.display} />
                  </div>
                )}
              </div>
            )}
            <div
              className={
                'bijection-strip-slot bijection-strip-slot-a' +
                (selection?.side === 'itemA' || pendingPair ? ' filled' : '')
              }
            >
              {selection?.side === 'itemA' ? (
                <Tile text={selection.text} selected onClick={() => select(undefined)} />
              ) : pendingPair ? (
                <div aria-hidden="true" inert>
                  <Tile text={pendingPair.a} selected fading={Boolean(transitPair)} onClick={() => {}} />
                </div>
              ) : (
                <span className="bijection-strip-placeholder">
                  {puzzle.columnA ? <PublisherOrbsText text={puzzle.columnA} /> : 'Side A'}
                </span>
              )}
            </div>
            <div className="bijection-strip-arrow" aria-hidden="true">
              ↔
            </div>
            <div
              className={
                'bijection-strip-slot bijection-strip-slot-b' +
                (selection?.side === 'itemB' || pendingPair ? ' filled' : '')
              }
            >
              {selection?.side === 'itemB' ? (
                <Tile text={selection.text} selected onClick={() => select(undefined)} />
              ) : pendingPair ? (
                <div aria-hidden="true" inert>
                  <Tile text={pendingPair.b} selected fading={Boolean(transitPair)} onClick={() => {}} />
                </div>
              ) : (
                <span className="bijection-strip-placeholder">
                  {puzzle.columnB ? <PublisherOrbsText text={puzzle.columnB} /> : 'Side B'}
                </span>
              )}
            </div>
          </div>
          <div className="bijection-blob bijection-blob-b">
            <div className="bijection-blob-cards">
              {right.map((text) => (
                <Tile
                  key={text}
                  text={text}
                  ghost={(selection?.side === 'itemB' && selection.text === text) || pendingPair?.b === text}
                  disabled={tried('itemB', text)}
                  onClick={() => tap('itemB', text)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
      {matched.length + wrong.length + rest.length > 0 && (
        <ul className="bijection-pairs">
          {[...matched, ...rest].map((pair) => {
            const isMatched = matched.includes(pair)
            return (
              <li key={pair.id} className={'bijection-pair' + (isMatched ? '' : ' missed')}>
                <div className="bijection-pair-items">
                  <span className="bijection-pair-text">
                    <PublisherOrbsText text={pair.matchedDisplay ?? pair.itemA + ' ' + separator + ' ' + pair.itemB} />
                    {isMatched && ' ✓'}
                  </span>
                </div>
                {pair.display && (
                  <div className="bijection-pair-etymology">
                    <PublisherOrbsText block text={pair.display} />
                  </div>
                )}
              </li>
            )
          })}
          {[...wrong].reverse().map(([a, b], index) => {
            const key = 'pair:' + a + '::' + b
            const saved = Boolean(flagged[key])
            return (
              <li key={index} className="bijection-pair wrong missed">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-left hover:text-[var(--color-text)]"
                  aria-label="Flag this pair as should-be-accepted"
                  onClick={() =>
                    onFlag({
                      key,
                      label: a + ' ' + separator + ' ' + b,
                      defaultMessage: `I think "${a}" and "${b}" should be accepted as a match.`,
                    })
                  }
                >
                  <span className="bijection-pair-text">
                    <s>
                      <PublisherOrbsText text={a + ' ' + separator + ' ' + b} />
                    </s>{' '}
                    ✗
                  </span>
                  <FlagIcon />
                  {saved && <span className="text-xs font-medium text-[var(--color-text)]">Flagged</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

/**
 * A sorting round: each open item carries its own per-item category popover (shown on hover/focus on desktop, always
 * visible on touch/mobile), and answered or revealed items show their category chip, wrong pick and publisher note.
 */
function Sorting({ puzzle, run, over, check, flagged, onFlag }: Play<'categorization'>) {
  const [activeId, setActiveId] = useState<string>()
  const side = puzzle.categoryLayout === 'side-by-side'
  const picked = new Map((puzzle.original ? (run.wrong ?? []) : []).map(([id, category]) => [id, category]))
  const remaining = puzzle.items.filter((item) => !run.correct.includes(item.id) && !picked.has(item.id))
  // An answered item names its category with the category's icon, unless the icon is a picture.
  const named = (category: string) =>
    ((puzzle.categoryIcons?.[category] ?? '').replace(/.*\{\{img:.*/s, '') + ' ' + category).trim()

  return (
    <ul className="cat-list">
      {puzzle.items.map((item) => {
        const correct = run.correct.includes(item.id)
        const wrongPick = picked.get(item.id)
        const open = !over && !correct && wrongPick === undefined
        const active = open && activeId === item.id
        const at = item.text.indexOf('{{row-break}}')
        return (
          <li key={item.id} data-cat-item={item.id}>
            <div
              className={
                'cat-row-main' +
                (open ? ' cat-tappable' : correct ? '' : ' text-[var(--color-text-muted)]') +
                (at < 0 ? '' : ' cat-row-break') +
                (active ? ' cat-active' : '')
              }
              onMouseEnter={open ? () => setActiveId(item.id) : undefined}
              onMouseLeave={open ? () => setActiveId((cur) => (cur === item.id ? undefined : cur)) : undefined}
              onClick={open ? () => setActiveId((cur) => (cur === item.id ? undefined : item.id)) : undefined}
            >
              <div className="cat-text min-w-0">
                {at < 0 ? (
                  <span className="cat-name">
                    <PublisherOrbsText text={item.text} />
                  </span>
                ) : (
                  <>
                    <span className="cat-lead">
                      <PublisherOrbsText text={item.text.slice(0, at)} />
                    </span>
                    <span className="cat-name">
                      <PublisherOrbsText text={item.text.slice(at + 13)} />
                    </span>
                  </>
                )}
                {item.description && (
                  <span className="cat-description">
                    <PublisherOrbsText block text={item.description} />
                  </span>
                )}
              </div>
              {open ? (
                <div
                  className={
                    'cat-popover' + (side ? ' cat-popover-side-by-side' : '') + (active ? ' cat-popover-visible' : '')
                  }
                >
                  {puzzle.categories.map((category) => {
                    const left = remaining.filter((entry) => entry.category === category).length
                    const disabled = !!puzzle.showCategoryRemainingCounts && !left
                    const icon = puzzle.categoryIcons?.[category]
                    const label = puzzle.categoryButtonLabels?.[category] ?? category
                    return (
                      <span key={category} className="cat-btn-with-count">
                        <button
                          type="button"
                          disabled={disabled}
                          aria-label={puzzle.categoryButtonLabels?.[category] !== undefined ? category : undefined}
                          className="btn-muted cat-btn"
                          onClick={(event) => {
                            event.stopPropagation()
                            setActiveId(undefined)
                            check([item.id, category])
                          }}
                        >
                          {icon ? (
                            <span className={'cat-btn-content' + (side ? ' cat-btn-content-stacked' : '')}>
                              <span className="cat-btn-icon">
                                <PublisherOrbsText text={icon} />
                              </span>
                              <span className="cat-btn-label">
                                <PublisherOrbsText text={label} />
                              </span>
                            </span>
                          ) : (
                            <PublisherOrbsText text={label} />
                          )}
                        </button>
                        {puzzle.showCategoryRemainingCounts && (
                          <span className="cat-btn-remaining">
                            <strong>{left}</strong> more
                          </span>
                        )}
                      </span>
                    )
                  })}
                </div>
              ) : (
                <div className="cat-chip shrink-0 text-sm">
                  {wrongPick !== undefined && (
                    <>
                      <s>
                        <PublisherOrbsText text={named(wrongPick)} />
                      </s>
                      {' → '}
                    </>
                  )}
                  <PublisherOrbsText text={named(item.category)} />
                  {correct ? (
                    ' ✓'
                  ) : wrongPick !== undefined ? (
                    <button
                      type="button"
                      className="ml-1.5 inline-flex items-center gap-1 hover:text-[var(--color-text)]"
                      aria-label="Flag this as should-be-accepted"
                      onClick={() =>
                        onFlag({
                          key: 'cat:' + item.id,
                          label: item.text + ' → ' + item.category,
                          defaultMessage: `Please take a look whether "${item.text}" belongs in "${item.category}".`,
                        })
                      }
                    >
                      <span>✗</span>
                      <FlagIcon />
                      {flagged['cat:' + item.id] && (
                        <span className="text-xs font-medium text-[var(--color-text)]">Flagged</span>
                      )}
                    </button>
                  ) : (
                    ''
                  )}
                </div>
              )}
            </div>
            {!open && item.reveal && (
              <div className="cat-reveal">
                <PublisherOrbsText block text={item.reveal} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

type Written = Exclude<PublisherPuzzle, { type: 'bijection' | 'categorization' }>
type Answer = Clue['answers'][number]
const field = 'min-h-10 min-w-0 rounded-lg border border-[var(--base-medium)] bg-[var(--color-bg)] px-3 align-middle'

/**
 * The input of a written round, a clue or 1 blank of a clue. The puzzle's rules edit the guess as it is typed, Enter
 * or Submit plays it, and so does leaving the input unless the publisher turned that off. A guess the input mask
 * refuses stays in the input.
 */
function Guess({
  puzzle,
  clue,
  slot,
  label,
  placeholder,
  typed,
  check,
}: {
  puzzle: Written
  clue?: Clue
  slot?: number
  label: string
  placeholder: string
  typed?: (value: string) => void
  check: Check
}) {
  const [value, setValue] = useState('')
  const [rejected, setRejected] = useState(false)
  const mask = { ...puzzle.inputMask, ...clue?.inputMask }
  /** Keeps the text typed and tells the row that follows it. */
  function change(next: string) {
    setValue(next)
    typed?.(next)
  }
  /** Plays the guess and clears the input, unless the mask refused it. */
  function submit(guess: string) {
    if (!guess.trim()) return
    const move = clue ? [clue.id, guess, ...(slot === undefined ? [] : [String(slot)])] : [guess]
    if (!check(move)) {
      change('')
      return
    }
    setRejected(true)
    setTimeout(() => setRejected(false), 350)
  }
  return (
    <form
      className={
        (slot === undefined ? 'relative flex items-center' : 'mx-1 inline-flex items-center gap-1 align-middle') +
        (rejected ? ' orbs-mask-reject' : '')
      }
      onSubmit={(event) => {
        event.preventDefault()
        submit(value)
      }}
    >
      <input
        className={field + (slot === undefined && !mask.size ? ' flex-1 pr-10' : slot === undefined ? ' pr-10' : '')}
        aria-label={label}
        value={value}
        size={mask.size ? Math.floor(mask.size) : slot === undefined ? undefined : 10}
        inputMode={clue?.inputType === 'number' || mask.allow === 'digits' ? 'numeric' : undefined}
        onChange={(event) => change(orbsTyped(event.target.value, puzzle, clue))}
        onBlur={() => {
          if (!puzzle.disableBlurSubmit) setTimeout(() => document.hasFocus() && submit(value), 0)
        }}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        maxLength={puzzle.original ? ORBS_INPUT_LIMIT : 200}
        placeholder={placeholder}
      />
      {slot === undefined ? (
        <button
          type="submit"
          aria-label="Submit"
          className="orbs-inline-submit"
          disabled={!value.trim()}
          // Keeps the input focused, so pressing the button does not also play the guess by leaving the input.
          onMouseDown={(event) => event.preventDefault()}
        >
          ↵
        </button>
      ) : (
        <button
          type="submit"
          className={action + ' min-h-10 border border-[var(--ink-border)]'}
          disabled={!value.trim()}
          // Keeps the input focused, so pressing the button does not also play the guess by leaving the input.
          onMouseDown={(event) => event.preventDefault()}
        >
          Submit
        </button>
      )}
    </form>
  )
}

type Clue = Extract<PublisherPuzzle, { type: 'themed' }>['clues'][number]

/**
 * 1 clue of a clue round: its hint, with an input in each blank or 1 below, a consonant and vowel pattern to type
 * against when the puzzle has one, the clue's guesses, and the publisher's note once the clue is solved or the round
 * over.
 */
function ClueRow({
  puzzle,
  run,
  over,
  check,
  flagged,
  onFlag,
  clue,
  number,
}: Play<'themed'> & { clue: Clue; number: number }) {
  const [typed, setTyped] = useState('')
  const ids = orbsClueIds(clue)
  const found = clue.answers.map((_, i) => run.correct.includes(ids[i] ?? clue.id))
  const solved = ids.every((id) => run.correct.includes(id))
  const open = !solved && !over
  const names = clue.answers.map(orbsAnswerName)
  const answers: HintAnswers = { names, found: names.filter((_, i) => found[i]) }
  const hint = orbsHintText(open ? clue.hint : (clue.revealedHint ?? clue.hint), answers)
  const parts = hint.split('{{input}}')
  const left = found.filter((hit) => !hit).length
  const placeholder =
    ids.length > 1 ? (left < ids.length ? left + ' more...' : ids.length + ' answers...') : (clue.placeholder ?? '')
  // A blank of its own shows its answer once found or over. A single blank shows the answers found, or over the rest.
  const filled = clue.answers.filter((_, i) => (solved ? true : !found[i]))
  const pattern = puzzle.consonantVowelFeedback ? hint.match(/^([\s\S]*?)\n\n\{\{dim:([Cv]+)\}\}\s*$/) : null
  const letters = [
    ...typed
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[\s.'’-]/g, ''),
  ]
  return (
    <li className={'space-y-2 py-3 ' + (solved ? 'opacity-80' : '')}>
      {parts.length > 1 ? (
        <div className="text-lg leading-10">
          {parts.map((part, i) => (
            <span key={i}>
              <PublisherOrbsText text={part} answers={answers} />
              {i === parts.length - 1 ? null : orbsSlotted(clue) ? (
                open && !found[i] ? (
                  <Guess
                    puzzle={puzzle}
                    clue={clue}
                    slot={i}
                    label={`Clue ${number}, answer ${i + 1}`}
                    placeholder=""
                    check={check}
                  />
                ) : (
                  <strong>
                    <PublisherOrbsText text={clue.answers[i] === undefined ? '' : answerText(clue.answers[i])} />
                  </strong>
                )
              ) : open ? (
                <Guess
                  puzzle={puzzle}
                  clue={clue}
                  label={'Clue ' + number}
                  placeholder={placeholder || (puzzle.placeholder ?? '')}
                  check={check}
                />
              ) : (
                <strong>
                  <PublisherOrbsText text={filled.map(answerText).join(', ')} />
                </strong>
              )}
            </span>
          ))}
        </div>
      ) : (
        <>
          <div className="text-lg">
            <PublisherOrbsText block text={pattern?.[1] ?? hint} answers={answers} />
          </div>
          {pattern && (
            <div className="flex flex-wrap items-end gap-1 font-mono" aria-label="Consonant and vowel pattern">
              {[...pattern[2]!].map((want, i) => {
                const got = letters[i]
                const fits = got !== undefined && /^[a-z]$/.test(got) && ('aeiouy'.includes(got) ? 'v' : 'C') === want
                return (
                  <span key={i} className="inline-grid justify-items-center">
                    <span className={fits ? 'text-emerald-600' : 'text-red-600'}>
                      {!open || got === undefined ? ' ' : fits ? '✓' : '✗'}
                    </span>
                    <span className="opacity-65">{want}</span>
                  </span>
                )
              })}
              {open && letters.length > pattern[2]!.length && (
                <span className="ml-1 text-sm text-red-600">✗ {letters.length - pattern[2]!.length} extra</span>
              )}
            </div>
          )}
          {open && (
            <Guess
              puzzle={puzzle}
              clue={clue}
              label={'Clue ' + number}
              placeholder={placeholder || (puzzle.placeholder ?? '')}
              typed={setTyped}
              check={check}
            />
          )}
        </>
      )}
      <Guesses
        {...guessesOf(run, clue.id, clue.answers, clue.neutralAnswers, found, over && !orbsSlotted(clue))}
        {...(orbsSlotted(clue) && { found: [] })}
        flagged={flagged}
        flagTarget={(typed) => ({
          key: 'clue:' + clue.id + ':' + typed,
          label: typed,
          defaultMessage: `I think "${typed}" should be accepted for this clue.`,
        })}
        onFlag={onFlag}
      />
      {clue.reveal && !open && (
        <div className="clue-reveal text-sm">
          <PublisherOrbsText block text={clue.reveal} />
        </div>
      )}
    </li>
  )
}

/**
 * An open or long-list round: the counts left in each group, the publisher's progress list with a slot per answer,
 * 1 input whose placeholder says what is left or how far the next orb is, and the guesses made.
 */
function Listing({
  puzzle,
  run,
  over,
  check,
  flagged,
  onFlag,
  color,
}: Play<'open-ended' | 'long-list'> & { color: OrbColor }) {
  const found = puzzle.answers.map((_, i) => run.correct.includes(String(i)))
  const names = puzzle.answers.map(orbsAnswerName)
  const hit = names.filter((_, i) => found[i])
  const left = names.length - hit.length
  const next = puzzle.starThresholds.findIndex((threshold) => hit.length < threshold)
  const orb = { orange: '🟠', green: '🟢', blue: '🔵', purple: '🟣' }[color]
  // The original's plural: unchanged after an s, -ies after a consonant and y, else an added s.
  const noun = puzzle.placeholderNoun ?? ''
  const plural = noun.endsWith('s') ? noun : /[^aeiou]y$/i.test(noun) ? noun.slice(0, -1) + 'ies' : noun + 's'
  const placeholder =
    puzzle.type === 'long-list' || puzzle.placeholderMode === 'next-orb'
      ? next >= 0
        ? `${puzzle.starThresholds[next]! - hit.length} more for ${orb.repeat(next + 1)}`
        : left
          ? `${left} more ${left === 1 ? 'word' : 'words'}, but no more orbs to earn`
          : 'All words found!'
      : left + (noun ? ' ' + (left === 1 ? noun : plural) : '') + ' remaining...'
  const groups = (puzzle.groups ?? []).map((group) => ({
    ...group,
    left: group.members.filter((name) => !hit.includes(name)).length,
  }))
  return (
    <>
      {groups.length > 0 && (
        <div className={panel}>
          <p className="text-sm text-[var(--ink-muted)]">Answers remaining</p>
          <ul
            className={
              puzzle.groupDisplay === 'table' ? 'divide-y divide-[var(--ink-border)]' : 'flex flex-wrap gap-1.5'
            }
          >
            {groups.map(({ key, label, left }) => (
              <li
                key={key}
                className={
                  (puzzle.groupDisplay === 'table'
                    ? 'flex justify-between py-1.5'
                    : 'rounded-lg border border-[var(--ink-border)] px-2 py-1 text-sm') + (left ? '' : ' opacity-45')
                }
              >
                <span>{label}</span> <strong className="tabular-nums">{left || '✓'}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
      {puzzle.type === 'open-ended' && puzzle.progressList && (
        <div className={panel + ' answer-progress-list'}>
          <PublisherOrbsText block text={puzzle.progressList} answers={{ names, found: hit, all: over }} />
        </div>
      )}
      {!over && <Guess puzzle={puzzle} label="Answer" placeholder={placeholder} check={check} />}
      <Guesses
        {...guessesOf(run, '', puzzle.answers, puzzle.neutralAnswers, found, over)}
        flagged={flagged}
        flagTarget={(typed) => ({
          key: 'open:' + typed,
          label: typed,
          defaultMessage: `I think "${typed}" should be accepted for this puzzle.`,
        })}
        onFlag={onFlag}
      />
    </>
  )
}

const SEEN_HINTS_KEY = 'sfjc_publisher_orbs_hints'
type HintId = 'correct-1' | 'orb-1' | 'orb-3' | 'heart-1' | 'heart-3'
type TutorialHint = { id: HintId; text: string }

/** Returns the exact tutorial hint copy for a first-time milestone. */
function hintText(id: HintId, firstOrbThreshold: number): string {
  switch (id) {
    case 'correct-1':
      return `Correct answers fill orbs. ${firstOrbThreshold === 1 ? '1 answer fills' : `${firstOrbThreshold} answers fill`} the first orb here.`
    case 'orb-1':
      return 'Your first orb! Collect 6 across the four puzzles to win the day.'
    case 'orb-3':
      return 'You’ve maxed out this question!'
    case 'heart-1':
      return 'Each incorrect answer costs a heart. Lose all 3 and you can’t earn more orbs here.'
    case 'heart-3':
      return 'No hearts left. You keep your orbs and can still play for fun, but can’t earn more here.'
  }
}

/** Reads the set of tutorial hints already shown to this player. */
function loadSeenHints(): Set<HintId> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_HINTS_KEY) ?? 'null') as unknown
    if (Array.isArray(parsed)) return new Set(parsed as HintId[])
  } catch {}
  return new Set()
}

/** Marks a tutorial hint as seen so it is only shown once. */
function markHintSeen(id: HintId) {
  const seen = loadSeenHints()
  if (seen.has(id)) return
  seen.add(id)
  try {
    localStorage.setItem(SEEN_HINTS_KEY, JSON.stringify([...seen]))
  } catch {}
}

/** Reads saved miss flags for a round from localStorage. */
function loadFlags(key: string): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, string>
  } catch {}
  return {}
}

/** Modal dialog for flagging a missed guess as should-be-accepted, modelled on the publisher's feedback modal. */
function FlagDialog({
  target,
  savedNote,
  onSave,
  onClose,
}: {
  target: FlagTarget
  savedNote: string | undefined
  onSave: (message: string) => void
  onClose: () => void
}) {
  const titleId = useId()
  const [message, setMessage] = useState(savedNote ?? target.defaultMessage)
  const [status, setStatus] = useState<'editing' | 'saved'>('editing')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = message.trim()
    if (!trimmed) return
    onSave(trimmed)
    navigator.clipboard
      ?.writeText(trimmed)
      .then(() => setCopied(true))
      .catch(() => {})
    setStatus('saved')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md space-y-3 rounded-xl border border-[var(--base-medium)] bg-[var(--surface-raised)] p-4 shadow-xl"
      >
        <h3 id={titleId} className="text-base font-bold text-[var(--ink-text)]">
          Flag miss
        </h3>
        <p className="text-sm text-[var(--ink-muted)]">{target.label}</p>
        {status === 'saved' ? (
          <div className="space-y-3">
            <p role="status" className="text-sm font-medium text-emerald-700">
              Flagged locally{copied ? ' and copied to clipboard' : ''}.
            </p>
            <div className="flex justify-end">
              <button type="button" className={action + ' border border-[var(--ink-border)]'} onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <textarea
              rows={4}
              autoFocus
              aria-label="Flag reason"
              className="w-full rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] p-2.5 text-sm text-[var(--ink-text)]"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className={action + ' border border-[var(--ink-border)]'} onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className={action + ' border border-[var(--ink-accent)] font-semibold'}
                disabled={!message.trim()}
              >
                Flag miss
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

const ROMANS: ReadonlyArray<readonly [number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
]

/** Converts a positive edition integer to its Roman numeral. */
function romanNumeral(edition: number): string {
  if (!Number.isInteger(edition) || edition < 1) return ''
  let left = edition
  let out = ''
  for (const [value, symbol] of ROMANS) {
    while (left >= value) {
      out += symbol
      left -= value
    }
  }
  return out
}

/** Strips the trailing Roman edition suffix when the series dropdown shows it beside the title. */
function seriesTitle(title: string, currentEdition?: number): string {
  const roman = currentEdition ? romanNumeral(currentEdition) : ''
  const suffix = roman ? ' ' + roman : ''
  return suffix && title.endsWith(suffix) ? title.slice(0, -suffix.length) : title
}

/** Renders the series edition dropdown beside a multi-part puzzle's title. */
function SeriesMenu({ navigation }: { navigation: PublisherPuzzle['seriesNavigation'] }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!navigation || navigation.editions.length < 2) return null
  const current = romanNumeral(navigation.currentEdition)
  const others = [...navigation.editions]
    .filter((entry) => entry.edition !== navigation.currentEdition)
    .sort((a, b) => a.edition - b.edition)
  if (!others.length) return null

  return (
    <span ref={wrap} className="relative inline-block align-middle">
      <button
        type="button"
        aria-label={`Choose puzzle edition; current edition ${current}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-2 py-0.5 text-sm font-semibold text-[var(--ink-text)] hover:border-[var(--ink-accent)]"
      >
        <span>{current}</span>
        <svg
          width={12}
          height={12}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <span
          role="menu"
          className="absolute left-0 z-20 mt-1 min-w-44 rounded-lg border border-[var(--base-medium)] bg-[var(--surface-raised)] py-1 shadow-lg"
        >
          {others.map((entry) => (
            <a
              key={entry.id}
              role="menuitem"
              href={'https://dailyorbs.com' + entry.path}
              target="_blank"
              rel="noreferrer"
              onClick={() => setOpen(false)}
              className="block px-3 py-1.5 text-sm font-normal text-[var(--ink-text)] hover:bg-[var(--ink-bg)]"
            >
              {entry.title}
            </a>
          ))}
        </span>
      )}
    </span>
  )
}

const TOPIC_LABELS: Record<string, string> = {
  wordplay: 'Wordplay',
  vocabulary: 'Vocabulary',
  languages: 'Languages',
  science: 'Science',
  nature: 'Nature',
  health: 'Health',
  music: 'Music',
  'film-tv': 'Film & TV',
  literature: 'Literature',
  cartoons: 'Cartoons',
  games: 'Games',
  'arts-crafts': 'Arts & Crafts',
  'social-media': 'Social Media',
  celebrities: 'Celebrities',
  holidays: 'Holidays',
  sports: 'Sports',
  flags: 'Flags',
  countries: 'Countries',
  places: 'Places',
  history: 'History',
  politics: 'Politics',
  law: 'Law',
  religion: 'Religion',
  mythology: 'Mythology',
  philosophy: 'Philosophy',
  food: 'Food',
  business: 'Business',
  technology: 'Technology',
  transport: 'Transport',
}

/** Formats a puzzle topic slug the way the publisher does. */
function topicLabel(topic: string): string {
  if (TOPIC_LABELS[topic]) return TOPIC_LABELS[topic]
  const spaced = topic.replaceAll('-', ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function FooterIcon({ kind }: { kind: 'eye' | 'share' | 'stats' | 'history' | 'pencil' }) {
  if (kind === 'eye')
    return (
      <svg aria-hidden="true" fill="currentColor" width="20" height="20" viewBox="0 0 20 20">
        <path d="M3.26 11.6A6.97 6.97 0 0 1 10 6c3.2 0 6.06 2.33 6.74 5.6a.5.5 0 0 0 .98-.2A7.97 7.97 0 0 0 10 5a7.97 7.97 0 0 0-7.72 6.4.5.5 0 0 0 .98.2ZM10 8a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm-2.5 3.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Z" />
      </svg>
    )
  if (kind === 'share')
    return (
      <svg aria-hidden="true" fill="currentColor" width="20" height="20" viewBox="0 0 20 20">
        <path d="M10.35 2.15a.5.5 0 0 0-.7 0l-4.5 4.5a.5.5 0 1 0 .7.7L9.5 3.71v8.79a.5.5 0 0 0 1 0V3.7l3.65 3.65a.5.5 0 0 0 .7-.7l-4.5-4.5ZM4 9.5a.5.5 0 0 0-1 0V14a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V9.5a.5.5 0 0 0-1 0V14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9.5Z" />
      </svg>
    )
  if (kind === 'stats')
    return (
      <svg aria-hidden="true" fill="currentColor" width="20" height="20" viewBox="0 0 20 20">
        <path d="M8 5v11h4V5a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1ZM7 9V5c0-1.1.9-2 2-2h2a2 2 0 0 1 2 2v1h2a2 2 0 0 1 2 2v8.5a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5V11c0-1.1.9-2 2-2h2Zm0 7v-6H5a1 1 0 0 0-1 1v5h3Zm6 0h3V8a1 1 0 0 0-1-1h-2v9Z" />
      </svg>
    )
  if (kind === 'history')
    return (
      <svg aria-hidden="true" fill="currentColor" width="20" height="20" viewBox="0 0 20 20">
        <path d="M10 4a6 6 0 1 1-5.98 5.54.5.5 0 1 0-1-.08A7 7 0 1 0 5 5.1V3.5a.5.5 0 0 0-1 0v3c0 .28.22.5.5.5h3a.5.5 0 0 0 0-1H5.53c1.1-1.23 2.7-2 4.47-2Zm0 2.5a.5.5 0 0 0-1 0v4c0 .28.22.5.5.5h3a.5.5 0 0 0 0-1H10V6.5Z" />
      </svg>
    )
  return (
    <svg aria-hidden="true" fill="currentColor" width="20" height="20" viewBox="0 0 20 20">
      <path d="M17.18 2.93a2.97 2.97 0 0 0-4.26-.06l-9.37 9.38c-.33.33-.56.74-.66 1.2l-.88 3.94a.5.5 0 0 0 .6.6l3.93-.87c.46-.1.9-.34 1.23-.68l9.36-9.36a2.97 2.97 0 0 0 .05-4.15Zm-3.55.65a1.97 1.97 0 1 1 2.8 2.8l-.68.66-2.8-2.79.68-.67Zm-1.38 1.38 2.8 2.8-7.99 7.97c-.2.2-.46.35-.74.41l-3.16.7.7-3.18c.07-.27.2-.51.4-.7l8-8Z" />
    </svg>
  )
}

function helpCopy(type: PublisherPuzzle['type']): string {
  if (type === 'bijection') return 'Tap one item from each group to pair them. Earn 3 orbs before losing 3 hearts.'
  if (type === 'categorization')
    return 'Select each item and assign it to the right category. Earn 3 orbs before losing 3 hearts.'
  if (type === 'long-list') return 'Type as many matching answers as you can. No lives are lost for misses.'
  return 'Type the answer for each clue. Earn 3 orbs before losing 3 hearts.'
}

function nextReleaseCountdown(): string {
  const now = new Date()
  const next = new Date(now)
  next.setUTCHours(10, 0, 0, 0)
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1)
  const totalSec = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000))
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0')
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0')
  const s = String(totalSec % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
}

/**
 * 1 round on its own screen: the publisher's title, notes and instructions, the round itself, the line shown for
 * the last attempt, the way to give up and see the answers, and the publisher's closing note once it is over.
 */
function Round({
  day,
  puzzle,
  color,
  progress,
  playable,
  allProgress,
  shareText,
  save,
}: {
  day: string
  puzzle: PublisherPuzzle
  color: OrbColor
  progress: Progress
  playable: Record<OrbColor, PublisherPuzzle>
  allProgress: Record<OrbColor, Progress>
  shareText: string
  save: (next: Progress) => void
}) {
  const [feedback, setFeedback] = useState<string>()
  const [asking, ask] = useState(false)
  const flagKey = 'sfjc_publisher_orbs_flags:' + day + ':' + puzzle.id
  const ratingKey = 'sfjc_publisher_orbs_rating:' + day + ':' + puzzle.id
  const noteKey = 'sfjc_publisher_orbs_feedback:' + day + ':' + puzzle.id
  const [flags, setFlags] = useState<Record<string, string>>(() => loadFlags(flagKey))
  const [flagging, setFlagging] = useState<FlagTarget | null>(null)
  const [hints, setHints] = useState<TutorialHint[]>([])
  const [showHelp, setShowHelp] = useState(false)
  const [helpTipDismissed, setHelpTipDismissed] = useState(() => {
    try {
      return localStorage.getItem('sfjc_publisher_orbs_help_tip') === '1'
    } catch {
      return false
    }
  })
  const [rating, setRating] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem(ratingKey) ?? 0)
      return v >= 1 && v <= 6 ? v : 0
    } catch {
      return 0
    }
  })
  const [writingNote, setWritingNote] = useState(false)
  const [noteDraft, setNoteDraft] = useState(() => {
    try {
      return localStorage.getItem(noteKey) ?? ''
    } catch {
      return ''
    }
  })
  const [noteSaved, setNoteSaved] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const [footerNotice, setFooterNotice] = useState('')
  const over = orbsDone(puzzle, progress)
  const scored = orbsScored(puzzle, progress)
  const totalOrbs = ORB_COLORS.reduce((sum, slot) => sum + orbsOrbCount(playable[slot], allProgress[slot]), 0)
  const maxPossibleWithGiveUp =
    totalOrbs +
    ORB_COLORS.reduce(
      (sum, slot) =>
        slot === color || orbsScored(playable[slot], allProgress[slot])
          ? sum
          : sum + (3 - orbsOrbCount(playable[slot], allProgress[slot])),
      0,
    )
  const giveUpBlocksWin = totalOrbs < ORBS_WIN && maxPossibleWithGiveUp < ORBS_WIN

  function dismissHelpTip() {
    setHelpTipDismissed(true)
    try {
      localStorage.setItem('sfjc_publisher_orbs_help_tip', '1')
    } catch {}
  }

  /** Saves a flagged miss locally for this round. */
  function saveFlag(key: string, message: string) {
    const next = { ...flags, [key]: message }
    setFlags(next)
    try {
      localStorage.setItem(flagKey, JSON.stringify(next))
    } catch {}
  }

  /** Enqueues any first-time tutorial hints triggered by an attempt. */
  function queueHints(prev: Progress, next: Progress) {
    const seen = loadSeenHints()
    const triggered: HintId[] = []
    const prevOrbs = orbsOrbCount(puzzle, prev)
    const nextOrbs = orbsOrbCount(puzzle, next)
    if (puzzle.type !== 'long-list' && prev.correct.length === 0 && next.correct.length >= 1)
      triggered.push('correct-1')
    if (prevOrbs < 1 && nextOrbs >= 1) triggered.push('orb-1')
    else if (prevOrbs < 3 && nextOrbs >= 3) triggered.push('orb-3')
    if (puzzle.type !== 'long-list') {
      if (prev.misses === 0 && next.misses === 1) triggered.push('heart-1')
      else if (prev.misses < ORB_LIVES && next.misses >= ORB_LIVES) triggered.push('heart-3')
    }
    const fresh = triggered.filter((id) => !seen.has(id))
    if (!fresh.length) return
    const firstThreshold = puzzle.starThresholds[0] ?? 1
    setHints((queue) => {
      const added = fresh
        .filter((id) => !queue.some((item) => item.id === id))
        .map((id) => ({ id, text: hintText(id, firstThreshold) }))
      return added.length ? [...queue, ...added] : queue
    })
  }

  useEffect(() => {
    if (hints[0]) markHintSeen(hints[0].id)
  }, [hints])

  /** Plays 1 attempt, shows its line, saves the round if it changed and tells whether the mask refused it. */
  function check(move: OrbsMove) {
    const next = playOrbs(puzzle, progress, move)
    if (!next) return
    setFeedback(next.message)
    // Each move replaces the tip on screen, as on dailyorbs.com, so a new tip never waits behind an old one.
    setHints([])
    if (next.run !== progress) {
      queueHints(progress, next.run)
      save(next.run)
    }
    return next.refused
  }
  const play = { run: progress, over, check, flagged: flags, onFlag: setFlagging }
  // Site extra: buttons to the previous and next of the 4 puzzles (wrapping around) and back to all 4, for players
  // who use neither the number keys nor the browser's back button.
  const at = ORB_COLORS.indexOf(color)
  const prev = ORB_COLORS[(at + 3) % 4]!
  const next = ORB_COLORS[(at + 1) % 4]!
  const pager = (
    <nav aria-label="Other puzzles" className="orbs-pager">
      <Link href={editionHref(day, prev)} prefetch={false} aria-label={`Previous puzzle: ${playable[prev].title}`}>
        ‹ <span>{playable[prev].title}</span>
      </Link>
      <Link href={editionHref(day)} prefetch={false}>
        All puzzles
      </Link>
      <Link href={editionHref(day, next)} prefetch={false} aria-label={`Next puzzle: ${playable[next].title}`}>
        <span>{playable[next].title}</span> ›
      </Link>
    </nav>
  )

  return (
    <section
      className={'theme- space-y-3' + color}
      data-puzzle-id={puzzle.id}
      // Closes the tip on the player's next tap anywhere in the round, as the original does, but not on the tip itself.
      // It waits for the click, since closing on press would shift the cards under the finger and lose the tap.
      onClickCapture={(e) => {
        if (hints.length && !(e.target as Element).closest('[aria-label="Puzzle hint"]')) setHints([])
      }}
    >
      <div className="tile-header-status">
        <div className="tile-header-bar">
          <Link
            className="tile-header-top"
            aria-label="All four puzzles"
            href={editionHref(day)}
            prefetch={false}
            data-hotkey="Escape"
          >
            <DailyOrbDots playable={playable} progress={allProgress} />
          </Link>
        </div>
        <Link
          className="tile-nav-line tile-header-line"
          aria-label="Back to menu"
          tabIndex={-1}
          href={editionHref(day)}
          prefetch={false}
        >
          <svg className="tile-line" width="100%" height="3" overflow="visible">
            <rect className="tile-line-rect" width="100%" height="3" fill="currentColor" />
          </svg>
        </Link>
      </div>
      {pager}
      <div className="game-header game-header--tile">
        <div className="tile-header-text">
          <h2 className="tile-header-title">
            <span>
              {puzzle.seriesNavigation && puzzle.seriesNavigation.editions.length >= 2
                ? seriesTitle(puzzle.title, puzzle.seriesNavigation.currentEdition)
                : puzzle.title}
            </span>
            <span className="tile-header-controls">
              <SeriesMenu navigation={puzzle.seriesNavigation} />
              <span className="help-hint-anchor">
                <button
                  type="button"
                  className={'tile-header-help' + (!helpTipDismissed ? ' help-hint-attention' : '')}
                  aria-label="Show puzzle help"
                  aria-expanded={showHelp}
                  onClick={() => {
                    dismissHelpTip()
                    setShowHelp((was) => !was)
                  }}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                </button>
                {!helpTipDismissed && (
                  <span className="help-hint-inline" role="tooltip">
                    <span>Tap ? for help.</span>
                    <button
                      type="button"
                      className="help-hint-close"
                      aria-label="Dismiss help tip"
                      onClick={dismissHelpTip}
                    >
                      ×
                    </button>
                  </span>
                )}
              </span>
            </span>
          </h2>
          {puzzle.notice && (
            <div className="tile-header-notice">
              <PublisherOrbsText block text={puzzle.notice} />
            </div>
          )}
          <div className="tile-header-description">
            <PublisherOrbsText block text={puzzle.description} />
          </div>
          {puzzle.explanation && (
            <div className="tile-header-explanation">
              <PublisherOrbsText block text={puzzle.explanation} />
            </div>
          )}
        </div>
        <div className="tile-header-local">
          <ProgressMarks puzzle={puzzle} progress={progress} color={color} />
        </div>
      </div>
      {showHelp && (
        <div className={panel + ' text-sm'} role="region" aria-label="Puzzle help">
          <p>{helpCopy(puzzle.type)}</p>
        </div>
      )}
      {hints[0] && (
        <aside aria-label="Puzzle hint" className={panel + ' flex items-center justify-between gap-3 text-sm'}>
          <p>{hints[0].text}</p>
          <button type="button" className="btn-muted shrink-0" onClick={() => setHints((queue) => queue.slice(1))}>
            Got it
          </button>
        </aside>
      )}
      {puzzle.type === 'bijection' ? (
        <Matching puzzle={puzzle} {...play} />
      ) : puzzle.type === 'categorization' ? (
        <Sorting puzzle={puzzle} {...play} />
      ) : puzzle.type === 'themed' ? (
        <ul className="divide-y divide-[var(--base-subtle)]">
          {puzzle.clues.map((clue, index) => (
            <ClueRow key={clue.id} puzzle={puzzle} {...play} clue={clue} number={index + 1} />
          ))}
        </ul>
      ) : (
        <Listing puzzle={puzzle} {...play} color={color} />
      )}
      {over ? (
        <p role="status" className={panel + ' text-sm'}>
          {progress.misses >= ORB_LIVES ? 'Out of lives' : progress.ended ? 'Round ended' : 'Round complete'} ·{' '}
          {progress.correct.length} found
        </p>
      ) : (
        <>
          <p role="status" className="min-h-6 text-sm text-[var(--color-text-muted)]">
            {feedback && <PublisherOrbsText text={feedback} />}
          </p>
          {scored && (
            <p className="text-sm text-[var(--color-text-muted)]">
              {progress.misses >= ORB_LIVES ? 'Out of lives. Your orbs are kept' : 'All 3 orbs earned'} — keep playing
              for fun, or reveal the answers.
            </p>
          )}
          {asking && !scored && (
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
              {giveUpBlocksWin ? (
                <span className="reveal-confirm-warning">Giving up will make winning 6 orbs impossible today.</span>
              ) : (
                <span>Reveal all remaining answers? This ends the round.</span>
              )}
              <button type="button" className="btn-muted" onClick={() => check([])}>
                Reveal
              </button>
              <button type="button" className="btn-muted" onClick={() => ask(false)}>
                Cancel
              </button>
            </div>
          )}
        </>
      )}
      {over && puzzle.reveal && (
        <div className={panel}>
          <PublisherOrbsText
            block
            text={puzzle.reveal}
            {...('answers' in puzzle && {
              answers: { names: puzzle.answers.map(orbsAnswerName), found: [], all: true },
            })}
          />
        </div>
      )}
      <div className="puzzle-footer">
        <div className="game-actions footer-actions">
          {!over && (
            <button
              type="button"
              className="btn-muted footer-button"
              aria-label="Reveal answers"
              onClick={() => (scored ? check([]) : ask(true))}
            >
              <FooterIcon kind="eye" />
              reveal
            </button>
          )}
          <button
            type="button"
            className="btn-muted footer-button"
            aria-label="Share puzzle"
            onClick={() =>
              navigator.clipboard.writeText(shareText).then(
                () => setFooterNotice('Result copied.'),
                () => setFooterNotice(shareText),
              )
            }
          >
            <FooterIcon kind="share" />
            share
          </button>
          <button
            type="button"
            className="btn-muted footer-button"
            aria-label="Worldwide stats"
            onClick={() => setShowStats((was) => !was)}
          >
            <FooterIcon kind="stats" />
            stats
          </button>
        </div>
        {footerNotice && (
          <p role="status" className="text-sm whitespace-pre-line text-[var(--color-text-muted)]">
            {footerNotice}
          </p>
        )}
        {showStats && (
          <div className={panel + ' text-sm text-[var(--color-text-muted)]'}>
            {orbsOrbCount(puzzle, progress)}/3 orbs · {progress.correct.length} found · {progress.misses} misses
          </div>
        )}
        {pager}
        <div className="puzzle-rating-footer">
          <div className="puzzle-rating">
            <span className="puzzle-rating-label">How much fun is this puzzle?</span>
            <div className="puzzle-rating-orbs-row">
              <div className="puzzle-rating-orbs" role="radiogroup" aria-label="Rate this puzzle">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="puzzle-rating-orb"
                    aria-label={`${n} of 6`}
                    aria-checked={rating === n}
                    role="radio"
                    onClick={() => {
                      setRating(n)
                      try {
                        localStorage.setItem(ratingKey, String(n))
                      } catch {}
                    }}
                  >
                    <OrbSvg color={n <= rating ? ORB_HEX[color] : 'var(--base-medium)'} filled={n <= rating} />
                  </button>
                ))}
                <span className="puzzle-rating-count" aria-live="polite">
                  {rating ? `${rating}/6` : 'N/A'}
                </span>
              </div>
              <button
                type="button"
                className="btn-muted footer-button puzzle-feedback-button"
                aria-label="Write feedback about this puzzle"
                onClick={() => {
                  setWritingNote((was) => !was)
                  setNoteSaved(false)
                }}
              >
                <FooterIcon kind="pencil" />
                write feedback
              </button>
            </div>
          </div>
          {writingNote && (
            <form
              className="feedback-form--compact"
              onSubmit={(e) => {
                e.preventDefault()
                try {
                  localStorage.setItem(noteKey, noteDraft)
                } catch {}
                setNoteSaved(true)
                setWritingNote(false)
              }}
            >
              <textarea
                className="feedback-textarea"
                aria-label="Puzzle feedback"
                placeholder="Notes are saved on this device only."
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
              />
              <div className="feedback-actions">
                <button type="button" className="btn-muted text-sm" onClick={() => setWritingNote(false)}>
                  cancel
                </button>
                <button type="submit" className="btn-muted text-sm font-bold">
                  save
                </button>
              </div>
            </form>
          )}
          {noteSaved && <p className="text-sm text-[var(--color-success)]">Saved on this device.</p>}
        </div>
        {puzzle.topics && puzzle.topics.length > 0 && (
          <p className="puzzle-topic-tags">Tags: {puzzle.topics.map(topicLabel).join(', ')}</p>
        )}
        {puzzle.footnote && (
          <div className="footnote text-left text-sm text-[var(--color-text-muted)]">
            <PublisherOrbsText block text={puzzle.footnote} />
          </div>
        )}
        <Link
          className="tile-nav-line tile-footer-line"
          aria-label="Back to menu"
          tabIndex={-1}
          href={editionHref(day)}
          prefetch={false}
        >
          <svg className="tile-line" width="100%" height="3" overflow="visible">
            <rect className="tile-line-rect" width="100%" height="3" fill="currentColor" />
          </svg>
        </Link>
      </div>
      {flagging && (
        <FlagDialog
          target={flagging}
          savedNote={flags[flagging.key]}
          onSave={(message) => saveFlag(flagging.key, message)}
          onClose={() => setFlagging(null)}
        />
      )}
    </section>
  )
}

const VICTORY_ORBS = ['🟠', '🟢', '🔵', '🟣', '🟠', '🟢']

/** Plays the non-blocking orb bloom celebration when a day finishes with at least 6 orbs. */
function VictoryCelebration({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 2600)
    return () => clearTimeout(timer)
  }, [onDone])
  return (
    <div className="orbs-victory-celebration" role="status" aria-live="polite" aria-atomic="true">
      <div className="relative h-56 w-56">
        {VICTORY_ORBS.map((orb, i) => {
          const angle = ((i * 60 - 90) * Math.PI) / 180
          const x = Math.round(Math.cos(angle) * 86) + 'px'
          const y = Math.round(Math.sin(angle) * 86) + 'px'
          return (
            <span
              key={i}
              aria-hidden="true"
              className="orbs-victory-orb"
              style={{ ['--orb-x' as string]: x, ['--orb-y' as string]: y, ['--orb-delay' as string]: i * 70 + 'ms' }}
            >
              {orb}
            </span>
          )
        })}
        <div className="orbs-victory-center flex h-full flex-col items-center justify-center gap-1 rounded-full bg-[var(--surface-raised)]/95 shadow-lg">
          <span className="text-3xl" aria-hidden="true">
            🏆
          </span>
          <span className="text-base font-bold text-[var(--color-text)]">Victory</span>
          <span className="text-xs text-[var(--color-text-muted)]">6 orbs collected</span>
        </div>
      </div>
    </div>
  )
}

function Edition({ edition, color }: { edition: PublisherOrbsEdition; color: OrbColor | undefined }) {
  const { day, playable } = edition
  const storageKey = (slot: OrbColor) => 'sfjc_publisher_orbs:' + day + ':' + slot + ':' + playable[slot].id
  const [progress, setProgress] = useState(
    () =>
      Object.fromEntries(ORB_COLORS.map((slot) => [slot, loadProgress(storageKey(slot), playable[slot])])) as Record<
        OrbColor,
        Progress
      >,
  )
  const [notice, setNotice] = useState('')
  const [celebrating, setCelebrating] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const [countdown, setCountdown] = useState(() => nextReleaseCountdown())
  useEffect(() => {
    const id = setInterval(() => setCountdown(nextReleaseCountdown()), 1000)
    return () => clearInterval(id)
  }, [])
  const untouched = ORB_COLORS.every((slot) => !progress[slot].correct.length && !progress[slot].misses)
  // The day counts at 6 orbs or once every round ends or runs out of lives.
  const finished = orbsDayCounts(playable, progress)
  // The rounds still open: not ended and with lives left.
  const left = ORB_COLORS.filter(
    (slot) => !orbsDone(playable[slot], progress[slot]) && progress[slot].misses < ORB_LIVES,
  )
  const ranked = day >= PUBLISHER_ORBS_RANKED_FROM && ORB_COLORS.every((slot) => progress[slot].moves)
  // A day with a move and orbs still to win shows as started on the shelf, including rounds synced from another device.
  useEffect(() => {
    const moved = ORB_COLORS.some((slot) => progress[slot].moves?.length || progress[slot].ended)
    if ((moved || !untouched) && !finished) markStarted('orbs', day)
  }, [progress, untouched, finished, day])
  const orbs = (slot: OrbColor) => orbsOrbCount(playable[slot], progress[slot])
  const total = ORB_COLORS.reduce((sum, slot) => sum + orbs(slot), 0)
  const share =
    'Daily Orbs · ' +
    day +
    '\n' +
    ORB_COLORS.map((slot) => '●'.repeat(orbs(slot)) + '○'.repeat(3 - orbs(slot))).join(' ') +
    '\n' +
    total +
    '/' +
    GAMES.orbs.max +
    ' · sfjc.dev'

  // Stores the changed rounds only, so a round synced from another device is not overwritten by this page's older
  // copy. Sends the day's attempts for the server to replay once the day counts, and again whenever a round still open
  // after a win adds orbs. Victory plays at the 6th orb, as in the original.
  function saveAll(next: Record<OrbColor, Progress>, changed: readonly OrbColor[] = ORB_COLORS, send = true) {
    setProgress(next)
    for (const slot of changed)
      try {
        localStorage.setItem(storageKey(slot), JSON.stringify(next[slot]))
      } catch {}
    if (!send) return
    const score = ORB_COLORS.reduce((sum, slot) => sum + orbsOrbCount(playable[slot], next[slot]), 0)
    if (total < ORBS_WIN && score >= ORBS_WIN) setCelebrating(true)
    sendDay(next)
  }

  // Sends the day's attempts for the server to replay, once the day counts.
  function sendDay(runs: Record<OrbColor, Progress>) {
    if (day < PUBLISHER_ORBS_RANKED_FROM || !orbsDayCounts(playable, runs)) return
    const score = ORB_COLORS.reduce((sum, slot) => sum + orbsOrbCount(playable[slot], runs[slot]), 0)
    const moves = Object.fromEntries(
      ORB_COLORS.map((slot) => [slot, orbsResultMoves(playable[slot], runs[slot])]),
    ) as Partial<OrbsMoves>
    if (!ORB_COLORS.every((slot) => moves[slot])) return
    logResult('orbs', score, score, day, { moves, solved: score >= ORBS_WIN, sourceDate: day })
  }

  // A day that already counts sends its result on opening, so a win reached before wins counted at 6 orbs, or a send
  // that never left the device, reaches the board. The server keeps the first result or a higher one.
  useEffect(() => {
    sendDay(progress)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  // Rounds another device played arrive through the state mirror and replace this page's copy.
  useEffect(() => {
    const onPulled = (e: Event) => {
      if ((e as CustomEvent<string[]>).detail.some((k) => k.startsWith('sfjc_publisher_orbs:' + day + ':')))
        setProgress(
          Object.fromEntries(
            ORB_COLORS.map((slot) => [slot, loadProgress(storageKey(slot), playable[slot])]),
          ) as Record<OrbColor, Progress>,
        )
    }
    window.addEventListener(STATE_PULLED, onPulled)
    return () => window.removeEventListener(STATE_PULLED, onPulled)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  // A day this player finished on another device opens on that run.
  useEffect(() => {
    const player = getPlayer()
    if (!player || !untouched || day < PUBLISHER_ORBS_RANKED_FROM) return
    const controller = new AbortController()
    void fetch('/api/results/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ group: player.group, name: player.name, game: 'orbs', day }),
    })
      .then((response) => (response.ok ? (response.json() as Promise<{ result: { moves?: OrbsMoves } | null }>) : null))
      .then((saved) => {
        const moves = saved?.result?.moves
        // A round started here while the lookup was out keeps this device's run.
        if (!moves || ORB_COLORS.some((slot) => loadProgress(storageKey(slot), playable[slot]).moves?.length)) return
        const runs = Object.fromEntries(
          ORB_COLORS.map((slot) => [slot, replayOrbs(playable[slot], moves[slot] ?? [])]),
        ) as Record<OrbColor, Progress | null>
        if (ORB_COLORS.every((slot) => runs[slot]) && orbsDayCounts(playable, runs as Record<OrbColor, Progress>))
          saveAll(runs as Record<OrbColor, Progress>, ORB_COLORS, false)
      })
      .catch(() => {})
    return () => controller.abort()
    // Runs once per edition: a player who has started here keeps this device's run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  if (color)
    return (
      <div className="orbs-shell space-y-3">
        <Round
          key={color}
          day={day}
          puzzle={playable[color]}
          color={color}
          progress={progress[color]}
          playable={playable}
          allProgress={progress}
          shareText={share}
          save={(next) => saveAll({ ...progress, [color]: next }, [color])}
        />
      </div>
    )
  return (
    <div className="orbs-shell">
      {celebrating && <VictoryCelebration onDone={() => setCelebrating(false)} />}
      {edition.originalDate && edition.originalDate !== day && (
        <p className="text-center text-sm text-[var(--color-text-muted)]">
          Originally published {edition.originalDate}
        </p>
      )}
      <DailyOrbDots playable={playable} progress={progress} />
      {finished && (
        <div className={panel + ' my-3 space-y-2 text-center'}>
          <h2 className="text-xl font-bold" data-testid="orbs-result">
            {total}/{GAMES.orbs.max} orbs
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">{ranked ? <SavedNote /> : 'Practice · not ranked'}</p>
          {left.length > 0 && total >= ORBS_WIN && (
            <p className="text-sm text-[var(--color-text-muted)]">
              Orbs from {left.map((slot) => playable[slot].title).join(', ')} still add to your score.
            </p>
          )}
        </div>
      )}
      {!finished && !untouched && (
        <p className={panel + ' my-3 text-center text-sm'} data-testid="orbs-left">
          {ORBS_WIN - total} more {ORBS_WIN - total === 1 ? 'orb wins' : 'orbs win'} the day. Otherwise it counts once{' '}
          {left.map((slot) => playable[slot].title).join(', ')} {left.length === 1 ? 'is' : 'are'} over: every answer
          found, no lives left or answers revealed.
        </p>
      )}
      <nav aria-label="Publisher Orbs puzzles" className="daily-grid" data-arrows="grab">
        {ORB_COLORS.map((slot, i) => (
          <Link
            key={slot}
            href={editionHref(day, slot)}
            prefetch={false}
            data-hotkey={String(i + 1)}
            className={'daily-tile daily-tile--' + slot}
          >
            <svg className="tile-line tile-bar" width="100%" height="3" overflow="visible">
              <rect className="tile-line-rect" width="100%" height="3" fill="currentColor" />
            </svg>
            <span className="daily-tile-title">{playable[slot].title}</span>
            <ProgressMarks
              puzzle={playable[slot]}
              progress={progress[slot]}
              color={slot}
              orbClassName="daily-tile-orbs"
              heartClassName="daily-tile-hearts"
            />
            <span className="daily-tile-description">
              <PublisherOrbsText text={playable[slot].description} />
            </span>
          </Link>
        ))}
      </nav>
      <div className="daily-countdown" aria-hidden={!countdown}>
        {countdown ? `new puzzles in ${countdown}` : 'new puzzles in 00:00:00'}
      </div>
      <div className="daily-footer-actions footer-actions">
        <Link className="btn-muted footer-button" href="/games/orbs/archive" aria-label="Puzzle archive">
          <FooterIcon kind="history" />
          archive
        </Link>
        <button
          type="button"
          className="btn-muted footer-button"
          aria-label="Share results"
          data-hotkey="s"
          onClick={() =>
            navigator.clipboard.writeText(share).then(
              () => setNotice('Result copied.'),
              () => setNotice(share),
            )
          }
        >
          <FooterIcon kind="share" />
          share
        </button>
        <button
          type="button"
          className="btn-muted footer-button"
          aria-label="Worldwide stats"
          onClick={() => setShowStats((was) => !was)}
        >
          <FooterIcon kind="stats" />
          stats
        </button>
      </div>
      {notice && (
        <p role="status" className="mt-2 text-center text-sm whitespace-pre-line text-[var(--color-text-muted)]">
          {notice}
        </p>
      )}
      {showStats && (
        <div className={panel + ' mt-3 text-center text-sm text-[var(--color-text-muted)]'}>
          {total}/{GAMES.orbs.max} orbs earned ·{' '}
          {ORB_COLORS.map((slot) => `${playable[slot].title}: ${orbs(slot)}/3`).join(' · ')}
        </div>
      )}
    </div>
  )
}

function LoadEdition({ day, color }: { day: string; color: OrbColor | undefined }) {
  const [edition, setEdition] = useState<PublisherOrbsEdition>()
  const [error, setError] = useState(false)
  /** The UTC hour today's edition comes out, set while the publisher has not released it. */
  const [release, setRelease] = useState<number>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/orbs/publisher?d=' + day + '&play=1', { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) {
          const body = (await response.json()) as { notYet?: boolean; releaseUtcHour?: number }
          if (body.notYet && !controller.signal.aborted) return setRelease(body.releaseUtcHour ?? 10)
        }
        if (!response.ok) throw new Error('Could not load the edition')
        const result = (await response.json()) as PublisherOrbsEdition
        if (result.day !== day || !result.playable) throw new Error('Edition date did not match')
        if (!controller.signal.aborted) {
          setRelease(undefined)
          setEdition(result)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [day, attempt])
  if (release !== undefined && !edition) {
    const at = new Date()
    at.setUTCHours(release, 0, 0, 0)
    return (
      <div className={panel + ' space-y-2'}>
        <p role="status">
          Resets at{' '}
          {at
            .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
            .replace(':00', '')
            .replace(' ', '')
            .toLowerCase()}
        </p>
        <Link
          href={'/games/orbs?d=' + shiftDay(day, -1)}
          prefetch={false}
          className="inline-flex min-h-10 items-center rounded-full border border-[var(--ink-border)] bg-[var(--ink-bg)] px-4 text-sm font-medium hover:border-[var(--ink-accent)]"
        >
          Play yesterday’s Orbs
        </Link>
      </div>
    )
  }
  if (error)
    return (
      <div className={panel}>
        <p role="alert">Could not load the publisher’s puzzles for {day}.</p>
        <button
          type="button"
          className="mt-2 min-h-10 underline"
          onClick={() => {
            setError(false)
            retry(attempt + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  return edition ? <Edition edition={edition} color={color} /> : <p role="status">Loading the Daily Orbs edition…</p>
}

export default function PublisherOrbs() {
  const params = useSearchParams()
  const requested = params.get('d')
  const day = usePlayDay(playableDay('orbs', requested) ? requested : null, 'orbs')
  const color = ORB_COLORS.find((slot) => slot === params.get('puzzle'))

  return (
    <div className="daily-game mx-auto w-full max-w-3xl" data-testid="publisher-orbs">
      <DayNav
        title="Daily Orbs"
        path={path}
        day={day || undefined}
        publishedOnly
        minDay={PUBLISHER_ORBS_FIRST_DAY}
        keys={GAME_KEYS.orbs}
        info={
          <>
            <p>Pick any puzzle. Tap two tiles to match them, choose a category, or type your answer.</p>
            <p>Correct answers earn orbs. Most rounds give you three lives. Long lists allow unlimited guesses.</p>
            <p>Out of lives or at 3 orbs, a round’s orbs are final and you can keep playing it for fun.</p>
            <p style={{ color: 'var(--ink-muted)' }}>Scoring: {GAMES.orbs.rules}</p>
            <p style={{ color: 'var(--ink-muted)' }}>Everyone gets the same puzzle each day (Pacific time).</p>
            <p>
              Puzzles by{' '}
              <a className="underline" href="https://dailyorbs.com">
                Daily Orbs
              </a>
              .
            </p>
          </>
        }
      >
        <Link className={action} href="/games/orbs/archive">
          Archive
        </Link>
      </DayNav>
      {day && <LoadEdition key={day} day={day} color={color} />}
    </div>
  )
}
