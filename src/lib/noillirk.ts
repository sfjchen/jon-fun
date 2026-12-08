/** Replays and scores a Noillirk (Crowdict) ten-prompt daily edition using the publisher's rules. */

import type { CrowdictEdition, CrowdictPrompt } from './publisher-editions/formats'

export const NOILLIRK_FIRST_DAY = '2026-10-15'
export const NOILLIRK_ROUNDS = 10
export const NOILLIRK_ROUND_MS = 30_000
export const NOILLIRK_MAX_ANSWER_LENGTH = 40
export const NOILLIRK_RUN_PREFIX = 'noillirk:v1'
export const NOILLIRK_WEIGHTS = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4] as const
export const NOILLIRK_BAND_POINTS = [10, 25, 50, 75, 100] as const
export const NOILLIRK_MAX_POINTS = 2500

export type NoillirkBand = 0 | 1 | 2 | 3 | 4

export interface NoillirkBandMeta {
  id: NoillirkBand
  name: string
  points: number
  circle: string
  color: string
  line: string
}

export const NOILLIRK_BANDS: readonly NoillirkBandMeta[] = [
  { id: 0, name: 'Off the Board', points: 10, circle: '⚪', color: '#7D86A8', line: 'Right, but few people said it.' },
  { id: 1, name: 'Top 10', points: 25, circle: '🔵', color: '#3FB6E0', line: 'Made the top ten.' },
  { id: 2, name: 'Top 5', points: 50, circle: '🟣', color: '#9C7BFF', line: "In the board's top five." },
  { id: 3, name: 'Runner-up', points: 75, circle: '🟠', color: '#FF7A59', line: 'Second or third on the board.' },
  { id: 4, name: '#1 Answer', points: 100, circle: '🟡', color: '#FFC83D', line: 'The answer most people give.' },
]

export interface NoillirkTopAnswer {
  canonical: string
  band: NoillirkBand
  sharePct?: number
}

export const NOILLIRK_MISS_CIRCLE = '⚫'

/** Returns the Classic Daily edition number for a valid calendar date. */
export function noillirkEditionNumber(day: string): number {
  return 1 + (Date.parse(day) - Date.parse(NOILLIRK_FIRST_DAY)) / 86_400_000
}

export interface NoillirkBoardEntry {
  aid?: number
  canonical: string
  band: NoillirkBand
}

export interface NoillirkRoundResult {
  promptId: string
  typed: string
  canonical: string | null
  band: NoillirkBand | null
  base: number
  weight: number
  points: number
  people: number
}

export interface NoillirkReplayResult {
  score: number
  people: number
  bands: [number, number, number, number, number]
  rounds: NoillirkRoundResult[]
}

export interface NoillirkStanding {
  rank: number
  tied: number
  total: number
  better: number
}

const ANGLE_RE = /[<>]/g
const SPACE_RE = /\s+/g
const CONTROL_RE = /[\p{Cc}\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu
const DIACRITICS_RE = /\p{M}+/gu
const AMP_RE = /&/g
const STRIP_PUNCT_RE = /['’`.,!?:;()"“”]/g
const SPACE_PUNCT_RE = /[-–—_/]/g
const ARTICLE_RE = /^(?:the|a|an) /
const DOMAIN_RE = /https?:|www\.|\b[\p{L}\p{N}-]+\.(?:com|net|org|io|co|me|app|dev|gg|tv|ly|xyz|info|biz|us|uk|ca)\b/iu
const PHONE_RE = /(?:\d[\s().+-]*){7,}/
const AT_RE = /@/

/** Returns the browser storage key for one day's Noillirk run. */
export function noillirkRunKey(day: string): string {
  return `${NOILLIRK_RUN_PREFIX}:${day}:${day}`
}

/** Cleans raw input text using Crowdict's clean-text rules. */
export function cleanNoillirkText(raw: string): string {
  return raw.replace(ANGLE_RE, '').replace(SPACE_RE, ' ').replace(CONTROL_RE, '').replace(SPACE_RE, ' ').trim()
}

/** Validates cleaned input against Crowdict's length (1-40 code points) and URL/phone/@ refusal rules. */
export function isValidNoillirkGuess(raw: string): string | null {
  const cleaned = cleanNoillirkText(raw)
  const len = Array.from(cleaned).length
  if (len < 1 || len > NOILLIRK_MAX_ANSWER_LENGTH) return null
  if (DOMAIN_RE.test(cleaned) || PHONE_RE.test(cleaned) || AT_RE.test(cleaned)) return null
  return cleaned
}

/** Normalizes an answer string using Crowdict's exact diacritic, punctuation, ampersand and article rules. */
export function normalizeNoillirkAnswer(raw: string): string {
  return cleanNoillirkText(raw)
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS_RE, '')
    .replace(AMP_RE, ' and ')
    .replace(STRIP_PUNCT_RE, '')
    .replace(SPACE_PUNCT_RE, ' ')
    .replace(SPACE_RE, ' ')
    .trim()
    .replace(ARTICLE_RE, '')
}

/** Returns the known board entries for a prompt from its captured board or archived top-5 results. */
export function noillirkPromptBoard(prompt: CrowdictPrompt): NoillirkBoardEntry[] {
  if (prompt.board && prompt.board.length > 0) {
    return prompt.board.map((entry) => ({ aid: entry.aid, canonical: entry.canonical, band: entry.band }))
  }
  const entries: NoillirkBoardEntry[] = []
  if (prompt.top) {
    for (const [i, item] of prompt.top.entries()) {
      const band: NoillirkBand = i === 0 ? 4 : i <= 2 ? 3 : 2
      entries.push({ canonical: item.name, band })
    }
  }
  if (prompt.once) {
    entries.push({ canonical: prompt.once, band: 0 })
  }
  return entries
}

/** Returns the top board answers (up to `limit`) in display order for the round reveal. */
export function noillirkTopAnswers(prompt: CrowdictPrompt, limit = 5): NoillirkTopAnswer[] {
  if (prompt.top && prompt.top.length > 0) {
    return prompt.top.slice(0, limit).map((item, i) => ({
      canonical: item.name,
      band: (i === 0 ? 4 : i <= 2 ? 3 : 2) as NoillirkBand,
      sharePct: item.share,
    }))
  }
  if (!prompt.board || prompt.board.length === 0) return []

  const byAid = new Map(prompt.board.map((entry) => [entry.aid, entry]))
  const result: NoillirkTopAnswer[] = []
  const seen = new Set<number>()

  if (prompt.crowd && prompt.crowd.length > 0) {
    for (const [aid, share] of prompt.crowd) {
      const entry = byAid.get(aid)
      if (!entry || seen.has(aid)) continue
      seen.add(aid)
      result.push({
        canonical: entry.canonical,
        band: entry.band,
        sharePct: Math.round(share * 1000) / 10,
      })
      if (result.length >= limit) return result
    }
  }

  const ranked = [...prompt.board].filter((entry) => entry.band > 0 && !seen.has(entry.aid))
  ranked.sort((a, b) => b.band - a.band)
  for (const entry of ranked) {
    result.push({ canonical: entry.canonical, band: entry.band })
    if (result.length >= limit) break
  }
  return result
}

/** Matches a raw typed guess against a prompt's known board entries when it passes Crowdict input rules. */
export function matchNoillirkAnswer(prompt: CrowdictPrompt, rawGuess: string): NoillirkBoardEntry | null {
  const valid = isValidNoillirkGuess(rawGuess)
  if (!valid) return null
  const normalized = normalizeNoillirkAnswer(valid)
  if (!normalized) return null
  for (const entry of noillirkPromptBoard(prompt)) {
    if (normalizeNoillirkAnswer(entry.canonical) === normalized) return entry
  }
  return null
}

/** Computes the normalized crowd people count for one round's points (`floor(points / 25)`). */
export function noillirkPeople(points: number): number {
  return Math.floor(Math.max(0, points) / 25)
}

/** Totals the scoring dots in a Classic Crowd share. The text can be edited, so the score is unverified. */
export function noillirkSharedScore(share: string, day: string): number | null {
  const [header = '', second = '', third = ''] = share
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
  const match = /^(?:Crowdict|Noillirk) #([\d,]+) · (?:🧍(\d{1,3})\/100|[\d,.]+\s?(?:km|m))$/u.exec(header)
  const edition = noillirkEditionNumber(day)
  if (!match || edition < 1 || match[1] !== edition.toLocaleString('en-US')) return null

  // Tabletop puts the dots after the header. Sky Climb includes a zone line first.
  const dots = [...(match[2] === undefined ? third : second).replace(/\uFE0F/g, '')]
  if (dots.length !== NOILLIRK_ROUNDS) return null
  let score = 0
  let people = 0
  for (const [index, dot] of dots.entries()) {
    if (dot === NOILLIRK_MISS_CIRCLE) continue
    const band = NOILLIRK_BANDS.find((band) => band.circle === dot)
    if (!band) return null
    const points = band.points * NOILLIRK_WEIGHTS[index]!
    score += points
    people += noillirkPeople(points)
  }
  return match[2] === undefined || Number(match[2]) === people ? score : null
}

/** Scores one prompt answer using Crowdict's confirmed board entries and round weights. */
export function scoreNoillirkRound(
  prompt: CrowdictPrompt,
  roundIndex: number,
  rawGuess: string | null,
): NoillirkRoundResult {
  const typed = rawGuess === null ? '' : cleanNoillirkText(rawGuess)
  const hit = typed ? matchNoillirkAnswer(prompt, typed) : null
  // Only confirmed accepted answers (on the prompt board or confirmed off-board) score points.
  const band: NoillirkBand | null = hit ? hit.band : null
  const base = band === null ? 0 : NOILLIRK_BAND_POINTS[band]
  const weight = NOILLIRK_WEIGHTS[roundIndex] ?? 1
  const points = base * weight
  const people = noillirkPeople(points)
  return {
    promptId: prompt.id,
    typed,
    canonical: hit ? hit.canonical : null,
    band,
    base,
    weight,
    points,
    people,
  }
}

/** Replays ten raw prompt answers against a dated Crowdict sheet and returns the scored result. */
export function replayNoillirk(
  edition: Pick<CrowdictEdition, 'prompts'>,
  answers: readonly (string | null)[],
): NoillirkReplayResult | string {
  if (answers.length !== NOILLIRK_ROUNDS) return 'Noillirk needs ten answers'
  if (edition.prompts.length !== NOILLIRK_ROUNDS) return 'Crowdict edition must have ten prompts'

  const bands: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  const rounds: NoillirkRoundResult[] = []
  let rawScore = 0
  let totalPeople = 0

  for (const [i, prompt] of edition.prompts.entries()) {
    const round = scoreNoillirkRound(prompt, i, answers[i] ?? null)
    if (round.band !== null) bands[round.band] += 1
    rawScore += round.points
    totalPeople += round.people
    rounds.push(round)
  }

  return {
    score: Math.min(NOILLIRK_MAX_POINTS, rawScore),
    people: totalPeople,
    bands,
    rounds,
  }
}

/** Computes rank and percentile against Crowdict's live leaderboard [score, people, count] rows. */
export function noillirkPercentile(
  rows: readonly (readonly [number, number, number])[],
  score: number,
  people = noillirkPeople(score),
): NoillirkStanding {
  let above = 0
  let tied = 0
  let below = 0
  for (const [rowScore, rowPeople, count] of rows) {
    if (rowScore > score || (rowScore === score && rowPeople > people)) {
      above += count
    } else if (rowScore === score && rowPeople === people) {
      tied += count
    } else {
      below += count
    }
  }
  const tiedCount = Math.max(tied, 1)
  const total = above + tiedCount + below
  return {
    rank: above + 1,
    tied: tiedCount - 1,
    total,
    better: total > 1 ? Math.floor((100 * below) / total) : 0,
  }
}

/** Returns Crowdict's `Top N%` badge value when the player beat at least 30% of the field, or null. */
export function noillirkTopPercent(better: number): number | null {
  return better < 30 ? null : Math.max(1, 100 - better)
}

/** Returns Crowdict's end-of-game title for a completed ten-round crowd run. */
export function noillirkTitle(rounds: readonly Pick<NoillirkRoundResult, 'band'>[]): string {
  const counts: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  for (const r of rounds) {
    if (r.band !== null) counts[r.band] += 1
  }
  const weighted = counts.reduce((sum, count, band) => sum + count * band, 0)
  const avg = rounds.length > 0 ? weighted / rounds.length : 0
  if (counts[4] >= 3) return 'Mind Reader'
  if (counts[4] >= 2 && counts[0] >= 3) return 'Hit or Miss'
  if (avg >= 1.8) return 'Crowd Whisperer'
  if (avg >= 1.2) return 'Close Call'
  if (avg >= 0.6) return 'Own Lane'
  return 'Free Thinker'
}

/** Formats Crowdict's share summary for a completed daily run. */
export function noillirkShareText(
  puzzle: { editionId: number | string },
  result: { rounds: readonly Pick<NoillirkRoundResult, 'band' | 'people'>[]; people?: number },
): string {
  const dots = result.rounds
    .map((r) => (r.band === null ? NOILLIRK_MISS_CIRCLE : NOILLIRK_BANDS[r.band]!.circle))
    .join('')
  const people = result.people ?? result.rounds.reduce((sum, r) => sum + r.people, 0)
  const title = noillirkTitle(result.rounds)
  return `Noillirk #${puzzle.editionId} · 🧍${people}/100\n${dots}\n${title}\nsfjc.dev/games/noillirk`
}
