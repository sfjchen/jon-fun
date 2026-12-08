'use client'
/**
 * Native Pyralinks player: renders the 15-node binary pyramid (Pyraphemes word
 * pyramids and PyrithmeticPlus math pyramids) with swap, lock, undo, and
 * automatic verified score saving on sfjc.dev.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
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

export default function PyralinksPlay({ puzzle, dailyDay }: Props) {
  const [arrangement, setArrangement] = useState<number[]>(() => seededShuffleIndices(puzzle.day))
  const [swaps, setSwaps] = useState<[number, number][]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [locked, setLocked] = useState<Set<number>>(() => new Set([0]))
  const [hovered, setHovered] = useState<number | null>(null)
  const [solved, setSolved] = useState(false)
  const [savedStatus, setSavedStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [copied, setCopied] = useState(false)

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
    (idx: number) => {
      if (solved || idx === 0 || locked.has(idx)) return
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
      if (isPyralinksSolved(puzzle, next)) {
        setSolved(true)
        void submitScore(nextSwaps)
      }
    },
    [arrangement, locked, puzzle, selected, solved, submitScore, swaps],
  )

  const handleToggleLock = useCallback(
    (e: React.MouseEvent, idx: number) => {
      e.preventDefault()
      if (solved || idx === 0) return
      setLocked((prev) => {
        const next = new Set(prev)
        if (next.has(idx)) next.delete(idx)
        else next.add(idx)
        return next
      })
      if (selected === idx) setSelected(null)
    },
    [selected, solved],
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
  }, [arrangement, solved, swaps])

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

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 rounded-2xl border border-white/15 bg-[#21071b] p-4 text-[#f5eef3] shadow-xl sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <span className="rounded-full bg-[#f97316]/20 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-[#f97316]">
            {puzzle.category === 'pyraphemes' ? 'Pyraphemes' : 'Pyrithmetic+'}
          </span>
          <span className="ml-2 text-xs text-[#cfc6cc]">{dailyDay}</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="font-mono text-[#cfc6cc]">
            Moves: <strong className="text-white">{swaps.length}</strong>
          </span>
          <span className="font-mono text-[#cfc6cc]">
            Links: <strong className="text-[#22c55e]">{validLinks.size}/7</strong>
          </span>
          <button
            type="button"
            onClick={handleUndo}
            disabled={solved || swaps.length === 0}
            className="rounded-lg border border-white/15 px-2.5 py-1 text-xs font-medium text-[#f5eef3] hover:bg-white/10 disabled:opacity-40"
          >
            Undo
          </button>
        </div>
      </div>

      <div className="min-h-10 rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-center text-sm text-[#cfc6cc]">
        {solved ? (
          <span className="font-semibold text-[#22c55e]">
            Pyramid complete in {swaps.length} moves!{' '}
            {savedStatus === 'saving'
              ? 'Saving score...'
              : savedStatus === 'saved'
                ? 'Score saved.'
                : savedStatus === 'error'
                  ? 'Could not save score.'
                  : ''}
          </span>
        ) : activeNode?.clue ? (
          <span>
            <strong className="text-[#f97316]">{activeNode.text}</strong> — {activeNode.clue}
          </span>
        ) : puzzle.category === 'pyrithmeticPlus' ? (
          <span>Arrange the 14 numbers so every parent equals its left &amp; right children under its operator.</span>
        ) : (
          <span>Click two tiles to swap them. Right-click a tile to lock it.</span>
        )}
      </div>

      <div className="flex flex-col gap-5 py-2">
        {PYRALINKS_ROWS.map((row, rowIdx) => (
          <div key={rowIdx} className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            {row.map((idx) => {
              const node = puzzle.nodes[arrangement[idx]!]
              const isRoot = idx === 0
              const isSelected = selected === idx
              const isLocked = locked.has(idx)
              const pIdx = idx > 0 ? parentIndex(idx) : -1
              const linkOk =
                (idx < 7 && validLinks.has(idx)) || (pIdx >= 0 && validLinks.has(pIdx))
              const op = idx < 7 ? puzzle.operators?.[idx] : undefined
              const [lChild, rChild] = idx < 7 ? childIndices(idx) : [-1, -1]

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleTileClick(idx)}
                  onContextMenu={(e) => handleToggleLock(e, idx)}
                  onMouseEnter={() => setHovered(idx)}
                  onMouseLeave={() => setHovered(null)}
                  title={
                    isRoot
                      ? 'Root tile (locked)'
                      : node?.clue ?? (op ? `Operator: ${op} (children ${lChild}, ${rChild})` : 'Click to swap, right-click to lock')
                  }
                  className={[
                    'relative flex min-w-[4.25rem] flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-sm font-semibold transition-all duration-150 select-none',
                    isRoot
                      ? 'cursor-default border-[#f97316] bg-[#f97316] text-white shadow-md'
                      : isSelected
                        ? 'scale-105 border-[#f97316] bg-[#3b1231] text-white ring-2 ring-[#f97316]'
                        : linkOk
                          ? 'border-[#22c55e]/70 bg-[#163322] text-[#dcfce7] hover:brightness-110'
                          : isLocked
                            ? 'border-amber-400/60 bg-[#2d1328] text-amber-200'
                            : 'border-white/20 bg-[#2f0d28] text-[#f5eef3] hover:border-white/40 hover:bg-[#3b1231]',
                  ].join(' ')}
                >
                  <span className="leading-tight">{node?.text}</span>
                  {op && (
                    <span className="mt-0.5 text-[10px] font-bold text-[#f97316]">
                      {op}
                    </span>
                  )}
                  {isLocked && !isRoot && (
                    <span className="mt-0.5 text-[10px] text-amber-300">locked</span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      {solved && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="rounded-lg bg-[#f97316] px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
          >
            {copied ? 'Copied!' : 'Share Result'}
          </button>
        </div>
      )}
    </div>
  )
}
