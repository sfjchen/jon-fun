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
  PYRALINKS_DEFAULT_MAX_GUESSES,
  PYRALINKS_EDGES,
  PYRALINKS_ROWS,
  childIndices,
  computeGroupSwap,
  connectedMarkedEdges,
  evaluatePyralinksGuess,
  formatPyralinksShare,
  lockedNodesFromEdges,
  parentIndex,
  pyralinksExpressionStates,
  pyralinksLinkStates,
  replayPyralinks,
  seededShuffleIndices,
  type PyralinksMove,
} from '@/lib/pyralinks'

type Props = {
  puzzle: PyralinksSheet
  dailyDay: string
}

type NodeCoord = {
  x: number
  y: number
  row: number
}

type GuessSummary = {
  green: number
  broken: number
}

type SavedPyralinksState = {
  moves?: PyralinksMove[]
  guesses?: number
  guessHistory?: GuessSummary[]
  guessEdges?: number[][]
  verifiedGreen?: number[]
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
  const maxGuesses = puzzle.maxGuesses ?? PYRALINKS_DEFAULT_MAX_GUESSES
  const initial = {
    arrangement: seededShuffleIndices(puzzle.day),
    swaps: [] as PyralinksMove[],
    guesses: 0,
    guessHistory: [] as GuessSummary[],
    guessEdges: [] as number[][],
    verifiedGreen: new Set<number>(),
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
    const replayed = replayPyralinks(puzzle, parsed.moves)
    const solved = Boolean(parsed.over && replayed.solved)
    const failed = Boolean(parsed.over && parsed.failed && !solved)
    const finished = solved || failed
    const validEdge = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 14
    const guessEdges = Array.isArray(parsed.guessEdges)
      ? parsed.guessEdges.filter((row): row is number[] => Array.isArray(row)).map((row) => row.filter(validEdge))
      : []
    const verifiedGreen = new Set<number>(
      solved
        ? Array.from({ length: 14 }, (_, i) => i + 1)
        : Array.isArray(parsed.verifiedGreen)
          ? parsed.verifiedGreen.filter(validEdge)
          : guessEdges.length > 0
            ? guessEdges[guessEdges.length - 1]!
            : (parsed.green ?? []).filter(validEdge),
    )
    const green = new Set<number>(
      finished ? Array.from({ length: 14 }, (_, i) => i + 1) : (parsed.green ?? []).filter(validEdge),
    )
    const marked = new Set<number>(finished ? [] : (parsed.marked ?? []).filter((n) => validEdge(n) && !green.has(n)))
    const broken = new Set<number>(finished ? [] : (parsed.broken ?? []).filter((n) => validEdge(n) && !green.has(n)))
    const guessHistory = Array.isArray(parsed.guessHistory)
      ? parsed.guessHistory.filter(
          (g): g is GuessSummary => Boolean(g) && typeof g.green === 'number' && typeof g.broken === 'number',
        )
      : []
    const guesses =
      typeof parsed.guesses === 'number' && parsed.guesses >= 0 ? parsed.guesses : solved ? 1 : failed ? maxGuesses : 0
    return {
      arrangement: failed ? Array.from({ length: 15 }, (_, i) => i) : replayed.arrangement,
      swaps: parsed.moves,
      guesses,
      guessHistory,
      guessEdges,
      verifiedGreen,
      seconds: typeof parsed.seconds === 'number' && parsed.seconds >= 0 ? parsed.seconds : 0,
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
  const maxGuesses = puzzle.maxGuesses ?? PYRALINKS_DEFAULT_MAX_GUESSES
  const restored = useMemo(() => restorePyralinksState(puzzle, storageKey), [puzzle, storageKey])

  const [arrangement, setArrangement] = useState<number[]>(() => restored.arrangement)
  const [swaps, setSwaps] = useState<PyralinksMove[]>(() => restored.swaps)
  const [guesses, setGuesses] = useState<number>(() => restored.guesses)
  const [guessHistory, setGuessHistory] = useState<GuessSummary[]>(() => restored.guessHistory)
  const [guessEdges, setGuessEdges] = useState<number[][]>(() => restored.guessEdges)
  const [verifiedGreen, setVerifiedGreen] = useState<Set<number>>(() => restored.verifiedGreen)
  const [seconds, setSeconds] = useState<number>(() => restored.seconds)
  const [solved, setSolved] = useState<boolean>(() => restored.solved)
  const [failed, setFailed] = useState<boolean>(() => restored.failed)
  const [markedEdges, setMarkedEdges] = useState<Set<number>>(() => restored.markedEdges)
  const [greenEdges, setGreenEdges] = useState<Set<number>>(() => restored.greenEdges)
  const [brokenEdges, setBrokenEdges] = useState<Set<number>>(() => restored.brokenEdges)

  const [selected, setSelected] = useState<number | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const [justSwapped, setJustSwapped] = useState<Set<number> | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>('')
  const [copied, setCopied] = useState(false)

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
    }
  }, [])

  // Persist local run state whenever progress changes
  useEffect(() => {
    try {
      const payload: SavedPyralinksState = {
        moves: swaps,
        guesses,
        guessHistory,
        guessEdges,
        verifiedGreen: [...verifiedGreen],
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
    guessEdges,
    guessHistory,
    guesses,
    markedEdges,
    seconds,
    solved,
    storageKey,
    swaps,
    verifiedGreen,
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

  const performSwap = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (solved || failed) return
      const res = computeGroupSwap(arrangement, fromIdx, toIdx, markedEdges, lockedNodes)
      if (!res.ok) {
        setStatusMessage(res.reason)
        return
      }
      const groupMarked = connectedMarkedEdges(fromIdx, markedEdges)
      const isGroupMove = groupMarked.length > 0 && res.swaps.length > 1
      const recordedMove: PyralinksMove = isGroupMove
        ? { from: fromIdx, to: toIdx, marked: groupMarked }
        : res.swaps[0]!
      setArrangement(res.arrangement)
      setSwaps((prev) => [...prev, recordedMove])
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
      setStatusMessage(isGroupMove ? `Moved linked group (${res.movedSlots.length} tiles, 1 swap).` : '')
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
    const evaluation = evaluatePyralinksGuess(puzzle, arrangement)
    setGuesses(nextGuesses)
    setSelected(null)

    const nextGreen = new Set(greenEdges)
    for (const c of evaluation.greenEdges) nextGreen.add(c)

    const nextHistory = [...guessHistory, { green: nextGreen.size, broken: evaluation.brokenEdges.size }]
    setGuessHistory(nextHistory)
    setGuessEdges((prev) => [...prev, [...nextGreen]])
    setVerifiedGreen(nextGreen)

    if (evaluation.solved) {
      setGreenEdges(nextGreen)
      setMarkedEdges(new Set())
      setBrokenEdges(new Set())
      setSolved(true)
      setStatusMessage(
        `Solved in ${nextGuesses} ${nextGuesses === 1 ? 'guess' : 'guesses'} · ${formatTime(seconds)} · ${swaps.length} ${swaps.length === 1 ? 'swap' : 'swaps'}!`,
      )
      logResult('pyralinks', swaps.length, swaps.length, dailyDay, {
        moves: swaps,
        seconds,
        mistakes: nextGuesses,
        solved: true,
        sourceDate: puzzle.day,
        puzzleId: String(puzzle.editionId),
      })
    } else if (nextGuesses >= maxGuesses) {
      setFailed(true)
      setArrangement(Array.from({ length: 15 }, (_, i) => i))
      setGreenEdges(new Set(Array.from({ length: 14 }, (_, i) => i + 1)))
      setMarkedEdges(new Set())
      setBrokenEdges(new Set())
      setStatusMessage(`Out of guesses (${maxGuesses}/${maxGuesses}) — showing the solution.`)
    } else {
      setGreenEdges(nextGreen)
      setMarkedEdges((prev) => {
        const next = new Set<number>()
        for (const c of prev) {
          if (!nextGreen.has(c)) next.add(c)
        }
        return next
      })
      setBrokenEdges(evaluation.brokenEdges)
      const left = maxGuesses - nextGuesses
      setStatusMessage(
        `${nextGreen.size}/14 links green — ${evaluation.brokenEdges.size} broken ${
          evaluation.brokenEdges.size === 1 ? 'link' : 'links'
        } shown in red (${left} ${left === 1 ? 'guess' : 'guesses'} left).`,
      )
    }
  }, [arrangement, dailyDay, failed, greenEdges, guessHistory, guesses, maxGuesses, puzzle, seconds, solved, swaps])

  const handleUndo = useCallback(() => {
    if (solved || failed || swaps.length === 0) return
    const lastMove = swaps[swaps.length - 1]!
    const nextMoves = swaps.slice(0, -1)
    const prev = replayPyralinks(puzzle, nextMoves)
    const touched: number[] = []
    for (let i = 1; i < 15; i += 1) {
      if (arrangement[i] !== prev.arrangement[i]) touched.push(i)
    }
    if (touched.some((slot) => lockedNodes.has(slot))) {
      setStatusMessage('Cannot undo a tile locked by a green link.')
      return
    }
    if (!Array.isArray(lastMove)) {
      const forward = computeGroupSwap(
        prev.arrangement,
        lastMove.from,
        lastMove.to,
        new Set(lastMove.marked),
        new Set([0]),
      )
      if (forward.ok) {
        setMarkedEdges((cur) => {
          const next = new Set(cur)
          for (const e of forward.markedEdges) next.delete(e)
          for (const e of lastMove.marked) {
            if (!greenEdges.has(e)) next.add(e)
          }
          return next
        })
      }
    }
    setArrangement(prev.arrangement)
    setSwaps(nextMoves)
    setBrokenEdges((cur) => {
      if (cur.size === 0) return cur
      const touchedSet = new Set(touched)
      const next = new Set<number>()
      for (const c of cur) {
        if (!touchedSet.has(c) && !touchedSet.has(parentIndex(c))) next.add(c)
      }
      return next
    })
    setSelected(null)
    setStatusMessage('')
    triggerSwapAnim(touched)
  }, [arrangement, failed, greenEdges, lockedNodes, puzzle, solved, swaps, triggerSwapAnim])

  const shareStates = useMemo(
    () =>
      puzzle.category === 'pyrithmeticPlus'
        ? pyralinksExpressionStates(guessEdges, solved, guesses, verifiedGreen)
        : pyralinksLinkStates(guessEdges, solved, guesses, verifiedGreen),
    [guessEdges, guesses, puzzle.category, solved, verifiedGreen],
  )

  const handleShare = useCallback(async () => {
    const text = formatPyralinksShare({
      category: puzzle.category,
      day: dailyDay,
      solved,
      guesses,
      maxGuesses,
      swaps: swaps.length,
      timeText: formatTime(seconds),
      linkStates: shareStates,
    })
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }, [dailyDay, guesses, maxGuesses, puzzle.category, seconds, shareStates, solved, swaps.length])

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
            {formatTime(seconds)}
          </span>
          <span className="rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2 py-1 font-mono text-[#cfc6cc]">
            Swaps <strong className="text-[#f5eef3]">{swaps.length}</strong>
          </span>
          <button
            type="button"
            onClick={handleUndo}
            disabled={solved || failed || swaps.length === 0}
            className="min-h-8 rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2.5 py-1 text-xs font-semibold text-[#f5eef3] transition-colors hover:border-[#f97316]/60 hover:bg-[#3e1034] disabled:opacity-40"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={handleGuess}
            disabled={solved || failed}
            className="min-h-8 rounded-lg bg-[#f97316] px-3 py-1 text-xs font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-40"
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
              Solved in {guesses} {guesses === 1 ? 'guess' : 'guesses'} · {formatTime(seconds)} · {swaps.length}{' '}
              {swaps.length === 1 ? 'swap' : 'swaps'}
            </span>
            <span className="text-xs font-normal text-[#cfc6cc]">
              <SavedNote />
            </span>
          </div>
        ) : failed ? (
          <span className="font-semibold text-[#fca5a5]">
            Out of guesses ({maxGuesses}/{maxGuesses}) · {formatTime(seconds)} · {swaps.length} swaps — solution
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
                    'absolute flex min-h-9 min-w-[3.7rem] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-bold select-none',
                    isDragging ? 'z-30 shadow-[0_10px_24px_rgba(0,0,0,0.65)]' : 'z-20 transition-colors duration-150',
                    isSwapped ? 'pyra-swap-pop' : '',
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
              <div className="text-[11px] tracking-wider text-[#cfc6cc] uppercase">Time</div>
              <div className="font-mono text-lg font-bold text-[#f5eef3]">{formatTime(seconds)}</div>
            </div>
            <div>
              <div className="text-[11px] tracking-wider text-[#cfc6cc] uppercase">Swaps</div>
              <div className="font-mono text-lg font-bold text-[#f5eef3]">{swaps.length}</div>
            </div>
          </div>

          <div
            data-testid="pyralinks-share-summary"
            className="flex w-full max-w-xs flex-col items-center gap-2 rounded-xl border border-[#3a3a3a] bg-[#21071b]/85 px-4 py-3"
          >
            <div className="text-[11px] font-semibold tracking-wider text-[#cfc6cc] uppercase">Share summary</div>
            {puzzle.category === 'pyrithmeticPlus' ? (
              <div className="flex flex-col items-center gap-1.5" aria-label="Canonical expression accuracy pyramid">
                {[[0], [1, 2], [3, 4, 5, 6]].map((row, rowIdx) => (
                  <div key={rowIdx} className="flex items-center justify-center gap-1.5">
                    {row.map((expr) => {
                      const st = shareStates[expr] ?? 'wrong'
                      const cls =
                        st === 'first'
                          ? 'border-[#a855f7] bg-[#7c3aed]'
                          : st === 'later'
                            ? 'border-[#22c55e] bg-[#16a34a]'
                            : 'border-[#ef4444] bg-[#dc2626]'
                      const desc = st === 'first' ? 'first guess' : st === 'later' ? 'later guess' : 'wrong'
                      return (
                        <span
                          key={expr}
                          className={`h-3.5 w-3.5 rounded-xs border ${cls}`}
                          title={`Expression ${expr + 1}: ${desc}`}
                          aria-label={`Expression ${expr + 1}: ${desc}`}
                        />
                      )
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5" aria-label="Canonical link accuracy pyramid">
                <span className="h-3 w-3 rounded-xs border border-[#ffa500]/80 bg-[#f97316]" aria-label="Root link" />
                {[
                  [1, 2],
                  [3, 4, 5, 6],
                  [7, 8, 9, 10, 11, 12, 13, 14],
                ].map((row, rowIdx) => (
                  <div key={rowIdx} className="flex items-center justify-center gap-1.5">
                    {row.map((edge) => {
                      const st = shareStates[edge - 1] ?? 'wrong'
                      const cls =
                        st === 'first'
                          ? 'border-[#a855f7] bg-[#7c3aed]'
                          : st === 'later'
                            ? 'border-[#22c55e] bg-[#16a34a]'
                            : 'border-[#ef4444] bg-[#dc2626]'
                      const desc = st === 'first' ? 'first guess' : st === 'later' ? 'later guess' : 'wrong'
                      return (
                        <span
                          key={edge}
                          className={`h-3.5 w-3.5 rounded-xs border ${cls}`}
                          title={`Link ${edge}: ${desc}`}
                          aria-label={`Link ${edge}: ${desc}`}
                        />
                      )
                    })}
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-[#cfc6cc]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#7c3aed]" /> 1st:{' '}
                {shareStates.filter((s) => s === 'first').length}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#16a34a]" /> Later:{' '}
                {shareStates.filter((s) => s === 'later').length}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#dc2626]" /> Wrong:{' '}
                {shareStates.filter((s) => s === 'wrong').length}
              </span>
            </div>
          </div>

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

          <button
            type="button"
            data-hotkey="s"
            onClick={() => void handleShare()}
            className="rounded-xl bg-[#f97316] px-5 py-2 text-sm font-bold text-white shadow-[0_3px_0_rgba(0,0,0,0.45)] transition hover:brightness-110 active:translate-y-0.5"
          >
            {copied ? 'Copied!' : 'Share Result (S)'}
          </button>
        </div>
      )}
    </div>
  )
}
