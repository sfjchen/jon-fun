/*
 * Draws the home page's seasonal sky on 1 full-screen canvas: falling branched snowflakes (or New Year's confetti), the
 * snow pile that grows each day and that visitors wipe away by hovering or dragging a finger, snow caps on the game
 * tiles that hovering or touching knocks off, and doodle fireworks.
 * The canvas never takes clicks: wiping reads window pointer and touch events, and fireworks launch from taps on
 * empty page space.
 */

import { playSound } from '@/lib/sound'

export type SkyMode = {
  /** Falling particles: snowflakes, New Year's confetti, or none. */
  fall: 'snow' | 'confetti' | 'none'
  /** Full pile height as a fraction of the viewport, or 0 for no pile. */
  pileTarget: number
  /** Whether the pile refills itself as snow falls. */
  pileGrows: boolean
  /** How hard it snows, from 0 to 1, which scales the flake count before the pile's own pull. */
  snow: number
  /** Fireworks: a midnight show, occasional bursts, or none. Taps always launch one while not 'none'. */
  fireworks: 'show' | 'occasional' | 'none'
  /**
   * Prefers-reduced-motion: about a third as many particles, falling at half speed without spinning, and a slower
   * fireworks show.
   */
  reduced: boolean
}

type Flake = {
  x: number
  y: number
  size: number
  speed: number
  sway: number
  phase: number
  rot: number
  spin: number
  alpha: number
  color: string
}
type Puff = { x: number; y: number; vx: number; vy: number; rot: number; life: number }
type Burst = { x: number; y: number; fromY: number; t: number; color: string; rays: number[] }

const COL = 6
const INK = '#1a1a1a'
const SNOW_INK = '107, 99, 89'
const COLORS = ['#e45a4f', '#9fd3a8', '#f7da21', '#a7c7e7', '#b39ddb']
const STORE = 'sfjc-season-pile'
/**
 * Time constant of the pile's refill in seconds: a wiped column closes 1 - e^(-t/4h) of its gap, about a fifth in an
 * hour and nearly all of it overnight, so a reopened page shows what the visitor cleared until they've been away a
 * while.
 */
const REFILL_TAU_S = 4 * 3600
const CAP_REFILL_S = 90
const TILES = 'main ul[data-arrows] > li'
const ROCKET_S = 0.7
const BURST_S = 1.6

/** Returns a random number in [a, b). */
function rand(a: number, b: number): number {
  return a + Math.random() * (b - a)
}

/** Strokes a 6-armed snowflake with a V of 2 short branches on each arm, so it never reads as a plus or an x. */
function snowflake(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rot: number) {
  const r = size / 2
  ctx.beginPath()
  for (let k = 0; k < 6; k++) {
    const a = rot + (k * Math.PI) / 3
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
    const bx = x + Math.cos(a) * r * 0.55
    const by = y + Math.sin(a) * r * 0.55
    for (const t of [-0.9, 0.9]) {
      ctx.moveTo(bx, by)
      ctx.lineTo(bx + Math.cos(a + t) * r * 0.36, by + Math.sin(a + t) * r * 0.36)
    }
  }
  ctx.stroke()
}

/** Fills a small round dot, used for snow clumps thrown up by wiping and firework tips. */
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

export class SeasonSky {
  private mode: SkyMode
  private w = 0
  private h = 0
  private pile: number[] = []
  private caps: number[] = []
  private capCanvas = document.createElement('canvas')
  private capCtx = this.capCanvas.getContext('2d')
  private capBox = ''
  private flakes: Flake[] = []
  private wiped = 0
  /** Whether a press or touch that began in the snow is still down, which keeps it cutting as the surface drops. */
  private shovel = false
  /** performance.now() of the last wipe, so a still page can draw less often. */
  private touchedAt = 0
  private scratchAt = 0
  private font = ''
  private coarse = false
  private puffs: Puff[] = []
  private bursts: Burst[] = []
  private nextLaunch = 0
  private last = 0
  private raf = 0
  private dead = false
  private saveTimer = 0
  private off: (() => void)[] = []

  /** Sizes the canvas, restores the saved pile, starts listening for wipes and taps, and starts drawing. */
  constructor(
    private canvas: HTMLCanvasElement,
    private ctx: CanvasRenderingContext2D,
    mode: SkyMode,
  ) {
    this.mode = mode
    this.font = getComputedStyle(document.querySelector('main') ?? document.body).fontFamily
    this.coarse = window.matchMedia('(pointer: coarse)').matches
    this.capCanvas.setAttribute('aria-hidden', 'true')
    Object.assign(this.capCanvas.style, { position: 'absolute', pointerEvents: 'none', zIndex: '44', display: 'none' })
    document.body.append(this.capCanvas)
    this.resize()
    this.restorePile()
    const listen = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void) => {
      window.addEventListener(type, fn, { passive: true })
      this.off.push(() => window.removeEventListener(type, fn))
    }
    listen('resize', () => this.resize())
    listen('pointermove', (e) => {
      // A button released outside the window sends no pointerup, so a move with no button held ends the shovel.
      if (!e.buttons) this.shovel = false
      if (e.pointerType !== 'touch') this.wipe(e.clientX, e.clientY, 60)
    })
    const touch = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) this.wipe(t.clientX, t.clientY, 70)
    }
    listen('touchstart', touch)
    listen('touchmove', touch)
    listen('pointerdown', (e) => {
      const v = this.pile[Math.round(e.clientX / COL)] ?? 0
      this.shovel = v >= 0.5 && e.clientY >= this.h - v - 28
      this.tap(e)
    })
    listen('pointerup', () => (this.shovel = false))
    listen('pointercancel', () => (this.shovel = false))
    listen('pagehide', () => this.savePile())
    const vis = () => {
      cancelAnimationFrame(this.raf)
      if (document.hidden) {
        this.savePile()
      } else {
        this.restorePile()
        this.last = 0
        this.raf = requestAnimationFrame(this.frame)
      }
    }
    document.addEventListener('visibilitychange', vis)
    this.off.push(() => document.removeEventListener('visibilitychange', vis))
    if (!document.hidden) this.raf = requestAnimationFrame(this.frame)
  }

  /** Switches what the sky shows, e.g. from snow to confetti and fireworks at midnight. */
  setMode(mode: SkyMode) {
    if (mode.fall !== this.mode.fall) this.flakes = []
    this.mode = mode
  }

  /** Stops drawing, saves the pile and removes every listener. */
  destroy() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    window.clearTimeout(this.saveTimer)
    this.savePile()
    this.capCanvas.remove()
    for (const f of this.off) f()
  }

  /** Matches the canvas to the viewport at up to 2x pixel density and resamples the pile to the new width. */
  private resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = window.innerWidth
    const h = window.innerHeight
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const n = Math.ceil(w / COL) + 1
    const old = this.pile
    const oldH = this.h || h
    this.pile = Array.from({ length: n }, (_, i) =>
      old.length ? ((old[Math.min(old.length - 1, Math.floor((i * old.length) / n))] ?? 0) * h) / oldH : 0,
    )
    this.w = w
    this.h = h
  }

  /**
   * Returns a column's full resting height in px: the day's layer height with soft drifts between 0.72 and 1 of it.
   */
  private full(i: number): number {
    const base = this.mode.pileTarget * this.h
    return base * (0.86 + 0.1 * Math.sin(i * 0.09) + 0.04 * Math.sin(i * 0.41 + 1.7))
  }

  /**
   * Restores the pile from localStorage as fractions of each column's full height, then refills it for the time
   * since it was saved. A first visit starts with a full pile.
   */
  private restorePile() {
    let saved: { t: number; f: number[] } | null = null
    try {
      saved = JSON.parse(localStorage.getItem(STORE) ?? 'null')
    } catch {}
    const n = this.pile.length
    this.pile = this.pile.map((_, i) => {
      const f = saved?.f?.length ? (saved.f[Math.floor((i * saved.f.length) / n)] ?? 1) : 1
      return f * this.full(i)
    })
    if (saved?.t && this.mode.pileGrows) this.refill(Math.max(0, (Date.now() - saved.t) / 1000))
  }

  /** Saves the pile as fractions of full height, 4 decimals per column so a few minutes of slow refill survive. */
  private savePile() {
    if (!this.mode.pileTarget) return
    const f = this.pile.map((v, i) => Math.round(Math.min(1, v / Math.max(1, this.full(i))) * 1e4) / 1e4)
    try {
      localStorage.setItem(STORE, JSON.stringify({ t: Date.now(), f }))
    } catch {}
  }

  /**
   * Grows every column toward its full height for `dt` seconds, closing its gap by 1 - e^(-dt/τ), and settles any
   * column above it (a melting day) down to it.
   */
  private refill(dt: number) {
    const k = 1 - Math.exp(-dt / REFILL_TAU_S)
    for (let i = 0; i < this.pile.length; i++) {
      const full = this.full(i)
      const v = this.pile[i]!
      this.pile[i] = v >= full ? full : v + (full - v) * k
    }
  }

  /**
   * Wipes snow around a pointer that touches the pile, or anywhere under a press that began in the snow: each pass
   * removes about a third of the snow under it plus a few px, so 2-3 sweeps clear a patch, then softens the edges
   * into a scoop. Throws a few flakes up for feedback
   * and saves the pile shortly after.
   */
  private wipe(x: number, y: number, r: number) {
    if (!this.mode.pileTarget) return
    this.knockCaps(x, y)
    const c0 = Math.max(0, Math.floor((x - r) / COL))
    const c1 = Math.min(this.pile.length - 1, Math.ceil((x + r) / COL))
    let moved = 0
    for (let i = c0; i <= c1; i++) {
      const v = this.pile[i]!
      if (v < 0.5 || (!this.shovel && y < this.h - v - 28)) continue
      const d = Math.abs(i * COL - x) / r
      if (d >= 1) continue
      const cut = (1 - d * d) * (0.34 * v + 5)
      this.pile[i] = Math.max(0, v - cut)
      moved += cut
    }
    if (!moved) return
    const now = performance.now()
    this.touchedAt = now
    if (now - this.scratchAt > 160) {
      this.scratchAt = now
      playSound('scratch')
    }
    this.wiped += moved
    for (let pass = 0; pass < 2; pass++) {
      for (let i = Math.max(1, c0 - 3); i <= Math.min(this.pile.length - 2, c1 + 3); i++) {
        this.pile[i] = (this.pile[i - 1]! + 2 * this.pile[i]! + this.pile[i + 1]!) / 4
      }
    }
    if (this.puffs.length < 60) {
      for (let k = 0; k < Math.min(3, Math.ceil(moved / 40)); k++) {
        this.puffs.push({
          x: x + rand(-r, r) / 2,
          y: this.h - (this.pile[Math.round(x / COL)] ?? 0) - 4,
          vx: rand(-90, 90),
          vy: rand(-260, -120),
          rot: rand(0, 3),
          life: 1,
        })
      }
    }
    window.clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => this.savePile(), 600)
  }

  /** Returns the full snow cap height in px for the day: about 16 px early in December, at most 26 px. */
  private capMax(): number {
    return 10 + Math.min(0.16, this.mode.pileTarget) * 100
  }

  /** Knocks most of the snow off any tile cap under (x, y) and throws a few flakes up from it. */
  private knockCaps(x: number, y: number) {
    document.querySelectorAll(TILES).forEach((el, i) => {
      const c = this.caps[i] ?? this.capMax()
      if (c < 1) return
      const b = el.getBoundingClientRect()
      if (x < b.left || x > b.right || y < b.top - c - 12 || y > b.top + 36) return
      this.caps[i] = c * 0.4 - 2
      for (let k = 0; k < 3 && this.puffs.length < 60; k++) {
        this.puffs.push({
          x: x + rand(-20, 20),
          y: b.top - c / 2,
          vx: rand(-90, 90),
          vy: rand(-200, -80),
          rot: 0,
          life: 1,
        })
      }
    })
  }

  /**
   * Draws a bumpy snow cap along the top edge of every tile, thinner on narrow phone tiles, slowly regrowing the ones
   * that were knocked off. Caps go on their own canvas laid over the tile grid in page space, so they scroll with the
   * tiles natively instead of trailing them like a fixed canvas redrawn after each scroll.
   */
  private drawCaps(dt: number) {
    const ctx = this.capCtx
    const els = Array.from(document.querySelectorAll(TILES))
    const on = this.mode.fall === 'snow' && !!this.mode.pileTarget && els.length > 0
    this.capCanvas.style.display = on ? '' : 'none'
    if (!on && this.capBox) {
      this.capBox = ''
      this.capCanvas.width = this.capCanvas.height = 0
    }
    if (!on || !ctx) return
    const max = this.capMax()
    const rects = els.map((el) => el.getBoundingClientRect())
    const pad = Math.ceil(max * 1.5) + 4
    const { scrollX: sx, scrollY: sy } = window
    const left = Math.max(0, Math.round(Math.min(...rects.map((b) => b.left)) + sx) - 4)
    const top = Math.round(Math.min(...rects.map((b) => b.top)) + sy) - pad
    const right = Math.min(
      document.documentElement.clientWidth,
      Math.round(Math.max(...rects.map((b) => b.right)) + sx) + 4,
    )
    const bw = right - left
    const bh = Math.round(Math.max(...rects.map((b) => b.top)) + sy) + 2 * pad - top
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    Object.assign(this.capCanvas.style, { left: `${left}px`, top: `${top}px` })
    const box = `${bw},${bh},${dpr}`
    if (box !== this.capBox) {
      this.capBox = box
      Object.assign(this.capCanvas.style, { width: `${bw}px`, height: `${bh}px` })
      this.capCanvas.width = Math.round(bw * dpr)
      this.capCanvas.height = Math.round(bh * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, bw, bh)
    ctx.lineWidth = 1.6
    ctx.strokeStyle = INK
    ctx.fillStyle = '#ffffff'
    rects.forEach((r, i) => {
      const c = Math.min(max, (this.caps[i] ?? max) + (max / CAP_REFILL_S) * dt)
      this.caps[i] = c
      if (c < 1.5) return
      const hc = c * Math.min(1, Math.max(0.5, r.width / 380))
      const x0 = r.left + sx - left + 3
      const x1 = r.right + sx - left - 3
      const y = r.top + sy - top
      const bumps = Math.max(4, Math.round((x1 - x0) / 34))
      const step = (x1 - x0) / bumps
      ctx.beginPath()
      ctx.moveTo(x0 - 2, y + 5)
      for (let k = 0; k < bumps; k++) {
        const hk = hc * (0.75 + 0.25 * Math.sin(i * 1.7 + k * 2.3))
        ctx.quadraticCurveTo(x0 + step * (k + 0.5), y - hk * 1.4, x0 + step * (k + 1), y - hk * 0.35)
      }
      ctx.lineTo(x1 + 2, y + 5)
      ctx.quadraticCurveTo(x1 - 6, y + 9, x1 - 12, y + 4)
      ctx.lineTo(x0 + 12, y + 4)
      ctx.quadraticCurveTo(x0 + 6, y + 10, x0 - 2, y + 5)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    })
  }

  /** Launches a firework where the visitor taps empty page space (not a link, button or field). */
  private tap(e: PointerEvent) {
    if (this.mode.fireworks === 'none') return
    const t = e.target as Element | null
    if (t?.closest?.('a, button, input, textarea, select, label, [role="button"], [contenteditable="true"]')) return
    this.launch(e.clientX, e.clientY)
  }

  /** Starts a rocket from the bottom of the screen that bursts at (x, y). */
  private launch(x: number, y: number) {
    playSound('firework')
    const n = Math.round(rand(11, 16))
    const rays = Array.from({ length: n }, (_, k) => (k / n) * Math.PI * 2 + rand(-0.12, 0.12))
    this.bursts.push({
      x,
      y,
      fromY: this.h + 10,
      t: 0,
      color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
      rays,
    })
  }

  /** Returns a new falling particle at the top of the screen (or anywhere on screen when filling the sky). */
  private spawn(anywhere: boolean): Flake {
    const confetti = this.mode.fall === 'confetti'
    return {
      x: rand(0, this.w),
      y: anywhere ? rand(-20, this.h) : rand(-40, -10),
      size: confetti ? rand(6, 10) : rand(10, 17),
      speed: confetti ? rand(40, 80) : rand(22, 58),
      sway: rand(8, 26),
      phase: rand(0, Math.PI * 2),
      rot: rand(0, Math.PI),
      spin: rand(-1.2, 1.2),
      alpha: rand(0.35, 0.8),
      color: confetti ? COLORS[Math.floor(Math.random() * COLORS.length)]! : '',
    }
  }

  /**
   * Advances and draws 1 frame, then schedules the next. With nothing falling, flying or being wiped (a February
   * pile), it draws 4 times a second instead of every frame, and the pile refills for the whole time between.
   */
  private frame = (ts: number) => {
    if (this.dead) return
    const { ctx, w, h, mode } = this
    const still =
      !this.flakes.length &&
      !this.puffs.length &&
      !this.bursts.length &&
      mode.fireworks === 'none' &&
      ts - this.touchedAt > 1000
    if (still && this.last && ts - this.last < 250) {
      this.raf = requestAnimationFrame(this.frame)
      return
    }
    const gap = this.last ? Math.min(5, (ts - this.last) / 1000) : 0
    const dt = Math.min(0.05, gap)
    this.last = ts
    ctx.clearRect(0, 0, w, h)
    if (mode.pileGrows) this.refill(gap)
    this.drawFall(dt, ts / 1000)
    this.drawPile()
    this.drawCaps(gap)
    this.drawPuffs(dt)
    this.drawFireworks(dt)
    this.raf = requestAnimationFrame(this.frame)
  }

  /** Returns how far the pile is below full, from 0 (full or no pile) to 1 (bare ground). */
  private gap(): number {
    let have = 0,
      full = 0
    for (let i = 0; i < this.pile.length; i++) {
      have += this.pile[i]!
      full += this.full(i)
    }
    return full > 0 ? Math.max(0, 1 - have / full) : 0
  }

  /** Moves and draws the falling snow or confetti; snow that lands adds a little to the pile. */
  private drawFall(dt: number, time: number) {
    const { ctx, mode } = this
    if (mode.fall === 'none') return
    // Snow falls harder while the pile is short of full, so a freshly wiped pile visibly snows back in.
    const want = Math.round(
      Math.min(70, (this.w * this.h) / 16000) *
        (mode.reduced ? 0.35 : 1) *
        (mode.fall === 'snow' ? mode.snow * (0.7 + 0.3 * this.gap()) : 1),
    )
    const pace = mode.reduced ? 0.5 : 1
    const fill = this.flakes.length === 0
    while (this.flakes.length < want) this.flakes.push(this.spawn(fill))
    if (this.flakes.length > want) this.flakes.length = want
    ctx.lineCap = 'round'
    for (let k = 0; k < this.flakes.length; k++) {
      const f = this.flakes[k]!
      f.y += f.speed * pace * dt
      if (!mode.reduced) f.rot += f.spin * dt
      const x = f.x + Math.sin(time * 0.8 + f.phase) * f.sway
      const col = Math.max(0, Math.min(this.pile.length - 1, Math.round(x / COL)))
      const ground = this.h - (mode.pileTarget ? this.pile[col]! : 0)
      if (f.y >= ground) {
        if (mode.fall === 'snow' && mode.pileGrows && this.pile[col]! < this.full(col)) {
          for (let j = col - 1; j <= col + 1; j++)
            if (this.pile[j] !== undefined) this.pile[j]! += j === col ? 0.3 : 0.15
        }
        this.flakes[k] = this.spawn(false)
        continue
      }
      if (mode.fall === 'snow') {
        ctx.strokeStyle = `rgba(${SNOW_INK}, ${f.alpha})`
        ctx.lineWidth = f.size > 14 ? 1.5 : 1.3
        snowflake(ctx, x, f.y, f.size, f.rot)
      } else {
        ctx.strokeStyle = f.color
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(x - Math.cos(f.rot) * f.size * 0.5, f.y - Math.sin(f.rot) * f.size * 0.5)
        ctx.quadraticCurveTo(x, f.y + 3, x + Math.cos(f.rot) * f.size * 0.5, f.y + Math.sin(f.rot) * f.size * 0.5)
        ctx.stroke()
      }
    }
  }

  /**
   * Draws the pile as white snow with a smooth ink outline and faint dashes pressed into it, plus a "shovel the
   * snow" hint in the middle that fades as the visitor wipes.
   */
  private drawPile() {
    const { ctx, pile, h } = this
    if (!this.mode.pileTarget || !pile.some((v) => v > 0.5)) return
    const top = (i: number) => h - pile[i]! + (pile[i]! < 0.5 ? 2 : 0)
    ctx.beginPath()
    ctx.moveTo(0, h + 2)
    ctx.lineTo(0, top(0))
    for (let i = 1; i < pile.length; i++) {
      const mx = (i - 0.5) * COL
      ctx.quadraticCurveTo((i - 1) * COL, top(i - 1), mx, (top(i - 1) + top(i)) / 2)
    }
    ctx.lineTo(this.w, top(pile.length - 1))
    ctx.lineTo(this.w, h + 2)
    ctx.closePath()
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.strokeStyle = INK
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.stroke()
    ctx.save()
    ctx.clip()
    ctx.translate(0, 9)
    ctx.strokeStyle = 'rgba(160, 182, 206, 0.45)'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.restore()
    ctx.strokeStyle = `rgba(${SNOW_INK}, 0.22)`
    ctx.lineWidth = 1.2
    for (let i = 3; i < pile.length; i += 7) {
      const depth = 22 + ((i * 37) % 50)
      if (pile[i]! > depth + 8) {
        ctx.beginPath()
        ctx.moveTo(i * COL - 3, h - pile[i]! + depth)
        ctx.lineTo(i * COL + 3, h - pile[i]! + depth)
        ctx.stroke()
      }
    }
    const mid = pile[Math.round(pile.length / 2)]!
    const fade = Math.min(1, (mid - 60) / 10, 1 - this.wiped / 900)
    if (fade > 0) {
      ctx.fillStyle = `rgba(107, 99, 89, ${0.8 * fade})`
      ctx.font = `16px ${this.font}`
      ctx.textAlign = 'center'
      ctx.fillText(this.coarse ? 'swipe to shovel the snow' : 'slide over to shovel the snow', this.w / 2, h - mid + 22)
    }
  }

  /** Draws the flakes thrown up by wiping, which arc and fade out. */
  private drawPuffs(dt: number) {
    const { ctx } = this
    ctx.lineWidth = 1.5
    this.puffs = this.puffs.filter((p) => (p.life -= dt * 1.4) > 0)
    for (const p of this.puffs) {
      p.vy += 600 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      ctx.fillStyle = `rgba(${SNOW_INK}, ${0.6 * p.life})`
      dot(ctx, p.x, p.y, 2.5)
    }
  }

  /**
   * Launches fireworks on the show's schedule (every ~0.7 s at midnight, every ~8 s otherwise) and draws each one:
   * a wavy rocket trail up to its point, then colored ink rays that fly out with dot tips and fade.
   */
  private drawFireworks(dt: number) {
    const { ctx, mode } = this
    if (mode.fireworks !== 'none' && (this.nextLaunch -= dt) <= 0) {
      const show = mode.fireworks === 'show'
      this.nextLaunch = (show ? rand(0.4, 1) : rand(6, 11)) * (mode.reduced ? 2.5 : 1)
      this.launch(rand(0.12, 0.88) * this.w, rand(0.12, show ? 0.5 : 0.35) * this.h)
    }
    ctx.lineCap = 'round'
    this.bursts = this.bursts.filter((b) => (b.t += dt) < ROCKET_S + BURST_S)
    for (const b of this.bursts) {
      if (b.t < ROCKET_S) {
        const k = b.t / ROCKET_S
        const ease = 1 - (1 - k) * (1 - k)
        const y = b.fromY + (b.y - b.fromY) * ease
        ctx.strokeStyle = `rgba(${SNOW_INK}, 0.7)`
        ctx.lineWidth = 2
        ctx.setLineDash([4, 6])
        ctx.beginPath()
        ctx.moveTo(b.x, Math.min(this.h, y + 70))
        ctx.quadraticCurveTo(b.x + 6 * Math.sin(b.t * 20), y + 35, b.x, y)
        ctx.stroke()
        ctx.setLineDash([])
        continue
      }
      const k = (b.t - ROCKET_S) / BURST_S
      const reach = 1 - (1 - Math.min(1, k * 2.2)) ** 3
      const len = Math.min(this.w, this.h) * 0.14 + 40
      const alpha = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45
      const r1 = len * reach
      const r0 = Math.max(0, r1 - len * 0.45) + len * 0.25 * Math.max(0, k - 0.4)
      ctx.globalAlpha = alpha
      for (const a of b.rays) {
        const cx = Math.cos(a)
        const cy = Math.sin(a) + k * 0.25
        ctx.strokeStyle = INK
        ctx.lineWidth = 4.5
        ctx.beginPath()
        ctx.moveTo(b.x + cx * r0, b.y + cy * r0)
        ctx.lineTo(b.x + cx * r1, b.y + cy * r1)
        ctx.stroke()
        ctx.strokeStyle = b.color
        ctx.lineWidth = 2.5
        ctx.stroke()
        ctx.fillStyle = b.color
        dot(ctx, b.x + cx * (r1 + 7), b.y + cy * (r1 + 7), 3)
      }
      ctx.globalAlpha = 1
    }
  }
}
