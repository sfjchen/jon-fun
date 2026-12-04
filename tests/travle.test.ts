/**
 * Checks exact-date Travle loading, route replay, marks, guess limits, verifier and share formatting. The real-edition
 * tests were checked against the publisher's own script, https://travle.earth/_app/immutable/chunks/DeeQRfRl.js
 * (graph class `Fn` with `dijkstras`/`minimumGuessesToJoin`, game rules `is.makeGuess`/`possibleGuesses`/`shareText`,
 * marks `Te`) and its data file https://travle.earth/data/countries/adjacency.json. Expected values below come from
 * running that script in node on the captured 2026-11-29 edition.
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { travleForDay } from '../src/lib/daily/travle'
import { formatGameScore } from '../src/lib/results'
import { VERIFIERS } from '../src/lib/daily/verify'

const travleVerifier = VERIFIERS.travle
import { travleEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import {
  matchingTravleCountries,
  normalizeTravleName,
  replayTravle,
  resolveTravleCountry,
  travleCountryName,
  travleMaxGuesses,
  travleMinGuesses,
  travleProgress,
  travleRunKey,
  travleShareText,
  travleValidCodes,
} from '../src/lib/travle'
import realEdition from './fixtures/publisher/travle-2026-11-29.json'
import synthetic from './fixtures/publisher/travle-synthetic.json'

const real = travleEdition.parse(realEdition.payload)
const marks = (guesses: string[]) => travleProgress(real, guesses)

test('Travle limits follow the publisher guess table and guessable regions include islands', () => {
  assert.equal(travleCountryName('LIE'), 'Liechtenstein')
  assert.equal(travleCountryName('PRX'), 'Portugal')
  // possibleGuesses('default'): k+4 up to 3, k+5 up to 6, k+6 up to 9, k+7 up to 12, k+8 beyond (k = distance - 1)
  const limits = [2, 4, 5, 7, 8, 10, 11, 13, 14, 20].map((d) => travleMaxGuesses(d) - travleMinGuesses(d))
  assert.deepEqual(limits, [4, 4, 5, 5, 6, 6, 7, 7, 8, 8])
  assert.equal(travleMaxGuesses(real.distance), 11)
  const valid = travleValidCodes(real)
  assert.equal(valid.length, 250)
  assert.ok(valid.includes('JPN') && valid.includes('AUS'))
  for (const out of ['ABB', 'AAA', 'PER', 'MEX']) assert.ok(!valid.includes(out))
  assert.ok(!travleValidCodes({ ...real, avoid: ['COL'] }).includes('COL'))
})

test('Travle marks and scores match the publisher on the captured 2026-11-29 edition', () => {
  const optimal = marks(['COL', 'PAN', 'CRI', 'NIC', 'HND', 'GTM'])
  assert.ok(typeof optimal !== 'string')
  assert.equal(
    optimal.attempts.map((a) => ({ perfect: '✅', near: '🟩', good: '🟧', poor: '🟥' })[a.mark]).join(''),
    '✅✅✅✅✅✅',
  )
  assert.deepEqual([optimal.score, optimal.extra, optimal.solved, optimal.perfect], [9, 0, true, true])

  const detour = marks(['BRA', 'COL', 'PAN', 'BOL', 'CRI', 'NIC', 'HND', 'GTM'])
  assert.ok(typeof detour !== 'string')
  assert.deepEqual(
    detour.attempts.map((a) => a.mark),
    ['good', 'perfect', 'perfect', 'good', 'perfect', 'perfect', 'perfect', 'perfect'],
  )
  assert.deepEqual([detour.score, detour.extra], [7, 2])

  const loose = marks(['PAN', 'CRI', 'COL', 'NIC', 'GTM', 'HND'])
  assert.ok(typeof loose !== 'string')
  assert.deepEqual(
    loose.attempts.map((a) => a.mark),
    ['near', 'near', 'perfect', 'perfect', 'near', 'perfect'],
  )
  assert.deepEqual([loose.extra, loose.perfect], [0, false])

  const lost = ['ECU', 'BRA', 'ARG', 'URY', 'PRY', 'BOL', 'CHL', 'VEN', 'GUY', 'SUR', 'USA']
  const loss = replayTravle(real, lost)
  assert.ok(typeof loss !== 'string')
  assert.deepEqual([loss.score, loss.solved], [0, false])
  assert.ok(loss.attempts.every((a) => a.mark === 'good'))
  assert.match(String(replayTravle(real, lost.slice(0, 10))), /unfinished/)
  assert.match(String(replayTravle(real, [...lost, 'CAN'])), /1 to 11/)
})

test('Travle ranks wins with 5 through 8 extra guesses separately', () => {
  // The publisher reports extra_guesses, including routes that take more than five extra guesses.
  const route = ['COL', 'PAN', 'CRI', 'NIC', 'HND', 'GTM', 'BLZ', 'USA', 'CAN', 'CHN', 'DEU', 'FXX', 'ESP']
  const pieces = [real.start, ...route, real.target].map((code) => `${code}#1`)
  const adjacency = Object.fromEntries(
    pieces.map((node, i) => [node, [pieces[i - 1], pieces[i + 1]].filter((n) => n !== undefined)]),
  )
  const extended = { ...real, distance: route.length + 1, adjacency }
  const detours = ['ECU', 'BRA', 'ARG', 'URY', 'PRY', 'BOL', 'CHL', 'VEN']
  for (const extra of [5, 6, 7, 8]) {
    const run = replayTravle(extended, [...detours.slice(0, extra), ...route])
    assert.ok(typeof run !== 'string')
    assert.equal(run.extra, extra)
    assert.equal(run.score, 9 - extra)
    assert.equal(formatGameScore('travle', run.score), `+${extra}`)
  }
})

test('Travle rejects invalid runs and drops avoided countries from the graph', () => {
  assert.match(String(replayTravle(real, [])), /1 to 11/)
  assert.match(String(replayTravle(real, ['ABB'])), /Unknown/)
  assert.match(String(replayTravle(real, ['PER'])), /Unknown/)
  assert.match(String(replayTravle(real, ['COL', 'COL'])), /Duplicate/)
  assert.match(String(replayTravle(real, ['COL', 'PAN', 'CRI', 'NIC', 'HND', 'GTM', 'BRA'])), /after solving/)
  assert.match(String(replayTravle(real, ['COL'])), /unfinished/)
  // An avoided country is not a guessable region.
  assert.match(String(replayTravle({ ...real, avoid: ['COL'] }, ['COL'])), /Unknown/)
})

test('Travle refuses malformed routes and verifier checks only the requested sheet', async (t) => {
  const bad = structuredClone(synthetic)
  bad.payload.distance = 1
  assert.throws(() => validatePublisherEdition('travle', synthetic.sourceDate, bad))

  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const moves = travleVerifier.moves.parse(['CHE', 'FXX', 'ESP'])
  assert.deepEqual(await travleVerifier.check(synthetic.sourceDate, moves as never, {}), {
    score: 9,
    stats: {
      n: 3,
      max: 7,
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
  assert.equal(loaded.maxGuesses, 7)

  await assert.rejects(travleForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(travleForDay('2000-01-02'), /not released yet/)
})

test('Travle helpers format keys and the publisher share text', () => {
  assert.equal(travleRunKey('2026-11-28'), 'travle:v1:2026-11-28:2026-11-28')
  const route = { ...real, editionId: realEdition.editionId }
  const share = (g: string[]) => travleShareText(route, g)
  assert.equal(
    share(['COL', 'PAN', 'CRI', 'NIC', 'HND', 'GTM']),
    '#travle #1446 +0 (Perfect)\n✅✅✅✅✅✅\nsfjc.dev/games/travle',
  )
  assert.equal(
    share(['BRA', 'COL', 'PAN', 'BOL', 'CRI', 'NIC', 'HND', 'GTM']),
    '#travle #1446 +2\n🟧✅✅🟧✅✅✅✅\nsfjc.dev/games/travle',
  )
  assert.equal(
    share(['PAN', 'CRI', 'COL', 'NIC', 'GTM', 'HND']),
    '#travle #1446 +0\n🟩🟩✅✅🟩✅\nsfjc.dev/games/travle',
  )
  assert.equal(
    share(['ECU', 'BRA', 'ARG', 'URY', 'PRY', 'BOL', 'CHL', 'VEN', 'GUY', 'SUR', 'USA']),
    '#travle #1446 (6 away)\n🟧🟧🟧🟧🟧🟧🟧🟧🟧🟧🟧\nsfjc.dev/games/travle',
  )
  assert.equal(share(['COL']), '')
  // The publisher's hint count takes the place of (Perfect).
  assert.equal(
    travleShareText(route, ['COL', 'PAN', 'CRI', 'NIC', 'HND', 'GTM'], 1),
    '#travle #1446 +0 (1 hint)\n✅✅✅✅✅✅\nsfjc.dev/games/travle',
  )
  assert.match(
    travleShareText(route, ['BRA', 'COL', 'PAN', 'BOL', 'CRI', 'NIC', 'HND', 'GTM'], 3),
    /^#travle #1446 \+2 \(3 hints\)\n/,
  )
})

test('Travle accepts translated country names and matches without accents', () => {
  assert.equal(normalizeTravleName("Côte d'Ivoire"), 'cotedivoire')
  assert.equal(resolveTravleCountry('panama'), 'PAN')
  assert.equal(resolveTravleCountry('Panamá'), 'PAN')
  assert.equal(resolveTravleCountry('Kolumbien'), 'COL')
  assert.equal(resolveTravleCountry('cote divoire'), 'CIV')
  assert.equal(resolveTravleCountry('Deutschland'), 'DEU')
  assert.equal(resolveTravleCountry('日本'), 'JPN')
  // Continents remain unguessable even by translated name.
  assert.equal(resolveTravleCountry('Antártida'), 'ATA')
  assert.equal(resolveTravleCountry('Antarctica', new Set(['PER'])), null)

  const list = travleValidCodes(real).map((code) => ({ code, name: travleCountryName(code) }))
  const hits = matchingTravleCountries(list, 'alemania', new Set())
  assert.ok(hits.some((c) => c.code === 'DEU'))

  const translatedRun = replayTravle(real, ['Kolumbien', 'panama', 'Costa Rica', 'Nicaragua', 'Honduras', 'Guatemala'])
  assert.ok(typeof translatedRun !== 'string')
  assert.equal(translatedRun.score, 9)
  assert.deepEqual(
    translatedRun.attempts.map((a) => a.code),
    ['COL', 'PAN', 'CRI', 'NIC', 'HND', 'GTM'],
  )
})
