/** Checks exact-date Contexto loading, ID mapping, word lookup caching, replay, ranking and share text. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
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

test('Contexto replays solved/gaveUp runs, rejects invalid moves, ranks give-ups last and formats share text', () => {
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

  assert.equal(
    contextoShareText('2026-12-01', [
      { word: 'apple', distance: 1651 },
      { word: 'month', distance: 5, hint: true },
      { word: 'day', distance: 1 },
      { word: 'date', distance: 0 },
    ]),
    'I played contexto.me 12/01/2026 and got it in 3 guesses and 1 hint.\n\n🟩🟩🟩 3\n 0\n🟥 1\n\nsfjc.dev/games/contexto',
  )
  assert.equal(
    contextoShareText('2026-12-01', [{ word: 'apple', distance: 1651 }], { gaveUp: true }),
    'I played contexto.me 12/01/2026 but I gave up in 1 guess.\n\n 0\n 0\n🟥 1\n\nsfjc.dev/games/contexto',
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

test('Contexto loader, cached >500 lookup and verifier replay real edition #1535 (2026-12-01)', async (t) => {
  clearContextoCache()
  validatePublisherEdition('contexto', realEdition.sourceDate, realEdition)
  const incomplete = structuredClone(realEdition)
  incomplete.payload.words.pop()
  assert.throws(() => validatePublisherEdition('contexto', realEdition.sourceDate, incomplete))

  let upstreamCalls = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (String(url).includes('publisher-archive/contexto/')) {
      return String(url).includes(realEdition.sourceDate)
        ? Response.json(realEdition)
        : new Response(null, { status: 404 })
    }
    if (String(url).includes('api.contexto.me/machado/en/game/1535/apple')) {
      upstreamCalls += 1
      return Response.json({ distance: 1651, lemma: 'apple', word: 'apple' })
    }
    return new Response(null, { status: 500 })
  })

  const sheet = await contextoForDay(realEdition.sourceDate)
  assert.equal(sheet.editionId, 1535)
  assert.equal(sheet.words[0], 'date')

  // In-sheet lookup uses zero upstream requests.
  const inSheet = await lookupContextoWord(realEdition.sourceDate, 'day')
  assert.deepEqual(inSheet, { lemma: 'day', distance: 1, fromSheet: true })
  assert.equal(upstreamCalls, 0)

  // Past-500 lookup calls upstream once and caches per day.
  const firstMiss = await lookupContextoWord(realEdition.sourceDate, 'apple')
  const secondMiss = await lookupContextoWord(realEdition.sourceDate, 'apple')
  assert.deepEqual(firstMiss, { lemma: 'apple', distance: 1651, fromSheet: false })
  assert.deepEqual(secondMiss, { lemma: 'apple', distance: 1651, fromSheet: false })
  assert.equal(upstreamCalls, 1)

  const parsed = VERIFIERS.contexto.moves.parse({
    guesses: [{ word: 'apple' }, { word: 'day', hint: true }, { word: 'date' }],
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
  const surrender = VERIFIERS.contexto.moves.parse({ guesses: [], gaveUp: true })
  const surrendered = await VERIFIERS.contexto.check(realEdition.sourceDate, surrender as never, {})
  assert.deepEqual(typeof surrendered === 'string' ? surrendered : [surrendered.score, surrendered.stats.n], [0, 0])

  await assert.rejects(contextoForDay('2000-01-02'), /not released yet/)
  await assert.rejects(contextoForDay('2099-01-02'), /not released yet/)
})
