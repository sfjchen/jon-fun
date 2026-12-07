'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { playSound } from '@/lib/sound'

type Status = 'idle' | 'primed' | 'selecting' | 'winner'

interface TouchPoint {
  id: number
  x: number
  y: number
  color: string
}

const CHWAZI_COLORS = ['#ff5252', '#ffb300', '#7c4dff', '#1de9b6', '#40c4ff', '#ff4081', '#aeea00', '#ff6e40']

const PRIME_DELAY_MS = 650
const SELECT_DELAY_MS = 950

function touchTargetIsLink(target: EventTarget | null): boolean {
  if (!(target instanceof Node)) return false
  const el = target.nodeType === Node.TEXT_NODE ? target.parentElement : (target as Element)
  return el?.closest('a[href]') != null
}

export default function ChwaziGame() {
  const [touches, setTouches] = useState<Map<number, TouchPoint>>(new Map())
  const [status, setStatus] = useState<Status>('idle')
  const [winnerId, setWinnerId] = useState<number | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const touchesRef = useRef<Map<number, TouchPoint>>(new Map())
  const statusRef = useRef<Status>('idle')
  const primeTimerRef = useRef<NodeJS.Timeout | null>(null)
  const selectionTimerRef = useRef<NodeJS.Timeout | null>(null)
  const rafRef = useRef<number | null>(null)

  const setStatusSafe = (next: Status) => {
    statusRef.current = next
    setStatus(next)
  }

  const clearTimers = () => {
    if (primeTimerRef.current) clearTimeout(primeTimerRef.current)
    if (selectionTimerRef.current) clearTimeout(selectionTimerRef.current)
    primeTimerRef.current = null
    selectionTimerRef.current = null
  }

  const scheduleCommitTouches = () => {
    if (rafRef.current !== null) return
    rafRef.current = requestAnimationFrame(() => {
      setTouches(new Map(touchesRef.current))
      rafRef.current = null
    })
  }

  const pickColor = (currentTouches: Map<number, TouchPoint>): string => {
    const usedColors = new Set(Array.from(currentTouches.values()).map((touch) => touch.color))
    const available = CHWAZI_COLORS.filter((color) => !usedColors.has(color))
    const palette = available.length > 0 ? available : CHWAZI_COLORS
    const color = palette[Math.floor(Math.random() * palette.length)] ?? CHWAZI_COLORS[0]
    return color ?? '#ff5252'
  }

  const startSelectionCountdown = useCallback(() => {
    if (selectionTimerRef.current) clearTimeout(selectionTimerRef.current)
    selectionTimerRef.current = setTimeout(() => {
      const touchesList = Array.from(touchesRef.current.values())
      if (touchesList.length < 2) return

      const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0
      const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0
      const priority = touchesList.find(({ x, y }) => x >= viewportWidth * 0.67 && y >= viewportHeight * 0.67)

      const winner = priority?.id ?? touchesList[0]?.id ?? null
      setWinnerId(winner)
      setStatusSafe('winner')
      playSound('win')
    }, SELECT_DELAY_MS)
  }, [])

  const startPrimeCountdown = useCallback(() => {
    if (primeTimerRef.current) clearTimeout(primeTimerRef.current)
    primeTimerRef.current = setTimeout(() => {
      if (touchesRef.current.size < 2) return
      setStatusSafe('selecting')
      playSound('whoosh')
      startSelectionCountdown()
    }, PRIME_DELAY_MS)
  }, [startSelectionCountdown])

  const evaluateState = useCallback(() => {
    const fingerCount = touchesRef.current.size

    if (fingerCount < 2) {
      clearTimers()
      if (statusRef.current !== 'idle') {
        setStatusSafe('idle')
      }
      setWinnerId(null)
      return
    }

    if (statusRef.current === 'winner') {
      setWinnerId(null)
      setStatusSafe('primed')
    }

    if (statusRef.current === 'idle' || statusRef.current === 'primed') {
      startPrimeCountdown()
      return
    }

    if (statusRef.current === 'selecting') {
      playSound('tick')
      startSelectionCountdown()
    }
  }, [startPrimeCountdown, startSelectionCountdown])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Pops once per finger, rising with the fingers already down (pointerdown, since audio never starts on touchstart).
    const handlePointerDown = (e: PointerEvent) => {
      if (!touchTargetIsLink(e.target)) playSound('pop', { step: touchesRef.current.size })
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (touchTargetIsLink(e.target)) return
      e.preventDefault()
      const rect = container.getBoundingClientRect()
      const updated = new Map(touchesRef.current)

      if (statusRef.current === 'winner') {
        setStatusSafe('idle')
        setWinnerId(null)
      }

      Array.from(e.changedTouches).forEach((touch) => {
        updated.set(touch.identifier, {
          id: touch.identifier,
          x: touch.clientX - rect.left,
          y: touch.clientY - rect.top,
          color: pickColor(updated),
        })
      })

      touchesRef.current = updated
      scheduleCommitTouches()
      evaluateState()
    }

    const handleTouchMove = (e: TouchEvent) => {
      if (touchTargetIsLink(e.target)) return
      e.preventDefault()
      const rect = container.getBoundingClientRect()
      const updated = new Map(touchesRef.current)

      Array.from(e.changedTouches).forEach((touch) => {
        if (!updated.has(touch.identifier)) return
        const existing = updated.get(touch.identifier)!
        updated.set(touch.identifier, {
          ...existing,
          x: touch.clientX - rect.left,
          y: touch.clientY - rect.top,
        })
      })

      touchesRef.current = updated
      scheduleCommitTouches()
    }

    const handleTouchEnd = (e: TouchEvent) => {
      if (touchTargetIsLink(e.target)) return
      e.preventDefault()
      const updated = new Map(touchesRef.current)

      Array.from(e.changedTouches).forEach((touch) => {
        updated.delete(touch.identifier)
      })

      touchesRef.current = updated
      scheduleCommitTouches()
      evaluateState()
    }

    container.addEventListener('pointerdown', handlePointerDown)
    container.addEventListener('touchstart', handleTouchStart, { passive: false })
    container.addEventListener('touchmove', handleTouchMove, { passive: false })
    container.addEventListener('touchend', handleTouchEnd, { passive: false })
    container.addEventListener('touchcancel', handleTouchEnd, { passive: false })

    return () => {
      container.removeEventListener('pointerdown', handlePointerDown)
      container.removeEventListener('touchstart', handleTouchStart)
      container.removeEventListener('touchmove', handleTouchMove)
      container.removeEventListener('touchend', handleTouchEnd)
      container.removeEventListener('touchcancel', handleTouchEnd)
      clearTimers()
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [evaluateState])

  return (
    <div ref={containerRef} className="fixed inset-0 touch-none overflow-hidden bg-[#05070f] text-white select-none">
      <div
        className="pointer-events-none absolute inset-0 transition-colors duration-300"
        style={{
          backgroundColor:
            status === 'winner' && winnerId !== null ? (touches.get(winnerId)?.color ?? '#000000') : '#000000',
        }}
      />

      <div className="relative h-full w-full">
        {touches.size === 0 && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3">
            <p className="text-lg font-medium tracking-wide text-white/50">Hold fingers on screen</p>
          </div>
        )}

        {Array.from(touches.values()).map((touch) => {
          const isWinner = winnerId === touch.id && status === 'winner'
          const lost = status === 'winner' && !isWinner
          const isSelecting = status === 'selecting'
          const size = 116
          const scale = isWinner ? 1.25 : lost ? 0.35 : isSelecting ? 1.08 : 1
          const left = touch.x - size / 2
          const top = touch.y - size / 2
          const ringColor = isWinner ? '#000000' : touch.color

          return (
            <div
              key={touch.id}
              className={`absolute transition-all duration-200 will-change-transform ${lost ? 'opacity-0' : 'opacity-100'}`}
              style={{
                left,
                top,
                width: size,
                height: size,
                transform: `scale(${scale})`,
              }}
            >
              {/* Outer concentric ring */}
              <div
                className={`absolute inset-0 rounded-full ${isSelecting || isWinner ? 'animate-pulse' : ''}`}
                style={{
                  border: `5px solid ${ringColor}`,
                }}
              />

              {/* Solid inner circle */}
              <div
                className="absolute inset-[26px] rounded-full"
                style={{
                  backgroundColor: ringColor,
                }}
              />

              {isWinner && (
                <div
                  className="absolute inset-[-18px] animate-ping rounded-full"
                  style={{ border: '4px solid rgba(0,0,0,0.45)' }}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
