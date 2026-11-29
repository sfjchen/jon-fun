/** Checks exact-date Travle loading, 0-1 BFS replay, marks, verifier and share formatting. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { travleForDay } from '../src/lib/daily/travle'
import { VERIFIERS } from '../src/lib/daily/verify'

const travleVerifier = VERIFIERS.travle
import { travleEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import {
  replayTravle,
  travleCountryName,
  travleMaxGuesses,
  travleMinGuesses,
  travleRunKey,
  travleShareText,
  travleValidCodes,
} from '../src/lib/travle'
import synthetic from './fixtures/publisher/travle-synthetic.json'

const parsed = travleEdition.parse(synthetic.payload)

test('Travle computes min/max guesses, valid country lists and names', () => {
  assert.equal(travleCountryName('LIE'), 'Liechtenstein')
  assert.equal(travleCountryName('PRX'), 'Portugal')
  assert.equal(travleMinGuesses(parsed.distance), 3)
  assert.equal(travleMaxGuesses(parsed.distance), 8)
  const valid = travleValidCodes(parsed)
  assert.ok(valid.includes('CHE'))
  assert.ok(!valid.includes('ABB'))
  assert.ok(!valid.includes('LIE'))
  assert.ok(!valid.includes('PRX'))
})

test('Travle replays optimal, extra-guess and lost routes and rejects invalid runs', () => {
  const optimal = replayTravle(parsed, ['CHE', 'FXX', 'ESP'])
  assert.ok(typeof optimal !== 'string')
  assert.equal(optimal.score, 6)
  assert.equal(optimal.solved, true)
  assert.equal(optimal.extra, 0)
  assert.deepEqual(
    optimal.attempts.map((a) => a.mark),
    ['green', 'green', 'green'],
  )

  const detour = replayTravle(parsed, ['BRA', 'DEU', 'CHE', 'FXX', 'ESP'])
  assert.ok(typeof detour !== 'string')
  assert.equal(detour.score, 4)
  assert.equal(detour.extra, 2)
  assert.deepEqual(
    detour.attempts.map((a) => a.mark),
    ['red', 'red', 'green', 'green', 'green'],
  )

  const loss = replayTravle(parsed, ['AUT', 'ITA', 'DEU', 'POL', 'UKR', 'ROU', 'BGR', 'BRA'])
  assert.ok(typeof loss !== 'string')
  assert.equal(loss.score, 0)
  assert.equal(loss.solved, false)

  assert.match(String(replayTravle(parsed, [])), /1 to 8/)
  assert.match(String(replayTravle(parsed, ['LIE'])), /Unknown/)
  assert.match(String(replayTravle(parsed, ['CHE', 'CHE'])), /Duplicate/)
  assert.match(String(replayTravle(parsed, ['CHE', 'FXX'])), /unfinished/)
  assert.match(String(replayTravle(parsed, ['CHE', 'FXX', 'ESP', 'ITA'])), /after solving/)
})

test('Travle refuses malformed routes and verifier checks only the requested sheet', async (t) => {
  const bad = structuredClone(synthetic)
  bad.payload.distance = 1
  assert.throws(() => validatePublisherEdition('travle', synthetic.sourceDate, bad))

  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const moves = travleVerifier.moves.parse(['CHE', 'FXX', 'ESP'])
  assert.deepEqual(await travleVerifier.check(synthetic.sourceDate, moves as never, {}), {
    score: 6,
    stats: {
      n: 3,
      max: 8,
      solved: true,
      sourceDate: synthetic.sourceDate,
      puzzleId: String(synthetic.editionId),
    },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/travle/' + synthetic.sourceDate + '.json',
  )
  const loaded = await travleForDay(synthetic.sourceDate)
  assert.equal(loaded.startName, 'Liechtenstein')
  assert.equal(loaded.targetName, 'Portugal')
  assert.equal(loaded.maxGuesses, 8)

  await assert.rejects(travleForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(travleForDay('2000-01-02'), /not released yet/)
})

test('Travle helpers format keys and share text', () => {
  assert.equal(travleRunKey('2026-11-28'), 'travle:v1:2026-11-28:2026-11-28')
  assert.equal(
    travleShareText({ ...parsed, editionId: synthetic.editionId }, ['BRA', 'CHE', 'FXX', 'ESP']),
    '#travle #1 +1\n🟥✅✅✅\nsfjc.dev/games/travle',
  )
})
