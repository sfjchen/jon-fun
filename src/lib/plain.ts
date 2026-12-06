/**
 * Parses Plain's seven daily rounds and scores estimates and target picks
 * using the publisher's log-ratio closeness formula, Dialed bonus, year rule and Golden Round multiplier.
 * Constants and tiers were checked against the client chunks of playplain.app (the constants module with K, K_SINCE,
 * K_BEFORE, MAX_BASE_POINTS, DIALED_THRESHOLD, DIALED_BONUS, GOLDEN_MULTIPLIER, tier ratios and the sink rules, plus
 * the tier function) and the /how-to-play page. The base-points formula itself runs on the publisher's server
 * (POST /api/round/submit), so it is checked against the points printed in the archived reveals instead.
 */

import type { PlainEdition, PlainRawRound } from './publisher-editions/formats'

export const PLAIN_ROUNDS = 7
export const PLAIN_MAX_POINTS = 1000
const PLAIN_MAX_POINTS_BASE = 100
export const PLAIN_DIALED_BONUS = 25
export const PLAIN_RUN_PREFIX = 'plain:v1'
// The exponent of the closeness curve: 3.3 for editions before 2026-10-22, 2 since.
export const PLAIN_K = 2
export const PLAIN_K_BEFORE = 3.3
export const PLAIN_K_SINCE = '2026-10-22'
// Tier limits as the larger of guess/target and target/guess: Close up to 1.1, Warm up to 1.35, Cold up to 2.
export const PLAIN_TIER_RATIOS = { close: 1.1, warm: 1.35, cold: 2 }
export const PLAIN_DIALED_THRESHOLD = 0.01
export const PLAIN_GOLDEN_MULTIPLIER = 2
export const PLAIN_SINK_GRACE_S = 3
export const PLAIN_SINK_PER_S = 4
export const PLAIN_SINK_MAX = 108
export const PLAIN_METERS_PER_POINT = 10
// Year and percent rounds are scored on a linear scale, as playplain.app's scale helper maps them
// (exp((guess - target) / 32) for years, / 55 for percents), then on the same ratio curve and tier limits.
// Years: Close <= 3 yr (exp(3/32) = 1.098 <= 1.1, the 3 years /how-to-play gives), Warm <= 9, Cold <= 22, Miss 23+.
// Percents: Dialed within 0.5 points, Close <= 5.2, Warm <= 16.5, Cold <= 38.1.
export const PLAIN_YEAR_DIVISOR = 32
export const PLAIN_PERCENT_DIVISOR = 55
// Accepted inputs, as the publisher's guess parser limits them: whole years 1000 to 2100, percents 1 to 100.
export const PLAIN_YEAR_MIN = 1000
export const PLAIN_YEAR_MAX = 2100
export const PLAIN_PERCENT_MIN = 1
export const PLAIN_PERCENT_MAX = 100

export type PlainTier = 'Dialed' | 'Close' | 'Warm' | 'Cold' | 'Miss'

export type PlainCandidate = {
  name: string
  value: number
}

export type PlainParsedRound = {
  index: number
  prompt: string
  reveal: string
  kind: 'estimate' | 'target'
  golden: boolean
  finale: boolean
  yearMode: boolean
  percentMode: boolean
  k: number
  target: number
  candidates: PlainCandidate[]
}

export type PlainRoundScore = {
  points: number
  base: number
  tier: PlainTier
  dialed: boolean
}

export type PlainReplay = {
  score: number
  dialedCount: number
  rounds: PlainRoundScore[]
}

const SUFFIX_MULT: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  billion: 1e9,
  t: 1e12,
  trillion: 1e12,
}

/** Returns the browser storage key for one day's Plain run. */
export function plainRunKey(day: string): string {
  return `${PLAIN_RUN_PREFIX}:${day}:${day}`
}

/** Parses a numeric guess or reveal value, supporting commas, currency symbols, percents and k/m/b/t suffixes. */
export function parsePlainNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '')
  const match = cleaned.match(/^[~$€£]?\s*(-?\d+(?:\.\d+)?)(?:([kmbt])|\s*(thousand|million|billion|trillion))?\b/i)
  if (!match) return null
  const num = Number(match[1])
  if (!Number.isFinite(num)) return null
  const suffix = (match[2] ?? match[3])?.toLowerCase()
  const mult = suffix ? (SUFFIX_MULT[suffix] ?? 1) : 1
  const value = num * mult
  return Number.isFinite(value) ? value : null
}

/** Returns the closeness exponent for an edition date: 3.3 before 2026-10-22, 2 from then on or when undated. */
export function plainK(day?: string): number {
  return day && day < PLAIN_K_SINCE ? PLAIN_K_BEFORE : PLAIN_K
}

/** Parses a flight-time value such as "14h 45m" or "55m" into minutes. */
function parsePlainDuration(raw: string): number | null {
  const match = raw.trim().match(/^(?:(\d+)h)?\s*(?:(\d+)m)?(?![a-z])/i)
  if (!match || (match[1] === undefined && match[2] === undefined)) return null
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
}

/** Extracts the target value, round flags and any target-round candidates from a Plain archive reveal block. */
export function parsePlainRound(round: PlainRawRound, index: number, day?: string): PlainParsedRound {
  const k = plainK(day)
  const lines = round.reveal
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const head = lines[0] ?? ''
  const golden = /Golden Round/i.test(head)
  const finale = /Finale/i.test(head) || index === PLAIN_ROUNDS - 1
  const yearMode =
    /Guess the Year/i.test(head) ||
    /\b(?:in what year|what year)\b/i.test(round.prompt) ||
    /\bthe exact year\b/i.test(round.reveal)
  const valueLine = lines[lines.findIndex((l) => l === 'The answer') + 1] ?? ''
  const valueText = lines.find((l) => /^Target/i.test(l))?.replace(/^Target\s*/i, '') ?? valueLine
  const percentMode = !yearMode && /^[\d.,]+\s*%$/.test(valueText)

  const targetLineIdx = lines.findIndex((l) => /^Target/i.test(l))
  if (targetLineIdx >= 0) {
    const targetText = lines[targetLineIdx]!.replace(/^Target\s*/i, '')
    // Flight-time rounds give every value as hours and minutes, which the number parser reads as millions.
    const parseValue = /^\d+h\b/.test(targetText) || /^\d+m$/.test(targetText) ? parsePlainDuration : parsePlainNumber
    const targetVal = parseValue(targetText)
    if (targetVal === null || targetVal <= 0) {
      throw new Error(`Invalid Plain target in round ${index + 1}`)
    }
    const candidates: PlainCandidate[] = []
    for (let i = targetLineIdx + 1; i < lines.length; i++) {
      const line = lines[i]!
      if (line === 'Best answer' || line === 'Also close') {
        const name = lines[i + 1]
        const valLine = lines[i + 3]
        const val = valLine ? parseValue(valLine.split('·')[0]!) : null
        if (name && val !== null && val > 0) candidates.push({ name, value: val })
      } else if (/^(Dialed|Close|Warm|Cold|Miss)$/.test(line)) {
        const name = lines[i - 1]
        const valLine = lines[i + 1]
        const val = valLine ? parseValue(valLine.split('·')[0]!) : null
        if (name && name !== 'Best answer' && name !== 'Also close' && val !== null && val > 0) {
          if (!candidates.some((c) => c.name === name)) candidates.push({ name, value: val })
        }
      }
    }
    return {
      index,
      prompt: round.prompt,
      reveal: round.reveal,
      kind: 'target',
      golden,
      finale,
      yearMode,
      percentMode,
      k,
      target: targetVal,
      candidates: round.answerTable?.answers ?? candidates,
    }
  }

  const ansIdx = lines.findIndex((l) => l === 'The answer')
  const ansLine = ansIdx >= 0 ? lines[ansIdx + 1] : undefined
  const targetVal = ansLine ? parsePlainNumber(ansLine) : null
  if (targetVal === null || targetVal <= 0) {
    throw new Error(`Invalid Plain answer in round ${index + 1}`)
  }

  return {
    index,
    prompt: round.prompt,
    reveal: round.reveal,
    kind: 'estimate',
    golden,
    finale,
    yearMode,
    percentMode,
    k,
    target: targetVal,
    candidates: [],
  }
}

/**
 * Scores a single Plain round: round(100 * exp(-k * |ln(ratio)|)), +25 when Dialed (within 1%), and Golden x2.
 * Year and percent rounds first map the guess to exp((guess - target) / 32 or 55) against a target of 1, so only the
 * exact year is Dialed and the year tier limits fall at 3, 9 and 22 years.
 */
export function scorePlainRound(
  target: number,
  guess: number | null,
  opts: { golden?: boolean; yearMode?: boolean; percentMode?: boolean; k?: number } = {},
): PlainRoundScore {
  if (target <= 0 || !Number.isFinite(target)) {
    throw new Error('Plain target must be a positive finite number')
  }
  if (guess === null || !Number.isFinite(guess) || guess <= 0) {
    return { points: 0, base: 0, tier: 'Miss', dialed: false }
  }

  const divisor = opts.yearMode ? PLAIN_YEAR_DIVISOR : opts.percentMode ? PLAIN_PERCENT_DIVISOR : 0
  const scaled = divisor ? Math.exp((guess - target) / divisor) : guess / target
  const dist = Math.abs(Math.log(scaled))
  const base = Math.round(PLAIN_MAX_POINTS_BASE * Math.exp(-(opts.k ?? PLAIN_K) * dist))
  const dialed = (divisor ? Math.abs(scaled - 1) : Math.abs(guess - target) / target) <= PLAIN_DIALED_THRESHOLD
  const ratio = Math.exp(dist)
  let tier: PlainTier
  if (dialed) {
    tier = 'Dialed'
  } else if (ratio <= PLAIN_TIER_RATIOS.close) {
    tier = 'Close'
  } else if (ratio <= PLAIN_TIER_RATIOS.warm) {
    tier = 'Warm'
  } else if (ratio <= PLAIN_TIER_RATIOS.cold) {
    tier = 'Cold'
  } else {
    tier = 'Miss'
  }

  const rawPoints = base + (dialed ? PLAIN_DIALED_BONUS : 0)
  const points = opts.golden ? rawPoints * PLAIN_GOLDEN_MULTIPLIER : rawPoints
  return { points, base, tier, dialed }
}

/**
 * Computes net altitude gained in meters for one round: 10 m a point, minus the sink after 3 free seconds
 * (4 m/s, at most 108 m). A round that timed out climbs nothing and loses the full 108 m.
 */
export function plainRoundAltitude(points: number, elapsedSeconds?: number, timedOut = false): number {
  if (timedOut) return -PLAIN_SINK_MAX
  const climb = points * PLAIN_METERS_PER_POINT
  if (elapsedSeconds === undefined) return climb
  const sink = Math.min(PLAIN_SINK_MAX, Math.max(0, (elapsedSeconds - PLAIN_SINK_GRACE_S) * PLAIN_SINK_PER_S))
  return climb - Math.round(sink)
}

/** Replays all 7 Plain rounds against a dated edition and returns total points and per-round results. */
export function replayPlain(
  edition: PlainEdition & { date?: string },
  guesses: readonly (string | number | null)[],
): PlainReplay | string {
  if (guesses.length !== PLAIN_ROUNDS) return 'Plain requires seven round guesses'
  const rounds: PlainRoundScore[] = []
  let score = 0
  let dialedCount = 0

  for (const [i, rawRound] of edition.rounds.entries()) {
    const parsed = parsePlainRound(rawRound, i, edition.date)
    const input = guesses[i]
    let numericGuess: number | null = null

    if (rawRound.answerTable && input !== null) {
      const guess = typeof input === 'string' ? input.trim().toLowerCase() : null
      const candidate =
        rawRound.answerTable.answers.find((answer) => answer.name.toLowerCase() === guess) ??
        rawRound.answerTable.answers.find((answer) => answer.aka?.some((alias) => alias.toLowerCase() === guess))
      if (!candidate) return `Invalid Plain guess in round ${i + 1}`
      numericGuess = candidate.value
    } else if (typeof input === 'number') {
      if (!Number.isFinite(input) || input <= 0) return `Plain guess in round ${i + 1} must be positive`
      numericGuess = input
    } else if (typeof input === 'string') {
      const trimmed = input.trim()
      if (trimmed.length > 0) {
        const candidate = parsed.candidates.find((c) => c.name.toLowerCase() === trimmed.toLowerCase())
        numericGuess = candidate ? candidate.value : parsePlainNumber(trimmed)
        if (numericGuess === null || numericGuess <= 0) {
          return `Invalid Plain guess in round ${i + 1}`
        }
      }
    }

    if (
      numericGuess !== null &&
      parsed.yearMode &&
      (!Number.isInteger(numericGuess) || numericGuess < PLAIN_YEAR_MIN || numericGuess > PLAIN_YEAR_MAX)
    ) {
      return `Invalid Plain year in round ${i + 1}`
    }
    if (
      numericGuess !== null &&
      parsed.percentMode &&
      (numericGuess < PLAIN_PERCENT_MIN || numericGuess > PLAIN_PERCENT_MAX)
    ) {
      return `Invalid Plain percent in round ${i + 1}`
    }

    const res = scorePlainRound(parsed.target, numericGuess, {
      golden: parsed.golden,
      yearMode: parsed.yearMode,
      percentMode: parsed.percentMode,
      k: parsed.k,
    })
    rounds.push(res)
    score += res.points
    if (res.dialed) dialedCount++
  }

  return { score, dialedCount, rounds }
}

const TIER_MARK: Record<PlainTier, string> = {
  Dialed: '🎯',
  Close: '🟩',
  Warm: '🟨',
  Cold: '🟧',
  Miss: '🟥',
}

/**
 * Returns the share of the day's players whose altitude is below `meters`, from playplain.app's public
 * `/api/curve/<day>` histogram (`binSize` metres per bin), counting the player's own bin as half below, or null
 * while the curve is not ready.
 */
export function plainPercentile(curve: { status: string; binSize: number; histogram: number[] }, meters: number) {
  const total = curve.histogram.reduce((a, b) => a + b, 0)
  if (curve.status !== 'ready' || !total || !(curve.binSize > 0)) return null
  const bin = Math.floor(meters / curve.binSize)
  let below = 0
  curve.histogram.forEach((n, i) => {
    if (i < bin) below += n
    else if (i === bin) below += n / 2
  })
  return (100 * below) / total
}

/** Formats a rounded, nonnegative share number with the publisher's thousands grouping. */
function formatPlainShareInteger(rounded: number): string {
  return (rounded >= 1e21 ? BigInt(rounded) : rounded).toLocaleString('en-US')
}

/**
 * Formats the share summary for a completed Plain sheet as playplain.app's share function does (module 252190):
 * `Plain #<n> ✈️ <altitude>`, tier marks, optional Top 50% and streak lines joined by ` · `, then the link.
 * Module 175379 formats altitude as rounded, grouped metres with a Unicode minus or an em dash for nonfinite input.
 */
export function plainShareText(
  puzzle: { editionId: number | string },
  replay: PlainReplay,
  meters: number,
  streak = 0,
  percentile: number | null = null,
): string {
  const marks = replay.rounds.map((r) => TIER_MARK[r.tier]).join('')
  const roundedMeters = Math.round(meters)
  const altitude = Number.isFinite(roundedMeters)
    ? `${roundedMeters < 0 ? '−' : ''}${formatPlainShareInteger(Math.abs(roundedMeters))} m`
    : '—'
  const extras: string[] = []
  if (percentile !== null && Number.isFinite(percentile)) {
    const roundedPercentile = Number(percentile.toFixed(9))
    const top = Math.max(1, 100 - Math.floor(Math.min(100, Math.max(0, roundedPercentile))))
    if (top <= 50) extras.push(`Top ${top}% today`)
  }
  if (streak >= 2) {
    const days = Number.isFinite(streak) ? formatPlainShareInteger(Math.round(streak)) : '—'
    extras.push(`🔥 ${days}-day streak`)
  }
  return [
    `Plain #${puzzle.editionId} ✈️ ${altitude}`,
    marks,
    ...(extras.length ? [extras.join(' · ')] : []),
    'sfjc.dev/games/plain',
  ].join('\n')
}
