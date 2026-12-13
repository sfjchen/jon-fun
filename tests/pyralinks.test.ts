import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PYRALINKS_DEFAULT_MAX_GUESSES,
  computeGroupSwap,
  evalMathOp,
  evaluatePyralinksGuess,
  formatPyralinksShare,
  isInternalLinkValid,
  isPyralinksSolved,
  lockedNodesFromEdges,
  pyralinksLinkStates,
  replayPyralinks,
  seededShuffleIndices,
  type PyralinksPuzzle,
} from '../src/lib/pyralinks'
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

test('pyralinksLinkStates and formatPyralinksShare distinguish first-guess, later-guess, and wrong links', () => {
  const all14 = Array.from({ length: 14 }, (_, i) => i + 1)

  // First-guess win: all 14 purple, no tiles or clues leaked
  const firstWinStates = pyralinksLinkStates([all14], true, 1)
  assert.equal(firstWinStates.length, 14)
  assert.ok(firstWinStates.every((s) => s === 'first'))
  const firstShare = formatPyralinksShare({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: true,
    guesses: 1,
    maxGuesses: 4,
    swaps: 11,
    timeText: '0:23',
    linkStates: firstWinStates,
  })
  assert.match(firstShare, /Pyralinks \(Pyraphemes\) 2026-12-12 ✓/)
  assert.match(firstShare, /Guesses: 1\/4 · Swaps: 11 · Time: 0:23/)
  assert.equal((firstShare.match(/🟪/g) ?? []).length, 14)
  assert.equal((firstShare.match(/🟩/g) ?? []).length, 0)
  assert.equal((firstShare.match(/🟥/g) ?? []).length, 0)
  assert.ok(!/G\d+:|ren|own|widespread/.test(firstShare))

  // Later win: edges 1,2,3,4 on guess 1, remainder by guess 3
  const laterStates = pyralinksLinkStates([[1, 2, 3, 4], [1, 2, 3, 4, 5, 6], all14], true, 3)
  assert.deepEqual(laterStates.slice(0, 4), ['first', 'first', 'first', 'first'])
  assert.ok(laterStates.slice(4).every((s) => s === 'later'))
  const laterShare = formatPyralinksShare({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: true,
    guesses: 3,
    maxGuesses: 4,
    swaps: 14,
    timeText: '1:05',
    linkStates: laterStates,
  })
  assert.equal((laterShare.match(/🟪/g) ?? []).length, 4)
  assert.equal((laterShare.match(/🟩/g) ?? []).length, 10)
  assert.equal((laterShare.match(/🟥/g) ?? []).length, 0)

  // Loss: edges 1,2 on guess 1, edges 3,4 by guess 4, remaining 10 still wrong
  const lossStates = pyralinksLinkStates(
    [
      [1, 2],
      [1, 2, 3],
      [1, 2, 3, 4],
      [1, 2, 3, 4],
    ],
    false,
    4,
  )
  assert.deepEqual(lossStates.slice(0, 4), ['first', 'first', 'later', 'later'])
  assert.ok(lossStates.slice(4).every((s) => s === 'wrong'))
  const lossShare = formatPyralinksShare({
    category: 'pyrithmeticPlus',
    day: '2026-12-12',
    solved: false,
    guesses: 4,
    maxGuesses: 4,
    swaps: 9,
    timeText: '1:40',
    linkStates: lossStates,
  })
  assert.match(lossShare, /Pyralinks \(Pyrithmetic\+\) 2026-12-12 ✗/)
  assert.match(lossShare, /Guesses: X\/4 · Swaps: 9 · Time: 1:40/)
  assert.equal((lossShare.match(/🟪/g) ?? []).length, 2)
  assert.equal((lossShare.match(/🟩/g) ?? []).length, 2)
  assert.equal((lossShare.match(/🟥/g) ?? []).length, 10)
})
