/** Checks exact-date sheet loading, Gaussian scoring, Friday sigmas and grades on Perceptle. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  perceptleGrade,
  perceptlePuzzleNumber,
  perceptleRunKey,
  perceptleShareText,
  perceptleVariant,
  replayPerceptle,
  scorePerceptleEvent,
} from '../src/lib/perceptle'
import { perceptleForDay } from '../src/lib/daily/perceptle'
import { perceptleVerifier } from '../src/lib/daily/verify'
import { perceptleEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/perceptle-synthetic.json'

const puzzle = perceptleEdition.parse(synthetic.payload)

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
  const parsed = perceptleVerifier.moves.parse([0, 0, 0, 0, 0])
  assert.deepEqual(await perceptleVerifier.check(synthetic.sourceDate, parsed as never, {}), {
    score: 100,
    stats: { n: 5, max: 100, solved: true, sourceDate: synthetic.sourceDate, puzzleId: String(synthetic.editionId) },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/perceptle/' +
      synthetic.sourceDate +
      '.json',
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
