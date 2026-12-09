/*
 * Picks the home page's seasonal theme for a moment in time: Christmas doodles and snow through Dec 25, the New
 * Year's Eve ball drop from Dec 26, and New Year's Day from local midnight until Jan 2 00:00 Pacific. The rest of the
 * year follows a calendar of base seasons (winter, spring, summer, fall) broken up by holiday themes. Also holds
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

/** Names a theme of the year outside the December season, each with its own doodles and pun bank. */
export type YearThemeId =
  | 'winter'
  | 'puzzleDay'
  | 'groundhog'
  | 'lunarNewYear'
  | 'valentine'
  | 'eid'
  | 'piDay'
  | 'stPatricks'
  | 'spring'
  | 'holi'
  | 'easter'
  | 'aprilFools'
  | 'earthDay'
  | 'may4th'
  | 'mothersDay'
  | 'juneteenth'
  | 'fathersDay'
  | 'summer'
  | 'tauDay'
  | 'july4'
  | 'eclipse'
  | 'perseids'
  | 'pirate'
  | 'fall'
  | 'moleDay'
  | 'diwali'
  | 'halloween'
  | 'muertos'
  | 'thanksgiving'
  | 'hanukkah'
  | 'crossword'

/** Names a single-day holiday the pun line follows: a year theme, or 1 of December's days. */
export type HolidayId = YearThemeId | 'christmasEve' | 'christmasDay' | 'nye' | 'newYear'

/** A year theme and the local date its run began, which the pun line counts from. */
export type YearTheme = { id: YearThemeId; start: Date }

/**
 * Lunar and lunisolar holidays by year as [month (1-based), day] in US Pacific time, from timeanddate, hebcal,
 * drikpanchang and the Fiqh Council of North America's Eid calendar.
 */
const LUNAR: Record<
  'lunarNewYear' | 'eid' | 'holi' | 'diwali' | 'hanukkah' | 'eclipse',
  Record<number, [number, number]>
> = {
  lunarNewYear: { 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3], 2031: [1, 23] },
  eid: { 2027: [3, 9], 2028: [2, 26], 2029: [2, 14], 2030: [2, 4], 2031: [1, 24] },
  holi: { 2027: [3, 22], 2028: [3, 11], 2029: [2, 28], 2030: [3, 19], 2031: [3, 9] },
  diwali: { 2027: [10, 28], 2028: [10, 17], 2029: [11, 5], 2030: [10, 25], 2031: [11, 13] },
  /* The evening of the first candle. */
  hanukkah: { 2026: [12, 4], 2027: [12, 24], 2028: [12, 12], 2029: [12, 1], 2030: [12, 20], 2031: [12, 9] },
  /* Total solar eclipses anywhere on Earth, by their UT date. */
  eclipse: { 2027: [8, 2], 2028: [7, 22], 2030: [11, 25] },
}

/** Returns the local date of the nth (1-based) weekday (0 Sunday) of a month (0-based). */
function nthWeekday(y: number, m: number, wd: number, n: number): Date {
  const first = new Date(y, m, 1).getDay()
  return new Date(y, m, 1 + ((wd - first + 7) % 7) + 7 * (n - 1))
}

/** Returns Easter Sunday for a year (anonymous Gregorian computus). */
function easter(y: number): Date {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1)
}

/** A holiday run: its theme, first and last local dates, and the main day the pun line treats as the holiday. */
export type Run = { id: YearThemeId; from: Date; to: Date; main: Date }

/**
 * Lists a year's holiday runs. Major holidays with a real eve start the day before (Eid's Chand Raat, Holi's
 * bonfire night, Easter, July 4, Lunar New Year's Eve), and Halloween, Thanksgiving and Diwali run longer. Smaller
 * holidays (Valentine's, St Patrick's, Mother's and Father's Day, Juneteenth) and date-gimmick days (Pi Day, April
 * Fools, Mole Day...) keep to their day. A holiday's main day beats another's eve or run, then the first
 * listed run wins. Hanukkah and Crossword Day fall in December and join its doodles instead.
 */
function runs(y: number): Run[] {
  const span = (id: YearThemeId, at: Date | null, before: number, after: number): Run | null =>
    at && {
      id,
      from: new Date(at.getFullYear(), at.getMonth(), at.getDate() - before),
      to: new Date(at.getFullYear(), at.getMonth(), at.getDate() + after),
      main: at,
    }
  const day = (id: YearThemeId, m: number, d: number) => span(id, new Date(y, m, d), 0, 0)
  const lunar = (k: keyof typeof LUNAR) => {
    const v = LUNAR[k][y]
    return v ? new Date(y, v[0] - 1, v[1]) : null
  }
  const list: (Run | null)[] = [
    day('puzzleDay', 0, 29),
    day('groundhog', 1, 2),
    day('valentine', 1, 14),
    span('eid', lunar('eid'), 1, 0),
    day('piDay', 2, 14),
    day('stPatricks', 2, 17),
    span('holi', lunar('holi'), 1, 0),
    span('easter', easter(y), 1, 0),
    day('aprilFools', 3, 1),
    day('earthDay', 3, 22),
    day('may4th', 4, 4),
    span('mothersDay', nthWeekday(y, 4, 0, 2), 0, 0),
    day('juneteenth', 5, 19),
    span('fathersDay', nthWeekday(y, 5, 0, 3), 0, 0),
    day('tauDay', 5, 28),
    span('july4', new Date(y, 6, 4), 1, 0),
    span('eclipse', lunar('eclipse'), 0, 0),
    day('pirate', 8, 19),
    day('moleDay', 9, 23),
    span('thanksgiving', nthWeekday(y, 10, 4, 4), 3, 1),
    span('lunarNewYear', lunar('lunarNewYear'), 1, 6),
    span('perseids', new Date(y, 7, 12), 1, 1),
    span('diwali', lunar('diwali'), 2, 2),
    span('muertos', new Date(y, 10, 2), 1, 0),
    span('halloween', new Date(y, 9, 31), 6, 0),
  ]
  return list.filter((r): r is Run => !!r)
}

/** Returns the base season for a local date: winter, spring from Mar 20, summer from Jun 21, fall from Sep 22. */
export function baseSeason(d: Date): YearTheme {
  const y = d.getFullYear()
  const md = d.getMonth() * 100 + d.getDate()
  if (md < 220) return { id: 'winter', start: new Date(y, 0, 2) }
  if (md < 521) return { id: 'spring', start: new Date(y, 2, 20) }
  if (md < 822) return { id: 'summer', start: new Date(y, 5, 21) }
  return { id: 'fall', start: new Date(y, 8, 22) }
}

/**
 * Returns the holiday run a local date falls in, or null. A holiday's main day beats another's run, then the first
 * listed run wins.
 */
export function runOn(d: Date): Run | null {
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const all = runs(d.getFullYear())
  const t = today.getTime()
  return all.find((r) => r.main.getTime() === t) ?? all.find((r) => today >= r.from && today <= r.to) ?? null
}

/** Returns the year theme for a moment, or null while the December season (Dec 1 to Jan 2 00:00 PT) runs. */
export function yearThemeAt(now: number): YearTheme | null {
  if (seasonAt(now)) return null
  const d = new Date(now)
  const run = runOn(d)
  return run ? { id: run.id, start: run.from } : baseSeason(new Date(d.getFullYear(), d.getMonth(), d.getDate()))
}

/**
 * Returns the December holidays that join the Christmas and New Year doodles on a date: Hanukkah from the evening of
 * its first candle through its 8th day (into January some years) and Crossword Day.
 */
export function decemberExtras(now: number): YearThemeId[] {
  const d = new Date(now)
  const y = d.getFullYear()
  const today = new Date(y, d.getMonth(), d.getDate())
  const out: YearThemeId[] = []
  for (const hy of [y, y - 1]) {
    const h = LUNAR.hanukkah[hy]
    if (!h) continue
    const first = new Date(hy, h[0] - 1, h[1])
    if (today >= first && today <= new Date(hy, h[0] - 1, h[1] + 8)) out.push('hanukkah')
  }
  if (d.getMonth() === 11 && d.getDate() === 21) out.push('crossword')
  return out
}

/** Returns the holiday whose main day is a local date, which the pun line also shows the day before. */
export function holidayOn(d: Date): HolidayId | null {
  const m = d.getMonth()
  const day = d.getDate()
  if (m === 11 && day === 24) return 'christmasEve'
  if (m === 11 && day === 25) return 'christmasDay'
  if (m === 11 && day === 31) return 'nye'
  if (m === 0 && day === 1) return 'newYear'
  const t = new Date(d.getFullYear(), m, day).getTime()
  const run = runs(d.getFullYear()).find((r) => r.main.getTime() === t)
  if (run) return run.id
  const h = LUNAR.hanukkah[d.getFullYear()]
  return h && h[0] - 1 === m && h[1] === day ? 'hanukkah' : null
}

/** The snow pile's peak height as a fraction of the viewport, reached on Christmas Day. */
export const PILE_PEAK = 0.45

/**
 * Returns the day's snow for a moment: `pile`, the pile's full height as a fraction of the viewport, and `fall`, how
 * hard it snows from 0 (none) to 1 (heaviest). The pile eases in from 6% on Dec 1 to its peak on Christmas Day,
 * holds through New Year's Day, then melts in a straight line to nothing by Mar 1. Snowfall builds with it to
 * Christmas, eases off for New Year's week, flurries through January and stops in February. Outside Dec 1 to the end
 * of February both are 0.
 */
export function snowAt(now: number): { pile: number; fall: number } {
  const d = new Date(now)
  const m = d.getMonth(),
    day = d.getDate()
  if (m === 11 && day <= 25) {
    const p = (day - 1) / 24
    return { pile: 0.06 + (PILE_PEAK - 0.06) * p * p, fall: 0.4 + 0.6 * p }
  }
  if (m === 11 || (m === 0 && day === 1)) return { pile: PILE_PEAK, fall: 0.5 }
  if (m > 1) return { pile: 0, fall: 0 }
  // Jan 2 to the end of February, by whole days, so the pile steps down once a day like the rest of the theme.
  const y = d.getFullYear()
  const t =
    (new Date(y, m, day).getTime() - new Date(y, 0, 2).getTime()) /
    (new Date(y, 2, 1).getTime() - new Date(y, 0, 2).getTime())
  return { pile: PILE_PEAK * (1 - t), fall: m === 0 ? 0.3 * (1 - (day - 2) / 30) : 0 }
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

/** Returns the snapshot key for the year theme and December's extra holidays, which change at local midnight. */
function yearKey(): string {
  const now = seasonNow()
  const t = yearThemeAt(now)
  return t ? `${t.id}:${t.start.getTime()}` : `dec:${decemberExtras(now).join(',')}`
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

/** Returns the year theme outside the December season, or null during it and during server rendering. */
export function useYearTheme(): YearTheme | null {
  const key = useSyncExternalStore(subscribePhase, yearKey, () => '')
  const [id, start] = key.split(':')
  return id && id !== 'dec' ? { id: id as YearThemeId, start: new Date(Number(start)) } : null
}

/** Returns December's extra holidays (Hanukkah, Crossword Day) on the season's current date. */
export function useDecemberExtras(): YearThemeId[] {
  const key = useSyncExternalStore(subscribePhase, yearKey, () => '')
  return key.startsWith('dec:') && key.length > 4 ? (key.slice(4).split(',') as YearThemeId[]) : []
}
