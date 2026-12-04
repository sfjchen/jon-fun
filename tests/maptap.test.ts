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
import { maptapWithFloors } from '../src/lib/daily/maptap'
import { maptapEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import real from './fixtures/publisher/maptap-2026-11-28.json'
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

test('MapTap uses the dated scoring config for the displayed and verified rounds', async (t) => {
  // clickForGuess uses the active scoring config for both the floor and its cap.
  const scoring = { roundScoring: { countryFloor: 70, continentFloor: 50, scoreCap: 95 } }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ...synthetic, payload: { ...parsed, scoring } }))
  const sheet = await maptapForDay(synthetic.sourceDate)
  const taps = [{ lat: 55.95, lng: -3.19 }, ...exactTaps.slice(1)]
  const scoredTaps = await maptapWithFloors(sheet, taps)
  assert.equal(scoredTaps[0]!.floor, 70)
  const replay = replayMapTap(sheet, scoredTaps)
  assert.ok(typeof replay !== 'string')
  assert.equal(replay.rounds[0]!.score, 95)
  const verified = await maptapVerifier.check(synthetic.sourceDate, maptapVerifier.moves.parse(taps) as never, {})
  assert.equal(typeof verified === 'string' ? verified : verified.score, replay.score)

  const nearPerfectTaps = [{ lat: exactTaps[0]!.lat + 0.09, lng: exactTaps[0]!.lng }, ...exactTaps.slice(1)]
  const perfect = await maptapVerifier.check(synthetic.sourceDate, nearPerfectTaps as never, {})
  assert.deepEqual(typeof perfect === 'string' ? perfect : [perfect.score, perfect.stats.solved], [1000, true])
})

test('MapTap floors lift a round in the right country or continent, capped at 80', () => {
  // floor + base% of the rest: 25 + 0.5 * 75 and 10 + 0.5 * 90.
  assert.equal(maptapRoundScore(3218, 25).score, 63)
  assert.equal(maptapRoundScore(3218, 10).score, 55)
  assert.equal(maptapRoundScore(3218).score, 50)
  // The lift stops at 80, and a distance score above 80 is kept as it is.
  assert.equal(maptapRoundScore(1100, 25).score, 80)
  assert.equal(maptapRoundScore(300, 25).score, maptapRoundScore(300).score)
  assert.equal(maptapRoundScore(17000, 25).score, 25)
})

test('MapTap floors on the real 2026-11-28 edition match the publisher scripts', async () => {
  // Expected floors come from running maptap.gg's own geography.js and continent-progress.js on these taps
  // against Waterford, Herat, Delhi, Cajamarca and Havana (2026-11-29). The port matched them on 40,000 random points.
  const edition = maptapEdition.parse(real.payload)
  const sheet = { cities: maptapOrderedCities(edition) }
  const taps: [string, number, number, number[]][] = [
    ['Dublin', 53.35, -6.26, [25, 0, 0, 0, 0]],
    ['Mumbai', 19.07, 72.87, [0, 0, 25, 0, 0]],
    ['Kabul', 34.53, 69.17, [0, 25, 10, 0, 0]],
    ['Lima', -12.05, -77.04, [0, 0, 0, 25, 0]],
    ['Miami', 25.76, -80.19, [0, 0, 0, 0, 10]],
    ['mid-Atlantic', 30, -40, [0, 0, 0, 0, 0]],
    ['Vatican City', 41.9022, 12.4533, [10, 0, 0, 0, 0]],
  ]
  for (const [name, lat, lng, want] of taps) {
    const got = await maptapWithFloors(
      sheet,
      Array.from({ length: 5 }, () => ({ lat, lng, floor: 99 })),
    )
    assert.deepEqual(
      got.map((tap) => tap.floor),
      want,
      name,
    )
  }
  // A whole run from Mumbai: the server's floors replace whatever the browser sent, and only Delhi is lifted.
  const mumbai = Array.from({ length: 5 }, () => ({ lat: 19.07, lng: 72.87 }))
  const [run, bare] = [replayMapTap(edition, await maptapWithFloors(sheet, mumbai)), replayMapTap(edition, mumbai)]
  assert.ok(typeof run !== 'string' && typeof bare !== 'string')
  assert.deepEqual(
    run.rounds.map((round, i) => round.score - bare.rounds[i]!.score > 0),
    [false, false, true, false, false],
  )
  assert.equal(run.rounds[2]!.score, 80)
})
