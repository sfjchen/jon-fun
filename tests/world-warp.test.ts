import test from 'node:test'
import assert from 'node:assert/strict'
import { replayWorldWarp } from '../src/lib/world-warp'

test('replayWorldWarp scores 0, 3, and 5 for 0, 3, and 5 correct picks', () => {
  const rounds = [
    { correctIndex: 0 },
    { correctIndex: 1 },
    { correctIndex: 2 },
    { correctIndex: 3 },
    { correctIndex: 1 },
  ]
  assert.deepEqual(replayWorldWarp(rounds, [1, 0, 0, 0, 0]), {
    score: 0,
    correctCount: 0,
    results: [false, false, false, false, false],
  })
  assert.deepEqual(replayWorldWarp(rounds, [0, 0, 2, 0, 1]), {
    score: 3,
    correctCount: 3,
    results: [true, false, true, false, true],
  })
  assert.deepEqual(replayWorldWarp(rounds, [0, 1, 2, 3, 1]), {
    score: 5,
    correctCount: 5,
    results: [true, true, true, true, true],
  })
})

test('replayWorldWarp rejects wrong length or out-of-range choice', () => {
  const rounds = [
    { correctIndex: 0 },
    { correctIndex: 1 },
    { correctIndex: 2 },
    { correctIndex: 3 },
    { correctIndex: 1 },
  ]
  assert.equal(typeof replayWorldWarp(rounds, [0, 1]), 'string')
  assert.equal(typeof replayWorldWarp(rounds, [0, 1, 2, 3, 4]), 'string')
})
