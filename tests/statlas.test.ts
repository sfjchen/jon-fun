import assert from 'node:assert/strict'
import test from 'node:test'
import {
  STATLAS_MAX_SCORE,
  STATLAS_ROUNDS,
  replayStatlas,
  statlasEditionNumber,
} from '../src/lib/statlas'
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

test('replayStatlas scores 100 per correct globe up to 500', () => {
  const rounds = makeRounds()
  const perfect = replayStatlas(
    rounds,
    rounds.map((r) => r.answer.id),
  )
  assert.equal(perfect.score, STATLAS_MAX_SCORE)
  assert.equal(perfect.correctCount, 5)
  assert.equal(perfect.completed, true)

  const partial = replayStatlas(rounds, [
    rounds[0]!.answer.id,
    rounds[1]!.choices[1]!.id,
    rounds[2]!.answer.id,
    rounds[3]!.choices[2]!.id,
    rounds[4]!.answer.id,
  ])
  assert.equal(partial.score, 300)
  assert.equal(partial.correctCount, 3)
  assert.equal(partial.completed, false)
  assert.deepEqual(partial.answers, [true, false, true, false, true])
})

test('replayStatlas rejects invalid choice IDs or wrong round counts', () => {
  const rounds = makeRounds()
  assert.throws(() => replayStatlas(rounds, ['stat-0']), /Expected 5 Statlas guesses/)
  assert.throws(
    () => replayStatlas(rounds, ['not-a-choice', 'stat-1', 'stat-2', 'stat-3', 'stat-4']),
    /Invalid Statlas choice/,
  )
})
