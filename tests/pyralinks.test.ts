import test from 'node:test'
import assert from 'node:assert/strict'
import {
  evalMathOp,
  isInternalLinkValid,
  isPyralinksSolved,
  replayPyralinks,
  seededShuffleIndices,
  type PyralinksPuzzle,
} from '../src/lib/pyralinks'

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
