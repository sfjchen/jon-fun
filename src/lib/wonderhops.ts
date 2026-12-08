/**
 * Core answer matching and scoring for archived Wonderhops prompts.
 */

export const WONDERHOPS_MODES = ['sky', 'abyss', 'past', 'future'] as const
export type WonderhopsMode = (typeof WONDERHOPS_MODES)[number]

export const WONDERHOPS_ROUNDS = 7
export const WONDERHOPS_MAX_SCORE = WONDERHOPS_ROUNDS * 100
export const WONDERHOPS_SECONDS_PER_HOP = 30
export const WONDERHOPS_ABYSS_SECONDS = 40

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
  score: number
  detail: string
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

/** Normalizes case, accents, and whitespace for answer matching. */
function normalizeAnswer(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/** Scores a single Wonderhops answer for a prompt and mode; rejects unaccepted entries with 0 points. */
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
      score: 0,
      detail: 'Time up',
    }
  }

  const match = prompt.entries.find(
    (e) => normalizeAnswer(e.label) === cleaned || (e.aliases?.some((a) => normalizeAnswer(a) === cleaned) ?? false),
  )

  if (!match) {
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: rawAnswer.trim(),
      matchedLabel: null,
      accepted: false,
      score: 0,
      detail: 'Not an accepted answer for this prompt',
    }
  }

  if (mode === 'sky') {
    const score = Math.max(10, Math.min(100, match.popularity))
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: rawAnswer.trim(),
      matchedLabel: match.label,
      accepted: true,
      score,
      detail: `${match.label} — ${score}% crowd match`,
    }
  }

  if (mode === 'abyss') {
    const score = Math.max(10, Math.min(100, 105 - match.popularity))
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: rawAnswer.trim(),
      matchedLabel: match.label,
      accepted: true,
      score,
      detail: `${match.label} — ${100 - match.popularity}% rarity`,
    }
  }

  const years = prompt.entries.map((e) => e.year)
  const minY = Math.min(...years)
  const maxY = Math.max(...years)
  const span = Math.max(1, maxY - minY)
  const ratio = mode === 'past' ? (maxY - match.year) / span : (match.year - minY) / span
  const score = Math.max(15, Math.min(100, Math.round(15 + ratio * 85)))
  const yearText = match.year < 0 ? `${Math.abs(match.year)} BCE` : `${match.year}`
  return {
    promptId: prompt.id,
    prompt: prompt.prompt,
    answer: rawAnswer.trim(),
    matchedLabel: match.label,
    accepted: true,
    score,
    detail: `${match.label} (${yearText}) — ${score} pts`,
  }
}

/** Replays a full 7-hop Wonderhops run and returns total score and per-hop results. */
export function replayWonderhops(
  mode: WonderhopsMode,
  answers: string[],
  prompts: readonly WonderhopsPrompt[],
): { score: number; hops: WonderhopsHopResult[] } {
  const hops = prompts.map((p, i) => scoreWonderhopsAnswer(p, mode, answers[i] ?? ''))
  const score = hops.reduce((sum, h) => sum + h.score, 0)
  return { score, hops }
}
