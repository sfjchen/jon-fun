/** Checks exact-date Contexto loading, ID mapping, word lookup memoization/rate-limits, replay, ranking and share text. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { GET as guessRoute } from '../src/app/api/daily/contexto/guess/route'
import {
  CONTEXTO_MAX_GUESSES,
  contextoBarWidthPct,
  contextoColor,
  contextoDateLabel,
  contextoEditionId,
  contextoRunKey,
  contextoShareText,
  contextoTipDistance,
  normalizeContextoGuess,
  replayContexto,
} from '../src/lib/contexto'
import { clearContextoCache, contextoForDay, lookupContextoWord } from '../src/lib/daily/contexto'
import { VERIFIERS } from '../src/lib/daily/verify'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import { BETA_IDS, bestGameScore, compareResults, formatGameScore, GAMES, isUnranked } from '../src/lib/results'
import realEdition from './fixtures/publisher/contexto-2026-12-01.json'

test('Contexto maps dates to English IDs, normalizes guesses and assigns color bands', () => {
  assert.equal(contextoEditionId('2022-09-18'), 0)
  assert.equal(contextoEditionId('2026-12-01'), 1535)
  assert.equal(contextoDateLabel('2026-12-01'), '12/01/2026')
  assert.equal(contextoRunKey('2026-12-01'), 'contexto:v1:2026-12-01:2026-12-01')

  assert.equal(normalizeContextoGuess('  Date  '), 'date')
  assert.equal(normalizeContextoGuess(''), null)
  assert.equal(normalizeContextoGuess('two words'), null)

  assert.equal(contextoColor(0), 'green')
  assert.equal(contextoColor(299), 'green')
  assert.equal(contextoColor(300), 'yellow')
  assert.equal(contextoColor(1499), 'yellow')
  assert.equal(contextoColor(1500), 'red')

  assert.equal(Math.round(contextoBarWidthPct(0)), 100)
  assert.ok(contextoBarWidthPct(100) > contextoBarWidthPct(1000))
  assert.equal(contextoBarWidthPct(40000), 1)
})

test('Contexto tip selection follows easy (half), medium (next) and hard (random) rules', () => {
  assert.equal(contextoTipDistance([], 'easy'), 299)
  assert.equal(contextoTipDistance([100, 400], 'easy'), 50)
  assert.equal(contextoTipDistance([1, 2], 'easy'), 3)
  assert.equal(contextoTipDistance([], 'medium'), 299)
  assert.equal(contextoTipDistance([50], 'medium'), 49)
  assert.equal(contextoTipDistance([1, 2], 'medium'), 3)
  assert.equal(contextoTipDistance([10], 'hard', 0.5), 149)
  assert.equal(contextoTipDistance([], 'hard', 0), 1)
  assert.equal(
    contextoTipDistance(
      Array.from({ length: 300 }, (_, i) => i),
      'hard',
      0.4,
    ),
    300,
  )
})

test('Contexto replays solved/gaveUp runs, enforces max guesses, ranks give-ups last and formats share text', () => {
  const solved = replayContexto([
    { word: 'apple', distance: 1651 },
    { word: 'month', distance: 5, hint: true },
    { word: 'day', distance: 1 },
    { word: 'date', distance: 0 },
  ])
  assert.deepEqual(solved, {
    score: 3,
    guesses: 3,
    hints: 1,
    solved: true,
    rounds: [
      { word: 'apple', distance: 1651 },
      { word: 'month', distance: 5, hint: true },
      { word: 'day', distance: 1 },
      { word: 'date', distance: 0 },
    ],
  })

  const gaveUp = replayContexto([{ word: 'apple', distance: 1651 }], { gaveUp: true })
  assert.notEqual(typeof gaveUp, 'string')
  if (typeof gaveUp !== 'string') {
    assert.equal(gaveUp.score, 0)
    assert.equal(gaveUp.solved, false)
  }

  assert.match(String(replayContexto([])), /neither solved nor given up/)
  assert.deepEqual(replayContexto([], { gaveUp: true }), { score: 0, guesses: 0, hints: 0, solved: false, rounds: [] })
  assert.match(String(replayContexto([{ word: 'date', distance: 0, hint: true }])), /Invalid Contexto hint/)
  assert.match(String(replayContexto([{ word: 'month', distance: 400, hint: true }])), /Invalid Contexto hint/)
  assert.match(String(replayContexto([{ word: 'date', distance: 0 }], { gaveUp: true })), /after solving/)
  assert.match(
    String(
      replayContexto([
        { word: 'day', distance: 1 },
        { word: 'day', distance: 1 },
      ]),
    ),
    /Duplicate/,
  )
  assert.match(
    String(
      replayContexto([
        { word: 'date', distance: 0 },
        { word: 'day', distance: 1 },
      ]),
    ),
    /after the secret word/,
  )
  assert.match(String(replayContexto([{ word: 'day', distance: 1 }])), /neither solved nor given up/)
  const tooMany = Array.from({ length: CONTEXTO_MAX_GUESSES + 1 }, (_, i) => ({ word: `w${i}`, distance: i + 1 }))
  assert.match(String(replayContexto(tooMany, { gaveUp: true })), /at most 500 guesses/)

  assert.equal(
    contextoShareText('2026-12-01', [
      { word: 'apple', distance: 1651 },
      { word: 'month', distance: 5, hint: true },
      { word: 'day', distance: 1 },
      { word: 'date', distance: 0 },
    ]),
    'I played contexto.me 12/01/2026 and got it in 3 guesses and 1 hints.\n\n🟩🟩🟩 3\n 0\n🟥 1\n\nsfjc.dev/games/contexto',
  )
  assert.equal(
    contextoShareText('2026-12-01', [{ word: 'apple', distance: 1651 }], { gaveUp: true }),
    'I played contexto.me 12/01/2026 but I gave up in 1 guesses.\n\n 0\n 0\n🟥 1\n\nsfjc.dev/games/contexto',
  )

  assert.ok(BETA_IDS.includes('contexto'))
  assert.equal(GAMES.contexto.lowerIsBetter, true)
  assert.equal(formatGameScore('contexto', 0), 'Gave up')
  assert.equal(formatGameScore('contexto', 1), '1 guess')
  assert.equal(formatGameScore('contexto', 4), '4 guesses')
  assert.equal(isUnranked({ game: 'contexto', score: 0 }), true)
  assert.equal(isUnranked({ game: 'contexto', score: 3 }), false)
  assert.equal(bestGameScore('contexto', [0, 8, 3]), 3)
  assert.equal(bestGameScore('contexto', [0]), 0)
  assert.ok(
    compareResults(
      { game: 'contexto', day: '2026-12-01', score: 3, stats: {} },
      { game: 'contexto', day: '2026-12-01', score: 0, stats: {} },
    ) < 0,
  )
})

test('Contexto loader memoizes sheets, shares concurrent lookups, recovers from transient errors and rejects trailing moves early', async (t) => {
  clearContextoCache()
  validatePublisherEdition('contexto', realEdition.sourceDate, realEdition)
  const incomplete = structuredClone(realEdition)
  incomplete.payload.words.pop()
  assert.throws(() => validatePublisherEdition('contexto', realEdition.sourceDate, incomplete))

  let sheetLoads = 0
  let failSheetOnce = true
  let appleLookups = 0
  let pearLookups = 0
  let trailingLookups = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const u = String(url)
    if (u.includes('publisher-archive/contexto/')) {
      sheetLoads += 1
      if (u.includes(realEdition.sourceDate)) {
        if (failSheetOnce) {
          failSheetOnce = false
          return new Response(null, { status: 500 })
        }
        return Response.json(realEdition)
      }
      return new Response(null, { status: 404 })
    }
    if (u.includes('api.contexto.me/machado/en/game/1535/apple')) {
      appleLookups += 1
      await new Promise((r) => setTimeout(r, 15))
      return Response.json({ distance: 1651, lemma: 'apple', word: 'apple' })
    }
    if (u.includes('api.contexto.me/machado/en/game/1535/pear')) {
      pearLookups += 1
      return Response.json({ distance: 2200, lemma: 'pear', word: 'pear' })
    }
    if (u.includes('api.contexto.me/machado/en/game/1535/afterwin')) {
      trailingLookups += 1
      return Response.json({ distance: 3000, lemma: 'afterwin', word: 'afterwin' })
    }
    return new Response(null, { status: 500 })
  })

  // A rejected sheet load is dropped from the memo cache so the next try succeeds.
  await assert.rejects(contextoForDay(realEdition.sourceDate), /Could not load Contexto edition/)
  const sheet = await contextoForDay(realEdition.sourceDate)
  assert.equal(sheet.editionId, 1535)
  assert.equal(sheet.words[0], 'date')
  assert.equal(sheetLoads, 2)

  // Concurrent in-sheet and >500 lookups reuse the memoized sheet and share in-flight requests.
  const [inSheet, concurrentA, concurrentB] = await Promise.all([
    lookupContextoWord(realEdition.sourceDate, 'day'),
    lookupContextoWord(realEdition.sourceDate, 'apple'),
    lookupContextoWord(realEdition.sourceDate, 'apple'),
  ])
  assert.deepEqual(inSheet, { lemma: 'day', distance: 1, fromSheet: true })
  assert.deepEqual(concurrentA, { lemma: 'apple', distance: 1651, fromSheet: false })
  assert.deepEqual(concurrentB, { lemma: 'apple', distance: 1651, fromSheet: false })
  assert.equal(sheetLoads, 2)
  assert.equal(appleLookups, 1)

  // Moves after solving are rejected before looking them up.
  const trailing = VERIFIERS.contexto.moves.parse({
    guesses: [{ word: 'date' }, { word: 'afterwin' }],
  })
  assert.match(
    String(await VERIFIERS.contexto.check(realEdition.sourceDate, trailing as never, {})),
    /after the secret word/,
  )
  assert.equal(trailingLookups, 0)

  // Client-supplied distances are checked against the resolved distance.
  const badDist = VERIFIERS.contexto.moves.parse({
    guesses: [
      { word: 'pear', distance: 10 },
      { word: 'date', distance: 0 },
    ],
  })
  assert.match(String(await VERIFIERS.contexto.check(realEdition.sourceDate, badDist as never, {})), /Invalid/)
  assert.equal(pearLookups, 1)

  const parsed = VERIFIERS.contexto.moves.parse({
    guesses: [
      { word: 'apple', distance: 1651 },
      { word: 'day', hint: true },
      { word: 'date', distance: 0 },
    ],
  })
  assert.deepEqual(await VERIFIERS.contexto.check(realEdition.sourceDate, parsed as never, {}), {
    score: 2,
    stats: {
      n: 2,
      solved: true,
      sourceDate: realEdition.sourceDate,
      puzzleId: '1535',
    },
  })
  assert.equal(sheetLoads, 2)

  const surrender = VERIFIERS.contexto.moves.parse({ guesses: [], gaveUp: true })
  const surrendered = await VERIFIERS.contexto.check(realEdition.sourceDate, surrender as never, {})
  assert.deepEqual(typeof surrendered === 'string' ? surrendered : [surrendered.score, surrendered.stats.n], [0, 0])

  await assert.rejects(contextoForDay('2000-01-02'), /not released yet/)
  await assert.rejects(contextoForDay('2026-11-30'), /not released yet/)
  await assert.rejects(contextoForDay('2099-01-02'), /not released yet/)

  // Guess route refuses pre-firstDay and future dates, and enforces per-address rate limiting.
  const preFirst = await guessRoute(new Request('http://localhost/api/daily/contexto/guess?d=2026-11-30&w=day'))
  assert.equal(preFirst.status, 400)
  const future = await guessRoute(new Request('http://localhost/api/daily/contexto/guess?d=2099-01-02&w=day'))
  assert.equal(future.status, 400)

  const ip = '198.51.100.77'
  for (let i = 0; i < 120; i++) {
    const ok = await guessRoute(
      new Request(`http://localhost/api/daily/contexto/guess?d=${realEdition.sourceDate}&w=day`, {
        headers: { 'x-forwarded-for': ip },
      }),
    )
    assert.equal(ok.status, 200)
  }
  const limited = await guessRoute(
    new Request(`http://localhost/api/daily/contexto/guess?d=${realEdition.sourceDate}&w=day`, {
      headers: { 'x-forwarded-for': ip },
    }),
  )
  assert.equal(limited.status, 429)
})
