'use client'

/**
 * Perceptle player: five daily perception tests (Count, Track, Angle, Tempo, Split)
 * generated deterministically from the edition seed and variant (normal or Friday).
 * Stores raw errors in localStorage, scores via Gaussian error curves and logs once finished.
 */

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { PerceptlePuzzle } from '@/lib/daily/perceptle'
import {
  PERCEPTLE_COUNT_MAX_LENGTH,
  PERCEPTLE_EVENTS,
  PERCEPTLE_META,
  perceptleGrade,
  perceptleCountGuess,
  perceptleRunKey,
  perceptleShareText,
  replayPerceptle,
  scorePerceptleEvent,
  type PerceptleVariant,
} from '@/lib/perceptle'
import type { PerceptleEventId } from '@/lib/publisher-editions/formats'
import {
  angleError,
  bounceCoord,
  countError,
  normDeg,
  perceptleStimuli,
  splitError,
  tempoError,
  trackError,
} from '@/lib/perceptle-stimuli'
import { logResult } from '@/lib/results'

const STAGE_W = 800
const STAGE_H = 500
const DEG = Math.PI / 180

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function shortestDeltaDeg(deg: number): number {
  return ((deg + 540) % 360) - 180
}

/** Plays a short sine click on a shared Web Audio context (the original's 1000 Hz at gain 0.5) (gameplay audio, so the sitewide mute leaves it on, like the original). */
function playClick(ctx: AudioContext | null, whenSec: number, freq = 1000, gainVal = 0.5) {
  // Stays quiet while the tab is hidden or its window is not focused, like every other sound on the site.
  if (!ctx || document.hidden || !document.hasFocus()) return
  try {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(1e-4, whenSec)
    gain.gain.exponentialRampToValueAtTime(gainVal, whenSec + 0.003)
    gain.gain.exponentialRampToValueAtTime(1e-4, whenSec + 0.03)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(whenSec)
    osc.stop(whenSec + 0.05)
  } catch {}
}

/** Formats YYYY-MM-DD as "Sunday, Nov 29" matching perceptle.net's title subtitle. */
function formatPerceptleDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return day
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** Reads stored raw errors from localStorage. */
function restoreErrors(key: string): number[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (
      Array.isArray(raw) &&
      raw.length <= PERCEPTLE_EVENTS.length &&
      raw.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    ) {
      return raw as number[]
    }
  } catch {}
  return []
}

/** Maps a pointer event on the 800x500 canvas to logical coordinates. */
function toLogical(canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * STAGE_W,
    y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * STAGE_H,
  }
}

/** Renders the 5-axis pentagon radar SVG matching Perceptle's original results chart. */
function PerceptleRadar({ events, scores }: { events: readonly PerceptleEventId[]; scores: readonly number[] }) {
  const pt = (i: number, r: number): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
    return [180 + r * Math.cos(a), 168 + r * Math.sin(a)]
  }
  const poly = (radiusFn: (i: number) => number) =>
    Array.from({ length: 5 }, (_, i) =>
      pt(i, radiusFn(i))
        .map((v) => v.toFixed(1))
        .join(','),
    ).join(' ')

  return (
    <svg
      className="mx-auto block w-full max-w-[340px]"
      viewBox="0 0 360 336"
      role="img"
      aria-label="Per-event score radar"
    >
      {[0.25, 0.5, 0.75, 1].map((frac) => (
        <polygon
          key={frac}
          points={poly(() => 106 * frac)}
          fill="none"
          stroke="rgba(230,237,243,0.16)"
          strokeWidth={1}
        />
      ))}
      {Array.from({ length: 5 }, (_, i) => {
        const [x, y] = pt(i, 106)
        return (
          <line
            key={i}
            x1={180}
            y1={168}
            x2={x.toFixed(1)}
            y2={y.toFixed(1)}
            stroke="rgba(230,237,243,0.16)"
            strokeWidth={1}
          />
        )
      })}
      <polygon
        points={poly((i) => (106 * (scores[i] ?? 0)) / 100)}
        fill="#2ed9ff"
        fillOpacity={0.14}
        stroke="#2ed9ff"
        strokeWidth={2}
      />
      {Array.from({ length: 5 }, (_, i) => {
        const [x, y] = pt(i, (106 * (scores[i] ?? 0)) / 100)
        return <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={3} fill="#2ed9ff" />
      })}
      {events.map((id, i) => {
        const [x, y] = pt(i, 130)
        const dy = i === 0 ? -2 : i === 2 || i === 3 ? 12 : 5
        const meta = PERCEPTLE_META[id]
        return (
          <text
            key={id}
            x={x.toFixed(1)}
            y={(y + dy).toFixed(1)}
            textAnchor="middle"
            fontSize={12}
            fontFamily="ui-monospace, Menlo, monospace"
            fill="rgba(230,237,243,0.55)"
          >
            {meta.emoji} {meta.name}
          </text>
        )
      })}
    </svg>
  )
}

/** Runs one interactive perception event inside the shared 800x500 canvas stage. */
function EventStage({
  eventId,
  eventIndex,
  totalEvents,
  revealedScore,
  seed,
  variant,
  onComplete,
}: {
  eventId: PerceptleEventId
  eventIndex: number
  totalEvents: number
  revealedScore: number | null
  seed: string
  variant: PerceptleVariant
  onComplete: (rawError: number, summary: string) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioRef = useRef<AudioContext | null>(null)
  const onCompleteRef = useRef(onComplete)
  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])
  const [phase, setPhase] = useState<'ready' | 'running' | 'reveal'>('ready')
  const [awaitingCount, setAwaitingCount] = useState(false)
  const [countDraft, setCountDraft] = useState('')
  const [revealNote, setRevealNote] = useState('')
  const countResolveRef = useRef<((val: number) => void) | null>(null)

  // The publisher seeds 1 generator with the date and draws all 5 tests from it in this order.
  const { countStim, trackStim, angleStim, tempoStim, splitStim } = useMemo(() => {
    const st = perceptleStimuli(seed, variant)
    return { countStim: st.count, trackStim: st.track, angleStim: st.angle, tempoStim: st.tempo, splitStim: st.split }
  }, [seed, variant])

  const instruction = useMemo(() => {
    const friday = variant === 'friday'
    if (eventId === 'count') {
      return friday
        ? 'Moving dots flash for 2.6 seconds. Estimate how many there were.'
        : 'Dots flash for 2 seconds. Estimate how many there were.'
    }
    if (eventId === 'predict') {
      return friday
        ? 'Watch the ricocheting ball. When it disappears, click where it will land.'
        : 'Watch the ball. When it disappears, click where it will land.'
    }
    if (eventId === 'level') {
      return friday
        ? `Drag the handle to ${angleStim.targetAngle}° counterclockwise (past one full turn) and release.`
        : `Drag the handle to ${angleStim.targetAngle}° counterclockwise from horizontal and release.`
    }
    if (eventId === 'tempo') {
      return friday
        ? 'Tap along for 4 loud beats, then keep the pulse on 8 silent off-beats in between.'
        : 'Tap along for 4 clicks, then keep tapping for 8 silent beats.'
    }
    return friday
      ? `Mark ${splitStim.label} from the ${splitStim.fromLeft ? 'left' : 'right'} end (beyond the line). Release to lock.`
      : `Mark ${splitStim.label} from the ${splitStim.fromLeft ? 'left' : 'right'} end. Release to lock.`
  }, [eventId, variant, angleStim.targetAngle, splitStim])

  // Draws the idle stage preview whenever ready.
  useEffect(() => {
    if (phase !== 'ready') return
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = STAGE_W
    canvas.height = STAGE_H
    const g = canvas.getContext('2d')
    if (!g) return
    g.fillStyle = '#0C1014'
    g.fillRect(0, 0, STAGE_W, STAGE_H)
    g.fillStyle = '#E6EDF3'
    g.font = '600 26px system-ui, sans-serif'
    g.textAlign = 'center'
    g.fillText(`${PERCEPTLE_META[eventId].emoji} ${PERCEPTLE_META[eventId].name}`, STAGE_W / 2, STAGE_H / 2 - 12)
    g.fillStyle = 'rgba(230,237,243,0.6)'
    g.font = '15px system-ui, sans-serif'
    g.fillText('Press Begin to start this test', STAGE_W / 2, STAGE_H / 2 + 22)
  }, [phase, eventId])

  // Runs the active test loop when phase switches to 'running'.
  useEffect(() => {
    if (phase !== 'running') return
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = STAGE_W
    canvas.height = STAGE_H
    const g = canvas.getContext('2d')
    if (!g) return

    let cancelled = false
    let raf = 0
    const cleanups: Array<() => void> = []

    const clearStage = () => {
      g.fillStyle = '#0C1014'
      g.fillRect(0, 0, STAGE_W, STAGE_H)
    }

    const finish = (rawError: number, summary: string) => {
      if (cancelled) return
      setAwaitingCount(false)
      setRevealNote(summary)
      setPhase('reveal')
      onCompleteRef.current(rawError, summary)
    }

    if (eventId === 'count') {
      ;(async () => {
        for (const label of ['3', '2', '1']) {
          if (cancelled) return
          clearStage()
          g.fillStyle = '#E6EDF3'
          g.font = '600 96px ui-monospace, monospace'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.fillText(label, STAGE_W / 2, STAGE_H / 2)
          await new Promise((r) => setTimeout(r, 650))
        }
        const t0 = performance.now()
        while (!cancelled) {
          const dt = performance.now() - t0
          if (dt >= countStim.durationMs) break
          clearStage()
          g.fillStyle = '#E6EDF3'
          for (let i = 0; i < countStim.dots.length; i++) {
            const d = countStim.dots[i]!
            const v = countStim.vel[i]!
            const x = variant === 'friday' ? bounceCoord(d.x + (v.x * dt) / 1000, 55, 745) : d.x
            const y = variant === 'friday' ? bounceCoord(d.y + (v.y * dt) / 1000, 55, 445) : d.y
            g.beginPath()
            g.arc(x, y, 5, 0, Math.PI * 2)
            g.fill()
          }
          await new Promise((r) => {
            raf = requestAnimationFrame(r)
          })
        }
        if (cancelled) return
        clearStage()
        setAwaitingCount(true)
        const guess = await new Promise<number>((resolve) => {
          countResolveRef.current = resolve
        })
        const err = countError(guess, countStim.n)
        clearStage()
        g.fillStyle = 'rgba(230,237,243,0.28)'
        for (const d of countStim.dots) {
          g.beginPath()
          g.arc(d.x, d.y, 5, 0, Math.PI * 2)
          g.fill()
        }
        g.fillStyle = '#4BD88A'
        g.font = '700 84px ui-monospace, monospace'
        g.textAlign = 'center'
        g.fillText(String(countStim.n), STAGE_W / 2, STAGE_H / 2)
        g.fillStyle = '#2ED9FF'
        g.font = '500 22px ui-monospace, monospace'
        g.fillText(`you said ${guess}`, STAGE_W / 2, STAGE_H / 2 + 54)
        finish(err, `${countStim.n} dots · you guessed ${guess}`)
      })()
    } else if (eventId === 'predict') {
      const groundY = 450
      const hideAtMs = 0.45 * trackStim.T * 1000
      const t0 = performance.now()

      const drawGround = () => {
        g.strokeStyle = 'rgba(230,237,243,0.5)'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(30, groundY)
        g.lineTo(770, groundY)
        g.stroke()
        if (variant === 'friday') {
          g.strokeStyle = 'rgba(230,237,243,0.35)'
          for (const wx of [24, 776]) {
            g.beginPath()
            g.moveTo(wx, 18)
            g.lineTo(wx, groundY)
            g.stroke()
          }
        }
      }

      const onDown = (e: PointerEvent) => {
        const elapsed = performance.now() - t0
        if (elapsed < hideAtMs + 80) return
        const clickX = clamp(toLogical(canvas, e).x, 0, STAGE_W)
        const err = trackError(clickX, trackStim.landingX)
        cancelAnimationFrame(raf)
        canvas.removeEventListener('pointerdown', onDown)

        clearStage()
        drawGround()
        g.save()
        g.strokeStyle = 'rgba(230,237,243,0.5)'
        g.setLineDash([3, 7])
        g.lineWidth = 2
        g.beginPath()
        const steps = variant === 'friday' ? 240 : 60
        for (let i = 0; i <= steps; i++) {
          const sec = (i / steps) * trackStim.T
          const rawX = trackStim.x0 + trackStim.vx * sec
          const x = variant === 'friday' ? bounceCoord(rawX, 24, 776) : rawX
          const y = groundY - (trackStim.vy * sec - 0.5 * trackStim.g * sec * sec)
          if (i === 0) g.moveTo(x, y)
          else g.lineTo(x, y)
        }
        g.stroke()
        g.restore()
        g.fillStyle = '#4BD88A'
        g.beginPath()
        g.arc(trackStim.landingX, groundY, 6, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = '#2ED9FF'
        g.beginPath()
        g.arc(clickX, groundY, 6, 0, Math.PI * 2)
        g.fill()
        finish(err, `${Math.round(err)} px from landing spot`)
      }
      canvas.addEventListener('pointerdown', onDown)
      cleanups.push(() => canvas.removeEventListener('pointerdown', onDown))

      const tick = () => {
        if (cancelled) return
        const elapsed = performance.now() - t0
        clearStage()
        drawGround()
        const alpha = elapsed < hideAtMs ? 1 : Math.max(0, 1 - (elapsed - hideAtMs) / 80)
        if (alpha > 0) {
          const sec = Math.min(elapsed / 1000, trackStim.T)
          const rawX = trackStim.x0 + trackStim.vx * sec
          const x = variant === 'friday' ? bounceCoord(rawX, 24, 776) : rawX
          const y = groundY - (trackStim.vy * sec - 0.5 * trackStim.g * sec * sec)
          g.save()
          g.globalAlpha = alpha
          g.fillStyle = '#E6EDF3'
          g.beginPath()
          g.arc(x, y, 7, 0, Math.PI * 2)
          g.fill()
          g.restore()
        } else {
          g.fillStyle = 'rgba(230,237,243,0.75)'
          g.font = '16px ui-monospace, monospace'
          g.textAlign = 'center'
          g.fillText('Click where it lands', STAGE_W / 2, 60)
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    } else if (eventId === 'level') {
      const cx = 400
      const cy = 250
      const radius = 185
      let angle = 0
      let prevPointer = 0
      let dragging = false
      const friday = variant === 'friday'

      const draw = (showTruth: boolean) => {
        clearStage()
        const frameRad = angleStim.frameAngle * DEG
        g.save()
        g.strokeStyle = 'rgba(230,237,243,0.12)'
        g.lineWidth = 1.5
        for (const off of angleStim.stripeOffsets) {
          const mx = cx - Math.sin(frameRad) * off
          const my = cy + Math.cos(frameRad) * off
          g.beginPath()
          g.moveTo(mx - Math.cos(frameRad) * 600, my - Math.sin(frameRad) * 600)
          g.lineTo(mx + Math.cos(frameRad) * 600, my + Math.sin(frameRad) * 600)
          g.stroke()
        }
        g.translate(cx, cy)
        g.rotate(frameRad)
        g.strokeRect(-225, -225, 450, 450)
        g.restore()

        g.save()
        g.strokeStyle = 'rgba(230,237,243,0.55)'
        g.setLineDash([6, 6])
        g.lineWidth = 1.5
        g.beginPath()
        g.moveTo(cx, cy)
        g.lineTo(cx + 230, cy)
        g.stroke()
        g.restore()

        const drawRay = (deg: number, color: string, width: number) => {
          g.save()
          g.strokeStyle = color
          g.lineWidth = width
          g.lineCap = 'round'
          g.beginPath()
          g.moveTo(cx, cy)
          g.lineTo(cx + Math.cos(deg * DEG) * radius, cy - Math.sin(deg * DEG) * radius)
          g.stroke()
          g.restore()
        }

        const displayAngle = friday ? angle : normDeg(angle)
        if (showTruth) drawRay(angleStim.targetAngle, '#4BD88A', 2.5)
        drawRay(displayAngle, '#2ED9FF', 4)
        const hx = cx + Math.cos(displayAngle * DEG) * radius
        const hy = cy - Math.sin(displayAngle * DEG) * radius
        g.fillStyle = '#0C1014'
        g.strokeStyle = '#2ED9FF'
        g.lineWidth = 3
        g.beginPath()
        g.arc(hx, hy, 10, 0, Math.PI * 2)
        g.fill()
        g.stroke()

        g.fillStyle = '#E6EDF3'
        g.font = '18px ui-monospace, monospace'
        g.textAlign = 'center'
        g.fillText(`Match ${angleStim.targetAngle}° counterclockwise`, cx, 42)
      }

      const pointerDeg = (p: { x: number; y: number }) => normDeg(Math.atan2(-(p.y - cy), p.x - cx) / DEG)
      const onDown = (e: PointerEvent) => {
        if (dragging) return
        const pt = toLogical(canvas, e)
        const displayAngle = friday ? angle : normDeg(angle)
        const hx = cx + Math.cos(displayAngle * DEG) * radius
        const hy = cy - Math.sin(displayAngle * DEG) * radius
        if (Math.hypot(pt.x - hx, pt.y - hy) > 60) return
        dragging = true
        prevPointer = pointerDeg(pt)
        canvas.setPointerCapture(e.pointerId)
      }
      const onMove = (e: PointerEvent) => {
        if (!dragging) return
        const pt = toLogical(canvas, e)
        const next = pointerDeg(pt)
        angle += shortestDeltaDeg(next - prevPointer)
        prevPointer = next
        draw(false)
      }
      const onUp = () => {
        if (!dragging) return
        dragging = false
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
        const finalDeg = friday ? angle : normDeg(angle)
        const diff = angleError(finalDeg, angleStim.targetAngle, friday)
        draw(true)
        finish(diff, `${diff.toFixed(1)}° off target (${angleStim.targetAngle}°)`)
      }
      canvas.addEventListener('pointerdown', onDown)
      canvas.addEventListener('pointermove', onMove)
      canvas.addEventListener('pointerup', onUp)
      canvas.addEventListener('pointercancel', onUp)
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('pointercancel', onUp)
      })
      draw(false)
    } else if (eventId === 'tempo') {
      const guidedCount = 4
      const silentCount = 8
      const friday = variant === 'friday'
      const offsetBeats = friday ? 0.5 : 1
      const T = tempoStim.T
      const startMs = performance.now() + 900
      const beatTimes: number[] = []
      const guidedTaps: number[] = []
      const silentTaps: number[] = []
      let nextBeatMs = startMs
      let nextOffMs = startMs + T / 2
      let guidedDone = false
      let cutoffMs = Infinity

      const endTempo = () => {
        canvas.removeEventListener('pointerdown', onTap)
        window.removeEventListener('keydown', onKey)
        cancelAnimationFrame(raf)
        const { rawErr, drift, jitter } = tempoError(beatTimes, guidedTaps, silentTaps, T, offsetBeats)
        clearStage()
        g.fillStyle = '#4BD88A'
        g.font = '700 32px ui-monospace, monospace'
        g.textAlign = 'center'
        g.fillText(`${Math.round(rawErr)} ms avg error`, STAGE_W / 2, 230)
        g.fillStyle = 'rgba(230,237,243,0.65)'
        g.font = '16px system-ui, sans-serif'
        g.fillText(
          `${tempoStim.bpm} BPM · drift ${Math.round(drift)} ms · jitter ${Math.round(jitter)} ms`,
          STAGE_W / 2,
          270,
        )
        finish(rawErr, `${Math.round(rawErr)} ms error (${tempoStim.bpm} BPM)`)
      }

      const recordTap = () => {
        const now = performance.now()
        if (now < cutoffMs) {
          if (!beatTimes.some((b) => Math.abs(now - b) <= T / 3)) return
          guidedTaps.push(now)
          if (!guidedDone && guidedTaps.length >= guidedCount) {
            guidedDone = true
            cutoffMs = beatTimes[beatTimes.length - 1]! + (friday ? T / 4 : T / 2)
          }
          return
        }
        silentTaps.push(now)
        if (silentTaps.length >= silentCount) endTempo()
      }

      const onTap = () => recordTap()
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Space' && !e.repeat) {
          e.preventDefault()
          recordTap()
        }
      }
      canvas.addEventListener('pointerdown', onTap)
      window.addEventListener('keydown', onKey)
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', onTap)
        window.removeEventListener('keydown', onKey)
      })

      const tick = () => {
        if (cancelled) return
        const now = performance.now()
        while (!guidedDone && nextBeatMs - now < 400) {
          beatTimes.push(nextBeatMs)
          const ctx = audioRef.current
          if (ctx) playClick(ctx, ctx.currentTime + (nextBeatMs - now) / 1000)
          nextBeatMs += T
        }
        while (friday && !guidedDone && nextOffMs - now < 120) {
          if (nextOffMs > now) {
            const ctx = audioRef.current
            if (ctx) playClick(ctx, ctx.currentTime + (nextOffMs - now) / 1000, 660, 0.22)
          }
          nextOffMs += T
        }

        clearStage()
        const lastBeat = beatTimes.filter((b) => b <= now).pop()
        const beatPulse = lastBeat !== undefined && now < cutoffMs ? Math.max(0, 1 - (now - lastBeat) / 180) : 0
        g.strokeStyle = beatPulse > 0.15 ? '#2ED9FF' : now < cutoffMs ? '#E6EDF3' : 'rgba(230,237,243,0.2)'
        g.lineWidth = 3 + beatPulse * 4
        g.beginPath()
        g.arc(400, 220, 64 + beatPulse * 10, 0, Math.PI * 2)
        g.stroke()

        for (let i = 0; i < guidedCount; i++) {
          const x = 400 - ((guidedCount - 1) * 28) / 2 + i * 28
          g.beginPath()
          g.arc(x, 320, 6, 0, Math.PI * 2)
          if (i < guidedTaps.length) {
            g.fillStyle = '#2ED9FF'
            g.fill()
          } else {
            g.strokeStyle = 'rgba(230,237,243,0.35)'
            g.lineWidth = 2
            g.stroke()
          }
        }
        g.fillStyle = '#E6EDF3'
        g.font = '16px ui-monospace, monospace'
        g.textAlign = 'center'
        g.fillText(
          now < cutoffMs
            ? now < startMs
              ? 'Get ready…'
              : `Tap or press Space with the beat (${tempoStim.bpm} BPM)`
            : `${silentCount - silentTaps.length} silent taps left`,
          400,
          375,
        )
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    } else if (eventId === 'split') {
      const y = 250
      const lo = variant === 'friday' ? 40 : splitStim.x1
      const hi = variant === 'friday' ? 760 : splitStim.x2
      const span = splitStim.x2 - splitStim.x1
      let markX: number | null = null
      let dragPointer: number | null = null

      const draw = (showTruth: boolean) => {
        clearStage()
        g.strokeStyle = '#E6EDF3'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(splitStim.x1, y)
        g.lineTo(splitStim.x2, y)
        g.stroke()
        for (const endX of [splitStim.x1, splitStim.x2]) {
          g.beginPath()
          g.moveTo(endX, y - 9)
          g.lineTo(endX, y + 9)
          g.stroke()
        }
        g.fillStyle = 'rgba(230,237,243,0.7)'
        g.font = '22px ui-monospace, monospace'
        g.textAlign = 'center'
        g.fillText(`${splitStim.label} from the ${splitStim.fromLeft ? 'left' : 'right'} end`, 400, 130)

        if (markX !== null) {
          const anchor = splitStim.fromLeft ? splitStim.x1 : splitStim.x2
          g.fillStyle = 'rgba(46,217,255,0.45)'
          g.fillRect(Math.min(anchor, markX), y - 5, Math.abs(markX - anchor), 10)
          g.strokeStyle = '#2ED9FF'
          g.lineWidth = 2.5
          g.beginPath()
          g.moveTo(markX, y - 16)
          g.lineTo(markX, y + 16)
          g.stroke()
        }
        if (showTruth) {
          g.strokeStyle = '#4BD88A'
          g.lineWidth = 3
          g.beginPath()
          g.moveTo(splitStim.targetX, y - 22)
          g.lineTo(splitStim.targetX, y + 22)
          g.stroke()
        }
      }

      const onDown = (e: PointerEvent) => {
        if (dragPointer !== null) return
        dragPointer = e.pointerId
        canvas.setPointerCapture(e.pointerId)
        markX = clamp(toLogical(canvas, e).x, lo, hi)
        draw(false)
      }
      const onMove = (e: PointerEvent) => {
        if (dragPointer !== null && e.pointerId !== dragPointer) return
        markX = clamp(toLogical(canvas, e).x, lo, hi)
        draw(false)
      }
      const onUp = (e: PointerEvent) => {
        if (dragPointer !== e.pointerId) return
        dragPointer = null
        const finalX = clamp(toLogical(canvas, e).x, lo, hi)
        markX = finalX
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('pointercancel', onCancel)
        const err = splitError(finalX, splitStim.targetX, span)
        draw(true)
        finish(err, `${(err * 100).toFixed(1)}% off the mark`)
      }
      const onCancel = (e: PointerEvent) => {
        if (dragPointer === e.pointerId) dragPointer = null
      }
      canvas.addEventListener('pointerdown', onDown)
      canvas.addEventListener('pointermove', onMove)
      canvas.addEventListener('pointerup', onUp)
      canvas.addEventListener('pointercancel', onCancel)
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('pointercancel', onCancel)
      })
      draw(false)
    }

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      cleanups.forEach((fn) => fn())
    }
  }, [phase, eventId, variant, countStim, trackStim, angleStim, tempoStim, splitStim])

  function startTest() {
    if (typeof AudioContext !== 'undefined' && !audioRef.current) {
      try {
        audioRef.current = new AudioContext()
        void audioRef.current.resume()
      } catch {}
    }
    setPhase('running')
  }

  return (
    <div className="space-y-3">
      <div className="relative min-h-[260px] overflow-hidden border border-[rgba(230,237,243,0.16)] bg-[#0c1014] sm:min-h-0">
        <canvas
          ref={canvasRef}
          className="block aspect-[8/5] w-full touch-none select-none"
          aria-label={`${PERCEPTLE_META[eventId].name} perception test stage`}
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-3">
          {phase === 'ready' && (
            <div className="pointer-events-auto flex max-w-md flex-col items-center gap-3 bg-[#0c1014] px-4 py-5 text-center sm:gap-4 sm:py-6">
              <div className="font-mono text-xs tracking-[0.35em] text-[rgba(230,237,243,0.55)]">
                EVENT {eventIndex + 1} OF {totalEvents}
              </div>
              <div className="font-mono text-2xl font-bold text-[#e6edf3] sm:text-[28px]">
                {PERCEPTLE_META[eventId].emoji} {PERCEPTLE_META[eventId].name}
              </div>
              <p className="text-sm leading-relaxed text-[#e6edf3] sm:text-base">{instruction}</p>
              <button
                type="button"
                onClick={startTest}
                className="min-h-12 min-w-[130px] cursor-pointer border border-[#2ed9ff] bg-[#2ed9ff] px-7 py-2.5 font-mono text-base font-bold tracking-[0.08em] text-[#05242d] transition hover:brightness-110"
              >
                Begin {PERCEPTLE_META[eventId].name}
              </button>
            </div>
          )}

          {awaitingCount && eventId === 'count' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const parsed = perceptleCountGuess(countDraft)
                if (parsed === null) {
                  setCountDraft('')
                  return
                }
                countResolveRef.current?.(parsed)
                countResolveRef.current = null
                setCountDraft('')
              }}
              className="pointer-events-auto flex flex-col items-center gap-3 border border-[rgba(230,237,243,0.16)] bg-[#0c1014]/95 px-7 py-5"
            >
              <label
                htmlFor="perceptle-count-in"
                className="font-mono text-sm tracking-[0.12em] text-[rgba(230,237,243,0.55)]"
              >
                How many dots?
              </label>
              <input
                id="perceptle-count-in"
                type="text"
                inputMode="numeric"
                maxLength={PERCEPTLE_COUNT_MAX_LENGTH}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={countDraft}
                onChange={(e) => setCountDraft(e.target.value)}
                placeholder="Dot count"
                className="w-36 border-0 border-b-2 border-[#2ed9ff] bg-transparent px-1 pb-1.5 text-center font-mono text-[34px] text-[#2ed9ff] outline-none"
              />
              <button
                type="submit"
                className="min-h-12 min-w-[130px] cursor-pointer border border-[#2ed9ff] bg-[#2ed9ff] px-7 py-2 font-mono text-base font-bold tracking-[0.08em] text-[#05242d] transition hover:brightness-110"
              >
                Submit
              </button>
            </form>
          )}

          {phase === 'reveal' && revealNote && (
            <div className="absolute top-2.5 left-1/2 max-w-[calc(100%-16px)] -translate-x-1/2 border border-[rgba(230,237,243,0.16)] bg-[#11161c] px-3.5 py-2 text-center font-mono text-xs text-[rgba(230,237,243,0.55)] sm:text-sm">
              {revealedScore !== null && <b className="text-base font-bold text-[#2ed9ff]">{revealedScore}</b>}
              {revealedScore !== null ? ` pts · ${revealNote}` : revealNote}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** Reads the stored per-test result lines, kept beside the raw errors so the final screen survives a reload. */
function restoreSummaries(key: string): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key + ':notes') ?? '[]')
    if (Array.isArray(raw) && raw.every((v) => typeof v === 'string')) return raw as string[]
  } catch {}
  return []
}

/** Plays Perceptle's five daily perception tests and logs the finished score. */
export default function PerceptlePlay({ puzzle, dailyDay }: { puzzle: PerceptlePuzzle; dailyDay: string }) {
  const key = perceptleRunKey(dailyDay)
  const [errors, setErrors] = useState<number[]>(() => restoreErrors(key))
  const [summaries, setSummaries] = useState<string[]>([])
  const [pendingReveal, setPendingReveal] = useState<number | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function sync() {
      setErrors(restoreErrors(key))
      setSummaries(restoreSummaries(key))
      setPendingReveal(null)
    }
    sync()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])

  const activeIndex = pendingReveal !== null ? pendingReveal : errors.length
  const playing = activeIndex < puzzle.events.length
  const activeEvent = playing ? puzzle.events[activeIndex]! : null
  const scores = errors.map((err, i) => scorePerceptleEvent(puzzle.events[i]!, err, puzzle.variant))
  const finished = errors.length === puzzle.events.length ? replayPerceptle(puzzle, errors) : null
  const finalReplay = finished && typeof finished !== 'string' ? finished : null

  /** Records one test's raw error and shows its reveal. */
  function handleEventComplete(rawError: number, summary: string) {
    if (pendingReveal !== null || errors.length >= puzzle.events.length) return
    const round = errors.length
    const next = [...errors, rawError]
    setErrors(next)
    const notes = [...summaries]
    notes[round] = summary
    setSummaries(notes)
    try {
      localStorage.setItem(key + ':notes', JSON.stringify(notes))
    } catch {}
    setPendingReveal(round)
    // A reload during the last reveal can resume that test. Only results after the reveal are final.
    if (next.length === puzzle.events.length) return
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  /** Advances from the reveal and commits the daily score after the last test. */
  function advanceReveal() {
    if (pendingReveal === null) return
    setPendingReveal(null)
    if (!finalReplay) return
    logResult('perceptle', finalReplay.total, PERCEPTLE_EVENTS.length, dailyDay, {
      moves: errors,
      n: PERCEPTLE_EVENTS.length,
      max: 100,
      solved: finalReplay.grade === 'S',
      sourceDate: puzzle.date,
      puzzleId: String(puzzle.editionId),
    })
    try {
      localStorage.setItem(key, JSON.stringify(errors))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  const card = 'border border-[rgba(230,237,243,0.16)] bg-[#0c1014] text-[#e6edf3] p-4 sm:p-5'
  const button =
    'min-h-12 min-w-[130px] cursor-pointer border border-[#2ed9ff] bg-[#2ed9ff] px-7 py-2.5 font-mono text-base font-bold tracking-[0.08em] text-[#05242d] transition hover:brightness-110'
  const share = finalReplay ? perceptleShareText(puzzle, finalReplay.scores) : ''

  return (
    <section className="mx-auto w-full max-w-[880px] space-y-3" data-testid="perceptle-play">
      <div className="relative flex items-center justify-center py-1.5 font-mono">
        <p className="text-sm font-bold tracking-[0.25em] text-[#e6edf3] uppercase sm:text-base">
          PERCEPTLE{' '}
          <span className="font-normal tracking-[0.1em] text-[rgba(230,237,243,0.55)]">
            #{puzzle.editionId}
            {puzzle.variant === 'friday' ? ' · 🃏' : ''}
          </span>
        </p>
        <div className="absolute right-0 flex items-center gap-2">
          <span
            className="font-mono text-xs text-[rgba(230,237,243,0.55)] tabular-nums"
            data-testid={playing ? undefined : 'perceptle-result'}
          >
            {finalReplay ? `${finalReplay.grade} (${finalReplay.total})` : `${scores.length}/${puzzle.events.length}`}
          </span>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play Perceptle"
            className="tap-pad relative flex h-7 w-7 cursor-pointer items-center justify-center border border-[rgba(230,237,243,0.16)] text-xs font-bold text-[rgba(230,237,243,0.55)] hover:border-[#2ed9ff] hover:text-[#2ed9ff]"
          >
            ?
          </button>
        </div>
      </div>

      {playing && activeIndex === 0 && pendingReveal === null && (
        <div className="flex flex-col items-center gap-2.5 py-2 text-center">
          <h2 className="font-mono text-3xl font-bold tracking-[0.28em] text-[#e6edf3] sm:text-4xl">PERCEPTLE</h2>
          <p className="font-mono text-xs tracking-[0.14em] text-[rgba(230,237,243,0.55)]">
            #{puzzle.editionId} · {formatPerceptleDate(puzzle.date)}
          </p>
          <div className="flex items-center gap-4 py-1 text-xl" aria-hidden="true">
            {PERCEPTLE_EVENTS.map((id) => (
              <span key={id}>{PERCEPTLE_META[id].emoji}</span>
            ))}
          </div>
          <p className="max-w-sm text-sm leading-snug text-[#e6edf3]">
            Five tiny tests of perceptual instinct. Two minutes. One score.
          </p>
        </div>
      )}

      {playing && activeEvent && (
        <div className="space-y-3 text-[#e6edf3]">
          <EventStage
            key={`${activeIndex}-${activeEvent}`}
            eventId={activeEvent}
            eventIndex={activeIndex}
            totalEvents={puzzle.events.length}
            revealedScore={pendingReveal !== null ? (scores[activeIndex] ?? null) : null}
            seed={puzzle.seed}
            variant={puzzle.variant}
            onComplete={handleEventComplete}
          />
          {pendingReveal !== null && (
            <div className="flex flex-col items-center gap-2.5 border border-[rgba(230,237,243,0.16)] bg-[#11161c] p-3.5">
              <p className="font-mono text-base font-bold text-[#2ed9ff] tabular-nums">
                {PERCEPTLE_META[activeEvent].emoji} {PERCEPTLE_META[activeEvent].name}: {scores[activeIndex]}/100
              </p>
              <div className="h-1.5 w-48 overflow-hidden bg-[rgba(230,237,243,0.16)]">
                <div
                  className="h-full bg-[#2ed9ff] transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${scores[activeIndex] ?? 0}%` }}
                />
              </div>
              <button type="button" className={button} data-hotkey="Enter Space" onClick={advanceReveal}>
                {activeIndex + 1 < puzzle.events.length ? 'Next test' : 'See grade'}
              </button>
            </div>
          )}
        </div>
      )}

      {!playing && finalReplay && (
        <div className={`${card} flex flex-col items-center gap-3 text-center`}>
          <p className="font-mono text-xs tracking-[0.35em] text-[rgba(230,237,243,0.55)] uppercase">
            PERCEPTLE #{puzzle.editionId}
            {puzzle.variant === 'friday' ? ' 🃏' : ''}
          </p>
          <div className="flex items-baseline gap-4 font-mono">
            <span className="text-6xl leading-none font-bold tabular-nums sm:text-[72px]">{finalReplay.total}</span>
            <span className="text-4xl font-bold text-[#2ed9ff] sm:text-[44px]">{finalReplay.grade}</span>
          </div>
          <PerceptleRadar events={puzzle.events} scores={finalReplay.scores} />
          <ol className="flex w-full max-w-[480px] flex-col gap-1.5 font-mono text-sm">
            {puzzle.events.map((id, i) => {
              const s = finalReplay.scores[i] ?? 0
              const g = perceptleGrade(s)
              const summary = summaries[i] ?? ''
              return (
                <li
                  key={id}
                  className="grid grid-cols-[28px_minmax(0,1fr)_44px_22px] items-center gap-2 border border-[rgba(230,237,243,0.16)] px-3 py-2 text-left sm:grid-cols-[28px_76px_1fr_44px_22px]"
                >
                  <span aria-hidden="true">{PERCEPTLE_META[id].emoji}</span>
                  <span className="font-semibold text-[#e6edf3]">{PERCEPTLE_META[id].name}</span>
                  <span className="col-span-3 col-start-2 row-start-2 text-xs text-[rgba(230,237,243,0.55)] sm:col-span-1 sm:col-start-3 sm:row-start-1">
                    {summary}
                  </span>
                  <span className="text-right text-base font-bold text-[#2ed9ff] tabular-nums">{s}</span>
                  <span className="text-center text-[rgba(230,237,243,0.55)]">{g}</span>
                </li>
              )
            })}
          </ol>
          <p className="font-mono text-xs text-[rgba(230,237,243,0.55)]">
            <SavedNote />
          </p>
          <button
            type="button"
            className={button}
            data-hotkey="s"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setCopiedFlash(true)
                setNotice('Copied')
                setTimeout(() => setCopiedFlash(false), 1200)
              } catch {
                setNotice(share)
              }
            }}
          >
            {copiedFlash ? 'Copied' : 'Share result'}
          </button>
        </div>
      )}

      {playing && scores.length > 0 && (
        <ol className={`${card} grid grid-cols-5 gap-2 text-center font-mono text-sm`}>
          {puzzle.events.map((id, i) => {
            const s = scores[i]
            return (
              <li key={id} className="border border-[rgba(230,237,243,0.16)] bg-[#11161c] p-2">
                <div aria-hidden="true">{PERCEPTLE_META[id].emoji}</div>
                <div className="text-xs text-[rgba(230,237,243,0.55)]">{PERCEPTLE_META[id].name}</div>
                <div className="font-bold text-[#2ed9ff] tabular-nums">{s !== undefined ? s : '—'}</div>
              </li>
            )
          })}
        </ol>
      )}

      {playing && activeIndex === 0 && pendingReveal === null && (
        <div className="flex flex-col items-center gap-3 pt-1">
          <div className="flex w-full max-w-xs flex-col gap-2.5 sm:max-w-md sm:flex-row sm:justify-center">
            <Link
              href="/games/perceptle/archive"
              className="flex min-h-11 flex-1 items-center justify-center border border-[rgba(230,237,243,0.3)] bg-transparent px-5 py-2 font-mono text-sm tracking-[0.06em] text-[#e6edf3] transition hover:border-[#2ed9ff] hover:text-[#2ed9ff]"
            >
              Archive
            </Link>
            <Link
              href="/games/perceptle/archive"
              className="flex min-h-11 flex-1 items-center justify-center border border-[rgba(230,237,243,0.3)] bg-transparent px-5 py-2 font-mono text-sm tracking-[0.06em] text-[#e6edf3] transition hover:border-[#2ed9ff] hover:text-[#2ed9ff]"
            >
              Keep playing
            </Link>
          </div>
          <div className="flex items-center gap-6 pt-1 text-xs text-[rgba(230,237,243,0.55)]">
            <button type="button" onClick={() => setHelpOpen(true)} className="cursor-pointer hover:text-[#2ed9ff]">
              Help
            </button>
            <Link href="/games/perceptle/archive" className="hover:text-[#2ed9ff]">
              Past editions
            </Link>
          </div>
        </div>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play Perceptle"
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto border border-[rgba(230,237,243,0.16)] bg-[#11161c] p-5 text-[#e6edf3] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-lg font-bold tracking-[0.08em] uppercase">How to Play Perceptle</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="cursor-pointer border border-[rgba(230,237,243,0.16)] px-2.5 py-1 font-mono text-sm font-semibold text-[rgba(230,237,243,0.55)] hover:border-[#2ed9ff] hover:text-[#2ed9ff]"
              >
                ✕
              </button>
            </div>
            <p className="text-sm text-[#e6edf3]">
              Complete five daily perception tests: <b>Count</b>, <b>Track</b>, <b>Angle</b>, <b>Tempo</b>, and{' '}
              <b>Split</b>.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-[rgba(230,237,243,0.7)]">
              <li>Each test scores 0–100 on a Gaussian curve; the five scores average to your daily total.</li>
              <li>Grades: S (95+), A (85+), B (70+), C (55+), D (40+), F (&lt;40).</li>
              <li>
                <b>Friday mode</b> adds moving dots, ricocheting balls, angles past 360°, offbeat timing, and fractions
                beyond the line.
              </li>
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
