'use client'

/*
 * Pointer toys for the seasonal doodles. An Ornament hangs on a string and swings like a damped pendulum when a mouse
 * brushes it (harder swats swing it further) or a finger taps it, ringing with its material's sound. A Toy is a
 * margin doodle that wiggles and sounds when touched and, given a second drawing, swaps to it; once every visible toy
 * in its ToyBox has swapped, the box chimes and they all swap back.
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
} from 'react'
import { ring, type Material } from './sfx'

/** Gravity in px/s², tuned so a 100 px string swings about once every 1.3 s. */
const G = 2400
/** Velocity damping per second: a hard swat settles in about 4 s. */
const DAMP = 1
/** Caps the spin at 5 rad/s (a swing of about 50 degrees on a short string) and the swing at about 70 degrees. */
const MAX_TH = 1.2
const MAX_W = 5
/** Share of the mouse's speed along the swing that becomes bob speed: a 750 px/s brush swings about 20 degrees. */
const TRANSFER = 0.22

let vx = 0
let vy = 0
let lx = 0
let ly = 0
let lt = -1e9
let tracking = false

/** Returns the mouse's velocity in px/s, or 0 once it has rested for 100 ms (so a swinging doodle meeting a still mouse
 * gets no stale push). */
const speed = (): [number, number] => (performance.now() - lt > 100 ? [0, 0] : [vx, vy])

/** Tracks the mouse's smoothed velocity in px/s on the window, once, so a hit knows how hard it was. */
function trackPointer() {
  if (tracking || typeof window === 'undefined') return
  tracking = true
  window.addEventListener(
    'pointermove',
    (e) => {
      const dt = e.timeStamp - lt
      if (dt > 0 && dt < 120) {
        vx = 0.5 * vx + (0.5 * (e.clientX - lx) * 1000) / dt
        vy = 0.5 * vy + (0.5 * (e.clientY - ly) * 1000) / dt
      } else {
        vx = 0
        vy = 0
      }
      lx = e.clientX
      ly = e.clientY
      lt = e.timeStamp
    },
    { passive: true },
  )
}

/** Returns whether the visitor asked the OS for less motion. */
const still = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The notebook icons' ink and pastel fills, shared by every seasonal doodle. */
export const INK = '#1a1a1a'
export const RED = '#e45a4f'
export const PINK = '#f4a6b7'
export const ORANGE = '#f4a259'
export const GREEN = '#9fd3a8'
export const DARK_GREEN = '#6fae7e'
export const YELLOW = '#f7da21'
export const BLUE = '#a7c7e7'
export const PURPLE = '#b39ddb'
export const BROWN = '#b48a5a'
export const GRAY = '#cfc7bd'
export const PAPER = '#fdf8ef'
export const WHITE = '#ffffff'

/** Places a hat on the sfjc.dev logo's first letter, sized in em so it fits the logo at every breakpoint. */
export const HAT: CSSProperties = {
  position: 'absolute',
  left: '-0.2em',
  top: '-0.3em',
  width: '0.85em',
  rotate: '-20deg',
}

/** Shared SVG stroke attributes for every doodle, matching the notebook icons. */
export const pen = {
  fill: 'none',
  stroke: INK,
  strokeWidth: 2.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

type OrnamentProps = {
  /** Unique key for the sound's rate limit. */
  id: string
  /** String length in px from the anchor to the top of the drawing. */
  len: number
  /** Drawing box width and height in px; the drawing hangs from its top center. */
  w: number
  h: number
  material: Material
  /** 0 small and bright to 1 big and low; defaults to the drawing's size. */
  size?: number | undefined
  style?: CSSProperties | undefined
  className?: string | undefined
  /** Seconds to offset the idle sway so neighbors drift apart. */
  delay?: number | undefined
  children: ReactNode
}

/**
 * Draws a doodle hanging from a string whose anchor sits at the wrapper's top center. The wrapper keeps the idle CSS
 * sway; an inner layer adds the pendulum swing, so both rotate about the anchor.
 */
export function Ornament({ id, len, w, h, material, size, style, className, delay, children }: OrnamentProps) {
  const layer = useRef<HTMLDivElement>(null)
  const s = useRef({ th: 0, w: 0, raf: 0, t: 0, push: -1e9, rang: -1e9 })
  const L = len + h / 2
  const sz = size ?? Math.min(1, Math.max(0, (Math.max(w, h) - 24) / 56))

  useEffect(() => {
    trackPointer()
    const st = s.current
    return () => {
      cancelAnimationFrame(st.raf)
      st.raf = 0
    }
  }, [])

  /** Advances the pendulum to `now` in small steps and draws it, stopping once it has settled. */
  const frame = (now: number) => {
    const st = s.current
    let dt = Math.min(0.05, (now - st.t) / 1000)
    st.t = now
    while (dt > 0) {
      const h1 = Math.min(dt, 1 / 240)
      st.w += (-(G / L) * Math.sin(st.th) - DAMP * st.w) * h1
      st.th = Math.max(-MAX_TH, Math.min(MAX_TH, st.th + st.w * h1))
      dt -= h1
    }
    const done = Math.abs(st.th) < 0.002 && Math.abs(st.w) < 0.01
    if (layer.current) layer.current.style.transform = done ? '' : `rotate(${st.th}rad)`
    st.raf = done ? 0 : requestAnimationFrame(frame)
  }

  /** Adds `dw` rad/s of spin, starts the swing if it was resting, and rings when the hit was real. */
  const kick = (dw: number, force: number) => {
    const st = s.current
    const now = performance.now()
    if (Math.abs(dw) > 0.12 && now - st.rang > 220) {
      st.rang = now
      ring(id, material, sz, force)
    }
    const cap = still() ? MAX_W / 3 : MAX_W
    st.w = Math.max(-cap, Math.min(cap, st.w + (still() ? dw / 2 : dw)))
    if (!st.raf) {
      st.t = now
      st.raf = requestAnimationFrame(frame)
    }
  }

  /** Pushes the ornament along the mouse's motion, at most every 80 ms while it brushes past. */
  const brush = (e: RPointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const st = s.current
    const now = performance.now()
    if (now - st.push < 80) return
    st.push = now
    const [x, y] = speed()
    const tang = x * Math.cos(st.th) + y * Math.sin(st.th)
    kick((-TRANSFER * tang) / L, Math.min(1, Math.hypot(x, y) / 1600))
  }

  /** Swings the ornament from a finished tap or click (not a scroll swipe), away from the side it landed on. */
  const tap = (e: RMouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    const dir = e.clientX < r.left + r.width / 2 ? -1 : 1
    kick((dir * 200) / L, 0.7)
  }

  return (
    <div
      aria-hidden
      className={`season-sway absolute ${className ?? ''}`}
      style={{ ...style, width: w, animationDelay: delay ? `${-delay}s` : undefined }}
    >
      <div ref={layer} style={{ transformOrigin: '50% 0' }}>
        <svg viewBox={`0 0 ${w} ${len + h}`} width={w} height={len + h} className="block overflow-visible" {...pen}>
          <path d={`M${w / 2} 0 V${len + 2}`} strokeWidth={1.6} />
          <g
            transform={`translate(0 ${len})`}
            style={{ pointerEvents: 'auto' }}
            onPointerEnter={brush}
            onPointerMove={brush}
            onClick={tap}
          >
            <rect width={w} height={h} fill="transparent" stroke="none" />
            {children}
          </g>
        </svg>
      </div>
    </div>
  )
}

type Box = { epoch: number; add: (el: Element) => () => void; flip: (el: Element) => void }

const BoxCtx = createContext<Box | null>(null)

/** Groups toys so that once every visible one has swapped drawings, they all chime and swap back together. */
export function ToyBox({ id, children }: { id: string; children: ReactNode }) {
  const [epoch, setEpoch] = useState(0)
  const els = useRef(new Set<Element>())
  const done = useRef(new Set<Element>())
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const box = useMemo<Box>(
    () => ({
      epoch,
      add: (el) => {
        els.current.add(el)
        return () => {
          els.current.delete(el)
          done.current.delete(el)
        }
      },
      flip: (el) => {
        done.current.add(el)
        const shown = [...els.current].filter((e) => e.getClientRects().length > 0)
        if (!shown.every((e) => done.current.has(e))) return
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => {
          done.current.clear()
          ring(`${id}:reset`, 'sparkle', 0.2, 0.6)
          setEpoch((n) => n + 1)
        }, 1400)
      },
    }),
    [epoch, id],
  )
  return <BoxCtx.Provider value={box}>{children}</BoxCtx.Provider>
}

type ToyProps = {
  id: string
  material: Material
  size?: number | undefined
  /** viewBox of both drawings, and the rendered size in px. */
  viewBox: string
  w: number
  h: number
  style?: CSSProperties | undefined
  className?: string | undefined
  /** A second drawing the toy swaps to when touched (stays until its ToyBox resets). */
  alt?: ReactNode | undefined
  /** Material for the swap, when it should sound different from a plain touch. */
  altMaterial?: Material | undefined
  children: ReactNode
}

/** Draws a margin doodle that wiggles and sounds on a mouse brush or a tap, and swaps to `alt` if given. */
export function Toy({ id, material, size, viewBox, w, h, style, className, alt, altMaterial, children }: ToyProps) {
  const box = useContext(BoxCtx)
  const ref = useRef<SVGSVGElement>(null)
  const last = useRef(-1e9)
  const kind = useRef('mouse')
  const [flipped, setFlipped] = useState(-1)
  const on = !!alt && !!box && flipped === box.epoch
  const sz = size ?? Math.min(1, Math.max(0, (Math.max(w, h) - 24) / 70))

  useEffect(() => {
    trackPointer()
    return ref.current && alt && box ? box.add(ref.current) : undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps -- registers once per mount
  }, [])

  /**
   * Wiggles, sounds and swaps the toy on a mouse brush (`enter`) or a finished tap or click (a scroll swipe that
   * starts on it does nothing), at most every 600 ms (one wiggle's length).
   */
  const hit = (enter: boolean) => {
    if (enter && kind.current !== 'mouse') return
    const now = performance.now()
    if (now - last.current < 600) return
    last.current = now
    const swap = !!alt && !!box && !on
    ring(id, swap && altMaterial ? altMaterial : material, sz, Math.min(1, 0.4 + Math.hypot(...speed()) / 2000))
    const a = still() ? 0.4 : 1
    ref.current?.animate(
      [{}, { transform: `rotate(${-7 * a}deg) scale(${1 + 0.06 * a})` }, { transform: `rotate(${5 * a}deg)` }, {}],
      { duration: 600, easing: 'ease-in-out' },
    )
    if (swap && box) {
      setFlipped(box.epoch)
      if (ref.current) box.flip(ref.current)
    }
  }

  return (
    <div aria-hidden className={`absolute ${className ?? ''}`} style={style}>
      <svg
        ref={ref}
        viewBox={viewBox}
        width={w}
        height={h}
        className="block overflow-visible"
        style={{ pointerEvents: 'auto', cursor: 'pointer' }}
        onPointerEnter={(e) => {
          kind.current = e.pointerType
          hit(true)
        }}
        onPointerDown={(e) => (kind.current = e.pointerType)}
        onClick={() => hit(false)}
        {...pen}
      >
        {on ? alt : children}
      </svg>
    </div>
  )
}
