'use client'

/**
 * Plays a day's 5 Chainle rounds, 1 guess each, matching chainle.io's paper/plate/steel/brass look,
 * interactive Verlet chain links, 2-word/3-word/closest-connection layouts, reveal copy, and final tally.
 */
import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { chainlePoints } from '@/lib/chainle-score'
import type { ChainlePuzzle } from '@/lib/daily/chainle'
import { runKey } from '@/lib/daily/saved-run'
import { logResult } from '@/lib/results'
import './chainle.css'

type Judged = { points?: number[]; refused?: string; error?: string }
type LinkPalette = { light: string; mid: string; dark: string; edge: string }
type ChainNode = { x: number; y: number; px: number; py: number }
type Spark = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number }
type MountSpec = { x: number; y: number; offsetY?: number }

const STEEL: LinkPalette = { light: '#f4f7f8', mid: '#aeb9be', dark: '#67767c', edge: '#3d4a50' }
const BRASS: LinkPalette = { light: '#fff4d2', mid: '#e3b452', dark: '#9b6a17', edge: '#5b3d0b' }
const LINK_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']

const FORMAT_INFO = [
  {
    count: 2,
    name: 'Two-word bridge',
    ask: 'Enter a word that belongs with both clues.',
    clues: ['pizza', 'pasta'],
    answer: 'tomato',
  },
  {
    count: 3,
    name: 'Three-word bridge',
    ask: 'Enter a word that fits all three clues.',
    clues: ['bank', 'flow', 'bridge'],
    answer: 'river',
  },
  {
    count: 1,
    name: 'Closest connection',
    ask: 'Enter the word nearest in meaning to the clue.',
    clues: ['violin'],
    answer: 'cello',
  },
] as const

const SHARE_TIERS: [number, string][] = [
  [900, '🟩'],
  [600, '🟨'],
  [300, '🟧'],
  [0, '🟥'],
]

const CHAINLE_EPOCH = Date.UTC(2026, 7, 20)

/** Formats YYYY-MM-DD as "Tuesday, December 1, puzzle 104" (or without puzzle number) matching chainle.io. */
function formatChainleDate(date: string, withNumber = true): string {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return date
  const ms = Date.UTC(y, m - 1, d)
  const label = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ms))
  if (!withNumber) return label
  const num = Math.round((ms - CHAINLE_EPOCH) / 86400000) + 1
  return num >= 1 ? `${label}, puzzle ${num}` : label
}

/** Returns the chainle.io verdict line for a 5-round total out of 5,000. */
function finalVerdict(total: number): string {
  const ratio = total / 5000
  if (ratio >= 0.85) return 'Every link held.'
  if (ratio >= 0.65) return 'Strong links across the game.'
  if (ratio >= 0.45) return 'The chain held, mostly.'
  if (ratio >= 0.2) return 'Slack in every span.'
  return 'The chain never closed.'
}

/** Converts round points (0..1000) into link count per side (0..8). */
function pointsToLinks(points: number): number {
  return Math.max(0, Math.min(8, Math.round((points / 1000) * 8)))
}

/** Returns the gap description for a round's link count. */
function gapSentence(links: number, anchorsCount: number): string {
  const short = (8 - links) * (anchorsCount === 3 ? 3 : anchorsCount === 1 ? 1 : 2)
  if (short <= 0) return 'The chain closed.'
  if (short === 1) return 'One link short.'
  return `${LINK_WORDS[short] ?? short} links short.`
}

/** Asks the server for the points of each move so far, and whether the newest word is refused. */
async function judge(day: string, moves: string[]): Promise<Judged> {
  try {
    const res = await fetch('/api/chainle/score', { method: 'POST', body: JSON.stringify({ day, moves }) })
    return (await res.json()) as Judged
  } catch {
    return { error: 'Could not reach the server. Try again.' }
  }
}

/** Draws a rounded-rectangle path compatible with older Canvas contexts. */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2))
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rad)
    return
  }
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

/** Draws one chain link oval or flat pin with metallic gradient shading. */
function drawLink(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  pitch: number,
  flat: boolean,
  palette: LinkPalette,
) {
  const len = pitch * 1.62
  const height = len * 0.6
  const wire = Math.max(1.4, height * 0.2)
  ctx.save()
  ctx.shadowColor = 'rgba(29, 43, 48, 0.2)'
  ctx.shadowBlur = wire * 2.2
  ctx.shadowOffsetY = height * 0.25
  ctx.translate(x, y)
  ctx.rotate(angle)
  if (!flat) {
    const rw = len - wire
    const rh = height - wire
    ctx.beginPath()
    roundedRect(ctx, -rw / 2, -rh / 2, rw, rh, Math.min(rw, rh) / 2)
    ctx.lineWidth = wire + 1.4
    ctx.strokeStyle = palette.edge
    ctx.stroke()
    const grad = ctx.createLinearGradient(0, -height / 2, 0, height / 2)
    grad.addColorStop(0, palette.light)
    grad.addColorStop(0.32, palette.mid)
    grad.addColorStop(0.62, palette.dark)
    grad.addColorStop(1, palette.dark)
    ctx.lineWidth = wire
    ctx.strokeStyle = grad
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-rw * 0.25, -rh * 0.45)
    ctx.lineTo(rw * 0.25, -rh * 0.45)
    ctx.lineWidth = Math.max(0.6, wire * 0.26)
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'
    ctx.stroke()
  } else {
    const pw = len
    const ph = wire * 1.8
    ctx.beginPath()
    roundedRect(ctx, -(pw + 1.4) / 2, -(ph + 1.4) / 2, pw + 1.4, ph + 1.4, Math.min(pw, ph) / 2)
    ctx.fillStyle = palette.edge
    ctx.fill()
    const grad = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2)
    grad.addColorStop(0, palette.light)
    grad.addColorStop(0.45, palette.mid)
    grad.addColorStop(1, palette.dark)
    ctx.beginPath()
    roundedRect(ctx, -pw / 2, -ph / 2, pw, ph, Math.min(pw, ph) / 2)
    ctx.fillStyle = grad
    ctx.fill()
  }
  ctx.restore()
}

/** Draws the end-cap shackle mounted to a plate edge. */
function drawMount(ctx: CanvasRenderingContext2D, pt: { x: number; y: number }, angle: number, pitch: number) {
  const len = pitch * 1.62
  const height = len * 0.6
  const wire = Math.max(1.4, height * 0.2)
  const r = height * 0.36
  ctx.save()
  ctx.translate(pt.x, pt.y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.45, r, 0, 0, Math.PI * 2)
  ctx.lineWidth = wire * 1.15 + 1.2
  ctx.strokeStyle = STEEL.edge
  ctx.stroke()
  const grad = ctx.createLinearGradient(0, -r, 0, r)
  grad.addColorStop(0, STEEL.light)
  grad.addColorStop(0.5, STEEL.mid)
  grad.addColorStop(1, STEEL.dark)
  ctx.lineWidth = wire * 1.15
  ctx.strokeStyle = grad
  ctx.stroke()
  ctx.restore()
}

/** Interactive Verlet-physics chain canvas between two plates or mounts. */
function ChainCanvas({
  links,
  animate,
  still = false,
  className = '',
  mounts,
}: {
  links: { a: number; b: number } | null
  animate: boolean
  still?: boolean
  className?: string
  mounts?: { a: MountSpec; b: MountSpec }
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const target = links ?? { a: 0, b: 0 }

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!wrap || !canvas || !ctx) return

    const pad = 44
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let w = 0
    let h = 0
    let mountA = { x: 0, y: 0 }
    let mountB = { x: 0, y: 0 }
    let pitch = 10
    let perSide = 8
    let sides: [ChainNode[], ChainNode[]] = [[], []]
    let joined = false
    let heat = 0
    let sparks: Spark[] = []
    let held: { side: 0 | 1; idx: number } | null = null
    let holdAt = { x: 0, y: 0 }
    let fedA = animate ? 0 : target.a
    let fedB = animate ? 0 : target.b
    let nextFeed = performance.now() + 45
    let raf = 0
    let lastT = performance.now()

    const dir = (s: 0 | 1) => {
      const [p, q] = s === 0 ? [mountA, mountB] : [mountB, mountA]
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1
      return { x: (q.x - p.x) / len, y: (q.y - p.y) / len }
    }

    const addNode = (s: 0 | 1, kick: boolean) => {
      const list = sides[s]
      const m = s === 0 ? mountA : mountB
      if (list.length === 0) list.push({ x: m.x, y: m.y, px: m.x, py: m.y })
      const d = dir(s)
      const prev = list[list.length - 1]!
      const nx = prev.x + d.x * pitch
      const ny = prev.y + d.y * pitch
      const v = kick ? pitch * 0.42 : 0
      list.push({ x: nx, y: ny, px: nx - d.x * v, py: ny - d.y * v })
    }

    const pullTip = (s: 0 | 1) => {
      const list = sides[s]
      if (list.length < 2) return
      const tip = list[list.length - 1]!
      const count = list.length - 1
      const m = s === 0 ? mountA : mountB
      const d = dir(s)
      const halfSpan = Math.hypot(mountB.x - mountA.x, mountB.y - mountA.y) / 2
      const sag = Math.max(0.06, Math.abs(d.x))
      const reach = count >= perSide ? halfSpan : Math.min(count * pitch * (0.955 + (1 - sag) * 0.035), halfSpan - pitch * 0.5)
      const tx = m.x + d.x * reach
      const ty = m.y + d.y * reach
      tip.x += (tx - tip.x) * 0.09
      tip.y += (ty - tip.y) * 0.09
    }

    const substep = () => {
      const g = 0.22
      for (const s of [0, 1] as const) {
        const list = sides[s]
        const d = dir(s)
        const sag = Math.max(0.06, Math.abs(d.x))
        for (let i = 1; i < list.length; i++) {
          const n = list[i]!
          const vx = (n.x - n.px) * 0.985
          const vy = (n.y - n.py) * 0.985
          n.px = n.x
          n.py = n.y
          n.x += vx
          n.y += vy + g * sag
        }
      }
      for (let iter = 0; iter < 6; iter++) {
        for (const s of [0, 1] as const) {
          const list = sides[s]
          if (list.length === 0) continue
          const m = s === 0 ? mountA : mountB
          list[0]!.x = m.x
          list[0]!.y = m.y
          for (let i = 0; i < list.length - 1; i++) {
            const a = list[i]!
            const b = list[i + 1]!
            const dx = b.x - a.x
            const dy = b.y - a.y
            const dist = Math.hypot(dx, dy) || 0.001
            const diff = (dist - pitch) / dist
            if (i === 0) {
              b.x -= dx * diff
              b.y -= dy * diff
            } else {
              a.x += dx * diff * 0.5
              a.y += dy * diff * 0.5
              b.x -= dx * diff * 0.5
              b.y -= dy * diff * 0.5
            }
          }
        }
        if (joined && sides[0].length > 1 && sides[1].length > 1) {
          const a = sides[0][sides[0].length - 1]!
          const b = sides[1][sides[1].length - 1]!
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          a.x = mx
          a.y = my
          b.x = mx
          b.y = my
        } else {
          if (held?.side !== 0) pullTip(0)
          if (held?.side !== 1) pullTip(1)
        }
        if (held) {
          const n = sides[held.side][held.idx]
          if (n) {
            n.x = holdAt.x
            n.y = holdAt.y
          }
        }
      }
    }

    const rebuild = () => {
      const rect = wrap.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) return
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = rect.width + pad * 2
      h = rect.height + pad * 2
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      const vertical = rect.height > rect.width
      const toPt = (m: MountSpec) => ({ x: pad + rect.width * m.x, y: pad + rect.height * m.y + (m.offsetY ?? 0) })
      mountA = mounts ? toPt(mounts.a) : vertical ? { x: w / 2, y: pad } : { x: pad, y: h * 0.46 }
      mountB = mounts ? toPt(mounts.b) : vertical ? { x: w / 2, y: h - pad } : { x: w - pad, y: h * 0.46 }
      const span = Math.hypot(mountB.x - mountA.x, mountB.y - mountA.y)
      const mult = vertical || mounts ? Math.max(1, Math.ceil(span / 2 / 8 / 14)) : 1
      perSide = 8 * mult
      pitch = (span / 2 / perSide) * 1.018
      sides = [[], []]
      joined = false
      const aCount = Math.min(perSide, Math.round(fedA * mult))
      const bCount = Math.min(perSide, Math.round(fedB * mult))
      for (let i = 0; i < aCount; i++) addNode(0, false)
      for (let i = 0; i < bCount; i++) addNode(1, false)
      if (!animate && target.a >= 8 && target.b >= 8) joined = true
      for (let i = 0; i < 360; i++) substep()
    }

    const render = (now: number) => {
      const dt = Math.min(now - lastT, 50) / 1000
      lastT = now
      if (animate && (fedA < target.a || fedB < target.b) && now >= nextFeed) {
        const mult = perSide / 8
        if (fedA < target.a) {
          fedA++
          for (let i = 0; i < mult; i++) addNode(0, true)
        }
        if (fedB < target.b) {
          fedB++
          for (let i = 0; i < mult; i++) addNode(1, true)
        }
        nextFeed = now + 55
      } else if (!joined && target.a >= 8 && target.b >= 8 && fedA >= 8 && fedB >= 8) {
        joined = true
        heat = 1
        const tipA = sides[0][sides[0].length - 1]
        const tipB = sides[1][sides[1].length - 1]
        const cx = tipA && tipB ? (tipA.x + tipB.x) / 2 : (mountA.x + mountB.x) / 2
        const cy = tipA && tipB ? (tipA.y + tipB.y) / 2 : (mountA.y + mountB.y) / 2
        sparks = Array.from({ length: 24 }, () => {
          const ang = Math.random() * Math.PI * 2
          const spd = 80 + Math.random() * 160
          return { x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 0, maxLife: 0.45 + Math.random() * 0.35 }
        })
      }

      if (!still) substep()
      heat *= Math.exp(-dt * 1.4)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      if (!joined) {
        const tipA = sides[0][sides[0].length - 1] ?? mountA
        const tipB = sides[1][sides[1].length - 1] ?? mountB
        if (Math.hypot(tipB.x - tipA.x, tipB.y - tipA.y) > 6) {
          ctx.save()
          ctx.setLineDash([1.5, 5])
          ctx.lineCap = 'round'
          ctx.lineWidth = 1.2
          ctx.strokeStyle = 'rgba(140, 154, 160, 0.6)'
          ctx.beginPath()
          ctx.moveTo(tipA.x, tipA.y)
          ctx.lineTo(tipB.x, tipB.y)
          ctx.stroke()
          ctx.restore()
        }
      }

      if (heat > 0.02) {
        const cx = (mountA.x + mountB.x) / 2
        const cy = (mountA.y + mountB.y) / 2
        const rad = pitch * 3.5
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
        g.addColorStop(0, `rgba(245, 190, 80, ${0.5 * heat})`)
        g.addColorStop(1, 'rgba(245, 190, 80, 0)')
        ctx.fillStyle = g
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2)
      }

      const baseAng = Math.atan2(mountB.y - mountA.y, mountB.x - mountA.x)
      drawMount(ctx, mountA, baseAng, pitch)
      drawMount(ctx, mountB, baseAng + Math.PI, pitch)

      for (const s of [0, 1] as const) {
        const list = sides[s]
        for (let i = 0; i < list.length - 1; i++) {
          const a = list[i]!
          const b = list[i + 1]!
          const pal = joined && i === perSide - 1 ? BRASS : STEEL
          drawLink(ctx, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.atan2(b.y - a.y, b.x - a.x), pitch, i % 2 === 1, pal)
        }
      }

      if (sparks.length > 0) {
        sparks = sparks.filter((sp) => sp.life < sp.maxLife)
        for (const sp of sparks) {
          sp.life += dt
          sp.x += sp.vx * dt
          sp.y += sp.vy * dt
          sp.vy += 260 * dt
          const alpha = Math.max(0, 1 - sp.life / sp.maxLife)
          ctx.fillStyle = `rgba(245, 190, 80, ${alpha})`
          ctx.beginPath()
          ctx.arc(sp.x, sp.y, 1.8, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      if (!still) raf = requestAnimationFrame(render)
    }

    const toLocal = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const onDown = (e: PointerEvent) => {
      if (still) return
      const pt = toLocal(e)
      let best: { side: 0 | 1; idx: number; dist: number } | null = null
      for (const s of [0, 1] as const) {
        sides[s].forEach((n, idx) => {
          if (idx === 0) return
          const d = Math.hypot(n.x - pt.x, n.y - pt.y)
          if (d < 26 && (!best || d < best.dist)) best = { side: s, idx, dist: d }
        })
      }
      if (best) {
        held = { side: (best as { side: 0 | 1 }).side, idx: (best as { idx: number }).idx }
        holdAt = pt
        canvas.setPointerCapture(e.pointerId)
        canvas.style.cursor = 'grabbing'
      }
    }
    const onMove = (e: PointerEvent) => {
      if (still) return
      const pt = toLocal(e)
      if (held) {
        holdAt = pt
      } else {
        const near = ([0, 1] as const).some((s) => sides[s].some((n, i) => i > 0 && Math.hypot(n.x - pt.x, n.y - pt.y) < 26))
        canvas.style.cursor = near ? 'grab' : ''
      }
    }
    const onUp = (e: PointerEvent) => {
      if (!held) return
      held = null
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
      canvas.style.cursor = ''
    }

    rebuild()
    render(performance.now())
    const ro = new ResizeObserver(() => {
      rebuild()
      if (still) render(performance.now())
    })
    ro.observe(wrap)
    if (!still) {
      canvas.addEventListener('pointerdown', onDown)
      canvas.addEventListener('pointermove', onMove)
      canvas.addEventListener('pointerup', onUp)
      canvas.addEventListener('pointercancel', onUp)
    }
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
    }
  }, [target.a, target.b, animate, still, mounts])

  return (
    <div ref={wrapRef} className={className} style={{ position: 'relative' }}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ position: 'absolute', left: -44, top: -44, pointerEvents: still ? 'none' : 'auto', touchAction: 'none' }}
      />
    </div>
  )
}

/** Auto-scales a clue or guessed word so long words stay on 1 line inside their plate. */
function FitWord({ word, className }: { word: string; className: string }) {
  const outerRef = useRef<HTMLSpanElement>(null)
  const innerRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (!outer || !inner) return
    const fit = () => {
      inner.style.fontSize = ''
      const w = outer.clientWidth
      const iw = inner.offsetWidth
      if (w > 0 && iw > w) {
        const size = parseFloat(getComputedStyle(inner).fontSize)
        inner.style.fontSize = `${Math.floor((w / iw) * size * 0.97 * 10) / 10}px`
      }
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(outer)
    document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [word])
  return (
    <span ref={outerRef} className="chainle-fit">
      <span ref={innerRef} className={className}>
        {word}
      </span>
    </span>
  )
}

/** Auto-scales an inline plate input used by 1-anchor and 3-anchor rounds. */
function FitPlateInput({ value, ...rest }: InputHTMLAttributes<HTMLInputElement> & { value: string }) {
  const outerRef = useRef<HTMLSpanElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const twinRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const outer = outerRef.current
    const input = inputRef.current
    const twin = twinRef.current
    if (!outer || !input || !twin) return
    const fit = () => {
      input.style.fontSize = ''
      twin.style.fontSize = ''
      const w = input.clientWidth
      const tw = twin.offsetWidth
      if (w > 0 && tw > w) {
        const size = parseFloat(getComputedStyle(twin).fontSize)
        input.style.fontSize = `${Math.floor((w / tw) * size * 0.97 * 10) / 10}px`
      }
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(outer)
    document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [value])
  return (
    <span ref={outerRef} className="chainle-fit chainle-fit--input">
      <input
        ref={inputRef}
        className={`chainle-plate__word chainle-plate__input${value ? '' : ' chainle-plate__input--empty'}`}
        value={value}
        {...rest}
      />
      <span ref={twinRef} className="chainle-plate__word chainle-plate__twin" aria-hidden="true">
        {value}
      </span>
    </span>
  )
}

/** Animates a number with cubic ease-out, or snaps immediately when instant/reduced-motion is active. */
function AnimatedNumber({ to, from = 0, duration = 0.8, instant = false }: { to: number; from?: number; duration?: number; instant?: boolean }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [val, setVal] = useState(instant || reduced ? to : from)
  useEffect(() => {
    if (instant || reduced) return
    let raf = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / (duration * 1000))
      const eased = 1 - (1 - t) ** 3
      setVal(Math.round(from + (to - from) * eased))
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, from, duration, instant, reduced])
  return <>{(instant || reduced ? to : val).toLocaleString('en-US')}</>
}

export default function ChainlePlay({ puzzle }: { puzzle: ChainlePuzzle }) {
  const key = runKey('chainle', puzzle.date, puzzle.date)
  const [moves, setMoves] = useState<string[] | null>(null)
  const [started, setStarted] = useState(false)
  const [served, setServed] = useState<{ run: string; points: number[] }>({ run: '', points: [] })
  const [revealedIdx, setRevealedIdx] = useState<number | null>(null)
  const [linking, setLinking] = useState(false)
  const [freshFinal, setFreshFinal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const [guess, setGuess] = useState('')
  const [notice, setNotice] = useState('')
  const [shakeKey, setShakeKey] = useState(0)

  useEffect(() => {
    function restore() {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
        setMoves(Array.isArray(value) && value.length <= 5 && value.every((x) => typeof x === 'string') ? value : [])
      } catch {
        setMoves([])
      }
    }
    restore()
    window.addEventListener('storage', restore)
    window.addEventListener('sfjc-state-pulled', restore)
    return () => {
      window.removeEventListener('storage', restore)
      window.removeEventListener('sfjc-state-pulled', restore)
    }
  }, [key])

  const run = moves?.join(' ') ?? ''
  useEffect(() => {
    if (!puzzle.scoring || !run || served.run === run) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    judge(puzzle.date, run.split(' ')).then(({ points }) => {
      if (!live) return
      if (points) setServed({ run, points })
      else timer = setTimeout(() => setRetry((n) => n + 1), 3000)
    })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [puzzle.scoring, puzzle.date, run, served.run, retry])

  useEffect(() => {
    if (!linking) return
    const timer = setTimeout(() => setLinking(false), 650)
    return () => clearTimeout(timer)
  }, [linking])

  if (!moves) return <p className="chainle-board">Loading round…</p>

  if (moves.length === 0 && !started && revealedIdx === null) {
    return (
      <section className="chainle-board chainle-home">
        <h1 className="chainle-span chainle-span--hero" aria-label="Chainle">
          <span className="chainle-plate chainle-plate--left">
            <FitWord className="chainle-plate__word" word="chain" />
          </span>
          <span className="chainle-gap-wrap">
            <ChainCanvas className="chainle-gap" links={{ a: 8, b: 8 }} animate />
          </span>
          <span className="chainle-plate chainle-plate--right">
            <FitWord className="chainle-plate__word" word="le" />
          </span>
        </h1>
        <p className="chainle-home__lede">
          Find the word in the middle. For example, <span className="chainle-home__eg">pizza</span> and{' '}
          <span className="chainle-home__eg">pasta</span> are linked by{' '}
          <span className="chainle-home__eg chainle-home__eg--answer">tomato</span>. Five rounds, three ways to connect.
        </p>
        <p className="chainle-home__date">{formatChainleDate(puzzle.date)}</p>
        <div className="chainle-home__actions">
          <button type="button" className="chainle-btn chainle-btn--primary" onClick={() => setStarted(true)}>
            Play today&apos;s game
          </button>
        </div>
        <section className="chainle-howto" aria-labelledby="chainle-howto-title">
          <h2 className="chainle-howto__title" id="chainle-howto-title">
            How to play
          </h2>
          <ul className="chainle-howto__rules">
            <li>Every round gives you clue words with a gap between them. Type any word you think fills it.</li>
            <li>
              There is no single right answer. Your word is scored on how close in meaning it is to every clue at once.
            </li>
            <li>
              Each clue&apos;s chain grows toward your word the closer you get. A word that fits one clue but not the
              other scores almost nothing.
            </li>
            <li>Match the strongest link we know and the chains meet in the middle for the full 1000.</li>
          </ul>
          <ul className="chainle-howto__list">
            <li className="chainle-howto__row">
              <p className="chainle-howto__kind">
                <span className="chainle-howto__count">Three rounds</span>Two-word bridge
              </p>
              <p className="chainle-howto__blurb">One word that belongs with both clues.</p>
              <p className="chainle-howto__example" aria-label="pizza and pasta are linked by tomato">
                <span className="chainle-howto__words">
                  <span>pizza</span>
                  <span className="chainle-howto__join" aria-hidden="true">
                    +
                  </span>
                  <span>pasta</span>
                  <span className="chainle-howto__join" aria-hidden="true">
                    →
                  </span>
                  <span className="chainle-howto__answer">tomato</span>
                </span>
              </p>
            </li>
            <li className="chainle-howto__row">
              <p className="chainle-howto__kind">
                <span className="chainle-howto__count">One round</span>Three-word bridge
              </p>
              <p className="chainle-howto__blurb">One word that fits all three clues.</p>
              <p className="chainle-howto__example" aria-label="bank and flow and bridge are linked by river">
                <span className="chainle-howto__words">
                  <span>bank</span>
                  <span className="chainle-howto__join" aria-hidden="true">
                    +
                  </span>
                  <span>flow</span>
                  <span className="chainle-howto__join" aria-hidden="true">
                    +
                  </span>
                  <span>bridge</span>
                  <span className="chainle-howto__join" aria-hidden="true">
                    →
                  </span>
                  <span className="chainle-howto__answer">river</span>
                </span>
              </p>
            </li>
            <li className="chainle-howto__row">
              <p className="chainle-howto__kind">
                <span className="chainle-howto__count">One round</span>Closest connection
              </p>
              <p className="chainle-howto__blurb">The word nearest in meaning to the clue.</p>
              <p className="chainle-howto__example" aria-label="the closest word to violin is cello">
                <span className="chainle-howto__words">
                  <span>violin</span>
                  <span className="chainle-howto__join" aria-hidden="true">
                    →
                  </span>
                  <span className="chainle-howto__answer">cello</span>
                </span>
              </p>
            </li>
          </ul>
          <p className="chainle-howto__foot">
            One guess a round. Five rounds, 5000 points, and everyone gets the same puzzle each day.
          </p>
        </section>
        <div className="chainle-home__archive">
          <span className="chainle-archive__eyebrow">Keep the chain going</span>
          <Link href="/games/chainle/archive" className="chainle-btn chainle-btn--secondary">
            Open archive
          </Link>
          <p>Return to a date. Pick up where you left off.</p>
        </div>
      </section>
    )
  }

  const points = moves.map((word, i) =>
    puzzle.scoring ? (served.run === run ? served.points[i]! : null) : chainlePoints(puzzle.pairs[i]!, word),
  )
  const total = points.reduce<number>((a, b) => a + (b ?? 0), 0)
  const ready = !points.includes(null)
  const shown = ready ? total.toLocaleString('en-US') : '…'

  const activeIdx = revealedIdx !== null ? revealedIdx : moves.length
  const round = activeIdx < 5 ? puzzle.pairs[activeIdx] : undefined
  const isRevealed = revealedIdx !== null && revealedIdx < moves.length
  const revealedWord = isRevealed ? moves[revealedIdx]! : ''
  const revealedPts = isRevealed ? (points[revealedIdx] ?? 0) : 0
  const roundLinks = isRevealed ? pointsToLinks(revealedPts) : 0

  const emojis = points.map((n) => SHARE_TIERS.find(([min]) => (n ?? 0) >= min)?.[1] ?? '🟥').join('')
  const share = `Chainle · ${puzzle.date} · ${total.toLocaleString('en-US')} 🔗\n${emojis}\nsfjc.dev/games/chainle`

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!round || busy || isRevealed) return
    const raw = guess.trim().toLowerCase()
    if (!raw) {
      setShakeKey((k) => k + 1)
      return setNotice('Type a word first.')
    }
    if (/\s/.test(raw)) {
      setShakeKey((k) => k + 1)
      return setNotice('One word only.')
    }
    if (!/^[a-z]+$/.test(raw)) {
      setShakeKey((k) => k + 1)
      return setNotice('Letters only.')
    }

    const next = [...moves!, raw]
    let scored = total + chainlePoints(round, raw)
    if (puzzle.scoring) {
      setBusy(true)
      const judged = await judge(puzzle.date, next)
      setBusy(false)
      if (!judged.points || judged.refused) {
        setShakeKey((k) => k + 1)
        return setNotice(judged.refused ?? judged.error ?? 'Could not score the guess.')
      }
      setServed({ run: next.join(' '), points: judged.points })
      scored = judged.points.reduce((a, b) => a + b, 0)
    }

    setNotice('')
    if (next.length === 5) logResult('chainle', scored, 5, puzzle.date, { moves: next, sourceDate: puzzle.date })
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setLinking(!reduced)
    setMoves(next)
    setRevealedIdx(moves!.length)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
    setGuess('')
  }

  if (!round) {
    return (
      <section className="chainle-board chainle-final">
        <p className="chainle-final__date">{formatChainleDate(puzzle.date, false)}</p>
        <h1 className="chainle-final__total" data-testid="chainle-result">
          <AnimatedNumber to={total} duration={1.4} instant={!freshFinal} />
          <span className="chainle-final__of">/5,000</span>
        </h1>
        <p className="chainle-final__verdict">{finalVerdict(total)}</p>
        <ol className="chainle-tally">
          {puzzle.pairs.map((pair, i) => {
            const pts = points[i] ?? 0
            const lk = pointsToLinks(pts)
            const best = pair.answers[0]!
            return (
              <li key={i} className="chainle-tally__row" style={{ animationDelay: `${0.15 + i * 0.12}s` }}>
                <p className="chainle-tally__pair">
                  {pair.anchors.join(' / ')}
                  <br />
                  <span className="chainle-tally__guess">{moves[i] ?? '—'}</span>
                  <br />
                  {pts >= best.points ? (
                    <span className="chainle-tally__best chainle-tally__best--found">Best answer</span>
                  ) : (
                    <span className="chainle-tally__best">
                      Best: <span className="chainle-tally__best-word">{best.word}</span>
                    </span>
                  )}
                </p>
                <div className={`chainle-tally__visual${pair.anchors.length === 3 ? ' chainle-tally__visual--trio' : ''}`}>
                  {pair.anchors.length === 3 ? (
                    pair.anchors.map((_, j) => (
                      <ChainCanvas
                        key={j}
                        className="chainle-tally__trio-chain"
                        links={{ a: lk, b: lk }}
                        mounts={{ a: { x: 0.1 + j * 0.4, y: 0.05 }, b: { x: 0.5, y: 0.95 } }}
                        animate={false}
                        still
                      />
                    ))
                  ) : (
                    <ChainCanvas className="chainle-tally__chain" links={{ a: lk, b: lk }} animate={false} still />
                  )}
                </div>
                <p className="chainle-tally__points">{pts}</p>
              </li>
            )
          })}
        </ol>
        <p className="chainle-final__note">That was today&apos;s puzzle. A new one arrives tomorrow.</p>
        <p className="chainle-final__saved">
          <SavedNote />
        </p>
        <div className="chainle-final__actions">
          <button
            type="button"
            className="chainle-btn chainle-btn--primary"
            disabled={!ready}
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
            Copy result
          </button>
          <Link href="/games/chainle/archive" className="chainle-btn chainle-btn--secondary">
            Browse archive
          </Link>
        </div>
        <p role="status" className="chainle-note">
          {notice}
        </p>
      </section>
    )
  }

  const format = FORMAT_INFO.find((f) => f.count === round.anchors.length) ?? FORMAT_INFO[0]
  const isOne = round.anchors.length === 1
  const isTrio = round.anchors.length === 3
  const showHint = !isRevealed && !puzzle.pairs.slice(0, activeIdx).some((p) => p.anchors.length === round.anchors.length)
  const inputProps: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { value: string } = {
    form: 'chainle-ask-form',
    value: guess,
    autoFocus: true,
    autoComplete: 'off',
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: 64,
    'aria-label': 'Your word',
    readOnly: busy || isRevealed,
    onChange: (e) => {
      setGuess(e.target.value)
      if (notice) setNotice('')
    },
  }

  return (
    <section className={`chainle-board chainle-round${isOne || isTrio ? ' chainle-round--plate' : ''}`}>
      <header className="chainle-rail">
        <p className="chainle-rail__item">
          Today&apos;s game, round <span className="chainle-rail__value">{activeIdx + 1}</span> of 5
        </p>
        <p className="chainle-rail__item chainle-rail__item--end">
          Score{' '}
          <span className="chainle-rail__value">
            {isRevealed ? <AnimatedNumber to={total} from={total - revealedPts} duration={0.8} /> : shown}
          </span>
        </p>
      </header>

      <p className="chainle-round__format">{format.name}</p>
      <h2 className="sr-only">{round.anchors.join(' · ')}</h2>

      {showHint && (
        <div className="chainle-hint">
          <p className="chainle-hint__text">{format.ask}</p>
          <p className="chainle-hint__example">
            <span className="chainle-hint__lead">For example:</span>
            <span className="chainle-hint__words">
              {format.clues.map((c, i) => (
                <span key={c}>
                  {i > 0 && <span className="chainle-hint__join"> + </span>}
                  {c}
                </span>
              ))}
              <span className="chainle-hint__join"> → </span>
              <span className="chainle-hint__answer">{format.answer}</span>
            </span>
          </p>
          <p className="chainle-hint__text chainle-hint__text--meaning">
            If a word has more than one meaning, go with the one you think makes the strongest connection.
          </p>
        </div>
      )}

      {isTrio ? (
        <div className="chainle-trio-wrap" key={activeIdx}>
          <div className={`chainle-trio-span${isRevealed && roundLinks === 8 ? ' chainle-trio-span--closed' : ''}`}>
            <div className="chainle-trio-span__chains">
              {round.anchors.map((anchor, j) => (
                <ChainCanvas
                  key={anchor}
                  className="chainle-trio-span__chain"
                  links={isRevealed ? { a: roundLinks, b: roundLinks } : null}
                  mounts={{ a: { x: (j + 0.5) / 3, y: 0, offsetY: 60 }, b: { x: 0.5, y: 1, offsetY: -60 } }}
                  animate={isRevealed}
                />
              ))}
            </div>
            <div className="chainle-trio-span__clues">
              {round.anchors.map((anchor) => (
                <div key={anchor} className="chainle-trio-span__clue">
                  <div className="chainle-plate">
                    <FitWord className="chainle-plate__word" word={anchor} />
                  </div>
                </div>
              ))}
            </div>
            <div
              key={shakeKey}
              className={`chainle-plate chainle-trio-span__answer${isRevealed ? '' : ' chainle-plate--input'}${shakeKey > 0 && notice ? ' chainle-shake' : ''}`}
            >
              {isRevealed ? (
                <FitWord className="chainle-plate__word" word={revealedWord} />
              ) : (
                <FitPlateInput placeholder="your link" {...inputProps} />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="chainle-span" key={activeIdx}>
          <div className="chainle-plate chainle-plate--left">
            <FitWord className="chainle-plate__word" word={round.anchors[0]!} />
          </div>
          <div className="chainle-gap-wrap">
            <ChainCanvas
              className="chainle-gap"
              links={isRevealed ? { a: roundLinks, b: roundLinks } : null}
              animate={isRevealed}
            />
          </div>
          <div
            key={shakeKey}
            className={`chainle-plate chainle-plate--right${isOne && !isRevealed ? ' chainle-plate--input' : ''}${shakeKey > 0 && isOne && notice ? ' chainle-shake' : ''}`}
          >
            {isOne && !isRevealed ? (
              <FitPlateInput placeholder="your word" {...inputProps} />
            ) : (
              <FitWord className="chainle-plate__word" word={isOne ? revealedWord : round.anchors[1]!} />
            )}
          </div>
        </div>
      )}

      <div className={`chainle-ask${!isRevealed ? ' chainle-ask--guessing' : ''}`}>
        {!isRevealed ? (
          <div>
            <form id="chainle-ask-form" className="chainle-ask__form" onSubmit={onSubmit} autoComplete="off">
              {!isTrio && !isOne && (
                <input
                  key={shakeKey}
                  className={`chainle-ask__input${shakeKey > 0 && notice ? ' chainle-shake' : ''}`}
                  placeholder="your word"
                  {...inputProps}
                />
              )}
              <button type="submit" className="chainle-btn chainle-btn--primary" disabled={busy}>
                {busy ? 'Linking' : 'Link'}
              </button>
            </form>
            <p className={`chainle-note${notice ? ' chainle-note--error' : ''}`} role="status" aria-live="polite">
              {notice || (busy ? 'Getting the word scores ready…' : '')}
            </p>
          </div>
        ) : linking ? (
          <p className="chainle-ask__prompt">
            Linking with <span className="chainle-reveal__word">{revealedWord}</span>
          </p>
        ) : (
          <div className="chainle-reveal">
            <p className="chainle-ask__prompt">
              {isOne ? 'Your closest connection:' : 'You linked them with'}{' '}
              <span className="chainle-reveal__word">{revealedWord}</span>.
            </p>
            <p className="chainle-reveal__line">
              <span className="chainle-reveal__points">
                <AnimatedNumber to={revealedPts} duration={0.8} />
              </span>{' '}
              points. {gapSentence(roundLinks, round.anchors.length)}
            </p>
            <p className="chainle-reveal__aside">
              {revealedWord === round.answers[0]!.word ? (
                'That is the strongest link we know.'
              ) : revealedPts >= 1000 ? (
                <>
                  As strong as ours: <span className="chainle-reveal__word">{round.answers[0]!.word}</span>.
                </>
              ) : (
                <>
                  Our strongest link: <span className="chainle-reveal__word">{round.answers[0]!.word}</span>.
                </>
              )}
            </p>
            <div className="chainle-reveal__actions">
              <button
                type="button"
                className="chainle-btn chainle-btn--primary"
                autoFocus
                onClick={() => {
                  if (revealedIdx === 4) setFreshFinal(true)
                  setRevealedIdx(null)
                }}
              >
                {revealedIdx === 4 ? 'See final score' : 'Next round'}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="chainle-round__choose">
        <Link href="/games/chainle/archive">Browse archive</Link>
      </div>
    </section>
  )
}
