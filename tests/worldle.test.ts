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
  normalizeWorldleCityName,
  replayWorldle,
  replayWorldleBonus,
  resolveWorldleCountry,
  worldleAngularDiff,
  worldleCapitalPinpointMaxGuesses,
  worldleCountry,
  worldleDirection,
  worldleDistance,
  worldleGdpBracket,
  worldleNeighboursMaxGuesses,
  worldleOrientationDistanceToleranceKm,
  worldleOrientationMaxDistanceKm,
  worldlePopulationBracket,
  worldleProximity,
  worldleRunKey,
  worldleShapeUrl,
  worldleShareText,
  worldleRotation,
  worldleSquares,
} from '../src/lib/worldle'
import realEdition from './fixtures/publisher/worldle-2026-11-29.json'
import synthetic from './fixtures/publisher/worldle-synthetic.json'

const parsed = worldleEdition.parse(synthetic.payload)

test('Worldle accepts exact published territory names and their translations', () => {
  // main.149697a5.js module 98017 resolves names from the public common/countries.json catalog.
  assert.equal(resolveWorldleCountry('  bELGIUM  ')?.code, 'BE')
  assert.equal(resolveWorldleCountry('  Malaisie  ')?.code, 'MY')
  assert.equal(resolveWorldleCountry('Belg'), undefined)
  assert.equal(resolveWorldleCountry('BE'), undefined)
})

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
  assert.equal(
    worldleShareText({ date: realEdition.sourceDate, countryCode: real.countryCode }, ['JP', 'IN', 'TH', 'MY'], {
      bonus: '🧭⭐',
      streak: 5,
      rotated: true,
    }),
    '#Worldle #1773 (29.11.2026) 4/6 (100%) 🌀\n🔥 Current Win Streak: 5 days\n🟩🟩🟩🟨⬛↙️\n🟩🟩🟩🟩⬛↘️\n🟩🟩🟩🟩🟨↘️\n🟩🟩🟩🟩🟩🎉\n🧭⭐\nsfjc.dev/games/worldle',
  )
  const lost = worldleShareText({ date: realEdition.sourceDate, countryCode: 'MY' }, [
    'JP',
    'AU',
    'IN',
    'TH',
    'ID',
    'SG',
  ])
  assert.match(lost, /^#Worldle #1773 \(29\.11\.2026\) X\/6 \(96%\)\n/)
  // Blind mode wins over rotation in the header, as in the publisher's share function.
  assert.match(
    worldleShareText({ date: realEdition.sourceDate, countryCode: 'MY' }, ['MY'], { hidden: true, rotated: true }),
    /^#Worldle #1773 \(29\.11\.2026\) 1\/6 \(100%\) 🙈\n/,
  )
  // seedrandom's alea('2026-11-29') first draw, as worldle.teuteuf.fr rotates that day's shape.
  assert.ok(Math.abs(worldleRotation('2026-11-29').angle - 197.844696091488) < 1e-9)
})

test('Worldle helpers format keys, shape URLs and share text', () => {
  assert.equal(worldleRunKey('2026-11-28'), 'worldle:v1:2026-11-28:2026-11-28')
  assert.equal(worldleShapeUrl('BE'), 'https://cdn-assets.teuteuf.fr/data/common/country-shapes/be.svg')
  const share = worldleShareText({ date: synthetic.sourceDate, countryCode: 'BE' }, ['FR', 'BE'])
  assert.match(share, /^#Worldle #-?\d+ \(01\.01\.2000\) 2\/6 \(100%\)\n/)
  assert.match(share, /🟩🟩🟩🟩🟩🎉\nsfjc\.dev\/games\/worldle$/)
  const shareBonus = worldleShareText({ date: synthetic.sourceDate, countryCode: 'BE' }, ['FR', 'BE'], {
    bonus: '🧭⭐',
  })
  assert.match(shareBonus, /🟩🟩🟩🟩🟩🎉\n🧭⭐\nsfjc\.dev\/games\/worldle$/)
})

test('Worldle bonus helpers match bundle limits, brackets and tolerances', () => {
  assert.equal(worldleNeighboursMaxGuesses(1), 5)
  assert.equal(worldleNeighboursMaxGuesses(4), 6)
  assert.equal(worldleCapitalPinpointMaxGuesses(2), 3)
  assert.equal(worldleOrientationDistanceToleranceKm(100), 25)
  assert.equal(worldleOrientationDistanceToleranceKm(317), 32)
  assert.equal(worldleOrientationMaxDistanceKm(317), 1400)
  assert.equal(worldleOrientationMaxDistanceKm(1500), 2900)
  assert.equal(worldleOrientationMaxDistanceKm(10000), 7000)
  assert.equal(worldleAngularDiff(350, 10), 20)
  assert.equal(normalizeWorldleCityName("N'Djamena (City)"), 'ndjamenacity')
  assert.equal(worldleGdpBracket(15_981), '$7.5K - $20K')
  assert.equal(worldleGdpBracket(95_000), '$90K+')
  assert.equal(worldlePopulationBracket(34_374_300).bracket, '25 - 35 million')
  assert.equal(worldlePopulationBracket(500).bracket, '100 - 2000')
})

test('Worldle bonus stages unlock after the preceding stage ends, even on a loss', () => {
  const real = worldleEdition.parse(realEdition.payload)
  const replay = (moves: Parameters<typeof replayWorldleBonus>[2]) =>
    replayWorldleBonus(real.bonus, real.countryCode, moves)
  assert.match(String(replay({ capital: { pins: ['right-412'] } })), /capital name/)
  assert.match(String(replay({ capital: { names: ['Not a city'] } })), /Unknown Worldle city/)
  assert.match(String(replay({ orientation: { distanceKm: 317 } })), /direction before distance/)
  assert.match(String(replay({ orientation: { directionAngle: 131, distanceKm: 1401 } })), /Invalid .* distance/)
  assert.match(String(replay({ trivia: { history: 'North Borneo' } })), /preceding .* trivia/)
  assert.match(String(replay({ landmark: { names: ['Langkawi Sky Bridge'] } })), /landmark image/)
  assert.match(String(replay({ gdp: { comparisonCode: 'SG' } })), /GDP bracket/)
  assert.match(String(replay({ populationCurrency: { currencyName: 'Ringgit' } })), /population question/)

  const lossThenWin = replay({
    capital: { names: ['Paris', 'Rome', 'Taipei'], pins: ['right-412', 'right-867'] },
    orientation: { directionAngle: 270, distanceKm: 317 },
  })
  assert.ok(typeof lossThenWin !== 'string')
  assert.equal(lossThenWin.emojis, '📍📏')
  assert.notEqual(typeof replay({ capital: { names: ['クアラルンプール'] } }), 'string')
})

test('Worldle replays all 12 bonus rounds on captured 2026-11-29 edition from raw moves', async (t) => {
  const real = worldleEdition.parse(realEdition.payload)
  const perfectBonus = {
    neighbours: ['BN', 'ID', 'TH', 'SG'],
    capital: { names: ['Kuala Lumpur'], pins: ['right-412', 'right-867'] },
    orientation: { directionAngle: 131, distanceKm: 317 },
    flag: ['MY'],
    trivia: { facts: 'antarcticTreaty', general: 'Nasi Lemak', history: 'North Borneo' },
    landmark: { imageCodes: [609], names: ['Langkawi Sky Bridge'] },
    emblem: ['MY'],
    spokenLanguages: {
      spoken: ['msa', 'cmn'],
      phrases: [
        { languageCode: 'msa', phrase: 'Nama saya' },
        { languageCode: 'cmn', phrase: '我叫' },
      ],
    },
    gdp: { brackets: ['$7.5K - $20K'], comparisonCode: 'SG' },
    populationCurrency: { populationBracket: '25 - 35 million', currencyName: 'Ringgit' },
    populousCities: [412, 413, 414, 1008],
    area: 'VN',
  }

  const replayed = replayWorldleBonus(real.bonus, real.countryCode, perfectBonus)
  assert.ok(typeof replayed !== 'string')
  assert.equal(replayed.passed, 18)
  assert.equal(replayed.emojis, '🧭⭐📍🗺️📏🚩🧠🗿📜🛡️🔤🗣️💰💸👫🪙🏙📐')

  // Boundary tolerances: direction <= 36 deg, distance <= max(25, round(0.1 * 317)) = 32 km, trivia >= 2/3.
  const edgePass = replayWorldleBonus(real.bonus, real.countryCode, {
    orientation: { directionAngle: 167, distanceKm: 349 },
    trivia: { facts: 'antarcticTreaty', general: 'Nasi Lemak', history: 'East Timor' },
  })
  assert.ok(typeof edgePass !== 'string')
  assert.equal(edgePass.rounds.orientationDirection, true)
  assert.equal(edgePass.rounds.orientationDistance, true)
  assert.equal(edgePass.rounds.trivia, true)
  assert.equal(edgePass.emojis, '🗺️📏🧠')

  const edgeFail = replayWorldleBonus(real.bonus, real.countryCode, {
    orientation: { directionAngle: 168, distanceKm: 350 },
    trivia: { facts: 'eurovision', general: 'Nasi Lemak', history: 'East Timor' },
  })
  assert.ok(typeof edgeFail !== 'string')
  assert.equal(edgeFail.rounds.orientationDirection, false)
  assert.equal(edgeFail.rounds.orientationDistance, false)
  assert.equal(edgeFail.rounds.trivia, false)
  assert.equal(edgeFail.emojis, '')

  // Rejects ineligible rounds, excluded microstates, duplicates, and over-limit guesses.
  assert.match(String(replayWorldleBonus(undefined, 'MY', { flag: ['MY'] })), /not eligible/)
  assert.match(String(replayWorldleBonus(real.bonus, 'VA', { capital: { names: ['Vatican'] } })), /not eligible/)
  assert.match(String(replayWorldleBonus(real.bonus, 'MY', { flag: ['MY', 'TH'] })), /after solving/)
  assert.match(String(replayWorldleBonus(real.bonus, 'MY', { neighbours: ['MY'] })), /target country/)
  assert.match(String(replayWorldleBonus(real.bonus, 'MY', { populousCities: [412, 412, 413, 414] })), /duplicate/)

  // Server verifier replays raw guesses + bonus moves and keeps integer board score.
  t.mock.method(globalThis, 'fetch', async () => Response.json(realEdition))
  const verified = await worldleVerifier.check(
    realEdition.sourceDate,
    worldleVerifier.moves.parse({ guesses: ['JP', 'IN', 'TH', 'MY'], bonus: perfectBonus }) as never,
    {},
  )
  assert.deepEqual(verified, {
    score: 3,
    stats: {
      n: 4,
      max: 6,
      solved: true,
      sourceDate: '2026-11-29',
      puzzleId: '2026-11-29',
      bonus: '🧭⭐📍🗺️📏🚩🧠🗿📜🛡️🔤🗣️💰💸👫🪙🏙📐',
      bonusPassed: 18,
    },
  })

  // Strict schema rejects client-supplied pass flags.
  assert.equal(
    worldleVerifier.moves.safeParse({
      guesses: ['MY'],
      bonus: { area: 'MY', correct: true },
    }).success,
    false,
  )
})
