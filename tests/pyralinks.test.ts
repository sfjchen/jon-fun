import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PYRALINKS_DEFAULT_MAX_GUESSES,
  computeGroupSwap,
  evalMathOp,
  evaluatePyralinksGuess,
  lockedNodesFromEdges,
  pyralinksMaxGuesses,
  pyralinksShareText,
  replayPyralinks,
  replayPyralinksAttempt,
  seededShuffleIndices,
  type PyralinksPuzzle,
} from '../src/lib/pyralinks'
import { bestGameScore, compareResults, formatGameScore, isUnranked } from '../src/lib/results'
import { pyralinksForDay } from '../src/lib/daily/pyralinks'

const WORD_PUZZLE: PyralinksPuzzle = {
  day: '2026-02-16',
  category: 'pyraphemes',
  nodes: [
    { text: 'ren' },
    { text: 'own', clue: 'widespread fame' },
    { text: 'ter', clue: 'person who pays rent' },
    { text: 'er', clue: 'person who owns' },
    { text: 'ed', clue: 'possessed' },
    { text: 'rain', clue: 'land features' },
    { text: 'race', clue: 'level outdoor area' },
    { text: 'adicate', clue: 'destroy completely' },
    { text: 'go', clue: 'therefore' },
    { text: 'ge', clue: 'outer limit' },
    { text: 'itorship', clue: 'leading a publication' },
    { text: 'bow', clue: 'sky arc' },
    { text: 'water', clue: 'fallen rain' },
    { text: 'horse', clue: 'racing horse' },
    { text: 'course', clue: 'racing track' },
  ],
}

const MATH_PUZZLE: PyralinksPuzzle = {
  day: '2026-12-06',
  category: 'pyrithmeticPlus',
  nodes: [
    { text: '28' },
    { text: '22' },
    { text: '6' },
    { text: '-66' },
    { text: '-3' },
    { text: '-77' },
    { text: '-83' },
    { text: '-27' },
    { text: '39' },
    { text: '-45' },
    { text: '-42' },
    { text: '14' },
    { text: '-91' },
    { text: '-30' },
    { text: '53' },
  ],
  operators: ['+', '÷', '-', '-', '-', '+', '-'],
}

test('seededShuffleIndices keeps root 0 fixed and permutes 1..14 deterministically', () => {
  const a = seededShuffleIndices('2026-02-16')
  const b = seededShuffleIndices('2026-02-16')
  assert.deepEqual(a, b)
  assert.equal(a[0], 0)
  assert.equal(new Set(a).size, 15)
  assert.equal(isPyralinksSolved(WORD_PUZZLE, a), false)
})

test('evalMathOp handles +, -, ×, ÷ and division by zero', () => {
  assert.equal(evalMathOp(22, '+', 6), 28)
  assert.equal(evalMathOp(-66, '÷', -3), 22)
  assert.equal(evalMathOp(-77, '-', -83), 6)
  assert.equal(evalMathOp(10, '÷', 0), null)
})

test('isPyralinksSolved validates both word and math pyramids', () => {
  const identity = Array.from({ length: 15 }, (_, i) => i)
  assert.equal(isPyralinksSolved(WORD_PUZZLE, identity), true)
  assert.equal(isPyralinksSolved(MATH_PUZZLE, identity), true)
  for (let p = 0; p < 7; p += 1) {
    assert.equal(isInternalLinkValid(MATH_PUZZLE, identity, p), true)
  }
})

test('replayPyralinks solves from shuffled state using swaps', () => {
  const start = seededShuffleIndices(WORD_PUZZLE.day)
  const arr = [...start]
  const swaps: [number, number][] = []
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      swaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }
  const result = replayPyralinks(WORD_PUZZLE, swaps)
  assert.equal(result.solved, true)
  assert.equal(result.moves, swaps.length)
})

test('evaluatePyralinksGuess locks verified green links and marks others broken', () => {
  const arr = [0, 1, 2, 3, 4, 6, 5, 7, 8, 9, 10, 11, 12, 13, 14]
  const res = evaluatePyralinksGuess(WORD_PUZZLE, arr)
  assert.equal(res.solved, false)
  assert.ok(res.greenEdges.has(1))
  assert.ok(res.greenEdges.has(2))
  assert.ok(res.greenEdges.has(3))
  assert.ok(res.greenEdges.has(4))
  assert.ok(res.brokenEdges.has(5))
  assert.ok(res.brokenEdges.has(6))
  const locked = lockedNodesFromEdges(res.greenEdges)
  assert.ok(locked.has(1))
  assert.ok(!locked.has(5))
})

test('computeGroupSwap moves orange-marked groups together and decomposes into swaps', () => {
  const start = Array.from({ length: 15 }, (_, i) => i)
  const marked = new Set([3, 4])
  const locked = new Set([0])
  const move = computeGroupSwap(start, 1, 2, marked, locked)
  assert.equal(move.ok, true)
  if (!move.ok) return
  assert.equal(move.arrangement[2], 1)
  assert.equal(move.arrangement[5], 3)
  assert.equal(move.arrangement[6], 4)
  assert.equal(move.arrangement[1], 2)
  assert.equal(move.arrangement[3], 5)
  assert.equal(move.arrangement[4], 6)
  assert.ok(move.markedEdges.has(5))
  assert.ok(move.markedEdges.has(6))
  assert.equal(move.swaps.length, 3)

  // Cannot drop a 2-row group onto the bottom row
  const bad = computeGroupSwap(start, 1, 7, marked, locked)
  assert.equal(bad.ok, false)
})

test('PYRALINKS_DEFAULT_MAX_GUESSES is bounded and evaluatePyralinksGuess supports math pyramids', () => {
  assert.equal(PYRALINKS_DEFAULT_MAX_GUESSES, 4)
  const arr = [0, 1, 2, 3, 4, 5, 6, 8, 7, 9, 10, 11, 12, 13, 14]
  const res = evaluatePyralinksGuess(MATH_PUZZLE, arr)
  assert.equal(res.solved, false)
  assert.ok(res.greenEdges.has(1))
  assert.ok(res.greenEdges.has(2))
  assert.ok(res.brokenEdges.has(7))
  assert.ok(res.brokenEdges.has(8))

  const solvedRes = evaluatePyralinksGuess(
    MATH_PUZZLE,
    Array.from({ length: 15 }, (_, i) => i),
  )
  assert.equal(solvedRes.solved, true)
  assert.equal(solvedRes.greenEdges.size, 14)
  assert.equal(solvedRes.brokenEdges.size, 0)
})

test('pyralinksForDay keeps missing dates unavailable', async () => {
  await assert.rejects(() => pyralinksForDay('1999-01-01'), /not released|could not load/i)
})

test('replayPyralinksAttempt supports 3- and 4-guess budgets, wins, exhausted losses, and locked links', () => {
  assert.equal(pyralinksMaxGuesses(WORD_PUZZLE), 4)
  const threeGuessPuzzle: PyralinksPuzzle = { ...MATH_PUZZLE, maxGuesses: 3 }
  assert.equal(pyralinksMaxGuesses(threeGuessPuzzle), 3)

  // Build solving swaps for WORD_PUZZLE
  const start = seededShuffleIndices(WORD_PUZZLE.day)
  const arr = [...start]
  const swaps: [number, number][] = []
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      swaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }

  // Win on guess 2 after 1 partial guess
  const winAttempt = replayPyralinksAttempt(WORD_PUZZLE, { swaps, guesses: [0, swaps.length] })
  assert.equal(typeof winAttempt, 'object')
  if (typeof winAttempt === 'string') return
  assert.equal(winAttempt.solved, true)
  assert.equal(winAttempt.exhausted, false)
  assert.equal(winAttempt.guessesUsed, 2)
  assert.equal(winAttempt.guessHistory.length, 2)
  assert.equal(winAttempt.guessHistory[1]!.green, 14)

  // Exhausted loss on 3-guess puzzle with no swaps
  const loss3 = replayPyralinksAttempt(threeGuessPuzzle, { swaps: [], guesses: [0, 0, 0] })
  assert.equal(typeof loss3, 'object')
  if (typeof loss3 === 'string') return
  assert.equal(loss3.solved, false)
  assert.equal(loss3.exhausted, true)
  assert.equal(loss3.guessesUsed, 3)

  // Incomplete unsolved attempt is not exhausted
  const partial = replayPyralinksAttempt(threeGuessPuzzle, { swaps: [], guesses: [0, 0] })
  assert.equal(typeof partial, 'object')
  if (typeof partial === 'string') return
  assert.equal(partial.solved, false)
  assert.equal(partial.exhausted, false)

  // Exceeding guess budget is rejected
  const tooMany = replayPyralinksAttempt(threeGuessPuzzle, { swaps: [], guesses: [0, 0, 0, 0] })
  assert.equal(typeof tooMany, 'string')
})

test('pyralinksShareText is spoiler-free and toggles swaps/time details', () => {
  const edges = Array.from({ length: 14 }, (_, i) => (i < 6 ? 'green' : 'broken') as 'green' | 'broken')
  const full = pyralinksShareText({
    category: 'pyraphemes',
    day: '2026-12-07',
    guessesUsed: 2,
    maxGuesses: 4,
    failed: false,
    swapsCount: 11,
    seconds: 75,
    guessHistory: [{ green: 6, edges }, { green: 14, edges: Array.from({ length: 14 }, () => 'green' as const) }],
    includeDetails: true,
  })
  assert.match(full, /Guesses: 2\/4 · Swaps: 11 · Time: 1:15/)
  assert.match(full, /G1: 🟩{6}🟥{8} \(6\/14\)/)
  assert.match(full, /G2: 🟩{14} \(14\/14\)/)
  assert.ok(!full.includes('ren') && !full.includes('rainbow'))

  const compact = pyralinksShareText({
    category: 'pyrithmeticPlus',
    day: '2026-12-07',
    guessesUsed: 3,
    maxGuesses: 3,
    failed: true,
    swapsCount: 9,
    seconds: 40,
    guessHistory: [{ green: 3, edges }],
    includeDetails: false,
  })
  assert.match(compact, /Guesses: X\/3/)
  assert.ok(!compact.includes('Swaps:') && !compact.includes('Time:'))
})

test('pyralinks results rank losses below ranked swap scores without breaking score compatibility', () => {
  const winFast = { game: 'pyralinks' as const, day: '2026-12-07', score: 5, stats: { solved: true } }
  const winSlow = { game: 'pyralinks' as const, day: '2026-12-07', score: 12, stats: { solved: true } }
  const loss = { game: 'pyralinks' as const, day: '2026-12-07', score: 0, stats: { solved: false } }

  assert.equal(formatGameScore('pyralinks', 5), '5 moves')
  assert.equal(formatGameScore('pyralinks', 0), 'X')
  assert.equal(isUnranked(loss), true)
  assert.equal(isUnranked(winFast), false)
  assert.equal(bestGameScore('pyralinks', [0, 12, 5]), 5)
  assert.ok(compareResults(winFast, winSlow) < 0)
  assert.ok(compareResults(winSlow, loss) < 0)
})
