'use client'
import { SavedNote } from '@/components/daily/ScoreSync'
import { undoable } from '@/components/UndoBar'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePinnedBar } from '@/lib/use-pinned-bar'
import { formatTime, logResult, isPracticeResult, markPracticeIfFuture } from '@/lib/results'
import { runKey } from '@/lib/daily/saved-run'
import {
  clearMini,
  emptyMini,
  miniCellMatches,
  miniElapsed,
  pauseMini,
  resumeMini,
  finishMini,
  restoreMini,
  type MiniPuzzle,
  type MiniRun,
} from '@/lib/mini'
export type { MiniPuzzle } from '@/lib/mini'
/**
 * Renders a small dropdown of actions that closes after a pick or an outside click.
 */
function Menu({ label, items }: { label: string; items: [string, () => void][] }) {
  const [open, setOpen] = useState(false),
    box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <div ref={box} className="relative">
      <button
        className="rounded-full px-3 py-2 text-sm font-medium hover:bg-[var(--ink-border)]/40"
        aria-expanded={open}
        // A press keeps focus in the grid's cell, so typing after a pick still fills the grid. Keys can still reach it.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        {label} ▾
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-10 right-0 z-30 min-w-36 rounded-lg border bg-[var(--ink-paper)] py-1 shadow-lg"
        >
          {items.map(([name, run]) => (
            <button
              key={name}
              role="menuitem"
              onPointerDown={(e) => e.preventDefault()}
              className="block w-full px-4 py-2 text-left text-sm hover:bg-[var(--ink-border)]/40"
              onClick={() => {
                setOpen(false)
                run()
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Keeps the player's Autocheck choice across puzzles. */
const AUTOCHECK = 'mini:autocheck'
/**
 * Keeps the player's phone layout: the grid shrinks to fit above the phone keyboard, stays full size while the page
 * scrolls, or fits above the site's own keyboard in place of the phone's.
 */
const LAYOUT = 'mini:layout'
/** Remembers the phone keyboard's height, so the grid fits as the keyboard opens instead of after. */
const KEYBOARD = 'mini:keyboard'
type Layout = 'fit' | 'full' | 'keys'
const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', '⌄ZXCVBNM⌫']
/**
 * Holds the tallest visible screen seen at each screen width. Android shrinks the whole page for its keyboard where
 * iOS shrinks only the visible part, so the keyboard's height is measured against this instead of the page's height.
 */
const tallest = new Map<number, number>()

export default function MiniPlay({ puzzle, dailyDay }: { puzzle: MiniPuzzle; dailyDay?: string }) {
  const storageKey = runKey('mini', dailyDay ?? 'archive', puzzle.date)
  // A fresh puzzle starts its clock on load; only a puzzle paused by leaving the page asks to continue.
  const [run, setRun] = useState<MiniRun>(() => {
    let r: MiniRun
    try {
      r = restoreMini(JSON.parse(localStorage.getItem(storageKey) ?? 'null'), puzzle)
    } catch {
      r = emptyMini(puzzle)
    }
    return r.started ? r : resumeMini(r, Date.now())
  })
  const current = useRef(run),
    inputs = useRef<(HTMLInputElement | null)[]>([]),
    touchAt = useRef<[number, number]>([0, 0])
  const [active, setActive] = useState(() => puzzle.cells.findIndex(Boolean)),
    [direction, setDirection] = useState('Across'),
    [clock, setClock] = useState(() => Date.now())
  const [pencil, setPencil] = useState(false),
    [autocheck, setAutocheck] = useState(() => {
      try {
        return localStorage.getItem(AUTOCHECK) === '1'
      } catch {
        return false
      }
    }),
    [rebus, setRebus] = useState<{ index: number; draft: string } | null>(null)
  // With Autocheck on, a reloaded grid shows its wrong letters again.
  const [wrong, setWrong] = useState<number[]>(() =>
      autocheck
        ? puzzle.cells.flatMap((a, i) =>
            a && run.entries[i] && !miniCellMatches(puzzle, i, run.entries[i]!) ? [i] : [],
          )
        : [],
    ),
    [message, setMessage] = useState(''),
    [copied, setCopied] = useState(false)
  const save = useCallback(
    (r: MiniRun) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(pauseMini(r, Date.now())))
      } catch {}
    },
    [storageKey],
  )
  const commit = useCallback(
    (r: MiniRun) => {
      current.current = r
      setRun(() => r)
      save(r)
    },
    [save],
  )
  const clue =
    puzzle.clues.find((c) => c.direction === direction && c.cells.includes(active)) ??
    puzzle.clues.find((c) => c.cells.includes(active))
  const paused = run.activeSince === null && !run.complete
  // True while the Mini pins its own clue bar and grid, so the shared pinned bar stands aside.
  const own = useRef(false)
  const { area, bar } = usePinnedBar<HTMLDivElement>(own)
  // The grid mounts on the client only, after its puzzle loads, so the phone check and saved layout read at once.
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches),
    [layout, setLayout] = useState<Layout>(() => {
      try {
        const v = localStorage.getItem(LAYOUT)
        return v === 'full' || v === 'keys' ? v : 'fit'
      } catch {
        return 'fit'
      }
    }),
    [typing, setTyping] = useState(false)
  const grid = useRef<HTMLDivElement>(null),
    hold = useRef<HTMLDivElement>(null),
    keys = useRef<HTMLDivElement>(null),
    tapped = useRef(0),
    siteKeys = touch && layout === 'keys'
  // While a square has focus on a phone with a keyboard up, the clue bar and grid sit pinned as 1 block at the top of
  // the visible screen, sized to fit above the keyboard. Moving between squares then never scrolls anything, and the
  // bar cannot slide off screen while iOS pans the page for its keyboard.
  useEffect(() => {
    const view = window.visualViewport,
      box = area.current,
      el = grid.current,
      outer = hold.current
    if (!view || !box || !el || !outer || !touch || layout === 'full' || !typing || paused || run.complete) return
    const rows = puzzle.cells.length / puzzle.width
    // A tap on a square opens the phone keyboard, so its remembered height places the grid while it slides in. Other
    // focus, such as on load, waits for the keyboard's own resize instead.
    let guessUntil = performance.now() - tapped.current < 800 ? performance.now() + 1000 : 0
    let frame = 0
    const unpin = () => {
      own.current = false
      box.style.cssText = ''
      el.style.width = ''
      outer.style.minHeight = ''
    }
    /**
     * Pins the block at the visible screen's top and sizes the grid to fill the room down to the keyboard, at most 80%
     * of the screen's width. With no keyboard up, or while pinch zoomed, the block goes back into the page.
     */
    const place = () => {
      const full = Math.max(tallest.get(window.innerWidth) ?? 0, window.innerHeight)
      tallest.set(window.innerWidth, full)
      const shown = full - view.height,
        open = view.scale <= 1.02 && shown > full * 0.15
      let saved = 0
      try {
        if (!keys.current && open) localStorage.setItem(KEYBOARD, String(Math.round(shown)))
        if (performance.now() < guessUntil) saved = Number(localStorage.getItem(KEYBOARD)) || 0
      } catch {}
      if (view.scale > 1.02 || !(keys.current || open || saved)) return unpin()
      // The keyboard's top edge, measured from the visible screen's top.
      const edge = keys.current
        ? keys.current.getBoundingClientRect().top - view.offsetTop
        : view.height - (open ? 0 : saved)
      // Leaves the top margin, the gap under the bar and 12 px above the keyboard.
      const page = document.documentElement.clientWidth,
        side = Math.min(page * 0.8, ((edge - (bar.current?.offsetHeight ?? 0) - 24) * puzzle.width) / rows)
      // Too little room, as in landscape, leaves the grid in the page, where it can scroll.
      if (side < 180) return unpin()
      if (!own.current) outer.style.minHeight = `${outer.offsetHeight}px`
      own.current = true
      Object.assign(box.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        zIndex: '20',
        width: `${page}px`,
        maxWidth: 'none',
        margin: '0',
        padding: '4px 8px 8px',
        background: 'var(--ink-bg)',
        transform: `translate(${view.offsetLeft}px, ${view.offsetTop}px)`,
      })
      el.style.width = `${side}px`
    }
    // iOS pans the page for its keyboard after its last event has fired, so the block is placed every frame for 800 ms.
    const settle = () => {
      cancelAnimationFrame(frame)
      const end = performance.now() + 800
      const tick = () => {
        place()
        if (performance.now() < end) frame = requestAnimationFrame(tick)
      }
      tick()
    }
    // Each tap on a square may be the one that opens the phone keyboard, so it guesses again.
    let timer: ReturnType<typeof setTimeout> | undefined
    const tap = () => {
      guessUntil = performance.now() + 1000
      settle()
      clearTimeout(timer)
      timer = setTimeout(place, 1100)
    }
    settle()
    timer = setTimeout(place, 1100)
    el.addEventListener('touchend', tap, { passive: true })
    view.addEventListener('resize', settle)
    view.addEventListener('scroll', place)
    window.addEventListener('scroll', place, { passive: true })
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      el.removeEventListener('touchend', tap)
      view.removeEventListener('resize', settle)
      view.removeEventListener('scroll', place)
      window.removeEventListener('scroll', place)
      unpin()
    }
  }, [touch, layout, typing, puzzle, area, bar, run.complete, paused])
  // The running clock counts whole seconds like the original. A solved grid shows the saved time, rounded to nearest.
  const seconds = (run.complete ? Math.round : Math.floor)(miniElapsed(run, clock) / 1000)
  useEffect(() => {
    const timer = setInterval(() => {
      setClock(Date.now())
      save(current.current)
    }, 1000)
    const leave = () => {
      const stopped = pauseMini(current.current, Date.now())
      current.current = stopped
      setRun(stopped)
      save(stopped)
    }
    const visibility = () => {
      if (document.hidden) leave()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', leave)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', leave)
      save(current.current)
    }
  }, [save])
  // An unassisted solve sends its time. A grid finished with Check or Reveal sends 0, so it shows as completed on
  // the shelf and the boards while ranking below every timed solve.
  const unranked = run.complete && run.assisted && run.firstSolveSeconds === null,
    solo = run.firstSolveSeconds !== null && !run.assisted
  useEffect(() => {
    if (!dailyDay || (!solo && !unranked)) return
    logResult('mini', solo ? run.firstSolveSeconds! : 0, undefined, dailyDay, {
      moves: run.entries,
      seconds: solo ? run.firstSolveSeconds! : Math.round(run.elapsedMs / 1000),
      solved: solo,
      sourceDate: puzzle.date,
      puzzleId: `mini:${puzzle.date}`,
      scoringVersion: 2,
    })
  }, [solo, unranked, run.firstSolveSeconds, run.entries, run.elapsedMs, dailyDay, puzzle.date])
  function focus(i: number, d = direction) {
    if (puzzle.cells[i]) {
      setActive(i)
      setDirection(d)
      // The grid moves focus without scrolling, so the page holds still while typing across squares.
      inputs.current[i]?.focus({ preventScroll: true })
      inputs.current[i]?.select()
    }
  }
  function nextClue(step: number) {
    const i = puzzle.clues.indexOf(clue!),
      next = puzzle.clues[(i + step + puzzle.clues.length) % puzzle.clues.length]!
    focus(next.cells.find((i) => !current.current.entries[i]) ?? next.cells[0]!, next.direction)
  }
  function advance() {
    const indices = clue?.cells ?? [active],
      offset = indices.indexOf(active)
    const next = [...indices.slice(offset + 1), ...indices.slice(0, offset)].find((i) => !current.current.entries[i])
    if (next !== undefined) focus(next)
    else if (offset < indices.length - 1) focus(indices[offset + 1]!)
    else nextClue(1)
  }
  function enter(i: number, value: string, fromRebus = false) {
    if (paused || run.complete) return
    markPracticeIfFuture('mini', dailyDay)
    const upper = value.toUpperCase()
    const text = fromRebus ? upper.trim() : upper.replace(/[^A-Z0-9–—-]/g, '').slice(-1)
    const r = current.current,
      entries = r.entries.map((v, j) => (j === i ? text : v))
    const correct = miniCellMatches(puzzle, i, text)
    const confirmed = autocheck && correct ? [...new Set([...r.confirmed, i])] : r.confirmed.filter((j) => j !== i)
    const next = {
      ...r,
      entries,
      pencil: pencil ? [...new Set([...r.pencil, i])] : r.pencil.filter((j) => j !== i),
      confirmed,
    }
    // eslint-disable-next-line react-hooks/purity -- Called only by input events; sample the exact completion time.
    const now = Date.now()
    commit(finishMini(next, puzzle, now))
    setClock(now)
    setMessage('')
    setWrong((previous) =>
      autocheck && text && !correct ? [...new Set([...previous, i])] : previous.filter((j) => j !== i),
    )
    if (text && !fromRebus) advance()
  }
  /**
   * Clears square `i`, or the square before it in the word when `i` is already empty, and moves back 1 square.
   */
  function erase(i: number) {
    const indices = clue?.cells ?? [i],
      previous = indices[indices.indexOf(i) - 1]
    if (!current.current.entries[i] && previous !== undefined) {
      enter(previous, '')
      focus(previous)
    } else {
      enter(i, '')
      if (previous !== undefined) focus(previous)
    }
  }
  /**
   * Switches the phone layout and keeps the choice. The square takes focus again, so the phone keyboard opens or
   * closes to match.
   */
  function pickLayout(l: Layout) {
    setLayout(l)
    try {
      localStorage.setItem(LAYOUT, l)
    } catch {}
    const input = inputs.current[active]
    input?.blur()
    setTimeout(() => input?.focus({ preventScroll: true }))
  }
  function help(reveal: boolean, scope: string) {
    const indices =
      scope === 'square'
        ? [active]
        : scope === 'word'
          ? (clue?.cells ?? [active])
          : puzzle.cells.flatMap((a, i) => (a ? [i] : []))
    const r = current.current,
      entries = reveal ? r.entries.map((v, i) => (indices.includes(i) ? (puzzle.cells[i] ?? '') : v)) : r.entries
    const confirmed = [
      ...new Set([...r.confirmed, ...indices.filter((i) => entries[i] && miniCellMatches(puzzle, i, entries[i]!))]),
    ]
    // eslint-disable-next-line react-hooks/purity -- Called only by a help-button event, never while rendering.
    const now = Date.now()
    commit(finishMini({ ...r, entries, confirmed, assisted: true }, puzzle, now))
    setClock(now)
    setWrong(indices.filter((i) => entries[i] && !miniCellMatches(puzzle, i, entries[i]!)))
    setMessage(
      reveal
        ? 'Correct letters revealed. Assisted solve.'
        : 'Checked filled squares. Incorrect letters are marked; confirmed letters are blue.',
    )
  }
  /**
   * Turns Autocheck on or off and keeps the choice for later puzzles. Turning it on checks the letters already in the
   * grid at once, as the NYT Mini does, without marking the solve assisted.
   */
  function toggleAutocheck(on: boolean) {
    setAutocheck(on)
    try {
      localStorage.setItem(AUTOCHECK, on ? '1' : '0')
    } catch {}
    if (!on) return setWrong([])
    const r = current.current,
      filled = puzzle.cells.flatMap((a, i) => (a && r.entries[i] ? [i] : []))
    commit({
      ...r,
      confirmed: [...new Set([...r.confirmed, ...filled.filter((i) => miniCellMatches(puzzle, i, r.entries[i]!))])],
    })
    setWrong(filled.filter((i) => !miniCellMatches(puzzle, i, r.entries[i]!)))
  }
  function clearPuzzle() {
    const prev = current.current
    if (prev.complete) return
    undoable('Grid cleared', {
      undo: () => {
        if (current.current.complete) return
        commit({ ...current.current, entries: prev.entries, confirmed: prev.confirmed, pencil: prev.pencil })
        setWrong(wrong)
      },
    })
    commit(clearMini(prev))
    setWrong([])
    setMessage('')
    focus(puzzle.cells.findIndex(Boolean))
  }
  useEffect(() => {
    if (!paused && !run.complete) inputs.current[active]?.focus({ preventScroll: true })
  }, [paused, run.complete, active])
  const status = run.complete ? 'Puzzle solved' : ''
  /**
   * Shares the solve time through the phone share sheet, or copies it on desktop.
   */
  async function share() {
    const text = [
      `Mini ${puzzle.date}`,
      `Solved in ${formatTime(seconds)}${run.assisted ? ' · assisted' : ''}`,
      'sfjc.dev/games/mini',
    ].join('\n')
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ text }).catch(() => {})
    await navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => {},
    )
  }
  // A press on a clue control keeps focus in the grid, so a phone keyboard stays up instead of closing and reopening
  // and shifting the page each time.
  const keep = (e: { preventDefault: () => void }) => e.preventDefault()
  const tool = 'rounded-full px-3 py-2 text-sm font-medium hover:bg-[var(--ink-border)]/40 disabled:opacity-30'
  const toolbar = (
    <div className="flex items-center gap-1 border-b pb-2" style={{ borderColor: 'var(--ink-border)' }}>
      <button
        className={`${tool} tabular-nums`}
        disabled={run.complete}
        title={paused ? 'Resume' : 'Pause'}
        aria-label={paused ? 'Resume puzzle' : 'Pause puzzle'}
        onClick={() => {
          setClock(Date.now())
          commit(paused ? resumeMini(current.current, Date.now()) : pauseMini(current.current, Date.now()))
        }}
      >
        {run.complete ? '' : paused ? '▶ ' : '❚❚ '}
        {formatTime(seconds)}
      </button>
      <span className="mr-auto text-xs text-[var(--ink-muted)]">
        {run.assisted && !run.complete
          ? 'Assisted · not ranked'
          : dailyDay && isPracticeResult('mini', dailyDay)
            ? 'Practice'
            : ''}
      </span>
      {!paused && !run.complete && (
        <>
          <button
            className={tool}
            aria-pressed={pencil}
            title="Pencil: gray, tentative letters"
            onPointerDown={keep}
            style={pencil ? { background: 'var(--ink-text)', color: 'var(--ink-bg)' } : undefined}
            onClick={() => setPencil((v) => !v)}
          >
            ✏️
          </button>
          <Menu
            label="Check"
            items={[
              ['Autocheck' + (autocheck ? ' ✓' : ''), () => toggleAutocheck(!autocheck)],
              ['Square', () => help(false, 'square')],
              ['Word', () => help(false, 'word')],
              ['Puzzle', () => help(false, 'puzzle')],
            ]}
          />
          <Menu
            label="Reveal"
            items={[
              ['Square', () => help(true, 'square')],
              ['Word', () => help(true, 'word')],
              ['Puzzle', () => help(true, 'puzzle')],
              ['Clear puzzle', clearPuzzle],
            ]}
          />
          {touch && (
            <Menu
              label="⌨"
              items={[
                ['Fit grid above keyboard' + (layout === 'fit' ? ' ✓' : ''), () => pickLayout('fit')],
                ['Full-size grid, page scrolls' + (layout === 'full' ? ' ✓' : ''), () => pickLayout('full')],
                ['Site keyboard' + (layout === 'keys' ? ' ✓' : ''), () => pickLayout('keys')],
              ]}
            />
          )}
        </>
      )}
    </div>
  )
  if (paused)
    return (
      <section className="space-y-4">
        {toolbar}
        <div
          className="space-y-4 rounded-xl border bg-[var(--ink-paper)] p-8 text-center"
          role="dialog"
          aria-label="Mini paused"
        >
          <h3 className="font-lora text-2xl">Paused</h3>
          <p className="text-sm text-[var(--ink-muted)]">By {puzzle.constructors.join(', ')}</p>
          <button
            className="rounded-full bg-[var(--ink-text)] px-8 py-3 font-semibold text-[var(--ink-bg)]"
            aria-label="Continue puzzle"
            data-hotkey="Enter Space Escape"
            onClick={() => {
              setClock(Date.now())
              commit(resumeMini(current.current, Date.now()))
            }}
          >
            Continue
          </button>
        </div>
      </section>
    )
  return (
    <section className="space-y-3">
      {toolbar}
      {rebus && <p className="text-sm">Rebus: type several letters, then Enter. Escape exits.</p>}
      {/* Manipulation stops iOS Safari's double-tap zoom, which ignores the page's maximum scale and fires when quick
          taps land on a black square or cell border. Pinch zoom still works. */}
      <div ref={hold}>
        <div
          ref={area}
          className="mx-auto w-full max-w-sm touch-manipulation space-y-2"
          onFocus={() => setTyping(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTyping(false)
          }}
        >
          <div
            ref={bar}
            role="status"
            aria-live="polite"
            className="flex h-16 items-center gap-1 rounded-lg px-1 text-sm leading-tight font-medium"
            style={{ background: '#a7d8ff', color: '#111' }}
          >
            {status ? (
              <span className="flex-1 px-2 text-center font-semibold">{status}</span>
            ) : (
              <>
                <button
                  className="min-w-10 px-2 py-2 text-xl"
                  aria-label="Previous clue"
                  onPointerDown={keep}
                  onClick={() => nextClue(-1)}
                >
                  ‹
                </button>
                <span className="line-clamp-3 flex-1">
                  {message || (
                    <>
                      <strong>
                        {clue?.number}
                        {clue?.direction[0]}
                      </strong>{' '}
                      {clue?.text}
                    </>
                  )}
                </span>
                <button
                  className="min-w-10 px-2 py-2 text-xl"
                  aria-label="Next clue"
                  onPointerDown={keep}
                  onClick={() => nextClue(1)}
                >
                  ›
                </button>
              </>
            )}
          </div>
          <div
            ref={grid}
            className="mx-auto grid w-full border-2 border-black"
            style={{ gridTemplateColumns: `repeat(${puzzle.width},minmax(0,1fr))` }}
          >
            {puzzle.cells.map((answer, i) => {
              const number = puzzle.clues.find((c) => c.cells[0] === i)?.number
              return (
                <div
                  key={i}
                  className="relative aspect-square border"
                  style={{
                    background: answer
                      ? i === active
                        ? '#ffda00'
                        : clue?.cells.includes(i)
                          ? '#a7d8ff'
                          : 'var(--ink-paper)'
                      : '#000',
                  }}
                >
                  {number && (
                    <span className="pointer-events-none absolute top-0 left-1 z-10 text-xs text-black">{number}</span>
                  )}
                  {answer && (
                    <input
                      ref={(e) => {
                        inputs.current[i] = e
                      }}
                      aria-label={`Row ${Math.floor(i / puzzle.width) + 1}, column ${(i % puzzle.width) + 1}${number ? `, ${number}` : ''}`}
                      aria-invalid={wrong.includes(i)}
                      autoComplete="off"
                      autoCapitalize="characters"
                      inputMode={siteKeys && rebus?.index !== i ? 'none' : undefined}
                      spellCheck={false}
                      readOnly={run.complete}
                      value={rebus?.index === i ? rebus.draft : run.entries[i]}
                      className={`h-full w-full min-w-0 bg-transparent pt-2 text-center text-xl font-semibold outline-offset-[-3px] selection:bg-transparent ${rebus?.index === i ? '' : 'caret-transparent'}`}
                      style={{
                        color: wrong.includes(i)
                          ? '#e63333'
                          : run.confirmed.includes(i)
                            ? '#2860d8'
                            : run.pencil.includes(i)
                              ? '#6f6f6f'
                              : '#000',
                      }}
                      onFocus={(e) => {
                        setActive(i)
                        e.currentTarget.select()
                      }}
                      // A finger tap is handled on release instead, so iOS never scrolls the page to the square it focuses.
                      onTouchStart={(e) => {
                        const t = e.touches[0]!
                        touchAt.current = [t.clientX, t.clientY]
                      }}
                      onTouchEnd={(e) => {
                        const t = e.changedTouches[0]!,
                          [x, y] = touchAt.current
                        if (run.complete || Math.hypot(t.clientX - x, t.clientY - y) > 10) return
                        e.preventDefault()
                        tapped.current = performance.now()
                        const input = e.currentTarget
                        if (document.activeElement !== input) focus(i)
                        // The square holds focus with no keyboard up, as after load or Android's back key, so the
                        // tap opens the keyboard instead of turning the word.
                        else if (!own.current && !siteKeys) {
                          input.blur()
                          input.focus({ preventScroll: true })
                        } else setDirection((d) => (d === 'Across' ? 'Down' : 'Across'))
                      }}
                      onPointerDown={(e) => {
                        if (e.pointerType !== 'touch' && document.activeElement === e.currentTarget)
                          setDirection((d) => (d === 'Across' ? 'Down' : 'Across'))
                      }}
                      onChange={(e) => {
                        if (rebus?.index === i) setRebus({ index: i, draft: e.target.value })
                        else enter(i, e.target.value)
                      }}
                      onBlur={() => {
                        if (rebus?.index !== i) return
                        setRebus(null)
                        enter(i, rebus.draft, true)
                      }}
                      onKeyDown={(e) => {
                        if (rebus?.index === i && !(e.key === 'Escape' && e.shiftKey)) {
                          e.stopPropagation()
                          if (e.key === 'Tab') e.preventDefault()
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            e.preventDefault()
                            setRebus(null)
                            if (e.key === 'Enter') enter(i, rebus.draft, true)
                          }
                          return
                        }
                        // Alt+S, W or P checks the square, word or puzzle, and with Shift reveals it.
                        if (e.altKey && !e.metaKey && !e.ctrlKey) {
                          const scope = ({ KeyS: 'square', KeyW: 'word', KeyP: 'puzzle' } as const)[e.code as 'KeyS']
                          if (scope && !run.complete) {
                            e.preventDefault()
                            help(e.shiftKey, scope)
                          }
                          return
                        }
                        if (e.key === 'Tab') {
                          e.preventDefault()
                          nextClue(e.shiftKey ? -1 : 1)
                          return
                        }
                        if (e.key === '[' || e.key === ']') {
                          e.preventDefault()
                          nextClue(e.key === '[' ? -1 : 1)
                          return
                        }
                        if (e.key === 'Home' || e.key === 'End') {
                          e.preventDefault()
                          const cs = clue?.cells
                          if (cs) focus(e.key === 'Home' ? cs[0]! : cs[cs.length - 1]!)
                          return
                        }
                        if (e.key === 'Escape' && e.shiftKey && !run.complete) {
                          e.preventDefault()
                          setRebus(null)
                          setClock(Date.now())
                          commit(pauseMini(current.current, Date.now()))
                          return
                        }
                        if (e.key === 'Delete' && !rebus && !run.complete) {
                          e.preventDefault()
                          enter(i, '')
                          return
                        }
                        if (e.key === 'Escape' && !run.complete) {
                          e.preventDefault()
                          setRebus({ index: i, draft: current.current.entries[i] ?? '' })
                          return
                        }
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          nextClue(1)
                          return
                        }
                        if (e.key === ' ') {
                          e.preventDefault()
                          setDirection((d) => (d === 'Across' ? 'Down' : 'Across'))
                          return
                        }
                        if (e.key.startsWith('Arrow')) {
                          e.preventDefault()
                          const d = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? 'Across' : 'Down'
                          // An arrow always moves 1 square and the word turns to follow it.
                          setDirection(d)
                          const step =
                            (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) *
                            (d === 'Across' ? 1 : puzzle.width)
                          // Skips over black squares to the next open one in line, as the full-size crossword does.
                          for (let next = i + step; next >= 0 && next < puzzle.cells.length; next += step) {
                            if (d === 'Across' && Math.floor(next / puzzle.width) !== Math.floor(i / puzzle.width))
                              break
                            if (puzzle.cells[next]) {
                              focus(next)
                              break
                            }
                          }
                          return
                        }
                        if (run.complete) return
                        if (!rebus && /^[a-z0-9–—-]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
                          e.preventDefault()
                          enter(i, e.key)
                          return
                        }
                        if (e.key === 'Backspace' && !rebus) {
                          e.preventDefault()
                          erase(i)
                        }
                      }}
                    />
                  )}
                  {wrong.includes(i) && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 100 100"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <line x1="8" y1="92" x2="92" y2="8" stroke="#e63333" strokeWidth="4" />
                    </svg>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {run.complete && (
        <div
          className="mx-auto w-full max-w-sm space-y-2 rounded-xl border bg-[var(--ink-paper)] p-5 text-center"
          data-testid="mini-result"
        >
          <h3 className="font-lora text-2xl">Congratulations!</h3>
          <p className="text-3xl tabular-nums">{formatTime(seconds)}</p>
          <p className="text-sm text-[var(--ink-muted)]">
            {run.assisted ? 'Assisted · not ranked' : 'Solved without help'}
          </p>
          {dailyDay && !run.assisted && (
            <p className="text-sm text-[var(--ink-muted)]">
              {isPracticeResult('mini', dailyDay) ? 'Future preview · practice only' : <SavedNote />}
            </p>
          )}
          <button
            className="rounded-full bg-[var(--ink-text)] px-6 py-2.5 text-sm font-semibold text-[var(--ink-bg)]"
            data-hotkey="s"
            onClick={share}
          >
            {copied ? 'Copied' : 'Share'}
          </button>
        </div>
      )}
      {siteKeys && typing && !run.complete && (
        <>
          {/* Holds room at the page's end, so the clue lists can scroll out from under the keyboard. */}
          <div className="h-52" aria-hidden="true" />
          <div
            ref={keys}
            className="fivefold-keys fixed inset-x-0 bottom-0 z-20 touch-manipulation bg-[var(--ink-paper)] px-1 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] shadow-[0_-1px_3px_rgb(0_0_0/0.15)] select-none"
            aria-label="Keyboard"
          >
            {KEYS.map((row) => (
              <div key={row}>
                {[...row].map((k) => (
                  <button
                    key={k}
                    type="button"
                    className="fivefold-key"
                    data-wide={k === '⌫' || k === '⌄'}
                    aria-label={k === '⌫' ? 'Delete' : k === '⌄' ? 'Hide keyboard' : k}
                    onPointerDown={keep}
                    onClick={() =>
                      k === '⌫'
                        ? erase(active)
                        : k === '⌄'
                          ? (document.activeElement as HTMLElement | null)?.blur()
                          : enter(active, k)
                    }
                  >
                    {k}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      <div className="grid gap-6 sm:grid-cols-2">
        {['Across', 'Down'].map((d) => (
          <div key={d}>
            <h3 className="text-lg font-semibold">{d}</h3>
            <ul className="space-y-2">
              {puzzle.clues
                .filter((c) => c.direction === d)
                .map((c) => (
                  <li key={c.number}>
                    <button
                      className="w-full rounded p-1 text-left hover:underline"
                      aria-pressed={clue === c}
                      onPointerDown={keep}
                      style={{ background: clue === c ? 'var(--ink-bg)' : undefined }}
                      onClick={() => {
                        const i = c.cells.find((i) => !run.entries[i]) ?? c.cells[0]!
                        focus(i, d)
                        // The list sits below the grid and the square may already hold focus, so it scrolls back.
                        inputs.current[i]?.scrollIntoView({ block: 'nearest' })
                      }}
                    >
                      <strong>{c.number}.</strong> {c.text}
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
