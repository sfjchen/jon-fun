'use client'

/**
 * Perceptle player: five daily perception tests (Count, Track, Angle, Tempo, Split)
 * generated deterministically from the edition seed and variant (normal or Friday).
 * Stores raw errors in localStorage, scores via Gaussian error curves and logs once finished.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { PerceptlePuzzle } from '@/lib/daily/perceptle'
import {
  PERCEPTLE_EVENTS,
  PERCEPTLE_META,
  perceptleRunKey,
  perceptleShareText,
  replayPerceptle,
  scorePerceptleEvent,
  type PerceptleVariant,
} from '@/lib/perceptle'
import type { PerceptleEventId } from '@/lib/publisher-editions/formats'
import { logResult } from '@/lib/results'

const STAGE_W = 800
const STAGE_H = 500
const DEG = Math.PI / 180

type Rng = {
  next: () => number
  range: (a: number, b: number) => number
  int: (a: number, b: number) => number
  pick: <T>(arr: readonly T[]) => T
  bool: () => boolean
  sign: () => 1 | -1
}

/** Creates a deterministic PRNG matching Perceptle's hash + mulberry32 generator. */
function makeRng(seed: string): Rng {
  let a = 1779033703
  let b = 3144134277
  let c = 1013904242
  let d = 2773480762
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i)
    a = b ^ Math.imul(a ^ ch, 597399067)
    b = c ^ Math.imul(b ^ ch, 2869860233)
    c = d ^ Math.imul(c ^ ch, 951274213)
    d = a ^ Math.imul(d ^ ch, 2716044179)
  }
  a = Math.imul(c ^ (a >>> 18), 597399067)
  b = Math.imul(d ^ (b >>> 22), 2869860233)
  c = Math.imul(a ^ (c >>> 17), 951274213)
  d = Math.imul(b ^ (d >>> 19), 2716044179)
  let state = (a ^ b ^ c ^ d) | 0
  const next = () => {
    state = (state + 1831565813) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => Math.floor(lo + (hi + 1 - lo) * next()),
    pick: (arr) => arr[Math.floor(arr.length * next())]!,
    bool: () => next() < 0.5,
    sign: () => (next() < 0.5 ? 1 : -1),
  }
}

/** Reflects a value inside [lo, hi] for bouncing dots and ricocheting balls. */
function bounceCoord(val: number, lo: number, hi: number): number {
  const span = hi - lo
  if (span <= 0) return lo
  const mod = (((val - lo) % (2 * span)) + 2 * span) % (2 * span)
  return lo + (mod <= span ? mod : 2 * span - mod)
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

function shortestDeltaDeg(deg: number): number {
  return ((deg + 540) % 360) - 180
}

type CountStimulus = {
  n: number
  dots: Array<{ x: number; y: number }>
  vel: Array<{ x: number; y: number }>
  durationMs: number
}

type TrackStimulus = {
  x0: number
  vx: number
  vy: number
  g: number
  T: number
  landingX: number
  bounces: number
}

type AngleStimulus = {
  targetAngle: number
  frameAngle: number
  stripeOffsets: number[]
}

type TempoStimulus = {
  bpm: number
  T: number
}

type SplitStimulus = {
  label: string
  fromLeft: boolean
  x1: number
  x2: number
  targetX: number
}

/** Lays out n dots at least 16 apart, or returns null when a dot finds no free spot in 2,000 tries. */
function countLayout(rng: Rng, n: number): Array<{ x: number; y: number }> | null {
  const dots: Array<{ x: number; y: number }> = []
  for (let i = 0; i < n; i++) {
    let placed = false
    for (let attempt = 0; attempt < 2000 && !placed; attempt++) {
      const x = rng.range(55, 745)
      const y = rng.range(55, 445)
      placed = dots.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= 256)
      if (placed) dots.push({ x, y })
    }
    if (!placed) return null
  }
  return dots
}

/** Generates Count dots and optional Friday drift velocities, retrying a failed layout as the publisher does. */
function genCount(rng: Rng, variant: PerceptleVariant): CountStimulus {
  const n = rng.int(45, 85)
  for (let attempt = 0; attempt < 100; attempt++) {
    const dots = countLayout(rng, n)
    if (!dots) continue
    const vel = dots.map(() => {
      if (variant !== 'friday') return { x: 0, y: 0 }
      const a = rng.range(0, 2 * Math.PI)
      const speed = rng.range(34, 76)
      return { x: Math.cos(a) * speed, y: Math.sin(a) * speed }
    })
    return { n, dots, vel, durationMs: variant === 'friday' ? 2600 : 2000 }
  }
  throw new Error('Perceptle count layout failed')
}

/** Generates Track projectile parameters and landing X. */
function genTrack(rng: Rng, variant: PerceptleVariant): TrackStimulus {
  const friday = variant === 'friday'
  const g = friday ? 420 : 900
  for (let attempt = 0; attempt < 1000; attempt++) {
    const x0 = rng.range(60, 140)
    const speed = friday ? rng.range(560, 860) : rng.range(520, 650)
    const ang = (friday ? rng.range(42, 66) : rng.range(50, 70)) * DEG
    const vx = speed * Math.cos(ang)
    const vy = speed * Math.sin(ang)
    const T = (2 * vy) / g
    const rawX = x0 + vx * T
    if (450 - (vy * vy) / (2 * g) < 30) continue
    if (!friday) {
      if (rawX >= 450 && rawX <= 760) return { x0, vx, vy, g, T, landingX: rawX, bounces: 0 }
      continue
    }
    const dist = Math.abs(rawX - x0)
    const firstWall = rawX > x0 ? 776 - x0 : x0 - 24
    const bounces = dist <= firstWall ? 0 : 1 + Math.floor((dist - firstWall) / (776 - 24))
    const landingX = bounceCoord(rawX, 24, 776)
    if (bounces >= 1 && landingX >= 80 && landingX <= 720 && Math.abs(landingX - x0) > 120 && T <= 3) {
      return { x0, vx, vy, g, T, landingX, bounces }
    }
  }
  return { x0: 100, vx: 260, vy: 500, g, T: 1000 / g, landingX: 520, bounces: 0 }
}

/** Generates Angle target degrees and tilted background frame. */
function genAngle(rng: Rng, variant: PerceptleVariant): AngleStimulus {
  const targetAngle = variant === 'friday' ? rng.int(400, 1040) : rng.int(5, 355)
  const frameAngle = rng.sign() * rng.range(8, 15)
  const stripeCount = rng.int(2, 3)
  const stripeOffsets = Array.from({ length: stripeCount }, () => rng.range(-190, 190))
  return { targetAngle, frameAngle, stripeOffsets }
}

/** Generates Tempo BPM and beat period in milliseconds. */
function genTempo(rng: Rng): TempoStimulus {
  const bpm = rng.int(75, 130)
  return { bpm, T: 60000 / bpm }
}

/** Generates Split target fraction/percent and line bounds. */
function genSplit(rng: Rng, variant: PerceptleVariant): SplitStimulus {
  const friday = variant === 'friday'
  const fracs: Array<[number, number]> = []
  for (let d = 3; d <= 15; d++) {
    for (let n = 1; n < d; n++) {
      const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y))
      if (gcd(n, d) !== 1 || n * 2 === d) continue
      if (n / d >= 0.15 && n / d <= 0.85) fracs.push([n, d])
    }
  }
  const fridayFracs: Array<[number, number]> = [
    [6, 5],
    [5, 4],
    [9, 7],
    [4, 3],
    [11, 8],
    [7, 5],
    [3, 2],
    [8, 5],
  ]
  // The publisher draws this roll on Fridays too, where it is unused.
  const roll = rng.next()
  const usePct = !friday && roll < 0.25
  let num: number
  let den: number
  if (usePct) {
    den = 100
    const v = rng.int(15, 84)
    num = v >= 50 ? v + 1 : v
  } else {
    ;[num, den] = rng.pick(friday ? fridayFracs : fracs)
  }
  const fromLeft = rng.bool()
  const x1 = friday ? 240 : 100
  const x2 = friday ? 560 : 700
  const ratio = num / den
  const targetX = fromLeft ? x1 + ratio * (x2 - x1) : x2 - ratio * (x2 - x1)
  return {
    label: usePct ? `${num}%` : `${num}/${den}`,
    fromLeft,
    x1,
    x2,
    targetX,
  }
}

/** Plays a short sine click on a shared Web Audio context. */
function playClick(ctx: AudioContext | null, whenSec: number, freq = 1000, gainVal = 0.45) {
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

/** Maps a pointer event on the 800x500 canvas to logical coordinates. */
function toLogical(canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * STAGE_W,
    y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * STAGE_H,
  }
}

/** Runs one interactive perception event inside the shared 800x500 canvas stage. */
function EventStage({
  eventId,
  seed,
  variant,
  onComplete,
}: {
  eventId: PerceptleEventId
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
    const rng = makeRng(seed)
    const countStim = genCount(rng, variant)
    const trackStim = genTrack(rng, variant)
    const angleStim = genAngle(rng, variant)
    const tempoStim = genTempo(rng)
    return { countStim, trackStim, angleStim, tempoStim, splitStim: genSplit(rng, variant) }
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
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (!reduced) {
          for (const label of ['3', '2', '1']) {
            if (cancelled) return
            clearStage()
            g.fillStyle = '#E6EDF3'
            g.font = '600 96px ui-monospace, monospace'
            g.textAlign = 'center'
            g.textBaseline = 'middle'
            g.fillText(label, STAGE_W / 2, STAGE_H / 2)
            await new Promise((r) => setTimeout(r, 550))
          }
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
        const err = Math.abs(guess - countStim.n) / countStim.n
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
        const err = Math.abs(clickX - trackStim.landingX)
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
        const pt = toLogical(canvas, e)
        const displayAngle = friday ? angle : normDeg(angle)
        const hx = cx + Math.cos(displayAngle * DEG) * radius
        const hy = cy - Math.sin(displayAngle * DEG) * radius
        if (Math.hypot(pt.x - hx, pt.y - hy) > 70) return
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
        const diff = friday
          ? Math.abs(finalDeg - angleStim.targetAngle)
          : Math.min(normDeg(finalDeg - angleStim.targetAngle), 360 - normDeg(finalDeg - angleStim.targetAngle))
        draw(true)
        finish(diff, `${diff.toFixed(1)}° off target (${angleStim.targetAngle}°)`)
      }
      canvas.addEventListener('pointerdown', onDown)
      canvas.addEventListener('pointermove', onMove)
      canvas.addEventListener('pointerup', onUp)
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
      })
      draw(false)
    } else if (eventId === 'tempo') {
      const guidedCount = 4
      const silentCount = 8
      const friday = variant === 'friday'
      const offsetBeats = friday ? 0.5 : 1
      const T = tempoStim.T
      const startMs = performance.now() + 800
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
        const lastBeat = beatTimes[beatTimes.length - 1] ?? startMs
        let anchor = lastBeat
        if (guidedTaps.length > 0) {
          const offsets = guidedTaps.map((tap) => {
            let best = Infinity
            for (const b of beatTimes) {
              if (Math.abs(tap - b) < Math.abs(best)) best = tap - b
            }
            return best
          })
          anchor = lastBeat + offsets.reduce((s, v) => s + v, 0) / offsets.length
        }
        const diffs = silentTaps.map((tap, i) => tap - (anchor + (i + offsetBeats) * T))
        const mean = diffs.reduce((s, v) => s + v, 0) / diffs.length
        const slip = Math.round(mean / T)
        const adj = diffs.map((d) => d - slip * T)
        const driftVal = mean - slip * T
        const drift = Math.abs(driftVal)
        const jitter = Math.sqrt(adj.reduce((s, v) => s + (v - driftVal) ** 2, 0) / adj.length)
        const rawErr = 0.6 * drift + 0.4 * jitter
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
        g.strokeStyle = now < cutoffMs ? '#E6EDF3' : 'rgba(230,237,243,0.2)'
        g.lineWidth = 3
        g.beginPath()
        g.arc(400, 220, 64, 0, Math.PI * 2)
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
      let dragging = false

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
        dragging = true
        canvas.setPointerCapture(e.pointerId)
        markX = clamp(toLogical(canvas, e).x, lo, hi)
        draw(false)
      }
      const onMove = (e: PointerEvent) => {
        if (!dragging) return
        markX = clamp(toLogical(canvas, e).x, lo, hi)
        draw(false)
      }
      const onUp = (e: PointerEvent) => {
        if (!dragging) return
        dragging = false
        const finalX = clamp(toLogical(canvas, e).x, lo, hi)
        markX = finalX
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
        const err = Math.abs(finalX - splitStim.targetX) / span
        draw(true)
        finish(err, `${(err * 100).toFixed(1)}% off the mark`)
      }
      canvas.addEventListener('pointerdown', onDown)
      canvas.addEventListener('pointermove', onMove)
      canvas.addEventListener('pointerup', onUp)
      cleanups.push(() => {
        canvas.removeEventListener('pointerdown', onDown)
        canvas.removeEventListener('pointermove', onMove)
        canvas.removeEventListener('pointerup', onUp)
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
      <p className="text-sm text-[var(--ink-muted)]">{instruction}</p>
      <div className="overflow-hidden rounded-xl border border-[var(--ink-border)] bg-[#0C1014]">
        <canvas
          ref={canvasRef}
          className="block aspect-[8/5] w-full touch-none select-none"
          aria-label={`${PERCEPTLE_META[eventId].name} perception test stage`}
        />
      </div>

      {phase === 'ready' && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={startTest}
            className="min-h-11 rounded-full bg-[var(--game-color)] px-6 py-2 font-semibold text-white"
          >
            Begin {PERCEPTLE_META[eventId].name}
          </button>
        </div>
      )}

      {awaitingCount && eventId === 'count' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const parsed = Number.parseInt(countDraft.trim(), 10)
            if (!Number.isFinite(parsed) || parsed < 0) return
            countResolveRef.current?.(parsed)
            countResolveRef.current = null
            setCountDraft('')
          }}
          className="flex justify-center gap-2"
        >
          <input
            type="number"
            min={0}
            max={999}
            autoFocus
            value={countDraft}
            onChange={(e) => setCountDraft(e.target.value)}
            placeholder="Dot count"
            className="min-h-11 w-36 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3 text-base"
          />
          <button
            type="submit"
            className="min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white"
          >
            Submit
          </button>
        </form>
      )}

      {phase === 'reveal' && revealNote && (
        <p className="text-center text-sm font-medium text-[var(--ink-muted)]">{revealNote}</p>
      )}
    </div>
  )
}

/** Plays Perceptle's five daily perception tests and logs the finished score. */
export default function PerceptlePlay({ puzzle, dailyDay }: { puzzle: PerceptlePuzzle; dailyDay: string }) {
  const key = perceptleRunKey(dailyDay)
  const [errors, setErrors] = useState<number[]>(() => restoreErrors(key))
  const [pendingReveal, setPendingReveal] = useState<number | null>(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function sync() {
      setErrors(restoreErrors(key))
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

  /** Records one test's raw error, shows its score, and logs the final result on test 5. */
  function handleEventComplete(rawError: number) {
    if (pendingReveal !== null || errors.length >= puzzle.events.length) return
    const round = errors.length
    const next = [...errors, rawError]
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
    setPendingReveal(round)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'
  const share = finalReplay ? perceptleShareText(puzzle, finalReplay.scores) : ''

  return (
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="perceptle-play">
      <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
        <p>{playing ? `Test ${activeIndex + 1}/${puzzle.events.length}` : 'Finished'}</p>
        <p className="text-sm text-[var(--ink-muted)]">
          #{puzzle.editionId}
          {puzzle.variant === 'friday' ? ' · Friday' : ''}
        </p>
        <p className="tabular-nums" data-testid={playing ? undefined : 'perceptle-result'}>
          {finalReplay ? `${finalReplay.grade} (${finalReplay.total})` : `${scores.length}/${puzzle.events.length}`}
        </p>
      </div>

      {playing && activeEvent && (
        <div className={`${card} space-y-3`}>
          <EventStage
            key={`${activeIndex}-${activeEvent}`}
            eventId={activeEvent}
            seed={puzzle.seed}
            variant={puzzle.variant}
            onComplete={handleEventComplete}
          />
          {pendingReveal !== null && (
            <div className="flex flex-col items-center gap-2 pt-1">
              <p className="text-base font-bold tabular-nums">
                {PERCEPTLE_META[activeEvent].emoji} {PERCEPTLE_META[activeEvent].name}: {scores[activeIndex]}/100
              </p>
              <button type="button" className={button} data-hotkey="Enter Space" onClick={() => setPendingReveal(null)}>
                {activeIndex + 1 < puzzle.events.length ? 'Next test' : 'See grade'}
              </button>
            </div>
          )}
        </div>
      )}

      {!playing && finalReplay && (
        <div className={`${card} space-y-3 text-center`}>
          <h2 className="text-3xl font-bold tabular-nums">
            {finalReplay.grade} · {finalReplay.total}/100
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            <SavedNote />
          </p>
          <button
            type="button"
            className={button}
            data-hotkey="s"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setNotice('Result copied.')
              } catch {
                setNotice(share)
              }
            }}
          >
            Share result
          </button>
        </div>
      )}

      {scores.length > 0 && (
        <ol className={`${card} grid grid-cols-5 gap-2 text-center text-sm`}>
          {puzzle.events.map((id, i) => {
            const s = scores[i]
            return (
              <li key={id} className="rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] p-2">
                <div aria-hidden="true">{PERCEPTLE_META[id].emoji}</div>
                <div className="text-xs text-[var(--ink-muted)]">{PERCEPTLE_META[id].name}</div>
                <div className="font-bold tabular-nums">{s !== undefined ? s : '—'}</div>
              </li>
            )
          })}
        </ol>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>
    </section>
  )
}
