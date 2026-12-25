/** Replays and scores a Noillirk (Crowdict) ten-prompt daily edition using the publisher's rules. */

import type { CrowdictEdition, CrowdictPrompt } from './publisher-editions/formats'

export const NOILLIRK_FIRST_DAY = '2026-10-15'
export const NOILLIRK_ROUNDS = 10
export const NOILLIRK_ROUND_MS = 30_000
export const NOILLIRK_REVEAL_MS = 3_000
export const NOILLIRK_MAX_ANSWER_LENGTH = 40
export const NOILLIRK_RUN_PREFIX = 'noillirk:v1'
export const NOILLIRK_MATCHER_VERSION = 2 as const
export type NoillirkMatcherVersion = 1 | 2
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

export interface NoillirkClimbMarker {
  alt: number
  text: string
}

export interface NoillirkClimbZone {
  id: string
  name: string
  blurb: string
  from: number
  to: number
  alt: readonly [number, number]
  screens: number
  sky: readonly [string, string]
  markers: readonly NoillirkClimbMarker[]
}

/** Crowdict Sky Climb zones mapping cumulative run points to meters climbed, sky palette, and landmarks. */
export const NOILLIRK_CLIMB_ZONES: readonly NoillirkClimbZone[] = [
  {
    id: 'forest-floor',
    name: 'The Pond Path',
    blurb: 'Moss, ferns and a still pond. Time to take off.',
    from: 0,
    to: 40,
    alt: [0, 3],
    screens: 2.5,
    sky: ['#1d5c4a', '#8fd6b0'],
    markers: [],
  },
  {
    id: 'the-trunks',
    name: 'Among the Trunks',
    blurb: 'Trunks like pillars, and sunbeams slanting in between.',
    from: 40,
    to: 100,
    alt: [3, 30],
    screens: 2.5,
    sky: ['#22675a', '#94d8c0'],
    markers: [{ alt: 30, text: 'A ten-storey building · 30 m' }],
  },
  {
    id: 'the-canopy',
    name: 'The Treetops',
    blurb: 'The tallest trees give out here. Above them, only sky.',
    from: 100,
    to: 250,
    alt: [30, 120],
    screens: 2.5,
    sky: ['#3f9fd2', '#b6e6ee'],
    markers: [{ alt: 93, text: 'Statue of Liberty, torch · 93 m' }],
  },
  {
    id: 'over-the-valley',
    name: 'Over the Valley',
    blurb: 'Fields, a river and a village, all shrinking fast.',
    from: 250,
    to: 550,
    alt: [120, 800],
    screens: 3,
    sky: ['#2a6fc9', '#9fd0f5'],
    markers: [{ alt: 330, text: 'Eiffel Tower · 330 m' }],
  },
  {
    id: 'low-clouds',
    name: 'Into the Overcast',
    blurb: 'Grey cotton on both sides. The ground is gone.',
    from: 550,
    to: 850,
    alt: [800, 2000],
    screens: 3,
    sky: ['#3a76c4', '#c3dcf2'],
    markers: [{ alt: 1085, text: 'Table Mountain · 1,085 m' }],
  },
  {
    id: 'snowline',
    name: 'The Snowline',
    blurb: 'Snowfields and sharp ridges. The air turns thin and cold.',
    from: 850,
    to: 1250,
    alt: [2000, 5000],
    screens: 3,
    sky: ['#3d6fb5', '#b9d2ea'],
    markers: [{ alt: 3776, text: 'Mount Fuji · 3,776 m' }],
  },
  {
    id: 'inside-the-storm',
    name: 'Inside the Storm',
    blurb: 'Black cloud all round, rain blown sideways, then a flash.',
    from: 1250,
    to: 1650,
    alt: [5000, 8000],
    screens: 3,
    sky: ['#1c2244', '#474f78'],
    markers: [{ alt: 5895, text: 'Kilimanjaro · 5,895 m' }],
  },
  {
    id: 'everest-height',
    name: 'Everest Height',
    blurb: 'Level with the highest summit on Earth, snow streaming off it.',
    from: 1650,
    to: 1900,
    alt: [8000, 9500],
    screens: 2.5,
    sky: ['#2c4a86', '#e6b494'],
    markers: [{ alt: 8849, text: 'Mount Everest · 8,849 m' }],
  },
  {
    id: 'cruising-altitude',
    name: 'Cruising Altitude',
    blurb: 'Airliners draw white lines across the sky. The sun starts to sink.',
    from: 1900,
    to: 2200,
    alt: [9500, 12000],
    screens: 2.5,
    sky: ['#3a3478', '#f2a070'],
    markers: [
      { alt: 10700, text: 'Airliners cruise · 10.7 km' },
      { alt: 11300, text: 'Highest bird on record · 11.3 km' },
    ],
  },
  {
    id: 'jet-stream',
    name: 'The Jet Stream',
    blurb: 'Wind faster than a train, and the sun going down in red.',
    from: 2200,
    to: 2800,
    alt: [12000, 16000],
    screens: 3,
    sky: ['#1a1c46', '#6b4a8a'],
    markers: [
      { alt: 13100, text: "A passenger jet's ceiling · 13.1 km" },
      { alt: 14000, text: 'A perfect daily · 14 km' },
    ],
  },
  {
    id: 'ozone-layer',
    name: 'The Ozone Layer',
    blurb: 'Airliners are far below now. The last of the sunset clings to the curve of the world.',
    from: 2800,
    to: 3600,
    alt: [16000, 30000],
    screens: 3,
    sky: ['#0d1230', '#23305e'],
    markers: [
      { alt: 18300, text: 'Concorde flew this high · 18 km' },
      { alt: 25929, text: 'SR-71 height record · 25.9 km' },
    ],
  },
  {
    id: 'high-stratosphere',
    name: 'The High Stratosphere',
    blurb: 'The sky overhead has gone black. Only balloons the size of stadiums get this high.',
    from: 3600,
    to: 4400,
    alt: [30000, 50000],
    screens: 3,
    sky: ['#090c26', '#172452'],
    markers: [{ alt: 41419, text: "Alan Eustace's jump, 2014 · 41 km" }],
  },
  {
    id: 'mesosphere',
    name: 'The Mesosphere',
    blurb: 'Too thin to breathe, but thick enough to set grit from space alight.',
    from: 4400,
    to: 5300,
    alt: [50000, 80000],
    screens: 3,
    sky: ['#060920', '#111a40'],
    markers: [
      { alt: 53000, text: 'Highest balloon ever · 53 km' },
      { alt: 70000, text: 'Shooting stars flare here · 70 km' },
    ],
  },
  {
    id: 'noctilucent',
    name: 'Noctilucent Clouds',
    blurb: 'Electric-blue ripples of ice, glowing over the night side of the world.',
    from: 5300,
    to: 6500,
    alt: [80000, 100000],
    screens: 3,
    sky: ['#05081c', '#0f1d3a'],
    markers: [{ alt: 83000, text: 'Night-shining clouds · 83 km' }],
  },
  {
    id: 'karman-line',
    name: 'The Karman Line',
    blurb: 'From here up, wings are no use at all. Only a rocket keeps climbing.',
    from: 6500,
    to: 7100,
    alt: [100000, 180000],
    screens: 3,
    sky: ['#03050f', '#070b1e'],
    markers: [
      { alt: 100000, text: 'Karman line · 100 km' },
      { alt: 107960, text: "X-15's highest flight · 108 km" },
    ],
  },
  {
    id: 'aurora',
    name: 'The Aurora',
    blurb: 'Green curtains of light ripple over the poles, far beneath your feet.',
    from: 7100,
    to: 7700,
    alt: [180000, 350000],
    screens: 3,
    sky: ['#02050d', '#0a1a1c'],
    markers: [
      { alt: 215000, text: "Sputnik 1's low point · 215 km" },
      { alt: 300000, text: "Red aurora's upper reach · 300 km" },
    ],
  },
  {
    id: 'station-orbit',
    name: 'Station Orbit',
    blurb: 'A station laps the planet every hour and a half. Here comes the sunrise.',
    from: 7700,
    to: 8300,
    alt: [350000, 450000],
    screens: 3,
    sky: ['#02040e', '#0b1638'],
    markers: [
      { alt: 390000, text: 'Tiangong station · 390 km' },
      { alt: 420000, text: 'The ISS · 420 km' },
    ],
  },
  {
    id: 'low-earth-orbit',
    name: 'Low Earth Orbit',
    blurb: 'Day on one side, night on the other, and satellites everywhere you look.',
    from: 8300,
    to: 9000,
    alt: [450000, 2000000],
    screens: 3,
    sky: ['#01030a', '#081030'],
    markers: [
      { alt: 480000, text: 'Hubble telescope · 480 km' },
      { alt: 1000000, text: 'Radiation belts begin · 1,000 km' },
    ],
  },
]

const ZONE_SCREEN_OFFSETS: number[] = []
let totalScreens = 0
for (const zone of NOILLIRK_CLIMB_ZONES) {
  ZONE_SCREEN_OFFSETS.push(totalScreens)
  totalScreens += zone.screens
}

/** Returns the index of the Sky Climb altitude zone for a cumulative point total. */
export function noillirkZoneIndex(points: number): number {
  if (points <= 0) return 0
  if (points >= 9000) return NOILLIRK_CLIMB_ZONES.length - 1
  const found = NOILLIRK_CLIMB_ZONES.findIndex((z) => points < z.to)
  return found >= 0 ? found : NOILLIRK_CLIMB_ZONES.length - 1
}

/** Returns the Sky Climb zone metadata for a cumulative point total. */
export function noillirkZone(points: number): NoillirkClimbZone {
  return NOILLIRK_CLIMB_ZONES[noillirkZoneIndex(points)]!
}

/** Maps a cumulative point total to Sky Climb altitude in meters using Crowdict's zone formula. */
export function noillirkAltitude(points: number): number {
  if (points <= 0) return 0
  if (points >= 9000) return 2_000_000 * 10 ** ((points - 9000) / 1000)
  const zone = noillirkZone(points)
  const t = (points - zone.from) / (zone.to - zone.from)
  const [low, high] = zone.alt
  return low > 0 && high / low >= 4 ? low * (high / low) ** t : low + (high - low) * t
}

/** Returns cumulative visual stage height (in screen units) for a given point total. */
export function noillirkClimbScreen(points: number): number {
  if (points <= 0) return 0
  const last = NOILLIRK_CLIMB_ZONES[NOILLIRK_CLIMB_ZONES.length - 1]!
  if (points >= 9000) {
    return totalScreens + ((points - 9000) / (last.to - last.from)) * last.screens
  }
  const idx = noillirkZoneIndex(points)
  const zone = NOILLIRK_CLIMB_ZONES[idx]!
  return (ZONE_SCREEN_OFFSETS[idx] ?? 0) + ((points - zone.from) / (zone.to - zone.from)) * zone.screens
}

/** Formats Sky Climb altitude in meters to Crowdict's compact readout (`0m`, `30m`, `14.0 km`). */
export function noillirkFormatAltitude(meters: number): string {
  if (meters < 10_000) return `${Math.round(meters).toLocaleString('en-US')}m`
  const km = meters / 1000
  const tenths = Math.round(km * 10) / 10
  return tenths < 100 ? `${tenths.toFixed(1)} km` : `${Math.round(km).toLocaleString('en-US')} km`
}

/** Returns the Classic Daily edition number for a valid calendar date. */
export function noillirkEditionNumber(day: string): number {
  return 1 + (Date.parse(day) - Date.parse(NOILLIRK_FIRST_DAY)) / 86_400_000
}

export interface NoillirkBoardEntry {
  aid?: number
  canonical: string
  band: NoillirkBand
  aliases?: readonly string[]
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

/** Extracts string entries from an optional accepted or aliases field on a prompt or entry. */
function stringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : []
}

/**
 * Returns the canonical score-affecting projection of a Crowdict prompt for board hashing.
 * Omits `accepted` when absent/empty so legacy board hashes stay identical.
 */
export function noillirkPromptScoreSpec(prompt: CrowdictPrompt): Record<string, unknown> {
  const accepted = stringList((prompt as { accepted?: unknown }).accepted)
  return {
    id: prompt.id,
    board: prompt.board ?? null,
    top: prompt.top ?? null,
    once: prompt.once ?? null,
    ...(accepted.length > 0 ? { accepted } : {}),
  }
}

/** Returns the known board entries for a prompt from its captured board or archived top-5 results, plus confirmed off-board answers. */
export function noillirkPromptBoard(prompt: CrowdictPrompt): NoillirkBoardEntry[] {
  const entries: NoillirkBoardEntry[] = []
  const seen = new Set<string>()
  const pushEntry = (entry: NoillirkBoardEntry) => {
    const norm = normalizeNoillirkAnswer(entry.canonical)
    if (!norm || seen.has(norm)) return
    seen.add(norm)
    entries.push(entry)
  }
  if (prompt.board && prompt.board.length > 0) {
    for (const entry of prompt.board) {
      const aliases = stringList((entry as { aliases?: unknown }).aliases)
      pushEntry({
        aid: entry.aid,
        canonical: entry.canonical,
        band: entry.band,
        ...(aliases.length > 0 ? { aliases } : {}),
      })
    }
  } else if (prompt.top) {
    for (const [i, item] of prompt.top.entries()) {
      const band: NoillirkBand = i === 0 ? 4 : i <= 2 ? 3 : 2
      pushEntry({ canonical: item.name, band })
    }
  }
  if (prompt.once) {
    pushEntry({ canonical: prompt.once, band: 0 })
  }
  for (const item of stringList((prompt as { accepted?: unknown }).accepted)) {
    pushEntry({ canonical: item, band: 0 })
  }
  return entries
}

export type NoillirkCoverageStatus = 'complete' | 'partial' | 'missing'

export interface NoillirkPromptCoverage {
  complete: boolean
  totalEntries: number
  boardEntries: number
  top5Entries: number
  top10Entries: number
  hasTop10: boolean
  top5Status: NoillirkCoverageStatus
  top10Status: NoillirkCoverageStatus
  offBoardStatus: NoillirkCoverageStatus
  bandStatus: Record<NoillirkBand, NoillirkCoverageStatus>
  offBoardEntries: number
  hasAcceptedList: boolean
}

export interface NoillirkEditionCoverage {
  complete: boolean
  incompletePrompts: number
  totalPrompts: number
  totalEntries: number
  boardEntries: number
  top5Prompts: number
  top10Prompts: number
  hasTop10: boolean
  top5Status: NoillirkCoverageStatus
  top10Status: NoillirkCoverageStatus
  offBoardStatus: NoillirkCoverageStatus
  bandStatus: Record<NoillirkBand, NoillirkCoverageStatus>
  offBoardEntries: number
}

const NOILLIRK_TOP10_SLOT_COUNT = 5

/** Aggregates per-prompt or per-band coverage states across an edition without collapsing partial into complete or missing. */
function aggregateCoverageStatus(statuses: readonly NoillirkCoverageStatus[]): NoillirkCoverageStatus {
  if (statuses.length === 0) return 'missing'
  if (statuses.every((s) => s === 'complete')) return 'complete'
  if (statuses.every((s) => s === 'missing')) return 'missing'
  return 'partial'
}

/**
 * Summarizes how complete the local accepted-answer list is for one prompt.
 * Tracks ranks 1-5, ranks 6-10 (Top 10), and confirmed off-board entries separately as complete, partial, or missing,
 * and returns `complete: true` (and `hasTop10: true` on short boards) only when explicit `acceptedComplete: true` evidence is present.
 */
export function noillirkPromptCoverage(prompt: CrowdictPrompt): NoillirkPromptCoverage {
  const entries = noillirkPromptBoard(prompt)
  const bandCounts: Record<NoillirkBand, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 }
  for (const entry of entries) {
    bandCounts[entry.band] += 1
  }
  const offBoardEntries = bandCounts[0]
  const top10Entries = bandCounts[1]
  const top5Entries = bandCounts[2] + bandCounts[3] + bandCounts[4]
  const boardEntries = top5Entries + top10Entries
  const rawAccepted = (prompt as { accepted?: unknown }).accepted
  const hasAcceptedList = Array.isArray(rawAccepted)
  const explicitComplete = (prompt as { acceptedComplete?: unknown }).acceptedComplete === true
  const distinctCovered = typeof prompt.distinct !== 'number' || entries.length >= prompt.distinct
  const complete = explicitComplete && hasAcceptedList && entries.length > 0 && distinctCovered

  let top5Status: NoillirkCoverageStatus
  let top10Status: NoillirkCoverageStatus
  let offBoardStatus: NoillirkCoverageStatus
  let bandStatus: Record<NoillirkBand, NoillirkCoverageStatus>

  if (complete) {
    const rankedStatus: NoillirkCoverageStatus = boardEntries > 0 ? 'complete' : 'missing'
    top5Status = rankedStatus
    top10Status = rankedStatus
    offBoardStatus = 'complete'
    bandStatus = {
      0: 'complete',
      1: rankedStatus,
      2: rankedStatus,
      3: rankedStatus,
      4: rankedStatus,
    }
  } else {
    top5Status =
      top5Entries === 0
        ? 'missing'
        : bandCounts[4] >= 1 && bandCounts[3] >= 2 && bandCounts[2] >= 2
          ? 'complete'
          : 'partial'
    top10Status = top10Entries === 0 ? 'missing' : top10Entries >= NOILLIRK_TOP10_SLOT_COUNT ? 'complete' : 'partial'
    offBoardStatus = offBoardEntries > 0 ? 'partial' : 'missing'
    bandStatus = {
      0: offBoardStatus,
      1: top10Status,
      2: bandCounts[2] >= 2 ? 'complete' : bandCounts[2] > 0 ? 'partial' : 'missing',
      3: bandCounts[3] >= 2 ? 'complete' : bandCounts[3] > 0 ? 'partial' : 'missing',
      4: bandCounts[4] >= 1 ? 'complete' : 'missing',
    }
  }

  return {
    complete,
    totalEntries: entries.length,
    boardEntries,
    top5Entries,
    top10Entries,
    hasTop10: top10Status === 'complete',
    top5Status,
    top10Status,
    offBoardStatus,
    bandStatus,
    offBoardEntries,
    hasAcceptedList,
  }
}

/** Summarizes local accepted-answer and scoring-band coverage across an entire Crowdict sheet. */
export function noillirkEditionCoverage(prompts: readonly CrowdictPrompt[]): NoillirkEditionCoverage {
  let incompletePrompts = 0
  let totalEntries = 0
  let boardEntries = 0
  let top5Prompts = 0
  let top10Prompts = 0
  let offBoardEntries = 0
  const promptCoverages = prompts.map((prompt) => noillirkPromptCoverage(prompt))

  for (const cov of promptCoverages) {
    if (!cov.complete) incompletePrompts += 1
    if (cov.top5Status === 'complete') top5Prompts += 1
    if (cov.hasTop10) top10Prompts += 1
    totalEntries += cov.totalEntries
    boardEntries += cov.boardEntries
    offBoardEntries += cov.offBoardEntries
  }

  const top5Status = aggregateCoverageStatus(promptCoverages.map((cov) => cov.top5Status))
  const top10Status = aggregateCoverageStatus(promptCoverages.map((cov) => cov.top10Status))
  const offBoardStatus = aggregateCoverageStatus(promptCoverages.map((cov) => cov.offBoardStatus))
  const bandStatus: Record<NoillirkBand, NoillirkCoverageStatus> = {
    0: aggregateCoverageStatus(promptCoverages.map((cov) => cov.bandStatus[0])),
    1: aggregateCoverageStatus(promptCoverages.map((cov) => cov.bandStatus[1])),
    2: aggregateCoverageStatus(promptCoverages.map((cov) => cov.bandStatus[2])),
    3: aggregateCoverageStatus(promptCoverages.map((cov) => cov.bandStatus[3])),
    4: aggregateCoverageStatus(promptCoverages.map((cov) => cov.bandStatus[4])),
  }

  return {
    complete: prompts.length > 0 && incompletePrompts === 0,
    incompletePrompts,
    totalPrompts: prompts.length,
    totalEntries,
    boardEntries,
    top5Prompts,
    top10Prompts,
    hasTop10: prompts.length > 0 && top10Status === 'complete',
    top5Status,
    top10Status,
    offBoardStatus,
    bandStatus,
    offBoardEntries,
  }
}

/** Joins human-readable phrases with commas and `and` for coverage disclosures. */
function joinPhrases(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
}

/** Describes whether one scoring band is verified, partially sampled, or missing in the loaded archive. */
export function noillirkEditionBandStatus(
  bandId: NoillirkBand,
  cov: NoillirkEditionCoverage,
): { status: 'verified' | 'partial' | 'missing'; suffix: string | null } {
  const status = cov.bandStatus[bandId]
  if (status === 'complete') return { status: 'verified', suffix: null }
  if (bandId === 0) {
    if (status === 'partial') {
      return {
        status: 'partial',
        suffix: cov.offBoardEntries > 0 ? `${cov.offBoardEntries} confirmed` : 'partial',
      }
    }
    return { status: 'missing', suffix: 'not published' }
  }
  if (bandId === 1) {
    return status === 'partial'
      ? { status: 'partial', suffix: 'ranks 6–10 partial' }
      : { status: 'missing', suffix: 'ranks 6–10 missing' }
  }
  return status === 'partial' ? { status: 'partial', suffix: 'partial' } : { status: 'missing', suffix: 'missing' }
}

/** Formats a 1-line coverage limits summary for the collapsed scoring disclosure on the start screen. */
export function formatNoillirkCoverageSummary(cov: NoillirkEditionCoverage): string {
  if (cov.complete) return 'All accepted answers verified'
  const parts: string[] = []
  if (cov.top5Status === 'complete' && cov.top10Status === 'complete') {
    parts.push('Ranks 1–10 verified')
  } else {
    if (cov.top5Status === 'complete') parts.push('Ranks 1–5 verified')
    else if (cov.top5Status === 'partial') parts.push('Ranks 1–5 partial')
    else parts.push('Ranks 1–5 missing')

    if (cov.top10Status === 'complete') parts.push('6–10 verified')
    else if (cov.top10Status === 'partial') parts.push('6–10 partial')
    else parts.push('6–10 missing')
  }
  if (cov.offBoardStatus === 'complete') {
    parts.push('off-board verified')
  } else if (cov.offBoardEntries > 0) {
    parts.push(`${cov.offBoardEntries} off-board confirmed`)
  } else {
    parts.push('off-board missing')
  }
  return parts.join(' · ')
}

/** Formats the landing-screen coverage disclosure for partial Crowdict archives, or null when complete. */
export function formatNoillirkEditionCoverageNotice(cov: NoillirkEditionCoverage): string | null {
  if (cov.complete) return null
  const offNote =
    cov.offBoardStatus === 'complete'
      ? ' plus all off-board answers (10 pts)'
      : cov.offBoardEntries > 0
        ? ` plus ${cov.offBoardEntries} confirmed off-board ${cov.offBoardEntries === 1 ? 'answer' : 'answers'} (10 pts)`
        : ''
  if (cov.top5Status === 'complete' && cov.top10Status === 'complete') {
    return `Local archive verifies ranks 1–10 (25–100 pts)${offNote} — Crowdict's full off-board list (10 pts) isn't published.`
  }
  if (cov.top5Status === 'complete' && cov.top10Status === 'missing') {
    return (
      `Local archive verifies ranks 1–5 (50–100 pts)${offNote}` +
      ` — ranks 6–10 (Top 10, 25 pts) and Crowdict's full off-board list (10 pts) aren't published.`
    )
  }
  const missingOff = cov.offBoardStatus === 'complete' ? [] : ["Crowdict's full off-board list (10 pts)"]
  if (cov.top5Status === 'complete' && cov.top10Status === 'partial') {
    return (
      `Local archive verifies ranks 1–5 (50–100 pts) with partial ranks 6–10 (Top 10, 25 pts)${offNote}` +
      ` — ${joinPhrases(['remaining ranks 6–10', ...missingOff])} aren't published.`
    )
  }
  if (cov.top5Status === 'partial' && cov.top10Status === 'complete') {
    return (
      `Local archive verifies ranks 6–10 (Top 10, 25 pts) with partial ranks 1–5 (50–100 pts)${offNote}` +
      ` — ${joinPhrases(['remaining ranks 1–5', ...missingOff])} aren't published.`
    )
  }
  if (cov.top5Status === 'partial' && cov.top10Status === 'partial') {
    return (
      `Local archive has partial coverage of ranks 1–5 (50–100 pts) and ranks 6–10 (Top 10, 25 pts)${offNote}` +
      ` — ${joinPhrases(['remaining ranked answers', ...missingOff])} aren't published.`
    )
  }
  if (cov.top5Status === 'partial' && cov.top10Status === 'missing') {
    return (
      `Local archive has partial coverage of ranks 1–5 (50–100 pts)${offNote}` +
      ` — ${joinPhrases(['remaining ranks 1–5', 'ranks 6–10 (Top 10, 25 pts)', ...missingOff])} aren't published.`
    )
  }
  if (cov.top5Status === 'missing' && cov.top10Status === 'complete') {
    return (
      `Local archive verifies ranks 6–10 (Top 10, 25 pts)${offNote}` +
      ` — ${joinPhrases(['ranks 1–5 (50–100 pts)', ...missingOff])} aren't published.`
    )
  }
  if (cov.top5Status === 'missing' && cov.top10Status === 'partial') {
    return (
      `Local archive has partial coverage of ranks 6–10 (Top 10, 25 pts)${offNote}` +
      ` — ${joinPhrases(['ranks 1–5 (50–100 pts)', 'remaining ranks 6–10', ...missingOff])} aren't published.`
    )
  }
  return `Local archive has no ranked board answers${offNote} — ${joinPhrases(['ranks 1–10 (25–100 pts)', ...missingOff])} aren't published.`
}

/** Explains which bands the current prompt can verify when a guess is not on its local list. */
export function formatNoillirkUnverifiedGuessError(
  guess: string,
  knownCount: number,
  cov: NoillirkPromptCoverage | null,
): string {
  const countLabel = `${knownCount} confirmed ${knownCount === 1 ? 'answer' : 'answers'}`
  if (!cov) {
    return (
      `Can't verify "${guess}" locally — this archive checks ${countLabel}; ` +
      `Crowdict's full accepted list isn't published here. Try another or Pass.`
    )
  }
  const offNote = cov.offBoardEntries > 0 ? ` + ${cov.offBoardEntries} off-board` : ''
  if (cov.top5Status === 'complete' && cov.top10Status === 'complete') {
    return (
      `Can't verify "${guess}" locally — this archive checks ${countLabel} (ranks 1–10${offNote}); ` +
      `Crowdict's full off-board list (10 pts) isn't published here. Try another or Pass.`
    )
  }
  if (cov.top5Status === 'complete' && cov.top10Status === 'missing') {
    return (
      `Can't verify "${guess}" locally — this archive checks ${countLabel} (ranks 1–5${offNote}); ` +
      `ranks 6–10 (25 pts) and Crowdict's full off-board list (10 pts) aren't published here. Try another or Pass.`
    )
  }
  const checkedRanked: string[] = []
  if (cov.top5Status === 'complete') checkedRanked.push('ranks 1–5')
  else if (cov.top5Status === 'partial') checkedRanked.push('partial ranks 1–5')
  if (cov.top10Status === 'complete') checkedRanked.push('ranks 6–10')
  else if (cov.top10Status === 'partial') checkedRanked.push('partial ranks 6–10')
  const checkedDesc = `${checkedRanked.length > 0 ? checkedRanked.join(', ') : 'no ranked answers'}${offNote}`

  const missing: string[] = []
  if (cov.top5Status === 'missing') missing.push('ranks 1–5 (50–100 pts)')
  else if (cov.top5Status === 'partial') missing.push('remaining ranks 1–5 (50–100 pts)')
  if (cov.top10Status === 'missing') missing.push('ranks 6–10 (25 pts)')
  else if (cov.top10Status === 'partial') missing.push('remaining ranks 6–10 (25 pts)')
  if (!cov.complete) missing.push("Crowdict's full off-board list (10 pts)")

  return (
    `Can't verify "${guess}" locally — this archive checks ${countLabel} (${checkedDesc}); ` +
    `${joinPhrases(missing)} aren't published here. Try another or Pass.`
  )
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

/** Returns normalized singular/plural forms of a normalized phrase by inflecting the final word. */
function pluralForms(norm: string): string[] {
  const words = norm.split(' ')
  const last = words.pop()
  if (!last || last.length < 3) return [norm]
  const prefix = words.length > 0 ? `${words.join(' ')} ` : ''
  const out = new Set<string>([norm])
  if (last.endsWith('ies') && last.length >= 5 && !/[aeiou]/.test(last[last.length - 4]!)) {
    out.add(`${prefix}${last.slice(0, -3)}y`)
  }
  if (last.endsWith('es') && last.length >= 4) {
    out.add(`${prefix}${last.slice(0, -2)}`)
  }
  if (last.endsWith('s') && last.length >= 4 && !/(?:ss|us|is)$/.test(last)) {
    out.add(`${prefix}${last.slice(0, -1)}`)
  }
  if (/[^aeiou]y$/.test(last)) {
    out.add(`${prefix}${last.slice(0, -1)}ies`)
  } else {
    out.add(`${prefix}${last}${/(?:s|x|z|ch|sh)$/.test(last) ? 'es' : 's'}`)
  }
  return [...out]
}

/** Computes Optimal String Alignment (Damerau-Levenshtein) edit distance, early-exiting past `cap`. */
function osaDistance(a: string, b: string, cap: number): number {
  const n = a.length
  const m = b.length
  if (Math.abs(n - m) > cap) return cap + 1
  const prev2 = Array.from({ length: m + 1 }, (_, j) => j)
  const prev = Array.from({ length: m + 1 }, (_, j) => j)
  const curr = new Array<number>(m + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    curr[0] = i
    let rowMin = i
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let d = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, prev2[j - 2]! + 1)
      }
      curr[j] = d
      if (d < rowMin) rowMin = d
    }
    if (rowMin > cap) return cap + 1
    for (let j = 0; j <= m; j++) {
      prev2[j] = prev[j]!
      prev[j] = curr[j]!
    }
  }
  return prev[m]!
}

/** Tells whether two strings of the same length differ by a single adjacent swap (legacy v1 matcher). */
function isAdjacentSwap(a: string, b: string): boolean {
  if (a.length !== b.length || a.length < 2) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i < a.length - 1 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
}

/** Resolves close typos using the legacy v1 rules (4-char adjacent swap, 5-9 char 1 edit, 10+ char 2 edits). */
function matchLegacyTypo(
  normalized: string,
  candidates: readonly { entry: NoillirkBoardEntry; entryNorm: string; norm: string }[],
): NoillirkBoardEntry | null {
  let bestDist = Infinity
  let winners = new Map<string, NoillirkBoardEntry>()
  for (const item of candidates) {
    if (!item.norm) continue
    const maxLen = Math.max(normalized.length, item.norm.length)
    const minLen = Math.min(normalized.length, item.norm.length)
    if (minLen < 4) continue
    let dist = Infinity
    if (maxLen === 4) {
      if (isAdjacentSwap(normalized, item.norm)) dist = 1
    } else {
      const cap = maxLen >= 10 ? 2 : 1
      const d = osaDistance(normalized, item.norm, cap)
      if (d <= cap) dist = d
    }
    if (dist < bestDist) {
      bestDist = dist
      winners = new Map([[item.entryNorm, item.entry]])
    } else if (dist === bestDist && dist < Infinity && !winners.has(item.entryNorm)) {
      winners.set(item.entryNorm, item.entry)
    }
  }
  return winners.size === 1 ? (winners.values().next().value ?? null) : null
}

/** Tells whether `guessWords` equals `answerWords` (3+ words) with one extra word inserted anywhere. */
function hasSingleExtraWord(guessWords: readonly string[], answerWords: readonly string[]): boolean {
  if (answerWords.length < 3 || guessWords.length !== answerWords.length + 1) return false
  let skipped = 0
  let gi = 0
  let ai = 0
  while (ai < answerWords.length && gi < guessWords.length) {
    if (guessWords[gi] === answerWords[ai]) {
      gi++
      ai++
    } else if (skipped === 0) {
      skipped = 1
      gi++
    } else {
      return false
    }
  }
  return ai === answerWords.length
}

/**
 * Matches a raw typed guess against a prompt's confirmed board entries:
 * exact normalized match first, then unambiguous singular/plural, then (in v2) unambiguous single extra word
 * (3+ word answers) and unambiguous single-edit typo (5+ character answers).
 */
export function matchNoillirkAnswer(
  prompt: CrowdictPrompt,
  rawGuess: string,
  matcherVersion: NoillirkMatcherVersion = NOILLIRK_MATCHER_VERSION,
): NoillirkBoardEntry | null {
  const valid = isValidNoillirkGuess(rawGuess)
  if (!valid) return null
  const normalized = normalizeNoillirkAnswer(valid)
  if (!normalized) return null

  const candidates: { entry: NoillirkBoardEntry; entryNorm: string; norm: string }[] = []
  for (const entry of noillirkPromptBoard(prompt)) {
    const entryNorm = normalizeNoillirkAnswer(entry.canonical)
    if (!entryNorm) continue
    candidates.push({ entry, entryNorm, norm: entryNorm })
    if (entry.aliases) {
      for (const alias of entry.aliases) {
        const aliasNorm = normalizeNoillirkAnswer(alias)
        if (aliasNorm && aliasNorm !== entryNorm) {
          candidates.push({ entry, entryNorm, norm: aliasNorm })
        }
      }
    }
  }

  for (const item of candidates) {
    if (item.norm === normalized) return item.entry
  }

  // Unambiguous English plural / singular resolution against confirmed answers.
  const guessForms = new Set(pluralForms(normalized))
  const pluralHits = new Map<string, NoillirkBoardEntry>()
  for (const item of candidates) {
    if (pluralForms(item.norm).some((f) => guessForms.has(f)) && !pluralHits.has(item.entryNorm)) {
      pluralHits.set(item.entryNorm, item.entry)
    }
  }
  if (pluralHits.size === 1) {
    return pluralHits.values().next().value ?? null
  }
  if (pluralHits.size > 1) return null

  if (matcherVersion === 1) {
    return matchLegacyTypo(normalized, candidates)
  }

  // Unambiguous single extra-word resolution for confirmed answers of 3+ words.
  const guessWords = normalized.split(' ')
  if (guessWords.length >= 4) {
    const strayHits = new Map<string, NoillirkBoardEntry>()
    for (const item of candidates) {
      const answerWords = item.norm.split(' ')
      if (hasSingleExtraWord(guessWords, answerWords) && !strayHits.has(item.entryNorm)) {
        strayHits.set(item.entryNorm, item.entry)
      }
    }
    if (strayHits.size === 1) {
      return strayHits.values().next().value ?? null
    }
    if (strayHits.size > 1) return null
  }

  // Unambiguous single-edit typo resolution for confirmed answers of 5+ characters (shorter answers must be exact).
  const winners = new Map<string, NoillirkBoardEntry>()
  for (const item of candidates) {
    if (item.norm.length < 5) continue
    if (osaDistance(normalized, item.norm, 1) <= 1 && !winners.has(item.entryNorm)) {
      winners.set(item.entryNorm, item.entry)
    }
  }
  return winners.size === 1 ? (winners.values().next().value ?? null) : null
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
  matcherVersion: NoillirkMatcherVersion = NOILLIRK_MATCHER_VERSION,
): NoillirkRoundResult {
  const typed = rawGuess === null ? '' : cleanNoillirkText(rawGuess)
  const hit = typed ? matchNoillirkAnswer(prompt, typed, matcherVersion) : null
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
  matcherVersion: NoillirkMatcherVersion = NOILLIRK_MATCHER_VERSION,
): NoillirkReplayResult | string {
  if (answers.length !== NOILLIRK_ROUNDS) return 'Noillirk needs ten answers'
  if (edition.prompts.length !== NOILLIRK_ROUNDS) return 'Crowdict edition must have ten prompts'

  const bands: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  const rounds: NoillirkRoundResult[] = []
  let rawScore = 0
  let totalPeople = 0

  for (const [i, prompt] of edition.prompts.entries()) {
    const round = scoreNoillirkRound(prompt, i, answers[i] ?? null, matcherVersion)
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

/** Formats Crowdict's Sky Climb share summary (altitude, zone, 10 dots, title, dated link). */
export function noillirkShareText(
  puzzle: { editionId: number | string; date?: string },
  result: {
    rounds: readonly (Pick<NoillirkRoundResult, 'band' | 'people'> & { points?: number })[]
    score?: number
    people?: number
  },
): string {
  const dots = result.rounds
    .map((r) => (r.band === null ? NOILLIRK_MISS_CIRCLE : NOILLIRK_BANDS[r.band]!.circle))
    .join('')
  const score =
    result.score ?? result.rounds.reduce((sum, r) => sum + (typeof r.points === 'number' ? r.points : r.people * 25), 0)
  const altitude = noillirkFormatAltitude(noillirkAltitude(score))
  const zone = noillirkZone(score).name
  const title = noillirkTitle(result.rounds)
  const num = typeof puzzle.editionId === 'number' ? puzzle.editionId.toLocaleString('en-US') : puzzle.editionId
  const link = puzzle.date ? `sfjc.dev/games/noillirk?d=${puzzle.date}` : 'sfjc.dev/games/noillirk'
  return `Crowdict #${num} · ${altitude}\n${zone}\n${dots}\n${title}\n${link}`
}

export type NoillirkRoundActionOutcome =
  | { kind: 'complete'; reason: 'answer' | 'pass' | 'timeout'; guess: string | null }
  | { kind: 'invalid' }
  | { kind: 'rejected'; guess: string; verified: boolean; knownCount: number }

/** Computes remaining milliseconds for an active round, honoring any paused hidden-tab budget. */
export function computeNoillirkRemainingMs(opts: {
  endsAtMs: number
  pausedRemainingMs: number | null
  initialRemainingMs?: number | undefined
  nowMs: number
}): number {
  if (opts.pausedRemainingMs !== null) {
    return Math.max(0, Math.min(NOILLIRK_ROUND_MS, opts.pausedRemainingMs))
  }
  if (opts.endsAtMs <= 0) {
    return typeof opts.initialRemainingMs === 'number'
      ? Math.max(0, Math.min(NOILLIRK_ROUND_MS, opts.initialRemainingMs))
      : NOILLIRK_ROUND_MS
  }
  return Math.max(0, opts.endsAtMs - opts.nowMs)
}

/** Resolves a Submit or Pass action against the round deadline before checking answer matching. */
export function resolveNoillirkRoundAction(opts: {
  action: 'submit' | 'pass'
  remainingMs: number
  prompt: CrowdictPrompt
  rawGuess: string
  matcherVersion?: NoillirkMatcherVersion
}): NoillirkRoundActionOutcome {
  if (opts.remainingMs <= 0) {
    return { kind: 'complete', reason: 'timeout', guess: null }
  }
  if (opts.action === 'pass' || !cleanNoillirkText(opts.rawGuess)) {
    return { kind: 'complete', reason: 'pass', guess: null }
  }
  const cleaned = isValidNoillirkGuess(opts.rawGuess)
  if (!cleaned) {
    return { kind: 'invalid' }
  }
  const matched = matchNoillirkAnswer(opts.prompt, cleaned, opts.matcherVersion ?? NOILLIRK_MATCHER_VERSION)
  if (!matched) {
    const coverage = noillirkPromptCoverage(opts.prompt)
    return {
      kind: 'rejected',
      guess: cleaned,
      verified: coverage.complete,
      knownCount: coverage.totalEntries,
    }
  }
  return { kind: 'complete', reason: 'answer', guess: cleaned }
}
