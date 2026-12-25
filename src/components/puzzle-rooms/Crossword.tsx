'use client'

import Link from 'next/link'
import { peerColor } from '@/lib/presence'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import BarButton from '@/components/BarButton'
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
  type RoomEdit,
} from '@/lib/puzzle-rooms/types'
import RoomLobby, { type RoomBoardProps } from './RoomLobby'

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
    <div className="mx-auto w-full max-w-5xl">
      <DayNav
        title="Crossword"
        path="/games/crossword"
        day={day || undefined}
        label={mini ? 'NYT Daily Mini' : 'Daily crossword'}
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
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <p>{mini ? 'NYT Daily Mini' : 'Full-size daily crossword'}</p>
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
        puzzle={room.puzzle.board}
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
const arrow = 'grid size-10 shrink-0 place-items-center rounded-md text-2xl leading-none hover:bg-[var(--ink-border)]'

function CrosswordGrid({
  puzzle,
  entries,
  solved,
  edit,
  peers,
  onCell,
}: {
  puzzle: CrosswordBoard
  entries: Record<number, string>
  solved: boolean
  edit: (edit: RoomEdit) => void
} & Pick<RoomBoardProps, 'peers' | 'onCell'>) {
  const { width, height, clues, blocks } = puzzle
  const [active, setActive] = useState(() => blocks.indexOf(false))
  const [direction, setDirection] = useState<CrosswordClue['direction']>('Across')
  const [rebus, setRebus] = useState(false)
  const [rebusValue, setRebusValue] = useState('')
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const numbers = new Map(clues.map((clue) => [clue.cells[0], clue.number]))
  const crossing = clues.filter((clue) => clue.cells.includes(active))
  const selected = crossing.find((clue) => clue.direction === direction) ?? crossing[0]
  const highlighted = new Set(selected?.cells)
  const { area, bar } = usePinnedBar<HTMLElement>()
  const filled = Object.keys(entries).length
  useEffect(() => onCell(active, selected?.direction ?? direction), [onCell, active, selected?.direction, direction])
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
  const total = blocks.filter((block) => !block).length

  // Keeps the selected clue in view in the clue list, where the list scrolls on its own (wide screens). On a phone
  // the list is part of the page, and the pinned clue bar above the grid shows the clue instead.
  const lists = useRef<HTMLDivElement>(null)
  const clueKey = selected && `${selected.number} ${selected.direction}`
  useEffect(() => {
    const box = lists.current,
      row = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !row || box.scrollHeight <= box.clientHeight) return
    const frame = box.getBoundingClientRect(),
      at = row.getBoundingClientRect()
    if (at.top >= frame.top && at.bottom <= frame.bottom) return
    box.scrollTo({ top: box.scrollTop + at.top - frame.top - (frame.height - at.height) / 2, behavior: 'smooth' })
  }, [clueKey])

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
    if (solved) return
    const cells = selected?.cells.includes(cell) ? selected.cells : [cell]
    const start = cells.indexOf(cell)
    const written = values.slice(0, cells.length - start)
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
    if (solved) return
    const previous = back ? selected?.cells[selected.cells.indexOf(cell) - 1] : undefined
    if (back && !entries[cell] && previous !== undefined) edit({ cell: previous, value: '' })
    else edit({ cell, value: '' })
    if (previous !== undefined) focus(previous)
  }

  /** Steps to the previous or next clue in list order, wrapping from the last Down to the first Across. */
  function step(back: boolean) {
    const at = selected ? clues.indexOf(selected) : 0
    pick(clues[(at + (back ? -1 : 1) + clues.length) % clues.length]!)
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>, cell: number) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return
    const key = event.key
    if (key.length === 1 && cellEntry.test(key.toUpperCase())) {
      event.preventDefault()
      fill(cell, [key.toUpperCase()])
      return
    }
    if (key === 'Backspace' || key === 'Delete') {
      event.preventDefault()
      clear(cell, key === 'Backspace')
    } else if (key === ' ') {
      event.preventDefault()
      const other = crossing.find((clue) => clue !== selected)
      if (other) setDirection(other.direction)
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
      const step = (horizontal ? 1 : width) * (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1)
      for (let next = cell + step; next >= 0 && next < blocks.length; next += step) {
        if (horizontal && Math.floor(cell / width) !== Math.floor(next / width)) break
        if (!blocks[next]) {
          focus(next)
          break
        }
      }
    }
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-1">
        <div>
          <h2 className="font-lora text-lg font-semibold">
            {puzzle.title} · <time dateTime={puzzle.date}>{puzzle.date}</time>
          </h2>
          <p className="text-xs text-[var(--ink-muted)]">
            {puzzle.creditUrl ? (
              <a className="underline underline-offset-2" href={puzzle.creditUrl}>
                {puzzle.credit}
              </a>
            ) : (
              puzzle.credit
            )}
          </p>
        </div>
        <p className="text-sm font-semibold" role="status">
          {solved
            ? 'Solved together!'
            : filled === total
              ? 'Grid filled. Check your answers.'
              : `${filled} / ${total} squares filled`}
        </p>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(16rem,0.85fr)]">
        <section ref={area} aria-label="Crossword board" className="touch-manipulation">
          <div
            ref={bar}
            className="sticky top-0 z-10 mb-2 flex min-h-12 items-center gap-2 rounded-md bg-[var(--ink-paper)] px-1 py-2"
          >
            {/* Phones have no Tab key, so arrows either side of the clue step through the clues. */}
            <BarButton className={arrow} aria-label="Previous clue" onPress={() => step(true)}>
              ‹
            </BarButton>
            {selected && (
              <p className="mr-auto text-sm">
                <strong>
                  {selected.number} {selected.direction}
                </strong>{' '}
                {selected.text}
              </p>
            )}
            {crossing.length > 1 && (
              <BarButton
                className={action}
                onPress={() => {
                  const other = crossing.find((clue) => clue !== selected)
                  if (other) setDirection(other.direction)
                  focus(active)
                }}
              >
                Switch
              </BarButton>
            )}
            <BarButton className={arrow} aria-label="Next clue" onPress={() => step(false)}>
              ›
            </BarButton>
          </div>
          <div
            className="[container-type:inline-size] grid w-full overflow-hidden border border-[#445161] bg-[#445161]"
            style={{
              gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
              aspectRatio: `${width} / ${height}`,
              gap: 1,
            }}
          >
            {blocks.map((block, cell) =>
              block ? (
                <span key={cell} className="bg-[#253241]" aria-hidden="true" />
              ) : (
                <div
                  key={cell}
                  className="relative min-h-0 min-w-0"
                  style={{ background: active === cell ? '#f5d278' : highlighted.has(cell) ? '#dbeafb' : '#fff' }}
                >
                  {puzzle.circles?.includes(cell) && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-[12%] rounded-full border border-[#536777]"
                    />
                  )}
                  {tints.has(cell) && active !== cell && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{ background: tints.get(cell), opacity: highlighted.has(cell) ? 0.12 : 0.2 }}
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
                      className="pointer-events-none absolute top-0 left-[8%] leading-none font-medium text-[#243548]"
                      style={{ fontSize: `clamp(6px, ${34 / width}cqw, 13px)` }}
                    >
                      {numbers.get(cell)}
                    </span>
                  )}
                  <input
                    ref={(node) => {
                      inputs.current[cell] = node
                    }}
                    aria-label={`Row ${Math.floor(cell / width) + 1}, column ${(cell % width) + 1}`}
                    tabIndex={active === cell ? 0 : -1}
                    className="absolute inset-0 size-full min-w-0 bg-transparent pt-[12%] text-center leading-none font-bold text-[#142231] selection:bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#255081]"
                    style={{
                      fontSize: `clamp(10px, ${((entries[cell]?.length ?? 0) > 1 ? 28 : 55) / width}cqw, 36px)`,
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
                    // A tap on the square that is already selected turns the word, as in the Mini.
                    onPointerDown={(event) => {
                      const other = crossing.find((clue) => clue !== selected)
                      if (document.activeElement === event.currentTarget && other) setDirection(other.direction)
                    }}
                    onClick={(event) => {
                      event.currentTarget.select()
                    }}
                    onKeyDown={(event) => onKey(event, cell)}
                    autoFocus={active === cell}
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
              ),
            )}
          </div>
          {!solved && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="mr-auto text-xs text-[var(--ink-muted)] pointer-coarse:invisible">
                Arrow keys move · Space switches direction
              </p>
              <button
                type="button"
                className={action}
                onClick={() => {
                  setRebusValue(entries[active] ?? '')
                  setRebus((open) => !open)
                }}
                aria-expanded={rebus}
              >
                Rebus
              </button>
              {rebus && (
                <form
                  className="flex flex-wrap items-center gap-2 text-sm"
                  onSubmit={(event) => {
                    event.preventDefault()
                    fill(active, [rebusValue])
                    setRebus(false)
                    if (!rebusValue) focus(active)
                  }}
                >
                  <label>
                    Square entry{' '}
                    <input
                      className="w-24 rounded border p-1"
                      maxLength={16}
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
                  <button className={action}>Apply</button>
                </form>
              )}
            </div>
          )}
        </section>
        <div ref={lists} className="grid gap-3 sm:grid-cols-2 md:max-h-[min(70vh,42rem)] md:overflow-y-auto">
          {directions.map((axis) => (
            <section key={axis} aria-label={axis}>
              <h3 className="border-b border-[var(--ink-border)] pb-1 font-semibold">{axis}</h3>
              <ol className="mt-1">
                {clues
                  .filter((clue) => clue.direction === axis)
                  .map((clue) => {
                    const done = clue.cells.every((cell) => Boolean(entries[cell]))
                    return (
                      <li key={clue.number}>
                        <button
                          type="button"
                          aria-pressed={clue === selected}
                          onClick={() => pick(clue)}
                          className={
                            'flex min-h-9 w-full gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--ink-paper)] aria-pressed:bg-[#dbeafb] aria-pressed:text-[#142231] ' +
                            (done ? 'text-[var(--ink-muted)]' : '')
                          }
                        >
                          <strong className="w-6 shrink-0 tabular-nums">{clue.number}</strong>
                          <span className="mr-auto">{clue.text}</span>
                          {onClue.get(`${clue.number} ${clue.direction}`)?.map((who, i) => (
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
    </>
  )
}
