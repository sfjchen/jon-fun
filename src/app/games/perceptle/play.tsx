'use client'

/**
 * Perceptle player: five daily perception tests (Count, Track, Angle, Tempo, Split)
 * generated deterministically from the edition seed and variant (normal or Friday).
 * Matches perceptle.growagardenonline.com (perceptle.net) in flow, dark #0c1014 palette,
 * canvas rendering, reveal overlays, radar chart, and results screen.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { PerceptlePuzzle } from '@/lib/daily/perceptle'
import {
  PERCEPTLE_EVENTS,
  PERCEPTLE_META,
  perceptleGrade,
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
  type SplitStimulus,
} from '@/lib/perceptle-stimuli'
import { logResult } from '@/lib/results'
import './perceptle.css'

const STAGE_W = 800
const STAGE_H = 500
const DEG = Math.PI / 180
const MONO = "ui-monospace, 'SF Mono', 'Cascadia Mono', 'JetBrains Mono', Menlo, Consolas, monospace"
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"

const COL = {
  bg: '#0C1014',
  ink: '#E6EDF3',
  inkDim: 'rgba(230,237,243,0.55)',
  faint: 'rgba(230,237,243,0.16)',
  ghost: 'rgba(230,237,243,0.08)',
  signal: '#2ED9FF',
  truth: '#4BD88A',
} as const

type TextStyle = {
  size?: number
  weight?: number
  font?: 'mono' | 'sans'
  color?: string
  align?: CanvasTextAlign
  baseline?: CanvasTextBaseline
  alpha?: number
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function shortestDeltaDeg(deg: number): number {
  return ((deg + 540) % 360) - 180
}

/** Formats a YYYY-MM-DD date in UTC as "Tuesday, Dec 1", optionally shifted by offsetDays. */
function formatEditionDate(iso: string, offsetDays = 0): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays))
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

/** Draws text on the logical 800x500 canvas using Perceptle's mono/sans defaults. */
function drawText(g: CanvasRenderingContext2D, text: string, x: number, y: number, opts: TextStyle = {}) {
  g.save()
  g.font = `${opts.weight ?? 500} ${opts.size ?? 16}px ${opts.font === 'sans' ? SANS : MONO}`
  g.fillStyle = opts.color ?? COL.ink
  g.textAlign = opts.align ?? 'left'
  g.textBaseline = opts.baseline ?? 'alphabetic'
  if (opts.alpha !== undefined) g.globalAlpha = opts.alpha
  g.fillText(text, x, y)
  g.restore()
}

/** Draws a straight line segment between two logical coordinates. */
function drawLine(
  g: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 2,
) {
  g.save()
  g.strokeStyle = color
  g.lineWidth = width
  g.beginPath()
  g.moveTo(x1, y1)
  g.lineTo(x2, y2)
  g.stroke()
  g.restore()
}

/** Draws a centered vertical tick mark. */
function drawTick(g: CanvasRenderingContext2D, x: number, y: number, height: number, color: string, width = 2) {
  drawLine(g, x, y - height / 2, x, y + height / 2, color, width)
}

/** Draws a horizontal measurement bracket with a centered distance label. */
function drawBracket(g: CanvasRenderingContext2D, x1: number, x2: number, y: number, label: string, color: string) {
  const lo = Math.min(x1, x2)
  const hi = Math.max(x1, x2)
  g.save()
  g.strokeStyle = color
  g.lineWidth = 1.5
  g.beginPath()
  g.moveTo(lo, y - 7)
  g.lineTo(lo, y)
  g.lineTo(hi, y)
  g.lineTo(hi, y - 7)
  g.stroke()
  g.restore()
  drawText(g, label, (lo + hi) / 2, y + 17, { size: 15, color, align: 'center' })
}

/** Formats multi-turn angles in turns + degrees for Friday mode. */
function formatTurns(deg: number): string {
  const sign = deg < 0 ? '-' : ''
  const abs = Math.abs(deg)
  const turns = Math.floor(abs / 360)
  const rem = abs - turns * 360
  return turns === 0 ? `${sign}${rem.toFixed(0)}°` : `${sign}${turns} turn${turns === 1 ? '' : 's'} + ${rem.toFixed(0)}°`
}

/** Formats Angle reveal feedback matching perceptle.net's feedback module. */
function formatAngleFeedback(actual: number, target: number, variant: PerceptleVariant, error: number): string {
  if (error < 1e-8) return 'Exact angle'
  if (error < 0.1) return 'Less than 0.1° from target'
  const delta = variant === 'friday' ? actual - target : (((actual - target + 540) % 360) + 360) % 360 - 180
  if (variant !== 'friday' && Math.abs(delta) === 180) return '180.0° from target (opposite direction)'
  return variant === 'friday'
    ? `${error.toFixed(1)}° ${delta < 0 ? 'short of' : 'past'} the full target`
    : `${error.toFixed(1)}° ${delta < 0 ? 'clockwise' : 'counterclockwise'} of target`
}

/** Computes detailed Tempo drift, jitter, and whole-beat slip for display. */
function measureTempoDetail(
  beats: readonly number[],
  guided: readonly number[],
  silent: readonly number[],
  T: number,
  offsetBeats: number,
) {
  const { rawErr, drift, jitter } = tempoError(beats, guided, silent, T, offsetBeats)
  const lastBeat = beats[beats.length - 1] ?? 0
  let anchor = lastBeat
  if (guided.length > 0) {
    const offsets = guided.map((tap) => {
      let best = Infinity
      for (const b of beats) {
        if (Math.abs(tap - b) < Math.abs(best)) best = tap - b
      }
      return best
    })
    anchor = lastBeat + offsets.reduce((s, v) => s + v, 0) / offsets.length
  }
  const diffs = silent.map((tap, i) => tap - (anchor + (i + offsetBeats) * T))
  const rawMean = diffs.reduce((s, v) => s + v, 0) / diffs.length
  const slip = Math.round(rawMean / T)
  const adj = diffs.map((d) => d - slip * T)
  const mean = rawMean - slip * T
  return { rawErr, drift, jitter, mean, slip, adj }
}

/** Formats Tempo chip feedback matching perceptle.net's feedback module. */
function formatTempoFeedback(mean: number, jitter: number, slip: number): string {
  const reference = slip ? 'relative to the nearest beat' : 'on average'
  const offset =
    Math.abs(mean) < 0.001
      ? slip
        ? 'Aligned with the nearest beat'
        : 'Aligned on average'
      : Math.abs(mean) < 0.5
        ? 'Under 1 ms offset within the beat'
        : `${Math.round(Math.abs(mean))} ms ${mean < 0 ? 'early' : 'late'} ${reference}`
  const shift = slip ? ` · ${Math.abs(slip)}-beat overall shift ${slip < 0 ? 'early' : 'late'}` : ''
  return `${offset} · variation ${Math.round(jitter)} ms${shift}`
}

/** Parses Split stimulus fraction or percent numerator and denominator from its label. */
function parseSplitParts(stim: SplitStimulus): { mode: 'percent' | 'fraction'; num: number; den: number } {
  if (stim.label.endsWith('%')) {
    return { mode: 'percent', num: Number.parseInt(stim.label, 10) || 50, den: 100 }
  }
  const [n, d] = stim.label.split('/').map(Number)
  return { mode: 'fraction', num: n || 1, den: d || 2 }
}

/** Plays a short sine click on a shared Web Audio context. */
function playClick(ctx: AudioContext | null, whenSec: number, freq = 1000, gainVal = 0.5) {
  if (!ctx) return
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

/** Reads stored human summary strings for completed rounds from localStorage. */
function restoreSummaries(key: string): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(`${key}:summaries`) ?? '[]')
    if (Array.isArray(raw) && raw.every((v) => typeof v === 'string')) return raw as string[]
  } catch {}
  return []
}

/** Maps a pointer event on the canvas to logical 800x500 coordinates. */
function toLogical(canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * STAGE_W,
    y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * STAGE_H,
  }
}

/** Renders the 5-axis pentagon radar SVG matching Perceptle's original results chart. */
function PerceptleRadar({
  events,
  scores,
}: {
  events: readonly PerceptleEventId[]
  scores: readonly number[]
}) {
  const pt = (i: number, r: number): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
    return [180 + r * Math.cos(a), 168 + r * Math.sin(a)]
  }
  const poly = (radiusFn: (i: number) => number) =>
    Array.from({ length: 5 }, (_, i) => pt(i, radiusFn(i)).map((v) => v.toFixed(1)).join(',')).join(' ')

  return (
    <svg className="block h-auto w-full" viewBox="0 0 360 336" role="img" aria-label="Per-event score radar">
      {[0.25, 0.5, 0.75, 1].map((frac) => (
        <polygon key={frac} points={poly(() => 106 * frac)} fill="none" stroke={COL.faint} strokeWidth={1} />
      ))}
      {Array.from({ length: 5 }, (_, i) => {
        const [x, y] = pt(i, 106)
        return (
          <line key={i} x1={180} y1={168} x2={x.toFixed(1)} y2={y.toFixed(1)} stroke={COL.faint} strokeWidth={1} />
        )
      })}
      <polygon
        points={poly((i) => (106 * (scores[i] ?? 0)) / 100)}
        fill={COL.signal}
        fillOpacity={0.14}
        stroke={COL.signal}
        strokeWidth={2}
      />
      {Array.from({ length: 5 }, (_, i) => {
        const [x, y] = pt(i, (106 * (scores[i] ?? 0)) / 100)
        return <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={3} fill={COL.signal} />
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
            fill={COL.inkDim}
          >
            {meta.emoji} {meta.name}
          </text>
        )
      })}
    </svg>
  )
}

/** Returns the publisher's exact event instruction copy. */
function eventInstruction(
  eventId: PerceptleEventId,
  variant: PerceptleVariant,
  targetAngle: number,
  splitStim: SplitStimulus,
): string {
  const friday = variant === 'friday'
  const side = splitStim.fromLeft ? 'left' : 'right'
  if (eventId === 'count') {
    return friday
      ? 'The dots will not hold still today. Track them for 2.6 seconds. How many were there?'
      : 'Dots will flash for two seconds. How many were there?'
  }
  if (eventId === 'predict') {
    return friday
      ? 'Watch the ball. Gravity is weak today and the side walls are live: it will ricochet. When it disappears, click where it will land.'
      : 'Watch the ball. When it disappears, click where it will land.'
  }
  if (eventId === 'level') {
    return friday
      ? `Drag the handle to exactly ${targetAngle}° counterclockwise from the dashed horizontal. Yes, that is past a full turn: keep winding, and watch the spiral to know how far you have gone. Releasing locks it in.`
      : `Drag the handle to swing the line to exactly ${targetAngle}° counterclockwise from the dashed horizontal. Releasing locks it in.`
  }
  if (eventId === 'tempo') {
    return friday
      ? 'Tap along with the loud clicks. After 4 on-beat taps it stops. Then keep the pulse going on the quiet ticks in between: 8 off-beats, landing squarely in the gaps.'
      : 'Tap along with the beat. After 4 on-beat taps it stops. Keep tapping, 8 more beats.'
  }
  return friday
    ? `Mark the exact point ${splitStim.label} of the way from the ${side} end. That is more than the whole line, so keep going off the end of it. Releasing locks it in.`
    : `Mark the exact point ${splitStim.label} of the way from the ${side} end. Releasing locks it in.`
}

/** Runs one interactive perception event inside the 8:5 canvas stage. */
function EventStage({
  eventId,
  eventIndex,
  totalEvents,
  seed,
  variant,
  onRecord,
  onAdvance,
}: {
  eventId: PerceptleEventId
  eventIndex: number
  totalEvents: number
  seed: string
  variant: PerceptleVariant
  onRecord: (rawError: number, summary: string) => number
  onAdvance: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioRef = useRef<AudioContext | null>(null)
  const onRecordRef = useRef(onRecord)
  const onAdvanceRef = useRef(onAdvance)
  useEffect(() => {
    onRecordRef.current = onRecord
    onAdvanceRef.current = onAdvance
  }, [onRecord, onAdvance])

  const [phase, setPhase] = useState<'ready' | 'running' | 'reveal'>('ready')
  const [awaitingCount, setAwaitingCount] = useState(false)
  const [countDraft, setCountDraft] = useState('')
  const [chip, setChip] = useState<{ score: number; human: string } | null>(null)
  const countResolveRef = useRef<((val: number) => void) | null>(null)

  // All 5 stimuli derive from 1 generator seeded with the plain date in the publisher's order.
  const { countStim, trackStim, angleStim, tempoStim, splitStim } = useMemo(() => {
    const st = perceptleStimuli(seed, variant)
    return { countStim: st.count, trackStim: st.track, angleStim: st.angle, tempoStim: st.tempo, splitStim: st.split }
  }, [seed, variant])

  const instruction = useMemo(
    () => eventInstruction(eventId, variant, angleStim.targetAngle, splitStim),
    [eventId, variant, angleStim.targetAngle, splitStim],
  )

  useEffect(() => {
    if (phase !== 'running') return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx2d = canvas.getContext('2d')
    if (!ctx2d) return

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const dpr = window.devicePixelRatio || 1
      const w = Math.round(rect.width * dpr)
      const h = Math.round(rect.height * dpr)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      ctx2d.setTransform(w / STAGE_W, 0, 0, h / STAGE_H, 0, 0)
    }
    syncCanvasSize()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null
    observer?.observe(canvas)

    let cancelled = false
    let raf = 0
    const cleanups: Array<() => void> = []
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const clearStage = () => {
      ctx2d.save()
      ctx2d.setTransform(1, 0, 0, 1, 0, 0)
      ctx2d.clearRect(0, 0, canvas.width, canvas.height)
      ctx2d.restore()
      syncCanvasSize()
    }

    const waitMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, reduced ? Math.min(ms, 450) : ms))

    const showReveal = async (rawError: number, human: string, holdMs: number) => {
      if (cancelled) return
      setAwaitingCount(false)
      const pts = onRecordRef.current(rawError, human)
      setChip({ score: pts, human })
      setPhase('reveal')
      await waitMs(holdMs + 1000)
      if (!cancelled) onAdvanceRef.current()
    }

    if (eventId === 'count') {
      ;(async () => {
        if (!reduced) {
          for (const label of ['3', '2', '1']) {
            const start = performance.now()
            while (!cancelled) {
              const dt = performance.now() - start
              if (dt >= 650) break
              clearStage()
              const alpha = Math.max(0.3, 1 - (dt / 650) * 0.7)
              drawText(ctx2d, label, STAGE_W / 2, STAGE_H / 2, {
                size: 120,
                weight: 600,
                align: 'center',
                baseline: 'middle',
                alpha,
              })
              await new Promise((r) => {
                raf = requestAnimationFrame(r)
              })
            }
          }
        }
        const t0 = performance.now()
        while (!cancelled) {
          const dt = performance.now() - t0
          if (dt >= countStim.durationMs) break
          clearStage()
          ctx2d.fillStyle = COL.ink
          for (let i = 0; i < countStim.dots.length; i++) {
            const d = countStim.dots[i]!
            const v = countStim.vel[i]!
            const x = variant === 'friday' ? bounceCoord(d.x + (v.x * dt) / 1000, 55, 745) : d.x
            const y = variant === 'friday' ? bounceCoord(d.y + (v.y * dt) / 1000, 55, 445) : d.y
            ctx2d.beginPath()
            ctx2d.arc(x, y, 5, 0, Math.PI * 2)
            ctx2d.fill()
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
        if (cancelled) return
        const err = countError(guess, countStim.n)
        const diff = Math.abs(guess - countStim.n)
        const human = diff === 0 ? 'exactly right' : `off by ${diff} dot${diff === 1 ? '' : 's'}`
        clearStage()
        ctx2d.save()
        ctx2d.globalAlpha = 0.3
        ctx2d.fillStyle = COL.ink
        const endSec = countStim.durationMs / 1000
        for (let i = 0; i < countStim.dots.length; i++) {
          const d = countStim.dots[i]!
          const v = countStim.vel[i]!
          const x = variant === 'friday' ? bounceCoord(d.x + v.x * endSec, 55, 745) : d.x
          const y = variant === 'friday' ? bounceCoord(d.y + v.y * endSec, 55, 445) : d.y
          ctx2d.beginPath()
          ctx2d.arc(x, y, 5, 0, Math.PI * 2)
          ctx2d.fill()
        }
        ctx2d.restore()
        drawText(ctx2d, String(countStim.n), 400, 235, {
          size: 110,
          weight: 600,
          color: COL.truth,
          align: 'center',
          baseline: 'middle',
        })
        drawText(ctx2d, `you said ${guess}`, 400, 322, { size: 24, color: COL.signal, align: 'center' })
        await showReveal(err, human, 1800)
      })()
    } else if (eventId === 'predict') {
      const groundY = 450
      const hideAtMs = 0.45 * trackStim.T * 1000
      const t0 = performance.now()

      const drawGround = () => {
        drawLine(ctx2d, 0, groundY, STAGE_W, groundY, COL.faint, 1)
        drawLine(ctx2d, 30, groundY, 770, groundY, COL.inkDim, 2)
        drawTick(ctx2d, trackStim.x0, groundY, 14, COL.faint, 2)
        if (variant === 'friday') {
          for (const wx of [24, 776]) drawLine(ctx2d, wx, 18, wx, groundY, COL.inkDim, 2)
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
        ctx2d.save()
        ctx2d.strokeStyle = COL.inkDim
        ctx2d.setLineDash([2, 8])
        ctx2d.lineCap = 'round'
        ctx2d.lineWidth = 2
        ctx2d.beginPath()
        const steps = variant === 'friday' ? 240 : 60
        for (let i = 0; i <= steps; i++) {
          const sec = (i / steps) * trackStim.T
          const rawX = trackStim.x0 + trackStim.vx * sec
          const x = variant === 'friday' ? bounceCoord(rawX, 24, 776) : rawX
          const y = groundY - (trackStim.vy * sec - 0.5 * trackStim.g * sec * sec)
          if (i === 0) ctx2d.moveTo(x, y)
          else ctx2d.lineTo(x, y)
        }
        ctx2d.stroke()
        ctx2d.restore()

        ctx2d.fillStyle = COL.truth
        ctx2d.beginPath()
        ctx2d.arc(trackStim.landingX, groundY, 5, 0, Math.PI * 2)
        ctx2d.fill()
        drawLine(ctx2d, trackStim.landingX, groundY - 22, trackStim.landingX, groundY - 8, COL.truth, 2)

        ctx2d.fillStyle = COL.signal
        ctx2d.beginPath()
        ctx2d.arc(clickX, groundY, 5, 0, Math.PI * 2)
        ctx2d.fill()
        drawLine(ctx2d, clickX, groundY - 22, clickX, groundY - 8, COL.signal, 2)

        drawBracket(ctx2d, clickX, trackStim.landingX, groundY + 30, `${Math.round(err)} px`, COL.ink)
        if (variant === 'friday') {
          drawText(ctx2d, `${trackStim.bounces} ricochet${trackStim.bounces === 1 ? '' : 's'}`, 34, 42, {
            size: 15,
            color: COL.inkDim,
          })
        }
        void showReveal(err, `${Math.round(err)} px from the landing spot`, 1800)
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
          ctx2d.save()
          ctx2d.globalAlpha = alpha
          ctx2d.fillStyle = COL.ink
          ctx2d.beginPath()
          ctx2d.arc(x, y, 7, 0, Math.PI * 2)
          ctx2d.fill()
          ctx2d.restore()
        } else {
          drawText(ctx2d, 'Click where it lands', 400, 60, { size: 16, color: COL.inkDim, align: 'center' })
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    } else if (eventId === 'level') {
      const cx = 400
      const cy = 250
      const radius = 185
      const refLen = 230
      let angle = 0
      let prevPointer = 0
      let dragging = false
      let movedOnce = false
      let locked = false
      const friday = variant === 'friday'

      const drawSpiral = (deg: number, r0: number, color: string, alpha: number, width: number) => {
        if (deg <= 0) return
        const steps = clamp(Math.round(deg / 3), 24, 1500)
        ctx2d.save()
        ctx2d.globalAlpha = alpha
        ctx2d.strokeStyle = color
        ctx2d.lineWidth = width
        ctx2d.beginPath()
        for (let i = 0; i <= steps; i++) {
          const a = (deg * i) / steps
          const r = r0 + 20 * (a / 360)
          const px = cx + Math.cos(a * DEG) * r
          const py = cy - Math.sin(a * DEG) * r
          if (i === 0) ctx2d.moveTo(px, py)
          else ctx2d.lineTo(px, py)
        }
        ctx2d.stroke()
        ctx2d.restore()
      }

      const drawArc = (deg: number, r: number, color: string, alpha: number) => {
        if (deg < 1) return
        ctx2d.save()
        ctx2d.globalAlpha = alpha
        ctx2d.strokeStyle = color
        ctx2d.lineWidth = 1.5
        ctx2d.beginPath()
        ctx2d.arc(cx, cy, r, 0, -deg * DEG, true)
        ctx2d.stroke()
        ctx2d.restore()
      }

      const drawRay = (deg: number, color: string, width: number) => {
        ctx2d.save()
        ctx2d.strokeStyle = color
        ctx2d.lineWidth = width
        ctx2d.lineCap = 'round'
        ctx2d.beginPath()
        ctx2d.moveTo(cx, cy)
        ctx2d.lineTo(cx + Math.cos(deg * DEG) * radius, cy - Math.sin(deg * DEG) * radius)
        ctx2d.stroke()
        ctx2d.restore()
      }

      const drawCcwArrow = () => {
        const r = radius + 28
        const end = 38 * DEG
        ctx2d.save()
        ctx2d.strokeStyle = COL.inkDim
        ctx2d.lineWidth = 2
        ctx2d.beginPath()
        ctx2d.arc(cx, cy, r, -6 * DEG, -end, true)
        ctx2d.stroke()
        const ax = cx + Math.cos(end) * r
        const ay = cy - Math.sin(end) * r
        const tx = -Math.sin(end)
        const ty = -Math.cos(end)
        ctx2d.fillStyle = COL.inkDim
        ctx2d.beginPath()
        ctx2d.moveTo(ax + tx * 9, ay + ty * 9)
        ctx2d.lineTo(ax - tx * 3 - ty * 5, ay - ty * 3 + tx * 5)
        ctx2d.lineTo(ax - tx * 3 + ty * 5, ay - ty * 3 - tx * 5)
        ctx2d.closePath()
        ctx2d.fill()
        ctx2d.restore()
      }

      const drawScene = (curDeg: number, frameAlpha: number, showTruth: boolean) => {
        clearStage()
        const frameRad = angleStim.frameAngle * DEG
        if (frameAlpha > 0) {
          ctx2d.save()
          ctx2d.globalAlpha = frameAlpha
          ctx2d.strokeStyle = COL.ghost
          ctx2d.lineWidth = 1.5
          for (const off of angleStim.stripeOffsets) {
            const mx = cx - Math.sin(frameRad) * off
            const my = cy + Math.cos(frameRad) * off
            ctx2d.beginPath()
            ctx2d.moveTo(mx - Math.cos(frameRad) * 600, my - Math.sin(frameRad) * 600)
            ctx2d.lineTo(mx + Math.cos(frameRad) * 600, my + Math.sin(frameRad) * 600)
            ctx2d.stroke()
          }
          ctx2d.strokeStyle = COL.faint
          ctx2d.translate(cx, cy)
          ctx2d.rotate(frameRad)
          ctx2d.strokeRect(-225, -225, 450, 450)
          ctx2d.restore()
        }

        ctx2d.save()
        ctx2d.strokeStyle = COL.inkDim
        ctx2d.setLineDash([6, 6])
        ctx2d.lineWidth = 1.5
        ctx2d.beginPath()
        ctx2d.moveTo(cx, cy)
        ctx2d.lineTo(cx + refLen, cy)
        ctx2d.stroke()
        ctx2d.restore()
        drawText(ctx2d, 'horizontal', cx + refLen + 8, cy + 4, { size: 11, color: COL.inkDim })

        if (showTruth) {
          if (friday) {
            drawSpiral(angleStim.targetAngle, 46, COL.truth, 0.9, 2)
            const endR = 46 + 20 * (angleStim.targetAngle / 360) + 18
            const lx = cx + Math.cos(angleStim.targetAngle * DEG) * endR
            const ly = cy - Math.sin(angleStim.targetAngle * DEG) * endR
            drawText(ctx2d, `${angleStim.targetAngle}°`, lx, ly + 4, { size: 14, color: COL.truth, align: 'center' })
          } else {
            drawArc(angleStim.targetAngle, 60, COL.truth, 0.9)
            const mid = (-angleStim.targetAngle / 2) * DEG
            drawText(ctx2d, `${angleStim.targetAngle}°`, cx + Math.cos(mid) * 84, cy + Math.sin(mid) * 84 + 4, {
              size: 14,
              color: COL.truth,
              align: 'center',
            })
          }
          drawRay(angleStim.targetAngle, COL.truth, 2)
        }

        if (friday) drawSpiral(curDeg, 34, COL.signal, 0.85, 2.5)
        else drawArc(curDeg, 42, COL.signal, 0.8)
        drawRay(curDeg, COL.signal, 4)

        ctx2d.fillStyle = COL.inkDim
        ctx2d.beginPath()
        ctx2d.arc(cx, cy, 2.5, 0, Math.PI * 2)
        ctx2d.fill()
      }

      const drawActive = (hovering: boolean) => {
        const curDeg = friday ? angle : normDeg(angle)
        drawScene(curDeg, 1, false)
        if (!movedOnce) drawCcwArrow()
        const hx = cx + Math.cos(curDeg * DEG) * radius
        const hy = cy - Math.sin(curDeg * DEG) * radius
        ctx2d.save()
        ctx2d.fillStyle = COL.bg
        ctx2d.strokeStyle = COL.signal
        ctx2d.lineWidth = dragging || hovering ? 3 : 2
        ctx2d.beginPath()
        ctx2d.arc(hx, hy, 9, 0, Math.PI * 2)
        ctx2d.fill()
        ctx2d.stroke()
        ctx2d.restore()
        drawText(ctx2d, `match ${angleStim.targetAngle}° counterclockwise`, 400, 44, { size: 20, align: 'center' })
        drawText(ctx2d, 'drag the handle, release to lock', 400, 68, { size: 13, color: COL.inkDim, align: 'center' })
      }

      const pointerDeg = (p: { x: number; y: number }) => normDeg(Math.atan2(-(p.y - cy), p.x - cx) / DEG)
      const nearHandle = (p: { x: number; y: number }) => {
        const curDeg = friday ? angle : normDeg(angle)
        const hx = cx + Math.cos(curDeg * DEG) * radius
        const hy = cy - Math.sin(curDeg * DEG) * radius
        return Math.hypot(p.x - hx, p.y - hy) <= 60
      }

      const onDown = (e: PointerEvent) => {
        if (locked || dragging) return
        const pt = toLogical(canvas, e)
        if (!nearHandle(pt)) return
        dragging = true
        movedOnce = true
        prevPointer = pointerDeg(pt)
        canvas.setPointerCapture(e.pointerId)
        canvas.style.cursor = 'grabbing'
        drawActive(true)
      }
      const onMove = (e: PointerEvent) => {
        if (locked) return
        const pt = toLogical(canvas, e)
        if (dragging) {
          const next = pointerDeg(pt)
          angle += shortestDeltaDeg(next - prevPointer)
          prevPointer = next
          drawActive(true)
        } else {
          const over = nearHandle(pt)
          canvas.style.cursor = over ? 'grab' : ''
          drawActive(over)
        }
      }
      const onUp = () => {
        if (locked || !dragging) return
        dragging = false
        locked = true
        canvas.style.cursor = ''
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('pointercancel', onUp)
        const finalDeg = friday ? angle : normDeg(angle)
        const diff = angleError(finalDeg, angleStim.targetAngle, friday)
        const human = formatAngleFeedback(finalDeg, angleStim.targetAngle, variant, diff)

        ;(async () => {
          const fadeMs = reduced ? 0 : 600
          const startFade = performance.now()
          while (!cancelled) {
            const alpha = fadeMs === 0 ? 0 : Math.max(0, 1 - (performance.now() - startFade) / fadeMs)
            drawScene(finalDeg, alpha, true)
            if (friday) {
              drawText(
                ctx2d,
                `target ${angleStim.targetAngle}° counterclockwise · ${formatTurns(angleStim.targetAngle)}`,
                400,
                452,
                { size: 18, color: COL.truth, align: 'center' },
              )
              drawText(ctx2d, `you wound ${formatTurns(finalDeg)}`, 400, 478, {
                size: 15,
                color: COL.signal,
                align: 'center',
              })
            } else {
              drawText(ctx2d, `target ${angleStim.targetAngle}° counterclockwise`, 400, 472, {
                size: 18,
                color: COL.truth,
                align: 'center',
              })
            }
            drawText(
              ctx2d,
              `${diff.toFixed(1)}°`,
              clamp(cx + Math.cos(finalDeg * DEG) * (radius + 30), 40, 760),
              clamp(cy - Math.sin(finalDeg * DEG) * (radius + 30), 62, 452),
              { size: 20, color: COL.signal, align: 'center' },
            )
            if (alpha === 0) break
            await new Promise((r) => {
              raf = requestAnimationFrame(r)
            })
          }
          await showReveal(diff, human, 1600)
        })()
      }
      canvas.addEventListener('pointerdown', onDown)
      canvas.addEventListener('pointermove', onMove)
      canvas.addEventListener('pointerup', onUp)
      canvas.addEventListener('pointercancel', onUp)
      cleanups.push(() => {
        canvas.style.cursor = ''
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('pointercancel', onUp)
      })
      drawActive(false)
    } else if (eventId === 'tempo') {
      const guidedCount = 4
      const silentCount = 8
      const friday = variant === 'friday'
      const offsetBeats = friday ? 0.5 : 1
      const T = tempoStim.T
      const startMs = performance.now() + 900
      const beatTimes: number[] = []
      const offTimes: number[] = []
      const guidedTaps: number[] = []
      const silentTaps: number[] = []
      let nextBeatMs = startMs
      let nextOffMs = startMs + T / 2
      let guidedDone = false
      let cutoffMs = Infinity
      let lastTapMs = -Infinity
      let locked = false

      const endTempo = () => {
        if (locked) return
        locked = true
        canvas.removeEventListener('pointerdown', onTap)
        window.removeEventListener('keydown', onKey)
        cancelAnimationFrame(raf)
        const d = measureTempoDetail(beatTimes, guidedTaps, silentTaps, T, offsetBeats)
        const human = formatTempoFeedback(d.mean, d.jitter, d.slip)

        clearStage()
        const tlY = 235
        const startX = 130
        const stepX = 540 / 7
        drawLine(ctx2d, 90, tlY, 710, tlY, COL.faint, 1)
        drawText(ctx2d, 'early', 84, tlY - 30, { size: 12, color: COL.inkDim, align: 'right' })
        drawText(ctx2d, 'late', 84, tlY + 36, { size: 12, color: COL.inkDim, align: 'right' })
        if (friday) {
          for (let i = 0; i <= d.adj.length; i++) drawTick(ctx2d, startX + (i - 0.5) * stepX, tlY, 10, COL.faint, 2)
          drawText(ctx2d, 'off-beats', 84, tlY + 4, { size: 12, color: COL.inkDim, align: 'right' })
        }
        for (let i = 0; i < d.adj.length; i++) {
          const bx = startX + i * stepX
          drawTick(ctx2d, bx, tlY, 16, COL.ink, 2)
          const dx = clamp((d.adj[i]! / T) * stepX, -stepX * 0.55, stepX * 0.55)
          const dy = d.adj[i]! <= 0 ? tlY - 26 : tlY + 26
          ctx2d.fillStyle = COL.signal
          ctx2d.beginPath()
          ctx2d.arc(bx + dx, dy, 5, 0, Math.PI * 2)
          ctx2d.fill()
        }
        const offsetStr =
          Math.abs(d.mean) < 0.5
            ? 'Under 1 ms'
            : `${Math.round(Math.abs(d.mean))} ms ${d.mean < 0 ? 'early' : 'late'}`
        drawText(ctx2d, `${offsetStr} · variation ${Math.round(d.jitter)} ms`, 400, 340, { size: 21, align: 'center' })
        if (d.slip) {
          drawText(
            ctx2d,
            `${Math.abs(d.slip)}-beat overall shift ${d.slip < 0 ? 'early' : 'late'}`,
            400,
            374,
            { size: 16, color: COL.inkDim, align: 'center', font: 'sans' },
          )
        }
        void showReveal(d.rawErr, human, 2400)
      }

      const recordTap = () => {
        if (locked) return
        const now = performance.now()
        lastTapMs = now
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
        if (cancelled || locked) return
        const now = performance.now()
        while (!guidedDone && nextBeatMs - now < 400) {
          beatTimes.push(nextBeatMs)
          const ctx = audioRef.current
          if (ctx) playClick(ctx, ctx.currentTime + (nextBeatMs - now) / 1000)
          nextBeatMs += T
        }
        while (friday && !guidedDone && nextOffMs - now < 120) {
          if (nextOffMs > now) {
            offTimes.push(nextOffMs)
            const ctx = audioRef.current
            if (ctx) playClick(ctx, ctx.currentTime + (nextOffMs - now) / 1000, 660, 0.22)
          }
          nextOffMs += T
        }

        clearStage()
        if (now < cutoffMs) {
          let pulseAlpha = 0.15
          for (let i = beatTimes.length - 1; i >= 0; i--) {
            if (beatTimes[i]! <= now) {
              pulseAlpha = Math.max(0.15, 1 - (now - beatTimes[i]!) / (T * 0.6))
              break
            }
          }
          ctx2d.save()
          ctx2d.globalAlpha = pulseAlpha
          ctx2d.strokeStyle = COL.ink
          ctx2d.lineWidth = 3
          ctx2d.beginPath()
          ctx2d.arc(400, 230, 64, 0, Math.PI * 2)
          ctx2d.stroke()
          ctx2d.restore()

          if (friday) {
            let offAlpha = 0
            for (let i = offTimes.length - 1; i >= 0; i--) {
              if (offTimes[i]! <= now) {
                offAlpha = Math.max(0, 0.5 - (now - offTimes[i]!) / (T * 0.5))
                break
              }
            }
            if (offAlpha > 0) {
              ctx2d.save()
              ctx2d.globalAlpha = offAlpha
              ctx2d.strokeStyle = COL.ink
              ctx2d.lineWidth = 2
              ctx2d.setLineDash([4, 6])
              ctx2d.beginPath()
              ctx2d.arc(400, 230, 34, 0, Math.PI * 2)
              ctx2d.stroke()
              ctx2d.restore()
            }
          }

          for (let i = 0; i < guidedCount; i++) {
            const x = 400 - ((guidedCount - 1) * 28) / 2 + i * 28
            ctx2d.save()
            ctx2d.beginPath()
            ctx2d.arc(x, 330, 6, 0, Math.PI * 2)
            if (i < Math.min(guidedTaps.length, guidedCount)) {
              ctx2d.fillStyle = COL.signal
              ctx2d.fill()
            } else {
              ctx2d.strokeStyle = COL.faint
              ctx2d.lineWidth = 2
              ctx2d.stroke()
            }
            ctx2d.restore()
          }
          const prompt = friday ? 'tap along with the loud clicks' : 'tap along with the beat'
          drawText(ctx2d, now < startMs ? 'get ready' : prompt, 400, 380, {
            size: 16,
            color: COL.inkDim,
            align: 'center',
          })
          drawText(
            ctx2d,
            friday
              ? 'when they stop, tap the quiet off-beats · 8 of them'
              : 'when the clicks stop, keep the beat going for 8 more taps',
            400,
            406,
            { size: 13, color: COL.inkDim, align: 'center' },
          )
        } else {
          ctx2d.save()
          ctx2d.globalAlpha = 0.1
          ctx2d.strokeStyle = COL.ink
          ctx2d.lineWidth = 3
          ctx2d.beginPath()
          ctx2d.arc(400, 230, 64, 0, Math.PI * 2)
          ctx2d.stroke()
          ctx2d.restore()
          drawText(ctx2d, friday ? 'tap the off-beats' : 'keep the beat going', 400, 380, {
            size: 16,
            color: COL.inkDim,
            align: 'center',
          })
          drawText(ctx2d, `${silentCount - silentTaps.length} left`, 770, 42, {
            size: 14,
            color: COL.inkDim,
            align: 'right',
          })
        }

        const tapAge = now - lastTapMs
        if (tapAge < 150) {
          ctx2d.save()
          ctx2d.globalAlpha = 1 - tapAge / 150
          ctx2d.fillStyle = COL.signal
          ctx2d.beginPath()
          ctx2d.arc(400, 230, 8, 0, Math.PI * 2)
          ctx2d.fill()
          ctx2d.restore()
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    } else if (eventId === 'split') {
      const y = 250
      const friday = variant === 'friday'
      const lo = friday ? 40 : splitStim.x1
      const hi = friday ? 760 : splitStim.x2
      const span = splitStim.x2 - splitStim.x1
      const parts = parseSplitParts(splitStim)
      let markX: number | null = null
      let dragging = false
      let dragId = -1
      let locked = false

      const drawBase = () => {
        clearStage()
        drawLine(ctx2d, splitStim.x1, y, splitStim.x2, y, COL.ink, 3)
        drawTick(ctx2d, splitStim.x1, y, 18, COL.ink, 3)
        drawTick(ctx2d, splitStim.x2, y, 18, COL.ink, 3)
        drawText(ctx2d, `${splitStim.label} from the ${splitStim.fromLeft ? 'left' : 'right'} end`, 400, 130, {
          size: 22,
          color: COL.inkDim,
          align: 'center',
        })
      }

      const drawInteractive = () => {
        drawBase()
        if (markX !== null) {
          const anchor = splitStim.fromLeft ? splitStim.x1 : splitStim.x2
          ctx2d.save()
          ctx2d.fillStyle = COL.signal
          ctx2d.globalAlpha = 0.5
          ctx2d.fillRect(Math.min(anchor, markX), y - 5, Math.abs(markX - anchor), 10)
          ctx2d.restore()
          ctx2d.save()
          ctx2d.globalAlpha = dragging ? 1 : 0.8
          drawTick(ctx2d, markX, y, dragging ? 34 : 26, COL.signal, dragging ? 2.5 : 1.5)
          ctx2d.restore()
        }
        drawText(ctx2d, dragging ? 'release to lock' : 'press, slide, release to lock', 400, 380, {
          size: 13,
          color: COL.inkDim,
          align: 'center',
        })
      }

      const lockAt = (xPos: number) => {
        if (locked) return
        locked = true
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('pointercancel', onCancel)
        const finalX = clamp(xPos, lo, hi)
        const err = splitError(finalX, splitStim.targetX, span)

        drawBase()
        drawTick(ctx2d, finalX, y, 30, COL.signal, 2.5)
        drawTick(ctx2d, splitStim.targetX, y, 42, COL.truth, 2.5)
        drawBracket(ctx2d, finalX, splitStim.targetX, y - 46, `${(err * 100).toFixed(1)}%`, COL.ink)

        const rulerY = 350
        const dir = splitStim.fromLeft ? 1 : -1
        const anchor = splitStim.fromLeft ? splitStim.x1 : splitStim.x2
        const unitDiv = parts.mode === 'percent' ? 10 : parts.den
        const totalUnits = parts.mode === 'percent' ? 10 : Math.max(parts.den, parts.num)
        const endX = anchor + dir * (totalUnits / unitDiv) * span
        drawLine(ctx2d, Math.min(anchor, endX), rulerY, Math.max(anchor, endX), rulerY, COL.faint, 2)
        const fillW = (parts.num / parts.den) * span
        const fillX = splitStim.fromLeft ? anchor : anchor - fillW
        ctx2d.save()
        ctx2d.fillStyle = COL.truth
        ctx2d.globalAlpha = 0.22
        ctx2d.fillRect(fillX, rulerY - 7, fillW, 14)
        ctx2d.restore()
        for (let i = 0; i <= totalUnits; i++) {
          drawTick(ctx2d, anchor + dir * (i / unitDiv) * span, rulerY, 16, COL.inkDim, 1.5)
        }
        if (friday) {
          drawTick(ctx2d, anchor + dir * span, rulerY, 28, COL.ink, 2.5)
          drawText(ctx2d, '1', anchor + dir * span, rulerY + 34, { size: 14, color: COL.ink, align: 'center' })
        }
        drawText(ctx2d, splitStim.label, fillX + fillW / 2, friday ? rulerY - 20 : rulerY + 34, {
          size: 15,
          color: COL.truth,
          align: 'center',
        })
        void showReveal(err, `${(err * 100).toFixed(1)}% off the mark`, 2200)
      }

      const onDown = (e: PointerEvent) => {
        if (locked || dragging) return
        dragging = true
        dragId = e.pointerId
        canvas.setPointerCapture(e.pointerId)
        markX = clamp(toLogical(canvas, e).x, lo, hi)
        drawInteractive()
      }
      const onMove = (e: PointerEvent) => {
        if (locked || (dragging && e.pointerId !== dragId)) return
        markX = clamp(toLogical(canvas, e).x, lo, hi)
        drawInteractive()
      }
      const onUp = (e: PointerEvent) => {
        if (locked || !dragging || e.pointerId !== dragId) return
        lockAt(toLogical(canvas, e).x)
      }
      const onCancel = (e: PointerEvent) => {
        if (locked || !dragging || e.pointerId !== dragId) return
        dragging = false
        dragId = -1
        drawInteractive()
      }
      canvas.addEventListener('pointermove', onMove)
      canvas.addEventListener('pointerdown', onDown)
      canvas.addEventListener('pointerup', onUp)
      canvas.addEventListener('pointercancel', onCancel)
      cleanups.push(() => {
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointerup', onUp)
        canvas.removeEventListener('pointercancel', onCancel)
      })
      drawInteractive()
    }

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      observer?.disconnect()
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
    <>
      {phase === 'ready' && (
        <div className="pc-card">
          <div className="pc-step">
            EVENT {eventIndex + 1} OF {totalEvents}
          </div>
          <div className="pc-tag">
            {PERCEPTLE_META[eventId].emoji} {PERCEPTLE_META[eventId].name}
          </div>
          <p>{instruction}</p>
          <button type="button" onClick={startTest} data-hotkey="Enter Space" className="pc-btn pc-btn-primary">
            Ready
          </button>
        </div>
      )}

      <div className="pc-stage" hidden={phase === 'ready'}>
        <canvas
          ref={canvasRef}
          className="pc-canvas"
          aria-label={`${PERCEPTLE_META[eventId].name} perception test stage`}
        />
        <div className="pc-hud">
          {awaitingCount && eventId === 'count' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const parsed = Number.parseInt(countDraft.trim(), 10)
                if (!Number.isFinite(parsed) || parsed < 0) {
                  setCountDraft('')
                  return
                }
                countResolveRef.current?.(parsed)
                countResolveRef.current = null
                setCountDraft('')
              }}
              className="pc-count-form"
            >
              <label htmlFor="perceptle-count-in">How many dots?</label>
              <input
                id="perceptle-count-in"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={3}
                aria-label="Your dot count"
                autoFocus
                value={countDraft}
                onChange={(e) => setCountDraft(e.target.value)}
              />
              <button type="submit" className="pc-btn pc-btn-primary">
                Submit
              </button>
            </form>
          )}

          {phase === 'reveal' && chip && (
            <div className="pc-chip">
              <b>{chip.score}</b> pts · {chip.human}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/** Plays Perceptle's five daily perception tests and logs the finished score. */
export default function PerceptlePlay({ puzzle, dailyDay }: { puzzle: PerceptlePuzzle; dailyDay: string }) {
  const key = perceptleRunKey(dailyDay)
  const [errors, setErrors] = useState<number[]>(() => restoreErrors(key))
  const [summaries, setSummaries] = useState<string[]>(() => restoreSummaries(key))
  const [started, setStarted] = useState(() => restoreErrors(key).length > 0)
  const [stageIndex, setStageIndex] = useState(() => restoreErrors(key).length)
  const [helpOpen, setHelpOpen] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    function sync() {
      const nextErrs = restoreErrors(key)
      setErrors(nextErrs)
      setSummaries(restoreSummaries(key))
      setStarted(nextErrs.length > 0)
      setStageIndex(nextErrs.length)
    }
    sync()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])

  const playing = started && stageIndex < puzzle.events.length
  const activeEvent = playing ? puzzle.events[stageIndex]! : null
  const finished = errors.length === puzzle.events.length ? replayPerceptle(puzzle, errors) : null
  const finalReplay = !playing && finished && typeof finished !== 'string' ? finished : null
  const share = finalReplay ? perceptleShareText(puzzle, finalReplay.scores) : ''
  const headerNo = `#${puzzle.editionId}${puzzle.variant === 'friday' ? ' · 🃏' : ''}`

  /** Records one completed event's raw error and logs the run on event 5. Returns the event score. */
  function handleRecord(rawError: number, summary: string): number {
    const idx = errors.length
    const ev = puzzle.events[idx]!
    const pts = scorePerceptleEvent(ev, rawError, puzzle.variant)
    const next = [...errors, rawError]
    const nextSummaries = [...summaries]
    nextSummaries[idx] = summary
    if (next.length === puzzle.events.length) {
      const replayed = replayPerceptle(puzzle, next)
      if (typeof replayed !== 'string') {
        logResult('perceptle', replayed.total, PERCEPTLE_EVENTS.length, dailyDay, {
          moves: next,
          n: PERCEPTLE_EVENTS.length,
          max: 100,
          solved: replayed.total >= 95,
          sourceDate: puzzle.date,
          puzzleId: String(puzzle.editionId),
        })
      }
    }
    setErrors(next)
    setSummaries(nextSummaries)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      localStorage.setItem(`${key}:summaries`, JSON.stringify(nextSummaries))
    } catch {
      showToast('Progress is available only in this tab.')
    }
    return pts
  }

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 1600)
  }

  return (
    <section className="pc-board" data-testid="perceptle-play">
      <div className="pc-hdr">
        <span className="pc-brand">PERCEPTLE</span>
        <span className="pc-hdr-no">{headerNo}</span>
      </div>

      <div className="pc-main">
        {!started && errors.length === 0 && (
          <div className="pc-card">
            <div className="pc-wordmark">PERCEPTLE</div>
            <div className="pc-step">
              #{puzzle.editionId} · {formatEditionDate(puzzle.date)}
              {puzzle.variant === 'friday' ? ' · 🃏' : ''}
            </div>
            <div className="pc-emoji-row">{puzzle.events.map((id) => PERCEPTLE_META[id].emoji).join(' ')}</div>
            <p>Five tiny tests of perceptual instinct. Two minutes. One score.</p>
            <button
              type="button"
              onClick={() => setStarted(true)}
              data-hotkey="Enter Space"
              className="pc-btn pc-btn-primary"
            >
              Play
            </button>
            <div className="pc-nav-row">
              <button type="button" onClick={() => setHelpOpen(true)} className="pc-help-link">
                Help
              </button>
            </div>
          </div>
        )}

        {playing && activeEvent && (
          <EventStage
            key={`${stageIndex}-${activeEvent}`}
            eventId={activeEvent}
            eventIndex={stageIndex}
            totalEvents={puzzle.events.length}
            seed={puzzle.seed}
            variant={puzzle.variant}
            onRecord={handleRecord}
            onAdvance={() => setStageIndex((i) => i + 1)}
          />
        )}

        {finalReplay && (
          <div className="pc-results">
            <div className="pc-step">PERCEPTLE {headerNo}</div>
            <div className="pc-total" data-testid="perceptle-result">
              <span className="pc-total-num">{finalReplay.total}</span>
              <span className="pc-total-grade">{finalReplay.grade}</span>
            </div>
            <div className="pc-stats-line">
              <SavedNote />
            </div>
            <div className="pc-radar-wrap">
              <PerceptleRadar events={puzzle.events} scores={finalReplay.scores} />
            </div>
            <ol className="pc-rows">
              {puzzle.events.map((id, i) => {
                const s = finalReplay.scores[i] ?? 0
                const g = perceptleGrade(s)
                const summary = summaries[i] ?? ''
                return (
                  <li key={id} className="pc-row">
                    <span aria-hidden="true">{PERCEPTLE_META[id].emoji}</span>
                    <span>{PERCEPTLE_META[id].name}</span>
                    <span className="pc-row__human">{summary}</span>
                    <span className="pc-row__pts">{s}</span>
                    <span className="pc-row__grade">{g}</span>
                  </li>
                )
              })}
            </ol>
            <button
              type="button"
              className="pc-btn pc-btn-primary"
              data-hotkey="s"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(share)
                  showToast('Copied')
                } catch {
                  showToast('Copy failed')
                }
              }}
            >
              Share
            </button>
            <div className="pc-footer">
              Come back tomorrow: #{Number(puzzle.editionId) + 1} on {formatEditionDate(puzzle.date, 1)}
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div role="status" className="pc-toast">
          {toast}
        </div>
      )}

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
