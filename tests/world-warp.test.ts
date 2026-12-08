import test from 'node:test'
import assert from 'node:assert/strict'
import { replayWorldWarp } from '../src/lib/world-warp'

test('replayWorldWarp scores 5/5 when all picks match', () => {
  const rounds = [
    { correctIndex: 0 },
    { correctIndex: 1 },
    { correctIndex: 2 },
    { correctIndex: 3 },
    { correctIndex: 1 },
  ]
  const res = replayWorldWarp(rounds, [0, 1, 2, 3, 1])
  assert.deepEqual(res, {
    score: 5,
    correctCount: 5,
    results: [true, true, true, true, true],
  })
})

test('replayWorldWarp scores partial and zero matches', () => {
  const rounds = [
    { correctIndex: 0 },
    { correctIndex: 1 },
    { correctIndex: 2 },
    { correctIndex: 3 },
    { correctIndex: 1 },
  ]
  const res = replayWorldWarp(rounds, [0, 0, 2, 0, 0])
  assert.deepEqual(res, {
    score: 2,
    correctCount: 2,
    results: [true, false, true, false, false],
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
