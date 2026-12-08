import assert from 'node:assert/strict'
import { test } from 'node:test'
import party from '../data/headcount/2026-11-26.json'
import { siteDay } from '../src/lib/daily'
import { headcountForDay } from '../src/lib/daily/headcount'
import { VERIFIERS } from '../src/lib/daily/verify'
import { headcountEdition, headcountOutcome, initialPie, roomPoints } from '../src/lib/headcount'
import { supabaseAdmin } from '../src/lib/supabase'
import archived20261128 from './fixtures/publisher/headcount-2026-11-28.json'

test('Headcount gives leftover pie points to the first slices and sends the party after the final reveal', () => {
  // game-BDjs0JGU.js O0 initializes pie slices. next calls uc/js after the last reveal.
  assert.deepEqual(initialPie(2), [50, 50])
  assert.deepEqual(initialPie(3), [34, 33, 33])
  assert.deepEqual(initialPie(4), [25, 25, 25, 25])
  assert.equal(headcountOutcome([20, 19, 18, 17], false), null)
  assert.equal(headcountOutcome([20, 19, 18, 17, 0], true), null)
  assert.deepEqual(headcountOutcome([20, 19, 18, 17, 0], false), { score: 74, stats: { n: 5, solved: true } })
})

test('Headcount replays all five rooms and rejects malformed moves', () => {
  const board = headcountEdition.parse(party)
  const perfect = [[44], [1, 2, 0, 3], [3], [1], [46, 22, 32]]
  const invalid = [[101], [0, 0, 2, 3], [-1], [9], [46, 22, 31]]
  for (const [i, q] of board.questions.entries()) {
    assert.equal(roomPoints(q, perfect[i]!, board.number), 20)
    assert.equal(roomPoints(q, invalid[i]!, board.number), null)
  }
  assert.equal(roomPoints(board.questions[0]!, [37], board.number), 18)
  assert.equal(roomPoints(board.questions[3]!, [0], board.number), 20)
  assert.equal(roomPoints(board.questions[4]!, [36, 32, 32], board.number), 17)
})

test('Headcount scores each party by the rules the publisher used that night', () => {
  // Expected points come from headcountgame.com's own scoring functions (Jr, Xn, Vr) run in node; a sweep of 369,000
  // random guesses over all 41 archived parties at party numbers 1, 4, 5, 40, 41 and their own matched every one.
  const ranking = { type: 'ranking' as const, text: '', options: ['a', 'b', 'c', 'd'], crowd: [30, 28, 26, 16] }
  assert.equal(roomPoints(ranking, [2, 1, 0, 3], 40), 16)
  assert.equal(roomPoints(ranking, [2, 1, 0, 3], 41), 20)
  assert.equal(roomPoints(ranking, [2, 3, 0, 1], 41), 13)
  const early = { ...ranking, crowd: [46, 25, 17, 12] }
  assert.equal(roomPoints(early, [2, 0, 1, 3], 2), 13)
  assert.equal(roomPoints(early, [2, 3, 1, 0], 2), 7)
  const underdog = { type: 'underdog' as const, text: '', options: ['a', 'b', 'c', 'd'], crowd: [40, 26, 26, 8] }
  assert.deepEqual([0, 1, 2, 3].map((g) => roomPoints(underdog, [g], 2)), [0, 6, 13, 20])
  assert.deepEqual([0, 1, 2, 3].map((g) => roomPoints(underdog, [g], 5)), [0, 2, 2, 20])
})

test('Headcount keeps Supabase capture first, reads archive only for past days with none, and replays real #39', async (t) => {
  const pastDay = archived20261128.sourceDate
  const today = siteDay()
  let cachedRow: unknown = { payload: party.questions ? { ...archived20261128.payload.party, number: 999 } : null }
  let upserted: unknown = null

  t.mock.method(supabaseAdmin, 'from', () => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: cachedRow, error: null }),
          single: async () => ({ data: { payload: upserted }, error: null }),
        }),
      }),
    }),
    upsert: async (row: { payload: unknown }) => {
      upserted = row.payload
      return { error: null }
    },
  }))

  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(archived20261128))

  // 1. Supabase capture takes precedence over archive for past days without calling fetch.
  const fromSupabase = await headcountForDay(pastDay)
  assert.equal(fromSupabase.number, 999)
  assert.equal(fetchMock.mock.callCount(), 0)

  // 2. Past day with no Supabase capture reads publisher-archive and replays real edition #39.
  cachedRow = null
  const fromArchive = await headcountForDay(pastDay)
  assert.equal(fromArchive.number, 39)
  assert.equal(
    fetchMock.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/headcount/2026-11-28.json',
  )

  const perfectMoves = VERIFIERS.headcount.moves.parse([[52], [0, 1, 2, 3], [5], [3], [51, 44, 5]])
  assert.deepEqual(await VERIFIERS.headcount.check(pastDay, perfectMoves as never, {}), {
    score: 100,
    stats: { n: 5, solved: true },
  })
  const imperfectMoves = VERIFIERS.headcount.moves.parse([[45], [0, 1, 2, 3], [5], [2], [41, 54, 5]])
  assert.deepEqual(await VERIFIERS.headcount.check(pastDay, imperfectMoves as never, {}), {
    score: 92,
    stats: { n: 5, solved: true },
  })

  // 3. Today with no Supabase capture skips archive and queries headcountgame.com/api/tonight.
  fetchMock.mock.mockImplementation(async () =>
    Response.json({ party: { ...archived20261128.payload.party, date: today } }),
  )
  const fromLive = await headcountForDay(today)
  assert.equal(fromLive.date, today)
  assert.equal(
    fetchMock.mock.calls.at(-1)?.arguments[0],
    'https://headcountgame.com/api/tonight?d=' + encodeURIComponent(today),
  )
  assert.equal((upserted as { date: string }).date, today)
})

test('Headcount archive labels date each party by its number and reject a label that disagrees', async () => {
  const { parseArchiveLabel } = await import('../scripts/import-headcount.mjs')
  assert.deepEqual(parseArchiveLabel('Headcount #2 — Oct 22'), { editionId: 2, date: '2026-10-22' })
  assert.deepEqual(parseArchiveLabel('Headcount #43 — Dec 2'), { editionId: 43, date: '2026-12-02' })
  assert.deepEqual(parseArchiveLabel('Headcount #73 — Jan 1'), { editionId: 73, date: '2027-01-01' })
  assert.deepEqual(parseArchiveLabel('Headcount #43 — Dec 3'), { editionId: 43, date: '2026-12-03' })
  assert.equal(parseArchiveLabel('Archive'), null)
})
