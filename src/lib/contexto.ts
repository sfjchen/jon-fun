/**
 * Replays and scores Contexto guesses against a captured top-500 sheet and resolved word ranks.
 * Covers the date-to-id rule, guess normalization, tip rank selection, color bands, bar scaling, and share text.
 */

export const CONTEXTO_EPOCH = '2022-09-18'
export const CONTEXTO_RUN_PREFIX = 'contexto:v1'
export const CONTEXTO_GREEN_BELOW = 300
export const CONTEXTO_YELLOW_BELOW = 1500
export const CONTEXTO_MAX_GUESSES = 500

export type ContextoColor = 'green' | 'yellow' | 'red'
export type ContextoTipMode = 'easy' | 'medium' | 'hard'

export type ContextoResolvedGuess = {
  word: string
  distance: number
  hint?: boolean
}

export type ContextoReplay = {
  score: number
  guesses: number
  hints: number
  solved: boolean
  rounds: ContextoResolvedGuess[]
}

const BAR_EXP = (x: number) => 0.5 * Math.exp(-0.5 * x)
const BAR_MIN = BAR_EXP(100)
const BAR_MAX = BAR_EXP(0)

/** Returns the browser storage key for one day's Contexto run. */
export function contextoRunKey(day: string): string {
  return `${CONTEXTO_RUN_PREFIX}:${day}:${day}`
}

/** Converts a YYYY-MM-DD date to Contexto's English edition number using the 2022-09-18 epoch. */
export function contextoEditionId(day: string): number {
  return Math.round((Date.parse(day) - Date.parse(CONTEXTO_EPOCH)) / 86400000)
}

/** Formats a YYYY-MM-DD date as MM/DD/YYYY to match contexto.me's English display. */
export function contextoDateLabel(day: string): string {
  const [y, m, d] = day.split('-')
  return y && m && d ? `${m}/${d}/${y}` : day
}

/** Normalizes a Contexto guess (lowercase, trimmed) and rejects empty or multi-word inputs. */
export function normalizeContextoGuess(raw: string): string | null {
  const cleaned = raw.toLowerCase().trim()
  if (!cleaned || /\s/.test(cleaned)) return null
  return cleaned
}

/** Maps a 0-based Contexto distance to its green (<300), yellow (<1500) or red band. */
export function contextoColor(distance: number): ContextoColor {
  if (distance < CONTEXTO_GREEN_BELOW) return 'green'
  if (distance < CONTEXTO_YELLOW_BELOW) return 'yellow'
  return 'red'
}

/** Computes the visual similarity bar width (1–100%) using contexto.me's exponential decay curve. */
export function contextoBarWidthPct(distance: number): number {
  const clamped = Math.max(0, Math.min(40000, distance))
  const pct = ((BAR_EXP((clamped / 40000) * 100) - BAR_MIN) / (BAR_MAX - BAR_MIN)) * 100
  return Math.max(1, Math.min(100, pct))
}

/** Chooses the next tip rank (0-based distance) using contexto.me's easy (half), medium (next), and hard (random) rules. */
export function contextoTipDistance(
  distances: readonly number[],
  mode: ContextoTipMode = 'medium',
  randomValue = Math.random(),
): number {
  if (mode === 'hard') {
    // Picks a random unused rank from 1 to 299, never the answer, then the next unused rank once those run out.
    const used = new Set(distances)
    const start = Math.min(299, Math.max(1, Math.floor(randomValue * 299 - 1) + 1))
    for (let i = 0; i < 299; i++) {
      const pick = ((start - 1 + i) % 299) + 1
      if (!used.has(pick)) return pick
    }
    let next = 300
    while (used.has(next)) next += 1
    return next
  }
  if (mode === 'easy') {
    const best = distances.length > 0 ? Math.min(...distances, 598) : 598
    if (best > 1) return Math.floor(best / 2)
    let next = 2
    while (distances.includes(next)) next += 1
    return next
  }
  if (distances.length === 0) return 299
  const best = Math.min(...distances, 299)
  if (best > 1) return best - 1
  let next = 2
  while (distances.includes(next)) next += 1
  return next
}

/**
 * Replays resolved Contexto guesses and returns the guess count score (0 if given up) or an error reason.
 * Counts typed guesses separately from hints and rejects duplicate words, moves after solving and unfinished runs.
 */
export function replayContexto(
  guesses: readonly ContextoResolvedGuess[],
  opts: { gaveUp?: boolean } = {},
): ContextoReplay | string {
  if (guesses.length > CONTEXTO_MAX_GUESSES) return `Contexto allows at most ${CONTEXTO_MAX_GUESSES} guesses`
  const seen = new Set<string>()
  let found = false
  let hints = 0
  const rounds: ContextoResolvedGuess[] = []
  for (const entry of guesses) {
    if (found) return 'Contexto has guesses after the secret word was found'
    const word = normalizeContextoGuess(entry.word)
    if (!word) return 'Contexto guesses must be a single word'
    if (!Number.isInteger(entry.distance) || entry.distance < 0) return 'Invalid Contexto word distance'
    if (seen.has(word)) return 'Duplicate Contexto guess'
    if (entry.hint) {
      if (entry.distance === 0 || entry.distance >= 500) return 'Invalid Contexto hint distance'
      if (
        entry.distance > 299 &&
        entry.distance !==
          contextoTipDistance(
            rounds.map((g) => g.distance),
            'hard',
            0,
          )
      ) {
        return 'Invalid Contexto hint distance'
      }
    }
    seen.add(word)
    if (entry.hint) hints += 1
    if (entry.distance === 0) found = true
    rounds.push({ word, distance: entry.distance, ...(entry.hint ? { hint: true } : {}) })
  }
  const gaveUp = Boolean(opts.gaveUp)
  if (found && gaveUp) return 'Contexto cannot give up after solving'
  if (!found && !gaveUp) return 'Contexto run is neither solved nor given up'
  const attempts = rounds.length - hints
  return {
    score: found ? attempts : 0,
    guesses: attempts,
    hints,
    solved: found,
    rounds,
  }
}

/** Scales a single color bar count to Contexto's 5/10/15/20-block share width. */
function barCount(count: number, total: number, maxBlocks: number): number {
  if (count <= 0 || total <= 0) return 0
  const scaled = Math.round((count / total) * maxBlocks)
  return Math.min(count, Math.max(1, scaled))
}

/** Builds the three scaled emoji distribution rows shared by the end card and clipboard export. */
export function contextoChartLines(guesses: readonly ContextoResolvedGuess[]): string[] {
  let green = 0
  let yellow = 0
  let red = 0
  for (const g of guesses) {
    const color = contextoColor(g.distance)
    if (color === 'green') green += 1
    else if (color === 'yellow') yellow += 1
    else red += 1
  }
  const maxBand = Math.max(green, yellow, red)
  const scale = maxBand <= 25 ? 5 : maxBand <= 50 ? 10 : maxBand <= 100 ? 15 : 20
  const total = guesses.length
  return [
    `${'🟩'.repeat(barCount(green, total, scale))} ${green}`,
    `${'🟨'.repeat(barCount(yellow, total, scale))} ${yellow}`,
    `${'🟥'.repeat(barCount(red, total, scale))} ${red}`,
  ]
}

/** Formats Contexto's share summary with scaled green/yellow/red bars and the sfjc.dev link. */
export function contextoShareText(
  editionOrDay: number | string,
  guesses: readonly ContextoResolvedGuess[],
  opts: { gaveUp?: boolean } = {},
): string {
  let hints = 0
  for (const g of guesses) {
    if (g.hint) hints += 1
  }
  const attempts = guesses.length - hints
  const label = typeof editionOrDay === 'number' ? `#${editionOrDay}` : contextoDateLabel(editionOrDay)
  const verb = opts.gaveUp ? 'but I gave up' : 'and got it'
  const hintNote = hints > 0 ? ` and ${hints} hints` : ''
  const head = `I played contexto.me ${label} ${verb} in ${attempts} guesses${hintNote}.`
  return `${head}\n\n${contextoChartLines(guesses).join('\n')}\n\nsfjc.dev/games/contexto`
}
