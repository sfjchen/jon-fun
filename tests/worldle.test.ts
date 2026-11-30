/**
 * Checks exact-date Worldle loading, territory distance/direction, replay and share output. The real-edition test was
 * checked against the publisher's own script, https://worldle.teuteuf.fr/static/js/main.fe140e7f.js: its geolib
 * getDistance and getCompassDirection(getRhumbLineBearing, 45-degree buckets) calls in the guess handler, proximity
 * (module 31534 `i`, max distance 2e7), squares (`s`), arrows (`a`/`o`), the 6-guess limit and the share builder.
 * Expected values below come from running that bundle in node on the edition's own target.
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { VERIFIERS } from '../src/lib/daily/verify'

const worldleVerifier = VERIFIERS.worldle
import { worldleForDay } from '../src/lib/daily/worldle'
import { validatePublisherEdition, worldleEdition } from '../src/lib/publisher-editions/formats'
import {
  replayWorldle,
  worldleCountry,
  worldleDirection,
  worldleDistance,
  worldleProximity,
  worldleRunKey,
  worldleShapeUrl,
  worldleShareText,
  worldleSquares,
} from '../src/lib/worldle'
import realEdition from './fixtures/publisher/worldle-2026-11-29.json'
import synthetic from './fixtures/publisher/worldle-synthetic.json'

const parsed = worldleEdition.parse(synthetic.payload)

test('Worldle computes distance, direction, proximity and emoji squares', () => {
  const be = worldleCountry('BE')!
  const fr = worldleCountry('FR')!
  const jp = worldleCountry('JP')!
  assert.equal(be.name, 'Belgium')
  assert.equal(worldleDistance(be, be), 0)
  const frToBe = worldleDistance(fr, be)
  assert.ok(frToBe > 400_000 && frToBe < 600_000)
  assert.equal(worldleDirection(fr, be), 'N')
  assert.equal(worldleDirection(jp, be), 'W')
  assert.equal(worldleProximity(0), 100)
  assert.equal(worldleProximity(20_000_000), 0)
  assert.equal(worldleSquares(100), '🟩🟩🟩🟩🟩')
  assert.equal(worldleSquares(97), '🟩🟩🟩🟩🟨')
  assert.equal(worldleSquares(25), '🟩⬛⬛⬛⬛')
})

test('Worldle replays wins, losses and rejects invalid or unfinished runs', () => {
  const win1 = replayWorldle(parsed.countryCode, ['BE'])
  assert.ok(typeof win1 !== 'string')
  assert.equal(win1.score, 6)
  assert.equal(win1.solved, true)

  const win3 = replayWorldle(parsed.countryCode, ['FR', 'DE', 'BE'])
  assert.ok(typeof win3 !== 'string')
  assert.equal(win3.score, 4)
  assert.equal(win3.solved, true)

  const loss = replayWorldle(parsed.countryCode, ['FR', 'DE', 'ES', 'IT', 'PT', 'JP'])
  assert.ok(typeof loss !== 'string')
  assert.equal(loss.score, 0)
  assert.equal(loss.solved, false)

  assert.match(String(replayWorldle(parsed.countryCode, [])), /1 to 6/)
  assert.match(String(replayWorldle(parsed.countryCode, ['FR', 'FR'])), /Duplicate/)
  assert.match(String(replayWorldle(parsed.countryCode, ['ZZ'])), /Unknown/)
  assert.match(String(replayWorldle(parsed.countryCode, ['FR', 'DE'])), /unfinished/)
  assert.match(String(replayWorldle(parsed.countryCode, ['BE', 'FR'])), /after solving/)
})

test('Worldle refuses malformed country codes and verifier checks only the requested sheet', async (t) => {
  const bad = structuredClone(synthetic)
  bad.payload.countryCode = 'BEL'
  assert.throws(() => validatePublisherEdition('worldle', synthetic.sourceDate, bad))

  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  assert.equal(worldleVerifier.moves.safeParse(['BE', 'FR', 'DE', 'ES', 'IT', 'PT', 'JP']).success, false)
  const moves = worldleVerifier.moves.parse(['FR', 'DE', 'BE'])
  assert.deepEqual(await worldleVerifier.check(synthetic.sourceDate, moves as never, {}), {
    score: 4,
    stats: {
      n: 3,
      max: 6,
      solved: true,
      sourceDate: synthetic.sourceDate,
      puzzleId: synthetic.editionId,
    },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/worldle/' + synthetic.sourceDate + '.json',
  )
  const loaded = await worldleForDay(synthetic.sourceDate)
  assert.equal(loaded.countryCode, 'BE')
  assert.equal(loaded.countryName, 'Belgium')
  assert.equal(loaded.shapeUrl, worldleShapeUrl('BE'))

  await assert.rejects(worldleForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(worldleForDay('2000-01-02'), /not released yet/)
})

test('Worldle replays the captured 2026-11-29 edition like the publisher script', () => {
  const real = worldleEdition.parse(realEdition.payload)
  assert.equal(real.countryCode, 'MY')
  const run = replayWorldle(real.countryCode, ['JP', 'IN', 'TH', 'MY'])
  assert.ok(typeof run !== 'string')
  assert.deepEqual(
    run.attempts.map((a) => [a.code, a.distance, a.direction, a.proximity]),
    [
      ['JP', 4_662_449, 'SW', 76],
      ['IN', 3_746_347, 'SE', 81],
      ['TH', 1_587_357, 'SE', 92],
      ['MY', 0, 'N', 100],
    ],
  )
  assert.equal(run.score, 3)
  assert.equal(
    worldleShareText({ date: realEdition.sourceDate, countryCode: real.countryCode }, ['JP', 'IN', 'TH', 'MY']),
    '#Worldle #1773 (29.11.2026) 4/6 (100%)\n🟩🟩🟩🟨⬛↙️\n🟩🟩🟩🟩⬛↘️\n🟩🟩🟩🟩🟨↘️\n🟩🟩🟩🟩🟩🎉\nsfjc.dev/games/worldle',
  )
  const lost = worldleShareText({ date: realEdition.sourceDate, countryCode: 'MY' }, ['JP', 'AU', 'IN', 'TH', 'ID', 'SG'])
  assert.match(lost, /^#Worldle #1773 \(29\.11\.2026\) X\/6 \(96%\)\n/)
})

test('Worldle helpers format keys, shape URLs and share text', () => {
  assert.equal(worldleRunKey('2026-11-28'), 'worldle:v1:2026-11-28:2026-11-28')
  assert.equal(worldleShapeUrl('BE'), 'https://cdn-assets.teuteuf.fr/data/common/country-shapes/be.svg')
  const share = worldleShareText({ date: synthetic.sourceDate, countryCode: 'BE' }, ['FR', 'BE'])
  assert.match(share, /^#Worldle #-?\d+ \(01\.01\.2000\) 2\/6 \(100%\)\n/)
  assert.match(share, /🟩🟩🟩🟩🟩🎉\nsfjc\.dev\/games\/worldle$/)
})
