import { generateRoomPin, validateRoomPin } from './poker'

export type Game24Status = 'waiting' | 'active' | 'intermission' | 'finished'

export const GAME24_MAX_PLAYERS = 20
export const GAME24_MAX_ROUNDS = 8
export const GAME24_ROUND_DURATION_MS = 20_000
export const GAME24_INTERMISSION_MS = 5_000

export { generateRoomPin, validateRoomPin }

export const scoreForElapsed = (elapsedMs: number): number => {
  const clamped = Math.max(0, Math.min(GAME24_ROUND_DURATION_MS, elapsedMs))
  const remainingRatio = 1 - clamped / GAME24_ROUND_DURATION_MS
  return Math.max(0, Math.round(2000 * remainingRatio))
}

/**
 * Checks a 24 answer against its 4 numbers: × and ÷ read as * and /, the expression uses each number once and comes
 * to 24. Returns the reason it fails, or null. The character check keeps the evaluated text to whole-number arithmetic, without decimals or powers.
 */
export function check24(expression: string, numbers: number[]): string | null {
  const exp = expression.replace(/×/g, '*').replace(/÷/g, '/')
  if (!/^[\d+\-*/()\s]+$/.test(exp) || exp.includes('**')) return 'Invalid characters in expression'
  const used = (exp.match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b)
  const want = [...numbers].sort((a, b) => a - b)
  if (used.length !== want.length || used.some((n, i) => n !== want[i]))
    return 'Expression must use the provided numbers'
  let value: unknown
  try {
    value = new Function(`return (${exp});`)()
  } catch {}
  return typeof value === 'number' && Math.abs(value - 24) <= 0.001 ? null : 'Expression does not evaluate to 24'
}
