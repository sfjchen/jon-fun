/*
 * Picks the home page's seasonal theme for a moment in time: Christmas doodles and snow through Dec 25, the New
 * Year's Eve ball drop from Dec 26, and New Year's Day from local midnight until Jan 2 00:00 Pacific. Also holds
 * the snow pile's daily height, the ball's drop progress and the `?season-at=` preview clock.
 */

import { useSyncExternalStore } from 'react'

export type SeasonPhase = 'xmas' | 'nye' | 'newyear'

export type Season = {
  phase: SeasonPhase
  /** Year that ends at this season's midnight (2026 for the Dec 2026 to Jan 1 2027 season). */
  year: number
  /** Local midnight that starts the new year, in ms. */
  midnight: number
}

/** Fraction of the ball's pole it has dropped by 1 minute to midnight; the last minute drops the rest. */
const BALL_BEFORE_LAST_MINUTE = 0.85

/**
 * Returns the season for a moment in the visitor's local time, or null outside Dec 1 to Jan 2 00:00 PT.
 * New Year's Day ends at Jan 2 00:00 Pacific (08:00 UTC) for every visitor, so the site reverts at 1 time.
 */
export function seasonAt(now: number): Season | null {
  const d = new Date(now)
  const month = d.getMonth()
  const day = d.getDate()
  const year = month === 11 ? d.getFullYear() : d.getFullYear() - 1
  const midnight = new Date(year + 1, 0, 1).getTime()
  if (month === 11) return { phase: day <= 25 ? 'xmas' : 'nye', year, midnight }
  if (month === 0 && now < Date.UTC(year + 1, 0, 2, 8)) return { phase: 'newyear', year, midnight }
  return null
}

/** Returns the snow layer's full height as a fraction of the viewport for a December day: 4% on Dec 1 to 16% on Dec 31. */
export function pileTarget(now: number): number {
  return 0.04 + ((new Date(now).getDate() - 1) / 30) * 0.12
}

/**
 * Returns how far down its pole the New Year's ball is (0 top, 1 bottom): slowly from Dec 26 00:00 until 1 minute
 * to midnight, then the rest during the last minute, like the Times Square drop.
 */
export function ballProgress(now: number, season: Season): number {
  const start = new Date(season.year, 11, 26).getTime()
  const lastMinute = season.midnight - 60_000
  if (now >= season.midnight) return 1
  if (now >= lastMinute) return BALL_BEFORE_LAST_MINUTE + ((now - lastMinute) / 60_000) * (1 - BALL_BEFORE_LAST_MINUTE)
  return Math.max(0, ((now - start) / (lastMinute - start)) * BALL_BEFORE_LAST_MINUTE)
}

/** Returns the countdown text to midnight: days and hours, then minutes, then mm:ss in the last hour. */
export function countdownText(now: number, season: Season): string {
  const left = Math.max(0, Math.ceil((season.midnight - now) / 1000))
  const days = Math.floor(left / 86_400)
  const hours = Math.floor((left % 86_400) / 3600)
  const mins = Math.floor((left % 3600) / 60)
  const secs = left % 60
  const next = season.year + 1
  if (days > 0) return `${days}d ${hours}h till ${next}`
  if (hours > 0) return `${hours}h ${mins}m till ${next}`
  return `${mins}:${String(secs).padStart(2, '0')} till ${next}`
}

/**
 * Returns the quiet countdown shown in the header beside the daily pills: days to Christmas through Dec 24, then the
 * time to the new year until its last hour, when the big line under the title takes over. Empty otherwise.
 */
export function headerCountdown(now: number, season: Season): string {
  const day = new Date(now).getDate()
  if (season.phase === 'xmas') return day < 25 ? `${25 - day} ${day === 24 ? 'day' : 'days'} to christmas` : ''
  if (season.phase === 'nye' && season.midnight - now >= 3_600_000) return countdownText(now, season)
  return ''
}

/**
 * Reads `?season-at=<local ISO time>` once, so a preview can jump to any moment (e.g. 2026-12-31T23:59:40) and keep
 * ticking from there. Returns the offset in ms to add to Date.now().
 */
function previewOffset(): number {
  if (typeof window === 'undefined') return 0
  const at = new URLSearchParams(window.location.search).get('season-at')
  const t = at ? new Date(at).getTime() : NaN
  return Number.isNaN(t) ? 0 : t - Date.now()
}

let offset: number | null = null

/** Returns the site's seasonal clock: real time, or the preview time from `?season-at=`. */
export function seasonNow(): number {
  if (offset === null) offset = previewOffset()
  return Date.now() + offset
}

/** Returns the snapshot key for the season: its phase, or '' outside the season. */
function phaseKey(): string {
  const s = seasonAt(seasonNow())
  return s ? `${s.phase}:${s.year}` : ''
}

/** Subscribes to phase changes by checking every second, which also catches midnight on the dot. */
function subscribePhase(cb: () => void): () => void {
  const id = window.setInterval(cb, 1000)
  return () => window.clearInterval(id)
}

/** Returns the current season, or null outside it and during server rendering. */
export function useSeason(): Season | null {
  const key = useSyncExternalStore(subscribePhase, phaseKey, () => '')
  return key ? seasonAt(seasonNow()) : null
}
