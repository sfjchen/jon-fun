/**
 * Sitewide sound effects synthesized with Web Audio (no samples, no copyrighted audio).
 * Sounds play only from user actions: the context is created lazily on the first play() call
 * and resumed on pointerup/keydown (iOS Safari needs that). The on/off choice and volume are
 * remembered in localStorage. Cues are paper, pencil and soft-chime flavored, with a few
 * randomized variants each so repeats do not sound mechanical.
 */

export type Cue =
  | 'tap' | 'place' | 'flip' | 'type' | 'erase' | 'undo' | 'correct' | 'wrong' | 'found' | 'combo'
  | 'win' | 'lose' | 'tick' | 'deal' | 'chip' | 'pop' | 'scratch' | 'bell' | 'firework' | 'whoosh' | 'chime'

/** Minimal slice of the Web Audio API the engine uses, so tests can inject a fake. */
export type Ctx = AudioContext

const KEY_ON = 'sfjc-sound-on'
const KEY_VOL = 'sfjc-sound-vol'
const MAX_VOICES = 10
const MIN_GAP = 0.035

type Rng = () => number

/**
 * Builds a sound engine around an audio-context factory and random source.
 * Returns the play function plus state controls; nothing touches the DOM until play() runs.
 */
export function createEngine(makeCtx: () => Ctx | null, rng: Rng = Math.random) {
  let ctx: Ctx | null = null
  let master: GainNode | null = null
  let noise: AudioBuffer | null = null
  let on = true
  let vol = 0.6
  const voices: { stop: () => void }[] = []
  const last: Partial<Record<Cue, number>> = {}

  /** Creates the context and master chain on first use. */
  const init = (): Ctx | null => {
    if (ctx) return ctx
    ctx = makeCtx()
    if (!ctx) return null
    master = ctx.createGain()
    master.gain.value = vol
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.knee.value = 24
    comp.ratio.value = 4
    comp.attack.value = 0.003
    comp.release.value = 0.15
    master.connect(comp)
    comp.connect(ctx.destination)
    return ctx
  }

  /** Returns a random number in [a, b). */
  const rr = (a: number, b: number) => a + rng() * (b - a)

  /** Returns the shared 1.5s white-noise buffer, creating it once. */
  const noiseBuf = (c: Ctx) => {
    if (!noise) {
      noise = c.createBuffer(1, Math.floor(c.sampleRate * 1.5), c.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1
    }
    return noise
  }

  /** Registers a voice, stealing the oldest when over the cap. */
  const track = (src: AudioScheduledSourceNode, g: GainNode) => {
    const v = { stop: () => { try { src.stop() } catch { /* already stopped */ } } }
    voices.push(v)
    if (voices.length > MAX_VOICES) voices.shift()?.stop()
    src.onended = () => {
      const i = voices.indexOf(v)
      if (i >= 0) voices.splice(i, 1)
      src.disconnect()
      g.disconnect()
    }
  }

  /** Applies a click-free attack and exponential decay to a gain node. */
  const env = (g: GainNode, t: number, peak: number, dur: number) => {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(peak, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  }

  /** Plays a pitched tone with optional glide and a quieter octave partial. */
  const tone = (t: number, f: number, dur: number, peak: number, type: OscillatorType = 'sine', glide = 1) => {
    const c = ctx!
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (glide !== 1) o.frequency.exponentialRampToValueAtTime(f * glide, t + dur)
    env(g, t, peak, dur)
    o.connect(g)
    g.connect(master!)
    o.start(t)
    o.stop(t + dur + 0.03)
    track(o, g)
  }

  /** Plays a bell-like tone: fundamental plus 2x and 3x partials. */
  const bell = (t: number, f: number, dur: number, peak: number) => {
    tone(t, f, dur, peak)
    tone(t, f * 2, dur * 0.6, peak * 0.3)
    tone(t, f * 3.01, dur * 0.35, peak * 0.12, 'triangle')
  }

  /** Plays a filtered noise burst (paper, pencil, whoosh). */
  const hiss = (t: number, dur: number, peak: number, type: BiquadFilterType, f0: number, f1: number, q = 1) => {
    const c = ctx!
    const s = c.createBufferSource()
    s.buffer = noiseBuf(c)
    const flt = c.createBiquadFilter()
    flt.type = type
    flt.Q.value = q
    flt.frequency.setValueAtTime(f0, t)
    if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(f1, t + dur)
    const g = c.createGain()
    env(g, t, peak, dur)
    s.connect(flt)
    flt.connect(g)
    g.connect(master!)
    s.start(t, rng() * 1.0, dur + 0.03)
    track(s, g)
  }

  const SCALE: number[] = [523.25, 587.33, 659.25, 783.99, 880, 1046.5]

  /** Picks a random scale note with index in [a, b). */
  const pick = (a: number, b: number) => SCALE[Math.floor(rr(a, b))]!

  /** Maps each cue to its synthesis recipe, with per-play random variation. */
  const recipes: Record<Cue, (t: number) => void> = {
    tap: t => tone(t, rr(520, 640), 0.07, 0.16, 'triangle', 0.7),
    place: t => { hiss(t, 0.05, 0.22, 'bandpass', rr(1800, 2600), 900, 1.2); tone(t, rr(180, 230), 0.08, 0.18, 'sine', 0.6) },
    flip: t => hiss(t, rr(0.09, 0.14), 0.2, 'bandpass', rr(4500, 6000), rr(2800, 3400), 0.9),
    type: t => { hiss(t, 0.02, 0.18, 'highpass', rr(2400, 3200), 2400); tone(t, rr(1100, 1300), 0.03, 0.04, 'triangle') },
    erase: t => hiss(t, 0.13, 0.16, 'bandpass', rr(2000, 2600), 1400, 0.7),
    undo: t => { tone(t, 520, 0.07, 0.12, 'triangle'); tone(t + 0.06, 390, 0.09, 0.12, 'triangle') },
    correct: t => { const b = pick(0, 3); bell(t, b, 0.5, 0.16); bell(t + 0.08, b * 1.5, 0.55, 0.13) },
    wrong: t => tone(t, rr(160, 190), 0.16, 0.24, 'triangle', 0.8),
    found: t => { const b = pick(1, 4); bell(t, b, 0.4, 0.15) },
    combo: t => [0, 1, 2, 3].forEach(i => bell(t + i * 0.07, SCALE[i + 1]!, 0.35, 0.12)),
    win: t => [0, 2, 3, 5].forEach((n, i) => bell(t + i * 0.12, SCALE[n]!, 0.8, 0.15)),
    lose: t => [392, 349.2, 311.1].forEach((f, i) => tone(t + i * 0.16, f, 0.4, 0.14, 'triangle')),
    tick: t => tone(t, rr(1250, 1350), 0.03, 0.1, 'square'),
    deal: t => hiss(t, 0.07, 0.2, 'bandpass', rr(3800, 5000), 2600, 1),
    chip: t => { tone(t, rr(2400, 2800), 0.06, 0.1, 'triangle'); tone(t + 0.02, rr(3300, 3700), 0.05, 0.07, 'triangle') },
    pop: t => tone(t, rr(300, 420), 0.09, 0.2, 'sine', 2.2),
    scratch: t => hiss(t, rr(0.14, 0.2), 0.16, 'bandpass', rr(3000, 4200), 2400, 1.6),
    bell: t => { const f = rr(1500, 1700); bell(t, f, 0.45, 0.1); bell(t + 0.11, f * 1.12, 0.45, 0.08) },
    firework: t => { hiss(t, 0.22, 0.25, 'lowpass', 1800, 300, 0.7); tone(t, rr(90, 120), 0.18, 0.18, 'sine', 0.5) },
    whoosh: t => hiss(t, 0.28, 0.14, 'bandpass', 600, 2600, 0.6),
    chime: t => bell(t, pick(0, 6), 0.9, 0.12),
  }

  return {
    /** Plays a cue if sound is on and the context is usable; rate-limits repeats of the same cue. */
    play(cue: Cue) {
      if (!on) return
      const c = init()
      if (!c) return
      if (c.state !== 'running') void c.resume().catch(() => {})
      const now = c.currentTime
      if (now - (last[cue] ?? -1) < MIN_GAP) return
      last[cue] = now
      recipes[cue](now + 0.005)
    },
    /** Resumes the context from a user gesture; creates it if needed and sound is on. */
    unlock() {
      if (!on) return
      const c = init()
      if (c && c.state !== 'running') void c.resume().catch(() => {})
    },
    /** Returns whether sound is enabled. */
    isOn: () => on,
    /** Enables or disables sound. */
    setOn(v: boolean) { on = v },
    /** Returns the master volume 0-1. */
    getVol: () => vol,
    /** Sets the master volume 0-1. */
    setVol(v: number) {
      vol = Math.min(1, Math.max(0, v))
      if (master) master.gain.value = vol
    },
  }
}

const engine = createEngine(() => {
  if (typeof window === 'undefined') return null
  const A = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  return A ? new A() : null
})

let loaded = false
const subs = new Set<() => void>()

/** Reads the saved preferences once, and installs the gesture unlock listeners. */
function load() {
  if (loaded || typeof window === 'undefined') return
  loaded = true
  try {
    engine.setOn(localStorage.getItem(KEY_ON) !== '0')
    const v = parseFloat(localStorage.getItem(KEY_VOL) ?? '')
    if (!Number.isNaN(v)) engine.setVol(v)
  } catch { /* storage blocked */ }
  const un = () => engine.unlock()
  window.addEventListener('pointerup', un, { passive: true })
  window.addEventListener('keydown', un, { passive: true })
}

/** Plays a sound cue. Call only from user-action handlers. */
export function playSound(cue: Cue) {
  load()
  engine.play(cue)
}

/** Returns whether sitewide sound is on. */
export function soundOn() {
  load()
  return engine.isOn()
}

/** Turns sitewide sound on or off, saves it, notifies subscribers, and confirms with a tap when turning on. */
export function setSoundOn(v: boolean) {
  load()
  engine.setOn(v)
  try { localStorage.setItem(KEY_ON, v ? '1' : '0') } catch { /* storage blocked */ }
  subs.forEach(f => f())
  if (v) engine.play('tap')
}

/** Returns the saved master volume (0-1). */
export function soundVol() {
  load()
  return engine.getVol()
}

/** Sets and saves the master volume (0-1). */
export function setSoundVol(v: number) {
  load()
  engine.setVol(v)
  try { localStorage.setItem(KEY_VOL, String(engine.getVol())) } catch { /* storage blocked */ }
  subs.forEach(f => f())
}

/** Subscribes to sound preference changes; returns an unsubscribe function. */
export function onSoundChange(f: () => void) {
  subs.add(f)
  return () => { subs.delete(f) }
}
