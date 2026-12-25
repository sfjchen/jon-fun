/** Checks exact-date Crowdict loading, normalization, input limits, band/weight scoring, percentile, share text and verifier replay. */

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { GET as noillirkRouteGet } from '../src/app/api/daily/noillirk/route'
import {
  clearNoillirkVersionCache,
  crowdictBoardVersion,
  noillirkDailyStats,
  noillirkForDay,
  noillirkLeaderboard,
} from '../src/lib/daily/noillirk'
import { supabaseAdmin } from '../src/lib/supabase'
import { noillirkVerifier } from '../src/lib/daily/verify'
import {
  cleanNoillirkText,
  computeNoillirkRemainingMs,
  formatNoillirkCoverageSummary,
  formatNoillirkEditionCoverageNotice,
  formatNoillirkUnverifiedGuessError,
  isValidNoillirkGuess,
  matchNoillirkAnswer,
  NOILLIRK_MAX_ANSWER_LENGTH,
  NOILLIRK_MAX_POINTS,
  NOILLIRK_ROUND_MS,
  noillirkAltitude,
  noillirkEditionBandStatus,
  noillirkEditionCoverage,
  noillirkFormatAltitude,
  noillirkPeople,
  noillirkPercentile,
  noillirkPromptCoverage,
  noillirkRunKey,
  noillirkSharedScore,
  noillirkShareText,
  noillirkTitle,
  noillirkTopAnswers,
  noillirkTopPercent,
  noillirkZone,
  normalizeNoillirkAnswer,
  replayNoillirk,
  resolveNoillirkRoundAction,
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
    `Crowdict #${todayFixture.editionId} · 14.0 km\nThe Jet Stream\n🟡🟡🟡🟡🟡🟡🟡🟡🟡🟡\nMind Reader\nsfjc.dev/games/noillirk`,
  )
  assert.equal(noillirkSharedScore(share, '2026-12-01'), NOILLIRK_MAX_POINTS)

  const datedShare = noillirkShareText({ editionId: 59, date: '2026-12-12' }, res)
  assert.equal(
    datedShare,
    'Crowdict #59 · 14.0 km\nThe Jet Stream\n🟡🟡🟡🟡🟡🟡🟡🟡🟡🟡\nMind Reader\nsfjc.dev/games/noillirk?d=2026-12-12',
  )
  assert.equal(noillirkSharedScore(datedShare, '2026-12-12'), NOILLIRK_MAX_POINTS)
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
    'Crowdict #48 · 2m\nThe Pond Path\n⚪⚫⚪⚫⚫⚫⚫⚫⚫⚫\nFree Thinker\nsfjc.dev/games/noillirk',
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

test('Noillirk is registered in GAMES, daily firstDay, VERIFIERS, and GAME_KEYS', async () => {
  const { GAMES } = await import('../src/lib/results')
  const { firstDay } = await import('../src/lib/daily')
  const { VERIFIERS } = await import('../src/lib/daily/verify')
  const { GAME_KEYS } = await import('../src/lib/game-keys')
  assert.equal(GAMES.noillirk.title, 'Crowdict')
  assert.equal(GAMES.noillirk.url, '/games/noillirk')
  assert.equal(firstDay('noillirk'), '2026-10-15')
  assert.equal(typeof VERIFIERS.noillirk, 'object')
  assert.ok(Array.isArray(GAME_KEYS.noillirk) && GAME_KEYS.noillirk.length > 0)
})

test('Noillirk matches Crowdict rules: Skopie, How to Kill a Mockingbird, short exacts, 1-edit cap, and ambiguity', async (t) => {
  const prompt = {
    id: 'test-rules',
    text: 'Name an answer',
    board: [
      { aid: 1, canonical: 'Brazil', band: 4 as const },
      { aid: 2, canonical: 'United States', band: 3 as const },
      { aid: 3, canonical: 'Australia', band: 2 as const },
      { aid: 4, canonical: 'Ferris Wheel', band: 1 as const },
      { aid: 5, canonical: 'Frog', band: 4 as const },
      { aid: 6, canonical: 'Toad', band: 3 as const },
      { aid: 7, canonical: 'Tree frog', band: 2 as const },
      { aid: 8, canonical: 'Skopje', band: 0 as const },
      { aid: 9, canonical: 'To Kill a Mockingbird', band: 3 as const },
      { aid: 10, canonical: 'Salamander', band: 2 as const },
      { aid: 11, canonical: 'Atlas', band: 0 as const },
      { aid: 12, canonical: 'Sable', band: 0 as const },
      { aid: 13, canonical: 'Table', band: 0 as const },
      { aid: 14, canonical: 'New York City', band: 1 as const },
      { aid: 15, canonical: 'Old York City', band: 0 as const },
    ],
  }

  // Exact match, unambiguous plural/singular, and documented 5+ char 1-edit typos ("Skopie" -> "Skopje")
  assert.equal(matchNoillirkAnswer(prompt, 'Brazil')?.canonical, 'Brazil')
  assert.equal(matchNoillirkAnswer(prompt, 'Brazli')?.canonical, 'Brazil')
  assert.equal(matchNoillirkAnswer(prompt, 'Brasil')?.canonical, 'Brazil')
  assert.equal(matchNoillirkAnswer(prompt, 'Skopie')?.canonical, 'Skopje')
  assert.equal(matchNoillirkAnswer(prompt, 'United State')?.canonical, 'United States')
  assert.equal(matchNoillirkAnswer(prompt, 'Ferris Wheels')?.canonical, 'Ferris Wheel')
  assert.equal(matchNoillirkAnswer(prompt, 'Salmander')?.canonical, 'Salamander')

  // Documented stray-word rule: 1 extra word forgiven on answers of 3+ words ("How to Kill a Mockingbird")
  assert.equal(matchNoillirkAnswer(prompt, 'How to Kill a Mockingbird')?.canonical, 'To Kill a Mockingbird')
  assert.equal(matchNoillirkAnswer(prompt, 'To really Kill a Mockingbird')?.canonical, 'To Kill a Mockingbird')
  // Shorter (< 3 word) answers must not match with an extra word
  assert.equal(matchNoillirkAnswer(prompt, 'Green tree frog'), null)
  // Ambiguous stray-word match across "New York City" and "Old York City" must refuse
  assert.equal(matchNoillirkAnswer(prompt, 'New Old York City'), null)

  // Shorter (< 5 char) answers require exact/plural match: 4-char swaps and 1-edit variants must refuse
  assert.equal(matchNoillirkAnswer(prompt, 'Frog')?.canonical, 'Frog')
  assert.equal(matchNoillirkAnswer(prompt, 'Frogs')?.canonical, 'Frog')
  assert.equal(matchNoillirkAnswer(prompt, 'Frgo'), null)
  assert.equal(matchNoillirkAnswer(prompt, 'Taod'), null)
  assert.equal(matchNoillirkAnswer(prompt, 'Frogg'), null)

  // Longer answers allow at most 1 edit (2 edits must refuse)
  assert.equal(matchNoillirkAnswer(prompt, 'Salmandre'), null)
  assert.equal(matchNoillirkAnswer(prompt, 'Atlantis'), null)
  assert.equal(matchNoillirkAnswer(prompt, 'Austria'), null)
  // Ambiguous distance-1 tie across "Sable" and "Table" must refuse
  assert.equal(matchNoillirkAnswer(prompt, 'Cable'), null)

  // Off-board (band 0) at 2x weight earns 20 pts; null, empty, or whitespace submission earns 0
  assert.equal(scoreNoillirkRound(prompt, 0, 'Brazil').points, 100)
  assert.equal(scoreNoillirkRound(prompt, 3, 'Atlas').points, 20)
  assert.equal(scoreNoillirkRound(prompt, 3, null).points, 0)
  assert.equal(scoreNoillirkRound(prompt, 3, '').points, 0)
  assert.equal(scoreNoillirkRound(prompt, 3, '   ').points, 0)

  // Confirmed aliases on a board entry and confirmed off-board accepted entries score when available
  const promptWithAliases = {
    id: 'test-aliases',
    text: 'Name a European capital',
    board: [{ aid: 1, canonical: 'Lisbon', band: 3 as const, aliases: ['Lisboa'] }],
    accepted: ['Podgorica'],
  }
  assert.equal(matchNoillirkAnswer(promptWithAliases, 'Lisboa')?.canonical, 'Lisbon')
  assert.equal(scoreNoillirkRound(promptWithAliases, 0, 'Lisboa').points, 75)
  assert.equal(scoreNoillirkRound(promptWithAliases, 0, 'Podgorica').points, 10)

  // Client replay and server verifier agree on Skopie, How to Kill a Mockingbird, rejected 4-char swap, 2-edit guess, and empty submit
  const syntheticEdition = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 58,
    sourceDate: '2026-12-11',
    sourceUrl: 'https://crowdict.com/archive/58',
    payload: {
      prompts: [prompt, ...todayPuzzle.prompts.slice(1).map((p, idx) => ({ ...p, id: `r-${idx + 1}` }))],
    },
  }
  const boardVersion = crowdictBoardVersion(syntheticEdition.payload.prompts)
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-11.json')) return Response.json(syntheticEdition)
    return new Response(null, { status: 404 })
  })
  const skopieAnswers: (string | null)[] = ['Skopie', ...Array(9).fill(null)]
  const mockingbirdAnswers: (string | null)[] = ['How to Kill a Mockingbird', ...Array(9).fill(null)]
  const shortSwapAnswers: (string | null)[] = ['Frgo', ...Array(9).fill(null)]
  const twoEditsAnswers: (string | null)[] = ['Salmandre', ...Array(9).fill(null)]
  const emptyAnswers: (string | null)[] = ['', '   ', ...Array(8).fill(null)]

  const clientSkopie = replayNoillirk(syntheticEdition.payload, skopieAnswers)
  const clientMockingbird = replayNoillirk(syntheticEdition.payload, mockingbirdAnswers)
  const clientShortSwap = replayNoillirk(syntheticEdition.payload, shortSwapAnswers)
  const clientTwoEdits = replayNoillirk(syntheticEdition.payload, twoEditsAnswers)
  const clientEmpty = replayNoillirk(syntheticEdition.payload, emptyAnswers)
  assert.notEqual(typeof clientSkopie, 'string')
  assert.notEqual(typeof clientMockingbird, 'string')
  assert.notEqual(typeof clientShortSwap, 'string')
  assert.notEqual(typeof clientTwoEdits, 'string')
  assert.notEqual(typeof clientEmpty, 'string')
  if (typeof clientEmpty !== 'string') assert.equal(clientEmpty.score, 0)

  const vSkopie = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: skopieAnswers, boardVersion, matcherVersion: 2 }) as never,
    {},
  )
  const vMockingbird = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: mockingbirdAnswers, boardVersion, matcherVersion: 2 }) as never,
    {},
  )
  const vShortSwap = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: shortSwapAnswers, boardVersion, matcherVersion: 2 }) as never,
    {},
  )
  const vTwoEdits = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: twoEditsAnswers, boardVersion, matcherVersion: 2 }) as never,
    {},
  )
  assert.equal(typeof vSkopie === 'object' ? vSkopie.score : -1, 10)
  assert.equal(typeof vMockingbird === 'object' ? vMockingbird.score : -1, 75)
  assert.equal(typeof vShortSwap === 'object' ? vShortSwap.score : -1, 0)
  assert.equal(typeof vTwoEdits === 'object' ? vTwoEdits.score : -1, 0)
  if (
    typeof clientSkopie !== 'string' &&
    typeof clientMockingbird !== 'string' &&
    typeof clientShortSwap !== 'string' &&
    typeof clientTwoEdits !== 'string' &&
    typeof vSkopie === 'object' &&
    typeof vMockingbird === 'object' &&
    typeof vShortSwap === 'object' &&
    typeof vTwoEdits === 'object'
  ) {
    assert.equal(clientSkopie.score, vSkopie.score)
    assert.equal(clientMockingbird.score, vMockingbird.score)
    assert.equal(clientShortSwap.score, vShortSwap.score)
    assert.equal(clientTwoEdits.score, vTwoEdits.score)
  }

  // Legacy saved runs (without matcherVersion: 2) preserve raw guesses accepted under the old matcher
  const legacyClientShort = replayNoillirk(syntheticEdition.payload, shortSwapAnswers, 1)
  const legacyClientTwoEdits = replayNoillirk(syntheticEdition.payload, twoEditsAnswers, 1)
  const legacyVerifierShort = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse({ answers: shortSwapAnswers, boardVersion }) as never,
    {},
  )
  const legacyVerifierTwoEdits = await noillirkVerifier.check(
    '2026-12-11',
    noillirkVerifier.moves.parse(twoEditsAnswers) as never,
    {},
  )
  assert.equal(typeof legacyClientShort !== 'string' ? legacyClientShort.score : -1, 100)
  assert.equal(typeof legacyClientTwoEdits !== 'string' ? legacyClientTwoEdits.score : -1, 50)
  assert.equal(typeof legacyVerifierShort === 'object' ? legacyVerifierShort.score : -1, 100)
  assert.equal(typeof legacyVerifierTwoEdits === 'object' ? legacyVerifierTwoEdits.score : -1, 50)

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

  // Version lookup returning HTTP 503 must reject instead of falling back to the newer boardVersion
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-11.123456789abc.json')) return new Response(null, { status: 503 })
    if (url.endsWith('/crowdict/2026-12-11.json')) return Response.json(captured58)
    return new Response(null, { status: 404 })
  })
  await assert.rejects(noillirkForDay('2026-12-11', '123456789abc'), /Could not load Noillirk board version/)
})

test('Noillirk ties accepted off-board answers to boardVersion while preserving legacy saves and replays', async (t) => {
  const basePrompts = todayPuzzle.prompts.map((p, idx) => ({
    ...p,
    id: `eu-${idx}`,
  }))
  const baseEdition = {
    ...todayFixture,
    editionId: 60,
    sourceDate: '2026-12-13',
    sourceUrl: 'https://crowdict.com/archive/60',
    payload: { prompts: basePrompts },
  }
  const acceptedPrompts = basePrompts.map((p, idx) => (idx === 0 ? { ...p, accepted: ['Skopje'] } : p))
  const acceptedEdition = {
    ...baseEdition,
    payload: { prompts: acceptedPrompts },
  }

  const baseVersion = crowdictBoardVersion(basePrompts)
  const acceptedVersion = crowdictBoardVersion(acceptedPrompts)
  assert.notEqual(baseVersion, acceptedVersion)
  // Legacy boards without `accepted` retain their exact pre-existing boardVersion hash.
  const legacyKey = todayPuzzle.prompts.map((p) => ({
    id: p.id,
    board: p.board ?? null,
    top: p.top ?? null,
    once: p.once ?? null,
  }))
  const legacyHash = createHash('sha256').update(JSON.stringify(legacyKey)).digest('hex').slice(0, 12)
  assert.equal(crowdictBoardVersion(todayPuzzle.prompts), legacyHash)

  const skopjeAnswers: (string | null)[] = ['Skopje', ...Array(9).fill(null)]

  // Client agrees: 0 before adding `accepted`, 10 afterward.
  const clientBefore = replayNoillirk(baseEdition.payload, skopjeAnswers)
  const clientAfter = replayNoillirk(acceptedEdition.payload, skopjeAnswers)
  assert.notEqual(typeof clientBefore, 'string')
  assert.notEqual(typeof clientAfter, 'string')
  if (typeof clientBefore === 'string' || typeof clientAfter === 'string') return
  assert.equal(clientBefore.score, 0)
  assert.equal(clientAfter.score, 10)

  // Even if only the updated sheet (with `accepted`) is available, an old save pinned to `baseVersion` opens and replays at 0.
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-13.json')) return Response.json(acceptedEdition)
    return new Response(null, { status: 404 })
  })

  const openedOldSave = await noillirkForDay('2026-12-13', baseVersion)
  assert.equal(openedOldSave.boardVersion, baseVersion)
  const replayedOldSave = replayNoillirk(openedOldSave, skopjeAnswers)
  assert.notEqual(typeof replayedOldSave, 'string')
  if (typeof replayedOldSave !== 'string') assert.equal(replayedOldSave.score, 0)

  const verifiedBefore = await noillirkVerifier.check(
    '2026-12-13',
    noillirkVerifier.moves.parse({ answers: skopjeAnswers, boardVersion: baseVersion, matcherVersion: 2 }) as never,
    {},
  )
  const verifiedAfter = await noillirkVerifier.check(
    '2026-12-13',
    noillirkVerifier.moves.parse({ answers: skopjeAnswers, boardVersion: acceptedVersion, matcherVersion: 2 }) as never,
    {},
  )
  assert.equal(typeof verifiedBefore === 'object' ? verifiedBefore.score : -1, 0)
  assert.equal(typeof verifiedAfter === 'object' ? verifiedAfter.score : -1, 10)

  // Legacy verifier replay without matcherVersion also agrees on both board versions.
  const legacyBefore = await noillirkVerifier.check(
    '2026-12-13',
    noillirkVerifier.moves.parse({ answers: skopjeAnswers, boardVersion: baseVersion }) as never,
    {},
  )
  const legacyAfter = await noillirkVerifier.check(
    '2026-12-13',
    noillirkVerifier.moves.parse({ answers: skopjeAnswers, boardVersion: acceptedVersion }) as never,
    {},
  )
  assert.equal(typeof legacyBefore === 'object' ? legacyBefore.score : -1, 0)
  assert.equal(typeof legacyAfter === 'object' ? legacyAfter.score : -1, 10)
})

test('Noillirk reports incomplete local answer coverage and imports confirmed accepted entries with matching boardVersion', async (t) => {
  // 10-entry board without off-board accepted answers (like Daily #66 / #71) covers ranks 1-10 (including Top 10).
  const tenEntryOnly = noillirkEditionCoverage(todayPuzzle.prompts)
  assert.equal(tenEntryOnly.complete, false)
  assert.equal(tenEntryOnly.incompletePrompts, 10)
  assert.equal(tenEntryOnly.offBoardEntries, 0)
  assert.equal(tenEntryOnly.hasTop10, true)
  assert.equal(tenEntryOnly.top10Prompts, 10)
  assert.equal(noillirkPromptCoverage(todayPuzzle.prompts[0]!).complete, false)
  assert.equal(noillirkPromptCoverage(todayPuzzle.prompts[0]!).boardEntries, 10)
  assert.equal(noillirkPromptCoverage(todayPuzzle.prompts[0]!).top5Entries, 5)
  assert.equal(noillirkPromptCoverage(todayPuzzle.prompts[0]!).top10Entries, 5)
  assert.equal(noillirkPromptCoverage(todayPuzzle.prompts[0]!).hasTop10, true)

  // Archived top-5 + 1 `once` sample (like Daily #1) covers ranks 1-5 only and reports missing Top 10 (ranks 6-10).
  const withOnceCov = noillirkPromptCoverage(pastPuzzle.prompts[0]!)
  assert.equal(withOnceCov.complete, false)
  assert.equal(withOnceCov.offBoardEntries, 1)
  assert.equal(withOnceCov.hasAcceptedList, false)
  assert.equal(withOnceCov.top5Entries, 5)
  assert.equal(withOnceCov.top10Entries, 0)
  assert.equal(withOnceCov.hasTop10, false)
  const pastEditionCov = noillirkEditionCoverage(pastPuzzle.prompts)
  assert.equal(pastEditionCov.hasTop10, false)
  assert.equal(pastEditionCov.top10Prompts, 0)

  // A partial `accepted` list without explicit `acceptedComplete: true` evidence remains incomplete.
  const partialAcceptedPrompt = { ...todayPuzzle.prompts[0]!, accepted: ['Inspecteur Clouseau'] }
  assert.equal(noillirkPromptCoverage(partialAcceptedPrompt).hasAcceptedList, true)
  assert.equal(noillirkPromptCoverage(partialAcceptedPrompt).offBoardEntries, 1)
  assert.equal(noillirkPromptCoverage(partialAcceptedPrompt).complete, false)

  // Only explicit `acceptedComplete: true` (and covering `distinct` when known) marks coverage complete.
  const fullPrompt = { ...partialAcceptedPrompt, acceptedComplete: true }
  assert.equal(noillirkPromptCoverage(fullPrompt).complete, true)
  assert.equal(noillirkPromptCoverage({ ...fullPrompt, distinct: 25 }).complete, false)

  // Live results enrichment attaches confirmed off-board entries even when every prompt already has `once`,
  // and client/server agree on boardVersion while preserving earlier saved boardVersion scores.
  const day66Edition = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 66,
    sourceDate: '2026-12-19',
    sourceUrl: 'https://crowdict.com/archive/66',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        ...p,
        id: `d66-${idx}`,
        once: idx === 0 ? 'Basiliscus' : null,
      })),
    },
  }
  const priorVersion = crowdictBoardVersion(day66Edition.payload.prompts)
  const results66 = {
    date: '2026-12-19',
    number: 66,
    players: 1000,
    prompts: day66Edition.payload.prompts.map((p, idx) => ({
      id: p.id,
      text: p.text,
      top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
      once: idx === 0 ? 'Basiliscus' : null,
      ...(idx === 0 ? { accepted: ['Basiliscus', 'Father Brown'], acceptedComplete: true } : {}),
      ...(idx === 2 ? { accepted: ['Skopje'] } : {}),
    })),
  }

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-19.json')) return Response.json(day66Edition)
    if (url.endsWith('/api/results/2026-12-19')) return Response.json(results66)
    return new Response(null, { status: 404 })
  })

  const loaded = await noillirkForDay('2026-12-19')
  assert.notEqual(loaded.boardVersion, priorVersion)
  assert.equal(noillirkPromptCoverage(loaded.prompts[0]!).complete, true)
  assert.equal(noillirkPromptCoverage(loaded.prompts[2]!).hasAcceptedList, true)
  assert.equal(noillirkPromptCoverage(loaded.prompts[2]!).complete, false)
  assert.equal(noillirkEditionCoverage(loaded.prompts).complete, false)

  const answers: (string | null)[] = ['Father Brown', null, 'Skopje', ...Array(7).fill(null)]
  const clientRes = replayNoillirk(loaded, answers)
  assert.notEqual(typeof clientRes, 'string')
  if (typeof clientRes === 'string') return
  assert.equal(clientRes.rounds[0]!.points, 10)
  assert.equal(clientRes.rounds[2]!.base, 10)
  assert.equal(clientRes.rounds[2]!.weight, 2)
  assert.equal(clientRes.rounds[2]!.points, 20)
  assert.equal(clientRes.score, 30)
  const serverRes = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({
      answers,
      boardVersion: loaded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof serverRes === 'object' ? serverRes.score : -1, clientRes.score)

  const priorLoaded = await noillirkForDay('2026-12-19', priorVersion)
  assert.equal(priorLoaded.boardVersion, priorVersion)
  const priorClientRes = replayNoillirk(priorLoaded, answers)
  assert.notEqual(typeof priorClientRes, 'string')
  if (typeof priorClientRes !== 'string') assert.equal(priorClientRes.score, 0)

  const priorServerRes = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({
      answers,
      boardVersion: priorVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof priorServerRes === 'object' ? priorServerRes.score : -1, 0)
})

test('Noillirk handles explicitly complete empty accepted lists consistently across coverage, enrichment, and boardVersion replay', async (t) => {
  const emptyCompletePrompt = { ...todayPuzzle.prompts[0]!, accepted: [] as string[], acceptedComplete: true }
  const cov = noillirkPromptCoverage(emptyCompletePrompt)
  assert.equal(cov.hasAcceptedList, true)
  assert.equal(cov.offBoardEntries, 0)
  assert.equal(cov.complete, true)
  assert.equal(
    crowdictBoardVersion([emptyCompletePrompt, ...todayPuzzle.prompts.slice(1)]),
    crowdictBoardVersion(todayPuzzle.prompts),
  )

  const baseEdition = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 66,
    sourceDate: '2026-12-19',
    sourceUrl: 'https://crowdict.com/archive/66',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        ...p,
        id: `d66e-${idx}`,
      })),
    },
  }
  const initialVersion = crowdictBoardVersion(baseEdition.payload.prompts)
  let stage: 'empty-complete' | 'later-enriched' = 'empty-complete'

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-19.json')) return Response.json(baseEdition)
    if (url.endsWith('/api/results/2026-12-19')) {
      return Response.json({
        date: '2026-12-19',
        number: 66,
        players: 1200,
        prompts: baseEdition.payload.prompts.map((p, idx) => ({
          id: p.id,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
          once: idx === 2 ? 'Blenny' : null,
          ...(idx === 0 ? { accepted: [], acceptedComplete: true } : {}),
          ...(stage === 'later-enriched' && idx === 1 ? { accepted: ['Late Entry'] } : {}),
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  const firstLoad = await noillirkForDay('2026-12-19')
  const firstCov0 = noillirkPromptCoverage(firstLoad.prompts[0]!)
  assert.equal(firstCov0.hasAcceptedList, true)
  assert.equal(firstCov0.complete, true)
  assert.equal(firstCov0.offBoardEntries, 0)
  assert.notEqual(firstLoad.boardVersion, initialVersion)

  // Question 3 (index 2, 2x weight) verified off-board answer `once` scores 20 points.
  const q3Answers: (string | null)[] = [null, 'Late Entry', 'Blenny', ...Array(7).fill(null)]
  const firstReplay = replayNoillirk(firstLoad, q3Answers)
  assert.notEqual(typeof firstReplay, 'string')
  if (typeof firstReplay === 'string') return
  assert.equal(firstReplay.score, 20)

  // Later enrichment adds `accepted` on prompt 2 without altering earlier saved boardVersion scores.
  stage = 'later-enriched'
  const secondLoad = await noillirkForDay('2026-12-19')
  assert.notEqual(secondLoad.boardVersion, firstLoad.boardVersion)
  const secondReplay = replayNoillirk(secondLoad, q3Answers)
  assert.notEqual(typeof secondReplay, 'string')
  if (typeof secondReplay === 'string') return
  assert.equal(secondReplay.score, 30)

  // Replaying both the raw pre-enrichment version (0) and the first-enriched version (20) stays exact after later enrichment.
  const rawReplayed = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({ answers: q3Answers, boardVersion: initialVersion, matcherVersion: 2 }) as never,
    {},
  )
  const firstVersionReplayed = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({
      answers: q3Answers,
      boardVersion: firstLoad.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  const secondVersionReplayed = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({
      answers: q3Answers,
      boardVersion: secondLoad.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof rawReplayed === 'object' ? rawReplayed.score : -1, 0)
  assert.equal(typeof firstVersionReplayed === 'object' ? firstVersionReplayed.score : -1, 20)
  assert.equal(typeof secondVersionReplayed === 'object' ? secondVersionReplayed.score : -1, 30)
})

test('Noillirk route rolls over on Pacific midnight, reports delayed editions with 503 no-store, and loads on retry', async (t) => {
  const edition66 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 66,
    sourceDate: '2026-12-19',
    sourceUrl: 'https://crowdict.com/archive/66',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({ ...p, id: `p66-${idx}` })),
    },
  }
  const edition67 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 67,
    sourceDate: '2026-12-20',
    sourceUrl: 'https://crowdict.com/archive/67',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({ ...p, id: `p67-${idx}` })),
    },
  }

  let day67Released = false
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T07:59:59Z') })
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-19.json')) return Response.json(edition66)
    if (url.endsWith('/crowdict/2026-12-20.json')) {
      return day67Released ? Response.json(edition67) : new Response(null, { status: 404 })
    }
    return new Response(null, { status: 404 })
  })

  // At 23:59:59 PST on Dec 19 (07:59:59Z on Dec 20), default route serves Dec 19 (#66), while explicit Dec 20 returns 503.
  const preRolloverDefault = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk'))
  assert.equal(preRolloverDefault.status, 200)
  const preRolloverBody = (await preRolloverDefault.json()) as {
    day: string
    sourceDate: string
    puzzle: { editionId: number }
  }
  assert.equal(preRolloverBody.day, '2026-12-19')
  assert.equal(preRolloverBody.sourceDate, '2026-12-19')
  assert.equal(preRolloverBody.puzzle.editionId, 66)

  const preRolloverExplicit = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-12-20'))
  assert.equal(preRolloverExplicit.status, 503)
  assert.equal(preRolloverExplicit.headers.get('cache-control'), 'no-store')

  // Cross Pacific midnight to 00:00:00 PST on Dec 20 (08:00:00Z): archive is still delayed (404 -> 503, no fallback).
  t.mock.timers.tick(1000)
  const postRolloverDelayed = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk'))
  assert.equal(postRolloverDelayed.status, 503)
  assert.equal(postRolloverDelayed.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await postRolloverDelayed.json(), { error: 'Noillirk edition for this date is not released yet' })

  // Once the authorized archive for Dec 20 arrives, retrying both default and explicit routes serves #67 for 2026-12-20.
  day67Released = true
  const retryDefault = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk'))
  assert.equal(retryDefault.status, 200)
  assert.equal(retryDefault.headers.get('cache-control'), 'no-store')
  const retryDefaultBody = (await retryDefault.json()) as {
    day: string
    sourceDate: string
    puzzle: { editionId: number }
  }
  assert.equal(retryDefaultBody.day, '2026-12-20')
  assert.equal(retryDefaultBody.sourceDate, '2026-12-20')
  assert.equal(retryDefaultBody.puzzle.editionId, 67)

  const retryExplicit = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-12-20'))
  assert.equal(retryExplicit.status, 200)
  const retryExplicitBody = (await retryExplicit.json()) as {
    day: string
    sourceDate: string
    puzzle: { editionId: number }
  }
  assert.equal(retryExplicitBody.day, '2026-12-20')
  assert.equal(retryExplicitBody.sourceDate, '2026-12-20')
  assert.equal(retryExplicitBody.puzzle.editionId, 67)
})

test('Noillirk enforces round deadline on Submit and Pass, pauses in hidden tab, and times out on refresh at zero', () => {
  const prompt = {
    id: 'dessert-deadline',
    text: 'Name a popular frozen dessert',
    board: [{ aid: 1, canonical: 'Ice cream', band: 4 as const }],
  }

  // Before expiry: valid top answer scores 100, Pass resolves as pass.
  const remainingBefore = computeNoillirkRemainingMs({
    endsAtMs: 40_000,
    pausedRemainingMs: null,
    nowMs: 39_500,
  })
  assert.equal(remainingBefore, 500)
  assert.deepEqual(
    resolveNoillirkRoundAction({ action: 'submit', remainingMs: remainingBefore, prompt, rawGuess: 'Ice cream' }),
    { kind: 'complete', reason: 'answer', guess: 'Ice cream' },
  )
  assert.deepEqual(resolveNoillirkRoundAction({ action: 'pass', remainingMs: remainingBefore, prompt, rawGuess: '' }), {
    kind: 'complete',
    reason: 'pass',
    guess: null,
  })

  // Past 30 seconds before next tick: both Submit ('Ice cream') and Pass resolve as timeout with 0 points.
  const remainingAfter = computeNoillirkRemainingMs({
    endsAtMs: 40_000,
    pausedRemainingMs: null,
    nowMs: 40_001,
  })
  assert.equal(remainingAfter, 0)
  const submitAfter = resolveNoillirkRoundAction({
    action: 'submit',
    remainingMs: remainingAfter,
    prompt,
    rawGuess: 'Ice cream',
  })
  assert.deepEqual(submitAfter, { kind: 'complete', reason: 'timeout', guess: null })
  assert.equal(scoreNoillirkRound(prompt, 0, submitAfter.kind === 'complete' ? submitAfter.guess : null).points, 0)
  assert.deepEqual(resolveNoillirkRoundAction({ action: 'pass', remainingMs: remainingAfter, prompt, rawGuess: '' }), {
    kind: 'complete',
    reason: 'timeout',
    guess: null,
  })

  // Hidden-tab pause freezes remaining ms even after wall-clock passes the unpaused deadline.
  const remainingPaused = computeNoillirkRemainingMs({
    endsAtMs: 40_000,
    pausedRemainingMs: 12_345,
    nowMs: 90_000,
  })
  assert.equal(remainingPaused, 12_345)
  assert.deepEqual(
    resolveNoillirkRoundAction({ action: 'submit', remainingMs: remainingPaused, prompt, rawGuess: 'Ice cream' }),
    { kind: 'complete', reason: 'answer', guess: 'Ice cream' },
  )

  // Refresh at zero (endsAtMs not armed yet, initialRemainingMs === 0) reports 0 and times out.
  const remainingRefreshZero = computeNoillirkRemainingMs({
    endsAtMs: 0,
    pausedRemainingMs: null,
    initialRemainingMs: 0,
    nowMs: 50_000,
  })
  assert.equal(remainingRefreshZero, 0)
  assert.deepEqual(
    resolveNoillirkRoundAction({ action: 'submit', remainingMs: remainingRefreshZero, prompt, rawGuess: 'Ice cream' }),
    { kind: 'complete', reason: 'timeout', guess: null },
  )
})

test('Noillirk replays prior nonempty accepted lists and prompt-only versions identically after upstream updates', async (t) => {
  // Case 1: Captured sheet already has a nonempty accepted list on prompt 0, gets enriched twice on prompt 0.
  const baseCaptured = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 65,
    sourceDate: '2026-12-18',
    sourceUrl: 'https://crowdict.com/archive/65',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        ...p,
        id: `nonempty-${idx}`,
        ...(idx === 0 ? { accepted: ['Alpha'] } : {}),
      })),
    },
  }
  const baseVer = crowdictBoardVersion(baseCaptured.payload.prompts)
  let upstreamStage: 'first' | 'second' = 'first'

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-18.json')) return Response.json(baseCaptured)
    if (url.endsWith('/api/results/2026-12-18')) {
      return Response.json({
        date: '2026-12-18',
        number: 65,
        players: 1500,
        prompts: baseCaptured.payload.prompts.map((p, idx) => ({
          id: p.id,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
          once: null,
          ...(idx === 0
            ? { accepted: upstreamStage === 'first' ? ['Alpha', 'Beta'] : ['Alpha', 'Beta', 'Gamma'] }
            : {}),
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  const load1 = await noillirkForDay('2026-12-18')
  assert.notEqual(load1.boardVersion, baseVer)

  upstreamStage = 'second'
  const load2 = await noillirkForDay('2026-12-18')
  assert.notEqual(load2.boardVersion, load1.boardVersion)

  const betaAndGamma: (string | null)[] = ['Beta', ...Array(9).fill(null)]
  const gammaOnly: (string | null)[] = ['Gamma', ...Array(9).fill(null)]
  const alphaOnly: (string | null)[] = ['Alpha', ...Array(9).fill(null)]

  // V0 (base): Alpha=10, Beta=0, Gamma=0. V1 (first): Beta=10, Gamma=0. V2 (second): Gamma=10.
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({ answers: alphaOnly, boardVersion: baseVer, matcherVersion: 2 }) as never,
        {},
      )) as { score: number }
    ).score,
    10,
  )
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({ answers: betaAndGamma, boardVersion: baseVer, matcherVersion: 2 }) as never,
        {},
      )) as { score: number }
    ).score,
    0,
  )
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({
          answers: betaAndGamma,
          boardVersion: load1.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    10,
  )
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({
          answers: gammaOnly,
          boardVersion: load1.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    0,
  )
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({
          answers: gammaOnly,
          boardVersion: load2.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    10,
  )

  // Case 2: Prompt-only archive progresses from unenriched -> results v1 -> results v2 -> full board upgrade.
  const promptOnly64 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 64,
    sourceDate: '2026-12-17',
    sourceUrl: 'https://crowdict.com/archive/64',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({ id: `po-${idx}`, text: p.text })),
    },
  }
  const upgraded64 = {
    ...promptOnly64,
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({ ...p, id: `po-${idx}` })),
    },
  }
  const po0Version = crowdictBoardVersion(promptOnly64.payload.prompts)
  let poStage: 'none' | 'res1' | 'res2' | 'upgraded' = 'none'

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith(`/crowdict/2026-12-17.${po0Version}.json`)) return Response.json(promptOnly64)
    if (url.endsWith('/crowdict/2026-12-17.json')) {
      return Response.json(poStage === 'upgraded' ? upgraded64 : promptOnly64)
    }
    if (url.endsWith('/api/results/2026-12-17')) {
      if (poStage === 'none') return new Response(null, { status: 404 })
      return Response.json({
        date: '2026-12-17',
        number: 64,
        players: 900,
        prompts: todayPuzzle.prompts.map((p, idx) => ({
          id: `po-${idx}`,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
          once: idx === 0 ? 'Blenny' : null,
          ...(idx === 0 ? { accepted: poStage === 'res1' ? ['Sable'] : ['Sable', 'Mink'] } : {}),
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  await assert.rejects(noillirkForDay('2026-12-17'), /scoring data.*unavailable/)
  assert.equal((await noillirkForDay('2026-12-17', po0Version)).boardVersion, po0Version)
  poStage = 'res1'
  const po1 = await noillirkForDay('2026-12-17')
  poStage = 'res2'
  const po2 = await noillirkForDay('2026-12-17')
  poStage = 'upgraded'
  const po3 = await noillirkForDay('2026-12-17')

  assert.equal(new Set([po0Version, po1.boardVersion, po2.boardVersion, po3.boardVersion]).size, 4)

  const sableAnswers: (string | null)[] = ['Sable', ...Array(9).fill(null)]
  const minkAnswers: (string | null)[] = ['Mink', ...Array(9).fill(null)]
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-17',
        noillirkVerifier.moves.parse({
          answers: sableAnswers,
          boardVersion: po0Version,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    0,
  )
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-17',
        noillirkVerifier.moves.parse({
          answers: sableAnswers,
          boardVersion: po1.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    10,
  )
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-17',
        noillirkVerifier.moves.parse({
          answers: minkAnswers,
          boardVersion: po1.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    0,
  )
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-17',
        noillirkVerifier.moves.parse({
          answers: minkAnswers,
          boardVersion: po2.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    10,
  )
})

test('Noillirk rejects failed Supabase snapshot writes, replays cold reads after 2 upstream updates, and keeps existing saved versions and Dec 18 off-board coverage', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  // Realistic Dec 18 public feed: top 5 for all 10 prompts, `once` for 9 (prompt 7 null), no full accepted lists.
  const dec18Results = {
    date: '2026-12-18',
    number: 65,
    players: 144390,
    prompts: [
      {
        id: 'four-legged-animal',
        text: 'Name an animal that walks on four legs',
        answered: 143620,
        distinct: 149,
        top: [
          { name: 'Dog', count: 126813, share: 88.3 },
          { name: 'Cat', count: 6808, share: 4.7 },
          { name: 'Cow', count: 2239, share: 1.6 },
          { name: 'Horse', count: 1208, share: 0.8 },
          { name: 'Lion', count: 999, share: 0.7 },
        ],
        once: 'Grizzly Bear',
      },
      {
        id: 'fish-to-eat',
        text: 'Name a fish that people commonly eat',
        top: [{ name: 'Salmon', count: 97221, share: 67.7 }],
        once: 'Arctic char',
      },
      {
        id: 'reef-fish',
        text: 'Name a fish that lives on coral reefs',
        top: [{ name: 'Clownfish', count: 111046, share: 82.8 }],
        once: 'Blenny',
      },
      {
        id: 'minecraft-nonblock-item',
        text: 'Name a Minecraft item that is not a block',
        top: [{ name: 'Sword', count: 44968, share: 33.8 }],
        once: 'Angler Pottery Sherd',
      },
      {
        id: 'volcano',
        text: 'Name a volcano, such as a mountain that erupts',
        top: [{ name: 'Mount Vesuvius', count: 40816, share: 35 }],
        once: 'Bezymianny',
      },
      {
        id: 'greek-hero',
        text: 'Name a hero or heroine from Greek mythology',
        top: [{ name: 'Heracles', count: 71039, share: 67.4 }],
        once: 'Briseis',
      },
      {
        id: 'island-country',
        text: 'Name a country located on an island or islands',
        top: [{ name: 'Japan', count: 26212, share: 19.1 }],
        once: null,
      },
      {
        id: 'frozen-character',
        text: "Name a character from Disney's Frozen films",
        top: [{ name: 'Elsa', count: 129646, share: 90.8 }],
        once: 'Gerda',
      },
      {
        id: 'jewellery-kind',
        text: 'Name a type of jewellery',
        top: [{ name: 'Necklace', count: 77411, share: 53.8 }],
        once: 'Armlet',
      },
      {
        id: 'olivia-rodrigo-song',
        text: 'Name a song recorded by Olivia Rodrigo',
        top: [{ name: 'Drivers License', count: 71175, share: 56.4 }],
        once: 'Bizaardvark Theme Song',
      },
    ],
  }

  const promptOnly65 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 65,
    sourceDate: '2026-12-18',
    sourceUrl: 'https://crowdict.com/archive/65',
    payload: {
      prompts: dec18Results.prompts.map(({ id, text }) => ({ id, text })),
    },
  }

  const rows = new Map<string, unknown>()
  let writeMode: 'ok' | 'upsert-error' | 'drop-write' = 'ok'

  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }, policy: unknown) {
        assert.deepEqual(policy, { onConflict: 'game,source_day', ignoreDuplicates: true })
        if (writeMode === 'upsert-error') {
          return { error: { message: 'simulated supabase write error' } }
        }
        if (writeMode === 'ok') {
          const key = `${row.game}:${row.source_day}`
          if (!rows.has(key)) rows.set(key, row.payload)
        }
        return { error: null }
      },
    }
    return query
  })

  let upstreamStage: 'v1' | 'v2' | 'v3' = 'v1'
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-18.json')) return Response.json(promptOnly65)
    if (url.endsWith('/api/results/2026-12-18')) {
      const prompts = dec18Results.prompts.map((p, idx) => {
        if (upstreamStage === 'v2' && idx === 0) return { ...p, accepted: ['Grizzly Bear', 'Capybara'] }
        if (upstreamStage === 'v3' && idx === 0) return { ...p, accepted: ['Grizzly Bear', 'Capybara', 'Wombat'] }
        return p
      })
      return Response.json({
        ...dec18Results,
        players: upstreamStage === 'v1' ? 144390 : 145000,
        prompts,
      })
    }
    return new Response(null, { status: 404 })
  })

  // 1. Failed Supabase write (returned error or unconfirmed row) must reject and must not cache an unreplayable version.
  clearNoillirkVersionCache()
  writeMode = 'upsert-error'
  await assert.rejects(noillirkForDay('2026-12-18'), /Could not save Noillirk board version/)
  const candidateV1 = crowdictBoardVersion(dec18Results.prompts)
  upstreamStage = 'v2'
  await assert.rejects(noillirkForDay('2026-12-18', candidateV1), /not available/)

  upstreamStage = 'v1'
  writeMode = 'drop-write'
  await assert.rejects(noillirkForDay('2026-12-18'), /Could not confirm Noillirk board version/)
  upstreamStage = 'v2'
  await assert.rejects(noillirkForDay('2026-12-18', candidateV1), /not available/)

  // 2. Successful write preserves Dec 18 confirmed off-board answers (10 base pts * weight) and discloses partial coverage.
  upstreamStage = 'v1'
  writeMode = 'ok'
  const v1 = await noillirkForDay('2026-12-18')
  assert.equal(v1.boardVersion, candidateV1)
  const dec18Cov = noillirkEditionCoverage(v1.prompts)
  assert.equal(dec18Cov.complete, false)
  assert.equal(dec18Cov.incompletePrompts, 10)
  assert.equal(dec18Cov.offBoardEntries, 9)
  assert.equal(scoreNoillirkRound(v1.prompts[0]!, 0, 'Grizzly Bear').points, 10)
  assert.equal(scoreNoillirkRound(v1.prompts[8]!, 8, 'Armlet').points, 40)

  // 3. Existing saved version is preserved via ignoreDuplicates: true even if a second load sees changed non-score metadata.
  const existingSnapshot = { ...v1, players: 99999 }
  rows.set(`noillirk-v:${v1.boardVersion}:2026-12-18`, existingSnapshot)
  clearNoillirkVersionCache()
  const reloadedExisting = await noillirkForDay('2026-12-18')
  assert.equal(reloadedExisting.players, 99999)

  // 4. Two upstream updates produce v2 and v3; a cold read (cleared in-memory cache) still replays v1 and v2 identically.
  upstreamStage = 'v2'
  const v2 = await noillirkForDay('2026-12-18')
  assert.notEqual(v2.boardVersion, v1.boardVersion)

  upstreamStage = 'v3'
  const v3 = await noillirkForDay('2026-12-18')
  assert.notEqual(v3.boardVersion, v2.boardVersion)

  clearNoillirkVersionCache()
  const coldV1 = await noillirkForDay('2026-12-18', v1.boardVersion)
  assert.equal(coldV1.boardVersion, v1.boardVersion)
  assert.equal(coldV1.players, 99999)

  const capybaraAnswers: (string | null)[] = ['Capybara', ...Array(9).fill(null)]
  const wombatAnswers: (string | null)[] = ['Wombat', ...Array(9).fill(null)]
  const grizzlyAndArmlet: (string | null)[] = ['Grizzly Bear', ...Array(7).fill(null), 'Armlet', null]

  clearNoillirkVersionCache()
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({
          answers: capybaraAnswers,
          boardVersion: v1.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    0,
  )
  clearNoillirkVersionCache()
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({
          answers: grizzlyAndArmlet,
          boardVersion: v1.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    50,
  )
  clearNoillirkVersionCache()
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({
          answers: capybaraAnswers,
          boardVersion: v2.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    10,
  )
  clearNoillirkVersionCache()
  assert.equal(
    (
      (await noillirkVerifier.check(
        '2026-12-18',
        noillirkVerifier.moves.parse({
          answers: wombatAnswers,
          boardVersion: v2.boardVersion,
          matcherVersion: 2,
        }) as never,
        {},
      )) as { score: number }
    ).score,
    0,
  )
})

test('Noillirk keeps legacy prompt-only saves deterministic across cold restarts, handles concurrent loads, and loads archived boards when writes fail', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const promptOnly65 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 65,
    sourceDate: '2026-12-18',
    sourceUrl: 'https://crowdict.com/archive/65',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({ id: `legacy-${idx}`, text: p.text })),
    },
  }
  const legacyRawVersion = crowdictBoardVersion(promptOnly65.payload.prompts)
  const fullBoard65 = {
    ...promptOnly65,
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({ ...p, id: `legacy-${idx}` })),
    },
  }
  const fullBoard66 = {
    ...todayFixture,
    editionId: 66,
    sourceDate: '2026-12-19',
    sourceUrl: 'https://crowdict.com/archive/66',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({ ...p, id: `d66f-${idx}` })),
    },
  }
  const archivedFullVersion = crowdictBoardVersion(todayPuzzle.prompts)
  const archived66Version = crowdictBoardVersion(fullBoard66.payload.prompts)

  const rows = new Map<string, unknown>()
  let writeMode: 'ok' | 'upsert-error' = 'ok'
  let archiveUpgraded = false

  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        if (writeMode === 'upsert-error') return { error: { message: 'write failed' } }
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  let resultsVersion: 'r1' | 'r2' = 'r1'
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith(`/crowdict/2026-12-18.${legacyRawVersion}.json`)) return Response.json(promptOnly65)
    if (url.endsWith('/crowdict/2026-12-18.json')) {
      return Response.json(archiveUpgraded ? fullBoard65 : promptOnly65)
    }
    if (url.endsWith('/crowdict/2026-12-01.json')) return Response.json(todayFixture)
    if (url.endsWith('/crowdict/2026-12-19.json')) return Response.json(fullBoard66)
    if (url.endsWith('/api/results/2026-12-18')) {
      return Response.json({
        date: '2026-12-18',
        number: 65,
        players: resultsVersion === 'r1' ? 1000 : 1200,
        prompts: todayPuzzle.prompts.map((p, idx) => ({
          id: `legacy-${idx}`,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
          once: idx === 0 ? 'Blenny' : null,
          ...(resultsVersion === 'r2' && idx === 1 ? { accepted: ['Late Answer'] } : {}),
        })),
      })
    }
    if (url.endsWith('/api/results/2026-12-19')) {
      return Response.json({
        date: '2026-12-19',
        number: 66,
        players: 122208,
        prompts: fullBoard66.payload.prompts.map((p, idx) => ({
          id: p.id,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
          once: idx === 0 ? 'Cookie dough ice cream' : null,
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  // 1. Legacy prompt-only version never returns live-enriched scoring data under its old version ID,
  // staying invariant across cold restarts, upgraded archives, and changed publisher results.
  clearNoillirkVersionCache()
  const legacyCold = await noillirkForDay('2026-12-18', legacyRawVersion)
  assert.equal(legacyCold.boardVersion, legacyRawVersion)
  assert.equal(crowdictBoardVersion(legacyCold.prompts), legacyRawVersion)
  assert.equal(legacyCold.prompts[0]!.top, undefined)
  const legacyAnswers: (string | null)[] = ['Blenny', 'Late Answer', ...Array(8).fill(null)]
  const legacyReplayBefore = await noillirkVerifier.check(
    '2026-12-18',
    noillirkVerifier.moves.parse({ answers: legacyAnswers, boardVersion: legacyRawVersion }) as never,
    {},
  )
  assert.equal(typeof legacyReplayBefore === 'object' ? legacyReplayBefore.score : -1, 0)

  archiveUpgraded = true
  resultsVersion = 'r2'
  clearNoillirkVersionCache()
  const legacyAfterUpgrade = await noillirkForDay('2026-12-18', legacyRawVersion)
  assert.equal(legacyAfterUpgrade.boardVersion, legacyRawVersion)
  assert.equal(crowdictBoardVersion(legacyAfterUpgrade.prompts), legacyRawVersion)
  assert.equal(legacyAfterUpgrade.prompts[0]!.top, undefined)
  const legacyReplayAfter = await noillirkVerifier.check(
    '2026-12-18',
    noillirkVerifier.moves.parse({ answers: legacyAnswers, boardVersion: legacyRawVersion }) as never,
    {},
  )
  assert.equal(typeof legacyReplayAfter === 'object' ? legacyReplayAfter.score : -1, 0)

  // 2. Concurrent loads for the same edition persist one canonical snapshot and return identical boardVersions.
  archiveUpgraded = false
  resultsVersion = 'r1'
  clearNoillirkVersionCache()
  const [concurrentA, concurrentB] = await Promise.all([noillirkForDay('2026-12-18'), noillirkForDay('2026-12-18')])
  assert.equal(concurrentA.boardVersion, concurrentB.boardVersion)
  assert.equal(concurrentA.players, concurrentB.players)

  // 3. An edition with an archived full board (both unenriched 2026-12-01 and live-enrichable 2026-12-19)
  // keeps loading and replaying deterministically even when Supabase snapshot writes fail.
  writeMode = 'upsert-error'
  clearNoillirkVersionCache()
  const archivedLoaded = await noillirkForDay('2026-12-01')
  assert.equal(archivedLoaded.boardVersion, archivedFullVersion)
  clearNoillirkVersionCache()
  const top10 = todayPuzzle.prompts.map((p) => p.board!.find((b) => b.band === 4)!.canonical)
  const archivedVerified = await noillirkVerifier.check(
    '2026-12-01',
    noillirkVerifier.moves.parse({
      answers: top10,
      boardVersion: archivedLoaded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof archivedVerified === 'object' ? archivedVerified.score : -1, 2500)

  clearNoillirkVersionCache()
  const archived66Fallback = await noillirkForDay('2026-12-19')
  assert.equal(archived66Fallback.boardVersion, archived66Version)
  clearNoillirkVersionCache()
  const archived66Verified = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({
      answers: top10,
      boardVersion: archived66Fallback.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof archived66Verified === 'object' ? archived66Verified.score : -1, 2500)
})

test('Noillirk distinguishes unverified rejections from confirmed refusals and allows retry before scoring', () => {
  const partialPrompt = todayPuzzle.prompts[0]!
  const completePrompt = {
    ...partialPrompt,
    accepted: ['Inspecteur Clouseau'],
    acceptedComplete: true,
  }

  const unverifiedReject = resolveNoillirkRoundAction({
    action: 'submit',
    remainingMs: 15_000,
    prompt: partialPrompt,
    rawGuess: 'Inspecteur Clouseau',
  })
  assert.deepEqual(unverifiedReject, {
    kind: 'rejected',
    guess: 'Inspecteur Clouseau',
    verified: false,
    knownCount: 10,
  })

  const confirmedReject = resolveNoillirkRoundAction({
    action: 'submit',
    remainingMs: 15_000,
    prompt: completePrompt,
    rawGuess: 'Unlisted Detective',
  })
  assert.deepEqual(confirmedReject, {
    kind: 'rejected',
    guess: 'Unlisted Detective',
    verified: true,
    knownCount: 11,
  })

  const retryAccept = resolveNoillirkRoundAction({
    action: 'submit',
    remainingMs: 12_000,
    prompt: completePrompt,
    rawGuess: 'Inspecteur Clouseau',
  })
  assert.deepEqual(retryAccept, {
    kind: 'complete',
    reason: 'answer',
    guess: 'Inspecteur Clouseau',
  })
})

test('Noillirk #66 scores Cookie dough ice cream for 10 points after a retryable unverified partial-list miss and replays across cold restarts when live results change or fail', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  const fullBoard66 = {
    ...todayFixture,
    editionId: 66,
    sourceDate: '2026-12-19',
    sourceUrl: 'https://crowdict.com/archive/66',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        ...p,
        id: idx === 0 ? 'frozen-dessert' : `d66-${idx}`,
        text: idx === 0 ? 'Name a frozen dessert' : p.text,
      })),
    },
  }

  let liveMode: 'initial' | 'changed' | 'unavailable' = 'initial'
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-19.json')) return Response.json(fullBoard66)
    if (url.endsWith('/api/results/2026-12-19')) {
      if (liveMode === 'unavailable') return new Response(null, { status: 503 })
      return Response.json({
        date: '2026-12-19',
        number: 66,
        players: liveMode === 'initial' ? 122208 : 130000,
        prompts: fullBoard66.payload.prompts.map((p, idx) => ({
          id: p.id,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
          once: idx === 0 ? (liveMode === 'initial' ? 'Cookie dough ice cream' : 'Pistachio') : null,
          ...(liveMode === 'changed' && idx === 0 ? { accepted: ['Rocky road'] } : {}),
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  clearNoillirkVersionCache()
  const loaded = await noillirkForDay('2026-12-19')
  const prompt0 = loaded.prompts[0]!

  const partialMiss = resolveNoillirkRoundAction({
    action: 'submit',
    remainingMs: 24_000,
    prompt: prompt0,
    rawGuess: 'Strawberry sorbet',
  })
  assert.deepEqual(partialMiss, {
    kind: 'rejected',
    guess: 'Strawberry sorbet',
    verified: false,
    knownCount: 11,
  })

  const retryHit = resolveNoillirkRoundAction({
    action: 'submit',
    remainingMs: 21_500,
    prompt: prompt0,
    rawGuess: 'Cookie dough ice cream',
  })
  assert.deepEqual(retryHit, {
    kind: 'complete',
    reason: 'answer',
    guess: 'Cookie dough ice cream',
  })

  const answers: (string | null)[] = ['Cookie dough ice cream', ...Array(9).fill(null)]
  const clientReplay = replayNoillirk(loaded, answers)
  assert.equal(typeof clientReplay, 'object')
  if (typeof clientReplay !== 'string') {
    assert.equal(clientReplay.score, 10)
    assert.equal(clientReplay.rounds[0]!.band, 0)
    assert.equal(clientReplay.rounds[0]!.points, 10)
  }

  // Case 1: Live results change after boardVersion was issued and memory cache clears.
  liveMode = 'changed'
  clearNoillirkVersionCache()
  const serverAfterChange = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({
      answers,
      boardVersion: loaded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof serverAfterChange === 'object' ? serverAfterChange.score : -1, 10)

  // Case 2: Live results become unavailable (HTTP 503) after boardVersion was issued and memory cache clears.
  liveMode = 'unavailable'
  clearNoillirkVersionCache()
  const coldUnavailable = await noillirkForDay('2026-12-19', loaded.boardVersion)
  assert.equal(coldUnavailable.boardVersion, loaded.boardVersion)
  const serverAfterOutage = await noillirkVerifier.check(
    '2026-12-19',
    noillirkVerifier.moves.parse({
      answers,
      boardVersion: loaded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof serverAfterOutage === 'object' ? serverAfterOutage.score : -1, 10)
})

test('Noillirk scores confirmed off-board answers at 10 x weight across rounds (Dec 23/24 shapes), allows retry, and keeps pinned saves', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  const dec23Board = {
    ...todayFixture,
    editionId: 70,
    sourceDate: '2026-12-23',
    sourceUrl: 'https://crowdict.com/archive/70',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        ...p,
        id: `d23-${idx}`,
        text: `Dec 23 prompt ${idx + 1}`,
      })),
    },
  }
  const dec24Board = {
    ...todayFixture,
    editionId: 71,
    sourceDate: '2026-12-24',
    sourceUrl: 'https://crowdict.com/archive/71',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        ...p,
        id: `d24-${idx}`,
        text: `Dec 24 prompt ${idx + 1}`,
      })),
    },
  }
  const onceExamples = [
    'Battenberg cake',
    'Campbell Islands Teal',
    "Ass Kickin'",
    null,
    'American Town',
    null,
    'All Good Things',
    'Cognitive scientist',
    'Amethyst',
    'A Game of Thrones: The Board Game',
  ]

  let dec23ResultsDown = false
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-23.json')) return Response.json(dec23Board)
    if (url.endsWith('/crowdict/2026-12-24.json')) return Response.json(dec24Board)
    if (url.endsWith('/api/results/2026-12-23')) {
      if (dec23ResultsDown) return new Response(null, { status: 503 })
      return Response.json({
        date: '2026-12-23',
        number: 70,
        players: 145514,
        prompts: dec23Board.payload.prompts.map((p, idx) => ({
          id: p.id,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 500, share: 50 }],
          once: onceExamples[idx] ?? null,
        })),
      })
    }
    if (url.endsWith('/api/results/2026-12-24')) return new Response(null, { status: 404 })
    return new Response(null, { status: 404 })
  })

  clearNoillirkVersionCache()
  const loaded24 = await noillirkForDay('2026-12-24')
  const cov24 = noillirkEditionCoverage(loaded24.prompts)
  assert.equal(cov24.complete, false)
  assert.equal(cov24.offBoardEntries, 0)
  assert.deepEqual(
    resolveNoillirkRoundAction({
      action: 'submit',
      remainingMs: 20_000,
      prompt: loaded24.prompts[0]!,
      rawGuess: 'Unlisted off-board answer',
    }),
    { kind: 'rejected', guess: 'Unlisted off-board answer', verified: false, knownCount: 10 },
  )

  clearNoillirkVersionCache()
  const loaded23 = await noillirkForDay('2026-12-23')
  const cov23 = noillirkEditionCoverage(loaded23.prompts)
  assert.equal(cov23.complete, false)
  assert.equal(cov23.offBoardEntries, 8)

  // Pick one confirmed off-board `once` answer at each multiplier tier (1x, 2x, 3x, 4x) -> 10 + 20 + 30 + 40 = 100.
  const weightedOffBoard: (string | null)[] = [
    onceExamples[0]!,
    null,
    onceExamples[2]!,
    null,
    null,
    null,
    onceExamples[6]!,
    null,
    onceExamples[8]!,
    null,
  ]
  const playerReplay = replayNoillirk(loaded23, weightedOffBoard, 2)
  assert.notEqual(typeof playerReplay, 'string')
  if (typeof playerReplay !== 'string') {
    assert.equal(playerReplay.score, 100)
    assert.equal(playerReplay.rounds[0]!.points, 10)
    assert.equal(playerReplay.rounds[2]!.points, 20)
    assert.equal(playerReplay.rounds[6]!.points, 30)
    assert.equal(playerReplay.rounds[8]!.points, 40)
  }

  dec23ResultsDown = true
  clearNoillirkVersionCache()
  const serverReplay = await noillirkVerifier.check(
    '2026-12-23',
    noillirkVerifier.moves.parse({
      answers: weightedOffBoard,
      boardVersion: loaded23.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.deepEqual(serverReplay, {
    score: 100,
    stats: { n: 10, max: 2500, solved: true, sourceDate: '2026-12-23', puzzleId: '70' },
  })
})

test('Noillirk #1 prompt-only archive returns 503 no-store during results outage, loads on retry, and preserves pinned replay', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const archive1 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 1,
    sourceDate: '2026-10-15',
    sourceUrl: 'https://crowdict.com/archive/1',
    payload: {
      prompts: [
        { id: 'irish-county', text: 'Name a county of Ireland' },
        { id: 'greek-god', text: 'Name a god or goddess from Greek mythology' },
        { id: 'shakespeare-play', text: 'Name a play by Shakespeare' },
        { id: 'super-bowl-mvp', text: 'Name a Super Bowl MVP' },
        { id: 'spirit', text: 'Name a type of spirit or liquor' },
        { id: 'brass-woodwind-instrument', text: 'Name a wind instrument (brass or woodwind)' },
        { id: 'cloud-or-weather-term', text: 'Name a type of cloud or a weather phenomenon' },
        { id: 'nyc-neighborhood', text: 'Name a neighborhood in New York City' },
        { id: 'us-state-capital', text: 'Name the capital city of a US state' },
        { id: 'blood-or-heart-term', text: 'Name a part of the human heart or circulatory system' },
      ],
    },
  }
  const results1 = {
    date: '2026-10-15',
    number: 1,
    players: 6619,
    prompts: archive1.payload.prompts.map((p, idx) => ({
      ...p,
      top: [
        {
          name: idx === 0 ? 'Dublin' : idx === 1 ? 'Zeus' : idx === 2 ? 'Romeo and Juliet' : `Top-${idx}`,
          count: 3000,
          share: 75,
        },
      ],
      once: idx === 2 ? 'Antony and Cleopatra' : `Once-${idx}`,
    })),
  }
  const rawPromptOnlyVersion = crowdictBoardVersion(archive1.payload.prompts)

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  let resultsOutage = true
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-10-15.json')) return Response.json(archive1)
    if (url.endsWith('/api/results/2026-10-15')) {
      return resultsOutage ? new Response(null, { status: 503 }) : Response.json(results1)
    }
    return new Response(null, { status: 404 })
  })

  clearNoillirkVersionCache()
  // Fresh request during results 503 must fail with 503 + no-store and persist nothing.
  const outageRes = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-10-15'))
  assert.equal(outageRes.status, 503)
  assert.equal(outageRes.headers.get('cache-control'), 'no-store')
  assert.equal(rows.size, 0)

  // Old save pinned to the prompt-only boardVersion still opens and replays cleanly during the outage.
  const pinnedOldRes = await noillirkRouteGet(
    new Request(`http://localhost/api/daily/noillirk?d=2026-10-15&v=${rawPromptOnlyVersion}`),
  )
  assert.equal(pinnedOldRes.status, 200)
  const pinnedOldBody = (await pinnedOldRes.json()) as { puzzle: { boardVersion: string } }
  assert.equal(pinnedOldBody.puzzle.boardVersion, rawPromptOnlyVersion)
  const oldSaveScore = await noillirkVerifier.check(
    '2026-10-15',
    noillirkVerifier.moves.parse({
      answers: ['Dublin', ...Array(9).fill(null)],
      boardVersion: rawPromptOnlyVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof oldSaveScore === 'object' ? oldSaveScore.score : -1, 0)

  // Once Crowdict's results return, retrying the fresh request succeeds with scorable answers on all 10 prompts.
  resultsOutage = false
  clearNoillirkVersionCache()
  const recoveredRes = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-10-15'))
  assert.equal(recoveredRes.status, 200)
  const recoveredBody = (await recoveredRes.json()) as {
    day: string
    sourceDate: string
    puzzle: {
      editionId: number
      boardVersion: string
      prompts: Parameters<typeof noillirkEditionCoverage>[0]
    }
  }
  assert.equal(recoveredBody.day, '2026-10-15')
  assert.equal(recoveredBody.sourceDate, '2026-10-15')
  assert.equal(recoveredBody.puzzle.editionId, 1)
  assert.equal(recoveredBody.puzzle.prompts.length, 10)
  assert.ok(recoveredBody.puzzle.prompts.every((p) => (p.top?.length ?? 0) > 0))

  // Pinned replay against the recovered boardVersion stays deterministic even across cold restarts and later outages.
  const answers: (string | null)[] = ['Dublin', null, 'Antony and Cleopatra', ...Array(7).fill(null)]
  const expectedScore = 100 + 20 // Round 1 #1 (100 * 1x) + Round 3 off-board once (10 * 2x)
  resultsOutage = true
  clearNoillirkVersionCache()
  const pinnedRecoveredRes = await noillirkRouteGet(
    new Request(`http://localhost/api/daily/noillirk?d=2026-10-15&v=${recoveredBody.puzzle.boardVersion}`),
  )
  assert.equal(pinnedRecoveredRes.status, 200)
  const pinnedVerified = await noillirkVerifier.check(
    '2026-10-15',
    noillirkVerifier.moves.parse({
      answers,
      boardVersion: recoveredBody.puzzle.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.deepEqual(pinnedVerified, {
    score: expectedScore,
    stats: { n: 10, max: 2500, solved: true, sourceDate: '2026-10-15', puzzleId: '1' },
  })
})

test('Noillirk requires 10 scorable rounds in published order, rejects partial/mismatched results with 503 no-store, and recovers on retry', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const archive1 = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 1,
    sourceDate: '2026-10-15',
    sourceUrl: 'https://crowdict.com/archive/1',
    payload: {
      prompts: [
        { id: 'irish-county', text: 'Name a county of Ireland' },
        { id: 'greek-god', text: 'Name a god or goddess from Greek mythology' },
        { id: 'shakespeare-play', text: 'Name a play by Shakespeare' },
        { id: 'super-bowl-mvp', text: 'Name a Super Bowl MVP' },
        { id: 'spirit', text: 'Name a type of spirit or liquor' },
        { id: 'brass-woodwind-instrument', text: 'Name a wind instrument (brass or woodwind)' },
        { id: 'cloud-or-weather-term', text: 'Name a type of cloud or a weather phenomenon' },
        { id: 'nyc-neighborhood', text: 'Name a neighborhood in New York City' },
        { id: 'us-state-capital', text: 'Name the capital city of a US state' },
        { id: 'blood-or-heart-term', text: 'Name a part of the human heart or circulatory system' },
      ],
    },
  }
  const canonicalResults = archive1.payload.prompts.map((p, idx) => ({
    ...p,
    top: [
      {
        name: idx === 0 ? 'Dublin' : idx === 1 ? 'Zeus' : idx === 2 ? 'Romeo and Juliet' : `Top-${idx}`,
        count: 3000,
        share: 75,
      },
    ],
    once: idx === 2 ? 'Antony and Cleopatra' : `Once-${idx}`,
  }))
  const expectedBoardVersion = crowdictBoardVersion(
    archive1.payload.prompts.map((p, idx) => ({
      ...p,
      top: canonicalResults[idx]!.top,
      once: canonicalResults[idx]!.once,
    })),
  )

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  let resultsMode: 'single-round' | 'short-array' | 'mismatched-id' | 'reordered' | 'canonical' = 'single-round'
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-10-15.json')) return Response.json(archive1)
    if (url.endsWith('/api/results/2026-10-15')) {
      if (resultsMode === 'single-round') {
        return Response.json({
          date: '2026-10-15',
          number: 1,
          players: 6619,
          prompts: canonicalResults.map((p, idx) => (idx === 0 ? p : { id: p.id, text: p.text })),
        })
      }
      if (resultsMode === 'short-array') {
        return Response.json({
          date: '2026-10-15',
          number: 1,
          players: 6619,
          prompts: canonicalResults.slice(0, 5),
        })
      }
      if (resultsMode === 'mismatched-id') {
        return Response.json({
          date: '2026-10-15',
          number: 1,
          players: 6619,
          prompts: canonicalResults.map((p, idx) => (idx === 0 ? { ...p, id: 'unfamiliar-prompt-id' } : p)),
        })
      }
      if (resultsMode === 'reordered') {
        return Response.json({
          date: '2026-10-15',
          number: 1,
          players: 6619,
          prompts: [...canonicalResults].reverse().map((p) => ({ ...p, text: `Reordered: ${p.text}` })),
        })
      }
      return Response.json({
        date: '2026-10-15',
        number: 1,
        players: 6619,
        prompts: canonicalResults,
      })
    }
    return new Response(null, { status: 404 })
  })

  // 1. Partial results (only 1 of 10 scorable prompts) must return 503 with Cache-Control: no-store and persist nothing.
  clearNoillirkVersionCache()
  resultsMode = 'single-round'
  const singleRoundRes = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-10-15'))
  assert.equal(singleRoundRes.status, 503)
  assert.equal(singleRoundRes.headers.get('cache-control'), 'no-store')
  assert.equal(rows.size, 0)

  // 2. Partial results (< 10 prompts in array) must also return 503 with Cache-Control: no-store.
  clearNoillirkVersionCache()
  resultsMode = 'short-array'
  const shortArrayRes = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-10-15'))
  assert.equal(shortArrayRes.status, 503)
  assert.equal(shortArrayRes.headers.get('cache-control'), 'no-store')
  assert.equal(rows.size, 0)

  // 3. Mismatched results (unfamiliar prompt ID) must return 503 with Cache-Control: no-store.
  clearNoillirkVersionCache()
  resultsMode = 'mismatched-id'
  const mismatchedRes = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-10-15'))
  assert.equal(mismatchedRes.status, 503)
  assert.equal(mismatchedRes.headers.get('cache-control'), 'no-store')
  assert.equal(rows.size, 0)

  // 4. Reordered results match by prompt ID and preserve the archived order, text, multipliers, and boardVersion.
  clearNoillirkVersionCache()
  resultsMode = 'reordered'
  const reorderedRes = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-10-15'))
  assert.equal(reorderedRes.status, 200)
  const reorderedBody = (await reorderedRes.json()) as {
    puzzle: {
      boardVersion: string
      prompts: { id: string; text: string }[]
    }
  }
  assert.equal(reorderedBody.puzzle.boardVersion, expectedBoardVersion)
  assert.deepEqual(
    reorderedBody.puzzle.prompts.map((p) => ({ id: p.id, text: p.text })),
    archive1.payload.prompts,
  )

  // 5. Recovery on retry when canonical results arrive produces the identical boardVersion and replays deterministically.
  clearNoillirkVersionCache()
  resultsMode = 'canonical'
  const recoveredRes = await noillirkRouteGet(new Request('http://localhost/api/daily/noillirk?d=2026-10-15'))
  assert.equal(recoveredRes.status, 200)
  const recoveredBody = (await recoveredRes.json()) as {
    puzzle: {
      boardVersion: string
      prompts: { id: string; text: string }[]
    }
  }
  assert.equal(recoveredBody.puzzle.boardVersion, expectedBoardVersion)
  assert.deepEqual(
    recoveredBody.puzzle.prompts.map((p) => ({ id: p.id, text: p.text })),
    archive1.payload.prompts,
  )

  // Replay with the original boardVersion stays identical even if results later become mismatched/outage.
  resultsMode = 'mismatched-id'
  clearNoillirkVersionCache()
  const replayed = await noillirkVerifier.check(
    '2026-10-15',
    noillirkVerifier.moves.parse({
      answers: ['Dublin', null, 'Antony and Cleopatra', ...Array(7).fill(null)],
      boardVersion: expectedBoardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.deepEqual(replayed, {
    score: 120,
    stats: { n: 10, max: 2500, solved: true, sourceDate: '2026-10-15', puzzleId: '1' },
  })
})

test('Noillirk upgrades top-five archives to a verified 10-entry results board, preserves old boardVersion replays, and leaves mismatched prompt IDs intact', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  // Archive with 5 `top` entries per prompt (like Daily #1/#47) before the 10-entry results board arrives.
  const top5Archive = {
    format: 'publisher-edition/v1' as const,
    game: 'crowdict' as const,
    editionId: 72,
    sourceDate: '2026-12-25',
    sourceUrl: 'https://crowdict.com/archive/72',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        id: `t5-${idx}`,
        text: p.text,
        top: p.board!.slice(0, 5).map((entry, rIdx) => ({
          name: entry.canonical,
          count: 500 - rIdx * 50,
          share: 50 - rIdx * 5,
        })),
        once: null,
      })),
    },
  }
  // Archive with 5 `board` entries per prompt (only ranks 1-5) on a separate date.
  const board5Archive = {
    ...top5Archive,
    editionId: 73,
    sourceDate: '2026-12-26',
    sourceUrl: 'https://crowdict.com/archive/73',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        id: `b5-${idx}`,
        text: p.text,
        board: p.board!.slice(0, 5),
        once: null,
      })),
    },
  }

  const rawTop5Version = crowdictBoardVersion(top5Archive.payload.prompts)
  const rawBoard5Version = crowdictBoardVersion(board5Archive.payload.prompts)

  let resultsMode: 'top5-with-once' | 'full-10' | 'mismatched-one' | 'mismatched-all' = 'top5-with-once'
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-25.json')) return Response.json(top5Archive)
    if (url.endsWith('/crowdict/2026-12-26.json')) return Response.json(board5Archive)
    if (url.endsWith('/api/results/2026-12-25')) {
      if (resultsMode === 'top5-with-once') {
        return Response.json({
          date: '2026-12-25',
          number: 72,
          players: 95000,
          prompts: top5Archive.payload.prompts.map((p, idx) => ({
            ...p,
            once: idx === 0 ? 'Rare Sample' : null,
          })),
        })
      }
      if (resultsMode === 'mismatched-one') {
        return Response.json({
          date: '2026-12-25',
          number: 72,
          players: 100000,
          prompts: todayPuzzle.prompts.map((p, idx) => ({
            id: idx === 0 ? 'wrong-prompt-id' : `t5-${idx}`,
            text: p.text,
            board: p.board,
          })),
        })
      }
      if (resultsMode === 'mismatched-all') {
        return Response.json({
          date: '2026-12-25',
          number: 72,
          players: 100000,
          prompts: todayPuzzle.prompts.map((p, idx) => ({
            id: `other-${idx}`,
            text: p.text,
            board: p.board,
          })),
        })
      }
      return Response.json({
        date: '2026-12-25',
        number: 72,
        players: 100000,
        prompts: todayPuzzle.prompts.map((p, idx) => ({
          id: `t5-${idx}`,
          text: p.text,
          board: p.board,
          crowd: p.crowd,
          others: p.others,
        })),
      })
    }
    if (url.endsWith('/api/results/2026-12-26')) {
      return Response.json({
        date: '2026-12-26',
        number: 73,
        players: 100000,
        prompts: todayPuzzle.prompts.map((p, idx) => ({
          id: `b5-${idx}`,
          text: p.text,
          board: p.board,
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  // 1. Issue a run while only top-5 results are live.
  clearNoillirkVersionCache()
  resultsMode = 'top5-with-once'
  const earlyLoaded = await noillirkForDay('2026-12-25')
  assert.equal(noillirkPromptCoverage(earlyLoaded.prompts[0]!).boardEntries, 5)
  assert.equal(noillirkPromptCoverage(earlyLoaded.prompts[0]!).top10Entries, 0)

  // 2. When a matching 10-entry results board arrives, fresh loads upgrade all 10 entries per prompt.
  clearNoillirkVersionCache()
  resultsMode = 'full-10'
  const upgraded = await noillirkForDay('2026-12-25')
  assert.notEqual(upgraded.boardVersion, rawTop5Version)
  assert.notEqual(upgraded.boardVersion, earlyLoaded.boardVersion)
  for (const prompt of upgraded.prompts) {
    const cov = noillirkPromptCoverage(prompt)
    assert.equal(cov.boardEntries, 10)
    assert.equal(cov.top5Entries, 5)
    assert.equal(cov.top10Entries, 5)
    assert.equal(cov.hasTop10, true)
  }

  // Rank 6 (first band-1 entry) scores 25 x round multiplier on fresh replay and server verifier.
  const rank6Round0 = todayPuzzle.prompts[0]!.board!.find((b) => b.band === 1)!.canonical
  const rank6Round2 = todayPuzzle.prompts[2]!.board!.find((b) => b.band === 1)!.canonical
  const rank6Round5 = todayPuzzle.prompts[5]!.board!.find((b) => b.band === 1)!.canonical
  const rank6Round8 = todayPuzzle.prompts[8]!.board!.find((b) => b.band === 1)!.canonical
  const rank6Answers: (string | null)[] = [
    rank6Round0,
    null,
    rank6Round2,
    null,
    null,
    rank6Round5,
    null,
    null,
    rank6Round8,
    null,
  ]
  const freshClient = replayNoillirk(upgraded, rank6Answers, 2)
  assert.notEqual(typeof freshClient, 'string')
  if (typeof freshClient !== 'string') {
    assert.equal(freshClient.rounds[0]!.points, 25)
    assert.equal(freshClient.rounds[2]!.points, 50)
    assert.equal(freshClient.rounds[5]!.points, 75)
    assert.equal(freshClient.rounds[8]!.points, 100)
    assert.equal(freshClient.score, 250)
  }
  clearNoillirkVersionCache()
  const freshServer = await noillirkVerifier.check(
    '2026-12-25',
    noillirkVerifier.moves.parse({
      answers: rank6Answers,
      boardVersion: upgraded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof freshServer === 'object' ? freshServer.score : -1, 250)

  // 3. Previously issued boardVersions (both raw top-5 and early top-5-with-once) still replay rank 6 at 0 points.
  clearNoillirkVersionCache()
  const rawReplayed = await noillirkVerifier.check(
    '2026-12-25',
    noillirkVerifier.moves.parse({
      answers: rank6Answers,
      boardVersion: rawTop5Version,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof rawReplayed === 'object' ? rawReplayed.score : -1, 0)

  clearNoillirkVersionCache()
  const earlyReplayed = await noillirkVerifier.check(
    '2026-12-25',
    noillirkVerifier.moves.parse({
      answers: rank6Answers,
      boardVersion: earlyLoaded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof earlyReplayed === 'object' ? earlyReplayed.score : -1, 0)

  // 4. A 5-entry `board` archive also upgrades to 10 scorable entries when 10-entry results arrive.
  clearNoillirkVersionCache()
  const upgradedBoard5 = await noillirkForDay('2026-12-26')
  assert.notEqual(upgradedBoard5.boardVersion, rawBoard5Version)
  assert.equal(noillirkPromptCoverage(upgradedBoard5.prompts[0]!).boardEntries, 10)
  const board5Rank6 = await noillirkVerifier.check(
    '2026-12-26',
    noillirkVerifier.moves.parse({
      answers: rank6Answers,
      boardVersion: upgradedBoard5.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof board5Rank6 === 'object' ? board5Rank6.score : -1, 250)

  // 5. Mismatched prompt IDs leave the archive intact (both partial mismatch and full mismatch).
  clearNoillirkVersionCache()
  resultsMode = 'mismatched-one'
  const partialMismatch = await noillirkForDay('2026-12-25')
  assert.equal(noillirkPromptCoverage(partialMismatch.prompts[0]!).boardEntries, 5)
  assert.equal(noillirkPromptCoverage(partialMismatch.prompts[0]!).top10Entries, 0)
  assert.equal(scoreNoillirkRound(partialMismatch.prompts[0]!, 0, rank6Round0).points, 0)
  assert.equal(noillirkPromptCoverage(partialMismatch.prompts[2]!).boardEntries, 10)

  clearNoillirkVersionCache()
  resultsMode = 'mismatched-all'
  const fullMismatch = await noillirkForDay('2026-12-25')
  assert.equal(fullMismatch.boardVersion, rawTop5Version)
  assert.ok(fullMismatch.prompts.every((p) => noillirkPromptCoverage(p).boardEntries === 5))
})

test('Noillirk reports partial, missing, and complete coverage separately across partial, mixed, and short boards', () => {
  // 1. Synthetic edition with only 1 top-five entry and 1 rank 6-10 entry per prompt must NOT claim "ranks 1–10 verified".
  const sparseSyntheticPrompts = Array.from({ length: 10 }, (_, idx) => ({
    id: `sparse-${idx}`,
    text: `Sparse prompt ${idx}`,
    board: [
      { aid: 1, canonical: `Top1-${idx}`, band: 4 as const },
      { aid: 6, canonical: `Rank6-${idx}`, band: 1 as const },
    ],
  }))
  const sparsePromptCov = noillirkPromptCoverage(sparseSyntheticPrompts[0]!)
  assert.equal(sparsePromptCov.complete, false)
  assert.equal(sparsePromptCov.hasTop10, false)
  assert.equal(sparsePromptCov.top5Status, 'partial')
  assert.equal(sparsePromptCov.top10Status, 'partial')
  assert.equal(sparsePromptCov.offBoardStatus, 'missing')
  assert.deepEqual(sparsePromptCov.bandStatus, {
    0: 'missing',
    1: 'partial',
    2: 'missing',
    3: 'missing',
    4: 'complete',
  })

  const sparseEditionCov = noillirkEditionCoverage(sparseSyntheticPrompts)
  assert.equal(sparseEditionCov.complete, false)
  assert.equal(sparseEditionCov.hasTop10, false)
  assert.equal(sparseEditionCov.top5Prompts, 0)
  assert.equal(sparseEditionCov.top10Prompts, 0)
  assert.equal(sparseEditionCov.top5Status, 'partial')
  assert.equal(sparseEditionCov.top10Status, 'partial')
  assert.equal(sparseEditionCov.offBoardStatus, 'missing')

  const sparseNotice = formatNoillirkEditionCoverageNotice(sparseEditionCov)
  assert.ok(sparseNotice)
  assert.ok(!sparseNotice.includes('ranks 1–10'))
  assert.ok(!sparseNotice.includes('verifies ranks 1–5'))
  assert.ok(sparseNotice.includes('partial coverage of ranks 1–5 (50–100 pts) and ranks 6–10 (Top 10, 25 pts)'))
  assert.deepEqual(noillirkEditionBandStatus(4, sparseEditionCov), { status: 'verified', suffix: null })
  assert.deepEqual(noillirkEditionBandStatus(3, sparseEditionCov), { status: 'missing', suffix: 'missing' })
  assert.deepEqual(noillirkEditionBandStatus(2, sparseEditionCov), { status: 'missing', suffix: 'missing' })
  assert.deepEqual(noillirkEditionBandStatus(1, sparseEditionCov), {
    status: 'partial',
    suffix: 'ranks 6–10 partial',
  })
  assert.deepEqual(noillirkEditionBandStatus(0, sparseEditionCov), { status: 'missing', suffix: 'not published' })

  const sparseRetry = formatNoillirkUnverifiedGuessError('Guess', 2, sparsePromptCov)
  assert.ok(!sparseRetry.includes('ranks 1–10'))
  assert.ok(sparseRetry.includes('2 confirmed answers (partial ranks 1–5, partial ranks 6–10)'))
  assert.ok(sparseRetry.includes('remaining ranks 1–5 (50–100 pts)'))
  assert.ok(sparseRetry.includes('remaining ranks 6–10 (25 pts)'))

  // 2. Real Daily #1 shape (5 ranked answers + 1 off-board sample per prompt) reports verified 1-5, missing 6-10, partial off-board.
  const daily1ShapePrompts = Array.from({ length: 10 }, (_, idx) => ({
    id: `d1-${idx}`,
    text: `Daily 1 prompt ${idx}`,
    top: [
      { name: `A1-${idx}`, count: 1000, share: 70 },
      { name: `A2-${idx}`, count: 100, share: 10 },
      { name: `A3-${idx}`, count: 80, share: 8 },
      { name: `A4-${idx}`, count: 50, share: 5 },
      { name: `A5-${idx}`, count: 20, share: 2 },
    ],
    once: `Sample-${idx}`,
  }))
  const daily1Cov = noillirkEditionCoverage(daily1ShapePrompts)
  assert.equal(daily1Cov.top5Status, 'complete')
  assert.equal(daily1Cov.top10Status, 'missing')
  assert.equal(daily1Cov.offBoardStatus, 'partial')
  assert.equal(daily1Cov.hasTop10, false)
  assert.equal(daily1Cov.offBoardEntries, 10)
  assert.deepEqual(noillirkEditionBandStatus(1, daily1Cov), { status: 'missing', suffix: 'ranks 6–10 missing' })
  assert.deepEqual(noillirkEditionBandStatus(0, daily1Cov), { status: 'partial', suffix: '10 confirmed' })

  // 3. Mixed boards (5 prompts with 10 entries + 5 prompts with top-5 only) report partial ranks 6-10.
  const mixedPrompts = todayPuzzle.prompts.map((p, idx) => (idx < 5 ? p : { ...p, board: p.board!.slice(0, 5) }))
  const mixedCov = noillirkEditionCoverage(mixedPrompts)
  assert.equal(mixedCov.top5Status, 'complete')
  assert.equal(mixedCov.top10Status, 'partial')
  assert.equal(mixedCov.top5Prompts, 10)
  assert.equal(mixedCov.top10Prompts, 5)
  assert.equal(mixedCov.hasTop10, false)
  assert.deepEqual(noillirkEditionBandStatus(1, mixedCov), { status: 'partial', suffix: 'ranks 6–10 partial' })
  const mixedNotice = formatNoillirkEditionCoverageNotice(mixedCov)
  assert.ok(mixedNotice)
  assert.ok(mixedNotice.includes('verifies ranks 1–5 (50–100 pts) with partial ranks 6–10 (Top 10, 25 pts)'))

  // 4. Short boards with confirmed completeness (e.g. distinct <= 4 or distinct = 7) report complete coverage across all bands.
  const shortComplete4 = {
    id: 'short-4',
    text: 'Short 4 prompt',
    distinct: 4,
    board: [
      { aid: 1, canonical: 'One', band: 4 as const },
      { aid: 2, canonical: 'Two', band: 3 as const },
      { aid: 3, canonical: 'Three', band: 3 as const },
      { aid: 4, canonical: 'Four', band: 2 as const },
    ],
    accepted: [] as string[],
    acceptedComplete: true,
  }
  const shortComplete7 = {
    id: 'short-7',
    text: 'Short 7 prompt',
    distinct: 7,
    board: [
      { aid: 1, canonical: 'One', band: 4 as const },
      { aid: 2, canonical: 'Two', band: 3 as const },
      { aid: 3, canonical: 'Three', band: 3 as const },
      { aid: 4, canonical: 'Four', band: 2 as const },
      { aid: 5, canonical: 'Five', band: 2 as const },
      { aid: 6, canonical: 'Six', band: 1 as const },
      { aid: 7, canonical: 'Seven', band: 1 as const },
    ],
    accepted: [] as string[],
    acceptedComplete: true,
  }
  for (const shortPrompt of [shortComplete4, shortComplete7]) {
    const cov = noillirkPromptCoverage(shortPrompt)
    assert.equal(cov.complete, true)
    assert.equal(cov.hasTop10, true)
    assert.equal(cov.top5Status, 'complete')
    assert.equal(cov.top10Status, 'complete')
    assert.equal(cov.offBoardStatus, 'complete')
  }
  const shortEditionCov = noillirkEditionCoverage(
    Array.from({ length: 10 }, (_, idx) => ({ ...(idx % 2 === 0 ? shortComplete4 : shortComplete7), id: `sc-${idx}` })),
  )
  assert.equal(shortEditionCov.complete, true)
  assert.equal(shortEditionCov.hasTop10, true)
  assert.equal(formatNoillirkEditionCoverageNotice(shortEditionCov), null)
  for (const bandId of [0, 1, 2, 3, 4] as const) {
    assert.deepEqual(noillirkEditionBandStatus(bandId, shortEditionCov), { status: 'verified', suffix: null })
  }

  // Without confirmed completeness, a 4-entry board stays partial on ranks 1-5 and missing on ranks 6-10.
  const unconfirmedShort4 = { ...shortComplete4, acceptedComplete: false }
  const unconfirmedShortCov = noillirkPromptCoverage(unconfirmedShort4)
  assert.equal(unconfirmedShortCov.complete, false)
  assert.equal(unconfirmedShortCov.hasTop10, false)
  assert.equal(unconfirmedShortCov.top5Status, 'partial')
  assert.equal(unconfirmedShortCov.top10Status, 'missing')

  assert.equal(formatNoillirkCoverageSummary(shortEditionCov), 'All accepted answers verified')
  assert.equal(formatNoillirkCoverageSummary(daily1Cov), 'Ranks 1–5 verified · 6–10 missing · 10 off-board confirmed')
  assert.equal(formatNoillirkCoverageSummary(mixedCov), 'Ranks 1–5 verified · 6–10 partial · off-board missing')
  assert.equal(formatNoillirkCoverageSummary(sparseEditionCov), 'Ranks 1–5 partial · 6–10 partial · off-board missing')
})

test('Noillirk preserves confirmed off-board answers when upgrading a 5-ranked board to ranks 1–10 and keeps original boardVersion replayable after cache clear', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  // Schema-valid archive: 5 ranked answers (ranks 1-5) + 1 confirmed off-board answer (band: 0) per prompt,
  // including an aid that collides with rank 6 in the incoming results board.
  const fivePlusOneArchive = validatePublisherEdition('crowdict', '2026-12-27', {
    format: 'publisher-edition/v1',
    game: 'crowdict',
    editionId: 74,
    sourceDate: '2026-12-27',
    sourceUrl: 'https://crowdict.com/archive/74',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        id: `p74-${idx}`,
        text: p.text,
        board: [
          ...p.board!.slice(0, 5),
          {
            aid: p.board![5]!.aid,
            canonical: `Confirmed Offboard ${idx}`,
            band: 0 as const,
          },
        ],
      })),
    },
  })
  const parsedArchive = crowdictEdition.parse(fivePlusOneArchive.payload)
  const originalVersion = crowdictBoardVersion(parsedArchive.prompts)

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-27.json')) return Response.json(fivePlusOneArchive)
    if (url.endsWith('/api/results/2026-12-27')) {
      return Response.json({
        date: '2026-12-27',
        number: 74,
        players: 120000,
        prompts: todayPuzzle.prompts.map((p, idx) => ({
          id: `p74-${idx}`,
          text: p.text,
          board: p.board,
          crowd: p.crowd,
          others: p.others,
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  clearNoillirkVersionCache()
  const upgraded = await noillirkForDay('2026-12-27')
  assert.notEqual(upgraded.boardVersion, originalVersion)

  for (let i = 0; i < upgraded.prompts.length; i++) {
    const prompt = upgraded.prompts[i]!
    const cov = noillirkPromptCoverage(prompt)
    assert.equal(cov.boardEntries, 10)
    assert.equal(cov.top5Entries, 5)
    assert.equal(cov.top10Entries, 5)
    assert.equal(cov.offBoardEntries, 1)
    assert.equal(new Set(prompt.board!.map((entry) => entry.aid)).size, prompt.board!.length)
    assert.equal(scoreNoillirkRound(prompt, i, `Confirmed Offboard ${i}`).base, 10)
    assert.equal(scoreNoillirkRound(prompt, i, prompt.board!.find((b) => b.band === 1)!.canonical).base, 25)
  }

  // Score both confirmed off-board (10 * weight) and ranks 6-10 (25 * weight) across 1x, 2x, 3x, 4x rounds:
  // r0 (1x): off-board = 10, r1 (1x): rank6 = 25, r2 (2x): off-board = 20, r3 (2x): rank6 = 50,
  // r5 (3x): off-board = 30, r6 (3x): rank6 = 75, r8 (4x): off-board = 40, r9 (4x): rank6 = 100 -> 350 pts.
  const rank6 = (idx: number) => upgraded.prompts[idx]!.board!.find((b) => b.band === 1)!.canonical
  const mixedAnswers: (string | null)[] = [
    'Confirmed Offboard 0',
    rank6(1),
    'Confirmed Offboard 2',
    rank6(3),
    null,
    'Confirmed Offboard 5',
    rank6(6),
    null,
    'Confirmed Offboard 8',
    rank6(9),
  ]

  const clientUpgraded = replayNoillirk(upgraded, mixedAnswers, 2)
  assert.notEqual(typeof clientUpgraded, 'string')
  if (typeof clientUpgraded !== 'string') {
    assert.deepEqual(
      clientUpgraded.rounds.map((r) => r.points),
      [10, 25, 20, 50, 0, 30, 75, 0, 40, 100],
    )
    assert.equal(clientUpgraded.score, 350)
  }

  clearNoillirkVersionCache()
  const serverUpgraded = await noillirkVerifier.check(
    '2026-12-27',
    noillirkVerifier.moves.parse({
      answers: mixedAnswers,
      boardVersion: upgraded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof serverUpgraded === 'object' ? serverUpgraded.score : -1, 350)

  // After clearing the cache, the original archive boardVersion still replays off-board answers (10 * weight)
  // and leaves ranks 6-10 unscored (0) -> 10 + 20 + 30 + 40 = 100 pts.
  clearNoillirkVersionCache()
  const originalLoaded = await noillirkForDay('2026-12-27', originalVersion)
  assert.equal(originalLoaded.boardVersion, originalVersion)
  clearNoillirkVersionCache()
  const serverOriginal = await noillirkVerifier.check(
    '2026-12-27',
    noillirkVerifier.moves.parse({
      answers: mixedAnswers,
      boardVersion: originalVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof serverOriginal === 'object' ? serverOriginal.score : -1, 100)
})

test('Noillirk avoids allocating duplicate answer IDs when merging incoming [1, 2, 10] with archived off-board [12, 1, 2]', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  const archiveWithCollisionIds = validatePublisherEdition('crowdict', '2026-12-28', {
    format: 'publisher-edition/v1',
    game: 'crowdict',
    editionId: 75,
    sourceDate: '2026-12-28',
    sourceUrl: 'https://crowdict.com/archive/75',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        id: `p75-${idx}`,
        text: p.text,
        board: [
          { aid: 0, canonical: `Archived Top ${idx}`, band: 4 as const },
          { aid: 12, canonical: `Off A ${idx}`, band: 0 as const },
          { aid: 1, canonical: `Off B ${idx}`, band: 0 as const },
          { aid: 2, canonical: `Off C ${idx}`, band: 0 as const },
        ],
      })),
    },
  })
  const parsedArchive = crowdictEdition.parse(archiveWithCollisionIds.payload)
  const originalVersion = crowdictBoardVersion(parsedArchive.prompts)

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-28.json')) return Response.json(archiveWithCollisionIds)
    if (url.endsWith('/api/results/2026-12-28')) {
      return Response.json({
        date: '2026-12-28',
        number: 75,
        players: 100000,
        prompts: todayPuzzle.prompts.map((p, idx) => ({
          id: `p75-${idx}`,
          text: p.text,
          board: [
            { aid: 1, canonical: `Incoming Top ${idx}`, band: 4 as const },
            { aid: 2, canonical: `Incoming Runner ${idx}`, band: 3 as const },
            { aid: 10, canonical: `Incoming Rank6 ${idx}`, band: 1 as const },
          ],
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  clearNoillirkVersionCache()
  const upgraded = await noillirkForDay('2026-12-28')
  assert.notEqual(upgraded.boardVersion, originalVersion)

  for (const prompt of upgraded.prompts) {
    const aids = prompt.board!.map((entry) => entry.aid)
    assert.deepEqual(aids, [1, 2, 10, 12, 11, 13])
    assert.equal(new Set(aids).size, aids.length)
  }

  // Verify 10 x weight for confirmed off-board answers (including the re-allocated IDs) and 25 x weight for ranks 6-10.
  const answers: (string | null)[] = [
    'Off A 0',
    'Incoming Rank6 1',
    'Off B 2',
    'Incoming Rank6 3',
    null,
    'Off C 5',
    'Incoming Rank6 6',
    null,
    'Off C 8',
    'Incoming Rank6 9',
  ]
  const clientUpgraded = replayNoillirk(upgraded, answers, 2)
  assert.notEqual(typeof clientUpgraded, 'string')
  if (typeof clientUpgraded !== 'string') {
    assert.deepEqual(
      clientUpgraded.rounds.map((r) => r.points),
      [10, 25, 20, 50, 0, 30, 75, 0, 40, 100],
    )
    assert.equal(clientUpgraded.score, 350)
  }

  clearNoillirkVersionCache()
  const serverUpgraded = await noillirkVerifier.check(
    '2026-12-28',
    noillirkVerifier.moves.parse({
      answers,
      boardVersion: upgraded.boardVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof serverUpgraded === 'object' ? serverUpgraded.score : -1, 350)

  // After clearing the cache, the old boardVersion still replays off-board answers at 10 * weight and ranks 6-10 at 0.
  clearNoillirkVersionCache()
  const reloadedOriginal = await noillirkForDay('2026-12-28', originalVersion)
  assert.equal(reloadedOriginal.boardVersion, originalVersion)
  clearNoillirkVersionCache()
  const serverOriginal = await noillirkVerifier.check(
    '2026-12-28',
    noillirkVerifier.moves.parse({
      answers,
      boardVersion: originalVersion,
      matcherVersion: 2,
    }) as never,
    {},
  )
  assert.equal(typeof serverOriginal === 'object' ? serverOriginal.score : -1, 100)
})

test('Noillirk #71-shape board scores ranks 6-10 at 25xweight, confirmed once at 10xweight, keeps unverified guesses open, and replays pinned boardVersion', async (t) => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const prevRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  t.after(() => {
    clearNoillirkVersionCache()
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
    if (prevRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevRoleKey
  })

  const rows = new Map<string, unknown>()
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let gameKey = ''
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'game') gameKey = value
        if (field === 'source_day') sourceDay = value
        return query
      },
      async maybeSingle() {
        const payload = rows.get(`${gameKey}:${sourceDay}`)
        return { data: payload ? { payload } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }) {
        const key = `${row.game}:${row.source_day}`
        if (!rows.has(key)) rows.set(key, row.payload)
        return { error: null }
      },
    }
    return query
  })

  const baseArchive = validatePublisherEdition('crowdict', '2026-12-24', {
    format: 'publisher-edition/v1',
    game: 'crowdict',
    editionId: 71,
    sourceDate: '2026-12-24',
    sourceUrl: 'https://crowdict.com/archive/71',
    payload: {
      prompts: todayPuzzle.prompts.map((p, idx) => ({
        id: `p71-${idx}`,
        text: p.text,
        board: p.board,
        crowd: p.crowd,
        others: p.others,
      })),
    },
  })
  const baseVersion = crowdictBoardVersion(crowdictEdition.parse(baseArchive.payload).prompts)
  const liveOnce = [
    'Abdus Salam',
    'Oyster blade',
    'Four-man bobsleigh',
    null,
    'Silver Maple',
    'Dandelion',
    'Ice Rink',
    'Bologna',
    'Red Velvet',
    'Zebra Finch',
  ]

  let includeLiveOnce = false
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/crowdict/2026-12-24.json')) return Response.json(baseArchive)
    if (url.endsWith('/api/results/2026-12-24')) {
      if (!includeLiveOnce) return new Response(null, { status: 404 })
      return Response.json({
        date: '2026-12-24',
        number: 71,
        players: 144410,
        prompts: todayPuzzle.prompts.map((p, idx) => ({
          id: `p71-${idx}`,
          text: p.text,
          top: [{ name: p.board![0]!.canonical, count: 1000, share: 50 }],
          once: liveOnce[idx] ?? null,
        })),
      })
    }
    return new Response(null, { status: 404 })
  })

  // Before next-day results arrive: ranks 1-10 verified, off-board missing.
  clearNoillirkVersionCache()
  const initialLoaded = await noillirkForDay('2026-12-24')
  assert.equal(initialLoaded.boardVersion, baseVersion)
  assert.equal(noillirkEditionCoverage(initialLoaded.prompts).offBoardStatus, 'missing')

  // After next-day results attach 9 confirmed `once` answers: off-board becomes partial (9 confirmed).
  includeLiveOnce = true
  clearNoillirkVersionCache()
  const enrichedLoaded = await noillirkForDay('2026-12-24')
  assert.notEqual(enrichedLoaded.boardVersion, baseVersion)
  const enrichedCov = noillirkEditionCoverage(enrichedLoaded.prompts)
  assert.equal(enrichedCov.offBoardStatus, 'partial')
  assert.equal(enrichedCov.offBoardEntries, 9)

  // Unverified guess leaves the round open for retry (clock keeps running).
  const retryOutcome = resolveNoillirkRoundAction({
    action: 'submit',
    remainingMs: 18_500,
    prompt: enrichedLoaded.prompts[0]!,
    rawGuess: 'Unlisted off-board answer',
  })
  assert.deepEqual(retryOutcome, {
    kind: 'rejected',
    guess: 'Unlisted off-board answer',
    verified: false,
    knownCount: 11,
  })

  // Ranks 6-10 score 25*weight and confirmed `once` scores 10*weight across multipliers [1, 1, 2, 3, 4].
  const rank6 = (i: number) => enrichedLoaded.prompts[i]!.board!.find((b) => b.band === 1)!.canonical
  const answers: (string | null)[] = [
    liveOnce[0]!, // 10 * 1 = 10
    rank6(1), // 25 * 1 = 25
    liveOnce[2]!, // 10 * 2 = 20
    rank6(3), // 25 * 2 = 50
    null,
    rank6(5), // 25 * 3 = 75
    liveOnce[6]!, // 10 * 3 = 30
    null,
    liveOnce[8]!, // 10 * 4 = 40
    rank6(9), // 25 * 4 = 100
  ]
  const clientRes = replayNoillirk(enrichedLoaded, answers, 2)
  assert.notEqual(typeof clientRes, 'string')
  if (typeof clientRes !== 'string') {
    assert.deepEqual(
      clientRes.rounds.map((r) => r.points),
      [10, 25, 20, 50, 0, 75, 30, 0, 40, 100],
    )
    assert.equal(clientRes.score, 350)
  }

  clearNoillirkVersionCache()
  const serverEnriched = await noillirkVerifier.check(
    '2026-12-24',
    noillirkVerifier.moves.parse({ answers, boardVersion: enrichedLoaded.boardVersion, matcherVersion: 2 }) as never,
    {},
  )
  assert.equal(typeof serverEnriched === 'object' ? serverEnriched.score : -1, 350)

  // Original saved boardVersion replays only the originally captured ranks 6-10 (25 + 50 + 75 + 100 = 250).
  clearNoillirkVersionCache()
  const serverPinnedOriginal = await noillirkVerifier.check(
    '2026-12-24',
    noillirkVerifier.moves.parse({ answers, boardVersion: baseVersion, matcherVersion: 2 }) as never,
    {},
  )
  assert.equal(typeof serverPinnedOriginal === 'object' ? serverPinnedOriginal.score : -1, 250)
})
