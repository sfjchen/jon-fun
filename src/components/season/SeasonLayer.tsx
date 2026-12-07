'use client'

/*
 * The home page's seasonal layer, from Dec 1 to Jan 2 00:00 PT: a greeting or countdown line above the tiles,
 * margin doodles, the New Year's ball drop, the big last-10-seconds countdown, and the canvas sky (snow, the
 * wipeable snow pile, confetti and fireworks). A small button turns the moving parts off for the season.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ballProgress,
  countdownText,
  headerCountdown,
  pileTarget,
  seasonNow,
  useSeason,
  type Season,
} from '@/lib/season'
import { seasonQuip, type Quip } from '@/data/season-quips'
import { BallDrop, MarginDoodles, Tree } from './doodles'
import { SeasonSky, type SkyMode } from './sky'
import { playSound } from '@/lib/sound'

const OFF_KEY = 'sfjc-season-off'
/** Minutes after midnight that the fireworks show runs before slowing to occasional bursts. */
const SHOW_MIN = 30

/** Subscribes to a 1-second tick. */
function subscribeTick(cb: () => void): () => void {
  const id = window.setInterval(cb, 1000)
  return () => window.clearInterval(id)
}

/** Returns the seasonal clock in whole seconds, ticking every second (0 during server rendering). */
function useSecond(): number {
  return (
    useSyncExternalStore(
      subscribeTick,
      () => Math.floor(seasonNow() / 1000),
      () => 0,
    ) * 1000
  )
}

const offListeners = new Set<() => void>()

/** Subscribes to the off switch, which the button below changes. */
function subscribeOff(cb: () => void): () => void {
  offListeners.add(cb)
  return () => offListeners.delete(cb)
}

let offYear: string | null = null

/** Returns the season year the visitor turned the moving parts off for, or ''. Blocked storage reads as on. */
function readOff(): string {
  if (offYear === null) {
    try {
      offYear = localStorage.getItem(OFF_KEY) ?? ''
    } catch {
      offYear = ''
    }
  }
  return offYear
}

/** Returns whether the visitor asked the OS for less motion. */
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  )
}

/**
 * Returns the line above the tiles: the day's pun, or the countdown itself in New Year's Eve's last hour. The
 * countdowns before that sit quietly in the header. Bump steps to later puns.
 */
function bannerText(now: number, s: Season, bump: number): Quip {
  if (s.phase === 'nye' && s.midnight - now < 3_600_000) return countdownText(now, s)
  if (s.phase === 'xmas') return seasonQuip(new Date(now), 'christmas', new Date(s.year, 11, 1), bump)
  if (s.phase === 'nye') return seasonQuip(new Date(now), 'nye', new Date(s.year, 11, 26), bump)
  return seasonQuip(new Date(now), 'newYear', new Date(s.year + 1, 0, 1), bump)
}

/** Renders the quiet countdown for the header (days to Christmas, time to the new year), or nothing. */
export function SeasonCountdown() {
  const season = useSeason()
  const now = useSecond()
  const text = season ? headerCountdown(now, season) : ''
  return text ? <span className="text-base text-[var(--ink-muted)]">{text}</span> : null
}

/** Plays the final-10-seconds tick and the midnight bell and cheer (the engine drops them before a first tap). */
function SeasonSounds({ count, cheer }: { count: number; cheer: boolean }) {
  useEffect(() => {
    if (count) playSound('tick')
  }, [count])
  useEffect(() => {
    if (!cheer) return
    playSound('bell')
    playSound('win')
  }, [cheer])
  return null
}

export function SeasonLayer() {
  const season = useSeason()
  const now = useSecond()
  const reduced = useReducedMotion()
  const off = useSyncExternalStore(subscribeOff, readOff, () => '') === String(season?.year)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [bump, setBump] = useState(0)
  const [shown, setShown] = useState(false)
  const [early, setEarly] = useState(0)
  const skyRef = useRef<SeasonSky | null>(null)

  const sinceMidnight = season ? now - season.midnight : 0
  const mode: SkyMode | null = !season
    ? null
    : season.phase === 'newyear'
      ? {
          fall: 'confetti',
          pileTarget: 0,
          pileGrows: false,
          fireworks: sinceMidnight < SHOW_MIN * 60_000 ? 'show' : 'occasional',
          reduced,
        }
      : { fall: 'snow', pileTarget: pileTarget(now), pileGrows: true, fireworks: 'none', reduced }
  const modeKey = mode ? JSON.stringify(mode) : ''
  const skyOn = Boolean(mode) && !off

  useEffect(() => {
    /* Starts the sky once and stops it when the season ends or the visitor turns it off. */
    if (!skyOn || !canvasRef.current) return
    const ctx = canvasRef.current.getContext('2d')
    if (!ctx) return
    skyRef.current = new SeasonSky(canvasRef.current, ctx, JSON.parse(modeKey) as SkyMode)
    return () => {
      skyRef.current?.destroy()
      skyRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mode changes go through setMode below
  }, [skyOn])

  useEffect(() => {
    /* Passes phase and day changes (snow to confetti, pile height, fireworks pace) to the running sky. */
    if (modeKey) skyRef.current?.setMode(JSON.parse(modeKey) as SkyMode)
  }, [modeKey])

  if (!season) return null

  /** Turns the moving parts off (or back on) for the rest of the season. */
  const toggle = () => {
    offYear = off ? '' : String(season.year)
    try {
      if (offYear) localStorage.setItem(OFF_KEY, offYear)
      else localStorage.removeItem(OFF_KEY)
    } catch {}
    for (const cb of offListeners) cb()
  }

  const left = Math.ceil((season.midnight - now) / 1000)
  const finalCount = season.phase === 'nye' && left <= 10 && left > 0 ? left : 0
  const cheer = season.phase === 'newyear' && sinceMidnight < 8000
  /* Tapping the ball on New Year's Eve drops it early for a few seconds, then it climbs back to where it belongs. */
  const ball = season.phase === 'xmas' ? 0 : now - early < 4000 ? 1 : ballProgress(now, season)
  /** Drops the ball early. */
  const dropEarly = () => {
    playSound('whoosh')
    setEarly(now)
  }
  const quip = bannerText(now, season, bump)
  const joke = typeof quip !== 'string'
  /* Every 7th swap admits defeat for a moment before the puns carry on. */
  const tired = bump > 0 && bump % 7 === 0
  const line = tired ? "ok, that's all of them. (it isn't)" : joke ? quip.q : quip
  const punch = joke && shown && !tired ? quip.a : ''
  /*
   * Steps the font down so any line fits in 2 balanced lines on a 375 px phone. A revealed joke puts its punchline on
   * its own line when both halves fit 1 line each, sizing by the longer half, else runs it on after the setup.
   */
  const split = !!punch && 2 * Math.max(line.length, punch.length) <= 90
  const len = split ? 2 * Math.max(line.length, punch.length) : line.length + (punch ? punch.length + 1 : 0)
  const size = len <= 45 ? 'text-lg' : len <= 80 ? 'text-base' : len <= 110 ? 'text-sm' : 'text-xs'
  /**
   * Shows a joke's punchline first, then steps to the next line. Runs on a tap or click only: a mouse hover just
   * reveals the punchline, so the line never races past while the pointer moves.
   */
  const next = () => {
    playSound('flip')
    if (joke && !shown && !tired) return setShown(true)
    setShown(false)
    setBump((b) => b + 1)
  }

  return (
    <>
      <MarginDoodles phase={season.phase} />
      <SeasonSounds count={finalCount} cheer={cheer} />
      {season.phase !== 'xmas' && (
        <BallDrop
          p={ball}
          year={season.year + 1}
          height={460}
          onClick={dropEarly}
          className="absolute top-[150px] left-[30px] z-[46] hidden cursor-pointer lg:block"
        />
      )}
      <p
        className="relative mx-auto -mt-2 mb-4 flex max-w-3xl items-center justify-center gap-2 text-center text-lg sm:mb-5"
        style={{ color: 'var(--ink-accent)' }}
      >
        {season.phase !== 'xmas' && (
          <BallDrop
            p={ball}
            year={season.year + 1}
            height={92}
            onClick={dropEarly}
            className="-my-3 h-[60px] w-[66px] cursor-pointer lg:hidden"
          />
        )}
        <span
          className={`min-w-0 cursor-pointer text-balance break-words select-none ${size}`}
          onPointerEnter={(e) => e.pointerType === 'mouse' && joke && !tired && setShown(true)}
          onClick={next}
        >
          {line}
          {season.phase === 'xmas' && (
            <>
              {' '}
              <Tree />
            </>
          )}
          {punch && (
            <>
              {split ? '' : ' '}
              <span className={`season-pop font-semibold ${split ? 'block' : ''}`}>{punch}</span>
            </>
          )}
        </span>
      </p>
      {(finalCount > 0 || cheer) && (
        <div
          aria-hidden
          key={finalCount || 'cheer'}
          className="season-pop pointer-events-none fixed inset-x-0 top-[28vh] z-[46] text-center leading-none"
          style={{
            color: 'var(--ink-accent)',
            fontSize: cheer ? 'clamp(3rem, 12vw, 8rem)' : 'clamp(6rem, 24vw, 14rem)',
          }}
        >
          {cheer ? `happy ${season.year + 1}!` : finalCount}
        </div>
      )}
      {skyOn && (
        <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />
      )}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={!off}
        className="tap-pad fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[46] flex items-center gap-1.5 rounded-full border bg-[var(--ink-paper)] px-3 py-1 text-sm"
        style={{ borderColor: 'var(--ink-text)', color: 'var(--ink-text)' }}
      >
        <svg
          aria-hidden
          width="15"
          height="15"
          viewBox="0 0 16 16"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        >
          <path d="M8 8 L8.0 14.5 M8.0 11.6 L9.8 13.0 M8.0 11.6 L6.2 13.0 M8 8 L2.4 11.3 M4.9 9.8 L4.5 12.1 M4.9 9.8 L2.7 9.0 M8 8 L2.4 4.8 M4.9 6.2 L2.7 7.0 M4.9 6.2 L4.5 3.9 M8 8 L8.0 1.5 M8.0 4.4 L6.2 3.0 M8.0 4.4 L9.8 3.0 M8 8 L13.6 4.7 M11.1 6.2 L11.5 3.9 M11.1 6.2 L13.3 7.0 M8 8 L13.6 11.2 M11.1 9.8 L13.3 9.0 M11.1 9.8 L11.5 12.1" />
        </svg>
        {season.phase === 'newyear' ? 'confetti' : 'snow'} {off ? 'off' : 'on'}
      </button>
    </>
  )
}
