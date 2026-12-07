'use client'

/*
 * Score grid shared by the Daily drawer and the leaderboard: a row per player and a column per daily game, headed by
 * the game's doodle and a dash where a player has no result. A shelf's collaborative games sit last under a
 * "Together" head, past a rule. The drawer shows a completion mark in each cell, except the score for Krillion and
 * Anthropeum and the words a player added for the collaborative games. The leaderboard shows the score. A grid too
 * wide for its box (the 12 Beta games on a phone) wraps its columns into 2 or more stacked bands, each with its own
 * icon row, so every column keeps its full width.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
 * and Anthropeum rounds to thousands, so every column stays a similar width.
 */
function cellLabel(r: BoardRow): string {
  if (r.game === 'connections')
    return r.score === 4 && r.stats.seconds !== undefined ? formatTime(r.stats.seconds) : `${r.stats.n ?? r.score}/4`
  if (r.game === 'anthropeum') return `${Math.round(r.score / 1000)}k`
  return resultLabel(r)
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
  /** The picked game, and the handler that turns the column heads into game filter buttons instead of links. */
  game?: GameId | 'all'
  onGame?: (g: GameId) => void
  /** Shows a completion mark in each cell in place of the score. */
  marks?: boolean
  /** The shelf's games, 1 column each. */
  games: GameId[]
  /** With marks, games players started with no result yet, shown as started. */
  starts?: GameStart[]
}

/**
 * Renders the grid. The best result in each column, ties included, is bold, and the saved player's row is shaded.
 * Hovering a cell on a laptop shows the full result. With a picked game the other columns fade. With marks, cells
 * hold completion marks, own words or the 2 shown scores, and no result is bold.
 */
export default function ScoreTable({
  rows: allRows,
  me,
  q,
  wins,
  color,
  game = 'all',
  onGame,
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
  // The grid wraps into 1 more band each time it overflows its box, and starts over at 1 band when the box width, the
  // games or the results change, so a wider screen or narrower scores fold it back up.
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const key = `${width}|${games.join()}|${rows.length}|${names.length}`
  const [fit, setFit] = useState({ key, bands: 1 })
  const bands = fit.key === key ? fit.bands : 1
  useLayoutEffect(() => {
    const el = box.current
    if (el && width && el.scrollWidth > el.clientWidth + 1 && bands < games.length) setFit({ key, bands: bands + 1 })
  }, [key, bands, width, games.length])
  const per = Math.ceil(games.length / bands)
  const chunks = Array.from({ length: Math.ceil(games.length / per) }, (_, i) => games.slice(i * per, (i + 1) * per))
  return (
    <div ref={box} className="-mx-1 overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-xs">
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
                    className={`pb-0.5 text-center text-[10px] font-normal tracking-wide text-[var(--ink-muted)] uppercase ${rule(shared[0]!)}`}
                  >
                    Together
                  </th>
                </tr>
              )}
              <tr>
                <th scope="col" className={b ? 'pt-3' : ''}>
                  <span className="sr-only">Player</span>
                </th>
                {band.map((g) => {
                  const icon = (
                    <Image
                      src={`/doodles/notebook/${g}.svg`}
                      alt=""
                      width={24}
                      height={24}
                      className="mx-auto h-5 w-5 max-w-none sm:h-6 sm:w-6"
                    />
                  )
                  return (
                    <th
                      key={g}
                      scope="col"
                      className={`pb-1.5 font-normal ${b && !shared.length ? 'pt-3' : ''} ${rule(g)}`}
                    >
                      {onGame ? (
                        <button
                          type="button"
                          aria-label={GAMES[g].title}
                          aria-pressed={game === g}
                          onClick={() => onGame(g)}
                          {...tip.on(game === g ? 'Show all games' : GAMES[g].title)}
                          className={
                            'rounded-lg border-b-2 p-1 hover:bg-[var(--ink-paper)] sm:p-1.5 ' +
                            (game === g ? 'border-[var(--game-color)] bg-[var(--ink-paper)]' : 'border-transparent')
                          }
                        >
                          {icon}
                        </button>
                      ) : (
                        <Link
                          href={GAMES[g].url + q}
                          aria-label={GAMES[g].title}
                          className="inline-block"
                          {...tip.on(`Play ${GAMES[g].title}`)}
                        >
                          {icon}
                        </Link>
                      )}
                    </th>
                  )
                })}
              </tr>
              {names.map((n) => (
                <tr key={n} className={n === me ? 'bg-[var(--ink-paper)]' : ''}>
                  <th scope="row" {...tip.on(n)} className="rounded-l-md px-1 py-1.5 text-left text-sm font-medium">
                    <span className={`flex items-center gap-1.5 ${color ? 'max-w-[6.5rem]' : 'max-w-[5.5rem]'}`}>
                      {color && (
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color(n) }} />
                      )}
                      <span className="truncate">{n}</span>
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
                          `px-0.5 py-1.5 text-center leading-tight tabular-nums transition-opacity ${edge} ${rule(g)} ` +
                          `${game !== 'all' && game !== g ? 'opacity-35' : ''} ` +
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
                            <Mark state={!r && started(n, g) ? 'started' : playState(r)} size={16} />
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
                            {cellLabel(r)}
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
