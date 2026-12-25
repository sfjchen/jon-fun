import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  buildWorldWarpDisplayCountries,
  fillWorldWarpLandlockedGaps,
  formatWorldWarpLabel,
  formatWorldWarpPeriod,
  formatWorldWarpValue,
  interpolateWorldWarpMorph,
  prepareWorldWarpMorph,
  readableWorldWarpUnit,
  replayWorldWarp,
  topWorldWarpValues,
  worldWarpCleanOrg,
  worldWarpGist,
  worldWarpInfoSources,
  worldWarpSpansYears,
  type WorldWarpChoice,
} from '../src/lib/world-warp'
import { worldWarpForDay } from '../src/lib/daily/world-warp'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import {
  archiveWorldWarp,
  buildWorldWarpSheet,
  discoverCatalogUrl,
  expandWorldWarpBook,
  findVerifiedCorrectIndex,
} from '../scripts/import-world-warp.mjs'

function makeFact(id: string, title: string, values: Record<string, number>) {
  return {
    id,
    title,
    year: 2024,
    unit: 'people',
    topic: 'Population',
    organization: 'Test Org',
    explanation: `Explanation for ${id}`,
    about: `About ${id} (with aside). Second sentence here.`,
    period: { kind: 'latest', end: 2024 } as { kind: string; start?: number; end?: number },
    coverage: 6,
    sources: [{ title: 'Test Source', url: 'https://example.com/source' }],
    values,
  }
}

function makeBookAndMaps(correctPerRound = [2, 1, 3, 0, 2]) {
  const codes = ['aa', 'bb', 'cc', 'dd', 'ee', 'ff']
  const countryMeta = Object.fromEntries(codes.map((c) => [c, { name: c.toUpperCase(), continent: 'Europe' }]))
  const facts: ReturnType<typeof makeFact>[] = []
  const factIds: string[] = []
  const todayRounds: number[][] = []
  const mapsByRound: Array<{
    width: number
    height: number
    countries: Record<string, { d: string; targetShare: number }>
  }> = []

  for (let r = 0; r < 5; r++) {
    const roundIndices: number[] = []
    const roundDistributions = [
      { aa: 100, bb: 1, cc: 1, dd: 1, ee: 1, ff: 1 },
      { aa: 1, bb: 100, cc: 1, dd: 1, ee: 1, ff: 1 },
      { aa: 1, bb: 1, cc: 100, dd: 1, ee: 1, ff: 1 },
      { aa: 1, bb: 1, cc: 1, dd: 100, ee: 1, ff: 1 },
    ]
    for (let c = 0; c < 4; c++) {
      const id = `fact-${r}-${c}`
      facts.push(makeFact(id, `Fact ${r}-${c}`, roundDistributions[c]!))
      roundIndices.push(factIds.length)
      factIds.push(id)
    }
    todayRounds.push(roundIndices)
    const targetDist = roundDistributions[correctPerRound[r]!]!
    const total = Object.values(targetDist).reduce((a, b) => a + b, 0)
    mapsByRound.push({
      width: 1000,
      height: 500,
      countries: Object.fromEntries(
        codes.map((code) => [
          code,
          { d: `M0,0L10,0L10,10Z`, targetShare: targetDist[code as keyof typeof targetDist] / total },
        ]),
      ),
    })
  }

  return { facts, factIds, todayRounds, mapsByRound, countryMeta }
}

test('replayWorldWarp scores 0, 3, and 5 for 0, 3, and 5 correct picks', () => {
  const rounds = [
    { correctIndex: 0 },
    { correctIndex: 1 },
    { correctIndex: 2 },
    { correctIndex: 3 },
    { correctIndex: 1 },
  ]
  assert.deepEqual(replayWorldWarp(rounds, [1, 0, 0, 0, 0]), {
    score: 0,
    correctCount: 0,
    results: [false, false, false, false, false],
  })
  assert.deepEqual(replayWorldWarp(rounds, [0, 0, 2, 0, 1]), {
    score: 3,
    correctCount: 3,
    results: [true, false, true, false, true],
  })
  assert.deepEqual(replayWorldWarp(rounds, [0, 1, 2, 3, 1]), {
    score: 5,
    correctCount: 5,
    results: [true, true, true, true, true],
  })
})

test('replayWorldWarp rejects wrong length or out-of-range choice', () => {
  const rounds = [
    { correctIndex: 0 },
    { correctIndex: 1 },
    { correctIndex: 2 },
    { correctIndex: 3 },
    { correctIndex: 1 },
  ]
  assert.equal(typeof replayWorldWarp(rounds, [0, 1]), 'string')
  assert.equal(typeof replayWorldWarp(rounds, [0, 1, 2, 3, 4]), 'string')
})

test('discoverCatalogUrl discovers /data/geo/country-facts.json?cdn=1, CloudFront preload URLs, and legacy /assets URLs', () => {
  assert.equal(
    discoverCatalogUrl('<link rel="preload" href="/data/geo/country-facts.json?cdn=1" as="fetch" crossorigin>'),
    '/data/geo/country-facts.json?cdn=1',
  )
  assert.equal(
    discoverCatalogUrl(
      '<link rel="preload" href="https://d3gjruutuodox.cloudfront.net/abc/country-facts.json?n=455" as="fetch" crossorigin>',
    ),
    'https://d3gjruutuodox.cloudfront.net/abc/country-facts.json?n=455',
  )
  assert.equal(
    discoverCatalogUrl('<link rel="preload" href="/assets/abc123/country-facts.json" as="fetch">'),
    '/assets/abc123/country-facts.json',
  )
  assert.equal(
    discoverCatalogUrl('<html></html>', "const url='/data/geo/country-facts.json';"),
    '/data/geo/country-facts.json',
  )
  assert.throws(() => discoverCatalogUrl('<html></html>'), /Missing country-facts\.json URL/)
})

test('buildWorldWarpSheet verifies answers and rejects date mismatches or missing answer keys', () => {
  const { facts, factIds, todayRounds, mapsByRound, countryMeta } = makeBookAndMaps()
  const day = '2026-12-12'

  const sheet = buildWorldWarpSheet({
    day,
    daily: { facts: factIds, today: { day, rounds: todayRounds } },
    book: { facts },
    countryMeta,
    mapsByRound,
  })
  assert.equal(sheet.editionId, day)
  assert.equal(sheet.sourceDate, day)
  assert.deepEqual(
    (sheet.payload as { rounds: Array<{ correctIndex: number }> }).rounds.map((r) => r.correctIndex),
    [2, 1, 3, 0, 2],
  )

  assert.throws(
    () =>
      buildWorldWarpSheet({
        day,
        daily: { facts: factIds, today: { day: '2026-12-13', rounds: todayRounds } },
        book: { facts },
        countryMeta,
        mapsByRound,
      }),
    /expected 2026-12-12/,
  )

  const missingShareMaps = mapsByRound.map((m, idx) =>
    idx === 0
      ? {
          ...m,
          countries: Object.fromEntries(Object.entries(m.countries).map(([k, v]) => [k, { d: v.d }])),
        }
      : m,
  )
  assert.throws(
    () =>
      buildWorldWarpSheet({
        day,
        daily: { facts: factIds, today: { day, rounds: todayRounds } },
        book: { facts },
        countryMeta,
        mapsByRound: missingShareMaps,
      }),
    /Missing targetShare answer key/,
  )

  assert.throws(
    () =>
      findVerifiedCorrectIndex(mapsByRound[0]!.countries, [
        facts[0]!,
        facts[1]!,
        { ...facts[2]!, values: undefined as unknown as Record<string, number> },
        facts[3]!,
      ]),
    /Missing World Warp answer values/,
  )

  assert.throws(
    () =>
      validatePublisherEdition('world-warp', day, {
        ...sheet,
        editionId: '2026-12-13',
      }),
    /edition date does not match/,
  )

  const badRoundPayload = structuredClone(sheet.payload) as { rounds: Array<{ correctIndex?: number }> }
  delete badRoundPayload.rounds[0]!.correctIndex
  assert.throws(() =>
    validatePublisherEdition('world-warp', day, {
      ...sheet,
      payload: badRoundPayload,
    }),
  )
})

test('buildWorldWarpSheet captures verified values and source metadata while older sheets remain valid', () => {
  const { facts, factIds, todayRounds, mapsByRound, countryMeta } = makeBookAndMaps()
  const day = '2026-12-13'
  const sheet = buildWorldWarpSheet({
    day,
    daily: { facts: factIds, today: { day, rounds: todayRounds } },
    book: { facts },
    countryMeta,
    mapsByRound,
  })
  const rounds = (sheet.payload as { rounds: Array<{ correctIndex: number; choices: Array<Record<string, unknown>> }> })
    .rounds
  const r0 = rounds[0]!
  const answer = r0.choices[r0.correctIndex]!
  const distractor = r0.choices.find((_, idx) => idx !== r0.correctIndex)!
  assert.equal(answer.coverage, 6)
  assert.ok(Array.isArray(answer.sources) && answer.sources.length === 1)
  assert.deepEqual(answer.period, { kind: 'latest', end: 2024 })
  assert.equal((answer.values as Record<string, number>).cc, 100)
  assert.equal(distractor.values, undefined)

  // Older sheet without about, period, coverage, sources, or values still validates.
  const legacyPayload = structuredClone(sheet.payload) as {
    rounds: Array<{ choices: Array<Record<string, unknown>> }>
  }
  for (const round of legacyPayload.rounds) {
    for (const c of round.choices) {
      delete c.about
      delete c.period
      delete c.coverage
      delete c.sources
      delete c.values
    }
  }
  const legacy = validatePublisherEdition('world-warp', day, { ...sheet, payload: legacyPayload })
  assert.equal(legacy.editionId, day)
})

test('World Warp formatting helpers match Geographido label, period, gist, value, and top-3 rules', () => {
  assert.equal(
    formatWorldWarpLabel({ title: 'Total forest area', unit: 'square kilometers' }),
    'Total forest area (km²)',
  )
  assert.equal(formatWorldWarpLabel({ title: 'Number of lighthouses', unit: 'lighthouses' }), 'Number of lighthouses')
  assert.equal(
    formatWorldWarpPeriod({ period: { kind: 'cumulative', start: 1924, end: 2026 }, year: 2026 }),
    'Cumulative: 1924–2026',
  )
  assert.equal(formatWorldWarpPeriod({ year: 2024 }), 'Latest year: 2024')
  assert.equal(formatWorldWarpValue(0.04567), '0.0457')
  assert.equal(formatWorldWarpValue(1250000), '1.3M')
  assert.equal(worldWarpGist('Export value in U.S. dollars (USD). Extra note.'), 'Export value in U.S. dollars.')
  assert.deepEqual(topWorldWarpValues({ aa: 10, bb: 500, cc: 30, dd: 200 }, 3), [
    ['bb', 500],
    ['dd', 200],
    ['cc', 30],
  ])
  const faoOrg =
    'FAOSTAT, Food and Agriculture Organization of the United Nations (FAO), uri: https://www.fao.org/faostat/en/#data/RL, publisher: Food and Agriculture Organization of the United Nations (FAO)'
  assert.equal(worldWarpCleanOrg(faoOrg), 'FAOSTAT, Food and Agriculture Organization of the United Nations (FAO)')
  assert.deepEqual(
    worldWarpInfoSources({
      organization: faoOrg,
      sources: [{ title: 'Forest area (sq. km)', url: 'https://data.worldbank.org/indicator/AG.LND.FRST.K2' }],
    }),
    [
      { title: 'Forest area (sq. km)', url: 'https://data.worldbank.org/indicator/AG.LND.FRST.K2' },
      {
        title: 'FAOSTAT, Food and Agriculture Organization of the United Nations (FAO)',
        url: 'https://www.fao.org/faostat/en/#data/RL',
      },
    ],
  )
})

test('World Warp preserves observed zero vs missing observations and cumulative period metadata', () => {
  const { facts, factIds, todayRounds, mapsByRound, countryMeta } = makeBookAndMaps()
  // Round 0 choice 0 is a distractor with a cumulative period; choice 2 is the answer with an observed 0 and a missing country.
  facts[0]!.period = { kind: 'cumulative', start: 2020, end: 2026 }
  facts[2]!.values = { aa: 1, bb: 0, cc: 173063.7, dd: 1, ee: 1 }
  facts[2]!.coverage = 5
  const sheet = buildWorldWarpSheet({
    day: '2026-12-13',
    daily: { facts: factIds, today: { day: '2026-12-13', rounds: todayRounds } },
    book: { facts },
    countryMeta,
    mapsByRound,
  })
  const r0 = (sheet.payload as { rounds: Array<{ correctIndex: number; choices: Array<Record<string, unknown>> }> })
    .rounds[0]!
  const covidDistractor = r0.choices[0]! as unknown as WorldWarpChoice
  const answer = r0.choices[r0.correctIndex]!
  const answerValues = answer.values as Record<string, number>
  assert.equal(worldWarpSpansYears(covidDistractor), true)
  assert.equal(formatWorldWarpPeriod(covidDistractor), 'Cumulative: 2020–2026')
  assert.equal(answerValues.bb, 0)
  assert.equal(answerValues.ff, undefined)
  assert.equal(formatWorldWarpValue(0), '0')
  assert.equal(formatWorldWarpValue(173063.7), '173,063.7')
  assert.equal(readableWorldWarpUnit('square kilometers'), 'km²')
})

test('worldWarpForDay retries once on transient timeout or 503 and returns null immediately on 404', async () => {
  const { facts, factIds, todayRounds, mapsByRound, countryMeta } = makeBookAndMaps()
  const day = '2026-12-19'
  const sheet = buildWorldWarpSheet({
    day,
    daily: { facts: factIds, today: { day, rounds: todayRounds } },
    book: { facts },
    countryMeta,
    mapsByRound,
  })
  const missingLocal = async () => {
    const err = new Error('ENOENT') as NodeJS.ErrnoException
    err.code = 'ENOENT'
    throw err
  }

  let timeoutCalls = 0
  const afterTimeout = await worldWarpForDay(day, {
    readLocal: missingLocal,
    retryDelayMs: 0,
    fetchImpl: async () => {
      timeoutCalls++
      if (timeoutCalls === 1) throw new DOMException('The operation timed out', 'TimeoutError')
      return new Response(JSON.stringify(sheet), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  assert.equal(timeoutCalls, 2)
  assert.equal(afterTimeout?.day, day)
  assert.equal(afterTimeout?.rounds.length, 5)

  let transient503Calls = 0
  const after503 = await worldWarpForDay(day, {
    readLocal: missingLocal,
    retryDelayMs: 0,
    fetchImpl: async () => {
      transient503Calls++
      if (transient503Calls === 1) return new Response('Service Unavailable', { status: 503 })
      return new Response(JSON.stringify(sheet), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  assert.equal(transient503Calls, 2)
  assert.equal(after503?.day, day)

  let notFoundCalls = 0
  const missing = await worldWarpForDay(day, {
    readLocal: missingLocal,
    retryDelayMs: 0,
    fetchImpl: async () => {
      notFoundCalls++
      return new Response('Not Found', { status: 404 })
    },
  })
  assert.equal(notFoundCalls, 1)
  assert.equal(missing, null)

  let repeated503Calls = 0
  await assert.rejects(
    () =>
      worldWarpForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          repeated503Calls++
          return new Response('Service Unavailable', { status: 503 })
        },
      }),
    /Could not load World Warp edition/,
  )
  assert.equal(repeated503Calls, 2)

  let repeatedTimeoutCalls = 0
  await assert.rejects(
    () =>
      worldWarpForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          repeatedTimeoutCalls++
          throw new DOMException('The operation timed out', 'TimeoutError')
        },
      }),
    /Could not load World Warp edition \(request timed out\)/,
  )
  assert.equal(repeatedTimeoutCalls, 2)

  let forbiddenCalls = 0
  await assert.rejects(
    () =>
      worldWarpForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          forbiddenCalls++
          return new Response('Forbidden', { status: 403 })
        },
      }),
    /Could not load World Warp edition/,
  )
  assert.equal(forbiddenCalls, 1)

  let wrongDateCalls = 0
  await assert.rejects(
    () =>
      worldWarpForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          wrongDateCalls++
          return new Response(JSON.stringify({ ...sheet, sourceDate: '2026-12-18' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        },
      }),
    /Publisher returned a different edition/,
  )
  assert.equal(wrongDateCalls, 1)

  const ref = after503?.referenceCountries
  assert.equal(ref, undefined, 'synthetic aa..ff codes do not match Natural Earth country names')

  const realMeta = {
    ...countryMeta,
    cn: { name: 'China', continent: 'Asia' },
    so: { name: 'Somalia', continent: 'Africa' },
    xs: { name: 'Somaliland', continent: 'Africa' },
    es: { name: 'Spain', continent: 'Europe' },
    be: { name: 'Belgium', continent: 'Europe' },
    de: { name: 'Germany', continent: 'Europe' },
    fr: { name: 'France', continent: 'Europe' },
    nl: { name: 'Netherlands', continent: 'Europe' },
    at: { name: 'Austria', continent: 'Europe' },
    ch: { name: 'Switzerland', continent: 'Europe' },
  }
  const realSheet = buildWorldWarpSheet({
    day,
    daily: { facts: factIds, today: { day, rounds: todayRounds } },
    book: { facts },
    countryMeta: realMeta,
    mapsByRound,
  })
  const realLoaded = await worldWarpForDay(day, {
    readLocal: missingLocal,
    retryDelayMs: 0,
    fetchImpl: async () =>
      new Response(JSON.stringify(realSheet), { status: 200, headers: { 'content-type': 'application/json' } }),
  })
  const realRef = realLoaded?.referenceCountries
  assert.ok(realRef)
  assert.ok(realRef.so && realRef.xs, 'Natural Earth reference includes separate Somalia (so) and Somaliland (xs)')
  assert.notEqual(realRef.so, realRef.xs)
  const cnNums = realRef.cn!.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
  let cnMinX = Infinity
  let cnMaxX = -Infinity
  let cnMinY = Infinity
  let cnMaxY = -Infinity
  for (let i = 0; i + 1 < cnNums.length; i += 2) {
    cnMinX = Math.min(cnMinX, cnNums[i]!)
    cnMaxX = Math.max(cnMaxX, cnNums[i]!)
    cnMinY = Math.min(cnMinY, cnNums[i + 1]!)
    cnMaxY = Math.max(cnMaxY, cnNums[i + 1]!)
  }
  assert.ok(cnMaxX - cnMinX > cnMaxY - cnMinY, 'China Equal Earth reference outline should be wider than tall')
  const filledRef = fillWorldWarpLandlockedGaps(
    Object.fromEntries(Object.entries(realRef).map(([id, d]) => [id, { d }])),
  )
  assert.notEqual(filledRef.es?.d, realRef.es)
  assert.notEqual(filledRef.be?.d, realRef.be)
  assert.notEqual(filledRef.ch?.d, realRef.ch)

  const roundWithXs = {
    so: { d: 'M0,0L20,0L20,20Z', enlarged: false, targetShare: 0.2 },
    xs: { d: 'M100,100L150,100L150,150Z', enlarged: true, targetShare: 0.1 },
  }
  const compareFromNaturalEarth = buildWorldWarpDisplayCountries(roundWithXs, realRef, true)
  assert.equal(compareFromNaturalEarth.find((c) => c.id === 'xs')?.d, realRef.xs)
  assert.equal(compareFromNaturalEarth.find((c) => c.id === 'xs')?.enlarged, false)
  assert.equal(compareFromNaturalEarth.find((c) => c.id === 'xs')?.targetShare, 0.1)
  assert.equal(compareFromNaturalEarth.find((c) => c.id === 'so')?.d, realRef.so)
  assert.equal(compareFromNaturalEarth.find((c) => c.id === 'so')?.targetShare, 0.2)
})

test('buildWorldWarpDisplayCountries swaps to reference geometry without warped fallbacks', () => {
  const roundCountries = {
    so: { d: 'M0,0L20,0L20,20Z', enlarged: true, targetShare: 0.2 },
    xs: { d: 'M100,100L150,100L150,150Z', enlarged: false, targetShare: 0.1 },
    zz: { d: 'M200,200L220,200L220,220Z', enlarged: true, targetShare: 0.05 },
  }
  const referenceCountries = {
    so: 'M1,1L2,1L2,2Z',
    xs: 'M5,5L6,5L6,6Z',
    et: 'M3,3L4,3L4,4Z',
  }
  const compare = buildWorldWarpDisplayCountries(roundCountries, referenceCountries, true)
  assert.deepEqual(
    compare.map((c) => c.id),
    ['so', 'xs', 'et'],
  )
  assert.equal(
    compare.find((c) => c.id === 'zz'),
    undefined,
  )
  assert.equal(compare.find((c) => c.id === 'so')?.enlarged, false)
  assert.equal(compare.find((c) => c.id === 'so')?.targetShare, 0.2)
  assert.equal(compare.find((c) => c.id === 'xs')?.d, referenceCountries.xs)
  assert.equal(compare.find((c) => c.id === 'xs')?.targetShare, 0.1)
  assert.equal(compare.find((c) => c.id === 'et')?.targetShare, null)

  const warped = buildWorldWarpDisplayCountries(roundCountries, referenceCountries, false)
  assert.equal(warped.find((c) => c.id === 'xs')?.d, roundCountries.xs.d)
  assert.equal(warped.find((c) => c.id === 'zz')?.d, roundCountries.zz.d)
})

test('fillWorldWarpLandlockedGaps merges small excluded microstate gaps into owner without growing large holes', () => {
  // Spain (es) and France (fr) enclose a small 2x2 gap (ad) between x=9..11, y=4..6,
  // while France shares its outer border with Belgium (be) so the outer loop has >2 owners.
  const baseCountries: Record<string, { d: string; targetShare?: number }> = {
    es: { d: 'M0,0L10,0L10,4L9,4L9,6L10,6L10,10L0,10Z', targetShare: 0.4 },
    fr: { d: 'M10,0L20,0L20,10L10,10L10,6L11,6L11,4L10,4Z', targetShare: 0.4 },
    be: { d: 'M20,0L30,0L30,10L20,10Z' },
    de: { d: 'M30,0L40,0L40,10L30,10Z' },
    at: { d: 'M60,0L70,0L70,10L60,10Z' },
    ch: { d: 'M70,0L80,0L80,10L70,10Z' },
  }
  const filled = fillWorldWarpLandlockedGaps(baseCountries)
  assert.notEqual(filled.es!.d, baseCountries.es!.d)
  assert.equal(filled.es!.targetShare, 0.4)
  assert.equal(filled.fr!.d, baseCountries.fr!.d)

  // Gap larger than 15% of owner area is left unfilled (fail closed).
  const oversizedGap: Record<string, { d: string; targetShare?: number }> = {
    ...baseCountries,
    es: { d: 'M0,0L10,0L10,2L6,2L6,8L10,8L10,10L0,10Z' },
    fr: { d: 'M10,0L24,0L24,10L10,10L10,8L14,8L14,2L10,2Z' },
  }
  const unmerged = fillWorldWarpLandlockedGaps(oversizedGap)
  assert.equal(unmerged.es!.d, oversizedGap.es!.d)
})

test('prepareWorldWarpMorph pairs rings of differing counts and winds and interpolates smoothly', () => {
  const distorted = [
    // CW square + small island
    { id: 'aa', d: 'M0,0L20,0L20,20L0,20ZM30,0L34,0L34,4L30,4Z' },
  ]
  const reference = [
    // CCW shifted & scaled square (single ring, opposite winding)
    { id: 'aa', d: 'M100,10L100,50L140,50L140,10Z' },
  ]
  const prepared = prepareWorldWarpMorph(distorted, reference)
  assert.equal(prepared.length, 1)
  const item = prepared[0]!
  assert.equal(item.rings.length, 2)
  const d0 = interpolateWorldWarpMorph(item.rings, 0)
  const dMid = interpolateWorldWarpMorph(item.rings, 0.5)
  const d1 = interpolateWorldWarpMorph(item.rings, 1)
  assert.ok(dMid.startsWith('M') && dMid.endsWith('Z'))
  assert.notEqual(dMid, d0)
  assert.notEqual(dMid, d1)
  // At t=0.5 the main ring centroid sits halfway between (10,10) and (120,30) = (65,20), not inverted at origin.
  const mainNums = dMid
    .split('Z')[0]!
    .match(/-?\d+(?:\.\d+)?/g)!
    .map(Number)
  let sx = 0
  let sy = 0
  for (let i = 0; i < mainNums.length; i += 2) {
    sx += mainNums[i]!
    sy += mainNums[i + 1]!
  }
  const cx = sx / (mainNums.length / 2)
  const cy = sy / (mainNums.length / 2)
  assert.ok(Math.abs(cx - 65) < 2, `expected midpoint cx near 65, got ${cx}`)
  assert.ok(Math.abs(cy - 20) < 2, `expected midpoint cy near 20, got ${cy}`)
})

test('archiveWorldWarp keeps maps for a day the catalog cannot resolve yet and builds it later', async () => {
  const { facts, factIds, todayRounds, mapsByRound, countryMeta } = makeBookAndMaps()
  const cwd = process.cwd()
  const dir = mkdtempSync(path.join(tmpdir(), 'world-warp-'))
  process.chdir(dir)
  try {
    const file = (name: string) => path.join(dir, '.publisher-editions/world-warp', name)
    let mapCalls = 0
    const run = (day: string, book: { facts: typeof facts }, dailyOverride?: object) =>
      archiveWorldWarp({
        day,
        daily: dailyOverride ?? { facts: factIds, today: { day, rounds: todayRounds } },
        countryMeta,
        book,
        loadMaps: async () => {
          mapCalls += 1
          return mapsByRound
        },
      })

    await assert.rejects(run('2026-12-12', { facts: facts.slice(1) }), /Unknown World Warp fact id "fact-0-0"/)
    assert.equal(existsSync(file('2026-12-12.pending')), true)
    assert.equal(existsSync(file('2026-12-12.json')), false)
    assert.equal(mapCalls, 1)

    // Re-running the same pending day reuses saved maps without re-fetching even if the publisher moved on.
    await run('2026-12-12', { facts }, { facts: factIds, today: { day: '2026-12-13', rounds: todayRounds } })
    assert.equal(existsSync(file('2026-12-12.json')), true)
    assert.equal(existsSync(file('2026-12-12.pending')), false)
    assert.equal(mapCalls, 1)

    // Re-running an already archived day never fetches maps or leaves a stray .pending file.
    await run('2026-12-12', { facts })
    assert.equal(existsSync(file('2026-12-12.pending')), false)
    assert.equal(mapCalls, 1)

    await run('2026-12-13', { facts }, { facts: factIds, today: { day: '2026-12-13', rounds: todayRounds } })
    assert.equal(existsSync(file('2026-12-13.json')), true)
    assert.equal(mapCalls, 2)
  } finally {
    process.chdir(cwd)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('archiveWorldWarp resolves expansion trade, urban, speakers, and collections facts as answers and distractors and retries from pending maps', async () => {
  const { facts, factIds, todayRounds, mapsByRound, countryMeta } = makeBookAndMaps([0, 1, 2, 3, 2])
  const codes = Object.keys(countryMeta)
  const tradeBaseFact = { ...facts[0]!, id: 'baci-exports-0101', title: 'Total export value: live horses' }
  const expandedIds = [...factIds]
  // Round 0 answer: trade (index 0); Round 1 answer: urban (index 5); Round 2 answer: speakers (index 10); Round 3 answer: collections (index 15).
  // Remaining expansion facts act as distractors across rounds 0..3.
  expandedIds[0] = 'trade-0-europe-baci-exports-0101'
  expandedIds[1] = 'cities-foreign'
  expandedIds[2] = 'speakers-bg'
  expandedIds[3] = 'wca-blindfolded'
  expandedIds[5] = 'cities-density'
  expandedIds[6] = 'trade-1-world-baci-exports-0101'
  expandedIds[10] = 'speakers-fr'
  expandedIds[11] = 'wca-333'
  expandedIds[15] = 'wca-444'
  expandedIds[14] = 'speakers-es'

  const baseBook = {
    facts: [tradeBaseFact, facts[4]!, facts[7]!, facts[8]!, facts[9]!, facts[12]!, facts[13]!, ...facts.slice(16)],
  }
  const expansion = {
    trade: {
      ids: codes,
      markets: { europe: 'Europe', world: 'World' },
      rows: [
        ['baci-exports-0101', 0, 'europe', codes.map((c) => facts[0]!.values[c]!)],
        ['baci-exports-0101', 1, 'world', codes.map((c) => facts[6]!.values[c]!)],
      ],
    },
    urban: [
      { ...facts[1]!, id: 'cities-foreign', topic: undefined },
      { ...facts[5]!, id: 'cities-density', topic: undefined },
    ],
    speakers: [
      { ...facts[2]!, id: 'speakers-bg', topic: 'Language and religion', period: { kind: 'cldr' } },
      { ...facts[10]!, id: 'speakers-fr', topic: 'Language and religion', period: { kind: 'cldr' } },
      { ...facts[14]!, id: 'speakers-es', topic: 'Language and religion', period: { kind: 'cldr' } },
    ],
    collections: [
      { ...facts[3]!, id: 'wca-blindfolded', topic: 'Contests and prizes' },
      { ...facts[11]!, id: 'wca-333', topic: 'Contests and prizes' },
      { ...facts[15]!, id: 'wca-444', topic: 'Contests and prizes' },
    ],
  }

  const expandedBook = expandWorldWarpBook(baseBook, expansion, expandedIds) as {
    facts: Array<{ id: string; title: string; topic?: string }>
  }
  assert.equal(
    expandedBook.facts.find((f) => f.id === 'trade-0-europe-baci-exports-0101')?.title,
    'Live horses exports to Europe',
  )
  assert.equal(
    expandedBook.facts.find((f) => f.id === 'trade-1-world-baci-exports-0101')?.title,
    'Live horses imports worldwide',
  )
  assert.equal(expandedBook.facts.find((f) => f.id === 'cities-foreign')?.topic, 'People and cities')

  const cwd = process.cwd()
  const dir = mkdtempSync(path.join(tmpdir(), 'world-warp-exp-'))
  process.chdir(dir)
  try {
    const file = (name: string) => path.join(dir, '.publisher-editions/world-warp', name)
    let expansionAvailable = false
    let calls = 0
    await assert.rejects(
      archiveWorldWarp({
        day: '2026-12-25',
        daily: { facts: expandedIds, today: { day: '2026-12-25', rounds: todayRounds } },
        countryMeta,
        book: baseBook,
        loadMaps: async () => mapsByRound,
        loadExpansion: async () => {
          calls += 1
          if (!expansionAvailable) throw new Error('Expansion catalog unavailable')
          return expansion
        },
      }),
      /Expansion catalog unavailable/,
    )
    assert.equal(calls, 1)
    assert.equal(existsSync(file('2026-12-25.pending')), true)
    assert.equal(existsSync(file('2026-12-25.json')), false)

    // Subsequent day succeeds and finishes the pending day from its saved maps without reloading 2026-12-25 maps.
    expansionAvailable = true
    await archiveWorldWarp({
      day: '2026-12-26',
      daily: { facts: expandedIds, today: { day: '2026-12-26', rounds: todayRounds } },
      countryMeta,
      book: baseBook,
      loadMaps: async () => mapsByRound,
      loadExpansion: async () => {
        calls += 1
        return expansion
      },
    })
    assert.equal(calls, 2)
    assert.equal(existsSync(file('2026-12-25.json')), true)
    assert.equal(existsSync(file('2026-12-25.pending')), false)
    assert.equal(existsSync(file('2026-12-26.json')), true)

    const puzzle = await worldWarpForDay('2026-12-25')
    assert.ok(puzzle)
    assert.deepEqual(
      puzzle.rounds.map((r) => r.choices[r.correctIndex]?.id),
      ['trade-0-europe-baci-exports-0101', 'cities-density', 'speakers-fr', 'wca-444', 'fact-4-2'],
    )
    assert.deepEqual(replayWorldWarp(puzzle.rounds, [0, 1, 2, 3, 2]), {
      score: 5,
      correctCount: 5,
      results: [true, true, true, true, true],
    })
  } finally {
    process.chdir(cwd)
    rmSync(dir, { recursive: true, force: true })
  }
})
