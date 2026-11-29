/** Checks exact-date sheet loading, matching, timer/streak/Whiteout replay and rarity on Daily Roll. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  compileDailyRollCategory,
  dailyRollAnswerPct,
  dailyRollRarestOfDay,
  dailyRollRunKey,
  dailyRollShareText,
  isDailyRollRare,
  matchDailyRollGuess,
  normalizeDailyRoll,
  replayDailyRoll,
} from '../src/lib/daily-roll'
import { dailyRollForDay } from '../src/lib/daily/daily-roll'
import { VERIFIERS } from '../src/lib/daily/verify'
import { dailyRollEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/daily-roll-synthetic.json'

const puzzle = dailyRollEdition.parse(synthetic.payload)

test('Daily Roll normalizes guesses, matches aliases, plurals, substrings and typos', () => {
  assert.equal(normalizeDailyRoll('  The Earth & St. John  '), 'earthandstjohn')
  const compiled = compileDailyRollCategory(puzzle.category)
  const found = new Set<number>()
  assert.equal(matchDailyRollGuess(compiled, 'merc', found), 0)
  assert.equal(matchDailyRollGuess(compiled, 'the earth', found), 2)
  assert.equal(matchDailyRollGuess(compiled, 'red planet', found), 3)
  assert.equal(matchDailyRollGuess(compiled, 'jupiters', found), 4)
  assert.equal(matchDailyRollGuess(compiled, 'satrun', found), 5)
  assert.equal(matchDailyRollGuess(compiled, 'pluto', found), -1)
})

test('Daily Roll replays scoring, +7s bonus, streak multiplier, stall drain and Whiteout', () => {
  // 6 answers at 1s each:
  // #1..#3 at x1 = 30 pts, +7s at #3, mult -> x2 (time: 30 - 3 + 7 = 34)
  // #4..#6 at x2 = 60 pts, +7s at #6, mult -> x3 (time: 34 - 3 + 7 = 38)
  // Whiteout at #6: ceil(38) * 10 = 380 bonus -> total 470
  const whiteoutMoves = [
    { guess: 'Mercury', dtS: 1 },
    { guess: 'Venus', dtS: 1 },
    { guess: 'Earth', dtS: 1 },
    { guess: 'Mars', dtS: 1 },
    { guess: 'Jupiter', dtS: 1 },
    { guess: 'Saturn', dtS: 1 },
  ]
  const full = replayDailyRoll(puzzle, whiteoutMoves)
  assert.deepEqual(full, {
    score: 470,
    n: 6,
    maxMult: 3,
    remainingTimeS: 38,
    whiteoutBonus: 380,
    foundNames: ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn'],
  })

  // Stall drain: reach x2 after 3 answers (time=34), then wait 6s before #4 -> mult drops back to x1
  const stalled = replayDailyRoll(puzzle, [
    { guess: 'Mercury', dtS: 1 },
    { guess: 'Venus', dtS: 1 },
    { guess: 'Earth', dtS: 1 },
    { guess: 'Mars', dtS: 6 },
  ])
  assert.equal(typeof stalled, 'object')
  if (typeof stalled !== 'string') {
    assert.equal(stalled.score, 40)
    assert.equal(stalled.n, 4)
    assert.equal(stalled.maxMult, 2)
    assert.equal(stalled.whiteoutBonus, 0)
  }

  assert.match(String(replayDailyRoll(puzzle, [{ guess: 'Mercury', dtS: 30 }])), /expired/)
  assert.match(String(replayDailyRoll(puzzle, [{ guess: 'Pluto', dtS: 1 }])), /not on the Daily Roll list/)
  assert.match(
    String(
      replayDailyRoll(puzzle, [
        { guess: 'Mercury', dtS: 1 },
        { guess: 'merc', dtS: 1 },
      ]),
    ),
    /Duplicate/,
  )
  assert.match(String(replayDailyRoll(puzzle, [...whiteoutMoves, { guess: 'Mercury', dtS: 1 }])), /after Whiteout/)
})

test('Daily Roll computes estimated and live rarity tiers', () => {
  assert.equal(dailyRollAnswerPct(puzzle.category, 'Earth'), 80)
  assert.equal(dailyRollAnswerPct(puzzle.category, 'Mercury'), 10)
  assert.equal(dailyRollAnswerPct(puzzle.category, 'Saturn'), 25)
  assert.equal(isDailyRollRare(puzzle.category, 'Mercury'), true)
  assert.equal(isDailyRollRare(puzzle.category, 'Earth'), false)

  const live = { players: 20, counts: { Earth: 18, Mercury: 1, Saturn: 2 } }
  assert.equal(dailyRollAnswerPct(puzzle.category, 'Mercury', live), 5)
  assert.equal(isDailyRollRare(puzzle.category, 'Saturn', live), true)
  assert.equal(dailyRollRarestOfDay(['Earth', 'Mercury', 'Saturn'], live), 'Mercury')
  assert.equal(dailyRollRarestOfDay(['Earth', 'Mercury', 'Saturn'], { players: 5, counts: { Mercury: 1 } }), null)
})

test('Daily Roll loader and verifier validate and score only the requested archived sheet', async (t) => {
  assert.throws(() => validatePublisherEdition('daily-roll', synthetic.sourceDate, { ...synthetic, payload: {} }))
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const moves = [
    { guess: 'Mercury', dtS: 1 },
    { guess: 'Venus', dtS: 1 },
    { guess: 'Earth', dtS: 1 },
  ]
  const parsed = VERIFIERS['daily-roll'].moves.parse(moves)
  assert.deepEqual(await VERIFIERS['daily-roll'].check(synthetic.sourceDate, parsed as never, {}), {
    score: 30,
    stats: { n: 3, solved: false, sourceDate: synthetic.sourceDate, puzzleId: String(synthetic.editionId) },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/daily-roll/' + synthetic.sourceDate + '.json',
  )
  const loaded = await dailyRollForDay(synthetic.sourceDate)
  assert.equal(loaded.category.name, 'Synthetic Planets')
  await assert.rejects(dailyRollForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(dailyRollForDay('2000-01-02'), /not released yet/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 500 }))
  await assert.rejects(dailyRollForDay('2000-01-02'), /Could not load/)
})

test('Daily Roll helpers format storage keys and share text', () => {
  assert.equal(dailyRollRunKey('2026-11-29'), 'daily-roll:v1:2026-11-29:2026-11-29')
  const replay = replayDailyRoll(puzzle, [
    { guess: 'Mercury', dtS: 1 },
    { guess: 'Venus', dtS: 1 },
    { guess: 'Earth', dtS: 1 },
    { guess: 'Mars', dtS: 1 },
    { guess: 'Jupiter', dtS: 1 },
    { guess: 'Saturn', dtS: 1 },
  ])
  assert.equal(typeof replay, 'object')
  if (typeof replay !== 'string') {
    assert.equal(
      dailyRollShareText(
        { date: synthetic.sourceDate, editionId: synthetic.editionId, category: puzzle.category },
        replay,
      ),
      `Daily Roll #99 · Planets\n❄️ 6/6 named · 470 pts\n🟦🟦🟦🟦🟦🟦🟦🟦🟦🟦\n🌨️ WHITEOUT · every answer, +380 time bonus\n2000-01-01 · sfjc.dev/games/daily-roll`,
    )
  }
})
