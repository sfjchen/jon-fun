'use client'

/*
 * Score grid shared by the Daily drawer and the leaderboard: a row per player and a column per daily game, headed by
 * the game's doodle and a dash where a player has no result. A shelf's collaborative games sit last under a
 * "Together" head, past a rule. The drawer shows a completion mark in each cell, except the score for Krillion and
 * Anthropeum and the words a player added for the collaborative games. The leaderboard shows the score. Each column
 * head opens its game, and hovering it highlights that column. The grid stays 1 row of columns at any game count: the
 * icons and spacing shrink to fit the box.
 */
import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useHoverTip } from '@/components/HoverTip'
import {
  COLLAB_IDS,
  GAMES,
  compareResults,
  formatTime,
  resultLabel,
  type BoardRow,
  type GameId,
  type GameStart,
} from '@/lib/results'

/**
 * Returns a 1-line label short enough for a grid cell: Connections shows only its solve time (or groups found)
 * and Anthropeum rounds to thousands, so every column stays a similar width. `short` trims it further for a crowded
 * grid on a phone: a fraction keeps its top, metres drop the m, thousands read as k and a multiplier keeps 1 decimal.
 */
function cellLabel(r: BoardRow, short = false): string {
  const s =
    r.game === 'connections'
      ? r.score === 4 && r.stats.seconds !== undefined
        ? formatTime(r.stats.seconds)
        : `${r.stats.n ?? r.score}/4`
      : r.game === 'anthropeum'
        ? `${Math.round(r.score / 1000)}k`
        : resultLabel(r)
  if (!short) return s
  const n = Number(s.replace(/,/g, ''))
  if (n >= 1000) return `${Math.round(n / 100) / 10}k`
  return s.replace(/^(\d+)(?:\/\d+| m)$/, '$1').replace(/^(\d+\.\d)\d+×$/, '$1×')
}

/**
 * Returns the score the drawer shows in place of a completion mark: Krillion and Anthropeum read by their points.
 */
export function shownScore(r: BoardRow | undefined): string | undefined {
  return r && (r.game === 'krillion' || r.game === 'anthropeum') ? cellLabel(r) : undefined
}

export type PlayState = 'none' | 'started' | 'done'
const STATE_NAME: Record<PlayState, string> = { none: 'Not done', started: 'Started', done: 'Completed' }

/**
 * Tells how far a result is: Spelling Bee stays started until every word is found, and any other result is a
 * finished game.
 */
export function playState(r: BoardRow | undefined): PlayState {
  return !r ? 'none' : r.game === 'bee' && !r.stats.solved ? 'started' : 'done'
}

/**
 * Returns the words a player added to a collaborative game, which the drawer shows in place of a completion mark:
 * the Spelling Bee words they were first to find (all their words on a result saved before that was counted), or
 * the crossword words they filled in. Any other game has none.
 */
export function ownWords(r: BoardRow): number | undefined {
  return r.game === 'bee' ? (r.stats.own ?? r.stats.n ?? 0) : r.game === 'crossword' ? r.stats.n : undefined
}

/**
 * Names a collaborative result by the player's words and how far the shared game is.
 */
export function wordsLabel(r: BoardRow): string {
  const own = ownWords(r) ?? 0
  const words = `${own} ${own === 1 ? 'word' : 'words'}`
  return r.game === 'bee'
    ? `found ${words}${r.stats.own === undefined ? '' : ` of the ${r.stats.n ?? own} on their list`}`
    : `filled ${words} · ${r.score > 0 ? 'solved' : 'in progress'}`
}

/**
 * Draws a completion mark: an empty ring for not done, a half-filled ring for started and a filled check for
 * completed.
 */
export function Mark({ state, size = 18, label }: { state: PlayState; size?: number; label?: string }) {
  return (
    <svg
      role="img"
      aria-label={label ? `${label}: ${STATE_NAME[state]}` : STATE_NAME[state]}
      viewBox="0 0 20 20"
      width={size}
      height={size}
      className={`inline-block ${state === 'none' ? 'text-[var(--ink-border)]' : 'text-[var(--ink-text)]'}`}
    >
      <circle
        cx="10"
        cy="10"
        r="8"
        fill={state === 'done' ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
      />
      {state === 'started' && <path d="M10 2a8 8 0 0 1 0 16z" fill="currentColor" />}
      {state === 'done' && (
        <path
          d="M6 10.5l2.7 2.7L14 7.5"
          fill="none"
          stroke="var(--ink-bg)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}

type ScoreTableProps = {
  rows: BoardRow[]
  me: string | undefined
  /** The day query (`?d=`) added to each game link, or '' for today. */
  q: string
  /** Game wins per player that day, which puts the day's leader first. Without it the saved player comes first. */
  wins?: Map<string, number>
  /** Gives each name its player color dot. */
  color?: (name: string) => string
  /** The picked game, whose column stays highlighted. */
  game?: GameId | 'all'
  /** Shows a completion mark in each cell in place of the score. */
  marks?: boolean
  /** The shelf's games, 1 column each. */
  games: GameId[]
  /** With marks, games players started with no result yet, shown as started. */
  starts?: GameStart[]
}

/**
 * Renders the grid. The best result in each column, ties included, is bold, and the saved player's row is shaded.
 * Hovering a cell on a laptop shows the full result. With a picked or hovered game the other columns fade. With marks, cells
 * hold completion marks, own words or the 2 shown scores, and no result is bold.
 */
export default function ScoreTable({
  rows: allRows,
  me,
  q,
  wins,
  color,
  game = 'all',
  marks,
  games,
  starts = [],
}: ScoreTableProps) {
  const rows = allRows.filter((row) => games.includes(row.game))
  const started = (n: string, g: GameId) => !!marks && starts.some((s) => s.name === n && s.game === g)
  const best = new Map(games.map((g) => [g, rows.filter((r) => r.game === g).sort(compareResults)[0]]))
  const tip = useHoverTip()
  const count = (n: string) => rows.filter((r) => r.name === n).length
  // The shelf's collaborative games come last, and the first of them carries the rule that sets the segment apart.
  const together = games.filter((g) => COLLAB_IDS.includes(g))
  const rule = (g: GameId) => (g === together[0] ? 'border-l border-[var(--ink-border)]' : '')
  const names = [...new Set([...rows.map((r) => r.name), ...(marks ? starts.map((s) => s.name) : [])])].sort(
    (a, b) =>
      (wins ? (wins.get(b) ?? 0) - (wins.get(a) ?? 0) : Number(b === me) - Number(a === me)) ||
      count(b) - count(a) ||
      a.localeCompare(b),
  )
  // The name column hugs its longest name, and the icons, marks and score text grow with the room each game column
  // gets beside it, so every game fits on 1 row (a box that is still too narrow scrolls sideways).
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [nameW, setNameW] = useState(0)
  const loaded = names.length > 0
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth)
      setNameW(Math.round(el.querySelector('th[scope=row]')?.getBoundingClientRect().width ?? 0))
    })
    ro.observe(el)
    el.querySelectorAll('th[scope=row]').forEach((th) => ro.observe(th))
    return () => ro.disconnect()
  }, [loaded])
  const chunks = [games]
  // A narrow box (a phone) caps names shorter. Names stay at least as large as the scores: 14px wherever each game
  // gets 33px of the whole box, else 13px. That rule ignores the name column, so the size never feeds back into it.
  const narrow = width > 0 && width < 480
  const roomy = !width || width / games.length >= 33
  const per = width && nameW ? (width - nameW) / games.length : 48
  const tight = per < 30
  const size = Math.max(14, Math.min(24, Math.floor(per - (tight ? 6 : 10))))
  const [hot, setHot] = useState<GameId | null>(null)
  const lit = hot ?? (game === 'all' ? null : game)
  return (
    <div ref={box} className="-mx-1 overflow-x-auto">
      <table
        className={`w-full border-separate border-spacing-0 ${per < 25 ? 'text-[10px]' : tight ? 'text-[11px]' : 'text-xs'}`}
      >
        {chunks.map((band, b) => {
          const shared = band.filter((g) => together.includes(g))
          return (
            <tbody key={band.join()}>
              {shared.length > 0 && (
                <tr>
                  <td colSpan={band.length - shared.length + 1} />
                  <th
                    scope="colgroup"
                    colSpan={shared.length}
                    className={`relative h-4 font-normal text-[var(--ink-muted)] uppercase ${rule(shared[0]!)}`}
                  >
                    {/* The label floats so it never widens the columns under it, and in a tight grid it ends at the right edge. */}
                    <span
                      className={`absolute inset-x-0 top-0 flex whitespace-nowrap ${tight ? 'justify-end text-[9px] tracking-tight' : 'justify-center text-[10px] tracking-wide'}`}
                    >
                      Together
                    </span>
                  </th>
                </tr>
              )}
              <tr>
                <th scope="col" className={b ? 'pt-3' : ''}>
                  <span className="sr-only">Player</span>
                </th>
                {band.map((g) => {
                  return (
                    <th
                      key={g}
                      scope="col"
                      className={`pb-1.5 font-normal ${b && !shared.length ? 'pt-3' : ''} ${rule(g)}`}
                    >
                      <Link
                        href={GAMES[g].url + q}
                        aria-label={`Play ${GAMES[g].title}`}
                        {...tip.on(`Play ${GAMES[g].title}`)}
                        onMouseEnter={() => setHot(g)}
                        onMouseLeave={() => setHot(null)}
                        className={
                          `inline-block rounded-lg border-b-2 ${tight ? 'p-0.5' : 'p-1'} ` +
                          (lit === g ? 'border-[var(--game-color)] bg-[var(--ink-paper)]' : 'border-transparent')
                        }
                      >
                        <Image
                          src={`/doodles/notebook/${g}.svg`}
                          alt=""
                          width={24}
                          height={24}
                          className="mx-auto max-w-none"
                          style={{ width: size, height: size }}
                        />
                      </Link>
                    </th>
                  )
                })}
              </tr>
              {names.map((n) => (
                <tr key={n} className={n === me ? 'bg-[var(--ink-paper)]' : ''}>
                  <th
                    scope="row"
                    {...tip.on(n)}
                    className={`w-px rounded-l-md py-1.5 pr-1.5 text-left font-medium ${roomy ? 'pl-2 text-sm' : 'pl-1 text-[13px]'}`}
                  >
                    <span className={`flex w-max items-center ${roomy ? 'gap-1.5' : 'gap-1'}`}>
                      {color && (
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color(n) }} />
                      )}
                      {/* A long name stops at about 10 characters (12 on a wide box) and ends in an ellipsis. */}
                      <span className={`truncate ${narrow ? 'max-w-[10ch]' : 'max-w-[12ch]'}`}>{n}</span>
                    </span>
                  </th>
                  {band.map((g, i) => {
                    const r = rows.find((x) => x.name === n && x.game === g)
                    const top = !marks && r && compareResults(r, best.get(g)!) === 0
                    const edge = i === band.length - 1 ? 'rounded-r-md' : ''
                    return (
                      <td
                        key={g}
                        className={
                          `${per < 22 ? 'px-0' : tight ? 'px-px' : 'px-0.5'} py-1.5 text-center leading-tight tabular-nums transition-opacity ${edge} ${rule(g)} ` +
                          `${lit && lit !== g ? 'opacity-35' : ''} ` +
                          (top ? 'font-semibold text-[var(--ink-text)]' : 'text-[var(--ink-muted)]')
                        }
                      >
                        {marks && r && ownWords(r) !== undefined ? (
                          <span
                            className="font-semibold text-[var(--ink-text)]"
                            {...tip.on(`${n} · ${GAMES[g].title} · ${wordsLabel(r)}`)}
                          >
                            {ownWords(r)}
                          </span>
                        ) : marks && shownScore(r) ? (
                          <span
                            className="font-semibold whitespace-nowrap text-[var(--ink-text)]"
                            {...tip.on(`${n} · ${GAMES[g].title} · ${resultLabel(r!)} ${GAMES[g].unit}`)}
                          >
                            {shownScore(r)}
                          </span>
                        ) : marks ? (
                          <span
                            {...tip.on(
                              `${n} · ${GAMES[g].title} · ${STATE_NAME[!r && started(n, g) ? 'started' : playState(r)]}`,
                            )}
                          >
                            <Mark
                              state={!r && started(n, g) ? 'started' : playState(r)}
                              size={Math.max(16, Math.min(20, Math.floor(per - 8)))}
                            />
                          </span>
                        ) : r ? (
                          <span
                            className="whitespace-nowrap"
                            {...tip.on(
                              <>
                                {n} · {GAMES[g].title}
                                <span className="block font-semibold">
                                  {resultLabel(r)}
                                  {top && ' · best'}
                                </span>
                              </>,
                            )}
                          >
                            {cellLabel(r, tight)}
                          </span>
                        ) : (
                          '–'
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          )
        })}
      </table>
      {tip.el}
    </div>
  )
}
