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
import { VERIFIERS } from '../src/lib/daily/verify'
import { WonderhopsMissingEditionError, wonderhopsForDay } from '../src/lib/daily/wonderhops'
import { GET as dailyRouteGet } from '../src/app/api/daily/[game]/route'
import { supabaseAdmin } from '../src/lib/supabase'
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
  assert.equal(res.rejectionReason, 'not-in-archive')
  assert.equal(res.score, 0)
  assert.equal(res.matchedLabel, null)
  assert.match(res.detail, /not in the dated archive/i)

  const timeout = scoreWonderhopsAnswer(abyssPrompt, 'abyss', '')
  assert.equal(timeout.accepted, false)
  assert.equal(timeout.rejectionReason, 'timeout')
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
  await assert.rejects(() => wonderhopsForDay('2026-12-07'), /unavailable|not released|waiting on|could not load/i)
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

test('wonderhopsForDay falls through seed-only records to complete same-date fallback and rejects all-seed-only sources', async (t) => {
  const day = '2099-02-03'
  const origFetch = globalThis.fetch
  const origCwd = process.cwd()
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const dir = await mkdtemp(path.join(tmpdir(), 'wh-fallback-'))

  const seedOnly = {
    format: 'publisher-edition/v1',
    game: 'wonderhops',
    editionId: wonderhopsPuzzleNumber(day),
    sourceDate: day,
    sourceUrl: 'https://wonderhop.io/',
    payload: { seed: day, modes: [...WONDERHOPS_MODES] },
  }
  const fullSheet = {
    ...seedOnly,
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
    await mkdir(path.join(dir, '.publisher-editions', 'wonderhops'), { recursive: true })
    await writeFile(path.join(dir, '.publisher-editions', 'wonderhops', `${day}.json`), JSON.stringify(seedOnly))
    process.chdir(dir)
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'

    // 1. Local seed-only + archive seed-only -> falls through to complete same-date Supabase fallback
    let supabasePayload: unknown = fullSheet
    t.mock.method(supabaseAdmin, 'from', () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { payload: supabasePayload }, error: null }),
          }),
        }),
      }),
    }))
    globalThis.fetch = async () =>
      new Response(JSON.stringify(seedOnly), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })

    const resolved = await wonderhopsForDay(day)
    assert.equal(resolved.date, day)
    for (const mode of WONDERHOPS_MODES) {
      assert.equal(resolved.prompts[mode].length, WONDERHOPS_ROUNDS)
    }

    // 2. Seed-only across local, archive, and Supabase -> stays unavailable
    supabasePayload = seedOnly
    await assert.rejects(() => wonderhopsForDay(day), /waiting on a verified publisher prompt source/i)
  } finally {
    process.chdir(origCwd)
    globalThis.fetch = origFetch
    if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl
    if (origKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = origKey
    await rm(dir, { recursive: true, force: true })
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

test('2026-12-13 Wonderhop archive rejects unlisted retry, accepts valid alias, awards 100 for petphone on Future Q2, and keeps first direction ranked', async () => {
  const puzzle = await wonderhopsForDay('2026-12-13')
  const futureQ2 = puzzle.prompts.future[1]!

  const rejected = scoreWonderhopsAnswer(futureQ2, 'future', 'zzqa-unlisted-gadget')
  assert.equal(rejected.accepted, false)
  assert.equal(rejected.score, 0)
  assert.match(rejected.detail, /dated archive/i)

  const aliasHit = scoreWonderhopsAnswer(futureQ2, 'future', 'furbo')
  assert.equal(aliasHit.accepted, true)
  assert.equal(aliasHit.matchedLabel, 'Pet camera')
  assert.ok(aliasHit.score > 0)

  const offList = scoreWonderhopsAnswer(futureQ2, 'future', 'petphone')
  assert.equal(offList.accepted, true)
  assert.equal(offList.matchedLabel, 'petphone')
  assert.equal(offList.tier, 'parfait')
  assert.equal(offList.score, 100)

  // Server sync preserves first completed direction as ranked while retaining local extra directions
  const skySeven = puzzle.prompts.sky.map((p) => p.entries[0]!.label)
  const futureSeven = puzzle.prompts.future.map((p) => p.entries[0]!.label)
  const skyReplay = replayWonderhops('sky', skySeven, puzzle.prompts.sky)
  const futureReplay = replayWonderhops('future', futureSeven, puzzle.prompts.future)
  assert.ok(skyReplay.score > 0 && skyReplay.score <= WONDERHOPS_MAX_SCORE)
  assert.ok(futureReplay.score > 0 && futureReplay.score <= WONDERHOPS_MAX_SCORE)
  const synced = mergeWonderhopsSavedRun(
    {
      firstMode: 'sky',
      mode: 'sky',
      answers: skySeven,
      seconds: 35,
      runs: {
        sky: { answers: skySeven, seconds: 35 },
        future: { answers: futureSeven, seconds: 44 },
      },
    },
    {
      score: skyReplay.score,
      stats: { seconds: 35 },
      moves: { mode: 'sky', answers: skySeven },
    },
  )
  assert.equal(synced.firstMode, 'sky')
  assert.equal(synced.mode, 'sky')
  assert.deepEqual(synced.answers, skySeven)
  assert.equal(synced.runs?.future?.answers.length, WONDERHOPS_ROUNDS)
})

test('wonderhopsForDay recovers from transient timeout and 503 archive failures on the same request and keeps missing dates unavailable', async () => {
  const day = '2099-03-04'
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
    // 1. Timeout on attempt 1, then same-date recovery on attempt 2
    let calls = 0
    globalThis.fetch = async () => {
      calls += 1
      if (calls === 1) throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      return new Response(JSON.stringify(fullSheet), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const recoveredTimeout = await wonderhopsForDay(day)
    assert.equal(calls, 2)
    assert.equal(recoveredTimeout.date, day)
    for (const mode of WONDERHOPS_MODES) assert.equal(recoveredTimeout.prompts[mode].length, WONDERHOPS_ROUNDS)

    // 2. 503 on attempt 1, then same-date recovery on attempt 2
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      if (calls === 1) return new Response('Service Unavailable', { status: 503 })
      return new Response(JSON.stringify(fullSheet), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const recovered503 = await wonderhopsForDay(day)
    assert.equal(calls, 2)
    assert.equal(recovered503.date, day)

    // 3. Missing date (404) stays unavailable without pointless retries
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Response('Not Found', { status: 404 })
    }
    await assert.rejects(() => wonderhopsForDay('2099-03-05'), /not released yet/i)
    assert.equal(calls, 1)

    // 4. Repeated timeouts fail cleanly as unavailable
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    }
    await assert.rejects(() => wonderhopsForDay('2099-03-06'), /could not load wonderhops edition/i)
    assert.equal(calls, 3)
  } finally {
    globalThis.fetch = origFetch
  }
})

test('wonderhopsForDay serves valid Supabase fallback within request budget when archive is slow', async (t) => {
  const day = '2099-03-07'
  const origFetch = globalThis.fetch
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY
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
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role'
    t.mock.method(supabaseAdmin, 'from', () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { payload: fullSheet }, error: null }),
          }),
        }),
      }),
    }))
    let calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Promise<Response>(() => {})
    }
    const startedAt = Date.now()
    const resolved = await wonderhopsForDay(day)
    const elapsedMs = Date.now() - startedAt
    assert.equal(calls, 1)
    assert.equal(resolved.date, day)
    for (const mode of WONDERHOPS_MODES) assert.equal(resolved.prompts[mode].length, WONDERHOPS_ROUNDS)
    assert.ok(elapsedMs < 5000, `expected fallback within 5000ms budget, got ${elapsedMs}ms`)
  } finally {
    globalThis.fetch = origFetch
    if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl
    if (origKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = origKey
  }
})

test('wonderhopsForDay bounds stalled body reads, stalled Supabase awaits, seed-only waits, and preserves same-date validation', async (t) => {
  const day = '2099-03-08'
  const origFetch = globalThis.fetch
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY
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
  const seedOnlySheet = {
    format: 'publisher-edition/v1',
    game: 'wonderhops',
    editionId: wonderhopsPuzzleNumber(day),
    sourceDate: day,
    sourceUrl: 'https://wonderhop.io/',
    payload: {
      seed: day,
      modes: [...WONDERHOPS_MODES],
    },
  }
  const wrongDateSheet = {
    ...fullSheet,
    editionId: wonderhopsPuzzleNumber('2099-03-01'),
    sourceDate: '2099-03-01',
  }

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role'

    let supabaseMode: 'valid' | 'stalled' | 'wrong-date' = 'valid'
    t.mock.method(supabaseAdmin, 'from', () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => {
              if (supabaseMode === 'stalled') return new Promise(() => {})
              if (supabaseMode === 'wrong-date') return { data: { payload: wrongDateSheet }, error: null }
              return { data: { payload: fullSheet }, error: null }
            },
          }),
        }),
      }),
    }))

    // 1. Stalled body after 200 OK headers falls back to valid Supabase within budget
    let calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Response(new ReadableStream({ start() {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const bodyStart = Date.now()
    const bodyFallback = await wonderhopsForDay(day)
    const bodyElapsed = Date.now() - bodyStart
    assert.equal(calls, 1)
    assert.equal(bodyFallback.date, day)
    assert.ok(bodyElapsed < 5000, `expected stalled-body fallback within 5000ms, got ${bodyElapsed}ms`)

    // 2. Seed-only archive + stalled Supabase rejects cleanly instead of hanging
    supabaseMode = 'stalled'
    globalThis.fetch = async () =>
      new Response(JSON.stringify(seedOnlySheet), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    const seedStart = Date.now()
    await assert.rejects(() => wonderhopsForDay(day), /waiting on a verified publisher prompt source/i)
    const seedElapsed = Date.now() - seedStart
    assert.ok(seedElapsed < 4000, `expected seed-only + stalled Supabase within 4000ms, got ${seedElapsed}ms`)

    // 3. Stalled Supabase on 404 archive does not hang
    globalThis.fetch = async () => new Response('Not Found', { status: 404 })
    const sbStart = Date.now()
    await assert.rejects(() => wonderhopsForDay(day), /not released yet/i)
    const sbElapsed = Date.now() - sbStart
    assert.ok(sbElapsed < 4000, `expected stalled Supabase + 404 within 4000ms, got ${sbElapsed}ms`)

    // 4. Stalled body + stalled Supabase both fail cleanly within budget
    globalThis.fetch = async () =>
      new Response(new ReadableStream({ start() {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    const bothStart = Date.now()
    await assert.rejects(() => wonderhopsForDay(day), /could not load wonderhops edition/i)
    const bothElapsed = Date.now() - bothStart
    assert.ok(bothElapsed < 7500, `expected stalled body + Supabase within 7500ms, got ${bothElapsed}ms`)

    // 4b. Stalled body whose stream cancel() promise never settles does not hang
    globalThis.fetch = async () =>
      new Response(
        new ReadableStream({
          start() {},
          cancel() {
            return new Promise<void>(() => {})
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    const neverCancelStart = Date.now()
    await assert.rejects(() => wonderhopsForDay(day), /could not load wonderhops edition/i)
    const neverCancelElapsed = Date.now() - neverCancelStart
    assert.ok(
      neverCancelElapsed < 7500,
      `expected never-settling stream cancel to abort within 7500ms, got ${neverCancelElapsed}ms`,
    )

    // 4c. Stalled headers + stalled Supabase both fail cleanly within budget
    globalThis.fetch = async () => new Promise<Response>(() => {})
    const stalledHdrStart = Date.now()
    await assert.rejects(() => wonderhopsForDay(day), /could not load wonderhops edition/i)
    const stalledHdrElapsed = Date.now() - stalledHdrStart
    assert.ok(stalledHdrElapsed < 7500, `expected stalled headers + Supabase within 7500ms, got ${stalledHdrElapsed}ms`)

    // 5. Slow-but-streaming multi-chunk body (>3500ms total) still completes cleanly
    const encoded = new TextEncoder().encode(JSON.stringify(fullSheet))
    const mid = Math.floor(encoded.length / 2)
    globalThis.fetch = async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(encoded.slice(0, mid))
            setTimeout(() => {
              c.enqueue(encoded.slice(mid))
            }, 1900)
            setTimeout(() => {
              c.close()
            }, 3800)
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    const streamed = await wonderhopsForDay(day)
    assert.equal(streamed.date, day)
    for (const mode of WONDERHOPS_MODES) assert.equal(streamed.prompts[mode].length, WONDERHOPS_ROUNDS)

    // 6. Wrong-date archive and wrong-date Supabase are rejected without retrying
    supabaseMode = 'wrong-date'
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Response(JSON.stringify(wrongDateSheet), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    await assert.rejects(() => wonderhopsForDay(day), /different edition/i)
    assert.equal(calls, 1)
  } finally {
    globalThis.fetch = origFetch
    if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl
    if (origKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = origKey
  }
})

test('2026-12-20 Wonderhop Sky scores sourced off-list entries in both player logic and server verifier while rejecting unlisted answers', async () => {
  const puzzle = await wonderhopsForDay('2026-12-20')
  const skyQ1 = puzzle.prompts.sky[0]!

  const steve = scoreWonderhopsAnswer(skyQ1, 'sky', 'STEVE')
  assert.equal(steve.accepted, true)
  assert.equal(steve.matchedLabel, 'STEVE')
  assert.equal(steve.tier, 'rate')
  assert.equal(steve.score, 10)

  const balloon = scoreWonderhopsAnswer(skyQ1, 'sky', 'weather balloon')
  assert.equal(balloon.accepted, true)
  assert.equal(balloon.matchedLabel, 'weather balloon')
  assert.equal(balloon.score, 10)

  const invented = scoreWonderhopsAnswer(skyQ1, 'sky', 'zzqa-invented-sky')
  assert.equal(invented.accepted, false)
  assert.equal(invented.score, 0)

  const answers = ['STEVE', ...puzzle.prompts.sky.slice(1).map((p) => p.entries[0]!.label)]
  const expected = replayWonderhops('sky', answers, puzzle.prompts.sky)
  const parsed = VERIFIERS.wonderhops.moves.parse({ mode: 'sky', answers })
  const verified = await VERIFIERS.wonderhops.check('2026-12-20', parsed as never, { seconds: 25 })
  assert.equal(typeof verified, 'object')
  if (typeof verified === 'object') {
    assert.equal(verified.score, expected.score)
  }

  // Archived alias ('nuages' -> 'Cloud') scores identically in player logic and server verifier
  const aliasRes = scoreWonderhopsAnswer(skyQ1, 'sky', 'nuages')
  assert.equal(aliasRes.accepted, true)
  assert.equal(aliasRes.rejectionReason, undefined)
  assert.equal(aliasRes.matchedLabel, 'Cloud')
  assert.equal(aliasRes.score, 100)
  const aliasAnswers = ['nuages', ...puzzle.prompts.sky.slice(1).map((p) => p.entries[0]!.label)]
  const aliasExpected = replayWonderhops('sky', aliasAnswers, puzzle.prompts.sky)
  const aliasParsed = VERIFIERS.wonderhops.moves.parse({ mode: 'sky', answers: aliasAnswers })
  const aliasVerified = await VERIFIERS.wonderhops.check('2026-12-20', aliasParsed as never, { seconds: 25 })
  assert.equal(typeof aliasVerified, 'object')
  if (typeof aliasVerified === 'object') {
    assert.equal(aliasVerified.score, aliasExpected.score)
  }

  // Verified plural/spacing variants of short/multi-word archived entries match identically on client and server replay
  for (const [variant, expectedLabel] of [
    ['UFOs', 'UFO'],
    ['kites', 'Kite'],
    ['hotairballoons', 'Hot air balloon'],
  ] as const) {
    const res = scoreWonderhopsAnswer(skyQ1, 'sky', variant)
    assert.equal(res.accepted, true)
    assert.equal(res.matchedLabel, expectedLabel)
    const variantAnswers = [variant, ...puzzle.prompts.sky.slice(1).map((p) => p.entries[0]!.label)]
    const clientReplay = replayWonderhops('sky', variantAnswers, puzzle.prompts.sky)
    const parsedMoves = VERIFIERS.wonderhops.moves.parse({ mode: 'sky', answers: variantAnswers })
    const serverReplay = await VERIFIERS.wonderhops.check('2026-12-20', parsedMoves as never, { seconds: 25 })
    assert.equal(typeof serverReplay, 'object')
    if (typeof serverReplay === 'object') {
      assert.equal(serverReplay.score, clientReplay.score)
    }
  }

  // Short plural/ies/space-collapsed variants and local refusal reasons match Wonderhop rules
  const abyssVariantPrompt: WonderhopsPrompt = {
    ...abyssPrompt,
    entries: [
      ...abyssPrompt.entries,
      { label: 'City', popularity: 0.4, year: 0, hasYear: false },
      { label: 'T-shirt', popularity: 1.2, year: 0, hasYear: false },
    ],
  }
  assert.equal(scoreWonderhopsAnswer(abyssVariantPrompt, 'abyss', 'foxes').matchedLabel, 'Fox')
  assert.equal(scoreWonderhopsAnswer(abyssVariantPrompt, 'abyss', 'cities').matchedLabel, 'City')
  assert.equal(scoreWonderhopsAnswer(abyssVariantPrompt, 'abyss', 'tshirts').matchedLabel, 'T-shirt')

  const nonLetters = scoreWonderhopsAnswer(skyQ1, 'sky', '???')
  assert.equal(nonLetters.accepted, false)
  assert.equal(nonLetters.rejectionReason, 'no-letters')
  assert.equal(nonLetters.score, 0)
  assert.match(nonLetters.detail, /letters/i)

  const gibberish = scoreWonderhopsAnswer(skyQ1, 'sky', 'qwerty')
  assert.equal(gibberish.accepted, false)
  assert.equal(gibberish.rejectionReason, 'non-answer')
  assert.equal(gibberish.score, 0)
  assert.match(gibberish.detail, /real try/i)

  const trapMiss = scoreWonderhopsAnswer(skyPrompt, 'sky', 'nice')
  assert.equal(trapMiss.accepted, false)
  assert.equal(trapMiss.rejectionReason, 'not-in-archive')
  assert.equal(trapMiss.score, 0)
})

test('Wonderhops route returns 404 for unpublished dates, 503 for transient outages, and 200 for published dates', async () => {
  const origFetch = globalThis.fetch
  const fullSheet = {
    format: 'publisher-edition/v1',
    game: 'wonderhops',
    editionId: wonderhopsPuzzleNumber('2026-12-20'),
    sourceDate: '2026-12-20',
    sourceUrl: 'https://wonderhop.io/',
    payload: {
      seed: '2026-12-20',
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
    // 1. Unpublished 2099-03-05 -> WonderhopsMissingEditionError and HTTP 404
    globalThis.fetch = async () => new Response('Not Found', { status: 404 })
    await assert.rejects(
      () => wonderhopsForDay('2099-03-05'),
      (err) =>
        err instanceof WonderhopsMissingEditionError && err.kind === 'missing-edition' && err.day === '2099-03-05',
    )
    const missingRes = await dailyRouteGet(new Request('http://localhost/api/daily/wonderhops?d=2099-03-05'), {
      params: Promise.resolve({ game: 'wonderhops' }),
    })
    assert.equal(missingRes.status, 404)
    assert.equal(missingRes.headers.get('cache-control'), 'no-store')
    const missingBody = (await missingRes.json()) as { error?: string; missingEdition?: boolean }
    assert.equal(missingBody.missingEdition, true)
    assert.match(missingBody.error ?? '', /not released yet/i)

    // 2. Transient failure -> HTTP 503
    globalThis.fetch = async () => new Response('Service Unavailable', { status: 503 })
    const outageRes = await dailyRouteGet(new Request('http://localhost/api/daily/wonderhops?d=2099-03-06'), {
      params: Promise.resolve({ game: 'wonderhops' }),
    })
    assert.equal(outageRes.status, 503)

    // 3. Published date -> HTTP 200 with requested edition
    globalThis.fetch = async () =>
      new Response(JSON.stringify(fullSheet), { status: 200, headers: { 'content-type': 'application/json' } })
    const okRes = await dailyRouteGet(new Request('http://localhost/api/daily/wonderhops?d=2026-12-20'), {
      params: Promise.resolve({ game: 'wonderhops' }),
    })
    assert.equal(okRes.status, 200)
    const okBody = (await okRes.json()) as {
      day: string
      sourceDate: string
      puzzle: { date: string; prompts: Record<string, unknown[]> }
    }
    assert.equal(okBody.day, '2026-12-20')
    assert.equal(okBody.sourceDate, '2026-12-20')
    assert.equal(okBody.puzzle.date, '2026-12-20')
    assert.equal(okBody.puzzle.prompts.sky?.length, WONDERHOPS_ROUNDS)
  } finally {
    globalThis.fetch = origFetch
  }
})

test('Wonderhop importer retains all noms aliases and matcher handles British/American spelling and listed preference', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'wh-noms-'))
  const day = '2026-12-25'
  try {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          questions: Array.from({ length: WONDERHOPS_ROUNDS }, (_, qIdx) => ({
            id: `q-${qIdx}`,
            text: { en: `Prompt ${qIdx}` },
            answers: [
              {
                noms: { en: 'Couch', de: 'Sofa', it: 'Divano' },
                names: ['Canapé', 'Couch'],
                p: 15,
              },
              {
                noms: { en: 'Catalog' },
                names: ['Catalog'],
                p: 5,
              },
              {
                noms: { en: 'Sofa' },
                names: ['Sofa'],
                p: 0.05,
                horsListe: true,
              },
            ],
          })),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    const captured = await captureWonderhopsEdition(day, { archiveDir: dir, fetchImpl: mockFetch, maxDay: day })
    assert.equal(captured.status, 'captured')
    const saved = JSON.parse(await readFile(captured.path, 'utf8'))
    const q0 = saved.payload.prompts.sky[0] as WonderhopsPrompt
    assert.ok(q0.entries[0]!.aliases?.includes('Sofa'))
    assert.ok(q0.entries[0]!.aliases?.includes('Divano'))

    // Listed entry takes precedence over off-list entry sharing the same alias, earning listed score
    const sofaMatch = scoreWonderhopsAnswer(q0, 'sky', 'Sofa')
    assert.equal(sofaMatch.accepted, true)
    assert.equal(sofaMatch.matchedLabel, 'Couch')
    assert.equal(sofaMatch.score, 100)

    // British/American spelling equivalence (-ogue / -og)
    const catMatch = scoreWonderhopsAnswer(q0, 'sky', 'catalogue')
    assert.equal(catMatch.accepted, true)
    assert.equal(catMatch.matchedLabel, 'Catalog')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
