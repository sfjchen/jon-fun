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
  const yearMode = /Guess the Year/i.test(head) || /\b(?:in what year|what year)\b/i.test(round.prompt)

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
      k,
      target: targetVal,
      candidates,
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
    k,
    target: targetVal,
    candidates: [],
  }
}

/**
 * Scores a single Plain round: round(100 * exp(-k * |ln(guess / target)|)), +25 when Dialed (within 1%, or the exact
 * year in a Guess the Year round), and Golden x2. Tiers follow the ratio limits; a year within 3 years is Close.
 */
export function scorePlainRound(
  target: number,
  guess: number | null,
  opts: { golden?: boolean; yearMode?: boolean; k?: number } = {},
): PlainRoundScore {
  if (target <= 0 || !Number.isFinite(target)) {
    throw new Error('Plain target must be a positive finite number')
  }
  if (guess === null || !Number.isFinite(guess) || guess <= 0) {
    return { points: 0, base: 0, tier: 'Miss', dialed: false }
  }

  const dist = Math.abs(Math.log(guess / target))
  const base = Math.round(PLAIN_MAX_POINTS_BASE * Math.exp(-(opts.k ?? PLAIN_K) * dist))
  const dialed = opts.yearMode
    ? Math.round(guess) === Math.round(target)
    : Math.abs(guess - target) / target <= PLAIN_DIALED_THRESHOLD

  const ratio = Math.max(guess / target, target / guess)
  let tier: PlainTier
  if (dialed) {
    tier = 'Dialed'
  } else if (opts.yearMode ? Math.abs(Math.round(guess) - Math.round(target)) <= 3 : ratio <= PLAIN_TIER_RATIOS.close) {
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

    if (typeof input === 'number') {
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

    const res = scorePlainRound(parsed.target, numericGuess, {
      golden: parsed.golden,
      yearMode: parsed.yearMode,
      k: parsed.k,
    })
    rounds.push(res)
    score += res.points
    if (res.dialed) dialedCount++
  }

  return { score, dialedCount, rounds }
}

const TIER_MARK: Record<PlainTier, string> = {
  Dialed: '🟦',
  Close: '🟩',
  Warm: '🟨',
  Cold: '🟧',
  Miss: '⬜',
}

/** Formats the share summary for a completed Plain sheet. */
export function plainShareText(puzzle: { date: string; editionId: number | string }, replay: PlainReplay): string {
  const marks = replay.rounds.map((r) => TIER_MARK[r.tier]).join('')
  return `Plain #${puzzle.editionId} · ${puzzle.date}\n${marks}\n${replay.score}/${PLAIN_MAX_POINTS} · sfjc.dev/games/plain`
}
