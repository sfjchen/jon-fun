'use client'

/**
 * Renders the Spelling Bee game: daily puzzle with archive navigation, practice puzzles, honeycomb input,
 * rank progress, found-word list, hints and yesterday's answers. Progress saves per puzzle in localStorage.
 * The word list, practice bank and past-hive dates load only when practice or the picker asks for them.
 */

import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shuffle } from '@/lib/random'
import {
  PUBLIC_GROUP,
  RESULTS_CHANGED,
  getPlayer,
  logResult,
  markPracticeIfFuture,
  isPracticeResult,
  onLiveRefresh,
} from '@/lib/results'
import { useDeviceName } from '@/lib/use-device-name'
import { HereDot, usePresence } from '@/lib/presence'
import { NYT_FIRST_DAY, playableDay, shiftDay, siteDay, validDay } from '@/lib/daily'
import { usePlayDay } from '@/lib/play-day'
import { useDailyPuzzle } from '@/lib/use-daily-puzzle'
import { GAME_KEYS } from '@/lib/game-keys'
import DayNav, { action } from '@/components/daily/DayNav'
import {
  RANKS,
  check,
  hints,
  isPangram,
  makePuzzle,
  praise,
  BEE_MAX_ENTRY_LENGTH,
  rankIdx,
  rankMins,
  score,
  type Puzzle,
} from '@/lib/spelling-bee'

type HistoricalPuzzle = Puzzle & { date: string }
type Words = { words: string[]; bank: string[] }
type Modal = 'yesterday' | 'ranks' | 'stats' | null

const YELLOW = '#f7da21'
const GRAY = '#e7e7e7'
const HEX = 'M-50 0 L-25 -43.3 L25 -43.3 L50 0 L25 43.3 L-25 43.3 Z'
/** Hex cell centers: center first, then clockwise from the top. */
const CELLS: [number, number][] = [
  [0, 0],
  [0, -92],
  [80, -46],
  [80, 46],
  [0, 92],
  [-80, 46],
  [-80, -46],
]
let wordsCache: Promise<Words> | null = null
let daysCache: Promise<string[]> | null = null

/**
 * Loads the word list and practice bank once, only when a practice hive is asked for. A failed load is retried
 * on the next call.
 */
function loadWords() {
  wordsCache ??= Promise.all([
    fetch('/spelling-bee/words.txt').then((r) => r.text()),
    fetch('/spelling-bee/puzzles.json').then((r) => r.json() as Promise<string[]>),
  ]).then(([w, bank]) => ({ words: w.split('\n'), bank }))
  wordsCache.catch(() => {
    wordsCache = null
  })
  return wordsCache
}

/**
 * Renders the past-hive picker. It sits in the info panel, so the list of dates loads only when that panel opens.
 */
function PastHives({ archive, go }: { archive: string | null; go: (q: string) => void }) {
  const [days, setDays] = useState<string[]>([])
  useEffect(() => {
    daysCache ??= fetch('/puzzle-archives/bee/index.json').then((r) => (r.ok ? (r.json() as Promise<string[]>) : []))
    daysCache.then(setDays, () => {
      daysCache = null
    })
  }, [])
  return (
    <label className="block" style={{ color: 'var(--ink-muted)' }}>
      Play a past hive{days.length ? ` (${days.length})` : ''}
      <select
        aria-label="Archive hive"
        value={archive ?? ''}
        onChange={(e) => go(e.target.value ? `?a=${e.target.value}` : '')}
        className="mt-1 block w-full rounded border bg-[var(--ink-paper)] p-2"
      >
        <option value="">{days.length ? 'Choose a date…' : 'Loading dates…'}</option>
        {[...days].reverse().map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * Reads the saved found words for a puzzle id.
 */
function loadFound(id: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(`sb:${id}`) ?? '[]') as string[]
  } catch {
    return []
  }
}

/**
 * Fetches the words everyone on this player's board found on a day, or none without a connection. A visitor with
 * no name yet reads the public board.
 */
async function remoteFound(day: string): Promise<string[]> {
  try {
    const r = await fetch('/api/spelling-bee/words', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group: getPlayer()?.group ?? PUBLIC_GROUP, day }),
    })
    return r.ok ? ((await r.json()).words as string[]) : []
  } catch {
    return []
  }
}

/**
 * Renders this browser's daily stats (days played, average words found, current streak) and a copy-to-share button.
 */
function Stats({ now, share }: { now: string; share: string }) {
  const [copied, setCopied] = useState('')
  const days = new Map<string, number>()
  try {
    Object.keys(localStorage).forEach((k) => {
      const m = /^sb:(\d{4}-\d{2}-\d{2}):[a-z]{7}$/.exec(k)
      const n = m ? loadFound(k.slice(3)).length : 0
      if (n) days.set(m![1]!, n)
    })
  } catch {}
  let streak = 0
  for (let d = days.has(now) ? now : shiftDay(now, -1); days.has(d); d = shiftDay(d, -1)) streak++
  const cells: [string, number][] = [
    ['Days played', days.size],
    ['Avg words', days.size ? Math.round([...days.values()].reduce((a, b) => a + b, 0) / days.size) : 0],
    ['Day streak', streak],
  ]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        {cells.map(([l, v]) => (
          <div key={l}>
            <p className="text-2xl font-bold tabular-nums">{v}</p>
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              {l}
            </p>
          </div>
        ))}
      </div>
      <button
        className="w-full rounded-full border px-5 py-2.5 text-[15px] font-medium"
        style={{ borderColor: '#dcdcdc' }}
        data-hotkey="s"
        onClick={() =>
          navigator.clipboard.writeText(share).then(
            () => setCopied('Copied!'),
            () => setCopied('Copy failed'),
          )
        }
      >
        {copied || 'Copy result to share'}
      </button>
    </div>
  )
}

/**
 * Renders a centered dialog with a title and a close button.
 */
function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl p-5 shadow-xl"
        style={{ background: 'var(--ink-bg)', color: 'var(--ink-text)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-lora text-lg font-semibold">{title}</h2>
          <button data-hotkey="Escape" onClick={onClose} aria-label="Close" className="px-2 text-xl leading-none">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/**
 * Renders a word list in columns, bolding pangrams and linking each word to its dictionary entry.
 */
function WordList({ words, found }: { words: string[]; found?: Set<string> }) {
  return (
    <ul className="columns-2 gap-6 text-[15px] sm:columns-3">
      {[...words].sort().map((w) => (
        <li key={w} className="break-inside-avoid border-b py-1" style={{ borderColor: 'var(--ink-border)' }}>
          <a
            href={`https://www.merriam-webster.com/dictionary/${w}`}
            target="_blank"
            rel="noreferrer"
            className={`capitalize hover:underline ${isPangram(w) ? 'font-bold' : ''}`}
            style={{ color: found && !found.has(w) ? 'var(--ink-muted)' : 'inherit' }}
          >
            {w}
          </a>
        </li>
      ))}
    </ul>
  )
}

/**
 * Renders the hint grid and two-letter list for the words still left to find.
 */
function Hints({ pz, found }: { pz: Puzzle; found: string[] }) {
  const left = pz.answers.filter((w) => !found.includes(w))
  const { lens, grid, two } = hints(left)
  const pgLeft = pz.pangrams.filter((w) => !found.includes(w)).length
  const cell = 'px-1 py-px text-center tabular-nums sm:px-1.5 sm:py-0.5'
  return (
    <div className="space-y-2 text-xs sm:text-sm">
      <p>
        {left.length} words, {pz.max - found.reduce((s, w) => s + score(w), 0)} points and {pgLeft} pangram
        {pgLeft === 1 ? '' : 's'} left.
      </p>
      {left.length > 0 && (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
          <table className="font-mono">
            <thead>
              <tr>
                <th />
                {lens.map((l) => (
                  <th key={l} className={cell}>
                    {l}
                  </th>
                ))}
                <th className={cell}>Σ</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(grid)
                .sort()
                .map(([c, row]) => (
                  <tr key={c}>
                    <th className={`${cell} uppercase`}>{c}</th>
                    {lens.map((l) => (
                      <td key={l} className={cell}>
                        {row[l] ?? '-'}
                      </td>
                    ))}
                    <td className={`${cell} font-semibold`}>{Object.values(row).reduce((s, n) => s + n, 0)}</td>
                  </tr>
                ))}
              <tr className="border-t font-semibold" style={{ borderColor: 'var(--ink-border)' }}>
                <th className={cell}>Σ</th>
                {lens.map((l) => (
                  <td key={l} className={cell}>
                    {left.filter((w) => w.length === l).length}
                  </td>
                ))}
                <td className={cell}>{left.length}</td>
              </tr>
            </tbody>
          </table>
          <ul className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-x-2 gap-y-0.5 font-mono uppercase">
            {Object.keys(two)
              .sort()
              .map((k) => (
                <li key={k} className="whitespace-nowrap">
                  {k}-{two[k]}
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * Renders the full game page.
 */
export default function SpellingBee() {
  const router = useRouter()
  const params = useSearchParams()
  const [wb, setWb] = useState<Words | null>(null)
  const [err, setErr] = useState(false)
  const [found, setFound] = useState<string[]>([])
  const [hintsOpen, setHintsOpen] = useState(false)
  const hintsRef = useRef<HTMLElement>(null)
  // Brings the opened hints into view on a phone, where they sit under the hive.
  useEffect(() => {
    if (hintsOpen) hintsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [hintsOpen])
  const [entry, setEntry] = useState('')
  const [order, setOrder] = useState([0, 1, 2, 3, 4, 5])
  const [toast, setToast] = useState<{ msg: string; ok: boolean; pts?: number } | null>(null)
  const [shake, setShake] = useState(false)
  const [modal, setModal] = useState<Modal>(null)
  const [open, setOpen] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [giveUp, setGiveUp] = useState(false)
  const [crowd, setCrowd] = useState<{ players: number; genius: number } | null>(null)
  const tRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const now = siteDay()
  const p = params.get('p')
  const practice = p && /^[a-rt-z]{7}$/.test(p) && new Set(p).size === 7 ? p : null
  const archive = params.get('a')
  const requested = params.get('d')
  const date = usePlayDay(playableDay('bee', requested) ? requested : null, 'bee')

  useEffect(() => {
    if (practice) loadWords().then(setWb, () => setErr(true))
  }, [practice])

  const selectedDay = validDay(archive) ? archive : date
  const { data: official, error: officialError, retry } = useDailyPuzzle<HistoricalPuzzle>('bee', selectedDay)
  const [previousError, setPreviousError] = useState('')
  const [previous, setPrevious] = useState<HistoricalPuzzle | null>(null)
  useEffect(() => {
    const yesterday = shiftDay(date, -1)
    if (modal !== 'yesterday' || previous?.date === yesterday) return
    const controller = new AbortController()
    fetch(`/api/daily/bee?d=${yesterday}`, { signal: controller.signal })
      .then(async (r) => {
        if (r.ok) {
          setPrevious((await r.json()).puzzle)
          setPreviousError('')
        } else setPreviousError('The original previous hive is unavailable.')
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreviousError('Could not load the previous hive.')
      })
    return () => controller.abort()
  }, [modal, date, previous])

  const pz = useMemo(() => {
    if (practice && !wb) return null
    const made = practice && wb && makePuzzle(practice, wb.words)
    return made && made.pangrams.length && made.answers.length >= 5 ? made : (official?.puzzle ?? null)
  }, [wb, practice, official])
  const isPractice = !!pz && (pz.id === practice || (pz as HistoricalPuzzle).date === archive)
  const key = pz && (isPractice ? `p:${archive ?? 'random'}:${pz.id}` : `${date}:${pz.id}`)

  // Whether this browser has added a word of its own to the day's shared list.
  const [mine, setMine] = useState(false)
  const [cur, setCur] = useState<string | null>(null)
  if (key !== cur) {
    setCur(key)
    setFound(key ? loadFound(key).filter((w) => pz?.answers.includes(w)) : [])
    setEntry('')
    try {
      setRevealed(Boolean(key && localStorage.getItem(`sb:revealed:${key}`)))
    } catch {
      setRevealed(false)
    }
    try {
      setMine(Boolean(key && localStorage.getItem(`sb:mine:${key}`)))
    } catch {
      setMine(false)
    }
    setCrowd(null)
  }

  // Merges in the words everyone on the board has found, on load and on every live refresh, so an open page picks
  // up a friend's or a phone's words without a reload. The saved list is re-read when the reply lands, so a word typed
  // meanwhile is kept.
  const [name] = useDeviceName()
  // The daily hive is shared with the player's board, or the public board before a name is set.
  const together = !isPractice
  useEffect(() => {
    if (!pz || !key || isPractice) return
    let live = true
    const pull = () =>
      void remoteFound(date).then((ws) => {
        const f = loadFound(key),
          add = ws.filter((w) => pz.answers.includes(w) && !f.includes(w))
        if (!live || !add.length) return
        const nf = [...f, ...add]
        try {
          localStorage.setItem(`sb:${key}`, JSON.stringify(nf))
        } catch {}
        setFound(nf)
      })
    pull()
    const stop = onLiveRefresh(pull)
    return () => {
      live = false
      stop()
    }
  }, [pz, key, isPractice, date, name])
  const [ydFound, setYdFound] = useState<string[]>([])
  useEffect(() => {
    if (modal !== 'yesterday') return
    let live = true
    void remoteFound(shiftDay(date, -1)).then((ws) => {
      if (live) setYdFound(ws)
    })
    return () => {
      live = false
    }
  }, [modal, date, name])
  // Sends this browser's earlier days once, so words found before devices shared them reach the others.
  useEffect(() => {
    try {
      if (!name || localStorage.getItem('sb:shared')) return
      for (const k of Object.keys(localStorage)) {
        const day = /^sb:(\d{4}-\d{2}-\d{2}):[a-z]{7}$/.exec(k)?.[1],
          ws = loadFound(k.slice(3))
        if (day && day < now && ws.length && !localStorage.getItem(`sb:revealed:${k.slice(3)}`))
          logResult(
            'bee',
            ws.reduce((s, w) => s + score(w), 0),
            ws.length,
            day,
            { moves: ws },
          )
      }
      localStorage.setItem('sb:shared', '1')
    } catch {}
  }, [name, now])

  const pts = found.reduce((s, w) => s + score(w), 0)
  const rk = pz ? rankIdx(pts, pz.max) : 0
  const mins = pz ? rankMins(pz.max) : []
  const letters = pz ? [pz.center, ...order.map((i) => pz.outer[i])] : []

  const flash = useCallback((msg: string, ok: boolean, p?: number) => {
    clearTimeout(tRef.current)
    setToast(p ? { msg, ok, pts: p } : { msg, ok })
    if (!ok) setShake(true)
    tRef.current = setTimeout(
      () => {
        setToast(null)
        setShake(false)
        if (!ok) setEntry('')
      },
      ok ? 1100 : 700,
    )
  }, [])

  // Shows who else has today's hive open with the latest word each one found, and takes in a word the moment one of
  // them finds it.
  const [tab] = useState(() => crypto.randomUUID())
  const [last, setLast] = useState<{ key: string; word: string } | null>(null)
  const { peers, note } = usePresence<{ word: string | null }, { word: string }>(
    together && pz && key ? `presence:bee:${getPlayer()?.group ?? PUBLIC_GROUP}:${date}` : null,
    { key: tab, name: name.trim() || 'Guest' },
    { word: last?.key === key ? last.word : null },
    ({ name: who, word }) => {
      if (!pz || !key || !pz.answers.includes(word)) return
      const f = loadFound(key)
      if (f.includes(word)) return
      const nf = [...f, word]
      try {
        localStorage.setItem(`sb:${key}`, JSON.stringify(nf))
      } catch {}
      setFound(nf)
      flash(`${who} found ${word[0]!.toUpperCase()}${word.slice(1)}`, true)
    },
  )
  // 1 entry per name, with a word from whichever of that player's tabs found one.
  const playing = new Map<string, string | null>()
  for (const p of peers) if (p.name !== (name.trim() || 'Guest') && !playing.get(p.name)) playing.set(p.name, p.word)
  const here = [...playing].map(([who, word]) => ({ who, word }))

  const n = found.length
  useEffect(() => {
    // The found list holds the whole board's words, so a result is saved only once this player has added a word.
    if (!pz || isPractice || revealed || pts <= 0 || !mine) return
    const t = setTimeout(
      () =>
        logResult('bee', pts, n, date, {
          moves: found,
          max: pz.max,
          solved: pts === pz.max,
          puzzleId: pz.id,
          sourceDate: (pz as HistoricalPuzzle).date,
        }),
      1500,
    )
    return () => clearTimeout(t)
  }, [pz, n, found, pts, isPractice, revealed, date, mine])
  // Counts the named players on this board for the day, again whenever this browser's own result is saved.
  useEffect(() => {
    if (!key || isPractice) return
    let live = true
    const load = () =>
      void fetch(`/api/spelling-bee/stats?group=${getPlayer()?.group ?? PUBLIC_GROUP}&day=${date}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((c: { players: number; genius: number } | null) => {
          if (c && live) setCrowd(c)
        })
        .catch(() => {})
    const saved = (e: Event) => {
      const d = (e as CustomEvent<{ game: string; day: string }>).detail
      if (d.game === 'bee' && d.day === date) load()
    }
    load()
    window.addEventListener(RESULTS_CHANGED, saved)
    return () => {
      live = false
      window.removeEventListener(RESULTS_CHANGED, saved)
    }
  }, [key, isPractice, date, name])

  const busy = toast?.ok === false
  const submit = useCallback(() => {
    if (!pz || !key || !entry || busy || revealed) return
    const e = check(entry, pz, found)
    if (e) return flash(e, false)
    const nf = [...found, entry]
    const nr = rankIdx(
      nf.reduce((s, w) => s + score(w), 0),
      pz.max,
    )
    setEntry('')
    if (!isPractice) markPracticeIfFuture('bee', date)
    setFound(nf)
    setMine(true)
    try {
      localStorage.setItem(`sb:${key}`, JSON.stringify(nf))
      localStorage.setItem(`sb:mine:${key}`, '1')
    } catch {}
    flash(nr === RANKS.length - 1 ? 'Queen Bee! 👑' : praise(entry), true, score(entry))
    if (!isPractice) {
      note({ word: entry })
      setLast({ key, word: entry })
    }
  }, [pz, key, entry, found, busy, flash, isPractice, date, revealed, note])

  const type = useCallback(
    (c: string) => {
      if (!busy && !revealed) setEntry((v) => (v.length < BEE_MAX_ENTRY_LENGTH ? v + c : v))
    },
    [busy, revealed],
  )

  const reorder = () => setOrder(shuffle(order))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (revealed || modal || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      // Leaves Enter and Space to a button only when it was reached by keyboard. A button the player clicked (Info,
      // Hints) keeps focus but not the focus ring, and the keys then play the hive as on the original.
      if ((e.key === 'Enter' || e.key === ' ') && target?.closest('button, a')?.matches(':focus-visible')) return
      if (e.key === 'Enter') submit()
      else if (e.key === 'Backspace' || e.key === 'Delete') setEntry((v) => v.slice(0, -1))
      else if (e.key === ' ') reorder()
      else if (/^[a-z]$/i.test(e.key)) {
        // Typing moves play back to the hive, so the Enter that follows submits the word, not a clicked button.
        if (target?.closest('button, a')) (target as HTMLElement).blur()
        type(e.key.toLowerCase())
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const go = (q: string) => router.replace(`/games/spelling-bee${q}`, { scroll: false })

  if (err) return <p className="text-center">Couldn&apos;t load the word list. Refresh to try again.</p>
  if (!(practice && !wb) && !isPractice && officialError)
    return (
      <>
        <DayNav
          title="Spelling Bee"
          path="/games/spelling-bee"
          day={selectedDay}
          publishedOnly
          minDay={NYT_FIRST_DAY.bee}
          keys={GAME_KEYS.bee}
          info={<>Original NYT puzzles by publication date.</>}
        />
        <p role="alert">{officialError}</p>
        <button type="button" className="underline" onClick={retry}>
          Try again
        </button>
      </>
    )
  if (!pz)
    return (
      <p className="text-center" style={{ color: 'var(--ink-muted)' }}>
        Loading the hive…
      </p>
    )

  const yd = previous?.date === shiftDay(date, -1) ? previous : null
  const btn = 'rounded-full border px-5 py-2.5 text-[15px] font-medium active:scale-95 transition'
  const sorted = [...found].sort()

  return (
    <div
      className="mx-auto w-full max-w-5xl select-none"
      style={{ color: 'var(--ink-text)', touchAction: 'manipulation' }}
    >
      <style>{`@keyframes sb-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-8px)}
        75%{transform:translateX(8px)}}
        @keyframes sb-blink{50%{opacity:0}}`}</style>

      <DayNav
        publishedOnly
        minDay={NYT_FIRST_DAY.bee}
        title="Spelling Bee"
        path="/games/spelling-bee"
        day={isPractice ? undefined : date}
        label={archive ? `Past hive · ${archive} · practice` : 'Random hive · practice'}
        keys={GAME_KEYS.bee}
        info={
          <>
            <ul className="list-disc space-y-1 pl-4">
              <li>Make words of 4+ letters from the hive. Every word uses the center letter. Letters can repeat.</li>
              <li>4-letter words score 1. Longer words score 1 per letter. A pangram uses all 7 letters: +7.</li>
              <li>Type or tap letters. Enter submits, Space shuffles.</li>
              <li>Hints shows a grid of words left by first letter and length.</li>
            </ul>
            <PastHives archive={archive} go={go} />
            <button
              className="underline"
              onClick={() =>
                loadWords().then(
                  ({ bank }) => go(`?p=${bank[Math.floor(Math.random() * bank.length)]}`),
                  () => setErr(true),
                )
              }
            >
              Play a random practice hive
            </button>
          </>
        }
      >
        {isPractice && (
          <button className={action} onClick={() => go('')}>
            Today
          </button>
        )}
        <button
          className={action}
          title="Words left by letter and length"
          aria-expanded={hintsOpen}
          aria-controls="sb-hints"
          onClick={() => setHintsOpen((o) => !o)}
        >
          Hints
        </button>
        <button className={action} title="Your stats and share" onClick={() => setModal('stats')}>
          Stats
        </button>
      </DayNav>
      {!isPractice && date <= now && isPracticeResult('bee', date) && (
        <p className="mb-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
          Started as a future preview · not ranked
        </p>
      )}

      {here.length > 0 && (
        <ul aria-label="Playing now" className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <li style={{ color: 'var(--ink-muted)' }}>Playing now</li>
          {here.map(({ who, word }) => (
            <li key={who} className="flex items-center">
              <HereDot name={who} />
              <span className="font-semibold">{who}</span>
              {word && (
                <span style={{ color: 'var(--ink-muted)' }}>&nbsp;· {word[0]!.toUpperCase() + word.slice(1)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:gap-x-10 md:gap-y-4">
        <section className="order-2 flex flex-col items-center md:order-1 md:row-span-2">
          {/* The toast sits above the entry, so a rejected word stays readable while it shakes. */}
          <div className="[container-type:inline-size] relative flex h-20 w-full items-end justify-center md:h-24">
            {toast && (
              <div
                className="absolute top-0 rounded-md px-3 py-1.5 text-sm font-semibold shadow"
                style={{
                  background: toast.ok ? 'var(--ink-bg)' : '#1a1a1a',
                  color: toast.ok ? 'var(--ink-text)' : '#fff',
                  border: '1px solid var(--ink-border)',
                }}
              >
                {toast.msg}
                {toast.pts && (
                  <span className="ml-2 font-bold" style={{ color: '#b8860b' }}>
                    +{toast.pts}
                  </span>
                )}
              </div>
            )}
            <p
              data-testid="sb-entry"
              className="max-w-full text-3xl font-bold tracking-wide whitespace-nowrap uppercase"
              style={{
                animation: shake ? 'sb-shake .3s 2' : undefined,
                // Long entries shrink to fit the column instead of spilling off a phone screen.
                fontSize: entry.length > 8 ? `min(1.875rem, ${(110 / entry.length).toFixed(1)}cqw)` : undefined,
              }}
            >
              {[...entry].map((c, i) => (
                <span
                  key={i}
                  style={{ color: c === pz.center ? '#d4ac0d' : pz.id.includes(c) ? 'inherit' : '#c4c4c4' }}
                >
                  {c}
                </span>
              ))}
              <span
                className="ml-0.5 inline-block w-0.5 align-middle"
                style={{ height: '1.1em', background: YELLOW, animation: 'sb-blink 1s step-end infinite' }}
              />
            </p>
          </div>

          <svg
            viewBox="-135 -140 270 280"
            className="my-1 w-full max-w-[min(250px,40svh)] md:my-3 md:max-w-[min(300px,55svh)]"
            aria-label="Letter hive"
            style={{ touchAction: 'manipulation' }}
          >
            {CELLS.map(([x, y], i) => [x, y, letters[i] ?? ''] as const).map(([x, y, c], i) => (
              <g
                key={i}
                transform={`translate(${x} ${y})`}
                className="cursor-pointer [&:active>path]:scale-[.86]"
                onClick={() => type(c)}
                role="button"
                aria-label={c}
              >
                <path d={HEX} fill={i ? GRAY : YELLOW} className="transition-transform duration-100" />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="34"
                  fontWeight="700"
                  fill="#1a1a1a"
                  className="pointer-events-none uppercase"
                >
                  {c.toUpperCase()}
                </text>
              </g>
            ))}
          </svg>

          <div className="flex items-center gap-3">
            <button
              className={btn}
              style={{ borderColor: '#dcdcdc' }}
              data-keys="Backspace"
              onClick={() => setEntry((v) => v.slice(0, -1))}
            >
              Delete
            </button>
            <button
              className={`${btn} px-3.5`}
              style={{ borderColor: '#dcdcdc' }}
              onClick={reorder}
              data-keys="Space"
              aria-label="Shuffle"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" />
              </svg>
            </button>
            <button className={btn} style={{ borderColor: '#dcdcdc' }} data-keys="Enter" onClick={submit}>
              Enter
            </button>
          </div>
          <p className="mt-4 hidden text-xs md:block" style={{ color: 'var(--ink-muted)' }}>
            Type letters · Enter submits · Space shuffles
          </p>
        </section>

        <section className="order-1 space-y-3 md:order-2 md:space-y-4">
          <button className="block w-full text-left" onClick={() => setModal('ranks')} aria-label="Show rankings">
            <div className="flex items-center gap-4">
              <span className="w-24 shrink-0 font-bold">{RANKS[rk]![0]}</span>
              <div className="relative flex h-6 flex-1 items-center">
                <div className="absolute inset-x-0 h-px" style={{ background: GRAY }} />
                <div className="relative flex w-full justify-between">
                  {mins.slice(0, -1).map(([n], i) =>
                    i === Math.min(rk, 8) ? (
                      <span
                        key={n}
                        className="-my-1 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold"
                        style={{ background: YELLOW }}
                      >
                        {pts}
                      </span>
                    ) : (
                      <span
                        key={n}
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: i < rk ? YELLOW : GRAY }}
                      />
                    ),
                  )}
                </div>
              </div>
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
              {[
                rk < 8 && `${mins[rk + 1]![1] - pts} to ${mins[rk + 1]![0]}`,
                rk < 7 && `${mins[8]![1] - pts} to Genius`,
                crowd?.players &&
                  `${crowd.players} player${crowd.players === 1 ? '' : 's'} ` +
                    `${date !== now ? 'on this puzzle' : 'today'}` +
                    (crowd.genius ? ` (${crowd.genius} Genius)` : ''),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </button>

          <div className="relative rounded-lg border" style={{ borderColor: 'var(--ink-border)' }}>
            <button
              className={
                'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ' +
                'md:pointer-events-none md:px-4 md:py-3 md:text-base'
              }
              onClick={(e) => {
                setOpen((o) => !o)
                e.currentTarget.blur()
              }}
            >
              <span className="min-w-0 truncate">
                {open || found.length === 0 ? (
                  `${together ? 'Together you found' : 'You have found'} ${found.length} word${found.length === 1 ? '' : 's'}`
                ) : (
                  <span className="capitalize md:hidden">{sorted.join(' ')}</span>
                )}
                {!open && found.length > 0 && (
                  <span className="hidden md:inline">
                    {together ? 'Together you found' : 'You have found'} {found.length} word
                    {found.length === 1 ? '' : 's'}
                  </span>
                )}
              </span>
              <span className="md:hidden">{open ? '▲' : '▼'}</span>
            </button>
            <div
              className={
                'px-4 pb-4 ' +
                (open
                  ? 'max-md:absolute max-md:inset-x-[-1px] max-md:top-full max-md:z-20 max-md:max-h-[60svh] ' +
                    'max-md:overflow-y-auto max-md:rounded-b-lg max-md:border max-md:pt-2 max-md:shadow-lg'
                  : 'max-md:hidden')
              }
              style={{ background: 'var(--ink-bg)', borderColor: 'var(--ink-border)' }}
            >
              {revealed && <p className="mb-3 text-sm">Answers revealed · this puzzle is finished.</p>}
              {revealed ? <WordList words={pz.answers} found={new Set(found)} /> : <WordList words={sorted} />}
              {!isPractice && date > NYT_FIRST_DAY.bee && (
                // The ‹ arrow already opens yesterday's hive, so its answers are a quiet link here, not a header button.
                <button
                  className="mt-2 min-h-9 text-sm underline"
                  style={{ color: 'var(--ink-muted)' }}
                  onClick={() => setModal('yesterday')}
                >
                  Yesterday’s answers
                </button>
              )}
              {(isPractice || date < now) && !revealed && found.length < pz.answers.length && (
                // Giving up sits apart from the word list as faint text and needs a 2nd confirming tap, so it is
                // hard to hit by accident or by a passing temptation.
                <div className="mt-8 border-t pt-3 text-xs" style={{ borderColor: 'var(--ink-border)' }}>
                  {giveUp ? (
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span>Show every answer and end this puzzle?</span>
                      <button
                        className="rounded-md border px-2.5 py-1"
                        style={{ borderColor: 'var(--ink-border)' }}
                        onClick={() => {
                          if (!isPractice && pts > 0)
                            logResult('bee', pts, found.length, date, {
                              moves: found,
                              max: pz.max,
                              puzzleId: pz.id,
                              sourceDate: (pz as HistoricalPuzzle).date,
                            })
                          setRevealed(true)
                          try {
                            localStorage.setItem(`sb:revealed:${key}`, '1')
                          } catch {}
                        }}
                      >
                        Reveal
                      </button>
                      <button
                        className="rounded-md bg-[var(--ink-text)] px-2.5 py-1 font-semibold text-[var(--ink-bg)]"
                        onClick={() => setGiveUp(false)}
                      >
                        Keep playing
                      </button>
                    </p>
                  ) : (
                    <button className="opacity-50 hover:opacity-100" onClick={() => setGiveUp(true)}>
                      Give up…
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          {rk === RANKS.length - 1 && (
            <p className="text-center font-lora text-lg font-semibold">👑 Queen Bee! You found every word.</p>
          )}
        </section>

        {hintsOpen && (
          // Hints sit beside the hive on a wide screen and under it on a phone, so the hive stays playable.
          <section
            id="sb-hints"
            aria-label="Hints"
            ref={hintsRef}
            className="order-3 self-start rounded-lg border px-3 py-2 select-text md:col-start-2 md:px-4 md:py-3"
            style={{ borderColor: 'var(--ink-border)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-lora text-base font-semibold">Hints</h2>
              <button
                onClick={() => setHintsOpen(false)}
                aria-label="Close hints"
                className="h-9 w-9 text-xl leading-none"
              >
                ×
              </button>
            </div>
            <Hints pz={pz} found={found} />
          </section>
        )}
      </div>

      {modal === 'yesterday' && yd && (
        <Dialog title="Yesterday's answers" onClose={() => setModal(null)}>
          <p className="mb-3 text-2xl font-bold tracking-widest uppercase">
            <span style={{ color: '#d4ac0d' }}>{yd.center}</span>
            {yd.outer.join('')}
          </p>
          <WordList words={yd.answers} found={new Set([...loadFound(`${shiftDay(date, -1)}:${yd.id}`), ...ydFound])} />
        </Dialog>
      )}
      {modal === 'yesterday' && !yd && (
        <Dialog title="Yesterday's answers" onClose={() => setModal(null)}>
          {previousError || 'Loading the original previous hive…'}
        </Dialog>
      )}
      {modal === 'ranks' && (
        <Dialog title="Rankings" onClose={() => setModal(null)}>
          <p className="mb-3 text-sm">Ranks are based on a percentage of possible points in a puzzle.</p>
          <table className="w-full text-[15px]">
            <tbody>
              {[...mins].reverse().map(([n, m], i) => (
                <tr key={n} className={RANKS.length - 1 - i === rk ? 'font-bold' : ''}>
                  <td className="py-1">{n}</td>
                  <td className="py-1 text-right tabular-nums">{m}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Dialog>
      )}
      {modal === 'stats' && (
        <Dialog title="Your stats" onClose={() => setModal(null)}>
          <Stats
            now={now}
            share={
              `Spelling Bee ${isPractice ? 'practice' : date} · ${RANKS[rk]![0]} · ${pts}/${pz.max} points · ` +
              `${n} words\nsfjc.dev/games/spelling-bee${isPractice ? `?p=${pz.id}` : `?d=${date}`}`
            }
          />
        </Dialog>
      )}
    </div>
  )
}
