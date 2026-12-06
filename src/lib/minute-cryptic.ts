/**
 * Provides pure types, normalization, hint-highlighting, and scoring helpers
 * for the Minute Cryptic daily cryptic-clue puzzle.
 */

export interface MinuteCrypticHint {
  text: string
  type: 'indicators' | 'fodder' | 'definition' | string
  colour: 'pink' | 'yellow' | 'blue' | string
  highlighting: [number, number][]
}

export interface MinuteCrypticPuzzle {
  puzzleId: string
  date: string
  clueText: string
  setterName: string
  answer: string
  config: number[]
  par: number
  letterRevealOrder: number[]
  hints: MinuteCrypticHint[]
  explainerVideo?: string | null
}

export interface MinuteCrypticAttempt {
  guess: string
  hintsUsed: number
  lettersRevealed: number
  solved: boolean
}

/**
 * Normalizes a player's guess by stripping non-letters and uppercasing.
 */
export function normalizeCrypticGuess(raw: string): string {
  return raw.replace(/[^a-zA-Z]/g, '').toUpperCase()
}

/**
 * Formats the answer length pattern, e.g. [5] -> "(5)" or [3, 2] -> "(3,2)".
 */
export function formatAnswerPattern(config: number[]): string {
  return `(${config.join(',')})`
}

/**
 * Checks whether a guess matches the puzzle's normalized answer.
 */
export function isCrypticSolved(guess: string, answer: string): boolean {
  return normalizeCrypticGuess(guess) === normalizeCrypticGuess(answer)
}

/**
 * Computes the golf-style par delta (hintsUsed + lettersRevealed - par).
 * Lower is better; 0 is even par.
 */
export function crypticParDelta(hintsUsed: number, lettersRevealed: number, par: number): number {
  return hintsUsed + lettersRevealed - par
}

/**
 * Formats a par delta as a Minute Cryptic score label (e.g. "2 under par", "even par", "1 over par").
 */
export function formatParDelta(delta: number): string {
  if (delta === 0) return 'even par'
  if (delta < 0) return `${Math.abs(delta)} under par`
  return `${delta} over par`
}

/**
 * Builds the Minute Cryptic share text for a completed puzzle.
 */
export function buildMinuteCrypticShareText(
  date: string,
  hintsUsed: number,
  lettersRevealed: number,
  par: number,
  solved: boolean,
): string {
  const totalHints = hintsUsed + lettersRevealed
  const dots = '🟣'.repeat(hintsUsed) + '🟡'.repeat(lettersRevealed)
  const status = solved ? formatParDelta(crypticParDelta(hintsUsed, lettersRevealed, par)) : 'unsolved'
  return `Minute Cryptic - ${date}\n${dots || '⚪'} (${totalHints} hints, ${status})\nhttps://sfjc.dev/games/minute-cryptic`
}
