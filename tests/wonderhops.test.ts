/** Tests Wonderhops edition numbering, typo-tolerant matching, mode-specific tier scoring, and unavailable dates. */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  formatWonderhopsDayShare,
  formatWonderhopsShare,
  replayWonderhops,
  scoreWonderhopsAnswer,
  wonderhopsPuzzleNumber,
  wonderhopsSecondsForMode,
  type WonderhopsPrompt,
} from '../src/lib/wonderhops'
import { mergeWonderhopsSavedRun, wonderhopsRunDone } from '../src/lib/daily/saved-run'
import { wonderhopsForDay } from '../src/lib/daily/wonderhops'
import {
  captureWonderhopsEdition,
  isCompleteWonderhopsArchived,
  validateCompleteWonderhopsEdition,
} from '../scripts/import-wonderhops.mjs'

test('wonderhopsPuzzleNumber increments daily from Wonderhop launch 2026-10-05', () => {
  assert.equal(wonderhopsPuzzleNumber('2026-10-05'), 1)
  assert.equal(wonderhopsPuzzleNumber('2026-10-06'), 2)
  assert.equal(wonderhopsPuzzleNumber('2026-12-13'), 70)
})

const skyPrompt: WonderhopsPrompt = {
  id: 'sky-test',
  prompt: 'Name something in a freezer',
  avecExcellent: true,
  cielSansPlanchers: true,
  pieges: ['nice'],
  entries: [
    { label: 'ice', popularity: 56.3, year: 0, hasYear: false },
    { label: 'ice cream', popularity: 19.4, year: 0, hasYear: false },
    { label: 'meat', popularity: 9.7, year: 0, hasYear: false },
    { label: 'peas', popularity: 2.5, year: 0, hasYear: false },
    { label: 'batteries', popularity: 0.01, year: 0, hasYear: false },
  ],
}

const abyssPrompt: WonderhopsPrompt = {
  id: 'abyss-test',
  prompt: 'Name a nocturnal animal',
  avecExcellent: true,
  evidences: true,
  paliersDoux: true,
  rareteRelative: true,
  plancherFixe: true,
  entries: [
    { label: 'Owl', popularity: 10.4, year: 0, hasYear: false },
    { label: 'Fox', popularity: 2.0, year: 0, hasYear: false },
    { label: 'Badger', popularity: 0.6, year: 0, hasYear: false },
    { label: 'Aye-aye', popularity: 0.08, year: 0, hasYear: false },
    { label: 'Woodcock', popularity: 0.014, year: 0, hasYear: false },
  ],
}

const timePrompt: WonderhopsPrompt = {
  id: 'time-test',
  prompt: 'Name an object used to measure time',
  avecExcellent: true,
  paliersDoux: true,
  limiteRouge: 0.5,
  superTemps: 0.29,
  entries: [
    { label: 'Water clock', popularity: 1.5, year: -1600, hasYear: true },
    { label: 'Sundial', popularity: 71.2, year: -1500, hasYear: true },
    { label: 'Mechanical clock', popularity: 12.4, year: 1283, hasYear: true },
    { label: 'Pocket watch', popularity: 1.2, year: 1510, hasYear: true },
    { label: 'Smartwatch', popularity: 2.1, year: 1994, hasYear: true },
  ],
}

const skyPrompts = Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => ({ ...skyPrompt, id: `${skyPrompt.id}-${i}` }))

test('scoreWonderhopsAnswer uses Wonderhop discrete tiers across Sky, Abyss, Past, and Future', () => {
  const skyTop = scoreWonderhopsAnswer(skyPrompt, 'sky', 'ice')
  assert.equal(skyTop.tier, 'parfait')
  assert.equal(skyTop.score, 100)
  assert.equal(skyTop.detail, "It's the #1 answer.")
  assert.ok(skyTop.otherAnswers.length >= 4)
  assert.equal(skyTop.otherAnswers[0]!.isMine, true)

  const skyGreat = scoreWonderhopsAnswer(skyPrompt, 'sky', 'ice cream')
  assert.equal(skyGreat.tier, 'bien')
  assert.equal(skyGreat.score, 60)

  const skyWeak = scoreWonderhopsAnswer(skyPrompt, 'sky', 'batteries')
  assert.equal(skyWeak.tier, 'rate')
  assert.equal(skyWeak.score, 10)

  const abyssRare = scoreWonderhopsAnswer(abyssPrompt, 'abyss', 'Woodcock')
  assert.equal(abyssRare.tier, 'parfait')
  assert.equal(abyssRare.score, 100)

  const abyssCommon = scoreWonderhopsAnswer(abyssPrompt, 'abyss', 'Owl')
  assert.equal(abyssCommon.tier, 'rate')
  assert.equal(abyssCommon.score, 10)

  const pastBest = scoreWonderhopsAnswer(timePrompt, 'past', 'Water clock')
  assert.equal(pastBest.tier, 'parfait')
  assert.equal(pastBest.score, 100)
  assert.match(pastBest.detail, /1600 BC/)

  const futureBest = scoreWonderhopsAnswer(timePrompt, 'future', 'Smartwatch')
  assert.equal(futureBest.tier, 'parfait')
  assert.equal(futureBest.score, 100)
  assert.match(futureBest.detail, /1994/)
})

test('scoreWonderhopsAnswer accepts bounded typos and leading articles while rejecting short/trap mismatches', () => {
  const articleMatch = scoreWonderhopsAnswer(skyPrompt, 'sky', 'the ice cream')
  assert.equal(articleMatch.accepted, true)
  assert.equal(articleMatch.matchedLabel, 'ice cream')

  const typoMatch = scoreWonderhopsAnswer(skyPrompt, 'sky', 'ice creem')
  assert.equal(typoMatch.accepted, true)
  assert.equal(typoMatch.matchedLabel, 'ice cream')
  assert.equal(typoMatch.score, 60)

  // Length < 5 requires exact match (0 edit budget)
  const shortTypo = scoreWonderhopsAnswer(skyPrompt, 'sky', 'iice')
  assert.equal(shortTypo.accepted, false)
  assert.equal(shortTypo.score, 0)
})

test('replayWonderhops sums 7 hops within [0, WONDERHOPS_MAX_SCORE]', () => {
  const answers = skyPrompts.map((p) => p.entries[0]!.label)
  const { score, hops } = replayWonderhops('sky', answers, skyPrompts)
  assert.equal(hops.length, WONDERHOPS_ROUNDS)
  assert.equal(score, WONDERHOPS_MAX_SCORE)
})

test('wonderhopsSecondsForMode uses 40s for abyss and 30s for other modes', () => {
  assert.equal(wonderhopsSecondsForMode('abyss'), 40)
  assert.equal(wonderhopsSecondsForMode('sky'), 30)
  assert.equal(wonderhopsSecondsForMode('past'), 30)
  assert.equal(wonderhopsSecondsForMode('future'), 30)
})

test('scoreWonderhopsAnswer rejects made-up answers with 0 points and builds timeout reveal', () => {
  const res = scoreWonderhopsAnswer(abyssPrompt, 'abyss', 'zzqa-invalid')
  assert.equal(res.accepted, false)
  assert.equal(res.score, 0)
  assert.equal(res.matchedLabel, null)
  assert.match(res.detail, /not an accepted answer/i)

  const timeout = scoreWonderhopsAnswer(abyssPrompt, 'abyss', '')
  assert.equal(timeout.accepted, false)
  assert.equal(timeout.tier, 'temps')
  assert.equal(timeout.score, 0)
  assert.equal(timeout.detail, "Time's up.")
  assert.ok(timeout.otherAnswers.length > 0)
})

test('replayWonderhops zeroes invalid or timed-out hops', () => {
  const answers = skyPrompts.map((p, idx) => (idx === 0 ? 'zzqa-invalid' : idx === 1 ? '' : p.entries[0]!.label))
  const { score, hops } = replayWonderhops('sky', answers, skyPrompts)
  assert.equal(hops.length, WONDERHOPS_ROUNDS)
  assert.equal(hops[0]!.score, 0)
  assert.equal(hops[0]!.accepted, false)
  assert.equal(hops[1]!.score, 0)
  assert.equal(hops[1]!.tier, 'temps')
  assert.equal(score, 500)
})

test('wonderhopsForDay keeps seed-only official editions unavailable', async () => {
  await assert.rejects(() => wonderhopsForDay('2026-12-07'), /unavailable|not released|waiting on/i)
})

function mockWonderhopApiResponse(modeIdx: number) {
  return {
    questions: Array.from({ length: WONDERHOPS_ROUNDS }, (_, qIdx) => ({
      id: `q-${modeIdx}-${qIdx}`,
      text: { en: `Prompt ${modeIdx}-${qIdx}` },
      answers: [
        {
          noms: { en: `Answer ${qIdx}` },
          names: [`Answer ${qIdx}`],
          p: 50,
          annee: 2000 + qIdx,
        },
      ],
    })),
  }
}

test('Wonderhop capture counts edition as captured only with 4 modes x 7 validated prompts across empty, seed-only, and complete archives', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'wh-capture-'))
  const day = '2026-12-12'
  try {
    // 1. Empty archive: not captured, then captures all 4 modes x 7 prompts
    assert.equal(await isCompleteWonderhopsArchived(day, dir), false)
    let fetchCount = 0
    const mockFetch: typeof fetch = async () => {
      const idx = fetchCount++
      return new Response(JSON.stringify(mockWonderhopApiResponse(idx)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const firstCapture = await captureWonderhopsEdition(day, {
      archiveDir: dir,
      fetchImpl: mockFetch,
      maxDay: '2026-12-13',
    })
    assert.equal(firstCapture.status, 'captured')
    assert.equal(fetchCount, 4)
    assert.equal(await isCompleteWonderhopsArchived(day, dir), true)

    // 2. Complete edition: skipped without hitting network
    const savedRaw = JSON.parse(await readFile(firstCapture.path, 'utf8'))
    validateCompleteWonderhopsEdition(day, savedRaw)
    let networkCalled = false
    const secondCapture = await captureWonderhopsEdition(day, {
      archiveDir: dir,
      maxDay: '2026-12-13',
      fetchImpl: async () => {
        networkCalled = true
        throw new Error('Should not fetch when already complete')
      },
    })
    assert.equal(secondCapture.status, 'already-archived')
    assert.equal(networkCalled, false)

    // 3. Seed-only entry (like Dec 12 in publisher-archive): NOT counted as captured, gets replaced on capture
    await mkdir(path.join(dir, 'wonderhops'), { recursive: true })
    const seedOnly = {
      format: 'publisher-edition/v1',
      game: 'wonderhops',
      editionId: 711,
      sourceDate: day,
      sourceUrl: 'https://wonderhop.io/en/oldest-or-newest-game',
      payload: { seed: day, modes: [...WONDERHOPS_MODES] },
    }
    await writeFile(path.join(dir, 'wonderhops', `${day}.json`), JSON.stringify(seedOnly))
    assert.equal(await isCompleteWonderhopsArchived(day, dir), false)
    assert.throws(() => validateCompleteWonderhopsEdition(day, seedOnly), /missing prompts/i)

    // Incomplete prompts (e.g. 6 prompts in one mode) is also not counted
    const partial = structuredClone(savedRaw)
    partial.payload.prompts.sky.pop()
    await writeFile(path.join(dir, 'wonderhops', `${day}.json`), JSON.stringify(partial))
    assert.equal(await isCompleteWonderhopsArchived(day, dir), false)

    // Replacing seed-only / incomplete entry succeeds
    fetchCount = 0
    await writeFile(path.join(dir, 'wonderhops', `${day}.json`), JSON.stringify(seedOnly))
    const upgraded = await captureWonderhopsEdition(day, {
      archiveDir: dir,
      fetchImpl: mockFetch,
      maxDay: '2026-12-13',
    })
    assert.equal(upgraded.status, 'captured')
    assert.equal(fetchCount, 4)
    assert.equal(await isCompleteWonderhopsArchived(day, dir), true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('wonderhopsForDay loads a complete edition from published archive without a local file', async () => {
  const day = '2099-01-01'
  const origFetch = globalThis.fetch
  const fullSheet = {
    format: 'publisher-edition/v1',
    game: 'wonderhops',
    editionId: wonderhopsPuzzleNumber(day),
    sourceDate: day,
    sourceUrl: 'https://wonderhop.io/',
    payload: {
      seed: day,
      modes: [...WONDERHOPS_MODES],
      prompts: {
        sky: Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => ({ ...skyPrompt, id: `sky-${i}` })),
        abyss: Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => ({ ...abyssPrompt, id: `abyss-${i}` })),
        past: Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => ({ ...timePrompt, id: `past-${i}` })),
        future: Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => ({ ...timePrompt, id: `future-${i}` })),
      },
    },
  }
  try {
    let fetchedUrl = ''
    globalThis.fetch = async (input) => {
      fetchedUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      return new Response(JSON.stringify(fullSheet), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const puzzle = await wonderhopsForDay(day)
    assert.equal(
      fetchedUrl,
      `https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/wonderhops/${day}.json`,
    )
    assert.equal(puzzle.date, day)
    for (const mode of WONDERHOPS_MODES) {
      assert.equal(puzzle.prompts[mode].length, WONDERHOPS_ROUNDS)
    }
  } finally {
    globalThis.fetch = origFetch
  }
})

test('formatWonderhopsShare and formatWonderhopsDayShare format single and multi-direction shares', () => {
  const skyRun = replayWonderhops(
    'sky',
    skyPrompts.map((p) => p.entries[0]!.label),
    skyPrompts,
  )
  const single = formatWonderhopsShare({
    editionId: 70,
    day: '2026-12-13',
    mode: 'sky',
    results: skyRun.hops,
  })
  assert.match(single, /Wonderhop #70 · ☁️ Sky 700\/700/)
  assert.match(single, /⭐⭐⭐⭐⭐⭐⭐/)
  assert.match(single, /https:\/\/sfjc\.dev\/games\/wonderhops\?d=2026-12-13/)

  const abyssPrompts = Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => ({
    ...abyssPrompt,
    id: `${abyssPrompt.id}-${i}`,
  }))
  const abyssRun = replayWonderhops(
    'abyss',
    abyssPrompts.map((p) => p.entries[4]!.label),
    abyssPrompts,
  )
  const dayShare = formatWonderhopsDayShare({
    editionId: 70,
    day: '2026-12-13',
    runs: {
      sky: skyRun.hops,
      abyss: abyssRun.hops,
    },
  })
  assert.match(dayShare, /Wonderhop #70 · 1400\/2800/)
  assert.match(dayShare, /☁️ Sky ⭐⭐⭐⭐⭐⭐⭐ 700/)
  assert.match(dayShare, /🌊 Abyss ⭐⭐⭐⭐⭐⭐⭐ 700/)
  assert.match(dayShare, /⏳ Past ⬜⬜⬜⬜⬜⬜⬜ 😢/)
  assert.match(dayShare, /🔮 Future ⬜⬜⬜⬜⬜⬜⬜ 😢/)
})

test('wonderhopsRunDone and mergeWonderhopsSavedRun preserve legacy saves and multiple directions', () => {
  const sevenAnswers = Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => `ans-${i}`)
  const legacy = { mode: 'sky' as const, answers: sevenAnswers, seconds: 42 }
  assert.equal(wonderhopsRunDone(legacy), true)
  assert.equal(wonderhopsRunDone({ answers: ['only-one'] }), false)

  // Merging a second-device ranked run preserves an already-played local direction
  const merged = mergeWonderhopsSavedRun(
    {
      firstMode: 'sky',
      mode: 'sky',
      answers: sevenAnswers,
      seconds: 42,
      runs: {
        sky: { answers: sevenAnswers, seconds: 42 },
        abyss: { answers: sevenAnswers, seconds: 55 },
      },
    },
    {
      score: 600,
      stats: { seconds: 40 },
      moves: { mode: 'sky', answers: sevenAnswers },
    },
  )
  assert.equal(wonderhopsRunDone(merged), true)
  assert.equal(merged.firstMode, 'sky')
  assert.equal(merged.runs?.sky?.answers.length, WONDERHOPS_ROUNDS)
  assert.equal(merged.runs?.abyss?.answers.length, WONDERHOPS_ROUNDS)
})
