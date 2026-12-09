/**
 * Core game logic, daily prompt generation, and scoring for Wonderhops.
 */

export const WONDERHOPS_MODES = ['sky', 'abyss', 'past', 'future'] as const
export type WonderhopsMode = (typeof WONDERHOPS_MODES)[number]

export const WONDERHOPS_ROUNDS = 7
export const WONDERHOPS_MAX_SCORE = WONDERHOPS_ROUNDS * 100
export const WONDERHOPS_SECONDS_PER_HOP = 30
export const WONDERHOPS_ABYSS_SECONDS = 40

export type WonderhopsTier = 'parfait' | 'excellent' | 'bien' | 'bof' | 'rate' | 'temps'

export const WONDERHOPS_TIER_ORDER: readonly Exclude<WonderhopsTier, 'temps'>[] = [
  'parfait',
  'excellent',
  'bien',
  'bof',
  'rate',
]

export const WONDERHOPS_TIER_POINTS: Record<WonderhopsTier, number> = {
  parfait: 100,
  excellent: 80,
  bien: 60,
  bof: 30,
  rate: 10,
  temps: 0,
}

export const WONDERHOPS_TIER_META: Record<
  WonderhopsTier,
  {
    cls: 'note-parfait' | 'note-excellent' | 'note-bien' | 'note-bof' | 'note-rate' | 'note-temps'
    label: string
    emoji: string
  }
> = {
  parfait: { cls: 'note-parfait', label: 'PERFECT', emoji: '⭐' },
  excellent: { cls: 'note-excellent', label: 'EXCELLENT', emoji: '🟩' },
  bien: { cls: 'note-bien', label: 'GREAT', emoji: '🟨' },
  bof: { cls: 'note-bof', label: 'OK', emoji: '🟧' },
  rate: { cls: 'note-rate', label: 'WEAK', emoji: '🟥' },
  temps: { cls: 'note-temps', label: 'TIME', emoji: '⬜' },
}

/** Returns the hop clock duration in seconds for a Wonderhops mode (40s in Abyss, 30s otherwise). */
export function wonderhopsSecondsForMode(mode: WonderhopsMode): number {
  return mode === 'abyss' ? WONDERHOPS_ABYSS_SECONDS : WONDERHOPS_SECONDS_PER_HOP
}

export type WonderhopsEntry = {
  label: string
  aliases?: string[] | undefined
  popularity: number
  year: number
}

export type WonderhopsPrompt = {
  id: string
  prompt: string
  entries: WonderhopsEntry[]
}

export type WonderhopsHopResult = {
  promptId: string
  prompt: string
  answer: string
  matchedLabel: string | null
  accepted: boolean
  tier: WonderhopsTier
  score: number
  popularity?: number | undefined
  year?: number | undefined
  rank?: number | undefined
  detail: string
}

export type WonderhopsComparisonItem = {
  label: string
  popularity: number
  year: number
  tier?: WonderhopsTier | undefined
  isPlayer?: boolean | undefined
}

const MODE_META: Record<WonderhopsMode, { label: string; symbol: string; hint: string }> = {
  sky: { label: 'Sky', symbol: '△', hint: 'Give the most common answer everyone thinks of' },
  abyss: { label: 'Abyss', symbol: '▽', hint: 'Give a rare answer nobody else will pick' },
  past: { label: 'Past', symbol: '◁', hint: 'Give the oldest valid answer' },
  future: { label: 'Future', symbol: '▷', hint: 'Give the most recent valid answer' },
}

/** Returns display metadata for a Wonderhops mode. */
export function wonderhopsModeMeta(mode: WonderhopsMode) {
  return MODE_META[mode]
}

/** Computes the 1-based daily edition number from a YYYY-MM-DD date string. */
export function wonderhopsPuzzleNumber(day: string): number {
  const epoch = Date.UTC(2025, 0, 1)
  const [y = 2025, m = 1, d = 1] = day.split('-').map(Number)
  const target = Date.UTC(y, m - 1, d)
  return Math.max(1, Math.floor((target - epoch) / 86400000) + 1)
}

function hashSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PROMPT_BANK: WonderhopsPrompt[] = [
  {
    id: 'planet-moon',
    prompt: 'Name a planet or moon in our solar system',
    entries: [
      { label: 'Mars', popularity: 96, year: -2000 },
      { label: 'Earth', popularity: 92, year: -2000 },
      { label: 'Jupiter', popularity: 85, year: -1000 },
      { label: 'Saturn', popularity: 84, year: -1000 },
      { label: 'Venus', popularity: 80, year: -2000 },
      { label: 'Moon', aliases: ['luna'], popularity: 78, year: -3000 },
      { label: 'Mercury', popularity: 72, year: -1000 },
      { label: 'Uranus', popularity: 55, year: 1781 },
      { label: 'Neptune', popularity: 54, year: 1846 },
      { label: 'Titan', popularity: 32, year: 1655 },
      { label: 'Europa', popularity: 28, year: 1610 },
      { label: 'Enceladus', popularity: 14, year: 1789 },
      { label: 'Triton', popularity: 12, year: 1846 },
      { label: 'Phobos', popularity: 10, year: 1877 },
      { label: 'Deimos', popularity: 8, year: 1877 },
    ],
  },
  {
    id: 'board-game',
    prompt: 'Name a board game',
    entries: [
      { label: 'Monopoly', popularity: 95, year: 1935 },
      { label: 'Chess', popularity: 93, year: 600 },
      { label: 'Checkers', aliases: ['draughts'], popularity: 84, year: 1100 },
      { label: 'Scrabble', popularity: 82, year: 1938 },
      { label: 'Clue', aliases: ['cluedo'], popularity: 76, year: 1949 },
      { label: 'Risk', popularity: 70, year: 1957 },
      { label: 'Catan', aliases: ['settlers of catan'], popularity: 66, year: 1995 },
      { label: 'Ticket to Ride', popularity: 50, year: 2004 },
      { label: 'Backgammon', popularity: 45, year: -3000 },
      { label: 'Go', aliases: ['weiqi', 'baduk'], popularity: 38, year: -500 },
      { label: 'Wingspan', popularity: 22, year: 2019 },
      { label: 'Azul', popularity: 20, year: 2017 },
      { label: 'Senet', popularity: 8, year: -3100 },
    ],
  },
  {
    id: 'invention',
    prompt: 'Name a major human invention',
    entries: [
      { label: 'Wheel', aliases: ['the wheel'], popularity: 95, year: -3500 },
      { label: 'Internet', aliases: ['the internet'], popularity: 90, year: 1969 },
      { label: 'Telephone', aliases: ['phone'], popularity: 88, year: 1876 },
      { label: 'Lightbulb', aliases: ['light bulb'], popularity: 85, year: 1879 },
      { label: 'Printing press', popularity: 78, year: 1440 },
      { label: 'Airplane', aliases: ['aeroplane', 'plane'], popularity: 76, year: 1903 },
      { label: 'Compass', popularity: 60, year: -200 },
      { label: 'Steam engine', popularity: 55, year: 1712 },
      { label: 'Smartphone', popularity: 68, year: 2007 },
      { label: 'Transistor', popularity: 30, year: 1947 },
      { label: 'CRISPR', popularity: 16, year: 2012 },
    ],
  },
  {
    id: 'instrument',
    prompt: 'Name a musical instrument',
    entries: [
      { label: 'Piano', popularity: 95, year: 1700 },
      { label: 'Guitar', popularity: 94, year: 1500 },
      { label: 'Violin', popularity: 86, year: 1550 },
      { label: 'Drums', aliases: ['drum'], popularity: 84, year: -5500 },
      { label: 'Flute', popularity: 74, year: -35000 },
      { label: 'Trumpet', popularity: 70, year: -1500 },
      { label: 'Saxophone', popularity: 62, year: 1846 },
      { label: 'Harp', popularity: 52, year: -3000 },
      { label: 'Cello', popularity: 48, year: 1550 },
      { label: 'Theremin', popularity: 14, year: 1920 },
      { label: 'Oboe', popularity: 24, year: 1650 },
      { label: 'Synthesizer', aliases: ['synth'], popularity: 35, year: 1964 },
    ],
  },
  {
    id: 'programming-lang',
    prompt: 'Name a programming language',
    entries: [
      { label: 'Python', popularity: 96, year: 1991 },
      { label: 'JavaScript', aliases: ['js'], popularity: 94, year: 1995 },
      { label: 'Java', popularity: 88, year: 1995 },
      { label: 'C++', aliases: ['cpp'], popularity: 82, year: 1985 },
      { label: 'C', popularity: 80, year: 1972 },
      { label: 'TypeScript', aliases: ['ts'], popularity: 72, year: 2012 },
      { label: 'Rust', popularity: 64, year: 2010 },
      { label: 'Go', aliases: ['golang'], popularity: 60, year: 2009 },
      { label: 'Fortran', popularity: 35, year: 1957 },
      { label: 'COBOL', popularity: 28, year: 1959 },
      { label: 'Lisp', popularity: 25, year: 1958 },
      { label: 'Zig', popularity: 14, year: 2016 },
      { label: 'Mojo', popularity: 10, year: 2023 },
    ],
  },
  {
    id: 'landmark',
    prompt: 'Name a famous world landmark',
    entries: [
      { label: 'Eiffel Tower', popularity: 96, year: 1889 },
      { label: 'Statue of Liberty', popularity: 92, year: 1886 },
      { label: 'Great Wall of China', aliases: ['great wall'], popularity: 88, year: -220 },
      { label: 'Pyramids of Giza', aliases: ['pyramids', 'great pyramid'], popularity: 86, year: -2560 },
      { label: 'Colosseum', popularity: 82, year: 80 },
      { label: 'Taj Mahal', popularity: 80, year: 1648 },
      { label: 'Big Ben', popularity: 74, year: 1859 },
      { label: 'Sydney Opera House', popularity: 66, year: 1973 },
      { label: 'Stonehenge', popularity: 62, year: -2500 },
      { label: 'Burj Khalifa', popularity: 58, year: 2010 },
      { label: 'Petra', popularity: 34, year: -300 },
      { label: 'Sphere', aliases: ['las vegas sphere'], popularity: 22, year: 2023 },
    ],
  },
  {
    id: 'sport',
    prompt: 'Name a sport',
    entries: [
      { label: 'Soccer', aliases: ['football'], popularity: 96, year: 1863 },
      { label: 'Basketball', popularity: 92, year: 1891 },
      { label: 'Tennis', popularity: 86, year: 1873 },
      { label: 'Baseball', popularity: 84, year: 1846 },
      { label: 'Golf', popularity: 76, year: 1457 },
      { label: 'Swimming', popularity: 74, year: -2500 },
      { label: 'Boxing', popularity: 68, year: -688 },
      { label: 'Cricket', popularity: 66, year: 1598 },
      { label: 'Volleyball', popularity: 60, year: 1895 },
      { label: 'Pickleball', popularity: 42, year: 1965 },
      { label: 'Curling', popularity: 26, year: 1541 },
      { label: 'Padel', popularity: 18, year: 1969 },
    ],
  },
  {
    id: 'fruit',
    prompt: 'Name a fruit',
    entries: [
      { label: 'Apple', popularity: 98, year: -4000 },
      { label: 'Banana', popularity: 95, year: -5000 },
      { label: 'Orange', popularity: 90, year: -2500 },
      { label: 'Strawberry', popularity: 86, year: 1750 },
      { label: 'Grape', aliases: ['grapes'], popularity: 80, year: -6000 },
      { label: 'Mango', popularity: 72, year: -2000 },
      { label: 'Pineapple', popularity: 70, year: -1200 },
      { label: 'Watermelon', popularity: 68, year: -2000 },
      { label: 'Kiwi', popularity: 54, year: 1904 },
      { label: 'Dragonfruit', aliases: ['dragon fruit', 'pitaya'], popularity: 28, year: 1990 },
      { label: 'Yuzu', popularity: 14, year: 700 },
      { label: 'Rambutan', popularity: 12, year: 1200 },
    ],
  },
  {
    id: 'video-game',
    prompt: 'Name a video game',
    entries: [
      { label: 'Minecraft', popularity: 96, year: 2011 },
      { label: 'Mario', aliases: ['super mario', 'super mario bros'], popularity: 92, year: 1985 },
      { label: 'Tetris', popularity: 90, year: 1984 },
      { label: 'Fortnite', popularity: 86, year: 2017 },
      { label: 'Pac-Man', aliases: ['pacman'], popularity: 84, year: 1980 },
      { label: 'Pong', popularity: 72, year: 1972 },
      { label: 'Zelda', aliases: ['the legend of zelda'], popularity: 78, year: 1986 },
      { label: 'Elden Ring', popularity: 56, year: 2022 },
      { label: 'Balatro', popularity: 24, year: 2024 },
      { label: 'Spacewar!', aliases: ['spacewar'], popularity: 10, year: 1962 },
    ],
  },
  {
    id: 'social-platform',
    prompt: 'Name a social media platform',
    entries: [
      { label: 'Instagram', popularity: 96, year: 2010 },
      { label: 'TikTok', popularity: 94, year: 2016 },
      { label: 'Facebook', popularity: 92, year: 2004 },
      { label: 'YouTube', popularity: 90, year: 2005 },
      { label: 'Twitter', aliases: ['x'], popularity: 88, year: 2006 },
      { label: 'Reddit', popularity: 76, year: 2005 },
      { label: 'LinkedIn', popularity: 72, year: 2003 },
      { label: 'Snapchat', popularity: 70, year: 2011 },
      { label: 'Myspace', popularity: 45, year: 2003 },
      { label: 'Bluesky', popularity: 28, year: 2023 },
      { label: 'Threads', popularity: 34, year: 2023 },
      { label: 'SixDegrees', popularity: 6, year: 1997 },
    ],
  },
]

/** Returns the 7 deterministic prompts for a given day and mode. */
export function wonderhopsPromptsForDay(day: string, mode: WonderhopsMode): WonderhopsPrompt[] {
  const rng = mulberry32(hashSeed(`${day}:${mode}`))
  const pool = [...PROMPT_BANK]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const a = pool[i]!
    const b = pool[j]!
    pool[i] = b
    pool[j] = a
  }
  return pool.slice(0, WONDERHOPS_ROUNDS)
}

function normalizeAnswer(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/([a-z])\s?\+\+(?![a-z0-9])/g, '$1 plus plus')
    .replace(/([a-z])#(?![a-z0-9])/g, '$1 sharp')
}

function foldAnswer(raw: string): string {
  const norm = normalizeAnswer(raw)
  const noArticle = norm.replace(/^(?:the|a|an)\s+/, '')
  return noArticle.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function matchesEntry(entry: WonderhopsEntry, rawAnswer: string): boolean {
  const normInput = normalizeAnswer(rawAnswer)
  if (!normInput) return false
  const foldedInput = foldAnswer(rawAnswer)
  const candidates = [entry.label, ...(entry.aliases ?? [])]
  return candidates.some((cand) => {
    if (normalizeAnswer(cand) === normInput) return true
    const foldedCand = foldAnswer(cand)
    return foldedCand.length >= 2 && foldedCand === foldedInput
  })
}

/** Formats a Wonderhops entry year with BCE for negative years. */
export function formatWonderhopsYear(year: number): string {
  return year < 0 ? `${Math.abs(year)} BCE` : `${year}`
}

function classifyWonderhopsTier(prompt: WonderhopsPrompt, mode: WonderhopsMode, entry: WonderhopsEntry): {
  tier: Exclude<WonderhopsTier, 'temps'>
  rank: number
} {
  if (mode === 'sky') {
    const top = Math.max(...prompt.entries.map((e) => e.popularity))
    const rank = prompt.entries.filter((e) => e.popularity > entry.popularity).length + 1
    const tier: Exclude<WonderhopsTier, 'temps'> =
      entry.popularity >= top
        ? 'parfait'
        : entry.popularity >= Math.max(8, top * 0.6)
          ? 'excellent'
          : entry.popularity >= Math.max(8, top * 0.3)
            ? 'bien'
            : entry.popularity >= 4
              ? 'bof'
              : 'rate'
    return { tier, rank }
  }

  if (mode === 'abyss') {
    const min = Math.min(...prompt.entries.map((e) => e.popularity))
    const total = prompt.entries.reduce((sum, e) => sum + e.popularity, 0)
    const heavier = prompt.entries.filter((e) => e.popularity > entry.popularity).reduce((sum, e) => sum + e.popularity, 0)
    const equal = prompt.entries.filter((e) => e.popularity === entry.popularity).reduce((sum, e) => sum + e.popularity, 0)
    const rarity = total > 0 ? Math.min(1, (heavier + Math.max(equal, entry.popularity) / 2) / total) : 1
    const rank = prompt.entries.filter((e) => e.popularity < entry.popularity).length + 1
    const tier: Exclude<WonderhopsTier, 'temps'> =
      entry.popularity <= min || rarity >= 0.97
        ? 'parfait'
        : rarity >= 0.78
          ? 'excellent'
          : rarity >= 0.6
            ? 'bien'
            : rarity >= 0.4
              ? 'bof'
              : 'rate'
    return { tier, rank }
  }

  const years = prompt.entries.map((e) => e.year)
  const strictlyBetter = years.filter((y) => (mode === 'past' ? y < entry.year : y > entry.year)).length
  const ratio = years.length > 0 ? strictlyBetter / years.length : 0
  const rank = strictlyBetter + 1
  const tier: Exclude<WonderhopsTier, 'temps'> =
    strictlyBetter === 0 || ratio <= 0.03
      ? 'parfait'
      : ratio <= 0.12
        ? 'excellent'
        : ratio <= 0.25
          ? 'bien'
          : ratio <= 0.5
            ? 'bof'
            : 'rate'
  return { tier, rank }
}

/** Scores a single Wonderhops answer using the publisher's tier thresholds and points table. */
export function scoreWonderhopsAnswer(
  prompt: WonderhopsPrompt,
  mode: WonderhopsMode,
  rawAnswer: string,
): WonderhopsHopResult {
  const cleaned = normalizeAnswer(rawAnswer)
  if (!cleaned) {
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: rawAnswer.trim(),
      matchedLabel: null,
      accepted: false,
      tier: 'temps',
      score: 0,
      detail: 'Time up',
    }
  }

  const match = prompt.entries.find((e) => matchesEntry(e, rawAnswer))

  if (!match) {
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: rawAnswer.trim(),
      matchedLabel: null,
      accepted: false,
      tier: 'rate',
      score: 0,
      detail: 'Not an accepted answer for this prompt',
    }
  }

  const { tier, rank } = classifyWonderhopsTier(prompt, mode, match)
  const score = WONDERHOPS_TIER_POINTS[tier]

  if (mode === 'sky') {
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: rawAnswer.trim(),
      matchedLabel: match.label,
      accepted: true,
      tier,
      score,
      popularity: match.popularity,
      year: match.year,
      rank,
      detail:
        rank === 1
          ? `${match.label} — #1 answer (${match.popularity}%)`
          : tier === 'rate'
            ? `${match.label} — ${match.popularity}% (too rare)`
            : `${match.label} — #${rank} answer (${match.popularity}%)`,
    }
  }

  if (mode === 'abyss') {
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: rawAnswer.trim(),
      matchedLabel: match.label,
      accepted: true,
      tier,
      score,
      popularity: match.popularity,
      year: match.year,
      rank,
      detail:
        tier === 'rate'
          ? `${match.label} — ${match.popularity}% (too common)`
          : `${match.label} — only ${match.popularity}% gave it`,
    }
  }

  const yearText = formatWonderhopsYear(match.year)
  const edgeLabel = mode === 'past' ? 'oldest' : 'most recent'
  return {
    promptId: prompt.id,
    prompt: prompt.prompt,
    answer: rawAnswer.trim(),
    matchedLabel: match.label,
    accepted: true,
    tier,
    score,
    popularity: match.popularity,
    year: match.year,
    rank,
    detail:
      tier === 'rate'
        ? `${match.label} (${yearText}) — ${mode === 'past' ? 'too recent' : 'too old'}`
        : rank === 1
          ? `${match.label} (${yearText}) — ${edgeLabel} on list`
          : `${match.label} (${yearText}) — #${rank} ${edgeLabel}`,
  }
}

/** Builds Wonderhop's post-hop comparison rows (top 4 in Sky, 1 per tier in Abyss/Past/Future). */
export function wonderhopsComparisons(
  prompt: WonderhopsPrompt,
  mode: WonderhopsMode,
  result: WonderhopsHopResult,
): WonderhopsComparisonItem[] {
  const playerLabel = result.matchedLabel
  if (mode === 'sky') {
    const sorted = [...prompt.entries].sort((a, b) => b.popularity - a.popularity)
    const top4 = sorted.slice(0, 4)
    const rows: WonderhopsComparisonItem[] = top4.map((e) => ({
      label: e.label,
      popularity: e.popularity,
      year: e.year,
      isPlayer: playerLabel === e.label,
    }))
    if (playerLabel && !top4.some((e) => e.label === playerLabel)) {
      const playerEntry = prompt.entries.find((e) => e.label === playerLabel)
      if (playerEntry) {
        rows.push({
          label: playerEntry.label,
          popularity: playerEntry.popularity,
          year: playerEntry.year,
          isPlayer: true,
        })
      }
    }
    return rows
  }

  const sorted = [...prompt.entries].sort((a, b) => b.popularity - a.popularity)
  const repByTier = new Map<Exclude<WonderhopsTier, 'temps'>, WonderhopsEntry>()
  for (const entry of sorted) {
    const { tier } = classifyWonderhopsTier(prompt, mode, entry)
    if (!repByTier.has(tier)) repByTier.set(tier, entry)
  }

  const playerEntry = playerLabel ? prompt.entries.find((e) => e.label === playerLabel) : undefined
  const playerTier = playerEntry ? classifyWonderhopsTier(prompt, mode, playerEntry).tier : undefined

  const rows: WonderhopsComparisonItem[] = []
  for (const tier of WONDERHOPS_TIER_ORDER) {
    if (playerEntry && playerTier === tier) {
      rows.push({
        label: playerEntry.label,
        popularity: playerEntry.popularity,
        year: playerEntry.year,
        tier,
        isPlayer: true,
      })
      continue
    }
    const rep = repByTier.get(tier)
    if (rep) {
      rows.push({
        label: rep.label,
        popularity: rep.popularity,
        year: rep.year,
        tier,
        isPlayer: false,
      })
    }
  }
  return rows
}

/** Replays a full 7-hop Wonderhops run and returns total score and per-hop results. */
export function replayWonderhops(
  day: string,
  mode: WonderhopsMode,
  answers: string[],
  promptsOverride?: readonly WonderhopsPrompt[],
): { score: number; hops: WonderhopsHopResult[] } {
  const prompts = promptsOverride ?? wonderhopsPromptsForDay(day, mode)
  const hops = prompts.map((p, i) => scoreWonderhopsAnswer(p, mode, answers[i] ?? ''))
  const score = hops.reduce((sum, h) => sum + h.score, 0)
  return { score, hops }
}
