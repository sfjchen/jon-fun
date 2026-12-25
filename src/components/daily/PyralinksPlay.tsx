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
  PYRALINKS_SHARE_COLORS,
  attemptPyralinksSwap,
  brokenEdgesForMode,
  buildPyralinksShareSpec,
  childIndices,
  computeGroupSwap,
  evaluatePyralinksExpressions,
  formatPyralinksShare,
  greenEdgesForVerified,
  immovableNodesForPuzzle,
  lockedNodesFromEdges,
  pyralinksCanonicalExpressionStates,
  pyralinksExpressionStates,
  pyralinksLinkStates,
  readPyralinksAdvancedShare,
  readPyralinksExpertMode,
  recordRejectedPairings,
  replayPyralinks,
  seededShuffleIndices,
  upgradeLegacyRejectedPairings,
  writePyralinksAdvancedShare,
  writePyralinksExpertMode,
  type PyralinksMove,
  type PyralinksRejectedPairings,
  type PyralinksShareSpec,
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
  guessExpressions?: number[][]
  verifiedGreen?: number[]
  verifiedExpressions?: number[]
  rejectedPairings?: PyralinksRejectedPairings
  seconds?: number
  over?: boolean
  failed?: boolean
  expert?: boolean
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

const INTERACTIVE_CONTROL_SELECTOR =
  'button, a, input, select, textarea, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="switch"], [contenteditable="true"]'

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

/** Renders a compact gear icon for opening Game Settings. */
function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={className}>
      <path
        fillRule="evenodd"
        d="M8.34 1.804A1 1 0 0 1 9.32 1h1.36a1 1 0 0 1 .98.804l.295 1.473c.497.144.971.342 1.416.587l1.25-.834a1 1 0 0 1 1.262.125l.962.962a1 1 0 0 1 .125 1.262l-.834 1.25c.245.445.443.919.587 1.416l1.473.295a1 1 0 0 1 .804.98v1.36a1 1 0 0 1-.804.98l-1.473.295a6.95 6.95 0 0 1-.587 1.416l.834 1.25a1 1 0 0 1-.125 1.262l-.962.962a1 1 0 0 1-1.262.125l-1.25-.834a6.953 6.953 0 0 1-1.416.587l-.295 1.473a1 1 0 0 1-.98.804H9.32a1 1 0 0 1-.98-.804l-.295-1.473a6.957 6.957 0 0 1-1.416-.587l-1.25.834a1 1 0 0 1-1.262-.125l-.962-.962a1 1 0 0 1-.125-1.262l.834-1.25a6.957 6.957 0 0 1-.587-1.416l-1.473-.295A1 1 0 0 1 1 10.68V9.32a1 1 0 0 1 .804-.98l1.473-.295c.144-.497.342-.971.587-1.416l-.834-1.25a1 1 0 0 1 .125-1.262l.962-.962a1 1 0 0 1 1.262-.125l1.25.834c.445-.245.919-.443 1.416-.587l.295-1.473ZM13 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
        clipRule="evenodd"
      />
    </svg>
  )
}

/** Encodes an HTMLCanvasElement as a PNG Blob synchronously via data URL so user activation is preserved. */
function canvasToPngBlobSync(canvas: HTMLCanvasElement): Blob | null {
  try {
    if (typeof canvas.toDataURL !== 'function' || typeof atob !== 'function') return null
    const dataUrl = canvas.toDataURL('image/png')
    const prefix = 'data:image/png;base64,'
    if (!dataUrl.startsWith(prefix)) return null
    const bin = atob(dataUrl.slice(prefix.length))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type: 'image/png' })
  } catch {
    return null
  }
}

/** Draws a spoiler-free Pyralinks share card PNG onto an offscreen canvas using canonical colors. */
function renderPyralinksSharePngBlobSync(spec: PyralinksShareSpec): Blob | null {
  if (typeof document === 'undefined') return null
  const W = 720
  const H = 520
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const bgGrad = ctx.createLinearGradient(0, 0, 0, H)
  bgGrad.addColorStop(0, '#2a0b35')
  bgGrad.addColorStop(0.75, '#320b29')
  bgGrad.addColorStop(1, '#190514')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = '#21071b'
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.35)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(28, 24, W - 56, H - 48, 22)
  ctx.fill()
  ctx.stroke()

  const glow = ctx.createRadialGradient(W / 2, 24, 10, W / 2, 24, 280)
  glow.addColorStop(0, 'rgba(249, 115, 22, 0.16)')
  glow.addColorStop(1, 'rgba(249, 115, 22, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(28, 24, W - 56, 220)

  // Category badge + date + solved/failed pill
  ctx.font = '700 15px system-ui, -apple-system, sans-serif'
  const catLabel = spec.categoryLabel.toUpperCase()
  const catW = Math.ceil(ctx.measureText(catLabel).width) + 28
  ctx.fillStyle = 'rgba(249, 115, 22, 0.18)'
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(56, 48, catW, 30, 15)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#f97316'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(catLabel, 70, 63)

  ctx.fillStyle = '#cfc6cc'
  ctx.font = '600 16px system-ui, -apple-system, sans-serif'
  ctx.fillText(spec.formattedDay, 56 + catW + 12, 63)

  const badgeText = spec.solved ? (spec.expert ? '✅ Solved 🏅' : '✅ Solved') : '❌ Out of guesses'
  ctx.font = '700 15px system-ui, -apple-system, sans-serif'
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 26
  ctx.fillStyle = spec.solved ? 'rgba(34, 197, 94, 0.16)' : 'rgba(239, 68, 68, 0.16)'
  ctx.strokeStyle = spec.solved ? 'rgba(34, 197, 94, 0.55)' : 'rgba(239, 68, 68, 0.55)'
  ctx.beginPath()
  ctx.roundRect(W - 56 - badgeW, 48, badgeW, 30, 15)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = spec.solved ? '#4ade80' : '#fca5a5'
  ctx.textAlign = 'center'
  ctx.fillText(badgeText, W - 56 - badgeW / 2, 63)

  // Title + metrics line (honors includeTimeAndSwaps)
  ctx.fillStyle = '#f5eef3'
  ctx.font = '800 28px system-ui, -apple-system, sans-serif'
  ctx.fillText('Pyralinks', W / 2, 114)

  ctx.fillStyle = '#cfc6cc'
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText(spec.metricsText, W / 2, 148)

  // Canonical pyramid squares
  const rowCount = spec.rows.length
  const topY = rowCount === 4 ? 194 : 210
  const rowGap = rowCount === 4 ? 62 : 76
  const maxCols = spec.rows[rowCount - 1]!.length
  const spanW = maxCols === 8 ? 500 : 340
  const positions = spec.rows.map((row, rowIdx) => {
    const y = topY + rowIdx * rowGap
    const count = row.length
    return row.map((cell, colIdx) => ({
      cell,
      x: count === 1 ? W / 2 : W / 2 - spanW / 2 + ((colIdx + 0.5) / count) * spanW,
      y,
    }))
  })

  ctx.strokeStyle = 'rgba(207, 198, 204, 0.28)'
  ctx.lineWidth = 2
  for (let r = 0; r < positions.length - 1; r += 1) {
    const parents = positions[r]!
    const children = positions[r + 1]!
    for (let i = 0; i < parents.length; i += 1) {
      const p = parents[i]!
      const leftChild = children[2 * i]
      const rightChild = children[2 * i + 1]
      if (leftChild) {
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(leftChild.x, leftChild.y)
        ctx.stroke()
      }
      if (rightChild) {
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(rightChild.x, rightChild.y)
        ctx.stroke()
      }
    }
  }

  for (const row of positions) {
    for (const { cell, x, y } of row) {
      const size = cell.kind === 'root' ? 20 : rowCount === 4 ? 32 : 42
      const radius = cell.kind === 'root' ? 5 : 7
      ctx.fillStyle = cell.fill
      ctx.strokeStyle = cell.border
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.roundRect(x - size / 2, y - size / 2, size, size, radius)
      ctx.fill()
      ctx.stroke()
    }
  }

  // Canonical color legend counts
  const legendItems = [
    { label: `1st: ${spec.counts.first}`, color: PYRALINKS_SHARE_COLORS.first.fill },
    { label: `Later: ${spec.counts.later}`, color: PYRALINKS_SHARE_COLORS.later.fill },
    { label: `Wrong: ${spec.counts.wrong}`, color: PYRALINKS_SHARE_COLORS.wrong.fill },
  ]
  ctx.font = '600 16px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'left'
  const totalLegendW =
    legendItems.reduce((acc, item) => acc + 22 + ctx.measureText(item.label).width, 0) + (legendItems.length - 1) * 28
  let lx = (W - totalLegendW) / 2
  const ly = 426
  for (const item of legendItems) {
    ctx.fillStyle = item.color
    ctx.beginPath()
    ctx.roundRect(lx, ly - 8, 16, 16, 4)
    ctx.fill()
    ctx.fillStyle = '#cfc6cc'
    ctx.fillText(item.label, lx + 22, ly)
    lx += 22 + ctx.measureText(item.label).width + 28
  }

  ctx.fillStyle = 'rgba(207, 198, 204, 0.78)'
  ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.fillText(`sfjc.dev/games/pyralinks?d=${spec.day}`, W / 2, 468)

  return canvasToPngBlobSync(canvas)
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
    guessExpressions: [] as number[][],
    verifiedGreen: new Set<number>(),
    verifiedExpressions: new Set<number>(),
    rejectedPairings: { wordEdges: [], mathExprs: [] } as PyralinksRejectedPairings,
    seconds: 0,
    solved: false,
    failed: false,
    puzzleExpert: readPyralinksExpertMode(),
    solvedExpert: false,
    markedEdges: new Set<number>(),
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
    // Expert Mode is locked per puzzle when the puzzle opens; legacy saves without `expert` default to Normal.
    const puzzleExpert = typeof parsed.expert === 'boolean' ? parsed.expert : false
    const validEdge = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 14
    const validExpr = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 6
    const guessEdges = Array.isArray(parsed.guessEdges)
      ? parsed.guessEdges.filter((row): row is number[] => Array.isArray(row)).map((row) => row.filter(validEdge))
      : []
    const guessExpressions = Array.isArray(parsed.guessExpressions)
      ? parsed.guessExpressions.filter((row): row is number[] => Array.isArray(row)).map((row) => row.filter(validExpr))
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
    const verifiedExpressions = new Set<number>(
      solved
        ? [0, 1, 2, 3, 4, 5, 6]
        : Array.isArray(parsed.verifiedExpressions)
          ? parsed.verifiedExpressions.filter(validExpr)
          : guessExpressions.length > 0
            ? guessExpressions[guessExpressions.length - 1]!
            : puzzle.category === 'pyrithmeticPlus'
              ? Array.from({ length: 7 }, (_, p) => p).filter(
                  (p) => verifiedGreen.has(2 * p + 1) && verifiedGreen.has(2 * p + 2),
                )
              : [],
    )
    const currentArrangement = failed ? Array.from({ length: 15 }, (_, i) => i) : replayed.arrangement
    const green = finished
      ? new Set(Array.from({ length: 14 }, (_, i) => i + 1))
      : greenEdgesForVerified(puzzle, currentArrangement, verifiedGreen, verifiedExpressions)
    const marked = new Set<number>(finished ? [] : (parsed.marked ?? []).filter((n) => validEdge(n) && !green.has(n)))
    const validBroken = Array.isArray(parsed.broken) ? parsed.broken.filter(validEdge) : []
    const rawRejected: PyralinksRejectedPairings = parsed.rejectedPairings
      ? {
          wordEdges: Array.isArray(parsed.rejectedPairings.wordEdges)
            ? parsed.rejectedPairings.wordEdges.filter((s): s is string => typeof s === 'string')
            : [],
          mathExprs: Array.isArray(parsed.rejectedPairings.mathExprs)
            ? parsed.rejectedPairings.mathExprs.filter((s): s is string => typeof s === 'string')
            : [],
        }
      : !finished && validBroken.length > 0
        ? recordRejectedPairings(
            puzzle,
            currentArrangement,
            new Set(Array.from({ length: 14 }, (_, i) => i + 1).filter((e) => !validBroken.includes(e))),
          )
        : { wordEdges: [], mathExprs: [] }
    const rejectedPairings = finished
      ? { wordEdges: [], mathExprs: [] }
      : upgradeLegacyRejectedPairings(puzzle, currentArrangement, green, rawRejected, validBroken)
    const guessHistory = Array.isArray(parsed.guessHistory)
      ? parsed.guessHistory.filter(
          (g): g is GuessSummary => Boolean(g) && typeof g.green === 'number' && typeof g.broken === 'number',
        )
      : []
    const guesses =
      typeof parsed.guesses === 'number' && parsed.guesses >= 0 ? parsed.guesses : solved ? 1 : failed ? maxGuesses : 0
    return {
      arrangement: currentArrangement,
      swaps: parsed.moves,
      guesses,
      guessHistory,
      guessEdges,
      guessExpressions,
      verifiedGreen,
      verifiedExpressions,
      rejectedPairings,
      seconds: typeof parsed.seconds === 'number' && parsed.seconds >= 0 ? parsed.seconds : 0,
      solved,
      failed,
      puzzleExpert,
      solvedExpert: Boolean(solved && puzzleExpert),
      markedEdges: marked,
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
  const [guessExpressions, setGuessExpressions] = useState<number[][]>(() => restored.guessExpressions)
  const [verifiedGreen, setVerifiedGreen] = useState<Set<number>>(() => restored.verifiedGreen)
  const [verifiedExpressions, setVerifiedExpressions] = useState<Set<number>>(() => restored.verifiedExpressions)
  const [rejectedPairings, setRejectedPairings] = useState<PyralinksRejectedPairings>(() => restored.rejectedPairings)
  const [seconds, setSeconds] = useState<number>(() => restored.seconds)
  const [solved, setSolved] = useState<boolean>(() => restored.solved)
  const [failed, setFailed] = useState<boolean>(() => restored.failed)
  const [puzzleExpert] = useState<boolean>(() => restored.puzzleExpert)
  const [expertPref, setExpertPref] = useState<boolean>(() => readPyralinksExpertMode())
  const [solvedExpert, setSolvedExpert] = useState<boolean>(() => restored.solvedExpert)
  const [markedEdges, setMarkedEdges] = useState<Set<number>>(() => restored.markedEdges)

  const [selected, setSelected] = useState<number | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const [justSwapped, setJustSwapped] = useState<Set<number> | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>('')
  const [shareStatus, setShareStatus] = useState<'native' | 'text' | 'failed' | null>(null)
  const [imageCopyState, setImageCopyState] = useState<'copied' | 'failed' | null>(null)
  const [showShareFallback, setShowShareFallback] = useState(false)
  const [includeTimeAndSwaps, setIncludeTimeAndSwaps] = useState<boolean>(() => readPyralinksAdvancedShare())
  const [settingsOpen, setSettingsOpen] = useState(false)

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
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinchRef = useRef<{
    startDist: number
    startZoom: number
    startPanX: number
    startPanY: number
    midX: number
    midY: number
  } | null>(null)
  const touchPinchRef = useRef<{
    startDist: number
    startZoom: number
    startPanX: number
    startPanY: number
    midX: number
    midY: number
  } | null>(null)
  const pinchSuppressedRef = useRef<boolean>(false)
  const tileDragCancelRef = useRef<(() => void) | null>(null)
  const suppressTileClickRef = useRef<boolean>(false)
  const suppressTileClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const greenEdges = useMemo(
    () =>
      solved || failed
        ? new Set(Array.from({ length: 14 }, (_, i) => i + 1))
        : greenEdgesForVerified(puzzle, arrangement, verifiedGreen, verifiedExpressions),
    [arrangement, failed, puzzle, solved, verifiedExpressions, verifiedGreen],
  )

  const brokenEdges = useMemo(
    () =>
      solved || failed
        ? new Set<number>()
        : brokenEdgesForMode(puzzle, arrangement, greenEdges, rejectedPairings, puzzleExpert),
    [arrangement, failed, greenEdges, puzzle, puzzleExpert, rejectedPairings, solved],
  )

  const lockedNodes = useMemo(() => lockedNodesFromEdges(greenEdges), [greenEdges])
  const immovableNodes = useMemo(
    () =>
      solved || failed
        ? new Set(Array.from({ length: 15 }, (_, i) => i))
        : immovableNodesForPuzzle(puzzle, arrangement, greenEdges, verifiedExpressions),
    [arrangement, failed, greenEdges, puzzle, solved, verifiedExpressions],
  )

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
      const minX = scaledW <= viewportSize.w ? 0 : viewportSize.w - scaledW - 8
      const maxX = 0
      const minY = scaledH <= viewportSize.h ? 0 : viewportSize.h - scaledH - 8
      const maxY = 0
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
      if (suppressTileClickTimerRef.current) clearTimeout(suppressTileClickTimerRef.current)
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
        guessExpressions,
        verifiedGreen: [...verifiedGreen],
        verifiedExpressions: [...verifiedExpressions],
        rejectedPairings,
        seconds,
        over: solved || failed,
        failed,
        expert: puzzleExpert,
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
    guessExpressions,
    guessHistory,
    guesses,
    markedEdges,
    puzzleExpert,
    rejectedPairings,
    seconds,
    solved,
    storageKey,
    swaps,
    verifiedExpressions,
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
      const res = attemptPyralinksSwap(
        puzzle,
        arrangement,
        fromIdx,
        toIdx,
        markedEdges,
        greenEdges,
        verifiedExpressions,
      )
      if (!res.ok) {
        setStatusMessage(res.reason)
        return
      }
      const recordedMove = res.move ?? res.swaps[0]!
      const isGroupMove = !Array.isArray(recordedMove)
      setArrangement(res.arrangement)
      setSwaps((prev) => [...prev, recordedMove])
      setMarkedEdges(res.markedEdges)
      setSelected(null)
      setStatusMessage(isGroupMove ? `Moved linked group (${res.movedSlots.length} tiles, 1 swap).` : '')
      triggerSwapAnim(res.movedSlots)
    },
    [arrangement, failed, greenEdges, markedEdges, puzzle, solved, triggerSwapAnim, verifiedExpressions],
  )

  const handleToggleEdge = useCallback(
    (childIdx: number) => {
      if (solved || failed || greenEdges.has(childIdx)) return
      setMarkedEdges((prev) => {
        const next = new Set(prev)
        if (next.has(childIdx)) next.delete(childIdx)
        else next.add(childIdx)
        return next
      })
    },
    [failed, greenEdges, solved],
  )

  const handleToggleExpertMode = useCallback(() => {
    const next = !expertPref
    setExpertPref(next)
    writePyralinksExpertMode(next)
  }, [expertPref])

  const handleToggleAdvancedShare = useCallback(() => {
    const next = !includeTimeAndSwaps
    setIncludeTimeAndSwaps(next)
    writePyralinksAdvancedShare(next)
  }, [includeTimeAndSwaps])

  useEffect(() => {
    if (!settingsOpen) return
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false)
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [settingsOpen])

  const handleGuess = useCallback(() => {
    if (solved || failed) return
    const nextGuesses = guesses + 1
    const evaluation = evaluatePyralinksExpressions(puzzle, arrangement)
    setGuesses(nextGuesses)
    setSelected(null)

    const nextGreen = new Set(greenEdges)
    for (const c of evaluation.greenEdges) nextGreen.add(c)
    const nextExpressions = new Set(verifiedExpressions)
    for (const expr of evaluation.matchedExpressions.values()) nextExpressions.add(expr)

    const nextRejected = recordRejectedPairings(puzzle, arrangement, nextGreen, rejectedPairings)
    setRejectedPairings(nextRejected)

    const nextHistory = [...guessHistory, { green: nextGreen.size, broken: evaluation.brokenEdges.size }]
    setGuessHistory(nextHistory)
    setGuessEdges((prev) => [...prev, [...nextGreen]])
    setGuessExpressions((prev) => [...prev, [...nextExpressions]])
    setVerifiedGreen(nextGreen)
    setVerifiedExpressions(nextExpressions)

    if (evaluation.solved) {
      const expertAtSolve = puzzleExpert
      setMarkedEdges(new Set())
      setSolvedExpert(expertAtSolve)
      setSolved(true)
      setStatusMessage(
        `Solved in ${nextGuesses} ${nextGuesses === 1 ? 'guess' : 'guesses'} · ${formatTime(seconds)} · ${swaps.length} ${swaps.length === 1 ? 'swap' : 'swaps'}!`,
      )
      logResult('pyralinks', swaps.length, swaps.length, dailyDay, {
        moves: swaps,
        seconds,
        mistakes: nextGuesses,
        solved: true,
        ...(expertAtSolve ? { hard: true } : {}),
        sourceDate: puzzle.day,
        puzzleId: String(puzzle.editionId),
      })
    } else if (nextGuesses >= maxGuesses) {
      setFailed(true)
      setArrangement(Array.from({ length: 15 }, (_, i) => i))
      setMarkedEdges(new Set())
      setStatusMessage(`Out of guesses (${maxGuesses}/${maxGuesses}) — showing the solution.`)
    } else {
      setMarkedEdges((prev) => {
        const next = new Set<number>()
        for (const c of prev) {
          if (!nextGreen.has(c)) next.add(c)
        }
        return next
      })
      const left = maxGuesses - nextGuesses
      setStatusMessage(
        puzzleExpert
          ? `${nextGreen.size}/14 links green — ${left} ${left === 1 ? 'guess' : 'guesses'} left (Expert Mode: broken links hidden).`
          : `${nextGreen.size}/14 links green — ${evaluation.brokenEdges.size} broken ${
              evaluation.brokenEdges.size === 1 ? 'link' : 'links'
            } shown in red (${left} ${left === 1 ? 'guess' : 'guesses'} left).`,
      )
    }
  }, [
    arrangement,
    dailyDay,
    failed,
    greenEdges,
    guessHistory,
    guesses,
    maxGuesses,
    puzzle,
    puzzleExpert,
    rejectedPairings,
    seconds,
    solved,
    swaps,
    verifiedExpressions,
  ])

  const handleUndo = useCallback(() => {
    if (solved || failed || swaps.length === 0) return
    const lastMove = swaps[swaps.length - 1]!
    const nextMoves = swaps.slice(0, -1)
    const prev = replayPyralinks(puzzle, nextMoves)
    const touched: number[] = []
    for (let i = 1; i < 15; i += 1) {
      if (arrangement[i] !== prev.arrangement[i]) touched.push(i)
    }
    if (puzzle.category === 'pyrithmeticPlus') {
      const prevGreen = greenEdgesForVerified(puzzle, prev.arrangement, new Set(), verifiedExpressions)
      if (prevGreen.size < verifiedExpressions.size * 2) {
        setStatusMessage('Cannot undo a tile locked by a green link.')
        return
      }
    } else if (touched.some((slot) => lockedNodes.has(slot))) {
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
    setSelected(null)
    setStatusMessage('')
    triggerSwapAnim(touched)
  }, [arrangement, failed, greenEdges, lockedNodes, puzzle, solved, swaps, triggerSwapAnim, verifiedExpressions])

  const shareStates = useMemo(
    () =>
      puzzle.category === 'pyrithmeticPlus'
        ? guessExpressions.length > 0 || verifiedExpressions.size > 0
          ? pyralinksCanonicalExpressionStates(guessExpressions, solved, guesses, verifiedExpressions)
          : pyralinksExpressionStates(guessEdges, solved, guesses, verifiedGreen)
        : pyralinksLinkStates(guessEdges, solved, guesses, verifiedGreen),
    [guessEdges, guessExpressions, guesses, puzzle.category, solved, verifiedExpressions, verifiedGreen],
  )

  const shareInput = useMemo(
    () => ({
      category: puzzle.category,
      day: dailyDay,
      solved,
      expert: solvedExpert,
      guesses,
      maxGuesses,
      swaps: swaps.length,
      timeText: formatTime(seconds),
      includeTimeAndSwaps,
      linkStates: shareStates,
    }),
    [
      dailyDay,
      guesses,
      includeTimeAndSwaps,
      maxGuesses,
      puzzle.category,
      seconds,
      shareStates,
      solved,
      solvedExpert,
      swaps.length,
    ],
  )

  const shareSpec = useMemo(() => buildPyralinksShareSpec(shareInput), [shareInput])
  const shareFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const imageFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (shareFeedbackTimerRef.current) clearTimeout(shareFeedbackTimerRef.current)
      if (imageFeedbackTimerRef.current) clearTimeout(imageFeedbackTimerRef.current)
    }
  }, [])

  const showShareFeedback = useCallback((mode: 'native' | 'text' | 'failed') => {
    if (shareFeedbackTimerRef.current) clearTimeout(shareFeedbackTimerRef.current)
    setShareStatus(mode)
    shareFeedbackTimerRef.current = setTimeout(() => setShareStatus(null), mode === 'failed' ? 3000 : 2000)
  }, [])

  const handleCopyImage = useCallback(async () => {
    const blob = renderPyralinksSharePngBlobSync(shareSpec)
    try {
      if (!blob || typeof ClipboardItem === 'undefined' || typeof navigator.clipboard?.write !== 'function') {
        throw new Error('Image clipboard unavailable')
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setShowShareFallback(false)
      setShareStatus((prev) => (prev === 'failed' ? null : prev))
      if (imageFeedbackTimerRef.current) clearTimeout(imageFeedbackTimerRef.current)
      setImageCopyState('copied')
      imageFeedbackTimerRef.current = setTimeout(() => setImageCopyState(null), 2000)
    } catch {
      setShowShareFallback(true)
      setShareStatus(null)
      if (imageFeedbackTimerRef.current) clearTimeout(imageFeedbackTimerRef.current)
      setImageCopyState('failed')
      imageFeedbackTimerRef.current = setTimeout(() => setImageCopyState(null), 3000)
    }
  }, [shareSpec])

  const handleShare = useCallback(async () => {
    const text = formatPyralinksShare(shareInput)
    const isCoarse = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)
    const blob = isCoarse ? renderPyralinksSharePngBlobSync(shareSpec) : null

    if (isCoarse && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file =
          blob && typeof File !== 'undefined'
            ? new File([blob], `pyralinks-${dailyDay}.png`, { type: 'image/png' })
            : null
        if (file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: shareSpec.headerText, text })
        } else {
          await navigator.share({ title: shareSpec.headerText, text })
        }
        setShowShareFallback(false)
        setImageCopyState((prev) => (prev === 'failed' ? null : prev))
        showShareFeedback('native')
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }

    try {
      if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function') {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(text)
      setShowShareFallback(false)
      setImageCopyState((prev) => (prev === 'failed' ? null : prev))
      showShareFeedback('text')
    } catch {
      setShowShareFallback(true)
      setImageCopyState(null)
      showShareFeedback('failed')
    }
  }, [dailyDay, shareInput, shareSpec, showShareFeedback])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      if (document.querySelector('[aria-modal="true"]')) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (e.key === 'Escape' && selected !== null) {
        setSelected(null)
        return
      }
      if (e.key === 'z' || e.key === 'Z') handleUndo()
      if (e.key === 'Enter' && !solved && !failed) {
        if (target?.closest(INTERACTIVE_CONTROL_SELECTOR)) return
        e.preventDefault()
        handleGuess()
      }
      if ((e.key === 's' || e.key === 'S') && (solved || failed)) {
        if (target?.closest(INTERACTIVE_CONTROL_SELECTOR)) return
        e.preventDefault()
        void handleShare()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [failed, handleGuess, handleShare, handleUndo, selected, solved])

  const hitTestTile = useCallback(
    (clientX: number, clientY: number, excludeIdx: number): number | null => {
      for (let i = 1; i < 15; i += 1) {
        if (i === excludeIdx || immovableNodes.has(i)) continue
        const el = tileRefs.current[i]
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (clientX >= r.left - 6 && clientX <= r.right + 6 && clientY >= r.top - 6 && clientY <= r.bottom + 6) {
          return i
        }
      }
      return null
    },
    [immovableNodes],
  )

  const beginPinch = useCallback(
    (x1: number, y1: number, x2: number, y2: number) => {
      tileDragCancelRef.current?.()
      tileDragCancelRef.current = null
      panDragRef.current = null
      pinchSuppressedRef.current = true
      setDragState(null)
      setSelected(null)
      const rect = viewportRef.current?.getBoundingClientRect()
      const midX = (x1 + x2) / 2 - (rect?.left ?? 0)
      const midY = (y1 + y2) / 2 - (rect?.top ?? 0)
      return {
        startDist: Math.max(8, Math.hypot(x2 - x1, y2 - y1)),
        startZoom: zoom,
        startPanX: pan.x,
        startPanY: pan.y,
        midX,
        midY,
      }
    },
    [pan.x, pan.y, zoom],
  )

  const updatePinch = useCallback(
    (
      state: { startDist: number; startZoom: number; startPanX: number; startPanY: number; midX: number; midY: number },
      x1: number,
      y1: number,
      x2: number,
      y2: number,
    ) => {
      const dist = Math.max(8, Math.hypot(x2 - x1, y2 - y1))
      const nextZoom = Math.max(0.85, Math.min(2.5, state.startZoom * (dist / state.startDist)))
      const startScale = fitScale * state.startZoom
      const nextScale = fitScale * nextZoom
      const rect = viewportRef.current?.getBoundingClientRect()
      const curMidX = (x1 + x2) / 2 - (rect?.left ?? 0)
      const curMidY = (y1 + y2) / 2 - (rect?.top ?? 0)
      const startBaseX = Math.max(0, (viewportSize.w - BOARD_W * startScale) / 2)
      const startBaseY = Math.max(0, (viewportSize.h - BOARD_H * startScale) / 2)
      const nextBaseX = Math.max(0, (viewportSize.w - BOARD_W * nextScale) / 2)
      const nextBaseY = Math.max(0, (viewportSize.h - BOARD_H * nextScale) / 2)
      const boardX = (state.midX - startBaseX - state.startPanX) / startScale
      const boardY = (state.midY - startBaseY - state.startPanY) / startScale
      const rawPanX = curMidX - nextBaseX - boardX * nextScale
      const rawPanY = curMidY - nextBaseY - boardY * nextScale
      setZoom(nextZoom)
      setPan(nextZoom <= 1 ? { x: 0, y: 0 } : clampPan(rawPanX, rawPanY, nextScale))
    },
    [clampPan, fitScale, viewportSize.h, viewportSize.w],
  )

  const armSuppressTileClick = useCallback(() => {
    suppressTileClickRef.current = true
    if (suppressTileClickTimerRef.current) clearTimeout(suppressTileClickTimerRef.current)
    suppressTileClickTimerRef.current = setTimeout(() => {
      suppressTileClickRef.current = false
      suppressTileClickTimerRef.current = null
    }, 400)
  }, [])

  const handleTileSelect = useCallback(
    (idx: number) => {
      if (solved || failed || idx === 0 || immovableNodes.has(idx)) return
      if (selected === null) {
        setSelected(idx)
        setStatusMessage('')
      } else if (selected === idx) {
        setSelected(null)
      } else {
        performSwap(selected, idx)
      }
    },
    [failed, immovableNodes, performSwap, selected, solved],
  )

  const handleTilePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
      if (solved || failed || idx === 0 || immovableNodes.has(idx)) return
      if (pinchSuppressedRef.current || activePointersRef.current.size >= 2) {
        armSuppressTileClick()
        return
      }
      e.stopPropagation()
      if (suppressTileClickTimerRef.current) {
        clearTimeout(suppressTileClickTimerRef.current)
        suppressTileClickTimerRef.current = null
      }
      suppressTileClickRef.current = true
      const pointerId = e.pointerId
      const startX = e.clientX
      const startY = e.clientY
      let moved = false
      let cancelled = false
      let latestOver: number | null = null

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId || cancelled) return
        if (pinchSuppressedRef.current || activePointersRef.current.size >= 2) return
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
        window.removeEventListener('pointercancel', onCancel)
        if (tileDragCancelRef.current === cancel) tileDragCancelRef.current = null
      }

      const cancel = () => {
        if (cancelled) return
        cancelled = true
        cleanup()
        armSuppressTileClick()
        setDragState(null)
      }
      tileDragCancelRef.current = cancel

      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        cancel()
      }

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return
        cleanup()
        armSuppressTileClick()
        setDragState(null)
        if (cancelled || pinchSuppressedRef.current) return
        if (moved) {
          const dropIdx = hitTestTile(ev.clientX, ev.clientY, idx) ?? latestOver
          if (dropIdx !== null && dropIdx !== idx) {
            performSwap(idx, dropIdx)
          }
          return
        }
        handleTileSelect(idx)
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
    },
    [armSuppressTileClick, effectiveScale, failed, handleTileSelect, hitTestTile, immovableNodes, performSwap, solved],
  )

  const handleViewportPointerDownCapture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (activePointersRef.current.size >= 2) {
        const pts = [...activePointersRef.current.values()]
        pinchRef.current = beginPinch(pts[0]!.x, pts[0]!.y, pts[1]!.x, pts[1]!.y)
      }
    },
    [beginPinch],
  )

  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      if (!activePointersRef.current.has(e.pointerId)) return
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinchRef.current && activePointersRef.current.size >= 2) {
        const pts = [...activePointersRef.current.values()]
        updatePinch(pinchRef.current, pts[0]!.x, pts[0]!.y, pts[1]!.x, pts[1]!.y)
      }
    }
    const onWindowPointerEnd = (e: PointerEvent) => {
      if (!activePointersRef.current.has(e.pointerId)) return
      activePointersRef.current.delete(e.pointerId)
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null
      }
      if (activePointersRef.current.size === 0 && !touchPinchRef.current) {
        pinchSuppressedRef.current = false
      }
    }
    window.addEventListener('pointermove', onWindowPointerMove)
    window.addEventListener('pointerup', onWindowPointerEnd)
    window.addEventListener('pointercancel', onWindowPointerEnd)
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove)
      window.removeEventListener('pointerup', onWindowPointerEnd)
      window.removeEventListener('pointercancel', onWindowPointerEnd)
    }
  }, [updatePinch])

  const handleViewportTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length < 2) return
      if (activePointersRef.current.size >= 2) return
      const t0 = e.touches[0]!
      const t1 = e.touches[1]!
      touchPinchRef.current = beginPinch(t0.clientX, t0.clientY, t1.clientX, t1.clientY)
    },
    [beginPinch],
  )

  const handleViewportTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length < 2 || !touchPinchRef.current || activePointersRef.current.size >= 2) return
      if (e.cancelable) e.preventDefault()
      const t0 = e.touches[0]!
      const t1 = e.touches[1]!
      updatePinch(touchPinchRef.current, t0.clientX, t0.clientY, t1.clientX, t1.clientY)
    },
    [updatePinch],
  )

  const handleViewportTouchEnd = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      touchPinchRef.current = null
    }
    if (e.touches.length === 0 && activePointersRef.current.size === 0) {
      pinchSuppressedRef.current = false
    }
  }, [])

  const handleViewportPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (pinchSuppressedRef.current || activePointersRef.current.size >= 2) return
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
      if (pinchRef.current) return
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
      const clamped = Math.max(0.85, Math.min(2.5, nextZoom))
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
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[#f97316]/50 bg-[#f97316]/15 px-2.5 py-0.5 text-xs font-bold tracking-wider text-[#f97316] uppercase">
            {puzzle.category === 'pyraphemes' ? 'Pyraphemes' : 'Pyrithmetic+'}
          </span>
          <span className="text-xs font-medium text-[#cfc6cc]">{dailyDay}</span>
          {puzzleExpert && (
            <span
              data-testid="pyralinks-expert-badge"
              className="inline-flex items-center gap-1 rounded-full border border-[#f97316]/60 bg-[#f97316]/20 px-2 py-0.5 text-[11px] font-semibold text-[#fed7aa]"
            >
              🏅 Expert
            </span>
          )}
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
            data-testid="pyralinks-settings-btn"
            aria-label="Game Settings"
            title="Game Settings"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2.5 py-1 text-xs font-semibold text-[#cfc6cc] transition-colors hover:border-[#f97316]/60 hover:bg-[#3e1034] hover:text-[#f5eef3]"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </button>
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
          onPointerDownCapture={handleViewportPointerDownCapture}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          onTouchStart={handleViewportTouchStart}
          onTouchMove={handleViewportTouchMove}
          onTouchEnd={handleViewportTouchEnd}
          onTouchCancel={handleViewportTouchEnd}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) < 4) return
            e.preventDefault()
            adjustZoom(zoom + (e.deltaY < 0 ? 0.15 : -0.15))
          }}
          data-zoom={zoom.toFixed(3)}
          data-scale={effectiveScale.toFixed(3)}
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
              const isImmovable = immovableNodes.has(idx)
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
                  aria-pressed={isRoot || isImmovable ? undefined : isSelected}
                  onPointerDown={(e) => handleTilePointerDown(e, idx)}
                  onPointerCancel={() => {
                    tileDragCancelRef.current?.()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      suppressTileClickRef.current = false
                      if (suppressTileClickTimerRef.current) {
                        clearTimeout(suppressTileClickTimerRef.current)
                        suppressTileClickTimerRef.current = null
                      }
                    }
                  }}
                  onClick={(e) => {
                    const wasSuppressed = suppressTileClickRef.current
                    suppressTileClickRef.current = false
                    if (suppressTileClickTimerRef.current) {
                      clearTimeout(suppressTileClickTimerRef.current)
                      suppressTileClickTimerRef.current = null
                    }
                    if (e.detail !== 0 && wasSuppressed) {
                      return
                    }
                    handleTileSelect(idx)
                  }}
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
                    'absolute flex min-h-9 min-w-[3.7rem] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-bold select-none focus-visible:ring-2 focus-visible:ring-[#ffa500] focus-visible:ring-offset-2 focus-visible:ring-offset-[#190514] focus-visible:outline-none',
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
                            ? `${isImmovable ? 'cursor-default' : 'cursor-grab'} border-[#22c55e]/80 bg-[#12351a] text-[#dcfce7] shadow-[0_3px_0_rgba(0,0,0,0.45)]`
                            : 'cursor-grab border-[#3a3a3a] bg-[#320b29] text-[#f5eef3] shadow-[0_3px_0_rgba(0,0,0,0.45)] hover:border-[#cfc6cc]/50 hover:bg-[#3f1035]',
                  ].join(' ')}
                >
                  {isImmovable && !isRoot && <LockIcon className="absolute top-1 right-1 h-2.5 w-2.5 text-[#22c55e]" />}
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
              <div className="font-mono text-lg font-bold text-[#f5eef3]">{`${guesses}/${maxGuesses}`}</div>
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
            <div className="text-[11px] font-semibold tracking-wider text-[#cfc6cc] uppercase">
              {shareSpec.headerText}
            </div>
            <div data-testid="pyralinks-share-metrics" className="font-mono text-[11px] text-[#cfc6cc]">
              {shareSpec.metricsText}
            </div>
            <div
              className="flex flex-col items-center gap-1.5"
              aria-label={
                puzzle.category === 'pyrithmeticPlus'
                  ? 'Canonical expression accuracy pyramid'
                  : 'Canonical link accuracy pyramid'
              }
            >
              {shareSpec.rows.map((row, rowIdx) => (
                <div key={rowIdx} className="flex items-center justify-center gap-1.5">
                  {row.map((cell, cellIdx) => (
                    <span
                      key={cellIdx}
                      data-share-state={cell.kind}
                      style={{ backgroundColor: cell.fill, borderColor: cell.border }}
                      className={cell.kind === 'root' ? 'h-3 w-3 rounded-xs border' : 'h-3.5 w-3.5 rounded-xs border'}
                      title={cell.label}
                      aria-label={cell.label}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-[#cfc6cc]">
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: PYRALINKS_SHARE_COLORS.first.fill }}
                />{' '}
                1st: {shareSpec.counts.first}
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: PYRALINKS_SHARE_COLORS.later.fill }}
                />{' '}
                Later: {shareSpec.counts.later}
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: PYRALINKS_SHARE_COLORS.wrong.fill }}
                />{' '}
                Wrong: {shareSpec.counts.wrong}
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

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              data-testid="pyralinks-share-btn"
              data-hotkey="s"
              data-share-status={shareStatus ?? ''}
              onClick={() => void handleShare()}
              className="rounded-xl bg-[#f97316] px-5 py-2 text-sm font-bold text-white shadow-[0_3px_0_rgba(0,0,0,0.45)] transition hover:brightness-110 active:translate-y-0.5"
            >
              {shareStatus === 'native'
                ? 'Shared!'
                : shareStatus === 'text'
                  ? 'Text copied!'
                  : shareStatus === 'failed'
                    ? 'Copy failed — see below'
                    : 'Share Result (S)'}
            </button>
            <button
              type="button"
              data-testid="pyralinks-copy-image-btn"
              data-copy-status={imageCopyState ?? ''}
              onClick={() => void handleCopyImage()}
              className="rounded-xl border border-[#3a3a3a] bg-[#320b29] px-4 py-2 text-sm font-semibold text-[#f5eef3] transition hover:border-[#f97316]/60 hover:bg-[#3e1034]"
            >
              {imageCopyState === 'copied'
                ? 'PNG copied!'
                : imageCopyState === 'failed'
                  ? 'Copy failed — see below'
                  : 'Copy PNG'}
            </button>
          </div>

          {showShareFallback && (
            <div className="w-full max-w-sm space-y-1.5 text-center">
              <p role="status" className="text-xs font-medium text-[#fca5a5]">
                Clipboard access was blocked — copy your spoiler-free share below.
              </p>
              <pre
                data-testid="pyralinks-share-fallback"
                className="overflow-x-auto rounded-lg border border-[#3a3a3a] bg-[#21071b] p-3 text-left font-mono text-xs whitespace-pre text-[#f5eef3] select-all"
              >
                {formatPyralinksShare(shareInput)}
              </pre>
            </div>
          )}
        </div>
      )}

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Game Settings"
            data-testid="pyralinks-settings-dialog"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[#3a3a3a] bg-[#21071b] p-5 text-[#f5eef3] shadow-[0_20px_50px_rgba(0,0,0,0.75)]"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#3a3a3a]/80 pb-3">
              <h2 className="text-base font-bold tracking-wide text-[#f5eef3]">Settings</h2>
              <button
                type="button"
                data-testid="pyralinks-settings-close"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
                className="min-h-8 rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2.5 py-1 text-xs font-semibold text-[#cfc6cc] hover:border-[#f97316]/60 hover:text-white"
              >
                Done
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 rounded-xl border border-[#3a3a3a]/80 bg-[#320b29]/70 p-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-semibold text-[#f5eef3]">Expert Mode</div>
                  <p data-testid="pyralinks-expert-description" className="text-xs leading-snug text-[#cfc6cc]">
                    Don&apos;t show broken links (only applies to future puzzles)
                  </p>
                  {puzzleExpert !== expertPref && !solved && !failed && (
                    <p className="text-[11px] font-medium text-[#fed7aa]">
                      {puzzleExpert ? 'This puzzle stays in Expert Mode.' : 'This puzzle stays in Normal Mode.'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={expertPref}
                  aria-label="Expert Mode"
                  data-testid="pyralinks-expert-toggle"
                  onClick={handleToggleExpertMode}
                  className={[
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors',
                    expertPref ? 'border-[#f97316] bg-[#f97316]' : 'border-[#3a3a3a] bg-[#190514]',
                  ].join(' ')}
                >
                  <span
                    aria-hidden="true"
                    className={[
                      'inline-block h-4 w-4 rounded-full bg-white transition-transform',
                      expertPref ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')}
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-3 rounded-xl border border-[#3a3a3a]/80 bg-[#320b29]/70 p-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-semibold text-[#f5eef3]">Advanced Share</div>
                  <p className="text-xs leading-snug text-[#cfc6cc]">Include time and swap count in shares</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeTimeAndSwaps}
                  aria-label="Advanced Share"
                  data-testid="pyralinks-advanced-share-toggle"
                  onClick={handleToggleAdvancedShare}
                  className={[
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors',
                    includeTimeAndSwaps ? 'border-[#f97316] bg-[#f97316]' : 'border-[#3a3a3a] bg-[#190514]',
                  ].join(' ')}
                >
                  <span
                    aria-hidden="true"
                    className={[
                      'inline-block h-4 w-4 rounded-full bg-white transition-transform',
                      includeTimeAndSwaps ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
