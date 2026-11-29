/**
 * Parses Plain's seven daily rounds and scores estimates and target picks
 * using the publisher's log-ratio closeness formula, Dialed bonus, year rule and Golden Round multiplier.
 */

import type { PlainEdition, PlainRawRound } from './publisher-editions/formats'

export const PLAIN_ROUNDS = 7
export const PLAIN_MAX_POINTS = 1000
export const PLAIN_DIALED_BONUS = 25
export const PLAIN_RUN_PREFIX = 'plain:v1'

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
  const match = cleaned.match(
    /^[~$€£]?\s*(-?\d+(?:\.\d+)?)(?:([kmbt])|\s*(thousand|million|billion|trillion))?\b/i,
  )
  if (!match) return null
  const num = Number(match[1])
  if (!Number.isFinite(num)) return null
  const suffix = (match[2] ?? match[3])?.toLowerCase()
  const mult = suffix ? (SUFFIX_MULT[suffix] ?? 1) : 1
  const value = num * mult
  return Number.isFinite(value) ? value : null
}

/** Parses a flight-time value such as "14h 45m" or "55m" into minutes. */
function parsePlainDuration(raw: string): number | null {
  const match = raw.trim().match(/^(?:(\d+)h)?\s*(?:(\d+)m)?(?![a-z])/i)
  if (!match || (match[1] === undefined && match[2] === undefined)) return null
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
}

/** Extracts the target value, round flags and any target-round candidates from a Plain archive reveal block. */
export function parsePlainRound(round: PlainRawRound, index: number): PlainParsedRound {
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
    target: targetVal,
    candidates: [],
  }
}

/** Scores a single Plain round using round(100 * exp(-2 * |ln(guess / target)|)), Dialed +25 and Golden x2. */
export function scorePlainRound(
  target: number,
  guess: number | null,
  opts: { golden?: boolean; yearMode?: boolean } = {},
): PlainRoundScore {
  if (target <= 0 || !Number.isFinite(target)) {
    throw new Error('Plain target must be a positive finite number')
  }
  if (guess === null || !Number.isFinite(guess) || guess <= 0) {
    return { points: 0, base: 0, tier: 'Miss', dialed: false }
  }

  const dist = Math.abs(Math.log(guess / target))
  const base = Math.round(100 * Math.exp(-2 * dist))
  const relErr = Math.abs(guess - target) / target
  const dialed = opts.yearMode ? Math.round(guess) === Math.round(target) : relErr <= 0.01

  let tier: PlainTier
  if (dialed) {
    tier = 'Dialed'
  } else if (opts.yearMode ? Math.abs(Math.round(guess) - Math.round(target)) <= 3 : base >= 83) {
    tier = 'Close'
  } else if (base >= 55) {
    tier = 'Warm'
  } else if (base >= 25) {
    tier = 'Cold'
  } else {
    tier = 'Miss'
  }

  const rawPoints = base + (dialed ? PLAIN_DIALED_BONUS : 0)
  const points = opts.golden ? rawPoints * 2 : rawPoints
  return { points, base, tier, dialed }
}

/** Computes net altitude gained in meters for one round after 3 free seconds and 4 m/s sinking (max 108 m). */
export function plainRoundAltitude(points: number, elapsedSeconds?: number): number {
  const climb = points * 10
  if (elapsedSeconds === undefined) return climb
  const sink = Math.min(108, Math.max(0, Math.floor(elapsedSeconds - 3) * 4))
  return points === 0 ? -108 : climb - sink
}

/** Replays all 7 Plain rounds against a dated edition and returns total points and per-round results. */
export function replayPlain(
  edition: PlainEdition,
  guesses: readonly (string | number | null)[],
): PlainReplay | string {
  if (guesses.length !== PLAIN_ROUNDS) return 'Plain requires seven round guesses'
  const rounds: PlainRoundScore[] = []
  let score = 0
  let dialedCount = 0

  for (const [i, rawRound] of edition.rounds.entries()) {
    const parsed = parsePlainRound(rawRound, i)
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
export function plainShareText(
  puzzle: { date: string; editionId: number | string },
  replay: PlainReplay,
): string {
  const marks = replay.rounds.map((r) => TIER_MARK[r.tier]).join('')
  return `Plain #${puzzle.editionId} · ${puzzle.date}\n${marks}\n${replay.score}/${PLAIN_MAX_POINTS} · sfjc.dev/games/plain`
}
