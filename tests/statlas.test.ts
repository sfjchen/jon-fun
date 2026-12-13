import assert from 'node:assert/strict'
import test from 'node:test'
import {
  STATLAS_MAX_SCORE,
  STATLAS_NORTH_DURATION_MS,
  STATLAS_ROUNDS,
  latLonToVec3,
  northOfVec3,
  orbitStatlasCamera,
  replayStatlas,
  rotateVec3,
  statlasEditionNumber,
  statlasNorthRoll,
  unitVec3,
  vec3ToLatLon,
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

test('Statlas north-up preserves view center and restores upright north over 650ms', () => {
  assert.equal(STATLAS_NORTH_DURATION_MS, 650)
  const startFront = latLonToVec3(18, 15)
  const startUp = northOfVec3(startFront)
  assert.ok(Math.abs(statlasNorthRoll(startFront, startUp)) < 1e-6)

  // Orbit diagonally away from (18, 15) across multiple drags so both center and heading shift.
  let cam = orbitStatlasCamera(startFront, startUp, 0.7, 0.5)
  cam = orbitStatlasCamera(cam.front, cam.up, -0.4, 0.3)
  const movedCenter = vec3ToLatLon(cam.front)
  assert.ok(Math.hypot(movedCenter.lat - 18, movedCenter.lon - 15) > 5)

  const roll = statlasNorthRoll(cam.front, cam.up)
  assert.ok(Math.abs(roll) > 0.01)

  // Halfway and final heading animation keep the viewed center fixed while reducing roll to zero.
  const midUp = unitVec3(rotateVec3(cam.up, cam.front, roll * 0.5))
  assert.ok(Math.abs(statlasNorthRoll(cam.front, midUp)) < Math.abs(roll))
  const finalUp = unitVec3(rotateVec3(cam.up, cam.front, roll))
  assert.ok(Math.abs(statlasNorthRoll(cam.front, finalUp)) < 1e-6)
  assert.deepEqual(vec3ToLatLon(cam.front), movedCenter)
})
