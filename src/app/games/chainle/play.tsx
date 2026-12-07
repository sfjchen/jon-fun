'use client'

/**
 * Plays a day's 5 Chainle rounds, 1 guess each, matching chainle.io's paper/plate/steel/brass look,
 * interactive Verlet chain links, 2-word/3-word/closest-connection layouts, reveal copy, and final tally.
 */
import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { chainleOutcome, chainlePoints } from '@/lib/chainle-score'
import type { ChainlePuzzle } from '@/lib/daily/chainle'
import { runKey } from '@/lib/daily/saved-run'
import { chainleMute, chainleSfx } from '@/lib/chainle-sound'
import { useMute } from '@/lib/clone-mute'
import { logResult } from '@/lib/results'
import './chainle.css'

type Judged = { points?: number[]; refused?: string; error?: string }
type LinkPalette = { light: string; mid: string; dark: string; edge: string }
type ChainNode = { x: number; y: number; px: number; py: number }
type Spark = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number }
type MountSpec = { x: number; y: number; offsetY?: number }

const STEEL: LinkPalette = { light: '#f4f7f8', mid: '#aeb9be', dark: '#67767c', edge: '#3d4a50' }
const BRASS: LinkPalette = { light: '#fff4d2', mid: '#e3b452', dark: '#9b6a17', edge: '#5b3d0b' }
const LINK_WORDS = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
]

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

/** Returns the puzzle number for YYYY-MM-DD (puzzle 1 = 2026-08-20), or null if earlier. */
function chainleNumber(date: string): number | null {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return null
  const num = Math.round((Date.UTC(y, m - 1, d) - CHAINLE_EPOCH) / 86400000) + 1
  return num >= 1 ? num : null
}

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
  const num = chainleNumber(date)
  return num ? `${label}, puzzle ${num}` : label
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

/** Traces a capsule/rounded-rectangle path compatible with older Canvas contexts. */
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

/** Computes link dimensions from pitch. */
function linkDims(pitch: number) {
  const len = pitch * 1.62
  const height = len * 0.6
  const wire = Math.max(1.4, height * 0.2)
  return { len, height, wire }
}

/** Traces a centered capsule outline for a chain link. */
function traceCapsule(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.beginPath()
  roundedRect(ctx, -w / 2, -h / 2, w, h, Math.min(w, h) / 2)
}

/** Draws an upright oval chain link with 5-stop metallic shading and top specular highlight. */
function drawOvalLink(ctx: CanvasRenderingContext2D, dims: ReturnType<typeof linkDims>, palette: LinkPalette) {
  const rw = dims.len - dims.wire
  const rh = dims.height - dims.wire
  traceCapsule(ctx, rw, rh)
  ctx.lineWidth = dims.wire + 1.4
  ctx.strokeStyle = palette.edge
  ctx.stroke()

  const grad = ctx.createLinearGradient(0, -dims.height / 2, 0, dims.height / 2)
  grad.addColorStop(0, palette.light)
  grad.addColorStop(0.32, palette.mid)
  grad.addColorStop(0.62, palette.dark)
  grad.addColorStop(0.85, palette.mid)
  grad.addColorStop(1, palette.dark)
  traceCapsule(ctx, rw, rh)
  ctx.lineWidth = dims.wire
  ctx.strokeStyle = grad
  ctx.stroke()

  ctx.save()
  ctx.beginPath()
  ctx.rect(-dims.len, -dims.height, dims.len * 2, dims.height * 0.92)
  ctx.clip()
  traceCapsule(ctx, rw, rh - dims.wire * 0.35)
  ctx.translate(0, -dims.wire * 0.18)
  ctx.lineWidth = Math.max(0.6, dims.wire * 0.26)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
  ctx.stroke()
  ctx.restore()
}

/** Draws an edge-on flat pin link with center slot and top specular highlight. */
function drawPinLink(ctx: CanvasRenderingContext2D, dims: ReturnType<typeof linkDims>, palette: LinkPalette) {
  const pw = dims.len
  const ph = dims.wire * 1.8
  traceCapsule(ctx, pw + 1.4, ph + 1.4)
  ctx.fillStyle = palette.edge
  ctx.fill()

  const grad = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2)
  grad.addColorStop(0, palette.light)
  grad.addColorStop(0.45, palette.mid)
  grad.addColorStop(1, palette.dark)
  traceCapsule(ctx, pw, ph)
  ctx.fillStyle = grad
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(-pw / 2 + dims.wire * 1.1, 0)
  ctx.lineTo(pw / 2 - dims.wire * 1.1, 0)
  ctx.lineWidth = Math.max(0.5, dims.wire * 0.32)
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(40, 52, 58, 0.55)'
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-pw / 2 + ph * 0.5, -ph * 0.26)
  ctx.lineTo(pw / 2 - ph * 0.5, -ph * 0.26)
  ctx.lineWidth = Math.max(0.5, dims.wire * 0.2)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
  ctx.stroke()
}

/** Draws the mounting collar and shackle ring (back pass or clipped front pass). */
function drawMount(
  ctx: CanvasRenderingContext2D,
  pt: { x: number; y: number },
  angle: number,
  dims: ReturnType<typeof linkDims>,
  frontOnly: boolean,
) {
  const r = dims.height * 0.36
  ctx.save()
  ctx.translate(pt.x, pt.y)
  ctx.rotate(angle)
  if (!frontOnly) {
    ctx.beginPath()
    roundedRect(ctx, -dims.wire * 1.6, -dims.height * 0.62, dims.wire * 1.9, dims.height * 1.24, 2)
    const plateGrad = ctx.createLinearGradient(-dims.wire, 0, dims.wire, 0)
    plateGrad.addColorStop(0, STEEL.dark)
    plateGrad.addColorStop(0.5, STEEL.mid)
    plateGrad.addColorStop(1, STEEL.dark)
    ctx.fillStyle = plateGrad
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = STEEL.edge
    ctx.stroke()
  }
  ctx.save()
  if (frontOnly) {
    ctx.beginPath()
    ctx.rect(-r * 2, -r * 2, r * 4, r * 2)
    ctx.clip()
  }
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.45, r, 0, 0, Math.PI * 2)
  ctx.lineWidth = dims.wire * 1.15 + 1.2
  ctx.strokeStyle = STEEL.edge
  ctx.stroke()
  const ringGrad = ctx.createLinearGradient(0, -r, 0, r)
  ringGrad.addColorStop(0, STEEL.light)
  ringGrad.addColorStop(0.5, STEEL.mid)
  ringGrad.addColorStop(1, STEEL.dark)
  ctx.lineWidth = dims.wire * 1.15
  ctx.strokeStyle = ringGrad
  ctx.stroke()
  ctx.restore()
  ctx.restore()
}

type LinkPose = { k: number; x: number; y: number; angle: number }

/** Renders the complete chain scene with unified shadows, shackles, interlocking links, and brass heat glow. */
function drawChainScene(
  ctx: CanvasRenderingContext2D,
  poses: LinkPose[],
  pitch: number,
  mountA: { x: number; y: number },
  mountB: { x: number; y: number },
  joined: boolean,
  perSide: number,
  heat: number,
  dark: boolean,
) {
  const dims = linkDims(pitch)
  const baseAng = Math.atan2(mountB.y - mountA.y, mountB.x - mountA.x)
  const paletteFor = (p: LinkPose) => (joined && p.k === perSide - 1 ? BRASS : STEEL)
  const ovals = poses.filter((p) => p.k % 2 === 0)
  const pins = poses.filter((p) => p.k % 2 === 1)

  if (heat > 0.01) {
    const tips = poses.filter((p) => p.k === perSide - 1)
    const center =
      tips.length === 2
        ? { x: (tips[0]!.x + tips[1]!.x) / 2, y: (tips[0]!.y + tips[1]!.y) / 2 }
        : { x: (mountA.x + mountB.x) / 2, y: (mountA.y + mountB.y) / 2 }
    const rad = dims.len * (2.2 + heat * 1.5)
    const grad = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, rad)
    grad.addColorStop(0, `rgba(245, 190, 80, ${0.55 * heat})`)
    grad.addColorStop(1, 'rgba(245, 190, 80, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(center.x - rad, center.y - rad, rad * 2, rad * 2)
  }

  ctx.save()
  ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(29, 43, 48, 0.22)'
  ctx.shadowBlur = dims.wire * 2.4
  ctx.shadowOffsetY = dims.height * 0.28
  ctx.globalAlpha = 0.5
  for (const p of poses) {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(p.angle)
    traceCapsule(ctx, dims.len - dims.wire, p.k % 2 === 0 ? dims.height - dims.wire : dims.wire * 1.4)
    ctx.lineWidth = dims.wire
    ctx.strokeStyle = dark ? 'rgba(0, 0, 0, 0.7)' : 'rgba(29, 43, 48, 0.35)'
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()

  drawMount(ctx, mountA, baseAng, dims, false)
  drawMount(ctx, mountB, baseAng + Math.PI, dims, false)

  for (const p of ovals) {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(p.angle)
    drawOvalLink(ctx, dims, paletteFor(p))
    ctx.restore()
  }
  for (const p of pins) {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(p.angle)
    drawPinLink(ctx, dims, paletteFor(p))
    ctx.restore()
  }
  for (const p of ovals) {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(p.angle)
    ctx.beginPath()
    const cap = dims.height * 0.66
    ctx.rect(dims.len / 2 - cap, -dims.height, cap + 2, dims.height)
    ctx.rect(-dims.len / 2 - 2, -dims.height, cap + 2, dims.height)
    ctx.clip()
    drawOvalLink(ctx, dims, paletteFor(p))
    ctx.restore()
  }

  drawMount(ctx, mountA, baseAng, dims, true)
  drawMount(ctx, mountB, baseAng + Math.PI, dims, true)
}

/** Interactive Verlet-physics chain canvas between two plates or mounts. */
function ChainCanvas({
  links,
  animate,
  still = false,
  hero = false,
  className = '',
  mounts,
  onLatch,
  onSettle,
  onLink,
}: {
  links: { a: number; b: number } | null
  animate: boolean
  still?: boolean
  hero?: boolean
  className?: string
  mounts?: { a: MountSpec; b: MountSpec }
  onLatch?: () => void
  onSettle?: (joined: boolean) => void
  onLink?: (n: number) => void
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const callbacksRef = useRef({ onLatch, onSettle, onLink })
  useEffect(() => {
    callbacksRef.current = { onLatch, onSettle, onLink }
  })
  const target = links ?? { a: 0, b: 0 }

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!wrap || !canvas || !ctx) return

    const pad = 44
    const stepDt = 1 / 120
    const feedMs = 92
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let w = 0
    let h = 0
    let mountA = { x: 0, y: 0 }
    let mountB = { x: 0, y: 0 }
    let pitch = 10
    let perSide = 8
    let sides: [ChainNode[], ChainNode[]] = [[], []]
    let joined = false
    let closingAt: number | null = null
    let settledAt: number | null = null
    let announced = false
    let heat = 0
    let ring = 1
    let ringAt = { x: 0, y: 0 }
    let sparks: Spark[] = []
    let held: { side: 0 | 1; idx: number } | null = null
    let holdAt = { x: 0, y: 0 }
    let grabAt = { x: 0, y: 0 }
    let fedA = animate ? 0 : target.a
    let fedB = animate ? 0 : target.b
    let nextFeed = performance.now() + 45
    let acc = 0
    let clock = 0
    let raf = 0
    let lastT = performance.now()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')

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
      const v = kick ? pitch * 0.45 : 0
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
      const reach =
        count >= perSide
          ? halfSpan
          : Math.min(count * pitch * (0.955 + (1 - sag) * 0.035), halfSpan - pitch * 0.5)
      const tx = m.x + d.x * reach
      const ty = m.y + d.y * reach
      const rate = 0.16 / 14
      tip.x += (tx - tip.x) * rate
      tip.y += (ty - tip.y) * rate
    }

    const stretchFor = (s: 0 | 1) => (held && (joined || held.side === s) ? 1.07 : 1)

    const clampHold = (hNode: { side: 0 | 1; idx: number }, pt: { x: number; y: number }) => {
      const other: 0 | 1 = hNode.side === 0 ? 1 : 0
      const maxLen = pitch * stretchFor(hNode.side) * 0.985
      const limits: [{ x: number; y: number }, number][] = [[hNode.side === 0 ? mountA : mountB, hNode.idx * maxLen]]
      if (joined) {
        const countA = sides[hNode.side].length - 1
        const countB = sides[other].length - 1
        limits.push([other === 0 ? mountA : mountB, (countA - hNode.idx + countB) * maxLen])
      }
      const res = { ...pt }
      for (let i = 0; i < 6; i++) {
        for (const [anchor, rad] of limits) {
          const dx = res.x - anchor.x
          const dy = res.y - anchor.y
          const dist = Math.hypot(dx, dy)
          if (dist > rad) {
            res.x = anchor.x + (dx / dist) * rad
            res.y = anchor.y + (dy / dist) * rad
          }
        }
      }
      return res
    }

    const substep = () => {
      clock += stepDt
      const g = 1500 * stepDt * stepDt
      const wind = still ? 0 : 1
      for (const s of [0, 1] as const) {
        const list = sides[s]
        const d = dir(s)
        const sag = Math.max(0.06, Math.abs(d.x))
        for (let i = 1; i < list.length; i++) {
          const n = list[i]!
          const vx = (n.x - n.px) * 0.991
          const vy = (n.y - n.py) * 0.991
          const breeze = Math.sin(clock * 1.7 + i * 0.55 + s * 2) * 0.012 * wind
          n.px = n.x
          n.py = n.y
          n.x += vx - d.y * breeze
          n.y += vy + g * sag + d.x * breeze
        }
      }
      const clampedHold = held ? clampHold(held, holdAt) : null
      for (let iter = 0; iter < 14; iter++) {
        if (held && clampedHold) {
          const n = sides[held.side][held.idx]
          if (n) {
            n.x += (clampedHold.x - n.x) * 0.45
            n.y += (clampedHold.y - n.y) * 0.45
          }
        }
        for (const s of [0, 1] as const) {
          const list = sides[s]
          if (list.length === 0) continue
          const m = s === 0 ? mountA : mountB
          list[0]!.x = m.x
          list[0]!.y = m.y
          const maxLen = pitch * stretchFor(s)
          for (let i = 0; i < list.length - 1; i++) {
            const a = list[i]!
            const b = list[i + 1]!
            const dx = b.x - a.x
            const dy = b.y - a.y
            const dist = Math.hypot(dx, dy) || 1e-4
            if (dist >= pitch && dist <= maxLen) continue
            const diff = (dist - (dist > maxLen ? maxLen : pitch)) / dist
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
      }
    }

    const latchJoin = (now: number) => {
      joined = true
      heat = 1
      ring = 0
      settledAt = now
      const tipA = sides[0][sides[0].length - 1]
      const tipB = sides[1][sides[1].length - 1]
      const cx = tipA && tipB ? (tipA.x + tipB.x) / 2 : (mountA.x + mountB.x) / 2
      const cy = tipA && tipB ? (tipA.y + tipB.y) / 2 : (mountA.y + mountB.y) / 2
      ringAt = { x: cx, y: cy }
      sparks = Array.from({ length: 34 }, () => {
        const ang = Math.random() * Math.PI * 2
        const spd = 420 * (0.35 + Math.random() * 0.9)
        const maxLife = 0.45 + Math.random() * 0.5
        return {
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - spd * 0.25,
          life: maxLife,
          maxLife,
        }
      })
      callbacksRef.current.onLatch?.()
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
      const mult = vertical || mounts ? Math.max(1, Math.ceil(span / 2 / 8 / 15)) : 1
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
      const mult = perSide / 8
      const willJoin = target.a >= 8 && target.b >= 8
      if (animate && (fedA < target.a || fedB < target.b)) {
        if (now >= nextFeed) {
          if (fedA < target.a) {
            fedA++
            for (let i = 0; i < mult; i++) addNode(0, true)
          }
          if (fedB < target.b) {
            fedB++
            for (let i = 0; i < mult; i++) addNode(1, true)
          }
          callbacksRef.current.onLink?.(Math.max(fedA, fedB) - 1)
          nextFeed = now + feedMs
        }
      } else if (animate && !joined && !settledAt) {
        if (willJoin) {
          if (mounts) {
            latchJoin(now)
          } else {
            if (closingAt === null) closingAt = now
            const tipA = sides[0][sides[0].length - 1]
            const tipB = sides[1][sides[1].length - 1]
            const gap = tipA && tipB ? Math.hypot(tipB.x - tipA.x, tipB.y - tipA.y) : Infinity
            if (gap < pitch * 0.4 || now - closingAt > 700) latchJoin(now)
          }
        } else {
          settledAt = now
        }
      }

      if (animate && settledAt !== null && !announced) {
        const waitMs = joined ? 850 : target.a + target.b === 0 ? 250 : 520
        if (now - settledAt >= waitMs) {
          announced = true
          callbacksRef.current.onSettle?.(joined)
        }
      }

      if (!still) {
        acc = Math.min(acc + dt, 0.1)
        while (acc >= stepDt) {
          substep()
          acc -= stepDt
        }
      }
      heat *= Math.exp(-dt * 1.3)
      if (hero && joined && heat < 0.5) heat = 0.5
      if (ring < 1) ring = Math.min(1, ring + dt / 0.75)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const feeding = animate && (fedA < target.a || fedB < target.b || (willJoin && !joined))
      if (!joined && !feeding) {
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

      const poses: LinkPose[] = []
      for (const s of [0, 1] as const) {
        const list = sides[s]
        for (let i = 0; i < list.length - 1; i++) {
          const a = list[i]!
          const b = list[i + 1]!
          poses.push({
            k: i,
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
            angle: Math.atan2(b.y - a.y, b.x - a.x),
          })
        }
      }
      drawChainScene(ctx, poses, pitch, mountA, mountB, joined, perSide, heat, mq.matches)

      if (ring < 1) {
        const len = linkDims(pitch).len
        ctx.save()
        ctx.beginPath()
        ctx.arc(ringAt.x, ringAt.y, len * (0.4 + ring * 2.4), 0, Math.PI * 2)
        ctx.lineWidth = 2 * (1 - ring)
        ctx.strokeStyle = `rgba(214, 150, 40, ${0.6 * (1 - ring)})`
        ctx.stroke()
        ctx.restore()
      }

      if (sparks.length > 0) {
        ctx.save()
        ctx.lineCap = 'round'
        for (const sp of sparks) {
          sp.vy += 900 * dt
          sp.vx *= 0.985
          sp.x += sp.vx * dt
          sp.y += sp.vy * dt
          sp.life -= dt
          if (sp.life <= 0) continue
          const t = sp.life / sp.maxLife
          ctx.beginPath()
          ctx.moveTo(sp.x, sp.y)
          ctx.lineTo(sp.x - sp.vx * 0.028, sp.y - sp.vy * 0.028)
          ctx.lineWidth = 1 + t * 1.6
          ctx.strokeStyle = `rgba(${230 + 25 * t}, ${150 + 80 * t}, ${40 + 120 * t}, ${t})`
          ctx.stroke()
        }
        sparks = sparks.filter((sp) => sp.life > 0)
        ctx.restore()
      }

      if (!still) raf = requestAnimationFrame(render)
    }

    const toLocal = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const hitR = () => Math.max(24, linkDims(pitch).height * 1.1)
    const onDown = (e: PointerEvent) => {
      if (still) return
      const pt = toLocal(e)
      let best: { side: 0 | 1; idx: number; dist: number } | null = null
      const limit = hitR()
      for (const s of [0, 1] as const) {
        sides[s].forEach((n, idx) => {
          if (idx === 0) return
          const d = Math.hypot(n.x - pt.x, n.y - pt.y)
          if (d < limit && (!best || d < best.dist)) best = { side: s, idx, dist: d }
        })
      }
      if (best) {
        held = { side: (best as { side: 0 | 1 }).side, idx: (best as { idx: number }).idx }
        holdAt = grabAt = pt
        chainleSfx('grab')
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
        const limit = hitR()
        const near = ([0, 1] as const).some((s) =>
          sides[s].some((n, i) => i > 0 && Math.hypot(n.x - pt.x, n.y - pt.y) < limit),
        )
        canvas.style.cursor = near ? 'grab' : ''
      }
    }
    const onUp = (e: PointerEvent) => {
      if (!held) return
      held = null
      const pull = Math.min(1, Math.hypot(holdAt.x - grabAt.x, holdAt.y - grabAt.y) / (pitch * 6))
      if (pull > 0.12) chainleSfx('jangle', pull)
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
      canvas.style.cursor = ''
    }

    rebuild()
    render(performance.now())
    const onScheme = () => {
      if (still) render(performance.now())
    }
    mq.addEventListener('change', onScheme)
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
      mq.removeEventListener('change', onScheme)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
    }
  }, [target.a, target.b, animate, still, hero, mounts])

  return (
    <div ref={wrapRef} className={className} style={{ position: 'relative' }}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: -44,
          top: -44,
          pointerEvents: still ? 'none' : 'auto',
          touchAction: 'none',
        }}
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
function AnimatedNumber({
  to,
  from = 0,
  duration = 0.8,
  instant = false,
}: {
  to: number
  from?: number
  duration?: number
  instant?: boolean
}) {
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
  return <>{instant || reduced ? to : val}</>
}

/** Renders the mute switch, which keeps chainle.io's "Mute sound" wording and its saved choice. */
function MuteSwitch() {
  const on = useMute(chainleMute)
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!on}
      className="chainle-btn chainle-btn--secondary"
      onClick={() => chainleMute.set(!on)}
    >
      {on ? 'Mute sound' : 'Unmute sound'}
    </button>
  )
}

/** Fixed anchor points for the 3 trio chains, kept stable so the chain canvas effect never restarts on re-render. */
const TALLY_MOUNTS = [0, 1, 2].map((j) => ({ a: { x: 0.1 + j * 0.4, y: 0.05 }, b: { x: 0.5, y: 0.95 } }))
const SPAN_MOUNTS = [0, 1, 2].map((j) => ({ a: { x: (j + 0.5) / 3, y: 0, offsetY: 60 }, b: { x: 0.5, y: 1, offsetY: -60 } }))

export default function ChainlePlay({ puzzle }: { puzzle: ChainlePuzzle }) {
  const key = runKey('chainle', puzzle.date, puzzle.date)
  const pendingKey = 'pending-result:' + key
  const pending = useRef(false)
  const [moves, setMoves] = useState<string[] | null>(null)
  const [started, setStarted] = useState(false)
  const [served, setServed] = useState<{ run: string; points: number[] }>({ run: '', points: [] })
  const [revealedIdx, setRevealedIdx] = useState<number | null>(null)
  const [linking, setLinking] = useState(false)
  const finaleTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(finaleTimer.current), [])
  const [latched, setLatched] = useState(false)
  const [freshFinal, setFreshFinal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const [guess, setGuess] = useState('')
  const [notice, setNotice] = useState('')
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null)
  const [finePointer] = useState(() => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches)
  const shakeRef = useRef<HTMLDivElement>(null)
  const inputShakeRef = useRef<HTMLInputElement>(null)

  function triggerShake() {
    chainleSfx('error')
    const el = shakeRef.current ?? inputShakeRef.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-9px)' },
        { transform: 'translateX(8px)' },
        { transform: 'translateX(-6px)' },
        { transform: 'translateX(4px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 380, easing: 'cubic-bezier(0.36, 0.07, 0.19, 0.97)' },
    )
  }

  // Like chainle.io's buttons, a mouse hover ticks and a press clicks.
  useEffect(() => {
    const btn = (t: EventTarget | null) => (t instanceof Element ? t.closest('.chainle-btn:not(:disabled)') : null)
    const over = (e: PointerEvent) => {
      const b = e.pointerType === 'mouse' ? btn(e.target) : null
      if (b && !(e.relatedTarget instanceof Node && b.contains(e.relatedTarget))) chainleSfx('hover')
    }
    const press = (e: MouseEvent) => btn(e.target) && chainleSfx('press')
    document.addEventListener('pointerover', over)
    document.addEventListener('click', press)
    return () => {
      document.removeEventListener('pointerover', over)
      document.removeEventListener('click', press)
    }
  }, [])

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
    const timer = setTimeout(() => setLinking(false), 2200)
    return () => clearTimeout(timer)
  }, [linking])

  useEffect(() => {
    if (!copiedLabel) return
    const timer = setTimeout(() => setCopiedLabel(null), 2200)
    return () => clearTimeout(timer)
  }, [copiedLabel])

  const points = (moves ?? []).map((word, i) =>
    puzzle.scoring ? (served.run === run ? (served.points[i] ?? null) : null) : chainlePoints(puzzle.pairs[i]!, word),
  )
  const finishedScore = chainleOutcome(points, revealedIdx !== null)?.score
  useEffect(() => {
    if (!moves || finishedScore === undefined) return
    // A restored run skips the last reveal, but only a locally pending result needs to be sent.
    try {
      if (!pending.current && localStorage.getItem(pendingKey) !== '1') return
    } catch {
      if (!pending.current) return
    }
    logResult('chainle', finishedScore, 5, puzzle.date, { moves, sourceDate: puzzle.date })
    pending.current = false
    try {
      localStorage.removeItem(pendingKey)
    } catch {}
  }, [finishedScore, moves, pendingKey, puzzle.date])

  if (!moves) return <p className="chainle-board">Loading round…</p>

  if (moves.length === 0 && !started && revealedIdx === null) {
    return (
      <section className="chainle-board chainle-home">
        <h1 className="chainle-span chainle-span--hero" aria-label="Chainle">
          <span className="chainle-plate chainle-plate--left">
            <FitWord className="chainle-plate__word" word="chain" />
          </span>
          <span className="chainle-gap-wrap">
            <ChainCanvas className="chainle-gap" links={{ a: 8, b: 8 }} animate hero />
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
          <button
            type="button"
            className="chainle-btn chainle-btn--primary"
            onClick={() => {
              chainleSfx('arrive')
              setStarted(true)
            }}
          >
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
          <MuteSwitch />
        </div>
      </section>
    )
  }

  const total = points.reduce<number>((a, b) => a + (b ?? 0), 0)
  const ready = !points.includes(null)
  const shown = ready ? String(total) : '…'

  const activeIdx = revealedIdx !== null ? revealedIdx : moves.length
  const round = activeIdx < 5 ? puzzle.pairs[activeIdx] : undefined
  const isRevealed = revealedIdx !== null && revealedIdx < moves.length
  const revealedWord = isRevealed ? moves[revealedIdx]! : ''
  const revealedPts = isRevealed ? (points[revealedIdx] ?? 0) : 0
  const roundLinks = isRevealed ? pointsToLinks(revealedPts) : 0

  const emojis = points.map((n) => SHARE_TIERS.find(([min]) => (n ?? 0) >= min)?.[1] ?? '🟥').join('')
  const num = chainleNumber(puzzle.date)
  const shareTitle = num ? `Chainle #${num}` : `Chainle · ${puzzle.date}`
  const share = `${shareTitle} · ${total.toLocaleString('en-US')} 🔗\n${emojis}\nsfjc.dev/games/chainle`

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!round || busy || isRevealed) return
    const raw = guess.trim().toLowerCase()
    if (!raw) {
      triggerShake()
      return setNotice('Type a word first.')
    }
    if (/\s/.test(raw)) {
      triggerShake()
      return setNotice('One word only.')
    }
    if (!/^[a-z]+$/.test(raw)) {
      triggerShake()
      return setNotice('Letters only.')
    }

    const next = [...moves!, raw]
    if (puzzle.scoring) {
      setBusy(true)
      const judged = await judge(puzzle.date, next)
      setBusy(false)
      if (!judged.points || judged.refused) {
        triggerShake()
        return setNotice(judged.refused ?? judged.error ?? 'Could not score the guess.')
      }
      setServed({ run: next.join(' '), points: judged.points })
    }

    setNotice('')
    chainleSfx('cast')
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setLatched(false)
    setLinking(!reduced)
    setMoves(next)
    setRevealedIdx(moves!.length)
    pending.current = next.length === 5
    try {
      if (pending.current) localStorage.setItem(pendingKey, '1')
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
          <span className="chainle-final__of">of 5000</span>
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
                        mounts={TALLY_MOUNTS[j]!}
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
                setCopiedLabel('Copied!')
              } catch {
                setCopiedLabel("Couldn't copy")
                setNotice(share)
              }
            }}
          >
            {copiedLabel ?? 'Share'}
          </button>
          <Link href="/games/chainle/archive" className="chainle-btn chainle-btn--secondary">
            Browse archive
          </Link>
          <MuteSwitch />
        </div>
        <p role="status" className="chainle-note">
          {notice}
        </p>
      </section>
    )
  }

  // A chain that settles unlatched slackens, or misses outright when no link was made.
  const settle = (joined: boolean) => {
    setLinking(false)
    if (!joined) chainleSfx(roundLinks === 0 ? 'miss' : 'slack')
  }
  const chainleLink = (n: number) => chainleSfx('link', n)
  const format = FORMAT_INFO.find((f) => f.count === round.anchors.length) ?? FORMAT_INFO[0]
  const isOne = round.anchors.length === 1
  const isTrio = round.anchors.length === 3
  const showHint = !puzzle.pairs.slice(0, activeIdx).some((p) => p.anchors.length === round.anchors.length)
  const inputProps: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { value: string } = {
    form: 'chainle-ask-form',
    value: guess,
    autoFocus: finePointer,
    autoComplete: 'off',
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: 64,
    'aria-label': 'Your word',
    readOnly: busy || isRevealed,
    onChange: (e) => {
      setGuess(e.target.value)
      chainleSfx('key')
      if (notice) setNotice('')
    },
  }

  return (
    <section
      className={`chainle-board chainle-round${isOne || isTrio ? ' chainle-round--plate' : ''}${showHint ? ' chainle-round--hint' : ''}`}
    >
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
                  mounts={SPAN_MOUNTS[j]!}
                  animate={isRevealed}
                  {...(j === 0 && { onLink: chainleLink, onLatch: () => chainleSfx('latch'), onSettle: settle })}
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
              ref={shakeRef}
              className={`chainle-plate chainle-trio-span__answer${isRevealed ? '' : ' chainle-plate--input'}`}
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
          <div className={`chainle-plate chainle-plate--left${latched ? ' chainle-plate--latch-left' : ''}`}>
            <FitWord className="chainle-plate__word" word={round.anchors[0]!} />
          </div>
          <div className="chainle-gap-wrap">
            <ChainCanvas
              className="chainle-gap"
              links={isRevealed ? { a: roundLinks, b: roundLinks } : null}
              animate={isRevealed}
              onLink={chainleLink}
              onLatch={() => {
                chainleSfx('latch')
                setLatched(true)
              }}
              onSettle={settle}
            />
          </div>
          <div
            ref={isOne ? shakeRef : undefined}
            className={`chainle-plate chainle-plate--right${latched ? ' chainle-plate--latch-right' : ''}${isOne && !isRevealed ? ' chainle-plate--input' : ''}`}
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
                  ref={inputShakeRef}
                  className="chainle-ask__input"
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
                  if (revealedIdx === 4) {
                    setFreshFinal(true)
                    finaleTimer.current = setTimeout(() => chainleSfx('finale', total / 5000), 1650)
                  } else chainleSfx('arrive')
                  setLatched(false)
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
        <MuteSwitch />
      </div>
    </section>
  )
}
