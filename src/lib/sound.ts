/**
 * Sitewide sound effects synthesized with Web Audio (no samples, no copyrighted audio).
 * Sounds play only from user actions: the context is created lazily on the first play() call
 * and resumed on pointerup/touchend/keydown (iOS Safari needs that). The on/off choice and volume are
 * remembered in localStorage. Cues are paper, pencil and soft-chime flavored, tuned to C major
 * pentatonic, with randomized variants so repeats do not sound mechanical. A route scope keeps
 * site cues off publisher clones and study tools, and quieter on work pages.
 */

export type Cue =
  | 'tap'
  | 'place'
  | 'flip'
  | 'type'
  | 'erase'
  | 'undo'
  | 'correct'
  | 'wrong'
  | 'found'
  | 'combo'
  | 'win'
  | 'lose'
  | 'tick'
  | 'deal'
  | 'chip'
  | 'pop'
  | 'scratch'
  | 'bell'
  | 'firework'
  | 'whoosh'
  | 'chime'
  | 'reveal'
  | 'roundstart'
  | 'arm'
  | 'allin'
  | 'nudge'
  | 'page'
  | 'ghost'
  | 'nom'

/** Options for one play: `step` raises pitch along the pentatonic ladder, `gain` scales loudness, `force` skips the route scope. */
export type PlayOpts = { step?: number; gain?: number; force?: boolean }

/** Minimal slice of the Web Audio API the engine uses, so tests can inject a fake. */
export type Ctx = AudioContext

/** Building blocks handed to custom recipes (publisher clones porting their original's synth). */
export type Kit = {
  tone: (t: number, f: number, dur: number, peak: number, type?: OscillatorType, glide?: number, atk?: number) => void
  bell: (t: number, f: number, dur: number, peak: number) => void
  hiss: (t: number, dur: number, peak: number, type: BiquadFilterType, f0: number, f1: number, q?: number) => void
  rr: (a: number, b: number) => number
}

const KEY_ON = 'sfjc-sound-on'
const KEY_VOL = 'sfjc-sound-vol'
const MAX_VOICES = 32
const MIN_GAP = 0.035
const GAP: Partial<Record<Cue, number>> = { scratch: 0.12, tick: 0.06, type: 0.045, whoosh: 0.15, page: 0.12 }
const LADDER = [0, 2, 4, 7, 9]
const MUSIC_GAIN = 0.35
/** Pitch of note 0 in the music box (F4), low enough to stay warm on phone speakers. */
const MUSIC_BASE = 349.23
const KEY_MUSIC = 'sfjc-music-on'

/** A melody for the music box: notes as [semitones from F4, beats], at a tempo in beats per minute. */
export type Song = { bpm: number; notes: [number, number][] }

/** Returns the pitch multiplier for a pentatonic ladder step, capped at step 8. */
export const ladder = (step: number) => {
  const s = Math.max(0, Math.min(8, Math.floor(step)))
  return 2 ** ((LADDER[s % 5]! + 12 * Math.floor(s / 5)) / 12)
}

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
  let pm = 1
  let gm = 1
  let out: GainNode | null = null
  const voices: { stop: () => void }[] = []
  const last: Record<string, number> = {}
  let bus: GainNode | null = null
  let tune: ReturnType<typeof setInterval> | null = null

  /** Creates the context and master chain on first use. */
  const init = (): Ctx | null => {
    if (ctx) return ctx
    try {
      ctx = makeCtx()
    } catch {
      ctx = null
    }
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
    const v = {
      stop: () => {
        try {
          src.stop()
        } catch {
          /* already stopped */
        }
      },
    }
    voices.push(v)
    if (voices.length > MAX_VOICES) voices.shift()?.stop()
    src.onended = () => {
      const i = voices.indexOf(v)
      if (i >= 0) voices.splice(i, 1)
      src.disconnect()
      g.disconnect()
    }
  }

  /** Applies a click-free attack (4 ms unless given) and exponential decay to a gain node. */
  const env = (g: GainNode, t: number, peak: number, dur: number, atk = 0.004) => {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak * gm), t + atk)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  }

  /** Plays a pitched tone with optional glide and attack; pitch follows the current ladder step. */
  const tone: Kit['tone'] = (t, f, dur, peak, type = 'sine', glide = 1, atk = 0.004) => {
    const c = ctx!
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(f * pm, t)
    if (glide !== 1) o.frequency.exponentialRampToValueAtTime(f * pm * glide, t + dur)
    env(g, t, peak, dur, atk)
    o.connect(g)
    g.connect(out ?? master!)
    o.start(t)
    o.stop(t + dur + 0.03)
    track(o, g)
  }

  /** Plays a bell-like tone: fundamental plus 2x and 3x partials. */
  const bell: Kit['bell'] = (t, f, dur, peak) => {
    tone(t, f, dur, peak)
    tone(t, f * 2, dur * 0.6, peak * 0.3)
    tone(t, f * 3.01, dur * 0.35, peak * 0.12, 'triangle')
  }

  /** Plays a filtered noise burst (paper, pencil, whoosh). */
  const hiss: Kit['hiss'] = (t, dur, peak, type, f0, f1, q = 1) => {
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
    g.connect(out ?? master!)
    s.loop = true
    s.start(t, rng() * 1.0)
    s.stop(t + dur + 0.03)
    track(s, g)
  }

  const SCALE: number[] = [523.25, 587.33, 659.25, 783.99, 880, 1046.5]

  /** Picks a random scale note with index in [a, b). */
  const pick = (a: number, b: number) => SCALE[Math.floor(rr(a, b))]!

  /** Maps each cue to its synthesis recipe, with per-play random variation. */
  const recipes: Record<Cue, (t: number) => void> = {
    tap: (t) => tone(t, rr(520, 540), 0.06, 0.12, 'triangle', 0.7),
    place: (t) => {
      hiss(t, 0.05, 0.22, 'bandpass', rr(1800, 2600), 900, 1.2)
      tone(t, rr(190, 200), 0.08, 0.18, 'sine', 0.6)
    },
    flip: (t) => hiss(t, rr(0.09, 0.14), 0.2, 'bandpass', rr(4500, 6000), rr(2800, 3400), 0.9),
    type: (t) => {
      hiss(t, 0.02, 0.14, 'highpass', rr(2400, 3200), 2400)
      tone(t, rr(1040, 1060), 0.03, 0.03, 'triangle')
    },
    erase: (t) => hiss(t, 0.13, 0.16, 'bandpass', rr(2000, 2600), 1400, 0.7),
    undo: (t) => {
      tone(t, SCALE[2]!, 0.07, 0.12, 'triangle')
      tone(t + 0.06, SCALE[0]! * 0.75, 0.09, 0.12, 'triangle')
    },
    correct: (t) => {
      const b = pick(0, 3)
      bell(t, b, 0.5, 0.16)
      bell(t + 0.08, b * 1.5, 0.55, 0.13)
    },
    wrong: (t) => tone(t, rr(160, 175), 0.16, 0.2, 'triangle', 0.8),
    found: (t) => {
      const b = pick(1, 4)
      bell(t, b, 0.4, 0.15)
    },
    combo: (t) => [0, 1, 2, 3].forEach((i) => bell(t + i * 0.07, SCALE[i + 1]!, 0.35, 0.12)),
    win: (t) => [0, 2, 3, 5].forEach((n, i) => bell(t + i * 0.12, SCALE[n]!, 0.8, 0.15)),
    lose: (t) => [392, 349.2, 329.6].forEach((f, i) => tone(t + i * 0.16, f, 0.4, 0.12, 'triangle')),
    tick: (t) => tone(t, rr(1300, 1330), 0.03, 0.07, 'square'),
    deal: (t) => hiss(t, 0.07, 0.2, 'bandpass', rr(3800, 5000), 2600, 1),
    chip: (t) => {
      tone(t, rr(2400, 2800), 0.06, 0.1, 'triangle')
      tone(t + 0.02, rr(3300, 3700), 0.05, 0.07, 'triangle')
    },
    pop: (t) => tone(t, rr(300, 420), 0.09, 0.2, 'sine', 2.2),
    scratch: (t) => hiss(t, rr(0.14, 0.2), 0.14, 'bandpass', rr(3000, 4200), 2400, 1.6),
    bell: (t) => {
      const f = SCALE[5]! * 1.5
      bell(t, f, 0.45, 0.1)
      bell(t + 0.11, f * 1.125, 0.45, 0.08)
    },
    firework: (t) => {
      hiss(t, 0.22, 0.25, 'lowpass', 1800, 300, 0.7)
      tone(t, rr(90, 120), 0.18, 0.18, 'sine', 0.5)
    },
    whoosh: (t) => hiss(t, 0.28, 0.14, 'bandpass', 600, 2600, 0.6),
    chime: (t) => bell(t, pick(0, 6), 0.9, 0.12),
    reveal: (t) => {
      hiss(t, 0.08, 0.1, 'highpass', 3000, 3000)
      bell(t, SCALE[2]!, 0.45, 0.13)
      bell(t + 0.09, SCALE[4]!, 0.6, 0.13)
    },
    roundstart: (t) => {
      recipes.flip(t)
      ;[0, 2, 3].forEach((n, i) => tone(t + i * 0.07, SCALE[n]!, 0.18, 0.12, 'triangle'))
    },
    arm: (t) => {
      hiss(t, 0.2, 0.12, 'bandpass', 700, 2600, 0.6)
      bell(t + 0.16, SCALE[3]!, 0.5, 0.13)
    },
    allin: (t) => {
      ;[0, 1, 2, 3].forEach((i) => recipes.chip(t + i * 0.04))
      tone(t + 0.18, 110, 0.2, 0.18, 'sine', 0.5)
    },
    nudge: (t) => {
      bell(t, SCALE[3]!, 0.35, 0.12)
      bell(t + 0.09, SCALE[5]!, 0.45, 0.12)
    },
    page: (t) => {
      hiss(t, 0.18, 0.15, 'bandpass', 2500, 5500, 0.8)
      hiss(t + 0.12, 0.08, 0.08, 'lowpass', 1500, 600)
    },
    ghost: (t) => {
      tone(t, 392, 0.6, 0.08, 'sine', 0.6)
      tone(t + 0.05, 396, 0.55, 0.05, 'sine', 0.6)
    },
    nom: (t) => {
      hiss(t, 0.05, 0.15, 'bandpass', 900, 700, 2)
      hiss(t + 0.08, 0.05, 0.15, 'bandpass', 950, 700, 2)
    },
  }

  const kit: Kit = { tone, bell, hiss, rr }

  /** Returns whether the context can sound now, resuming it if a gesture allows. */
  const ready = (c: Ctx) => {
    if (c.state === 'running') return true
    void c.resume().catch(() => {})
    const act =
      typeof navigator === 'undefined'
        ? undefined
        : (navigator as { userActivation?: { isActive: boolean } }).userActivation
    return act ? act.isActive : true
  }

  /** Runs a recipe at the current time with pitch and gain scaling, if sound is on and the key is not rate-limited. */
  const run = (key: string, gap: number, o: PlayOpts, f: (t: number) => void) => {
    if (!on) return
    const c = init()
    if (!c || !ready(c)) return
    const now = c.currentTime
    const wall = performance.now() / 1000
    if (wall - (last[key] ?? -1) < gap) return
    last[key] = wall
    pm = o.step ? ladder(o.step) : 1
    gm = o.gain ?? 1
    try {
      f(now + 0.005)
    } catch {
      /* audio failures never break the caller's game logic */
    } finally {
      pm = 1
      gm = 1
    }
  }

  return {
    /** Plays a cue if sound is on and the context is usable; rate-limits repeats of the same cue. */
    play(cue: Cue, o: PlayOpts = {}) {
      if (bus && ctx && (cue === 'win' || cue === 'firework' || cue === 'combo')) {
        bus.gain.setTargetAtTime(MUSIC_GAIN * 0.35, ctx.currentTime, 0.05)
        bus.gain.setTargetAtTime(MUSIC_GAIN, ctx.currentTime + 1, 0.3)
      }
      run(cue, GAP[cue] ?? MIN_GAP, o, recipes[cue])
    },
    /** Plays a custom recipe built from the kit, rate-limited under its own key. */
    synth(key: string, f: (k: Kit, t: number) => void, o: PlayOpts = {}) {
      run(`~${key}`, MIN_GAP, o, (t) => f(kit, t))
    },
    /** Resumes the context from a user gesture; creates it if needed and sound is on. */
    unlock() {
      if (!on) return
      const c = init()
      if (c && c.state !== 'running') void c.resume().catch(() => {})
    },
    /** Starts looping the songs as a quiet music box on its own bus, or stops it with null. */
    music(songs: Song[] | null) {
      if (tune) clearInterval(tune)
      tune = null
      if (bus && ctx) bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3)
      bus = null
      if (!songs?.length || !on) return
      const c = init()
      if (!c) return
      const b = c.createGain()
      b.gain.setValueAtTime(0.0001, c.currentTime)
      b.gain.setTargetAtTime(MUSIC_GAIN, c.currentTime, 0.5)
      b.connect(master!)
      bus = b
      let si = Math.floor(rng() * songs.length)
      let ni = 0
      let at = c.currentTime + 0.3
      tune = setInterval(() => {
        if (c.state !== 'running') return void (at = c.currentTime + 0.3)
        while (at < c.currentTime + 0.5) {
          const sg = songs[si]!
          const [n, beats] = sg.notes[ni]!
          const sec = (60 / sg.bpm) * beats
          out = b
          /* Soft 30 ms swells that fade by the next note, so notes never smear or ping. */
          const f = MUSIC_BASE * 2 ** (n / 12)
          const len = Math.min(1.8, sec * 0.9 + 0.3)
          tone(at, f, len, 0.12, 'sine', 1, 0.03)
          tone(at, f * 2, len * 0.5, 0.012, 'sine', 1, 0.03)
          if (beats >= 2) tone(at, f / 2, sec, 0.04, 'triangle', 1, 0.05)
          out = null
          at += sec
          if (++ni >= sg.notes.length) {
            ni = 0
            si = (si + 1) % songs.length
            at += (60 / sg.bpm) * 8
          }
        }
      }, 120)
    },
    /** Suspends the context while the page is hidden. */
    sleep() {
      if (ctx?.state === 'running') void ctx.suspend().catch(() => {})
    },
    /** Returns whether sound is enabled. */
    isOn: () => on,
    /** Enables or disables sound. */
    setOn(v: boolean) {
      on = v
    },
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
  const A =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!A) return null
  const s = (navigator as { audioSession?: { type: string } }).audioSession
  if (s) s.type = 'ambient'
  return new A()
})

/** Site-original games get game scope and work tools half volume; every other /games route (publisher clones, study tools) is off. */
const GAMES = [
  '24',
  'chwazi',
  'five-can-sorting',
  'fib-it',
  'orb-night',
  'jeopardy',
  'poker',
  'quip-clash',
  'riddle',
  'set',
  'triples',
  'mental-obstacle-course',
  'enough-about-you',
]
const WORK = ['notes', 'e-reader', 'daily-log', 'daily-collection', 'archives']

/** Returns the sound scope for a path: chrome (home, about, boards), game, work or off. */
export function scopeOf(path: string): 'chrome' | 'game' | 'work' | 'off' {
  const m = /^\/games\/([^/]+)/.exec(path)
  if (!m) return 'chrome'
  return GAMES.includes(m[1]!) ? 'game' : WORK.includes(m[1]!) ? 'work' : 'off'
}

let loaded = false
const subs = new Set<() => void>()

/** Returns whether the tab is the one in use: visible, in a focused window (false on the server). */
const active = () => typeof document !== 'undefined' && !document.hidden && document.hasFocus()

/** Returns the current page's scope, or chrome on the server. */
const here = () => (typeof location === 'undefined' ? 'chrome' : scopeOf(location.pathname))

/** Reads the saved preferences once, and installs the gesture unlock, visibility, delegated tap and Shift+M listeners. */
export function installSound() {
  if (loaded || typeof window === 'undefined') return
  loaded = true
  try {
    engine.setOn(localStorage.getItem(KEY_ON) !== '0')
    musicPref = localStorage.getItem(KEY_MUSIC) === '1'
    const v = parseFloat(localStorage.getItem(KEY_VOL) ?? '')
    if (!Number.isNaN(v)) engine.setVol(v)
  } catch {
    /* storage blocked */
  }
  const un = () => engine.unlock()
  for (const ev of ['pointerup', 'touchend', 'keydown']) window.addEventListener(ev, un, { passive: true })
  // Sound and music stop whenever the tab is hidden or its window loses focus, and pick back up on return.
  const wake = () => {
    if (active()) engine.unlock()
    else engine.sleep()
    syncMusic()
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('blur', wake)
  window.addEventListener('focus', wake)
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (here() !== 'chrome' || e.button > 0) return
      const el = e.target instanceof Element ? e.target.closest('button, a[href], [role=button], summary') : null
      if (el && !el.closest('[data-sfx=off]')) engine.play('tap')
    },
    { passive: true },
  )
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null
    if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.key.toLowerCase() !== 'm') return
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
    setSoundOn(!engine.isOn())
  })
}

/** Plays a sound cue unless the page's scope mutes it. Call only from user-action handlers, never in state updaters. */
export function playSound(cue: Cue, o: PlayOpts = {}) {
  installSound()
  if (!active()) return
  const s = o.force ? 'game' : here()
  if (s === 'off') return
  engine.play(cue, s === 'work' ? { ...o, gain: (o.gain ?? 1) * 0.5 } : o)
}

/** Plays a custom kit recipe that ignores the route scope (publisher clones whose original has this sound). */
export function playSynth(key: string, f: (k: Kit, t: number) => void, o: PlayOpts = {}) {
  installSound()
  if (!active()) return
  engine.synth(key, f, o)
}

/** Returns whether sitewide sound is on. */
export function soundOn() {
  installSound()
  return engine.isOn()
}

/** Turns sitewide sound on or off, saves it, notifies subscribers, and confirms with a tap when turning on. */
export function setSoundOn(v: boolean) {
  installSound()
  engine.setOn(v)
  syncMusic()
  try {
    localStorage.setItem(KEY_ON, v ? '1' : '0')
  } catch {
    /* storage blocked */
  }
  subs.forEach((f) => f())
  if (v) engine.play('tap')
}

/** Returns the saved master volume (0-1). */
export function soundVol() {
  installSound()
  return engine.getVol()
}

/** Sets and saves the master volume (0-1). */
export function setSoundVol(v: number) {
  installSound()
  engine.setVol(v)
  try {
    localStorage.setItem(KEY_VOL, String(engine.getVol()))
  } catch {
    /* storage blocked */
  }
  subs.forEach((f) => f())
}

/** Subscribes to sound preference changes; returns an unsubscribe function. */
export function onSoundChange(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

let songs: Song[] | null = null
let musicPref = false

/** Applies the music state: plays the current songs only while sound and music are on and the tab is active. */
const syncMusic = () => engine.music(musicPref && engine.isOn() && songs && active() ? songs : null)

/** Returns whether the music box is on (off by default). */
export function musicOn() {
  installSound()
  return musicPref
}

/** Turns the music box on or off, saves it and notifies subscribers. */
export function setMusicOn(v: boolean) {
  installSound()
  musicPref = v
  try {
    localStorage.setItem(KEY_MUSIC, v ? '1' : '0')
  } catch {
    /* storage blocked */
  }
  syncMusic()
  subs.forEach((f) => f())
}

/** Sets the songs the current page offers (null when it unmounts) and starts or stops the music to match. */
export function setSongs(s: Song[] | null) {
  installSound()
  songs = s
  syncMusic()
}
