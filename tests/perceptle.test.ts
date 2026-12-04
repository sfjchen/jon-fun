/** Checks exact-date sheet loading, Gaussian scoring, Friday sigmas and grades on Perceptle. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  perceptleCountGuess,
  perceptleGrade,
  perceptlePuzzleNumber,
  perceptleRunKey,
  perceptleShareText,
  perceptleVariant,
  replayPerceptle,
  scorePerceptleEvent,
} from '../src/lib/perceptle'
import { perceptleForDay } from '../src/lib/daily/perceptle'
import { VERIFIERS } from '../src/lib/daily/verify'
import { perceptleEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/perceptle-synthetic.json'
import real from './fixtures/publisher/perceptle-2026-11-29.json'
import {
  angleError,
  countError,
  perceptleStimuli,
  splitError,
  tempoError,
  trackError,
} from '../src/lib/perceptle-stimuli'

const puzzle = perceptleEdition.parse(synthetic.payload)

test('Perceptle Count limits the text to three characters before parsing it', () => {
  assert.equal(perceptleCountGuess('1000'), 100)
  assert.equal(perceptleCountGuess('1e2'), 1)
  assert.equal(perceptleCountGuess(' 0 '), 0)
  assert.equal(perceptleCountGuess('-1'), null)
  assert.equal(perceptleCountGuess(''), null)
})

test('Perceptle computes puzzle numbers, Friday mode, Gaussian scores and grades', () => {
  assert.equal(perceptlePuzzleNumber('2026-07-18'), 1)
  assert.equal(perceptlePuzzleNumber('2026-11-29'), 135)
  assert.equal(perceptleVariant('2026-07-24'), 'normal')
  assert.equal(perceptleVariant('2026-11-27'), 'friday')
  assert.equal(perceptleVariant('2026-11-29'), 'normal')

  assert.equal(scorePerceptleEvent('count', 0, 'normal'), 100)
  assert.equal(scorePerceptleEvent('count', 0.2, 'normal'), 61)
  assert.equal(scorePerceptleEvent('count', 0.2, 'friday'), 82)
  assert.equal(perceptleGrade(95), 'S')
  assert.equal(perceptleGrade(85), 'A')
  assert.equal(perceptleGrade(70), 'B')
  assert.equal(perceptleGrade(55), 'C')
  assert.equal(perceptleGrade(40), 'D')
  assert.equal(perceptleGrade(39), 'F')
})

test('Perceptle replays 5 event errors and rejects malformed inputs', () => {
  const perfect = replayPerceptle(puzzle, [0, 0, 0, 0, 0])
  assert.deepEqual(perfect, { total: 100, grade: 'S', scores: [100, 100, 100, 100, 100] })

  const mixed = replayPerceptle(puzzle, [0.2, 60, 8, 60, 0.05])
  assert.deepEqual(mixed, { total: 61, grade: 'C', scores: [61, 61, 61, 61, 61] })

  assert.match(String(replayPerceptle(puzzle, [0, 0])), /five event errors/)
  assert.match(String(replayPerceptle(puzzle, [0, -1, 0, 0, 0])), /non-negative/)
})

test('Perceptle loader and verifier validate and score only the requested archived sheet', async (t) => {
  assert.throws(() => validatePublisherEdition('perceptle', synthetic.sourceDate, { ...synthetic, payload: {} }))
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const parsed = VERIFIERS.perceptle.moves.parse([0, 0, 0, 0, 0])
  assert.deepEqual(await VERIFIERS.perceptle.check(synthetic.sourceDate, parsed as never, {}), {
    score: 100,
    stats: { n: 5, max: 100, solved: true, sourceDate: synthetic.sourceDate, puzzleId: String(synthetic.editionId) },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/perceptle/' + synthetic.sourceDate + '.json',
  )
  const loaded = await perceptleForDay(synthetic.sourceDate)
  assert.equal(loaded.seed, '2000-01-01')
  await assert.rejects(perceptleForDay('2000-01-02'), /different edition/)
})

test('Perceptle helpers format storage keys and share text', () => {
  assert.equal(perceptleRunKey('2026-11-29'), 'perceptle:v1:2026-11-29:2026-11-29')
  assert.equal(
    perceptleShareText(
      { editionId: synthetic.editionId, variant: 'normal', events: puzzle.events },
      [100, 90, 80, 70, 60],
    ),
    'Perceptle #135 - B (80)\n🔢 100  🎯 90  📐 80  🥁 70  ✂️ 60\nsfjc.dev/games/perceptle',
  )
})

test('Perceptle draws the real 2026-11-29 and a Friday sheet exactly as the publisher bundle does', () => {
  // Checked against the game bundle of perceptle.net (perceptle.growagardenonline.com/game/assets/game-*.js): the
  // expected numbers come from running its own generator (class me, _e, Ze, Ge, Mn, pn) and error helpers in node vm.
  const sheet = perceptleEdition.parse(real.payload)
  assert.equal(real.editionId, 135)
  assert.equal(sheet.variant, perceptleVariant(real.sourceDate))
  const st = perceptleStimuli(sheet.seed, sheet.variant)
  assert.equal(st.count.n, 71)
  assert.ok(Math.abs(st.count.dots[0]!.x - 498.4819993004203) < 1e-9)
  assert.ok(Math.abs(st.track.landingX - 475.97775165388373) < 1e-9)
  assert.equal(st.track.bounces, 0)
  assert.equal(st.angle.targetAngle, 266)
  assert.equal(st.tempo.bpm, 86)
  assert.deepEqual([st.split.label, st.split.fromLeft], ['3/7', true])
  assert.ok(Math.abs(st.split.targetX - 357.1428571428571) < 1e-9)

  const fri = perceptleStimuli('2026-11-27', 'friday')
  assert.deepEqual([fri.count.n, fri.track.bounces, fri.angle.targetAngle, fri.tempo.bpm], [85, 1, 657, 122])
  assert.ok(Math.abs(fri.count.vel[0]!.y - 34.960052147070364) < 1e-9)
  assert.deepEqual([fri.split.label, fri.split.fromLeft], ['9/7', false])
  assert.ok(Math.abs(fri.split.targetX - 148.57142857142857) < 1e-9)
})

test('Perceptle error measures follow the publisher: count share, pixels, degrees, line share and tempo drift', () => {
  assert.equal(countError(52, 50), 0.04)
  assert.ok(Math.abs(trackError(503.2, 480.5) - 22.7) < 1e-9)
  // Normal Angle takes the short way round, Friday counts the unwound turns.
  assert.equal(angleError(350, 5, false), 15)
  assert.equal(angleError(5, 350, false), 15)
  assert.equal(angleError(400, 427, true), 27)
  assert.ok(Math.abs(splitError(300, 332, 600) - 0.05333333333333334) < 1e-12)
  // Tempo: 6 scheduled beats 500 ms apart, 4 guided taps, 8 silent taps 30 ms late on average.
  const t = tempoError(
    [1000, 1500, 2000, 2500, 3000, 3500],
    [1010, 1490, 2030, 2480],
    [4050, 4510, 5040, 5520, 6070, 6490, 7030, 7550],
    500,
    1,
  )
  assert.equal(t.drift, 30)
  assert.ok(Math.abs(t.jitter - 23.84848003542364) < 1e-9)
  assert.ok(Math.abs(t.rawErr - 27.539392014169458) < 1e-9)
  // Scores stay whole numbers from 0 up for any error.
  for (const err of [0, 0.5, 3, 80, 1e9]) {
    const total = replayPerceptle(puzzle, [err, err, err, err, err])
    assert.ok(typeof total !== 'string' && Number.isInteger(total.total) && total.total >= 0 && total.total <= 100)
  }
})
