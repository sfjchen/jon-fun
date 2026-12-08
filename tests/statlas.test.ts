import assert from 'node:assert/strict'
import test from 'node:test'
import { STATLAS_MAX_SCORE, STATLAS_ROUNDS, replayStatlas, statlasEditionNumber } from '../src/lib/statlas'
import type { StatlasRound } from '../src/lib/publisher-editions/formats.ts'

function makeRounds(): StatlasRound[] {
  return Array.from({ length: STATLAS_ROUNDS }, (_, i) => {
    const answer = {
      id: `stat-${i}`,
      name: `Statistic ${i}`,
      definition: `Definition ${i}`,
      legend: ['0', '100'] as [string, string],
      source: 'Test',
      licence: 'CC BY 4.0',
    }
    const distractors = [1, 2, 3].map((j) => ({
      id: `stat-${i}-d${j}`,
      name: `Distractor ${i}-${j}`,
      definition: `Distractor def`,
      legend: ['0', '10'] as [string, string],
      source: 'Test',
      licence: 'CC BY 4.0',
    }))
    return {
      answer,
      choices: [answer, ...distractors],
    }
  })
}

test('statlasEditionNumber computes 1-based edition from 2026-11-28', () => {
  assert.equal(statlasEditionNumber('2026-11-28'), 1)
  assert.equal(statlasEditionNumber('2026-11-29'), 2)
  assert.equal(statlasEditionNumber('2026-12-07'), 10)
})

test('replayStatlas scores 0, 300, and 500 for 0, 3, and 5 correct globes', () => {
  const rounds = makeRounds()
  const zero = replayStatlas(
    rounds,
    rounds.map((r) => r.choices[1]!.id),
  )
  assert.equal(zero.score, 0)
  assert.equal(zero.correctCount, 0)
  assert.equal(zero.completed, false)
  assert.deepEqual(zero.answers, [false, false, false, false, false])

  const three = replayStatlas(rounds, [
    rounds[0]!.answer.id,
    rounds[1]!.choices[1]!.id,
    rounds[2]!.answer.id,
    rounds[3]!.choices[2]!.id,
    rounds[4]!.answer.id,
  ])
  assert.equal(three.score, 300)
  assert.equal(three.correctCount, 3)
  assert.equal(three.completed, false)
  assert.deepEqual(three.answers, [true, false, true, false, true])

  const five = replayStatlas(
    rounds,
    rounds.map((r) => r.answer.id),
  )
  assert.equal(five.score, STATLAS_MAX_SCORE)
  assert.equal(five.correctCount, 5)
  assert.equal(five.completed, true)
  assert.deepEqual(five.answers, [true, true, true, true, true])
})

test('replayStatlas rejects invalid choice IDs or wrong round counts', () => {
  const rounds = makeRounds()
  assert.throws(() => replayStatlas(rounds, ['stat-0']), /Expected 5 Statlas guesses/)
  assert.throws(
    () => replayStatlas(rounds, ['not-a-choice', 'stat-1', 'stat-2', 'stat-3', 'stat-4']),
    /Invalid Statlas choice/,
  )
})
