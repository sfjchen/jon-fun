/** Checks exact-date Crowdict loading, normalization, input limits, band/weight scoring, percentile, share text and verifier replay. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  crowdictBoardVersion,
  noillirkDailyStats,
  noillirkForDay,
  noillirkLeaderboard,
} from '../src/lib/daily/noillirk'
import { noillirkVerifier } from '../src/lib/daily/verify'
import {
  cleanNoillirkText,
  isValidNoillirkGuess,
  matchNoillirkAnswer,
  NOILLIRK_MAX_ANSWER_LENGTH,
  NOILLIRK_MAX_POINTS,
  NOILLIRK_ROUND_MS,
  noillirkAltitude,
  noillirkFormatAltitude,
  noillirkPeople,
  noillirkPercentile,
  noillirkRunKey,
  noillirkSharedScore,
  noillirkShareText,
  noillirkTitle,
  noillirkTopAnswers,
  noillirkTopPercent,
  noillirkZone,
  normalizeNoillirkAnswer,
  replayNoillirk,
  scoreNoillirkRound,
} from '../src/lib/noillirk'
import { crowdictEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import pastFixture from './fixtures/publisher/crowdict-2026-11-30.json'
import todayFixture from './fixtures/publisher/crowdict-2026-12-01.json'

const todayPuzzle = crowdictEdition.parse(todayFixture.payload)
const pastPuzzle = crowdictEdition.parse(pastFixture.payload)

test('Noillirk totals Classic Crowd share dots and rejects mismatched dates, modes and people counts', () => {
  const dots = '🟡🟠🟣🔵⚪⚫⚫⚫⚫⚫'
  const tabletop = `Crowdict #50 · 🧍13/100\r\n${dots}\r\nOwn Lane`
  const climb = `Crowdict #50 · 219m\nForest\n${dots}\nOwn Lane`
  assert.equal(noillirkSharedScore(tabletop, '2026-12-03'), 345)
  assert.equal(noillirkSharedScore(climb, '2026-12-03'), 345)
  assert.equal(noillirkSharedScore('Noillirk #50 · 🧍0/100\n⚫⚫⚫⚫⚫⚫⚫⚫⚫⚫\nFree Thinker', '2026-12-03'), 0)
  assert.equal(noillirkSharedScore(tabletop, '2026-12-02'), null)
  assert.equal(noillirkSharedScore(tabletop.replace('13/100', '99/100'), '2026-12-03'), null)
  assert.equal(noillirkSharedScore(tabletop.replace('🧍13/100', 'Krillion-style · ★ 345'), '2026-12-03'), null)
  assert.equal(noillirkSharedScore(climb.replace(dots, '🟡'), '2026-12-03'), null)
  assert.equal(noillirkSharedScore('345', '2026-12-03'), null)
})

test('Noillirk scores all #1 answers to the 2500 cap on real 2026-12-01 board', () => {
  assert.equal(NOILLIRK_ROUND_MS, 30_000)
  assert.equal(NOILLIRK_MAX_ANSWER_LENGTH, 40)
  const topAnswers = todayPuzzle.prompts.map((p) => p.board!.find((b) => b.band === 4)!.canonical)
  const res = replayNoillirk(todayPuzzle, topAnswers)
  assert.notEqual(typeof res, 'string')
  if (typeof res === 'string') return
  assert.equal(res.score, NOILLIRK_MAX_POINTS)
  assert.equal(res.people, 100)
  assert.deepEqual(res.bands, [0, 0, 0, 0, 10])
  assert.equal(noillirkTitle(res.rounds), 'Mind Reader')
  const share = noillirkShareText({ editionId: todayFixture.editionId }, res)
  assert.equal(
    share,
    `Noillirk #${todayFixture.editionId} · 14.0 km\nThe Jet Stream\n🟡🟡🟡🟡🟡🟡🟡🟡🟡🟡\nMind Reader\nsfjc.dev/games/noillirk`,
  )
  assert.equal(noillirkSharedScore(share, '2026-12-01'), NOILLIRK_MAX_POINTS)
})

test('Noillirk applies weights [1,1,2,2,2,3,3,3,4,4], bands [10,25,50,75,100] and real 2026-12-01 board', () => {
  const p2b2 = todayPuzzle.prompts[2]!.board!.find((b) => b.band === 2)!
  const p3b1 = todayPuzzle.prompts[3]!.board!.find((b) => b.band === 1)!
  const p5b4 = todayPuzzle.prompts[5]!.board!.find((b) => b.band === 4)!
  const p8b3 = todayPuzzle.prompts[8]!.board!.find((b) => b.band === 3)!
  const guesses: (string | null)[] = [
    '<sherlock   holmes>', // band 4 (100) * 1 = 100 -> 4 people
    'ferris wheel', // band 3 (75) * 1 = 75 -> 3 people
    `the ${p2b2.canonical.toLowerCase()}`, // band 2 (50) * 2 = 100 -> 4 people
    p3b1.canonical, // band 1 (25) * 2 = 50 -> 2 people
    null, // miss -> 0 -> 0 people
    p5b4.canonical, // band 4 (100) * 3 = 300 -> 12 people
    null,
    null,
    p8b3.canonical, // band 3 (75) * 4 = 300 -> 12 people
    null,
  ]

  const res = replayNoillirk(todayPuzzle, guesses)
  assert.notEqual(typeof res, 'string')
  if (typeof res === 'string') return
  assert.equal(res.score, 925)
  assert.equal(res.people, 37)
  assert.deepEqual(res.bands, [0, 1, 1, 2, 2])
  assert.equal(res.rounds[0]!.canonical, 'Sherlock Holmes')
  assert.equal(res.rounds[1]!.canonical, 'Ferris Wheel')
  assert.equal(res.rounds[2]!.canonical, p2b2.canonical)
  assert.equal(res.rounds[4]!.band, null)
})

test('Noillirk normalizes diacritics, ampersands, punctuation, articles and enforces 40-char/URL/phone/@ limits', () => {
  assert.equal(cleanNoillirkText('  <b>hello\u200B  world</b>  '), 'bhello world/b')
  assert.equal(normalizeNoillirkAnswer('Pokémon Café'), 'pokemon cafe')
  assert.equal(normalizeNoillirkAnswer('Mac & Cheese'), 'mac and cheese')
  assert.equal(normalizeNoillirkAnswer("Barq's"), 'barqs')
  assert.equal(normalizeNoillirkAnswer('W.A.L.L.-E / Co.'), 'wall e co')
  assert.equal(normalizeNoillirkAnswer('The Lord of the Rings'), 'lord of the rings')
  assert.equal(normalizeNoillirkAnswer('The'), 'the')

  assert.equal(isValidNoillirkGuess('a'.repeat(40)), 'a'.repeat(40))
  assert.equal(isValidNoillirkGuess('a'.repeat(41)), null)
  assert.equal(isValidNoillirkGuess('https://crowdict.com'), null)
  assert.equal(isValidNoillirkGuess('example.com'), null)
  assert.equal(isValidNoillirkGuess('555-123-4567'), null)
  assert.equal(isValidNoillirkGuess('user@handle'), null)

  // Punctuation/diacritic variants match real 2026-11-30 answers ("Coca-Cola", "WALL-E", "Italy"), while arbitrary text earns 0.
  const guesses: (string | null)[] = [
    pastPuzzle.prompts[0]!.once!, // band 0 (10) * 1 = 10 -> 0 people
    'coca cola', // band 3 (75) * 1 = 75 -> 3 people (canonical: "Coca-Cola")
    'w.a.l.l.-e', // band 2 (50) * 2 = 100 -> 4 people (canonical: "WALL-E")
    'Itály', // band 4 (100) * 2 = 200 -> 8 people (canonical: "Italy")
    'a'.repeat(41), // rejected (> 40 chars) -> 0 points
    'arbitrary unmatched guess', // not confirmed on board -> 0 points
    null,
    null,
    null,
    null,
  ]
  const res = replayNoillirk(pastPuzzle, guesses)
  assert.notEqual(typeof res, 'string')
  if (typeof res === 'string') return
  assert.equal(res.score, 385)
  assert.equal(res.people, 15)
  assert.deepEqual(res.bands, [1, 0, 1, 1, 1])
  assert.equal(res.rounds[1]!.canonical, 'Coca-Cola')
  assert.equal(res.rounds[2]!.canonical, 'WALL-E')
  assert.equal(res.rounds[4]!.band, null)
  assert.equal(res.rounds[5]!.band, null)
  assert.equal(res.rounds[5]!.points, 0)
  assert.equal(noillirkRunKey('2026-11-30'), 'noillirk:v1:2026-11-30:2026-11-30')
})

test('Noillirk scores arbitrary text as 0, confirmed off-board on round 3 as 20, and top answers for reveal', async (t) => {
  const prompt5 = pastPuzzle.prompts[4]!
  assert.equal(prompt5.once, 'Bandy')
  const round3WithOffBoard = { ...pastPuzzle.prompts[2]!, once: 'Coco' }
  const round3Edition = {
    ...pastFixture,
    payload: {
      prompts: pastPuzzle.prompts.map((p, idx) => (idx === 2 ? round3WithOffBoard : p)),
    },
  }

  const offRound3 = scoreNoillirkRound(round3WithOffBoard, 2, 'Coco')
  assert.equal(offRound3.band, 0)
  assert.equal(offRound3.base, 10)
  assert.equal(offRound3.weight, 2)
  assert.equal(offRound3.points, 20)

  const unmatchedRound3 = scoreNoillirkRound(round3WithOffBoard, 2, 'totally arbitrary text')
  assert.equal(unmatchedRound3.band, null)
  assert.equal(unmatchedRound3.points, 0)

  const round3Answers: (string | null)[] = ['arbitrary text', null, 'Coco', ...Array(7).fill(null)]
  const replay = replayNoillirk(round3Edition.payload, round3Answers)
  assert.notEqual(typeof replay, 'string')
  if (typeof replay === 'string') return
  assert.equal(replay.score, 20)
  assert.equal(replay.rounds[0]!.points, 0)
  assert.equal(replay.rounds[2]!.points, 20)

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-11-30.json')) return Response.json(round3Edition)
    if (url.endsWith('/crowdict/2026-12-01.json')) return Response.json(todayFixture)
    return new Response(null, { status: 404 })
  })
  const verifiedOffBoard = await noillirkVerifier.check(
    '2026-11-30',
    noillirkVerifier.moves.parse(round3Answers) as never,
    {},
  )
  assert.equal(typeof verifiedOffBoard, 'object')
  if (typeof verifiedOffBoard === 'string') return
  assert.equal(verifiedOffBoard.score, 20)

  const realOffBoard = replayNoillirk(pastPuzzle, [null, null, null, null, prompt5.once, ...Array(5).fill(null)])
  assert.notEqual(typeof realOffBoard, 'string')
  if (typeof realOffBoard === 'string') return
  assert.equal(realOffBoard.score, 20)

  const top10 = todayPuzzle.prompts.map((p) => p.board!.find((b) => b.band === 4)!.canonical)
  const perfectPlayer = replayNoillirk(todayPuzzle, top10)
  const perfectVerifier = await noillirkVerifier.check(
    '2026-12-01',
    noillirkVerifier.moves.parse({ answers: top10, boardVersion: crowdictBoardVersion(todayPuzzle.prompts) }) as never,
    {},
  )
  assert.notEqual(typeof perfectPlayer, 'string')
  assert.notEqual(typeof perfectVerifier, 'string')
  if (typeof perfectPlayer === 'string' || typeof perfectVerifier === 'string') return
  assert.equal(perfectPlayer.score, 2500)
  assert.equal(perfectVerifier.score, 2500)

  const revealBoardTop = noillirkTopAnswers(todayPuzzle.prompts[0]!)
  assert.equal(revealBoardTop[0]?.canonical, 'Sherlock Holmes')
  assert.equal(revealBoardTop[0]?.sharePct, 82.8)
  assert.equal(revealBoardTop.length, 5)

  const revealArchiveTop = noillirkTopAnswers(pastPuzzle.prompts[0]!)
  assert.equal(revealArchiveTop[0]?.canonical, 'Nike')
  assert.equal(revealArchiveTop[0]?.sharePct, 88.8)
  assert.equal(revealArchiveTop.length, 5)
})

test('Noillirk sums per-round people rather than flooring total score (matches live leaderboard)', () => {
  // Two band-0 answers on w=1 (10 pts -> 0 people) and w=2 (20 pts -> 0 people) give 30 points but 0 people.
  const synthetic = {
    prompts: Array.from({ length: 10 }, (_, i) => ({
      id: `p-${i}`,
      text: `Prompt ${i}`,
      board: [
        { aid: 1, canonical: `top-${i}`, band: 4 as const },
        { aid: 2, canonical: `off-${i}`, band: 0 as const },
      ],
    })),
  }
  const lowPeople = replayNoillirk(synthetic, ['off-0', null, 'off-2', ...Array(7).fill(null)])
  assert.notEqual(typeof lowPeople, 'string')
  if (typeof lowPeople === 'string') return
  assert.equal(lowPeople.score, 30)
  assert.equal(noillirkPeople(30), 1)
  assert.equal(lowPeople.people, 0)
  const lowShare = noillirkShareText({ editionId: 48 }, lowPeople)
  assert.equal(
    lowShare,
    'Noillirk #48 · 2m\nThe Pond Path\n⚪⚫⚪⚫⚫⚫⚫⚫⚫⚫\nFree Thinker\nsfjc.dev/games/noillirk',
  )
  assert.equal(noillirkSharedScore(lowShare, '2026-12-01'), 30)
})

test('Noillirk computes live percentile (with people tie-break), Top % badge and end titles', () => {
  const rows: [number, number, number][] = [
    [2500, 100, 10],
    [2000, 80, 30],
    [2000, 79, 2],
    [1500, 60, 38],
    [500, 20, 20],
  ]
  assert.deepEqual(noillirkPercentile(rows, 2000, 80), { rank: 11, tied: 29, total: 100, better: 60 })
  assert.deepEqual(noillirkPercentile(rows, 2000, 79), { rank: 41, tied: 1, total: 100, better: 58 })
  assert.equal(noillirkTopPercent(29), null)
  assert.equal(noillirkTopPercent(30), 70)
  assert.equal(noillirkTopPercent(100), 1)

  assert.equal(
    noillirkTitle([
      { band: 4 },
      { band: 4 },
      { band: 0 },
      { band: 0 },
      { band: 0 },
      { band: null },
      { band: null },
      { band: null },
      { band: null },
      { band: null },
    ]),
    'Hit or Miss',
  )
  assert.equal(noillirkTitle(Array(10).fill({ band: 2 })), 'Crowd Whisperer')
  assert.equal(noillirkTitle([{ band: 4 }, { band: 4 }, { band: 4 }, ...Array(7).fill({ band: 1 })]), 'Mind Reader')
  assert.equal(noillirkTitle([...Array(6).fill({ band: 2 }), ...Array(4).fill({ band: 0 })]), 'Close Call')
  assert.equal(noillirkTitle([...Array(6).fill({ band: 1 }), ...Array(4).fill({ band: 0 })]), 'Own Lane')
  assert.equal(noillirkTitle(Array(10).fill({ band: null })), 'Free Thinker')
})

test('Noillirk loader, verifier and live leaderboard/stats handle archived, prompt-only and missing dates', async (t) => {
  const promptOnly = {
    ...pastFixture,
    editionId: 45,
    sourceDate: '2026-11-28',
    sourceUrl: 'https://crowdict.com/archive/45',
    payload: {
      prompts: pastFixture.payload.prompts.map(({ id, text }) => ({ id, text })),
    },
  }
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('publisher-archive/crowdict/2026-11-30.json')) return Response.json(pastFixture)
    if (url.includes('publisher-archive/crowdict/2026-11-28.json')) return Response.json(promptOnly)
    if (url.includes('/api/results/2026-11-28'))
      return Response.json({ date: '2026-11-28', number: 45, ...pastFixture.payload })
    if (url.includes('/api/leaderboard/2026-12-01'))
      return Response.json({ date: '2026-12-01', players: 100, closes: 1796212800, scores: [[2500, 100, 10]] })
    if (url.includes('/api/daily-stats/2026-12-01'))
      return Response.json({ played: 120, crowd: 100, rare: 20, avg: 71 })
    return new Response(null, { status: 404 })
  })

  const loaded = await noillirkForDay('2026-11-30')
  assert.equal(loaded.editionId, 47)
  assert.equal(loaded.prompts.length, 10)

  const enriched = await noillirkForDay('2026-11-28')
  assert.equal(enriched.editionId, 45)
  assert.ok(enriched.prompts[0]!.top?.length)

  const lb = await noillirkLeaderboard('2026-12-01')
  assert.equal(lb.players, 100)
  const stats = await noillirkDailyStats('2026-12-01')
  assert.equal(stats.avg, 71)

  const guesses = pastPuzzle.prompts.map((p) => p.top![0]!.name)
  const parsed = noillirkVerifier.moves.parse(guesses)
  assert.deepEqual(await noillirkVerifier.check('2026-11-30', parsed as never, {}), {
    score: 2500,
    stats: { n: 10, max: 2500, solved: true, sourceDate: '2026-11-30', puzzleId: '47' },
  })

  await assert.rejects(noillirkForDay('2026-10-14'), /not released yet/)
  assert.throws(() => validatePublisherEdition('crowdict', '2026-11-30', { ...pastFixture, payload: { prompts: [] } }))
  assert.ok(mock.mock.calls.length >= 5)
})

test('Noillirk board versioning replays 2026-12-01 under its first and its upgraded board', async (t) => {
  const firstBoard = {
    ...todayFixture,
    payload: {
      prompts: todayPuzzle.prompts.map((p) => ({
        id: p.id,
        text: p.text,
        top: p.board!.slice(0, 5).map((entry, idx) => ({
          name: entry.canonical,
          count: 50 - idx * 5,
          share: 0.2 - idx * 0.03,
        })),
      })),
    },
  }
  const firstVersion = crowdictBoardVersion(firstBoard.payload.prompts)
  const upgradedVersion = crowdictBoardVersion(todayPuzzle.prompts)
  assert.notEqual(firstVersion, upgradedVersion)

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith(`/crowdict/2026-12-01.${firstVersion}.json`)) return Response.json(firstBoard)
    if (url.endsWith('/crowdict/2026-12-01.json')) return Response.json(todayFixture)
    return new Response(null, { status: 404 })
  })

  const current = await noillirkForDay('2026-12-01')
  assert.equal(current.boardVersion, upgradedVersion)

  // Prompt 3 (weight 2) band-1 answer is absent from the top-5 first board (scores 0) but on the upgraded board (scores 25*2=50).
  const p3b1 = todayPuzzle.prompts[3]!.board!.find((b) => b.band === 1)!
  const p0b4 = todayPuzzle.prompts[0]!.board!.find((b) => b.band === 4)!
  const answers: (string | null)[] = [p0b4.canonical, null, null, p3b1.canonical, ...Array(6).fill(null)]

  const firstRes = await noillirkVerifier.check(
    '2026-12-01',
    noillirkVerifier.moves.parse({ answers, boardVersion: firstVersion }) as never,
    {},
  )
  assert.deepEqual(firstRes, {
    score: 100,
    stats: { n: 10, max: 2500, solved: true, sourceDate: '2026-12-01', puzzleId: '48' },
  })

  const upgradedRes = await noillirkVerifier.check(
    '2026-12-01',
    noillirkVerifier.moves.parse({ answers, boardVersion: upgradedVersion }) as never,
    {},
  )
  assert.deepEqual(upgradedRes, {
    score: 150,
    stats: { n: 10, max: 2500, solved: true, sourceDate: '2026-12-01', puzzleId: '48' },
  })

  await assert.rejects(
    noillirkVerifier.check(
      '2026-12-01',
      noillirkVerifier.moves.parse({ answers, boardVersion: '000000000000' }) as never,
      {},
    ),
    /not available/,
  )
})

test('Noillirk is registered in daily firstDay, VERIFIERS, and GAME_KEYS', async () => {
  const { firstDay } = await import('../src/lib/daily')
  const { VERIFIERS } = await import('../src/lib/daily/verify')
  const { GAME_KEYS } = await import('../src/lib/game-keys')
  assert.equal(firstDay('noillirk'), '2026-10-15')
  assert.equal(typeof VERIFIERS.noillirk, 'object')
  assert.ok(Array.isArray(GAME_KEYS.noillirk) && GAME_KEYS.noillirk.length > 0)
})

test('Noillirk resolves unambiguous plurals and typos, refuses ambiguous/unrelated words, and maps Sky Climb altitudes', () => {
  const prompt = {
    id: 'test-countries',
    text: 'Name a country or landmark',
    board: [
      { aid: 1, canonical: 'Brazil', band: 4 as const },
      { aid: 2, canonical: 'United States', band: 3 as const },
      { aid: 3, canonical: 'Australia', band: 2 as const },
      { aid: 4, canonical: 'Ferris Wheel', band: 1 as const },
      { aid: 5, canonical: 'Atlas', band: 0 as const },
      { aid: 6, canonical: 'Sable', band: 0 as const },
      { aid: 7, canonical: 'Table', band: 0 as const },
    ],
  }

  // Exact match, unambiguous plural/singular, and unambiguous typos
  assert.equal(matchNoillirkAnswer(prompt, 'Brazil')?.canonical, 'Brazil')
  assert.equal(matchNoillirkAnswer(prompt, 'Brazli')?.canonical, 'Brazil')
  assert.equal(matchNoillirkAnswer(prompt, 'Brasil')?.canonical, 'Brazil')
  assert.equal(matchNoillirkAnswer(prompt, 'United State')?.canonical, 'United States')
  assert.equal(matchNoillirkAnswer(prompt, 'Ferris Wheels')?.canonical, 'Ferris Wheel')

  // Unrelated words and distinct-country traps must refuse
  assert.equal(matchNoillirkAnswer(prompt, 'Atlantis'), null)
  assert.equal(matchNoillirkAnswer(prompt, 'Austria'), null)
  // Ambiguous distance-1 tie across "Sable" and "Table" must refuse
  assert.equal(matchNoillirkAnswer(prompt, 'Cable'), null)

  // Off-board (band 0) at 2x weight earns 20 pts; null (pass/timeout) earns 0
  assert.equal(scoreNoillirkRound(prompt, 0, 'Brazil').points, 100)
  assert.equal(scoreNoillirkRound(prompt, 3, 'Atlas').points, 20)
  assert.equal(scoreNoillirkRound(prompt, 3, null).points, 0)

  // Sky Climb altitude anchors and zone thresholds
  assert.equal(noillirkFormatAltitude(noillirkAltitude(0)), '0m')
  assert.equal(noillirkZone(0).name, 'The Pond Path')
  assert.equal(noillirkFormatAltitude(noillirkAltitude(100)), '30m')
  assert.equal(noillirkZone(100).name, 'The Treetops')
  assert.equal(noillirkFormatAltitude(noillirkAltitude(2500)), '14.0 km')
  assert.equal(noillirkZone(2500).name, 'The Jet Stream')
})

test('Noillirk merges confirmed off-board answers onto 10-entry captures while preserving old boardVersion replays', async (t) => {
  const captured58 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 58,
    sourceDate: '2026-12-11',
    sourceUrl: 'https://crowdict.com/archive/58',
    payload: {
      prompts: [
        {
          id: 'amphibian',
          text: 'Name any kind of amphibian',
          board: [
            { aid: 0, canonical: 'Frog', band: 4 as const },
            { aid: 2, canonical: 'Salamander', band: 3 as const },
            { aid: 1, canonical: 'Toad', band: 3 as const },
            { aid: 3, canonical: 'Newt', band: 2 as const },
            { aid: 4, canonical: 'Axolotl', band: 2 as const },
            { aid: 5, canonical: 'Tree frog', band: 1 as const },
            { aid: 6, canonical: 'Bullfrog', band: 1 as const },
            { aid: 7, canonical: 'Poison dart frog', band: 1 as const },
            { aid: 9, canonical: 'Tadpole', band: 1 as const },
            { aid: 11, canonical: 'Red-eyed tree frog', band: 1 as const },
          ],
          crowd: [
            [0, 0.856],
            [2, 0.045],
            [1, 0.04],
            [3, 0.016],
            [4, 0.012],
          ] as [number, number][],
          others: 0.031,
        },
        ...todayPuzzle.prompts.slice(1).map((p, idx) => ({ ...p, id: `p-${idx + 1}` })),
      ],
    },
  }
  const results58 = {
    date: '2026-12-11',
    number: 58,
    players: 141207,
    prompts: [
      {
        id: 'amphibian',
        text: 'Name any kind of amphibian',
        answered: 125787,
        distinct: 68,
        top: [
          { name: 'Frog', count: 117677, share: 93.6 },
          { name: 'Salamander', count: 3107, share: 2.5 },
          { name: 'Axolotl', count: 1690, share: 1.3 },
          { name: 'Toad', count: 1111, share: 0.9 },
          { name: 'Newt', count: 916, share: 0.7 },
        ],
        once: 'Barking tree frog',
      },
      ...todayPuzzle.prompts.slice(1).map((p, idx) => ({
        id: `p-${idx + 1}`,
        text: p.text,
        top: [{ name: p.board![0]!.canonical, count: 100, share: 50 }],
        once: null,
      })),
    ],
  }
  const rawVersion = crowdictBoardVersion(captured58.payload.prompts)

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-11.json')) return Response.json(captured58)
    if (url.endsWith('/api/results/2026-12-11')) return Response.json(results58)
    return new Response(null, { status: 404 })
  })

  const updated = await noillirkForDay('2026-12-11')
  assert.notEqual(updated.boardVersion, rawVersion)
  assert.equal(scoreNoillirkRound(updated.prompts[0]!, 0, 'Barking tree frog').points, 10)
  assert.equal(scoreNoillirkRound(updated.prompts[0]!, 0, 'Frog').points, 100)
  assert.equal(noillirkTopAnswers(updated.prompts[0]!)[0]?.sharePct, 85.6)

  const offBoardAnswers = ['Barking tree frog', ...Array(9).fill(null)] as (string | null)[]
  const frogAnswers = ['Frog', ...Array(9).fill(null)] as (string | null)[]

  const updatedOffBoard = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: offBoardAnswers, boardVersion: updated.boardVersion }) as never,
    {},
  )
  assert.equal(typeof updatedOffBoard, 'object')
  if (typeof updatedOffBoard === 'string') return
  assert.equal(updatedOffBoard.score, 10)

  const updatedFrog = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: frogAnswers, boardVersion: updated.boardVersion }) as never,
    {},
  )
  assert.equal(typeof updatedFrog, 'object')
  if (typeof updatedFrog === 'string') return
  assert.equal(updatedFrog.score, 100)

  // Replaying under the earlier 10-entry capture's boardVersion preserves its original 0-point outcome for off-board guesses.
  const preservedOffBoard = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: offBoardAnswers, boardVersion: rawVersion }) as never,
    {},
  )
  assert.equal(typeof preservedOffBoard, 'object')
  if (typeof preservedOffBoard === 'string') return
  assert.equal(preservedOffBoard.score, 0)
})
