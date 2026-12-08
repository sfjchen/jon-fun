'use client'
/**
 * Native Pyralinks player: renders the 15-node binary pyramid (Pyraphemes word
 * pyramids and PyrithmeticPlus math pyramids) with Pyralinks-faithful SVG link
 * indicators, swap/lock animations, win reveal, and sfjc.dev score saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PyralinksSheet } from '@/lib/daily/pyralinks'
import {
  PYRALINKS_ROWS,
  childIndices,
  isInternalLinkValid,
  isPyralinksSolved,
  parentIndex,
  seededShuffleIndices,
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

const PYRAMID_COORDS: readonly NodeCoord[] = PYRALINKS_ROWS.flatMap((row, rowIdx) => {
  const y = 12 + rowIdx * 25.5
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

/** Renders the small padlock badge shown on locked pyramid tiles. */
function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M5 6V4.5a3 3 0 1 1 6 0V6h1a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 14H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 6h1Zm1.5 0h3V4.5a1.5 1.5 0 1 0-3 0V6Z" />
    </svg>
  )
}

export default function PyralinksPlay({ puzzle, dailyDay }: Props) {
  const [arrangement, setArrangement] = useState<number[]>(() => seededShuffleIndices(puzzle.day))
  const [swaps, setSwaps] = useState<[number, number][]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [locked, setLocked] = useState<Set<number>>(() => new Set([0]))
  const [lockMode, setLockMode] = useState(false)
  const [hovered, setHovered] = useState<number | null>(null)
  const [justSwapped, setJustSwapped] = useState<[number, number] | null>(null)
  const [justLocked, setJustLocked] = useState<number | null>(null)
  const [solved, setSolved] = useState(false)
  const [savedStatus, setSavedStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [copied, setCopied] = useState(false)

  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current)
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current)
    }
  }, [])

  const triggerSwapAnim = useCallback((a: number, b: number) => {
    if (swapTimerRef.current) clearTimeout(swapTimerRef.current)
    setJustSwapped([a, b])
    swapTimerRef.current = setTimeout(() => setJustSwapped(null), 340)
  }, [])

  const toggleLockAt = useCallback(
    (idx: number) => {
      if (solved || idx === 0) return
      setLocked((prev) => {
        const next = new Set(prev)
        if (next.has(idx)) next.delete(idx)
        else next.add(idx)
        return next
      })
      if (selected === idx) setSelected(null)
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current)
      setJustLocked(idx)
      lockTimerRef.current = setTimeout(() => setJustLocked(null), 300)
    },
    [selected, solved],
  )

  const submitScore = useCallback(
    async (finalSwaps: [number, number][]) => {
      setSavedStatus('saving')
      try {
        const res = await fetch('/api/daily/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            game: 'pyralinks',
            day: dailyDay,
            submission: finalSwaps,
          }),
        })
        setSavedStatus(res.ok ? 'saved' : 'error')
      } catch {
        setSavedStatus('error')
      }
    },
    [dailyDay],
  )

  const handleTileClick = useCallback(
    (e: React.MouseEvent, idx: number) => {
      if (solved || idx === 0) return
      if (lockMode || e.shiftKey) {
        toggleLockAt(idx)
        return
      }
      if (locked.has(idx)) return
      if (selected === null) {
        setSelected(idx)
        return
      }
      if (selected === idx) {
        setSelected(null)
        return
      }
      const next = [...arrangement]
      ;[next[selected], next[idx]] = [next[idx]!, next[selected]!]
      const nextSwaps: [number, number][] = [...swaps, [selected, idx]]
      setArrangement(next)
      setSwaps(nextSwaps)
      setSelected(null)
      triggerSwapAnim(selected, idx)
      if (isPyralinksSolved(puzzle, next)) {
        setSolved(true)
        void submitScore(nextSwaps)
      }
    },
    [arrangement, lockMode, locked, puzzle, selected, solved, submitScore, swaps, toggleLockAt, triggerSwapAnim],
  )

  const handleToggleLock = useCallback(
    (e: React.MouseEvent, idx: number) => {
      e.preventDefault()
      toggleLockAt(idx)
    },
    [toggleLockAt],
  )

  const handleUndo = useCallback(() => {
    if (solved || swaps.length === 0) return
    const last = swaps[swaps.length - 1]
    if (!last) return
    const next = [...arrangement]
    ;[next[last[0]], next[last[1]]] = [next[last[1]]!, next[last[0]]!]
    setArrangement(next)
    setSwaps(swaps.slice(0, -1))
    setSelected(null)
    triggerSwapAnim(last[0], last[1])
  }, [arrangement, solved, swaps, triggerSwapAnim])

  const handleShare = useCallback(async () => {
    const label = puzzle.category === 'pyraphemes' ? 'Pyraphemes' : 'Pyrithmetic+'
    const text = `Pyralinks (${label}) ${dailyDay}\nSolved in ${swaps.length} moves\nhttps://sfjc.dev/games/pyralinks?d=${dailyDay}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }, [dailyDay, puzzle.category, swaps.length])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'z' || e.key === 'Z') handleUndo()
      if ((e.key === 's' || e.key === 'S') && solved) void handleShare()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleShare, handleUndo, solved])

  const activeIdx = hovered ?? selected
  const activeNode = activeIdx !== null ? puzzle.nodes[arrangement[activeIdx]!] : null
  const validLinks = useMemo(() => {
    const set = new Set<number>()
    for (let p = 0; p < 7; p += 1) {
      if (isInternalLinkValid(puzzle, arrangement, p)) set.add(p)
    }
    return set
  }, [arrangement, puzzle])

  const isEdgeHighlighted = useCallback(
    (parentIdx: number, childIdx: number) =>
      activeIdx === parentIdx || activeIdx === childIdx,
    [activeIdx],
  )

  return (
    <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-4 overflow-hidden rounded-2xl border border-[#3a3a3a] bg-[#21071b] p-4 font-sans text-[#f5eef3] shadow-[0_18px_48px_rgba(0,0,0,0.55)] sm:p-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(249,115,22,0.12),transparent_60%)]" />

      {/* Top HUD */}
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-[#3a3a3a]/80 pb-3">
        <div className="flex items-center gap-2.5">
          <span className="rounded-full border border-[#f97316]/50 bg-[#f97316]/15 px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-[#f97316]">
            {puzzle.category === 'pyraphemes' ? 'Pyraphemes' : 'Pyrithmetic+'}
          </span>
          <span className="text-xs font-medium text-[#cfc6cc]">{dailyDay}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
          <span className="rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2.5 py-1 font-mono text-[#cfc6cc]">
            Moves <strong className="text-[#f5eef3]">{swaps.length}</strong>
          </span>
          <span className="rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2.5 py-1 font-mono text-[#cfc6cc]">
            Links <strong className="text-[#22c55e]">{validLinks.size}/7</strong>
          </span>
          <button
            type="button"
            onClick={() => setLockMode((v) => !v)}
            disabled={solved}
            aria-pressed={lockMode}
            title="Toggle lock mode (or right-click / Shift+click any tile)"
            className={[
              'flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-40',
              lockMode
                ? 'border-[#ffa500] bg-[#ffa500]/20 text-[#ffa500]'
                : 'border-[#3a3a3a] bg-[#320b29] text-[#cfc6cc] hover:border-[#cfc6cc]/50 hover:text-white',
            ].join(' ')}
          >
            <LockIcon className="h-3.5 w-3.5" />
            Lock
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={solved || swaps.length === 0}
            className="rounded-lg border border-[#3a3a3a] bg-[#320b29] px-2.5 py-1 text-xs font-semibold text-[#f5eef3] transition-colors hover:border-[#f97316]/60 hover:bg-[#3e1034] disabled:opacity-40"
          >
            Undo
          </button>
        </div>
      </div>

      {/* Clue / Status Bar */}
      <div className="relative flex min-h-11 items-center justify-center rounded-xl border border-[#3a3a3a] bg-[#320b29]/90 px-3 py-2 text-center text-sm text-[#cfc6cc]">
        {solved ? (
          <div className="flex flex-wrap items-center justify-center gap-2 font-semibold text-[#22c55e]">
            <span>Pyramid complete in {swaps.length} moves!</span>
            <span className="text-xs font-normal text-[#cfc6cc]">
              {savedStatus === 'saving'
                ? 'Saving score...'
                : savedStatus === 'saved'
                  ? 'Score saved.'
                  : savedStatus === 'error'
                    ? 'Could not save score.'
                    : ''}
            </span>
          </div>
        ) : activeNode?.clue ? (
          <span>
            <strong className="font-bold text-[#f97316]">{activeNode.text}</strong>
            <span className="mx-1.5 text-[#cfc6cc]/60">—</span>
            <span className="text-[#f5eef3]">{activeNode.clue}</span>
          </span>
        ) : puzzle.category === 'pyrithmeticPlus' ? (
          <span>Arrange the 14 numbers so every parent equals its left &amp; right children under its operator.</span>
        ) : (
          <span>Tap two tiles to swap. Right-click or use Lock mode to pin tiles in place.</span>
        )}
      </div>

      {/* Pyramid Board with SVG Link Connectors */}
      <div className="relative overflow-x-auto pb-2">
        <div className="relative mx-auto h-[340px] min-w-[540px] max-w-3xl sm:h-[390px]">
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

          {/* Link Indicator SVG Layer */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {Array.from({ length: 7 }, (_, pIdx) => {
              const pCoord = PYRAMID_COORDS[pIdx]!
              const [lIdx, rIdx] = childIndices(pIdx)
              const lCoord = PYRAMID_COORDS[lIdx]!
              const rCoord = PYRAMID_COORDS[rIdx]!
              const valid = validLinks.has(pIdx)

              return [lIdx, rIdx].map((cIdx, branch) => {
                const cCoord = branch === 0 ? lCoord : rCoord
                const active = isEdgeHighlighted(pIdx, cIdx)
                const stroke = valid
                  ? '#00a000'
                  : active
                    ? '#f97316'
                    : 'rgba(207, 198, 204, 0.24)'
                return (
                  <line
                    key={`${pIdx}-${cIdx}`}
                    x1={pCoord.x}
                    y1={pCoord.y}
                    x2={cCoord.x}
                    y2={cCoord.y}
                    stroke={stroke}
                    strokeWidth={valid ? 0.85 : active ? 0.75 : 0.45}
                    strokeLinecap="round"
                  />
                )
              })
            })}
          </svg>

          {/* Operator Junction Pills for Pyrithmetic+ */}
          {puzzle.category === 'pyrithmeticPlus' &&
            Array.from({ length: 7 }, (_, pIdx) => {
              const op = puzzle.operators?.[pIdx]
              if (!op) return null
              const pCoord = PYRAMID_COORDS[pIdx]!
              const valid = validLinks.has(pIdx)
              return (
                <div
                  key={`op-${pIdx}`}
                  style={{
                    left: `${pCoord.x}%`,
                    top: `${pCoord.y + 11.5}%`,
                  }}
                  className={[
                    'pointer-events-none absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[11px] font-bold shadow-sm transition-colors',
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
            const isLocked = locked.has(idx)
            const pIdx = idx > 0 ? parentIndex(idx) : -1
            const linkOk =
              (idx < 7 && validLinks.has(idx)) || (pIdx >= 0 && validLinks.has(pIdx))
            const isSwapped = justSwapped !== null && (justSwapped[0] === idx || justSwapped[1] === idx)
            const isLockAnim = justLocked === idx
            const op = idx < 7 ? puzzle.operators?.[idx] : undefined
            const [lChild, rChild] = idx < 7 ? childIndices(idx) : [-1, -1]

            return (
              <button
                key={idx}
                type="button"
                onClick={(e) => handleTileClick(e, idx)}
                onContextMenu={(e) => handleToggleLock(e, idx)}
                onMouseEnter={() => setHovered(idx)}
                onMouseLeave={() => setHovered(null)}
                style={{
                  left: `${coord.x}%`,
                  top: `${coord.y}%`,
                  animationDelay: solved ? `${coord.row * 85}ms` : undefined,
                }}
                title={
                  isRoot
                    ? 'Root tile (fixed)'
                    : node?.clue ??
                      (op
                        ? `Operator: ${op} (children ${lChild}, ${rChild})`
                        : 'Click to swap, right-click to lock')
                }
                className={[
                  'absolute z-10 flex min-w-[3.4rem] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-xl border px-2 py-2 text-xs font-bold transition-all duration-150 select-none sm:min-w-[4.5rem] sm:px-3 sm:py-2.5 sm:text-sm',
                  isSwapped ? 'pyra-swap-pop' : '',
                  isLockAnim ? 'pyra-lock-bounce' : '',
                  solved ? 'pyra-win-tile' : '',
                  isRoot
                    ? 'cursor-default border-[#ffa500] bg-gradient-to-b from-[#f97316] to-[#d95807] text-white shadow-[0_3px_0_rgba(0,0,0,0.5)]'
                    : isSelected
                      ? 'scale-105 border-[#f97316] bg-[#46133a] text-white shadow-[0_0_0_3px_rgba(249,115,22,0.35),0_4px_12px_rgba(0,0,0,0.45)]'
                      : linkOk
                        ? 'border-[#22c55e]/80 bg-[#12351a] text-[#dcfce7] shadow-[0_3px_0_rgba(0,0,0,0.45)] hover:brightness-110'
                        : isLocked
                          ? 'border-[#ffa500]/75 bg-[#381430] text-[#ffe5b4] shadow-[0_3px_0_rgba(0,0,0,0.45)]'
                          : 'border-[#3a3a3a] bg-[#320b29] text-[#f5eef3] shadow-[0_3px_0_rgba(0,0,0,0.45)] hover:border-[#cfc6cc]/50 hover:bg-[#3f1035] active:translate-y-[-46%]',
                ].join(' ')}
              >
                {isLocked && !isRoot && (
                  <LockIcon className="absolute top-1 right-1 h-2.5 w-2.5 text-[#ffa500]" />
                )}
                <span className={puzzle.category === 'pyrithmeticPlus' ? 'font-mono leading-tight' : 'leading-tight'}>
                  {node?.text}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Win Reveal */}
      {solved && (
        <div className="relative flex flex-col items-center gap-3 rounded-xl border border-[#22c55e]/40 bg-[#122b18]/60 p-4">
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
            onClick={() => void handleShare()}
            className="rounded-xl bg-[#f97316] px-5 py-2 text-sm font-bold text-white shadow-[0_3px_0_rgba(0,0,0,0.45)] transition hover:brightness-110 active:translate-y-0.5"
          >
            {copied ? 'Copied!' : 'Share Result'}
          </button>
        </div>
      )}
    </div>
  )
}
