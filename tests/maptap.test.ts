/** Checks exact-date MapTap loading, readOrder sorting, Haversine scoring, verifier and share text. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { maptapForDay } from '../src/lib/daily/maptap'
import { VERIFIERS } from '../src/lib/daily/verify'

const maptapVerifier = VERIFIERS.maptap
import {
  maptapDistanceKm,
  maptapOrderedCities,
  maptapRoundScore,
  maptapRunKey,
  maptapShareText,
  replayMapTap,
} from '../src/lib/maptap'
import { maptapEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/maptap-synthetic.json'

const parsed = maptapEdition.parse(synthetic.payload)
const ordered = maptapOrderedCities(parsed)
const exactTaps = ordered.map((city) => ({ lat: city.lat, lng: city.lng }))

test('MapTap computes Haversine distance and exponential-decay round scores', () => {
  assert.equal(maptapDistanceKm(51.5072, -0.1276, 51.5072, -0.1276), 0)
  const londonToParis = maptapDistanceKm(51.5072, -0.1276, 48.8566, 2.3522)
  assert.ok(londonToParis > 330 && londonToParis < 355)
  assert.equal(maptapRoundScore(0).score, 100)
  assert.equal(maptapRoundScore(16500).score, 1)
  assert.equal(maptapRoundScore(17000).score, 0)
  assert.equal(maptapRoundScore(1000).score, Math.round(100 * Math.exp(-(1000 / 16250) * 3.5)))
})

test('MapTap replays ordered rounds and rejects invalid tap counts or coordinates', () => {
  const perfect = replayMapTap(parsed, exactTaps)
  assert.ok(typeof perfect !== 'string')
  assert.equal(perfect.score, 1000)
  assert.equal(perfect.rounds[0]!.id, '2000-01-01-first')

  const mixed = replayMapTap(parsed, [{ lat: 48.8566, lng: 2.3522 }, ...exactTaps.slice(1)])
  assert.ok(typeof mixed !== 'string')
  assert.ok(mixed.score > 900 && mixed.score < 1000)
  // Round 3 counts double and rounds 4 and 5 triple, as on maptap.gg.
  const lateMiss = replayMapTap(parsed, [
    ...exactTaps.slice(0, 4),
    { lat: -exactTaps[4]!.lat, lng: exactTaps[4]!.lng > 0 ? exactTaps[4]!.lng - 180 : exactTaps[4]!.lng + 180 },
  ])
  assert.ok(typeof lateMiss !== 'string')
  assert.equal(lateMiss.score, 700 + 3 * lateMiss.rounds[4]!.score)

  assert.match(String(replayMapTap(parsed, exactTaps.slice(0, 4))), /five taps/)
  assert.match(String(replayMapTap(parsed, [{ lat: 95, lng: 0 }, ...exactTaps.slice(1)])), /valid latitude/)
})

test('MapTap refuses incomplete readOrder and verifier checks only the requested sheet', async (t) => {
  const bad = structuredClone(synthetic)
  bad.payload.readOrder[1] = bad.payload.readOrder[0]!
  assert.throws(() => validatePublisherEdition('maptap', synthetic.sourceDate, bad))

  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  assert.equal(maptapVerifier.moves.safeParse(exactTaps.slice(1)).success, false)
  const moves = maptapVerifier.moves.parse(exactTaps)
  assert.deepEqual(await maptapVerifier.check(synthetic.sourceDate, moves as never, {}), {
    score: 1000,
    stats: {
      n: 5,
      max: 1000,
      solved: true,
      sourceDate: synthetic.sourceDate,
      puzzleId: String(synthetic.editionId),
    },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/maptap/' + synthetic.sourceDate + '.json',
  )
  const loaded = await maptapForDay(synthetic.sourceDate)
  assert.deepEqual(
    loaded.cities.map((c) => c.id),
    synthetic.payload.readOrder,
  )
  assert.equal(loaded.cities[0]!.showTriviaPicture, 'https://maptap.gg/assets/January1/london.jpeg')

  await assert.rejects(maptapForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(maptapForDay('2000-01-02'), /not released yet/)
})

test('MapTap helpers format keys and share text', () => {
  assert.equal(maptapRunKey('2026-11-28'), 'maptap:v1:2026-11-28:2026-11-28')
  assert.equal(
    maptapShareText({ ...parsed, date: synthetic.sourceDate, editionId: synthetic.editionId }, exactTaps),
    'MapTap #1 · 2000-01-01\n🎯🎯🎯🎯🎯\n1000/1000 · sfjc.dev/games/maptap',
  )
})
