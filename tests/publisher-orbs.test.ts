/** Verifies the publisher date check, first-snapshot retention and the ranked replay without writing to the live database. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publisherOrbsDate, publisherOrbsForDay } from '../src/lib/daily/publisher-orbs'
import { VERIFIERS } from '../src/lib/daily/verify'
import { publisherOrbsPlayable } from '../src/lib/daily/publisher-orbs-play'
import {
  findOrbsAnswer,
  orbsDayCounts,
  orbsDone,
  orbsOrbCount,
  orbsResultMoves,
  orbsScored,
  orbsSize,
  orbsTyped,
  playOrbs,
  replayOrbs,
  type PublisherPuzzle,
} from '../src/lib/publisher-orbs'
import { supabaseAdmin } from '../src/lib/supabase'

test('the publisher archive accepts only real, published-range dates', () => {
  assert.equal(publisherOrbsDate('2026-04-17'), true)
  assert.equal(publisherOrbsDate('2026-04-16'), false)
  assert.equal(publisherOrbsDate('2026-02-30'), false)
  assert.equal(publisherOrbsDate('2099-01-01'), false)
})

test('Daily Orbs saves the exact edition once and rejects mismatched or unpublished responses', async (t) => {
  const day = '2026-11-25'
  const pair = { id: 'pair-1', itemA: 'Original prompt', itemB: 'Original answer', display: 'Original display text' }
  const puzzle = { id: 'puzzle-1', title: 'Publisher test fixture', type: 'bijection', pairs: [pair] }
  const edition = {
    dateKey: day,
    state: 'deja-vu',
    originalDate: '2026-11-24',
    puzzles: { orange: puzzle, green: puzzle, blue: puzzle, purple: puzzle },
    additionalSourceField: 'preserved',
  }
  let upstream = { ...edition, dateKey: '2026-11-24' }
  const snapshots = new Map<string, unknown>()
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, `https://api.dailyorbs.com/api/game-day?date=${day}`)
    return Response.json(upstream)
  })
  t.mock.method(supabaseAdmin, 'from', (table: string) => {
    assert.equal(table, 'daily_game_content')
    let sourceDay = ''
    const query = {
      select() {
        return query
      },
      eq(field: string, value: string) {
        if (field === 'source_day') sourceDay = value
        else assert.equal(value, 'publisher-orbs')
        return query
      },
      async maybeSingle() {
        const snapshot = snapshots.get(sourceDay)
        return { data: snapshot ? { payload: snapshot } : null, error: null }
      },
      async upsert(row: { game: string; source_day: string; payload: unknown }, policy: unknown) {
        assert.equal(row.game, 'publisher-orbs')
        assert.deepEqual(policy, { onConflict: 'game,source_day', ignoreDuplicates: true })
        if (!snapshots.has(row.source_day)) snapshots.set(row.source_day, row.payload)
        return { error: null }
      },
    }
    return query
  })

  await assert.rejects(publisherOrbsForDay(day), /did not return the published edition/)
  upstream = { ...edition, state: 'unavailable' }
  await assert.rejects(publisherOrbsForDay(day), /did not return the published edition/)
  assert.equal(snapshots.size, 0)
  upstream = edition
  const [first, second] = await Promise.all([publisherOrbsForDay(day), publisherOrbsForDay(day)])
  assert.deepEqual(first, second)
  assert.deepEqual(first.edition, edition)
  assert.equal(first.format, 'publisher-orbs-v1')
  upstream = { ...edition, additionalSourceField: 'changed' }
  assert.deepEqual(await publisherOrbsForDay(day), first)
  assert.equal(fetch.mock.callCount(), 3)
})

const base = { id: 'p', description: 'Fixture', starThresholds: [1, 2, 3] as [number, number, number] }
const fixture = {
  orange: {
    ...base,
    type: 'bijection',
    title: 'Matches',
    pairs: [
      { id: 'a', itemA: 'Maple', itemB: 'Tree' },
      { id: 'b', itemA: 'Quartz', itemB: 'Mineral' },
      { id: 'c', itemA: 'Trout', itemB: 'Fish' },
    ],
    neutralPairs: [{ itemA: 'Maple', itemB: 'Fish' }],
  },
  green: {
    ...base,
    type: 'categorization',
    title: 'Sorting',
    categories: ['Liquid', 'Solid'],
    items: [{ id: 's', text: 'Ice', category: 'Solid' }],
  },
  blue: {
    ...base,
    type: 'themed',
    title: 'Clues',
    clues: [{ id: 'w', hint: 'South American capital', answers: ['Bogotá'] }],
    aliases: { Bogotá: ['Santa Fe de Bogota'] },
  },
  purple: { ...base, type: 'long-list', title: 'List', answers: ['apple', 'pear', 'peach', 'mango'] },
} satisfies Record<string, PublisherPuzzle>

test('a round replays its attempts into correct answers, misses and its end', () => {
  const { orange, green, blue, purple } = fixture
  const matched = replayOrbs(orange, [
    ['Maple', 'Fish'],
    ['Maple', 'Mineral'],
    ['Maple', 'Tree'],
  ])
  assert.deepEqual([matched?.correct, matched?.misses], [['a'], 1])
  const spent = replayOrbs(orange, [
    ['Maple', 'Mineral'],
    ['Quartz', 'Tree'],
    ['Trout', 'Tree'],
  ])
  assert.ok(spent && orbsScored(orange, spent) && !orbsDone(orange, spent))
  // For fun once the lives are spent: an answer found does not score, attempts are not kept and `[]` ends the round.
  const fun = replayOrbs(orange, [...spent.moves!, ['Maple', 'Tree'], ['Quartz', 'Tree'], []])
  assert.deepEqual(
    [fun?.correct, fun?.scored, fun?.misses, fun?.moves?.length, fun?.ended, orbsOrbCount(orange, fun!)],
    [['a'], 0, 3, 3, true, 0],
  )
  assert.equal(replayOrbs(orange, [...spent.moves!, [], ['Maple', 'Tree']]), null)
  assert.equal(replayOrbs(green, [['missing', 'Solid']]), null)
  assert.deepEqual(replayOrbs(blue, [['w', 'santa fe de bogota']])?.correct, ['w'])
  const list = replayOrbs(purple, [['plum'], ['Apple'], ['apple'], []])
  assert.deepEqual([list?.correct, list?.misses, list?.ended], [['0'], 0, true])
  // For fun once all 3 orbs are earned: the round is not over, and a miss costs no life.
  const full = replayOrbs(orange, [
    ['Maple', 'Tree'],
    ['Quartz', 'Mineral'],
    ['Trout', 'Fish'],
  ])
  assert.ok(full && orbsDone(orange, full))
  const maxed = replayOrbs(purple, [['apple'], ['pear'], ['peach'], ['plum'], ['mango']])
  assert.deepEqual([maxed?.correct.length, maxed?.moves?.length, orbsOrbCount(purple, maxed!)], [4, 4, 3])
  const clues = { ...blue, starThresholds: [1, 1, 1] as [number, number, number] }
  const more = { id: 'x', hint: 'Fruit', answers: ['Apple'] }
  const themed = replayOrbs({ ...clues, clues: [...clues.clues, more] }, [
    ['w', 'Bogota'],
    ['x', 'Pear'],
    ['x', 'Plum'],
    ['x', 'Fig'],
  ])
  assert.deepEqual([themed?.correct, themed?.misses, themed?.moves?.length], [['w'], 0, 1])
  // `[]` gives up any round, at any time.
  assert.deepEqual([replayOrbs(orange, [[]])?.ended, replayOrbs(orange, [[], ['Maple', 'Tree']])], [true, null])
  // By the original's rules a wrong pair tried again is free, and the last pair is matched with the one before it.
  const strict = { original: true as const }
  const pairs = replayOrbs({ ...orange, ...strict }, [
    ['Maple', 'Mineral'],
    ['Maple', 'Mineral'],
    ['Maple', 'Tree'],
    ['Quartz', 'Mineral'],
  ])
  assert.deepEqual([pairs?.correct, pairs?.misses, pairs?.wrong], [['a', 'b', 'c'], 1, [['Maple', 'Mineral']]])
  const neutral = replayOrbs({ ...orange, ...strict }, [['Maple', 'Fish'], ['Maple', 'Fish']])
  assert.deepEqual([neutral?.neutral, neutral?.misses, neutral?.moves], [[['Maple', 'Fish']], 0, [['Maple', 'Fish']]])
  assert.equal(replayOrbs({ ...orange, ...strict }, [['Unknown', 'Fish']]), null)
  // A sorted item has 1 try: a miss closes it, and the round is over once every item has had its try.
  const sorting = { ...green, ...strict }
  assert.equal(replayOrbs(sorting, [['s', 'Unknown']]), null)
  const sorted = replayOrbs(sorting, [['s', 'Liquid']])
  assert.deepEqual([sorted?.correct, sorted?.misses, sorted && orbsDone(sorting, sorted)], [[], 1, true])
  assert.equal(
    replayOrbs(sorting, [
      ['s', 'Liquid'],
      ['s', 'Solid'],
    ]),
    null,
  )
  assert.equal(
    replayOrbs(green, [
      ['s', 'Liquid'],
      ['s', 'Solid'],
    ])?.correct.length,
    1,
  )
})

test('written answers are judged like the original: pools, blocked names, parts and single near misses', () => {
  const written = {
    ...fixture,
    green: {
      ...base,
      type: 'open-ended',
      title: 'Countries',
      context: { base: 'countries', overrides: { add: { Wakanda: ['Birnin Zana'] }, remove: ['Mali'] } },
      answers: ['Zambia', 'Nigeria', 'United States', 'Wakanda'],
      neutralAnswers: ['Gambia'],
      aliases: { Nigeria: [{ value: 'giant of africa', mode: 'contains', wholeWord: true }] },
    },
    blue: {
      ...base,
      type: 'themed',
      title: 'Clues',
      context: 'general',
      clues: [
        {
          id: 'w',
          hint: 'Capital',
          answers: ['Bogotá'],
          neutralAnswers: ['Colombia'],
          aliases: { Bogotá: ['Santa Fe'] },
        },
        { id: 'n', hint: 'Year', answers: ['12345'], context: 'people' },
        { id: 'p', hint: 'Painter', answers: ['Vincent van Gogh'], context: 'people' },
      ],
    },
    purple: { ...base, type: 'long-list', title: 'List', context: 'dictionary', answers: ['apple', 'pear'] },
  }
  const { green, blue, purple } = publisherOrbsPlayable(written, '2026-11-30')
  assert.ok(green.type === 'open-ended' && green.matching && blue.type === 'themed' && blue.pools)
  assert.ok(purple.type === 'long-list' && purple.matching)
  const names = green.answers as string[]
  const verdict = (guess: string, among = names) => findOrbsAnswer(guess, among, green.matching!, green.aliases)
  // The built-in pool's spellings count, periods and case do not, and the context's own changes apply.
  assert.deepEqual(
    ['USA', 'u.s.a.', ' America ', 'birnin zana'].map((guess) => verdict(guess)),
    ['United States', 'United States', 'United States', 'Wakanda'],
  )
  assert.equal(green.matching.pool.Mali, undefined)
  // 1 edit in 6 or 7 letters is close enough, a swap of 2 neighbors is 1 edit, and 2 edits in 7 are too many.
  assert.deepEqual(
    ['Zambla', 'Nigeira', 'Nigreai'].map((guess) => verdict(guess)),
    ['Zambia', 'Nigeria', null],
  )
  // Another pool name is never a near miss, and a tie between 2 open answers picks neither.
  assert.equal(verdict('Gambia'), null)
  assert.equal(verdict('Gambia', ['Gambia', 'Zambia']), 'Gambia')
  assert.equal(verdict('Xambia', ['Gambia', 'Zambia']), null)
  assert.equal(verdict('the giant of Africa!'), 'Nigeria')
  assert.equal(verdict('giants of africa'), null)
  // A dictionary pool compares letters only and takes no near miss. 2 different numbers never match.
  const word = (guess: string) => findOrbsAnswer(guess, ['apple', 'pear'], purple.matching!)
  assert.deepEqual([word('Ap-ple 2'), word('aple')], ['apple', null])
  // main-Cu5EbO2m.js Bn caps input before the dictionary filter.
  assert.equal(orbsTyped('a'.repeat(99) + '-' + 'b', purple), 'a'.repeat(99))
  assert.equal(findOrbsAnswer('12346', ['12345'], blue.pools.n!), null)
  assert.deepEqual(blue.pools.p!.pool, { 'Vincent van Gogh': ['van Gogh'] })

  // A listed non-answer is free once and a repeated miss is free: 2 different misses cost 2 lives, not 4.
  const clue = replayOrbs(blue, [
    ['w', 'Colombia'],
    ['w', 'Lima'],
    ['w', 'lima'],
    ['w', 'Colombia'],
    ['w', 'Quito'],
    ['w', 'santa fe'],
  ])
  assert.deepEqual([clue?.correct, clue?.misses, clue?.moves?.length], [['w'], 2, 4])
  // An answer already found falls through to an open one it also fits, else it is free.
  const open = replayOrbs(green, [['Zambia'], ['Zambia'], ['Gambia'], ['Zambiaa'], ['Atlantis']])
  assert.deepEqual([open?.correct, open?.misses, open?.neutral], [['0'], 1, [['', 'Gambia']]])
  // An open dictionary puzzle reads letters only, and a long list keeps a miss so its repeat changes nothing.
  const list = replayOrbs(purple, [['123'], ['aple'], ['ap-le'], ['p e a r']])
  assert.deepEqual([list?.correct, list?.misses, list?.wrong?.length, list?.moves?.length], [['1'], 0, 1, 2])
  // The 4 days ranked before 2026-11-30 keep the spelling-only matching their saved rounds were played with.
  const old = publisherOrbsPlayable(written, '2026-11-29')
  assert.ok(old.green.type === 'open-ended' && !old.green.matching && old.blue.type === 'themed' && !old.blue.pools)
  assert.deepEqual(replayOrbs(old.green, [['USA'], ['Nigeira'], ['zambia']])?.misses, 2)
  assert.deepEqual(replayOrbs(green, [['USA'], ['Nigeira'], ['zambia']])?.misses, 0)
})

test('a clue with several answers wants each of them, and an input mask refuses a guess for free', () => {
  const several = {
    ...base,
    type: 'themed',
    title: 'Several',
    context: 'general',
    starThresholds: [1, 2, 4],
    inputMask: { allow: 'letters' },
    clues: [
      { id: 'r', hint: 'Ends with **R**', answers: ['Niger', 'Qatar', 'Ecuador'] },
      { id: 'v', hint: 'Nose: {{input}} Gift giver: {{input}}', answers: ['Snout', 'Santa'], neutralAnswers: ['SNT'] },
      {
        id: 'x',
        hint: 'Levy',
        answers: ['Tax'],
        inputMask: { pattern: '^[A-Z]{3}$', maxLength: 3, hint: 'Enter exactly 3 letters.' },
      },
    ],
  }
  const { blue } = publisherOrbsPlayable({ ...fixture, blue: several }, '2026-11-30')
  assert.ok(blue.type === 'themed')
  assert.equal(orbsSize(blue), 6)
  // Each answer of a clue scores on its own, the same answer again is free, and the mask drops the digit as typed.
  const each = replayOrbs(blue, [
    ['r', 'qatar'],
    ['r', 'Qatar'],
    ['r', 'niger1'],
    ['r', 'Peru'],
  ])
  assert.deepEqual([each?.correct, each?.misses], [['r::1', 'r::0'], 1])
  // A blank takes only its own answer, so the other blank's answer there is a miss.
  const blanks = replayOrbs(blue, [
    ['v', 'Santa', '0'],
    ['v', 'Santa', '1'],
    ['v', 'snt', '0'],
    ['v', 'snout', '0'],
  ])
  assert.deepEqual([blanks?.correct, blanks?.misses, blanks?.neutral], [['v::1', 'v::0'], 1, [['v', 'SNT']]])
  assert.equal(replayOrbs(blue, [['v', 'Snout']]), null)
  assert.equal(replayOrbs(blue, [...blanks!.moves!, ['v', 'Santa', '1']]), null)
  // A guess the pattern refuses changes nothing. The clue's mask sits on the puzzle's: letters only, cut at 3.
  const masked = replayOrbs(blue, [
    ['x', 'ta'],
    ['x', 't4axes'],
  ])
  assert.deepEqual([masked?.correct, masked?.misses, masked?.moves?.length], [['x'], 0, 1])
  assert.equal(orbsTyped('t4axes', blue, blue.clues[2]), 'tax')
  // The refusal is marked, so the player keeps the guess in the input. A plain miss is not.
  const start = { correct: [], misses: 0, moves: [] }
  assert.deepEqual(
    [playOrbs(blue, start, ['x', 'ta'])?.refused, playOrbs(blue, start, ['x', 'tea'])?.refused],
    [true, undefined],
  )
  // The 4 days ranked before 2026-11-30 close a clue on its first answer and read no mask.
  const old = publisherOrbsPlayable({ ...fixture, blue: several }, '2026-11-29').blue
  const closed = replayOrbs(old, [
    ['r', 'Qatar'],
    ['x', 'ta'],
  ])
  assert.deepEqual([orbsSize(old), closed?.correct, closed?.misses], [3, ['r'], 1])
})

test('Orbs still needs the last round to end when its 3 orbs leave the day below 6', () => {
  // main-Cu5EbO2m.js ls records complete, give-up or 3 hearts lost for each color in a below-6 day.
  const purple = replayOrbs(fixture.purple, [['pear'], ['apple'], ['peach']])!
  const ended = { correct: [], misses: 0, ended: true }
  const runs = { orange: ended, green: ended, blue: ended, purple }
  assert.equal(orbsScored(fixture.purple, purple), true)
  assert.equal(orbsDayCounts(fixture, runs), false)
  const revealed = playOrbs(fixture.purple, purple, [])!.run
  const finished = playOrbs(fixture.purple, purple, ['mango'])!.run
  for (const round of [revealed, finished]) {
    assert.equal(orbsDayCounts(fixture, { ...runs, purple: round }), true)
    assert.equal(orbsDone(fixture.purple, replayOrbs(fixture.purple, round.moves!)!), true)
  }
  assert.deepEqual(orbsResultMoves(fixture.purple, { ...finished, moves: purple.moves! }), [...purple.moves!, []])
})

test('the Orbs score check replays a finished publisher day and turns away unfinished or early ones', async (t) => {
  const day = '2026-11-26'
  const snapshot = {
    format: 'publisher-orbs-v1',
    sourceUrl: 'fixture',
    fetchedAt: day,
    edition: { dateKey: day, state: 'ready', puzzles: fixture },
  }
  t.mock.method(supabaseAdmin, 'from', () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: { payload: snapshot }, error: null }),
    }
    return query
  })
  const moves = {
    orange: [
      ['Maple', 'Tree'],
      ['Quartz', 'Mineral'],
      ['Maple', 'Mineral'],
      ['Trout', 'Tree'],
      ['Trout', 'Mineral'],
    ],
    green: [['s', 'Solid']],
    blue: [['w', 'Bogota']],
    purple: [['pear'], ['mango'], []],
  }
  const { moves: schema, check } = VERIFIERS.orbs
  assert.ok(schema.safeParse(moves).success)
  assert.ok(schema.safeParse({ ...moves, orange: [['a'.repeat(400), 'b']] }).success)
  assert.equal(schema.safeParse({ ...moves, purple: undefined }).success, false)
  assert.deepEqual(await check(day, moves as never, {}), { score: 6, stats: { n: 6, solved: true } })
  assert.equal(await check(day, { ...moves, purple: [['pear']] } as never, {}), 'Unfinished Orbs run')
  // As in the original, 6 orbs win the day while a round is still open.
  const won = { ...moves, orange: [...moves.orange.slice(0, 2), ['Trout', 'Fish']], purple: [['pear']] }
  assert.deepEqual(await check(day, won as never, {}), { score: 6, stats: { n: 6, solved: true } })
  // A round at 3 orbs is final without its last answer, and an answer found after the lives ran out adds nothing.
  const late = { ...moves, orange: [...moves.orange, ['Trout', 'Fish']], purple: [['pear'], ['mango'], ['apple']] }
  assert.deepEqual(await check(day, late as never, {}), { score: 7, stats: { n: 7, solved: true } })
  const below = { orange: [[]], green: [[]], blue: [[]], purple: [['pear'], ['apple'], ['peach']] }
  assert.equal(await check(day, below as never, {}), 'Unfinished Orbs run')
  const ended = { ...below, purple: [...below.purple, []] }
  assert.deepEqual(await check(day, ended as never, {}), { score: 3, stats: { n: 3, solved: false } })
  assert.match((await check('2026-11-25', moves as never, {})) as string, /ranks the publisher/)
})
