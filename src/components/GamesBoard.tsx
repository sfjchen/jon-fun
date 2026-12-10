'use client'

/**
 * Leaderboard for the anytime games on the home page, beside the Daily one. Solo boards (24 practice solves, SET
 * full-deck clears) count the viewer's board group like Daily scores. Group boards (24 and SET rooms, Hold'em hands)
 * count every room. Also exports the Daily | Beta | Any shelf tabs shared with the Daily board.
 */

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { MatchRow } from '@/app/api/match-results/route'
import { Info } from '@/components/daily/DayNav'
import { HomeLink } from '@/components/HomeLink'
import { formatTime, PUBLIC_GROUP, SHELVES, boardName, type Shelf } from '@/lib/results'
import { HOME_ITEMS } from '@/lib/site-links'
import { usePlayer } from '@/lib/use-player'
import { playSound } from '@/lib/sound'

const muted = 'text-[var(--ink-muted)]'

/**
 * Renders the leaderboard's Daily | Beta | Any shelf tabs. Daily and Beta keep the picked day, Any opens this board.
 */
export function ShelfTabs({ shelf, day }: { shelf: Shelf | 'any'; day?: string }) {
  const router = useRouter()
  const tabs = [
    ['daily', SHELVES.daily.title, 'The main daily games', ''],
    ['beta', SHELVES.beta.title, 'Games still being built', '&shelf=beta'],
    ['any', 'Any', 'Anytime games: 24, Set and Poker', ''],
  ] as const
  return (
    <div role="tablist" aria-label="Shelf" className="mr-auto flex shrink-0 rounded-full bg-[var(--ink-paper)] p-0.5">
      {tabs.map(([id, title, tip, q]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === shelf}
          title={tip}
          onClick={() => {
            playSound('flip')
            router.push(id === 'any' ? '/leaderboards?shelf=any' : `/leaderboards?${day ? `d=${day}` : ''}${q}`, {
              scroll: false,
            })
          }}
          className={
            'press min-h-8 rounded-full px-3 py-1 text-xs font-semibold ' +
            (id === shelf ? 'bg-[var(--ink-text)] text-[var(--ink-bg)]' : muted)
          }
        >
          {title}
        </button>
      ))}
    </div>
  )
}

/**
 * Formats milliseconds as whole seconds like every other game time, or a dash when missing.
 */
const sec = (ms: number | null) => (ms == null ? '—' : `${Math.round(ms / 1000)}s`)

/**
 * Formats milliseconds as m:ss, or a dash when missing.
 */
const clock = (ms: number | null) => (ms == null ? '—' : formatTime(Math.round(ms / 1000)))

/**
 * Orders missing times after every real one.
 */
const fast = (ms: number | null) => ms ?? Infinity

type Board = {
  mode: MatchRow['mode']
  game: MatchRow['game']
  id: string
  title: string
  note: string
  cols: [string, (r: MatchRow) => string | number][]
  sort: (a: MatchRow, b: MatchRow) => number
}

const SOLO: Board[] = [
  {
    mode: 'solo',
    game: '24',
    id: '24',
    title: '24',
    note: 'Practice solves, without the shown solution',
    cols: [
      ['Solves', (r) => r.played],
      ['Best', (r) => sec(r.bestMs)],
      ['Avg', (r) => sec(r.avgMs)],
    ],
    sort: (a, b) => b.played - a.played || fast(a.bestMs) - fast(b.bestMs),
  },
  {
    mode: 'solo',
    game: 'set',
    id: 'set',
    title: 'Set',
    note: 'Full-deck clears, timed without hints',
    cols: [
      ['Best', (r) => clock(r.bestMs)],
      ['Avg', (r) => clock(r.avgMs)],
      ['Clears', (r) => r.played],
    ],
    sort: (a, b) => fast(a.bestMs) - fast(b.bestMs) || b.played - a.played,
  },
]
const GROUP: Board[] = [
  {
    mode: 'group',
    game: '24',
    id: '24',
    title: '24',
    note: 'Room wins',
    cols: [
      ['Wins', (r) => r.wins],
      ['Games', (r) => r.played],
      ['Best', (r) => sec(r.bestMs)],
    ],
    sort: (a, b) => b.wins - a.wins || b.wins / b.played - a.wins / a.played,
  },
  {
    mode: 'group',
    game: 'set',
    id: 'set',
    title: 'Set',
    note: 'Room wins',
    cols: [
      ['Wins', (r) => r.wins],
      ['Games', (r) => r.played],
      ['Sets', (r) => r.sets],
    ],
    sort: (a, b) => b.wins - a.wins || b.sets - a.sets,
  },
  {
    mode: 'group',
    game: 'poker',
    id: 'poker',
    title: "Hold'em",
    note: 'Hands won, chips from pots',
    cols: [
      ['Won', (r) => r.wins],
      ['Chips', (r) => r.total.toLocaleString()],
      ['Hands', (r) => r.played],
    ],
    sort: (a, b) => b.wins - a.wins || b.total - a.total,
  },
]
const TOP = 10

/**
 * Renders 1 game's table: the top 10 by its metric, plus the viewer's row when it ranks lower.
 */
function BoardCard({ board, rows, me }: { board: Board; rows: MatchRow[] | null; me: string }) {
  const item = HOME_ITEMS.find((i) => i.id === board.id)!
  const title = board.title
  const own = (rows ?? []).filter((r) => r.mode === board.mode && r.game === board.game).sort(board.sort)
  const shown = own.filter((r, i) => i < TOP || r.name.toLowerCase() === me)
  return (
    <section
      aria-label={`${title} ${board.mode}`}
      className="rounded-xl border border-[var(--ink-border)] bg-[var(--ink-bg)] p-3 sm:p-4"
    >
      <Link href={item.href} prefetch={false} className="flex items-center gap-2 px-1">
        <Image src={item.icon} alt="" width={24} height={24} className="h-6 w-6" />
        <span className="font-semibold">{title}</span>
        <span className={`min-w-0 truncate text-xs ${muted}`}>{board.note}</span>
      </Link>
      {!rows ? (
        <div
          role="status"
          aria-label="Loading results"
          className="mt-2 h-16 animate-pulse rounded-md bg-[var(--ink-border)]/40"
        />
      ) : !own.length ? (
        <p className={`px-1 pt-2 text-sm ${muted}`}>
          Nobody yet.{' '}
          <Link href={item.href} prefetch={false} className="underline">
            Play {title}
          </Link>
        </p>
      ) : (
        <table className="mt-1 w-full text-left text-sm tabular-nums [&_td]:px-1.5 [&_td]:py-2 [&_th]:px-1.5 [&_th]:py-1.5 [&_th]:font-normal">
          <thead className={`text-xs ${muted}`}>
            <tr>
              <th className="w-8">#</th>
              <th>Player</th>
              {board.cols.map(([label]) => (
                <th key={label} className="w-14 text-right sm:w-20">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              // Equal results share a rank, and the top 3 ranks get medals.
              const rank = own.findIndex((o) => board.sort(o, r) === 0) + 1
              return (
                <tr key={r.name} className={r.name.toLowerCase() === me ? 'bg-[var(--ink-paper)]' : ''}>
                  <td className={`rounded-l-lg ${muted}`}>{['🥇', '🥈', '🥉'][rank - 1] ?? rank}</td>
                  <td className="max-w-0 truncate font-medium">{r.name}</td>
                  {board.cols.map(([label, value], i) => (
                    <td
                      key={label}
                      className={`text-right ${i === 0 ? 'font-semibold' : ''} ${i === board.cols.length - 1 ? 'rounded-r-lg' : ''}`}
                    >
                      {value(r)}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

/**
 * Loads every board for the viewer's group and window, and renders the Solo and Group sections.
 */
export function GamesBoard() {
  const player = usePlayer()
  const me = player?.name.toLowerCase() ?? ''
  const group = player?.group ?? PUBLIC_GROUP
  const [days, setDays] = useState(30)
  const [res, setRes] = useState<{ key: string; rows: MatchRow[] } | null>(null)
  const key = `${group}:${days}`
  useEffect(() => {
    let live = true
    fetch(`/api/match-results?group=${encodeURIComponent(group)}&days=${days}`)
      .then((r) => r.json())
      .then((d: { rows?: MatchRow[] }) => d.rows ?? [])
      .catch(() => [])
      .then((rows) => live && setRes({ key, rows }))
    return () => {
      live = false
    }
  }, [key, group, days])
  const rows = res?.key === key ? res.rows : null
  return (
    <section className="scores-hub mx-auto max-w-xl space-y-4" data-testid="games-board">
      <header className="space-y-2 border-b border-[var(--ink-border)] pb-3">
        <div className="daily-heading flex min-h-12 items-center gap-1 sm:gap-2">
          <HomeLink className="inline-flex h-10 w-10 shrink-0 items-center justify-center" />
          <h1 className="mr-auto min-w-0 truncate font-lora text-xl font-bold md:text-2xl">Leaderboard</h1>
          <Info>
            <ul className="space-y-2">
              <li>
                <strong>Solo:</strong> 24 counts practice solves where the solution was not shown, ranked by solves. Set
                counts full-deck clears, ranked by the best time without hints. Both file under your name and group,
                like Daily scores.
              </li>
              <li>
                <strong>Group:</strong> 24 and Set rooms count the winners of each finished room. Hold&apos;em counts
                each hand the host pays out, with its pot as chips won.
              </li>
            </ul>
          </Info>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <ShelfTabs shelf="any" />
          <span className={`min-w-0 flex-1 truncate ${muted}`}>
            {player
              ? `${player.name}${group === PUBLIC_GROUP ? '' : ` · ${boardName(group)}`}`
              : 'Add a name on Daily to save solo runs'}
          </span>
          <button
            type="button"
            className={`press shrink-0 px-1 py-2 underline ${muted}`}
            aria-label={`Show ${days ? 'all time' : 'last 30 days'}`}
            onClick={() => setDays(days ? 0 : 30)}
          >
            {days ? 'Last 30 days' : 'All time'} ⇄
          </button>
        </div>
      </header>
      {(
        [
          ['Solo', SOLO],
          ['Group', GROUP],
        ] as const
      ).map(([heading, boards]) => (
        <div key={heading} className="space-y-2">
          <h2 className="px-1 font-lora text-lg font-semibold">{heading}</h2>
          {boards.map((b) => (
            <BoardCard key={`${b.mode}:${b.id}`} board={b} rows={rows} me={me} />
          ))}
        </div>
      ))}
    </section>
  )
}
