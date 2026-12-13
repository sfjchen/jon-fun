/**
 * Renders the collaborative NYT Crossword (and shared Mini) experience: site navigation, live shared room controls,
 * NYT-authentic puzzle header, toolbar (info/notes, rebus, pencil, pause), board rendering (circles, shades,
 * external cells, overlays, related clues, peer cursors), and dual-column scrollable clue lists.
 */

'use client'

import Link from 'next/link'
import { peerColor } from '@/lib/presence'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import DayNav, { action } from '@/components/daily/DayNav'
import { NYT_FIRST_DAY, validDay } from '@/lib/daily'
import { useSiteDay } from '@/lib/play-day'
import { usePinnedBar } from '@/lib/use-pinned-bar'
import { GAME_KEYS } from '@/lib/game-keys'
import { GAMES, logResult } from '@/lib/results'
import {
  cellEntry,
  cleanCellEntry,
  MINI_TITLE,
  type CrosswordBoard,
  type CrosswordClue,
  type Room,
  type RoomEdit,
} from '@/lib/puzzle-rooms/types'
import NytMarkup from './NytMarkup'
import RoomLobby, { type RoomBoardProps } from './RoomLobby'

/** Formats a YYYY-MM-DD date in NYT's editorial style (`Saturday, December 12, 2026`). */
function formatNytDate(day: string): string {
  const t = Date.parse(`${day}T12:00:00Z`)
  if (!Number.isFinite(t)) return day
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(t))
}

/**
 * Renders the shared crossword page: the site header with its day picker, the edition switch while picking, and the
 * board's shared room for the day. Picking a day opens that day's shared room, an invite link shows its room's day.
 */
export default function Crossword({ firstFullDay }: { firstFullDay: string }) {
  const params = useSearchParams()
  const today = useSiteDay()
  const id = params.get('room') ?? ''
  const selected = params.get('d')
  const pick = params.has('pick')
  const [shown, setShown] = useState<{ id: string; day: string; mini: boolean }>()
  const inRoom = id && shown?.id === id ? shown : undefined
  const mini = inRoom ? inRoom.mini : params.get('edition') === 'mini'
  const minDay = mini ? NYT_FIRST_DAY.mini : firstFullDay
  const asked = validDay(selected) && selected >= minDay && selected <= today ? selected : today
  const day = inRoom?.day ?? (id ? undefined : asked)
  const onRoom = (d: string, m: boolean) =>
    setShown((s) => (s?.id === id && s.day === d && s.mini === m ? s : { id, day: d, mini: m }))
  const go = (d: string) => {
    const query = [pick && 'pick=1', d !== today && `d=${d}`, mini && 'edition=mini'].filter(Boolean).join('&')
    // The native history call moves the URL at once, so a join still in flight for the last day sees it and stands down.
    window.history.pushState(null, '', query ? `/games/crossword?${query}` : '/games/crossword')
  }
  return (
    <div className="mx-auto w-full max-w-6xl">
      <DayNav
        title="Crossword"
        path="/games/crossword"
        day={day || undefined}
        label={mini ? 'NYT Daily Mini' : 'NYT Daily Crossword'}
        minDay={minDay}
        publishedOnly
        onDay={go}
        keys={GAME_KEYS.crossword}
        info={
          <>
            <ul className="list-disc space-y-1 pl-4">
              <li>Everyone on your board fills the same grid, live. Type in any square.</li>
              <li>Tap a square twice, or press Space, to switch Across and Down.</li>
              <li>A word counts for the first player to fill it in, right or wrong.</li>
            </ul>
            <p className="text-[var(--ink-muted)]">Scoring: {GAMES.crossword.rules}</p>
          </>
        }
      />
      {!id && (
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <p className="text-[var(--ink-muted)]">{mini ? 'NYT Daily Mini' : 'Full-size daily crossword'}</p>
          <Link
            className={action}
            href={`/games/crossword?pick=1${selected ? `&d=${selected}` : ''}${mini ? '' : '&edition=mini'}`}
            prefetch={false}
          >
            {mini ? 'Switch to full-size' : 'Switch to Mini'}
          </Link>
        </div>
      )}
      <RoomLobby
        game="crossword"
        id={id}
        day={asked}
        mini={mini}
        auto={!pick}
        board={SharedCrossword}
        onRoom={onRoom}
      />
    </div>
  )
}

function SharedCrossword({ room, seat, edit, controls, peers, onCell }: RoomBoardProps) {
  const { id, solved, puzzle } = room
  const day = puzzle.board.date
  const daily = puzzle.game === 'crossword' && puzzle.board.title !== MINI_TITLE
  // A solved full-size room is each player's daily result. The server checks the room and this seat before it counts.
  useEffect(() => {
    if (solved && daily) logResult('crossword', 1, undefined, day, { moves: { room: id, seat }, solved: true })
  }, [solved, daily, day, id, seat])
  if (room.puzzle.game !== 'crossword') return null
  return (
    <>
      {controls}
      <CrosswordGrid
        roomId={id}
        puzzle={room.puzzle.board}
        players={room.players}
        entries={room.entries}
        solved={room.solved}
        edit={edit}
        peers={peers}
        onCell={onCell}
      />
    </>
  )
}

const directions = ['Across', 'Down'] as const
/** The clue bar's previous and next buttons, a full thumb-sized target each. */
const arrow = 'grid size-10 shrink-0 place-items-center rounded text-2xl leading-none text-[#121212] hover:bg-black/10'
const toolBtn =
  'inline-flex min-h-10 items-center gap-1.5 px-2.5 text-sm font-medium text-[#121212] transition-colors hover:bg-[#f4f4f4] disabled:opacity-40'

/** Reads locally stored tentative pencil cells for this room. */
function readPencils(roomId: string): number[] {
  try {
    const raw = localStorage.getItem(`crossword:pencil:v1:${roomId}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((n): n is number => Number.isInteger(n)) : []
  } catch {
    return []
  }
}

/** Writes locally stored tentative pencil cells for this room. */
function writePencils(roomId: string, cells: number[]) {
  try {
    if (cells.length) localStorage.setItem(`crossword:pencil:v1:${roomId}`, JSON.stringify(cells))
    else localStorage.removeItem(`crossword:pencil:v1:${roomId}`)
  } catch {}
}

/** Computes NYT's exact square fill color from active, highlighted, related, and shaded states. */
function cellBackground(selected: boolean, word: boolean, related: boolean, shaded: boolean): string {
  if (selected) return shaded ? '#f3db4d' : related ? '#ffe038' : '#ffda00'
  if (word) return shaded ? '#bad9f3' : related ? '#c6dfde' : '#a7d8ff'
  if (related) return shaded ? '#e8e2c7' : '#ffeca0'
  return shaded ? '#dcdcdc' : '#ffffff'
}

function CrosswordGrid({
  roomId,
  puzzle,
  players,
  entries,
  solved,
  edit,
  peers,
  onCell,
}: {
  roomId: string
  puzzle: CrosswordBoard
  players: Room['players']
  entries: Record<number, string>
  solved: boolean
  edit: (edit: RoomEdit) => void
} & Pick<RoomBoardProps, 'peers' | 'onCell'>) {
  const { width, height, clues, blocks } = puzzle
  const externalSet = useMemo(() => new Set(puzzle.external ?? []), [puzzle.external])
  const circleSet = useMemo(() => new Set(puzzle.circles ?? []), [puzzle.circles])
  const shadeSet = useMemo(() => new Set(puzzle.shades ?? []), [puzzle.shades])
  const hasExternal = externalSet.size > 0
  const [active, setActive] = useState(() => blocks.indexOf(false))
  const [direction, setDirection] = useState<CrosswordClue['direction']>('Across')
  const [rebus, setRebus] = useState(false)
  const [rebusValue, setRebusValue] = useState('')
  const [pencil, setPencil] = useState(false)
  const [penciled, setPenciled] = useState<Record<number, string>>(() => {
    const out: Record<number, string> = {}
    for (const c of readPencils(roomId)) if (entries[c]) out[c] = entries[c]!
    return out
  })
  const [paused, setPaused] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [noteDismissed, setNoteDismissed] = useState(false)
  const [spoilerRevealed, setSpoilerRevealed] = useState(false)
  const [congratsDismissed, setCongratsDismissed] = useState(false)
  const [copied, setCopied] = useState(false)

  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const acrossList = useRef<HTMLOListElement>(null)
  const downList = useRef<HTMLOListElement>(null)
  const numbers = useMemo(() => new Map(clues.map((clue) => [clue.cells[0], clue.number])), [clues])
  const clueMap = useMemo(() => new Map(clues.map((c) => [`${c.number} ${c.direction}`, c])), [clues])
  const crossing = clues.filter((clue) => clue.cells.includes(active))
  const selected = crossing.find((clue) => clue.direction === direction) ?? crossing[0]
  const crossingClue = crossing.find((clue) => clue !== selected)
  const highlighted = new Set(selected?.cells)
  const relatedClueKeys = useMemo(() => new Set(selected?.relatives ?? []), [selected])
  const relatedCells = useMemo(() => {
    const cells = new Set<number>()
    for (const key of relatedClueKeys) {
      for (const c of clueMap.get(key)?.cells ?? []) cells.add(c)
    }
    return cells
  }, [relatedClueKeys, clueMap])

  const { area, bar } = usePinnedBar<HTMLElement>()
  const filled = Object.keys(entries).length
  const total = blocks.filter((block) => !block).length
  const isMini = puzzle.title === MINI_TITLE
  const overlayUrl = (solved && puzzle.overlays?.afterSolve) || puzzle.overlays?.beforeStart
  const hasNotes = Boolean(puzzle.notes?.length)

  useEffect(() => onCell(active, selected?.direction ?? direction), [onCell, active, selected?.direction, direction])

  // Keeps local pencil marks aligned with the room's current entries: clearing or overwriting a square removes it.
  const activePencils = useMemo(() => {
    const next: Record<number, string> = {}
    for (const [k, v] of Object.entries(penciled)) {
      const idx = Number(k)
      if (entries[idx] === v) next[idx] = v
    }
    return next
  }, [penciled, entries])

  useEffect(() => {
    writePencils(roomId, Object.keys(activePencils).map(Number))
  }, [roomId, activePencils])

  // Each other player's square and word, for an outline and name flag on the square and a tint along the word, in
  // their colour. The first player listed on a square wins it.
  const cursors = new Map<number, string>()
  const tints = new Map<number, string>()
  const onClue = new Map<string, string[]>()
  for (const peer of peers) {
    if (peer.cell === null || blocks[peer.cell] !== false) continue
    if (!cursors.has(peer.cell)) cursors.set(peer.cell, peer.name)
    const theirs = clues.filter((clue) => clue.cells.includes(peer.cell!))
    const word = theirs.find((clue) => clue.direction === peer.dir) ?? theirs[0]
    if (!word) continue
    for (const cell of word.cells) if (!tints.has(cell)) tints.set(cell, peerColor(peer.name))
    const key = `${word.number} ${word.direction}`
    onClue.set(key, [...(onClue.get(key) ?? []), peer.name])
  }

  // Keeps both the selected clue and its crossing clue visible in their independent desktop clue columns.
  const acrossKey =
    selected?.direction === 'Across'
      ? `${selected.number} Across`
      : crossingClue?.direction === 'Across'
        ? `${crossingClue.number} Across`
        : ''
  const downKey =
    selected?.direction === 'Down'
      ? `${selected.number} Down`
      : crossingClue?.direction === 'Down'
        ? `${crossingClue.number} Down`
        : ''
  useEffect(() => {
    for (const [list, key] of [
      [acrossList.current, acrossKey],
      [downList.current, downKey],
    ] as const) {
      if (!list || !key || list.scrollHeight <= list.clientHeight) continue
      const row = list.querySelector<HTMLElement>(`[data-clue-key="${CSS.escape(key)}"]`)
      if (!row) continue
      const frame = list.getBoundingClientRect(),
        at = row.getBoundingClientRect()
      if (at.top >= frame.top && at.bottom <= frame.bottom) continue
      list.scrollTo({ top: list.scrollTop + at.top - frame.top - (frame.height - at.height) / 2, behavior: 'smooth' })
    }
  }, [acrossKey, downKey])

  function focus(cell: number) {
    setActive(cell)
    const input = inputs.current[cell]
    input?.focus({ preventScroll: true })
    input?.select()
  }

  function pick(clue: CrosswordClue) {
    setDirection(clue.direction)
    focus(clue.cells.find((cell) => !entries[cell]) ?? clue.cells[0]!)
  }

  /**
   * Writes entries into consecutive squares of the selected word. A single typed letter then moves as the Mini does:
   * to the word's next empty square, else the next square, else the next clue. Several letters at once (a swipe or
   * dictation) move past the last one written, stopping at the word's end.
   */
  function fill(cell: number, values: string[]) {
    if (solved || paused) return
    const cells = selected?.cells.includes(cell) ? selected.cells : [cell]
    const start = cells.indexOf(cell)
    const written = values.slice(0, cells.length - start)
    setPenciled((prev) => {
      const next = { ...prev }
      written.forEach((value, offset) => {
        const target = cells[start + offset]!
        if (pencil && value) next[target] = value
        else delete next[target]
      })
      return next
    })
    written.forEach((value, offset) => edit({ cell: cells[start + offset]!, value }))
    if (!written.at(-1)) return
    if (written.length > 1) return focus(cells[Math.min(start + written.length, cells.length - 1)]!)
    const empty = [...cells.slice(start + 1), ...cells.slice(0, start)].find((next) => !entries[next])
    if (empty !== undefined) focus(empty)
    else if (start < cells.length - 1) focus(cells[start + 1]!)
    else if (selected) pick(clues[(clues.indexOf(selected) + 1) % clues.length]!)
  }

  /** Erases a square. Backspace also steps back 1 square in the word, clearing that one if this one was empty. */
  function clear(cell: number, back: boolean) {
    if (solved || paused) return
    const previous = back ? selected?.cells[selected.cells.indexOf(cell) - 1] : undefined
    const clearedCell = back && !entries[cell] && previous !== undefined ? previous : cell
    setPenciled((prev) => {
      if (!(clearedCell in prev)) return prev
      const next = { ...prev }
      delete next[clearedCell]
      return next
    })
    edit({ cell: clearedCell, value: '' })
    if (previous !== undefined) focus(previous)
  }

  /** Steps to the previous or next clue in list order, wrapping from the last Down to the first Across. */
  function step(back: boolean) {
    const at = selected ? clues.indexOf(selected) : 0
    pick(clues[(at + (back ? -1 : 1) + clues.length) % clues.length]!)
  }

  function switchAxis() {
    if (crossingClue) setDirection(crossingClue.direction)
    focus(active)
  }

  async function shareSolved() {
    const label = isMini ? 'NYT Mini' : 'NYT Crossword'
    const text = [
      `${label} · ${puzzle.date}${puzzle.themeTitle ? ` (${puzzle.themeTitle})` : ''}`,
      'Solved together on sfjc.dev/games/crossword',
    ].join('\n')
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ text }).catch(() => {})
    await navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      },
      () => {},
    )
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>, cell: number) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return
    const key = event.key
    if (key === 'Escape' && event.shiftKey && !solved) {
      event.preventDefault()
      setPaused((p) => !p)
      return
    }
    if (paused) return
    if (key.length === 1 && cellEntry.test(key.toUpperCase()) && key !== ' ') {
      event.preventDefault()
      fill(cell, [key.toUpperCase()])
      return
    }
    if (key === 'Backspace' || key === 'Delete') {
      event.preventDefault()
      clear(cell, key === 'Backspace')
    } else if (key === ' ') {
      event.preventDefault()
      if (crossingClue) setDirection(crossingClue.direction)
    } else if (key === 'Tab' || key === 'Enter' || key === '[' || key === ']') {
      event.preventDefault()
      step(key === '[' || (key === 'Tab' && event.shiftKey))
    } else if ((key === 'Home' || key === 'End') && selected) {
      event.preventDefault()
      focus(selected.cells.at(key === 'Home' ? 0 : -1)!)
    } else if (key === 'Escape' && !solved) {
      event.preventDefault()
      setRebusValue(entries[cell] ?? '')
      setRebus((open) => !open)
    } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) {
      event.preventDefault()
      const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
      const nextDirection = horizontal ? 'Across' : 'Down'
      // An arrow always moves 1 square and the word turns to follow it, so no press looks like a dead key.
      setDirection(nextDirection)
      const delta = (horizontal ? 1 : width) * (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1)
      for (let next = cell + delta; next >= 0 && next < blocks.length; next += delta) {
        if (horizontal && Math.floor(cell / width) !== Math.floor(next / width)) break
        if (!blocks[next]) {
          focus(next)
          break
        }
      }
    }
  }

  return (
    <div className="space-y-3 text-[#121212]">
      {/* NYT-style puzzle details header */}
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="font-serif text-2xl font-bold tracking-tight text-[#121212] sm:text-[28px]">
              {isMini ? 'The Mini Crossword' : 'The Crossword'}
            </h2>
            <time dateTime={puzzle.date} className="text-sm text-[#363636] sm:text-base">
              {formatNytDate(puzzle.date)}
            </time>
          </div>
          <p className="mt-0.5 text-xs text-[#5a5a5a] sm:text-sm">
            {puzzle.themeTitle && <strong className="mr-2 font-semibold text-[#121212]">“{puzzle.themeTitle}”</strong>}
            {puzzle.creditUrl ? (
              <a className="underline underline-offset-2 hover:text-[#121212]" href={puzzle.creditUrl}>
                {puzzle.credit}
              </a>
            ) : (
              puzzle.credit
            )}
            {puzzle.editor && <span> · Edited by {puzzle.editor}</span>}
          </p>
        </div>
      </header>

      {/* NYT-style puzzle toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-y border-[#e2e2e2] bg-white px-1">
        <p className="mr-auto py-2 pl-1 text-xs font-semibold text-[#363636] sm:text-sm" role="status">
          {solved
            ? 'Solved together!'
            : filled === total
              ? 'Grid filled. Check your answers.'
              : `${filled} / ${total} squares filled`}
        </p>
        <button
          type="button"
          className={toolBtn}
          aria-expanded={infoOpen}
          aria-label="Puzzle info and notes"
          onClick={() => setInfoOpen((open) => !open)}
        >
          <span
            className={
              'grid size-6 place-items-center rounded-full border font-serif text-xs font-bold ' +
              (hasNotes && !infoOpen ? 'border-[#6493e6] text-[#121212] ring-2 ring-[#6493e6]/40' : 'border-[#121212]')
            }
            aria-hidden="true"
          >
            i
          </span>
          <span className="hidden sm:inline">{hasNotes ? 'Notes & Info' : 'Info'}</span>
        </button>
        {!solved && (
          <>
            <button
              type="button"
              className={`${toolBtn} ${rebus ? 'bg-[#d9d9d9]' : ''}`}
              aria-label="Rebus"
              aria-expanded={rebus}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setRebusValue(entries[active] ?? '')
                setRebus((open) => !open)
              }}
            >
              <span className="rounded border border-[#121212] px-1 text-[10px] leading-4 font-bold" aria-hidden="true">
                ABC
              </span>
              <span className="hidden sm:inline">Rebus</span>
            </button>
            <button
              type="button"
              className={`${toolBtn} ${pencil ? 'bg-[#d9d9d9]' : ''}`}
              aria-label="Pencil"
              aria-pressed={pencil}
              title="Pencil: tentative gray letters"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setPencil((p) => !p)}
            >
              <svg
                className="size-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <path d="M13.5 3.5a1.8 1.8 0 0 1 2.6 2.6L6.6 15.6l-3.6 1 1-3.6 9.5-9.5Z" />
                <path d="M11.8 5.2l2.6 2.6" />
              </svg>
              <span className="hidden sm:inline">Pencil</span>
            </button>
            <button
              type="button"
              className={`${toolBtn} ${paused ? 'bg-[#d9d9d9]' : ''}`}
              aria-pressed={paused}
              aria-label={paused ? 'Resume puzzle' : 'Pause puzzle'}
              onClick={() => setPaused((p) => !p)}
            >
              <span className="text-xs" aria-hidden="true">
                {paused ? '▶' : '❚❚'}
              </span>
              <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
            </button>
          </>
        )}
        {solved && (
          <button type="button" className={toolBtn} data-hotkey="s" onClick={() => void shareSolved()}>
            {copied ? 'Copied' : 'Share'}
          </button>
        )}
      </div>

      {/* Inline constructor/editor note banner when present */}
      {hasNotes && !noteDismissed && !paused && (
        <aside
          aria-label="Puzzle note"
          className="flex items-start justify-between gap-3 border border-[#dcdcdc] bg-[#f8f8f8] px-3.5 py-2.5 text-sm text-[#121212]"
        >
          <div className="space-y-1">
            <p className="text-xs font-bold tracking-wide text-[#5a5a5a] uppercase">Editor’s Note</p>
            {puzzle.notes!.map((note, idx) =>
              note.spoiler && !spoilerRevealed ? (
                <p key={idx}>
                  <button
                    type="button"
                    className="font-semibold text-[#1a5fb4] underline underline-offset-2"
                    onClick={() => setSpoilerRevealed(true)}
                  >
                    Reveal Answer Note
                  </button>
                </p>
              ) : (
                <p key={idx}>
                  <NytMarkup html={note.text} fallback={note.text} />
                </p>
              ),
            )}
          </div>
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded text-lg text-[#5a5a5a] hover:bg-black/5"
            aria-label="Dismiss note"
            onClick={() => setNoteDismissed(true)}
          >
            ×
          </button>
        </aside>
      )}

      {/* Puzzle Details / Info dialog panel */}
      {infoOpen && (
        <section
          aria-label="Puzzle details"
          className="space-y-2 border border-[#dcdcdc] bg-white p-4 text-sm shadow-sm"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-serif text-lg font-bold">
                {puzzle.themeTitle || (isMini ? 'The Mini Crossword' : 'The New York Times Crossword')}
              </h3>
              <p className="text-xs text-[#5a5a5a]">{formatNytDate(puzzle.date)}</p>
            </div>
            <button
              type="button"
              className="grid size-8 place-items-center rounded text-lg text-[#5a5a5a] hover:bg-black/5"
              aria-label="Close puzzle info"
              onClick={() => setInfoOpen(false)}
            >
              ×
            </button>
          </div>
          <p className="text-[#363636]">{puzzle.credit}</p>
          {puzzle.editor && <p className="text-xs text-[#5a5a5a]">Edited by {puzzle.editor}</p>}
          {puzzle.copyright && <p className="text-xs text-[#5a5a5a]">© {puzzle.copyright}</p>}
          {hasNotes && (
            <div className="space-y-1 border-t border-[#e6e6e6] pt-2">
              <p className="text-xs font-bold tracking-wide text-[#5a5a5a] uppercase">Note</p>
              {puzzle.notes!.map((note, idx) =>
                note.spoiler && !spoilerRevealed ? (
                  <button
                    key={idx}
                    type="button"
                    className="font-semibold text-[#1a5fb4] underline underline-offset-2"
                    onClick={() => setSpoilerRevealed(true)}
                  >
                    Reveal Answer
                  </button>
                ) : (
                  <p key={idx}>
                    <NytMarkup html={note.text} fallback={note.text} />
                  </p>
                ),
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-4 pt-1 text-xs">
            {puzzle.relatedUrl && (
              <a
                className="font-semibold text-[#1a5fb4] underline underline-offset-2"
                href={puzzle.relatedUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Read Wordplay column
              </a>
            )}
            {puzzle.creditUrl && (
              <a
                className="font-semibold text-[#1a5fb4] underline underline-offset-2"
                href={puzzle.creditUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on NYT Games
              </a>
            )}
          </div>
        </section>
      )}

      {/* Congratulations banner once solved */}
      {solved && !congratsDismissed && (
        <section
          data-testid="crossword-result"
          className="flex flex-wrap items-center justify-between gap-3 border-2 border-black bg-[#f8f8f8] px-4 py-3"
        >
          <div>
            <h3 className="font-serif text-xl font-bold text-[#121212]">Congratulations!</h3>
            <p className="text-sm text-[#363636]">
              Solved {puzzle.themeTitle ? `“${puzzle.themeTitle}”` : formatNytDate(puzzle.date)} ·{' '}
              {players.map((p) => `${p.name} ${p.words}`).join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void shareSolved()}
              className="min-h-10 rounded-full bg-[#121212] px-5 text-sm font-semibold text-white hover:bg-[#333]"
            >
              {copied ? 'Copied' : 'Share'}
            </button>
            <button
              type="button"
              onClick={() => setCongratsDismissed(true)}
              className="min-h-10 rounded-full border border-[#ccc] bg-white px-4 text-sm font-medium text-[#121212] hover:bg-[#f4f4f4]"
            >
              View grid
            </button>
          </div>
        </section>
      )}

      {paused ? (
        <div
          role="dialog"
          aria-label="Crossword paused"
          className="mx-auto my-6 max-w-md space-y-4 border border-[#dcdcdc] bg-white p-8 text-center shadow-sm"
        >
          <h3 className="font-serif text-2xl font-bold text-[#121212]">Your game is paused</h3>
          <p className="text-sm text-[#5a5a5a]">{puzzle.credit}</p>
          <button
            type="button"
            data-hotkey="Enter Space Escape"
            className="min-h-11 rounded-full bg-[#4f85e5] px-8 text-sm font-semibold text-white hover:bg-[#3c73d4]"
            onClick={() => {
              setPaused(false)
              setTimeout(() => focus(active), 0)
            }}
          >
            Continue
          </button>
        </div>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.08fr)_minmax(17rem,0.92fr)]">
          <section ref={area} aria-label="Crossword board">
            {/* NYT clue bar: pale blue #dcefff on desktop, vibrant #a7d8ff on mobile, pinned over iOS keyboard */}
            <div
              ref={bar}
              className="sticky top-0 z-10 mb-2.5 flex min-h-12 items-center gap-1.5 bg-[#a7d8ff] px-1 py-1.5 text-[#121212] md:min-h-[56px] md:bg-[#dcefff] md:px-2"
            >
              <button type="button" className={arrow} aria-label="Previous clue" onClick={() => step(true)}>
                ‹
              </button>
              {selected && (
                <button
                  type="button"
                  onClick={switchAxis}
                  title={crossingClue ? 'Switch direction' : undefined}
                  className="mr-auto flex min-w-0 flex-1 items-baseline gap-2.5 text-left text-sm leading-snug sm:text-base"
                >
                  <strong className="shrink-0 font-bold tabular-nums">
                    {selected.number}
                    {selected.direction[0]}
                  </strong>
                  <span className="min-w-0 break-words">
                    <NytMarkup html={selected.formatted} fallback={selected.text} />
                  </span>
                </button>
              )}
              {crossingClue && (
                <button
                  type="button"
                  className="hidden shrink-0 rounded px-2 py-1 text-xs font-medium text-[#121212]/70 hover:bg-black/10 md:inline-block"
                  onClick={switchAxis}
                >
                  Switch
                </button>
              )}
              <button type="button" className={arrow} aria-label="Next clue" onClick={() => step(false)}>
                ›
              </button>
            </div>

            {/* NYT Crossword Grid */}
            <div
              className={
                'relative mx-auto w-full ' +
                (width > 16 ? 'max-w-[620px] ' : 'max-w-[540px] ') +
                (hasExternal ? '' : 'border-2 border-black bg-[#696969]')
              }
            >
              <div
                className="[container-type:inline-size] grid w-full overflow-hidden"
                style={{
                  gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
                  aspectRatio: `${width} / ${height}`,
                  gap: hasExternal ? 0 : 1,
                }}
              >
                {blocks.map((block, cell) => {
                  const isExternal = externalSet.has(cell)
                  if (isExternal) return <span key={cell} className="bg-transparent" aria-hidden="true" />
                  if (block) {
                    return (
                      <span
                        key={cell}
                        className={hasExternal ? 'border border-[#696969] bg-black' : 'bg-black'}
                        aria-hidden="true"
                      />
                    )
                  }
                  const isSelected = active === cell
                  const isWord = highlighted.has(cell)
                  const isRelated = relatedCells.has(cell)
                  const isShaded = shadeSet.has(cell)
                  const isPenciled = Boolean(activePencils[cell])
                  const entryLen = entries[cell]?.length ?? 0
                  const charScale = entryLen > 3 ? 19 : entryLen > 1 ? 26 : 60
                  return (
                    <div
                      key={cell}
                      className={`relative min-h-0 min-w-0 ${hasExternal ? 'border border-[#696969]' : ''}`}
                      style={{
                        background: cellBackground(isSelected, isWord, isRelated, isShaded),
                      }}
                    >
                      {circleSet.has(cell) && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-[5%] rounded-full border border-[#595959]"
                        />
                      )}
                      {tints.has(cell) && !isSelected && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{ background: tints.get(cell), opacity: isWord ? 0.12 : 0.2 }}
                        />
                      )}
                      {cursors.has(cell) && (
                        <span
                          aria-hidden="true"
                          data-peer={cursors.get(cell)}
                          className="pointer-events-none absolute inset-0 z-20"
                          style={{ boxShadow: `inset 0 0 0 2px ${peerColor(cursors.get(cell)!)}` }}
                        >
                          {/* The name flag sits above the square, or below it on the top row, and leans toward the
                              middle so it never leaves the grid. */}
                          <span
                            className={
                              'absolute max-w-24 truncate rounded-sm px-1 leading-tight font-semibold whitespace-nowrap ' +
                              'text-white shadow-sm ' +
                              (cell < width ? 'top-full ' : 'bottom-full ') +
                              (cell % width >= width / 2 ? 'right-0' : 'left-0')
                            }
                            style={{ background: peerColor(cursors.get(cell)!), fontSize: 10 }}
                          >
                            {cursors.get(cell)}
                          </span>
                        </span>
                      )}
                      {numbers.has(cell) && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-[3%] left-[7%] leading-none font-normal text-black"
                          style={{ fontSize: `clamp(6px, ${32 / width}cqw, 12px)` }}
                        >
                          {numbers.get(cell)}
                        </span>
                      )}
                      <input
                        ref={(node) => {
                          inputs.current[cell] = node
                        }}
                        aria-label={`Row ${Math.floor(cell / width) + 1}, column ${(cell % width) + 1}`}
                        tabIndex={isSelected ? 0 : -1}
                        className={
                          'absolute inset-0 size-full min-w-0 bg-transparent pt-[14%] text-center leading-none font-semibold ' +
                          'selection:bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#121212] ' +
                          (isPenciled ? 'text-[#6f6f6f]' : 'text-black')
                        }
                        style={{
                          fontSize: `clamp(7px, ${charScale / width}cqw, 36px)`,
                        }}
                        value={entries[cell] ?? ''}
                        autoCapitalize="characters"
                        autoComplete="off"
                        spellCheck={false}
                        readOnly={solved}
                        onFocus={(event) => {
                          setActive(cell)
                          event.currentTarget.select()
                        }}
                        // A tap on the square that is already selected turns the word, as on NYT.
                        onPointerDown={(event) => {
                          if (document.activeElement === event.currentTarget && crossingClue) {
                            setDirection(crossingClue.direction)
                          }
                        }}
                        onClick={(event) => {
                          event.currentTarget.select()
                        }}
                        onKeyDown={(event) => onKey(event, cell)}
                        autoFocus={isSelected}
                        onChange={(event) => {
                          // Phone keyboards, swipe typing and dictation send no key events, so their text arrives here:
                          // only the newly typed letters count, 1 per square. A paste fills the square as a rebus.
                          const { inputType, data } = event.nativeEvent as InputEvent
                          const value = cleanCellEntry(event.target.value)
                          const typed = inputType === 'insertFromPaste' ? '' : cleanCellEntry(data ?? '')
                          if (typed) fill(cell, [...typed])
                          else if (!value) clear(cell, false)
                          else if (inputType === 'insertFromPaste') fill(cell, [value])
                        }}
                      />
                    </div>
                  )
                })}
              </div>
              {overlayUrl && (
                <img
                  src={overlayUrl}
                  alt=""
                  className="pointer-events-none absolute inset-0 z-10 size-full object-contain"
                />
              )}
            </div>

            {!solved && (
              <div className="mx-auto mt-2 flex w-full max-w-[620px] flex-wrap items-center gap-2">
                <p className="mr-auto text-xs text-[#6f6f6f] pointer-coarse:invisible">
                  Arrows move · Space switches direction · Esc for Rebus
                </p>
                {rebus && (
                  <form
                    className="flex flex-wrap items-center gap-2 rounded border border-[#dcdcdc] bg-[#f8f8f8] px-2.5 py-1.5 text-sm"
                    onSubmit={(event) => {
                      event.preventDefault()
                      fill(active, [rebusValue])
                      setRebus(false)
                      if (!rebusValue) focus(active)
                    }}
                  >
                    <label className="font-medium">
                      Rebus{' '}
                      <input
                        className="ml-1 w-28 rounded border border-[#ccc] bg-white px-2 py-1 text-sm uppercase"
                        maxLength={32}
                        autoFocus
                        value={rebusValue}
                        onKeyDown={(event) => {
                          if (event.key !== 'Escape') return
                          setRebus(false)
                          focus(active)
                        }}
                        onChange={(event) => setRebusValue(cleanCellEntry(event.target.value))}
                      />
                    </label>
                    <button className="min-h-8 rounded bg-[#121212] px-3 text-xs font-semibold text-white">
                      Apply
                    </button>
                    <button
                      type="button"
                      className="min-h-8 rounded border border-[#ccc] bg-white px-2.5 text-xs"
                      onClick={() => {
                        setRebus(false)
                        focus(active)
                      }}
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </div>
            )}
          </section>

          {/* NYT-style independent scrollable ACROSS and DOWN columns */}
          <div className="grid gap-4 sm:grid-cols-2 md:h-[min(68vh,38rem)]">
            {directions.map((axis) => (
              <section key={axis} aria-label={axis} className="flex min-h-0 flex-col">
                <h3 className="shrink-0 border-b border-[#e6e6e6] pb-1.5 text-xs font-bold tracking-wider text-[#121212] uppercase">
                  {axis}
                </h3>
                <ol
                  ref={axis === 'Across' ? acrossList : downList}
                  className="mt-1 min-h-0 flex-1 space-y-0.5 md:overflow-y-auto"
                >
                  {clues
                    .filter((clue) => clue.direction === axis)
                    .map((clue) => {
                      const key = `${clue.number} ${clue.direction}`
                      const isSel = clue === selected
                      const isCross = clue === crossingClue
                      const isRel = relatedClueKeys.has(key)
                      const done = clue.cells.every((cell) => Boolean(entries[cell]))
                      return (
                        <li key={clue.number}>
                          <button
                            type="button"
                            data-clue-key={key}
                            aria-pressed={isSel}
                            onClick={() => pick(clue)}
                            className={
                              'flex min-h-9 w-full gap-2 border-l-[10px] px-2 py-1.5 text-left text-sm leading-snug transition-colors ' +
                              (isSel
                                ? 'border-l-[#0092e6] bg-[#d9f0ff] text-black'
                                : isCross
                                  ? 'border-l-[#0092e6] bg-white text-black hover:bg-[#f4f4f4]'
                                  : isRel
                                    ? 'border-l-transparent bg-[#ffeca0] text-black'
                                    : 'border-l-transparent hover:bg-[#f4f4f4]') +
                              (!isSel && !isRel && done ? ' text-black/45' : '')
                            }
                          >
                            <strong className="w-6 shrink-0 text-right font-bold tabular-nums">{clue.number}</strong>
                            <span className="mr-auto min-w-0 break-words">
                              <NytMarkup html={clue.formatted} fallback={clue.text} />
                            </span>
                            {onClue.get(key)?.map((who, i) => (
                              <span
                                key={i}
                                title={`${who} is on this clue`}
                                className="mt-1.5 size-2 shrink-0 rounded-full"
                                style={{ background: peerColor(who) }}
                              />
                            ))}
                          </button>
                        </li>
                      )
                    })}
                </ol>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
