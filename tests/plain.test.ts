/** Checks exact-date sheet loading, closeness formula, rounding, year/Golden/Finale rules and replay on Plain. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PLAIN_MAX_POINTS,
  parsePlainNumber,
  parsePlainRound,
  plainRoundAltitude,
  plainRunKey,
  plainShareText,
  replayPlain,
  scorePlainRound,
} from '../src/lib/plain'
import { plainForDay } from '../src/lib/daily/plain'
import { plainVerifier } from '../src/lib/daily/verify'
import { plainEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/plain-synthetic.json'

const puzzle = plainEdition.parse(synthetic.payload)

test('Plain parses numbers with commas, currency, percents and suffixes', () => {
  assert.equal(parsePlainNumber('7,600'), 7600)
  assert.equal(parsePlainNumber('$499'), 499)
  assert.equal(parsePlainNumber('77.7%'), 77.7)
  assert.equal(parsePlainNumber('2.5k'), 2500)
  assert.equal(parsePlainNumber('1.2 million'), 1200000)
  assert.equal(parsePlainNumber('325M paid memberships'), 325000000)
  assert.equal(parsePlainNumber('333 m'), 333)
  assert.equal(parsePlainNumber('not a number'), null)
})

test('Plain scores worked examples, year rules, Golden Round x2 and altitude sinking', () => {
  // Worked examples from playplain.app/how-to-play (target 6,200 m)
  assert.deepEqual(scorePlainRound(6200, 6190), { points: 125, base: 100, tier: 'Dialed', dialed: true })
  assert.deepEqual(scorePlainRound(6200, 5895), { points: 90, base: 90, tier: 'Close', dialed: false })
  assert.deepEqual(scorePlainRound(6200, 4806), { points: 60, base: 60, tier: 'Warm', dialed: false })
  assert.deepEqual(scorePlainRound(6200, 8849), { points: 49, base: 49, tier: 'Cold', dialed: false })
  assert.deepEqual(scorePlainRound(6200, 1345), { points: 5, base: 5, tier: 'Miss', dialed: false })
  assert.deepEqual(scorePlainRound(6200, null), { points: 0, base: 0, tier: 'Miss', dialed: false })

  // Year rule: only exact year is Dialed; up to 3 years off is Close
  assert.deepEqual(scorePlainRound(1886, 1886, { yearMode: true }), {
    points: 125,
    base: 100,
    tier: 'Dialed',
    dialed: true,
  })
  assert.deepEqual(scorePlainRound(1886, 1887, { yearMode: true }), {
    points: 100,
    base: 100,
    tier: 'Close',
    dialed: false,
  })

  // Golden Round doubles points including Dialed bonus (125 * 2 = 250)
  assert.deepEqual(scorePlainRound(499, 499, { golden: true }), {
    points: 250,
    base: 100,
    tier: 'Dialed',
    dialed: true,
  })

  // Altitude sinking: 3 free seconds, 4 m/s after (Denali 12s -> 1,250 - 36 = 1,214 m)
  assert.equal(plainRoundAltitude(125, 12), 1214)
  assert.equal(plainRoundAltitude(0, 30), -108)
})

test('Plain parses rounds and replays a full 7-round sheet including Finale candidates', () => {
  const parsed = puzzle.rounds.map((r, i) => parsePlainRound(r, i))
  assert.equal(parsed[0]!.yearMode, true)
  assert.equal(parsed[3]!.golden, true)
  assert.equal(parsed[6]!.finale, true)
  assert.equal(parsed[6]!.kind, 'target')
  assert.equal(parsed[6]!.candidates.length, 4)

  const perfect = replayPlain(puzzle, ['1886', 88, 333, '$499', '7.6k', '325M', 'Brazil'])
  assert.equal(typeof perfect, 'object')
  if (typeof perfect !== 'string') {
    assert.equal(perfect.score, PLAIN_MAX_POINTS)
    assert.equal(perfect.dialedCount, 7)
  }

  const mixed = replayPlain(puzzle, [1886, 88, 333, 499, 7600, 325000000, 'Spain'])
  assert.equal(typeof mixed, 'object')
  if (typeof mixed !== 'string') {
    // 6 * 125 + 125 (Golden) + 86 (Spain) = 961
    assert.equal(mixed.score, 961)
    assert.equal(mixed.rounds[6]!.points, 86)
  }

  assert.match(String(replayPlain(puzzle, [1886])), /seven round guesses/)
  assert.match(String(replayPlain(puzzle, [1886, 88, 333, 499, 7600, 325000000, 'Atlantis'])), /Invalid Plain guess/)
})

test('Plain loader and verifier validate and score only the requested archived sheet', async (t) => {
  assert.throws(() =>
    validatePublisherEdition('plain', synthetic.sourceDate, { ...synthetic, payload: { rounds: [] } }),
  )
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const guesses = ['1886', 88, 333, '$499', '7.6k', '325M', 'Brazil']
  const parsed = plainVerifier.moves.parse(guesses)
  assert.deepEqual(await plainVerifier.check(synthetic.sourceDate, parsed as never, {}), {
    score: PLAIN_MAX_POINTS,
    stats: {
      n: 7,
      max: PLAIN_MAX_POINTS,
      solved: true,
      sourceDate: synthetic.sourceDate,
      puzzleId: String(synthetic.editionId),
    },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/plain/' + synthetic.sourceDate + '.json',
  )
  const loaded = await plainForDay(synthetic.sourceDate)
  assert.equal(loaded.parsedRounds.length, 7)
  await assert.rejects(plainForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(plainForDay('2000-01-02'), /not released yet/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 500 }))
  await assert.rejects(plainForDay('2000-01-02'), /Could not load/)
})

test('Plain helpers format storage keys and share text', () => {
  assert.equal(plainRunKey('2026-11-28'), 'plain:v1:2026-11-28:2026-11-28')
  const replay = replayPlain(puzzle, [1886, 88, 333, 499, 7600, 325000000, 'Spain'])
  assert.equal(typeof replay, 'object')
  if (typeof replay !== 'string') {
    assert.equal(
      plainShareText({ date: synthetic.sourceDate, editionId: synthetic.editionId }, replay),
      'Plain #41 · 2000-01-01\n🟦🟦🟦🟦🟦🟦🟩\n961/1000 · sfjc.dev/games/plain',
    )
  }
})

test('Plain reads flight-time target rounds as minutes and scores them like the publisher', () => {
  const round = parsePlainRound(
    {
      prompt: 'Name a capital city about 14h 45m away from London by plane.',
      reveal:
        'Round 4·✈️ Flight Time from London\nName a capital city about 14h 45m away from London by plane.\nTarget14h 45m\n' +
        'Best answer\nPalikir\nDialed\n14h 40m·0.6% under·99 points\nAlso close\nDili\nDialed\n14h 38m·0.82% under·98 points\n' +
        'Majuro\nClose\n14h 57m·1.3% over·97 points\nSouth Tarawa\nClose\n15h 40m·6.2% over·89 points',
    },
    3,
  )
  assert.equal(round.target, 885)
  assert.deepEqual(
    round.candidates.map((c) => [c.name, c.value, scorePlainRound(round.target, c.value).base]),
    [
      ['Palikir', 880, 99],
      ['Dili', 878, 98],
      ['Majuro', 897, 97],
      ['South Tarawa', 940, 89],
    ],
  )
})
