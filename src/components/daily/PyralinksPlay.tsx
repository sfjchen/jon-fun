'use client'
/**
 * Native Pyralinks player: renders the 15-node binary pyramid (Pyraphemes word
 * pyramids and PyrithmeticPlus math pyramids) with touch/mouse drag swaps,
 * tappable orange links that move as groups, zoom/pan viewport, explicit Guess
 * verification, win reveal, local run persistence, and verified logResult saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { PyralinksSheet } from '@/lib/daily/pyralinks'
import { runKey } from '@/lib/daily/saved-run'
import { formatTime, logResult } from '@/lib/results'
import {
  PYRALINKS_EDGES,
  PYRALINKS_ROWS,
  childIndices,
  computeGroupSwap,
  evaluatePyralinksGuess,
  lockedNodesFromEdges,
  parentIndex,
  pyralinksMaxGuesses,
  pyralinksShareText,
  replayPyralinks,
  replayPyralinksAttempt,
  seededShuffleIndices,
  type PyralinksGuessSummary,
} from '@/lib/pyralinks'
import '@/app/games/pyralinks/pyralinks.css'

type Props = {
  puzzle: PyralinksSheet
  dailyDay: string
}

type NodeCoord = {
  x: number
  y: number
  row: number
}

type SavedPyralinksState = {
  moves?: [number, number][]
  guessAtSwaps?: number[]
  groupSizes?: number[]
  guesses?: number
  guessHistory?: Partial<PyralinksGuessSummary>[]
  seconds?: number
  over?: boolean
  failed?: boolean
  marked?: number[]
  green?: number[]
  broken?: number[]
}

const BOARD_W = 580
const BOARD_H = 360

const PYRAMID_COORDS: readonly NodeCoord[] = PYRALINKS_ROWS.flatMap((row, rowIdx) => {
  const y = 13 + rowIdx * 25
  const count = row.length
  return row.map((_, colIdx) => ({
    x: ((colIdx + 0.5) / count) * 100,
    y,
    row: rowIdx,
  }))
})

const CONFETTI_PIECES = [
  { left: '12%', color: '#f97316', delay: '0ms' },
  { left: '24%', color: '#22c55e', delay: '70ms' },
  { left: '36%', color: '#ffa500', delay: '40ms' },
  { left: '48%', color: '#cfc6cc', delay: '110ms' },
  { left: '60%', color: '#f97316', delay: '30ms' },
  { left: '72%', color: '#22c55e', delay: '90ms' },
  { left: '84%', color: '#ffa500', delay: '50ms' },
]

/** Renders the small padlock badge shown on verified locked pyramid tiles. */
function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M5 6V4.5a3 3 0 1 1 6 0V6h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 14H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 6h1Zm1.5 0h3V4.5a1.5 1.5 0 1 0-3 0V6Z" />
    </svg>
  )
}

/** Parses and replays saved local state for a Pyralinks day. */
function restorePyralinksState(puzzle: PyralinksSheet, storageKey: string) {
  const maxGuesses = pyralinksMaxGuesses(puzzle)
  const initial = {
    arrangement: seededShuffleIndices(puzzle.day),
    swaps: [] as [number, number][],
    guessAtSwaps: [] as number[],
    groupSizes: [] as number[],
    guesses: 0,
    guessHistory: [] as PyralinksGuessSummary[],
    seconds: 0,
    solved: false,
    failed: false,
    markedEdges: new Set<number>(),
    greenEdges: new Set<number>(),
    brokenEdges: new Set<number>(),
  }
  if (typeof window === 'undefined') return initial
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return initial
    const parsed = JSON.parse(raw) as SavedPyralinksState | null
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.moves)) return initial
    const groupSizes = Array.isArray(parsed.groupSizes) ? parsed.groupSizes : parsed.moves.map(() => 1)
    const seconds = typeof parsed.seconds === 'number' && parsed.seconds >= 0 ? parsed.seconds : 0

    if (Array.isArray(parsed.guessAtSwaps) && parsed.guessAtSwaps.length > 0) {
      const attempt = replayPyralinksAttempt(
        puzzle,
        { swaps: parsed.moves, guesses: parsed.guessAtSwaps },
        { allowTrailingSwaps: !parsed.over },
      )
      if (typeof attempt !== 'string') {
        const solved = Boolean(parsed.over && attempt.solved)
        const failed = Boolean(!solved && ((parsed.over && parsed.failed) || attempt.exhausted))
        const finished = solved || failed
        const green = new Set<number>(finished ? Array.from({ length: 14 }, (_, i) => i + 1) : attempt.greenEdges)
        const marked = new Set<number>(
          finished
            ? []
            : (parsed.marked ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= 14 && !green.has(n)),
        )
        const broken = new Set<number>(finished ? [] : attempt.brokenEdges)
        return {
          arrangement: failed ? Array.from({ length: 15 }, (_, i) => i) : attempt.arrangement,
          swaps: parsed.moves,
          guessAtSwaps: parsed.guessAtSwaps.slice(0, attempt.guessesUsed),
          groupSizes,
          guesses: attempt.guessesUsed,
          guessHistory: attempt.guessHistory,
          seconds,
          solved,
          failed,
          markedEdges: marked,
          greenEdges: green,
          brokenEdges: broken,
        }
      }
    }

    const replayed = replayPyralinks(puzzle, parsed.moves)
    const solved = Boolean(parsed.over && replayed.solved)
    const failed = Boolean(parsed.over && parsed.failed && !solved)
    const finished = solved || failed
    const green = new Set<number>(
      finished
        ? Array.from({ length: 14 }, (_, i) => i + 1)
        : (parsed.green ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= 14),
    )
    const marked = new Set<number>(
      finished ? [] : (parsed.marked ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= 14 && !green.has(n)),
    )
    const broken = new Set<number>(
      finished ? [] : (parsed.broken ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= 14 && !green.has(n)),
    )
    const guesses =
      typeof parsed.guesses === 'number' && parsed.guesses >= 0 ? parsed.guesses : solved ? 1 : failed ? maxGuesses : 0
    const guessHistory: PyralinksGuessSummary[] = Array.isArray(parsed.guessHistory)
      ? parsed.guessHistory
          .filter((g): g is Partial<PyralinksGuessSummary> => Boolean(g) && typeof g.green === 'number')
          .map((g, i, arr) => {
            const greenCount = Math.max(0, Math.min(14, g.green!))
            const brokenCount = typeof g.broken === 'number' ? g.broken : 14 - greenCount
            const edges: ('green' | 'broken')[] =
              Array.isArray(g.edges) && g.edges.length === 14
                ? g.edges
                : Array.from({ length: 14 }, (_, eIdx) => (eIdx < greenCount ? 'green' : 'broken'))
            return {
              green: greenCount,
              broken: brokenCount,
              solved: typeof g.solved === 'boolean' ? g.solved : solved && i === arr.length - 1,
              edges,
            }
          })
      : solved
        ? [
            {
              green: 14,
              broken: 0,
              solved: true,
              edges: Array.from({ length: 14 }, () => 'green' as const),
            },
          ]
        : []
    const guessAtSwaps = Array.from({ length: guesses }, () => parsed.moves!.length)
    return {
      arrangement: failed ? Array.from({ length: 15 }, (_, i) => i) : replayed.arrangement,
      swaps: parsed.moves,
      guessAtSwaps,
      groupSizes,
      guesses,
      guessHistory,
      seconds,
      solved,
      failed,
      markedEdges: marked,
      greenEdges: green,
      brokenEdges: broken,
    }
  } catch {
    return initial
  }
}

export default function PyralinksPlay({ puzzle, dailyDay }: Props) {
  const storageKey = runKey('pyralinks', dailyDay, dailyDay)
  const maxGuesses = pyralinksMaxGuesses(puzzle)
  const restored = useMemo(() => restorePyralinksState(puzzle, storageKey), [puzzle, storageKey])

  const [arrangement, setArrangement] = useState<number[]>(() => restored.arrangement)
  const [swaps, setSwaps] = useState<[number, number][]>(() => restored.swaps)
  const [guessAtSwaps, setGuessAtSwaps] = useState<number[]>(() => restored.guessAtSwaps)
  const [groupSizes, setGroupSizes] = useState<number[]>(() => restored.groupSizes)
  const [guesses, setGuesses] = useState<number>(() => restored.guesses)
  const [guessHistory, setGuessHistory] = useState<PyralinksGuessSummary[]>(() => restored.guessHistory)
  const [seconds, setSeconds] = useState<number>(() => restored.seconds)
  const [solved, setSolved] = useState<boolean>(() => restored.solved)
  const [failed, setFailed] = useState<boolean>(() => restored.failed)
  const [markedEdges, setMarkedEdges] = useState<Set<number>>(() => restored.markedEdges)
  const [greenEdges, setGreenEdges] = useState<Set<number>>(() => restored.greenEdges)
  const [brokenEdges, setBrokenEdges] = useState<Set<number>>(() => restored.brokenEdges)

  const [selected, setSelected] = useState<number | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const [justSwapped, setJustSwapped] = useState<Set<number> | null>(null)
  const [justLocked, setJustLocked] = useState<Set<number> | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [includeShareDetails, setIncludeShareDetails] = useState(true)
  const submittedRef = useRef<boolean>(restored.solved || restored.failed)

  // Viewport fit, zoom & pan state
  const viewportRef = useRef<HTMLDivElement>(null)
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: BOARD_W, h: BOARD_H })
  const [zoom, setZoom] = useState<number>(1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })

  // Drag state for pointer drag-and-drop swaps
  const [dragState, setDragState] = useState<{
    fromIdx: number
    overIdx: number | null
    dx: number
    dy: number
  } | null>(null)

  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const panDragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    origPanX: number
    origPanY: number
  } | null>(null)

  const lockedNodes = useMemo(() => lockedNodesFromEdges(greenEdges), [greenEdges])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height })
      }
    }
    update()
    const obs = new ResizeObserver(update)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const fitScale = useMemo(() => {
    const sx = (viewportSize.w - 8) / BOARD_W
    const sy = (viewportSize.h - 8) / BOARD_H
    return Math.max(0.42, Math.min(1.15, Math.min(sx, sy)))
  }, [viewportSize.h, viewportSize.w])

  const effectiveScale = fitScale * zoom

  const clampPan = useCallback(
    (x: number, y: number, scale: number) => {
      const scaledW = BOARD_W * scale
      const scaledH = BOARD_H * scale
      const minX = Math.min(0, viewportSize.w - scaledW - 12)
      const maxX = Math.max(0, (viewportSize.w - scaledW) / 2)
      const minY = Math.min(0, viewportSize.h - scaledH - 12)
      const maxY = Math.max(0, (viewportSize.h - scaledH) / 2)
      return {
        x: Math.max(minX, Math.min(maxX, x)),
        y: Math.max(minY, Math.min(maxY, y)),
      }
    },
    [viewportSize.h, viewportSize.w],
  )

  const baseOffset = useMemo(
    () => ({
      x: Math.max(0, (viewportSize.w - BOARD_W * effectiveScale) / 2),
      y: Math.max(0, (viewportSize.h - BOARD_H * effectiveScale) / 2),
    }),
    [effectiveScale, viewportSize.h, viewportSize.w],
  )

  useEffect(() => {
    return () => {
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current)
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current)
    }
  }, [])

  // Persist local run state whenever progress changes
  useEffect(() => {
    try {
      const payload: SavedPyralinksState = {
        moves: swaps,
        guessAtSwaps,
        groupSizes,
        guesses,
        guessHistory,
        seconds,
        over: solved || failed,
        failed,
        marked: [...markedEdges],
        green: [...greenEdges],
        broken: [...brokenEdges],
      }
      localStorage.setItem(storageKey, JSON.stringify(payload))
    } catch {
      // Storage unavailable
    }
  }, [
    arrangement,
    brokenEdges,
    failed,
    greenEdges,
    groupSizes,
    guessAtSwaps,
    guessHistory,
    guesses,
    markedEdges,
    seconds,
    solved,
    storageKey,
    swaps,
  ])

  // Elapsed timer while unsolved
  useEffect(() => {
    if (solved || failed) return
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [failed, solved])

  const triggerSwapAnim = useCallback((slots: number[]) => {
    if (swapTimerRef.current) clearTimeout(swapTimerRef.current)
    setJustSwapped(new Set(slots))
    swapTimerRef.current = setTimeout(() => setJustSwapped(null), 340)
  }, [])

  const triggerLockAnim = useCallback((slots: number[]) => {
    if (slots.length === 0) return
    if (lockTimerRef.current) clearTimeout(lockTimerRef.current)
    setJustLocked(new Set(slots))
    lockTimerRef.current = setTimeout(() => setJustLocked(null), 320)
  }, [])

  const performSwap = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (solved || failed) return
      const res = computeGroupSwap(arrangement, fromIdx, toIdx, markedEdges, lockedNodes)
      if (!res.ok) {
        setStatusMessage(res.reason)
        return
      }
      setArrangement(res.arrangement)
      setSwaps((prev) => [...prev, ...res.swaps])
      setGroupSizes((prev) => [...prev, res.swaps.length])
      setMarkedEdges(res.markedEdges)
      setBrokenEdges((prev) => {
        if (prev.size === 0) return prev
        const movedSet = new Set(res.movedSlots)
        const next = new Set<number>()
        for (const c of prev) {
          if (!movedSet.has(c) && !movedSet.has(parentIndex(c))) next.add(c)
        }
        return next
      })
      setSelected(null)
      setStatusMessage(res.swaps.length > 1 ? `Moved linked group (${res.swaps.length} swaps).` : '')
      triggerSwapAnim(res.movedSlots)
    },
    [arrangement, failed, lockedNodes, markedEdges, solved, triggerSwapAnim],
  )

  const handleToggleEdge = useCallback(
    (childIdx: number) => {
      if (solved || failed || greenEdges.has(childIdx)) return
      setBrokenEdges((prev) => {
        if (!prev.has(childIdx)) return prev
        const next = new Set(prev)
        next.delete(childIdx)
        return next
      })
      setMarkedEdges((prev) => {
        const next = new Set(prev)
        if (next.has(childIdx)) next.delete(childIdx)
        else next.add(childIdx)
        return next
      })
    },
    [failed, greenEdges, solved],
  )

  const handleGuess = useCallback(() => {
    if (solved || failed) return
    const nextGuesses = guesses + 1
    const nextGuessAtSwaps = [...guessAtSwaps, swaps.length]
    const evaluation = evaluatePyralinksGuess(puzzle, arrangement)
    setGuesses(nextGuesses)
    setGuessAtSwaps(nextGuessAtSwaps)
    setSelected(null)

    const nextGreen = new Set(greenEdges)
    for (const c of evaluation.greenEdges) nextGreen.add(c)
    const edges: ('green' | 'broken')[] = Array.from({ length: 14 }, (_, i) =>
      nextGreen.has(i + 1) ? 'green' : 'broken',
    )
    const brokenCount = 14 - nextGreen.size
    const nextHistory = [
      ...guessHistory,
      { green: nextGreen.size, broken: brokenCount, solved: evaluation.solved, edges },
    ]
    setGuessHistory(nextHistory)

    const nextLocked = lockedNodesFromEdges(nextGreen)
    const newlyLockedSlots = [...nextLocked].filter((slot) => !lockedNodes.has(slot))
    triggerLockAnim(newlyLockedSlots)

    if (evaluation.solved) {
      setGreenEdges(nextGreen)
      setMarkedEdges(new Set())
      setBrokenEdges(new Set())
      setSolved(true)
      setStatusMessage(`Solved in ${nextGuesses} ${nextGuesses === 1 ? 'guess' : 'guesses'} and ${swaps.length} swaps!`)
      if (!submittedRef.current) {
        submittedRef.current = true
        logResult('pyralinks', swaps.length, swaps.length, dailyDay, {
          moves: { swaps, guesses: nextGuessAtSwaps },
          seconds,
          mistakes: nextGuesses,
          solved: true,
          sourceDate: puzzle.day,
          puzzleId: String(puzzle.editionId),
        })
      }
    } else if (nextGuesses >= maxGuesses) {
      setFailed(true)
      setArrangement(Array.from({ length: 15 }, (_, i) => i))
      setGreenEdges(new Set(Array.from({ length: 14 }, (_, i) => i + 1)))
      setMarkedEdges(new Set())
      setBrokenEdges(new Set())
      setStatusMessage(`Out of guesses (${maxGuesses}/${maxGuesses}) — showing the solution.`)
      if (!submittedRef.current) {
        submittedRef.current = true
        logResult('pyralinks', 0, swaps.length, dailyDay, {
          moves: { swaps, guesses: nextGuessAtSwaps },
          seconds,
          mistakes: nextGuesses,
          solved: false,
          sourceDate: puzzle.day,
          puzzleId: String(puzzle.editionId),
        })
      }
    } else {
      setGreenEdges(nextGreen)
      setMarkedEdges((prev) => {
        const next = new Set<number>()
        for (const c of prev) {
          if (!nextGreen.has(c)) next.add(c)
        }
        return next
      })
      const nextBroken = new Set<number>()
      for (let c = 1; c < 15; c += 1) {
        if (!nextGreen.has(c)) nextBroken.add(c)
      }
      setBrokenEdges(nextBroken)
      const left = maxGuesses - nextGuesses
      setStatusMessage(
        `${nextGreen.size}/14 links green — ${brokenCount} broken ${
          brokenCount === 1 ? 'link' : 'links'
        } shown in red (${left} ${left === 1 ? 'guess' : 'guesses'} left).`,
      )
    }
  }, [
    arrangement,
    dailyDay,
    failed,
    greenEdges,
    guessAtSwaps,
    guessHistory,
    guesses,
    lockedNodes,
    maxGuesses,
    puzzle,
    seconds,
    solved,
    swaps,
    triggerLockAnim,
  ])

  const committedSwapCount = guessAtSwaps[guessAtSwaps.length - 1] ?? 0

  const handleUndo = useCallback(() => {
    if (solved || failed || swaps.length === 0) return
    const count = groupSizes[groupSizes.length - 1] ?? 1
    const sliceStart = Math.max(0, swaps.length - count)
    if (sliceStart < committedSwapCount) {
      setStatusMessage('Cannot undo swaps from a submitted guess.')
      return
    }
    const undone = swaps.slice(sliceStart)
    const next = [...arrangement]
    const touched: number[] = []
    for (let i = undone.length - 1; i >= 0; i -= 1) {
      const [a, b] = undone[i]!
      if (lockedNodes.has(a) || lockedNodes.has(b)) {
        setStatusMessage('Cannot undo a tile locked by a green link.')
        return
      }
      ;[next[a], next[b]] = [next[b]!, next[a]!]
      touched.push(a, b)
    }
    setArrangement(next)
    setSwaps(swaps.slice(0, sliceStart))
    setGroupSizes(groupSizes.slice(0, -1))
    setSelected(null)
    setStatusMessage('')
    triggerSwapAnim(touched)
  }, [arrangement, committedSwapCount, failed, groupSizes, lockedNodes, solved, swaps, triggerSwapAnim])

  const handleShare = useCallback(async () => {
    const text = pyralinksShareText({
      category: puzzle.category,
      day: dailyDay,
      guessesUsed: guesses,
      maxGuesses,
      failed,
      swapsCount: swaps.length,
      seconds,
      guessHistory,
      includeDetails: includeShareDetails,
    })
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }, [
    dailyDay,
    failed,
    guessHistory,
    guesses,
    includeShareDetails,
    maxGuesses,
    puzzle.category,
    seconds,
    swaps.length,
  ])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (e.key === 'z' || e.key === 'Z') handleUndo()
      if (e.key === 'Enter' && !solved && !failed) {
        e.preventDefault()
        handleGuess()
      }
      if ((e.key === 's' || e.key === 'S') && (solved || failed)) void handleShare()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [failed, handleGuess, handleShare, handleUndo, solved])

  const hitTestTile = useCallback(
    (clientX: number, clientY: number, excludeIdx: number): number | null => {
      for (let i = 1; i < 15; i += 1) {
        if (i === excludeIdx || lockedNodes.has(i)) continue
        const el = tileRefs.current[i]
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (clientX >= r.left - 6 && clientX <= r.right + 6 && clientY >= r.top - 6 && clientY <= r.bottom + 6) {
          return i
        }
      }
      return null
    },
    [lockedNodes],
  )

  const handleTilePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
      if (solved || failed || idx === 0 || lockedNodes.has(idx)) return
      e.stopPropagation()
      const pointerId = e.pointerId
      const startX = e.clientX
      const startY = e.clientY
      let moved = false
      let latestOver: number | null = null

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        const dx = ev.clientX - startX
        const dy = ev.clientY - startY
        if (!moved && Math.hypot(dx, dy) > 6) {
          moved = true
        }
        if (moved) {
          latestOver = hitTestTile(ev.clientX, ev.clientY, idx)
          setDragState({
            fromIdx: idx,
            overIdx: latestOver,
            dx: dx / effectiveScale,
            dy: dy / effectiveScale,
          })
        }
      }

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
      }

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        cleanup()
        setDragState(null)
        if (moved) {
          const dropIdx = hitTestTile(ev.clientX, ev.clientY, idx) ?? latestOver
          if (dropIdx !== null && dropIdx !== idx) {
            performSwap(idx, dropIdx)
          }
          return
        }
        // Tap / click fallback
        if (selected === null) {
          setSelected(idx)
          setStatusMessage('')
        } else if (selected === idx) {
          setSelected(null)
        } else {
          performSwap(selected, idx)
        }
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    },
    [effectiveScale, failed, hitTestTile, lockedNodes, performSwap, selected, solved],
  )

  const handleViewportPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('button')) return
      panDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      }
    },
    [pan.x, pan.y],
  )

  const handleViewportPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const p = panDragRef.current
      if (!p || p.pointerId !== e.pointerId) return
      const next = clampPan(p.origPanX + (e.clientX - p.startX), p.origPanY + (e.clientY - p.startY), effectiveScale)
      setPan(next)
    },
    [clampPan, effectiveScale],
  )

  const handleViewportPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (panDragRef.current?.pointerId === e.pointerId) {
      panDragRef.current = null
    }
  }, [])

  const adjustZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(0.85, Math.min(2, nextZoom))
      setZoom(clamped)
      if (clamped === 1) setPan({ x: 0, y: 0 })
      else setPan((prev) => clampPan(prev.x, prev.y, fitScale * clamped))
    },
    [clampPan, fitScale],
  )

  const activeIdx = hovered ?? selected
  const activeNode = activeIdx !== null ? puzzle.nodes[arrangement[activeIdx]!] : null

  return (
    <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-3 overflow-hidden rounded-2xl border border-[#3a3a3a] bg-[#21071b] p-3 font-sans text-[#f5eef3] shadow-[0_18px_48px_rgba(0,0,0,0.55)] sm:gap-4 sm:p-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(249,115,22,0.12),transparent_60%)]" />

      {/* Top HUD */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3a3a]/80 pb-3">
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-[#f97316]/50 bg-[#f97316]/15 px-2.5 py-0.5 text-xs font-bold tracking-wider text-[#f97316] uppercase">
            {puzzle.category === 'pyraphemes' ? 'Pyraphemes' : 'Pyrithmetic+'}
          </span>
          <span className="text-xs font-medium text-[#cfc6cc]">{dailyDay}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs sm:gap-2 sm:text-sm">
          <span className="rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2 py-1 font-mono text-[#cfc6cc]">
            Guesses{' '}
            <strong className="text-[#f5eef3]">
              {guesses}/{maxGuesses}
            </strong>
          </span>
          <span className="rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2 py-1 font-mono text-[#cfc6cc]">
            Swaps <strong className="text-[#f5eef3]">{swaps.length}</strong>
          </span>
          <span className="rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2 py-1 font-mono text-[#cfc6cc]">
            {formatTime(seconds)}
          </span>
          <button
            type="button"
            onClick={handleUndo}
            disabled={solved || failed || swaps.length <= committedSwapCount}
            className="min-h-9 rounded-lg border border-white/20 bg-[#320b29] px-2.5 py-1 text-xs font-semibold text-[#f5eef3] transition-colors hover:border-[#f97316]/70 hover:bg-[#3e1034] disabled:opacity-40"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={handleGuess}
            disabled={solved || failed}
            className="min-h-9 rounded-lg bg-[#f97316] px-3.5 py-1 text-xs font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-40"
          >
            Guess
          </button>
        </div>
      </div>

      {/* Clue / Status Bar */}
      <div
        role="status"
        className="relative flex min-h-11 items-center justify-center rounded-xl border border-[#3a3a3a] bg-[#320b29]/90 px-3 py-2 text-center text-xs text-[#cfc6cc] sm:text-sm"
      >
        {solved ? (
          <div className="flex flex-wrap items-center justify-center gap-2 font-semibold text-[#22c55e]">
            <span>
              Solved in {guesses} {guesses === 1 ? 'guess' : 'guesses'} · {swaps.length} swaps · {formatTime(seconds)}
            </span>
            <span className="text-xs font-normal text-[#cfc6cc]">
              <SavedNote />
            </span>
          </div>
        ) : failed ? (
          <span className="font-semibold text-[#fca5a5]">
            Out of guesses ({maxGuesses}/{maxGuesses}) · {swaps.length} swaps · {formatTime(seconds)} — solution
            revealed
          </span>
        ) : activeNode?.clue ? (
          <span>
            <strong className="font-bold text-[#f97316]">{activeNode.text}</strong>
            <span className="mx-1.5 text-[#cfc6cc]/60">—</span>
            <span className="text-[#f5eef3]">{activeNode.clue}</span>
          </span>
        ) : statusMessage ? (
          <span className="text-[#f5eef3]">{statusMessage}</span>
        ) : puzzle.category === 'pyrithmeticPlus' ? (
          <span>Drag tiles to swap, tap links to group in orange, then press Guess to check.</span>
        ) : (
          <span>Drag or tap two tiles to swap. Tap any link to mark a group in orange, then press Guess.</span>
        )}
      </div>

      {/* Zoom & Pan Pyramid Viewport */}
      <div className="relative flex flex-col gap-2">
        <div
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) < 4) return
            e.preventDefault()
            adjustZoom(zoom + (e.deltaY < 0 ? 0.15 : -0.15))
          }}
          style={{ touchAction: 'none' }}
          className="relative h-[260px] w-full overflow-hidden rounded-xl border border-[#3a3a3a]/80 bg-[#190514] select-none sm:h-[380px]"
        >
          {/* Zoom controls */}
          <div className="absolute right-2 bottom-2 z-30 flex items-center gap-1 rounded-lg border border-[#3a3a3a] bg-[#21071b]/90 p-1 font-mono text-[11px]">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => adjustZoom(zoom - 0.2)}
              className="flex h-6 w-6 items-center justify-center rounded text-[#cfc6cc] hover:bg-[#320b29] hover:text-white"
            >
              −
            </button>
            <button
              type="button"
              aria-label="Reset zoom"
              onClick={() => adjustZoom(1)}
              className="rounded px-1.5 py-0.5 text-[#cfc6cc] hover:bg-[#320b29] hover:text-white"
            >
              Fit
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => adjustZoom(zoom + 0.2)}
              className="flex h-6 w-6 items-center justify-center rounded text-[#cfc6cc] hover:bg-[#320b29] hover:text-white"
            >
              +
            </button>
          </div>

          <div
            style={{
              width: `${BOARD_W}px`,
              height: `${BOARD_H}px`,
              transform: `translate(${baseOffset.x + pan.x}px, ${baseOffset.y + pan.y}px) scale(${effectiveScale})`,
              transformOrigin: 'top left',
            }}
            className="relative"
          >
            {solved && (
              <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
                {CONFETTI_PIECES.map((piece, i) => (
                  <span
                    key={i}
                    style={{
                      left: piece.left,
                      top: '8%',
                      backgroundColor: piece.color,
                      animationDelay: piece.delay,
                    }}
                    className="pyra-confetti absolute h-2.5 w-2 rounded-sm"
                  />
                ))}
              </div>
            )}

            {/* SVG Link Connector Layer */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {PYRALINKS_EDGES.map(([pIdx, cIdx]) => {
                const pCoord = PYRAMID_COORDS[pIdx]!
                const cCoord = PYRAMID_COORDS[cIdx]!
                const isGreen = greenEdges.has(cIdx)
                const isBroken = brokenEdges.has(cIdx)
                const isMarked = markedEdges.has(cIdx)
                const isActive = activeIdx === pIdx || activeIdx === cIdx
                const stroke = isGreen
                  ? '#22c55e'
                  : isBroken
                    ? '#ef4444'
                    : isMarked
                      ? '#f97316'
                      : isActive
                        ? '#ffa500'
                        : 'rgba(207, 198, 204, 0.28)'
                return (
                  <line
                    key={`line-${cIdx}`}
                    x1={pCoord.x}
                    y1={pCoord.y}
                    x2={cCoord.x}
                    y2={cCoord.y}
                    stroke={stroke}
                    strokeWidth={isGreen || isMarked ? 0.95 : isBroken ? 0.85 : isActive ? 0.75 : 0.5}
                    strokeDasharray={isBroken ? '2 1.6' : undefined}
                    strokeLinecap="round"
                  />
                )
              })}
            </svg>

            {/* Tappable Link Midpoint Buttons */}
            {PYRALINKS_EDGES.map(([pIdx, cIdx]) => {
              const pCoord = PYRAMID_COORDS[pIdx]!
              const cCoord = PYRAMID_COORDS[cIdx]!
              const mx = (pCoord.x + cCoord.x) / 2
              const my = (pCoord.y + cCoord.y) / 2
              const isGreen = greenEdges.has(cIdx)
              const isBroken = brokenEdges.has(cIdx)
              const isMarked = markedEdges.has(cIdx)
              return (
                <button
                  key={`edge-btn-${cIdx}`}
                  type="button"
                  disabled={solved || failed || isGreen}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleToggleEdge(cIdx)
                  }}
                  aria-label={`Link between node ${pIdx} and ${cIdx}: ${
                    isGreen ? 'verified' : isBroken ? 'broken' : isMarked ? 'marked' : 'unmarked'
                  }`}
                  aria-pressed={isMarked}
                  style={{ left: `${mx}%`, top: `${my}%` }}
                  className={[
                    'absolute z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[10px] font-bold transition',
                    isGreen
                      ? 'cursor-default border-[#22c55e] bg-[#00a000] text-white opacity-90'
                      : isBroken
                        ? 'border-[#ef4444] bg-[#7f1d1d] text-[#fecaca] hover:scale-110'
                        : isMarked
                          ? 'border-[#ffa500] bg-[#f97316] text-white shadow-[0_0_8px_rgba(249,115,22,0.65)] hover:scale-110'
                          : 'border-[#3a3a3a]/90 bg-[#21071b]/85 text-[#cfc6cc]/75 hover:scale-110 hover:border-[#f97316] hover:text-[#f97316]',
                  ].join(' ')}
                >
                  {isGreen ? '✓' : isBroken ? '✕' : isMarked ? '●' : '·'}
                </button>
              )
            })}

            {/* Operator Junction Pills for Pyrithmetic+ */}
            {puzzle.category === 'pyrithmeticPlus' &&
              Array.from({ length: 7 }, (_, pIdx) => {
                const op = puzzle.operators?.[pIdx]
                if (!op) return null
                const pCoord = PYRAMID_COORDS[pIdx]!
                const [lIdx, rIdx] = childIndices(pIdx)
                const valid = greenEdges.has(lIdx) && greenEdges.has(rIdx)
                return (
                  <div
                    key={`op-${pIdx}`}
                    style={{
                      left: `${pCoord.x}%`,
                      top: `${pCoord.y + 8}%`,
                    }}
                    className={[
                      'pointer-events-none absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[11px] font-bold shadow-sm',
                      valid
                        ? 'border-[#22c55e] bg-[#00a000] text-white'
                        : 'border-[#3a3a3a] bg-[#21071b] text-[#f97316]',
                    ].join(' ')}
                  >
                    {op}
                  </div>
                )
              })}

            {/* 15 Pyramid Tiles */}
            {PYRAMID_COORDS.map((coord, idx) => {
              const node = puzzle.nodes[arrangement[idx]!]
              const isRoot = idx === 0
              const isSelected = selected === idx
              const isLocked = lockedNodes.has(idx)
              const isSwapped = justSwapped !== null && justSwapped.has(idx)
              const isNewlyLocked = justLocked !== null && justLocked.has(idx)
              const isDragging = dragState?.fromIdx === idx
              const isDropTarget = dragState?.overIdx === idx
              const op = idx < 7 ? puzzle.operators?.[idx] : undefined
              const [lChild, rChild] = idx < 7 ? childIndices(idx) : [-1, -1]

              return (
                <button
                  key={idx}
                  ref={(el) => {
                    tileRefs.current[idx] = el
                  }}
                  type="button"
                  onPointerDown={(e) => handleTilePointerDown(e, idx)}
                  onMouseEnter={() => setHovered(idx)}
                  onMouseLeave={() => setHovered(null)}
                  style={{
                    left: `${coord.x}%`,
                    top: `${coord.y}%`,
                    translate: '-50% -50%',
                    touchAction: 'none',
                    transform: isDragging ? `translate(${dragState.dx}px, ${dragState.dy}px) scale(1.08)` : undefined,
                    animationDelay: solved ? `${coord.row * 85}ms` : undefined,
                  }}
                  title={
                    isRoot
                      ? 'Root tile (fixed)'
                      : (node?.clue ?? (op ? `Operator: ${op} (children ${lChild}, ${rChild})` : 'Drag or tap to swap'))
                  }
                  className={[
                    'absolute flex min-h-9 min-w-[3.4rem] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-bold select-none',
                    isDragging ? 'z-30 shadow-[0_10px_24px_rgba(0,0,0,0.65)]' : 'z-20 transition-colors duration-150',
                    isSwapped ? 'pyra-swap-pop' : '',
                    isNewlyLocked ? 'pyra-lock-bounce' : '',
                    solved ? 'pyra-win-tile' : '',
                    isRoot
                      ? 'cursor-default border-[#ffa500] bg-gradient-to-b from-[#f97316] to-[#d95807] text-white shadow-[0_3px_0_rgba(0,0,0,0.5)]'
                      : isDropTarget
                        ? 'scale-105 border-[#ffa500] bg-[#5a184a] text-white shadow-[0_0_0_3px_rgba(255,165,0,0.45)]'
                        : isSelected
                          ? 'border-[#f97316] bg-[#46133a] text-white shadow-[0_0_0_3px_rgba(249,115,22,0.35),0_4px_12px_rgba(0,0,0,0.45)]'
                          : isLocked
                            ? 'cursor-default border-[#22c55e]/80 bg-[#12351a] text-[#dcfce7] shadow-[0_3px_0_rgba(0,0,0,0.45)]'
                            : 'cursor-grab border-[#3a3a3a] bg-[#320b29] text-[#f5eef3] shadow-[0_3px_0_rgba(0,0,0,0.45)] hover:border-[#cfc6cc]/50 hover:bg-[#3f1035]',
                  ].join(' ')}
                >
                  {isLocked && !isRoot && <LockIcon className="absolute top-1 right-1 h-2.5 w-2.5 text-[#22c55e]" />}
                  <span className={puzzle.category === 'pyrithmeticPlus' ? 'font-mono leading-tight' : 'leading-tight'}>
                    {node?.text}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* End Reveal */}
      {(solved || failed) && (
        <div
          className={[
            'relative flex flex-col items-center gap-3 rounded-xl border p-4',
            solved ? 'border-[#22c55e]/40 bg-[#122b18]/60' : 'border-[#ef4444]/40 bg-[#2b1218]/60',
          ].join(' ')}
        >
          <div className="flex flex-wrap items-center justify-center gap-4 text-center">
            <div>
              <div className="text-[11px] tracking-wider text-[#cfc6cc] uppercase">Guesses</div>
              <div className="font-mono text-lg font-bold text-[#f5eef3]">
                {failed ? `X/${maxGuesses}` : `${guesses}/${maxGuesses}`}
              </div>
            </div>
            <div>
              <div className="text-[11px] tracking-wider text-[#cfc6cc] uppercase">Swaps</div>
              <div className="font-mono text-lg font-bold text-[#f5eef3]">{swaps.length}</div>
            </div>
            <div>
              <div className="text-[11px] tracking-wider text-[#cfc6cc] uppercase">Time</div>
              <div className="font-mono text-lg font-bold text-[#f5eef3]">{formatTime(seconds)}</div>
            </div>
          </div>

          {failed && (
            <p className="text-xs font-normal text-[#cfc6cc]">
              <SavedNote />
            </p>
          )}

          {guessHistory.length > 0 && (
            <div className="w-full max-w-md space-y-1.5 rounded-lg border border-white/10 bg-[#21071b]/70 p-2.5">
              <div className="text-[11px] font-semibold tracking-wider text-[#cfc6cc] uppercase">Guess History</div>
              {guessHistory.map((g, gIdx) => (
                <div key={gIdx} className="flex items-center gap-2 text-xs">
                  <span className="w-6 shrink-0 font-mono text-[#cfc6cc]">G{gIdx + 1}</span>
                  <div className="grid flex-1 grid-cols-14 gap-0.5" aria-label={`Guess ${gIdx + 1}: ${g.green}/14 green`}>
                    {g.edges.map((edgeState, eIdx) => (
                      <span
                        key={eIdx}
                        className={`h-2.5 rounded-[2px] ${edgeState === 'green' ? 'bg-[#22c55e]' : 'bg-[#ef4444]/85'}`}
                      />
                    ))}
                  </div>
                  <span className="w-10 shrink-0 text-right font-mono text-[#f5eef3]">{g.green}/14</span>
                </div>
              ))}
            </div>
          )}

          {puzzle.category === 'pyraphemes' && (
            <div className="grid w-full grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
              {Array.from({ length: 7 }, (_, pIdx) => {
                const [lIdx, rIdx] = childIndices(pIdx)
                const pText = puzzle.nodes[pIdx]?.text ?? ''
                const lNode = puzzle.nodes[lIdx]
                const rNode = puzzle.nodes[rIdx]
                return (
                  <div
                    key={pIdx}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#3a3a3a] bg-[#21071b]/80 px-2.5 py-1.5"
                  >
                    <span className="font-semibold text-[#f97316]">{pText}</span>
                    <span className="truncate text-[#cfc6cc]">
                      {lNode?.text} {lNode?.clue ? `(${lNode.clue})` : ''} · {rNode?.text}{' '}
                      {rNode?.clue ? `(${rNode.clue})` : ''}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs text-[#cfc6cc] select-none">
              <input
                type="checkbox"
                checked={includeShareDetails}
                onChange={(e) => setIncludeShareDetails(e.target.checked)}
                className="h-4 w-4 accent-[#f97316]"
              />
              Include swaps &amp; time
            </label>
            <button
              type="button"
              data-hotkey="s"
              onClick={() => void handleShare()}
              className="min-h-10 rounded-xl bg-[#f97316] px-5 py-2 text-sm font-bold text-white shadow-[0_3px_0_rgba(0,0,0,0.45)] transition hover:brightness-110 active:translate-y-0.5"
            >
              {copied ? 'Copied!' : 'Share Result (S)'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
