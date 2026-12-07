'use client'

/*
 * The home page's seasonal layer, from Dec 1 to Jan 2 00:00 PT: a greeting or countdown line above the tiles,
 * margin doodles, the New Year's ball drop, the big last-10-seconds countdown, and the canvas sky (snow, the
 * wipeable snow pile, confetti and fireworks). A small button turns the moving parts off for the season.
 */

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { ballProgress, countdownText, pileTarget, seasonNow, useSeason, type Season } from '@/lib/season'
import { BallDrop, MarginDoodles, Tree } from './doodles'
import { SeasonSky, type SkyMode } from './sky'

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

/** Holds the Dec 1-23 countdown lines, one picked per day so the line changes daily; {n} is the sleeps left. */
const SLEEP_LINES = [
  '{n} sleeps till christmas',
  '{n} sleeps to go. one more puzzle?',
  'only {n} sleeps left, tick tock',
  '{n} sleeps till christmas. cocoa in hand',
  'snow much to solve, {n} sleeps left',
  '{n} sleeps till presents, grid by grid',
  '{n} more sleeps. santa is solving too',
  'cozy up, crack a clue. {n} sleeps',
]

/** Holds the Dec 26-31 lead-ins shown before the countdown to midnight, by date. */
const NYE_LINES: Record<number, string> = {
  26: 'boxing day, still unboxing',
  27: 'the cozy in-between days',
  28: 'leftover pie, leftover puzzles',
  29: 'resolution: more puzzles',
  30: 'one more lap around the sun',
  31: 'last grid of the year',
}

/** Returns the greeting or countdown line above the tiles, with a different playful line each day. */
function bannerText(now: number, s: Season): string {
  const day = new Date(now).getDate()
  if (s.phase === 'newyear') return `happy ${s.year + 1}! blank slate, fresh grid`
  if (s.phase === 'nye') {
    const left = countdownText(now, s)
    return s.midnight - now < 3_600_000 ? left : `${NYE_LINES[day] ?? 'almost there'} · ${left}`
  }
  if (day === 24) return 'christmas eve! one more clue before bed'
  if (day === 25) return 'merry christmas! unwrap a puzzle'
  return SLEEP_LINES[(day * 3) % SLEEP_LINES.length]!.replace('{n}', String(25 - day))
}

export function SeasonLayer() {
  const season = useSeason()
  const now = useSecond()
  const reduced = useReducedMotion()
  const off = useSyncExternalStore(subscribeOff, readOff, () => '') === String(season?.year)
  const canvasRef = useRef<HTMLCanvasElement>(null)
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
  const ball = season.phase === 'xmas' ? 0 : ballProgress(now, season)

  return (
    <>
      <MarginDoodles phase={season.phase} />
      {season.phase !== 'xmas' && (
        <BallDrop
          p={ball}
          year={season.year + 1}
          height={460}
          className="pointer-events-none absolute top-[150px] left-[30px] z-[46] hidden lg:block"
        />
      )}
      <p
        className="relative mx-auto -mt-2 mb-4 flex max-w-3xl items-center justify-center gap-2 text-center text-lg sm:mb-5"
        style={{ color: 'var(--ink-accent)' }}
      >
        {season.phase !== 'xmas' && (
          <BallDrop p={ball} year={season.year + 1} height={92} className="-my-3 h-[60px] w-[66px] lg:hidden" />
        )}
        <span>{bannerText(now, season)}</span>
        {season.phase === 'xmas' && <Tree />}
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
          width="13"
          height="13"
          viewBox="0 0 16 16"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M8 1.5 V14.5 M2.4 4.8 L13.6 11.2 M2.4 11.2 L13.6 4.8" />
        </svg>
        {season.phase === 'newyear' ? 'confetti' : 'snow'} {off ? 'off' : 'on'}
      </button>
    </>
  )
}
