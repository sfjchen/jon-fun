import { describe, expect, it } from 'vitest'
import {
  buildMinuteCrypticShareText,
  crypticParDelta,
  formatAnswerPattern,
  formatParDelta,
  isCrypticSolved,
  normalizeCrypticGuess,
} from '../src/lib/minute-cryptic'

describe('minute-cryptic helpers', () => {
  it('normalizes guesses by stripping non-letters and uppercasing', () => {
    expect(normalizeCrypticGuess('m o n e y!')).toBe('MONEY')
    expect(normalizeCrypticGuess('ice-cream')).toBe('ICECREAM')
  })

  it('formats answer patterns', () => {
    expect(formatAnswerPattern([5])).toBe('(5)')
    expect(formatAnswerPattern([3, 2, 3, 4])).toBe('(3,2,3,4)')
  })

  it('checks solved answers case-insensitively', () => {
    expect(isCrypticSolved('money', 'MONEY')).toBe(true)
    expect(isCrypticSolved('monies', 'MONEY')).toBe(false)
  })

  it('computes and formats par deltas', () => {
    expect(crypticParDelta(0, 0, 2)).toBe(-2)
    expect(formatParDelta(-2)).toBe('2 under par')
    expect(formatParDelta(0)).toBe('even par')
    expect(formatParDelta(1)).toBe('1 over par')
  })

  it('builds share text with hint dots and par status', () => {
    const text = buildMinuteCrypticShareText('2026-12-06', 1, 1, 2, true)
    expect(text).toContain('Minute Cryptic - 2026-12-06')
    expect(text).toContain('🟣🟡 (2 hints, even par)')
  })
})
