'use client'

/*
 * The home page's seasonal layer. From Dec 1 to Jan 2 00:00 PT: a greeting or countdown line above the tiles,
 * margin doodles, the New Year's ball drop, the big last-10-seconds countdown, and the canvas sky (snow, the
 * wipeable snow pile, confetti and fireworks). The rest of the year: the day's theme (a base season or a holiday)
 * with its pun line and doodles, plus the melting pile and January flurries until March. A small button turns the
 * moving parts off for the season or the theme's run.
 */

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  ballProgress,
  countdownText,
  headerCountdown,
  seasonNow,
  snowAt,
  useDecemberExtras,
  useSeason,
  useYearTheme,
  type Season,
} from '@/lib/season'
import { quipsOn, type Quip } from '@/data/season-quips'
import { BallDrop, MarginDoodles, Tree } from './doodles'
import { SeasonSky, type SkyMode } from './sky'
import { YearDoodles } from './themes'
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

/**
 * Returns the season year the visitor turned the moving parts off for, 'doodles' when they hid the year themes'
 * doodles, or ''. Blocked storage reads as on.
 */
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

/** Turns the moving parts off for `key` (a season year, or 'doodles' for the year themes), or back on with ''. */
function setOff(key: string) {
  offYear = key
  try {
    if (key) localStorage.setItem(OFF_KEY, key)
    else localStorage.removeItem(OFF_KEY)
  } catch {}
  for (const cb of offListeners) cb()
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
 * Returns the lines above the tiles: the day's puns, or the countdown itself in New Year's Eve's last hour. The
 * countdowns before that sit quietly in the header.
 */
function bannerText(now: number, s: Season): Quip[] {
  return s.phase === 'nye' && s.midnight - now < 3_600_000 ? [countdownText(now, s)] : quipsOn(new Date(now))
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

/**
 * Renders the pun line above the tiles, stepping its font down so any line fits in 2 balanced lines on a 375 px
 * phone. A joke puts its punchline on its own line when both halves fit 1 line each, sizing by the longer half, else
 * runs it on after the setup. A day with several lines (a big holiday) steps to its next one on a tap, wrapping
 * around. `lead` sits before the text and `tail` after its first part.
 */
function PunLine({
  quips,
  bump,
  onNext,
  lead,
  tail,
}: {
  quips: Quip[]
  bump: number
  onNext: () => void
  lead?: ReactNode
  tail?: ReactNode
}) {
  const quip = quips[bump % quips.length]!
  const many = quips.length > 1
  const line = typeof quip === 'string' ? quip : quip.q
  const punch = typeof quip === 'string' ? '' : quip.a
  const split = !!punch && 2 * Math.max(line.length, punch.length) <= 90
  const len = split ? 2 * Math.max(line.length, punch.length) : line.length + (punch ? punch.length + 1 : 0)
  const size = len <= 45 ? 'text-lg' : len <= 80 ? 'text-base' : len <= 110 ? 'text-sm' : 'text-xs'
  return (
    <p
      className="relative mx-auto -mt-2 mb-4 flex max-w-3xl items-center justify-center gap-2 text-center text-lg sm:mb-5"
      style={{ color: 'var(--ink-accent)' }}
    >
      {lead}
      <span
        className={`min-w-0 text-balance break-words select-none ${many ? 'cursor-pointer' : ''} ${size}`}
        onClick={many ? onNext : undefined}
      >
        {line}
        {tail && <> {tail}</>}
        {punch && (
          <>
            {split ? '' : ' '}
            <span className={`font-semibold ${split ? 'block' : ''}`}>{punch}</span>
          </>
        )}
      </span>
    </p>
  )
}

/**
 * Returns how many times the visitor stepped the pun line today, and the function that steps it. The count starts over
 * at local midnight, so a page left open never carries yesterday's swaps into a new day.
 */
function useDayBump(now: number): [number, () => void] {
  const d = new Date(now)
  const day = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  const [b, setB] = useState({ day: '', n: 0 })
  const bump = b.day === day ? b.n : 0
  return [
    bump,
    () => {
      playSound('flip')
      setB({ day, n: bump + 1 })
    },
  ]
}

/** Marks the year themes' doodles off in the same saved slot December uses for its season year. */
const DOODLES_OFF = 'doodles'

/**
 * Runs the canvas sky while `mode` is set and `on`, starting it once and passing later mode changes (snow to confetti,
 * the day's pile height and snowfall) to the running sky. Returns the ref for the sky's canvas.
 */
function useSky(mode: SkyMode | null, on: boolean) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const skyRef = useRef<SeasonSky | null>(null)
  const modeKey = mode ? JSON.stringify(mode) : ''
  const skyOn = Boolean(mode) && on
  useEffect(() => {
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
    if (modeKey) skyRef.current?.setMode(JSON.parse(modeKey) as SkyMode)
  }, [modeKey])
  return canvasRef
}

/** Full-screen canvas the sky draws on, never taking clicks. */
function SkyCanvas({ canvasRef }: { canvasRef: React.RefObject<HTMLCanvasElement | null> }) {
  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />
}

/**
 * Renders the year theme outside December: its pun line and doodles, plus the melting pile and January flurries until
 * March, and the button that turns them off (snow until March, else doodles all year).
 */
function YearLayer() {
  const theme = useYearTheme()
  const now = useSecond()
  const reduced = useReducedMotion()
  const [bump, next] = useDayBump(now)
  const offKey = useSyncExternalStore(subscribeOff, readOff, () => '')
  const off = offKey === DOODLES_OFF
  // After New Year's Day the pile melts until March and January keeps a few flurries.
  const snow = snowAt(now)
  const mode: SkyMode | null =
    theme && snow.pile
      ? {
          fall: snow.fall ? 'snow' : 'none',
          pileTarget: snow.pile,
          pileGrows: true,
          snow: snow.fall,
          fireworks: 'none',
          reduced,
        }
      : null
  // Snow turned off for the December season stays off while it melts.
  const winterKey = String(new Date(now).getFullYear() - 1)
  const snowOff = off || offKey === winterKey
  const canvasRef = useSky(mode, !snowOff)
  if (!theme) return null
  return (
    <>
      {!off && <YearDoodles id={theme.id} />}
      <PunLine quips={quipsOn(new Date(now))} bump={bump} onNext={next} />
      {mode && !snowOff && <SkyCanvas canvasRef={canvasRef} />}
      <button
        type="button"
        onClick={() => setOff((mode ? snowOff : off) ? '' : mode ? winterKey : DOODLES_OFF)}
        aria-pressed={!(mode ? snowOff : off)}
        className={
          'tap-pad fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[46] items-center gap-1.5 ' +
          `rounded-full border bg-[var(--ink-paper)] px-3 py-1 text-sm ${mode ? 'flex' : 'hidden lg:flex'}`
        }
        style={{ borderColor: 'var(--ink-text)', color: 'var(--ink-text)' }}
      >
        {mode ? `snow ${snowOff ? 'off' : 'on'}` : `doodles ${off ? 'off' : 'on'}`}
      </button>
    </>
  )
}

export function SeasonLayer() {
  const season = useSeason()
  const now = useSecond()
  const reduced = useReducedMotion()
  const off = useSyncExternalStore(subscribeOff, readOff, () => '') === String(season?.year)
  const [bump, next] = useDayBump(now)
  const [early, setEarly] = useState(0)
  const extras = useDecemberExtras()

  const sinceMidnight = season ? now - season.midnight : 0
  const snow = snowAt(now)
  // New Year's Day keeps the Christmas pile under the confetti, and wiped snow still grows back.
  const mode: SkyMode | null = !season
    ? null
    : season.phase === 'newyear'
      ? {
          fall: 'confetti',
          pileTarget: snow.pile,
          pileGrows: true,
          snow: 0,
          fireworks: sinceMidnight < SHOW_MIN * 60_000 ? 'show' : 'occasional',
          reduced,
        }
      : { fall: 'snow', pileTarget: snow.pile, pileGrows: true, snow: snow.fall, fireworks: 'none', reduced }
  const skyOn = Boolean(mode) && !off
  const canvasRef = useSky(mode, !off)

  if (!season) return <YearLayer />

  /** Turns the moving parts off (or back on) for the rest of the season. */
  const toggle = () => setOff(off ? '' : String(season.year))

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
  const quips = bannerText(now, season)

  return (
    <>
      <MarginDoodles
        phase={season.phase}
        extra={extras.map((id) => (
          <YearDoodles key={id} id={id} />
        ))}
      />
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
      <PunLine
        quips={quips}
        bump={bump}
        onNext={next}
        lead={
          season.phase !== 'xmas' && (
            <BallDrop
              p={ball}
              year={season.year + 1}
              height={92}
              onClick={dropEarly}
              className="-my-3 h-[60px] w-[66px] cursor-pointer lg:hidden"
            />
          )
        }
        tail={season.phase === 'xmas' && <Tree />}
      />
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
      {skyOn && <SkyCanvas canvasRef={canvasRef} />}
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
