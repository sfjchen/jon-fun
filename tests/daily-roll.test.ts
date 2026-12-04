/** Checks exact-date sheet loading, matching, timer/streak/Whiteout replay and rarity on Daily Roll. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  compileDailyRollCategory,
  dailyRollAnswerPct,
  dailyRollFirstNote,
  dailyRollFirsts,
  dailyRollFlake,
  dailyRollRarestOfDay,
  dailyRollRunKey,
  dailyRollShareText,
  dailyRollSnowball,
  dailyRollStartsAt,
  dailyRollWithRun,
  isDailyRollRare,
  matchDailyRollGuess,
  normalizeDailyRoll,
  replayDailyRoll,
} from '../src/lib/daily-roll'
import { dailyRollForDay } from '../src/lib/daily/daily-roll'
import { VERIFIERS } from '../src/lib/daily/verify'
import { dailyRollEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/daily-roll-synthetic.json'
import real from './fixtures/publisher/daily-roll-2026-11-29.json'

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

test('Daily Roll auto-accepts only unclaimed exact names and aliases in closed lists', () => {
  // The page's autoCheck reads exact before calling submit.
  const compiled = compileDailyRollCategory(puzzle.category)
  assert.equal(matchDailyRollGuess(compiled, 'Red Planet', new Set(), true), 3)
  assert.equal(matchDailyRollGuess(compiled, 'Red Planet', new Set([3]), true), -1)
  assert.equal(matchDailyRollGuess(compiled, 'satrun', new Set(), true), -1)
  assert.equal(matchDailyRollGuess(compiled, 'jupiters', new Set(), true), -1)
  const numeric = compileDailyRollCategory({ ...puzzle.category, numeric: true })
  assert.equal(matchDailyRollGuess(numeric, '42', new Set(), true), -1)
})

test('Daily Roll delays the active clock for the daily reveal and archive countdown', () => {
  assert.equal(dailyRollStartsAt(1000, true), 5700)
  assert.equal(dailyRollStartsAt(1000, false), 4000)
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
      `Daily Roll #99 · Planets\n❄️ 6/6 named · 470 pts\n🟦🟦🟦🟦🟦🟦🟦🟦🟦🟦\n🌨️ WHITEOUT · every answer, +380 time bonus\n⛄ 16,051 miles tall (taller than Earth)\n✨ 1 rare pick\n2000-01-01 · sfjc.dev/games/daily-roll`,
    )
    // With live counts the publisher names the rarest answer and its share of players.
    const live = { players: 20, counts: { Earth: 18, Mercury: 1, Saturn: 2 } }
    assert.match(
      dailyRollShareText(
        { date: synthetic.sourceDate, editionId: synthetic.editionId, category: puzzle.category },
        replay,
        live,
      ),
      /✨ 5 rare picks · Rarest Flake: named by under 1% of players\n2000-01-01/,
    )

    // First finds follow the publisher's script: names no other player had, once 10 others have played, and a first
    // find is always the Rarest Flake, captioned as on its result card.
    const before = { players: 12, counts: { Earth: 11, Mars: 9, Venus: 4, Saturn: 3 } }
    const firsts = dailyRollFirsts(replay.foundNames, before)
    assert.deepEqual(firsts, ['Mercury', 'Jupiter'])
    assert.deepEqual(dailyRollFirsts(replay.foundNames, { ...before, players: 9 }), [])
    assert.equal(dailyRollFirstNote(firsts), '🏅 You were the first to find Mercury and Jupiter today.')
    const after = dailyRollWithRun(before, replay.foundNames)
    assert.equal(after?.players, 13)
    assert.equal(after?.counts.Mercury, 1)
    assert.deepEqual(dailyRollFlake(puzzle.category, replay.foundNames, replay.foundNames, after, firsts), {
      name: 'Mercury',
      note: '🏅 You were the first to find it today',
      gold: false,
    })
    assert.equal(
      dailyRollFlake(puzzle.category, replay.foundNames, replay.foundNames, after, [])?.note,
      '8% of players named this one',
    )
    assert.match(
      dailyRollShareText(
        { date: synthetic.sourceDate, editionId: synthetic.editionId, category: puzzle.category },
        replay,
        after,
        firsts.length,
      ),
      /🏅 First to find 2 answers\n✨/,
    )
  }
})

test('Daily Roll replays a real captured sheet (#35, 2026-11-29) as the publisher script does', () => {
  // Checked against the inline script of https://playdailyroll.com/ (match/matchOne, submit, the loop's momentum
  // drain, diam/fmtHeight/sizeLabel). The expected numbers come from running that script's own functions in node
  // vm on these moves, 16 answers with typos, a plural, "the", a 13.5 s stall and a 6.2 s stall.
  const sheet = dailyRollEdition.parse(real.payload)
  const moves = [
    ['mountains', 1.2],
    ['Valley', 0.8],
    ['the lake', 2],
    ['ocean', 1],
    ['Canyon', 1],
    ['island', 1.5],
    ['desert', 2],
    ['beach', 13.5],
    ['cliff', 1],
    ['glacier', 1],
    ['volcano', 1],
    ['Plateau', 1],
    ['bay', 2],
    ['delta', 0.7],
    ['fjord', 1],
    ['waterfal', 6.2],
  ].map(([guess, dtS]) => ({ guess: guess as string, dtS: dtS as number }))
  const res = replayDailyRoll(sheet, moves)
  assert.equal(typeof res, 'object')
  if (typeof res === 'string') return
  assert.equal(res.score, 290)
  assert.equal(res.n, 16)
  assert.equal(res.maxMult, 3)
  assert.ok(Math.abs(res.remainingTimeS - 28.1) < 1e-9)
  assert.equal(res.whiteoutBonus, 0)
  assert.deepEqual(res.foundNames.slice(0, 4), ['Mountain', 'Valley', 'Lake', 'Ocean'])
  assert.equal(res.foundNames.at(-1), 'Waterfall')
  // 16 answers on a list with moonAt 50: the publisher shows 53 ft, past a T. rex.
  assert.deepEqual(dailyRollSnowball(sheet.category, 16), { height: '53 ft', tall: 'taller than a T. rex' })
  assert.equal(replayDailyRoll(sheet, [{ guess: 'Mountain', dtS: 30 }]), 'Daily Roll move occurred after time expired')
  // An open list shows no total or bar in the share text.
  assert.match(
    dailyRollShareText({ date: real.sourceDate, editionId: real.editionId, category: sheet.category }, res),
    /^Daily Roll #35 · Landforms & Water\n❄️ 16 named · 290 pts\n⛄ 53 ft tall \(taller than a T\. rex\)\n/,
  )
})
