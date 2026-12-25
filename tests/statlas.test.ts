import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { statlasForDay } from '../src/lib/daily/statlas'
import {
  STATLAS_MAX_SCORE,
  STATLAS_NORTH_DURATION_MS,
  STATLAS_ROUNDS,
  latLonToVec3,
  northOfVec3,
  orbitStatlasCamera,
  pinchStatlasGlobe,
  replayStatlas,
  resolveStatlasReliefUrl,
  rotateVec3,
  statlasEditionNumber,
  statlasNorthRoll,
  statlasPointAt,
  unitVec3,
  vec3ToLatLon,
} from '../src/lib/statlas'
import { archiveStatlas, buildStatlasSheet, needsSinglesCatalog } from '../scripts/import-statlas.mjs'
import type { StatlasRound } from '../src/lib/publisher-editions/formats.ts'

function makeRounds(): StatlasRound[] {
  return Array.from({ length: STATLAS_ROUNDS }, (_, i) => {
    const answer = {
      id: `stat-${i}`,
      name: `Statistic ${i}`,
      definition: `Definition ${i}`,
      legend: ['0', '100'] as [string, string],
      source: 'Test',
      licence: 'CC BY 4.0',
    }
    const distractors = [1, 2, 3].map((j) => ({
      id: `stat-${i}-d${j}`,
      name: `Distractor ${i}-${j}`,
      definition: `Distractor def`,
      legend: ['0', '10'] as [string, string],
      source: 'Test',
      licence: 'CC BY 4.0',
    }))
    return {
      answer,
      choices: [answer, ...distractors],
    }
  })
}

test('statlasEditionNumber computes 1-based edition from 2026-11-28', () => {
  assert.equal(statlasEditionNumber('2026-11-28'), 1)
  assert.equal(statlasEditionNumber('2026-11-29'), 2)
  assert.equal(statlasEditionNumber('2026-12-07'), 10)
})

test('replayStatlas scores 0, 300, and 500 for 0, 3, and 5 correct globes', () => {
  const rounds = makeRounds()
  const zero = replayStatlas(
    rounds,
    rounds.map((r) => r.choices[1]!.id),
  )
  assert.equal(zero.score, 0)
  assert.equal(zero.correctCount, 0)
  assert.equal(zero.completed, false)
  assert.deepEqual(zero.answers, [false, false, false, false, false])

  const three = replayStatlas(rounds, [
    rounds[0]!.answer.id,
    rounds[1]!.choices[1]!.id,
    rounds[2]!.answer.id,
    rounds[3]!.choices[2]!.id,
    rounds[4]!.answer.id,
  ])
  assert.equal(three.score, 300)
  assert.equal(three.correctCount, 3)
  assert.equal(three.completed, false)
  assert.deepEqual(three.answers, [true, false, true, false, true])

  const five = replayStatlas(
    rounds,
    rounds.map((r) => r.answer.id),
  )
  assert.equal(five.score, STATLAS_MAX_SCORE)
  assert.equal(five.correctCount, 5)
  assert.equal(five.completed, true)
  assert.deepEqual(five.answers, [true, true, true, true, true])
})

test('replayStatlas rejects invalid choice IDs or wrong round counts', () => {
  const rounds = makeRounds()
  assert.throws(() => replayStatlas(rounds, ['stat-0']), /Expected 5 Statlas guesses/)
  assert.throws(
    () => replayStatlas(rounds, ['not-a-choice', 'stat-1', 'stat-2', 'stat-3', 'stat-4']),
    /Invalid Statlas choice/,
  )
})

test('Statlas north-up preserves view center and restores upright north over 650ms', () => {
  assert.equal(STATLAS_NORTH_DURATION_MS, 650)
  const startFront = latLonToVec3(18, 15)
  const startUp = northOfVec3(startFront)
  assert.ok(Math.abs(statlasNorthRoll(startFront, startUp)) < 1e-6)

  // Orbit diagonally away from (18, 15) across multiple drags so both center and heading shift.
  let cam = orbitStatlasCamera(startFront, startUp, 0.7, 0.5)
  cam = orbitStatlasCamera(cam.front, cam.up, -0.4, 0.3)
  const movedCenter = vec3ToLatLon(cam.front)
  assert.ok(Math.hypot(movedCenter.lat - 18, movedCenter.lon - 15) > 5)

  const roll = statlasNorthRoll(cam.front, cam.up)
  assert.ok(Math.abs(roll) > 0.01)

  // Halfway and final heading animation keep the viewed center fixed while reducing roll to zero.
  const midUp = unitVec3(rotateVec3(cam.up, cam.front, roll * 0.5))
  assert.ok(Math.abs(statlasNorthRoll(cam.front, midUp)) < Math.abs(roll))
  const finalUp = unitVec3(rotateVec3(cam.up, cam.front, roll))
  assert.ok(Math.abs(statlasNorthRoll(cam.front, finalUp)) < 1e-6)
  assert.deepEqual(vec3ToLatLon(cam.front), movedCenter)
})

test('Statlas two-finger pinch keeps held point anchored through pan/zoom and waits for deliberate twist', () => {
  const width = 440
  const height = 440
  const radius = width * 0.39
  let front = latLonToVec3(18, 15)
  let up = northOfVec3(front)
  let zoom = 1
  const state = { twist: 0, twisting: false }

  // 24 px diagonal two-finger pan across small pointermove increments without changing finger separation or angle.
  const f1 = { x: 180, y: 200 }
  const f2 = { x: 260, y: 200 }
  const held = statlasPointAt(front, up, width / 2, height / 2, radius * zoom, (f1.x + f2.x) / 2, (f1.y + f2.y) / 2)
  assert.ok(held)

  const dx = 17
  const dy = 17
  const steps = 4
  let p1 = { ...f1 }
  let p2 = { ...f2 }
  for (let i = 1; i <= steps; i++) {
    const next1 = { x: f1.x + (dx * i) / steps, y: f1.y + (dy * i) / steps }
    const s1 = pinchStatlasGlobe({
      front,
      up,
      zoom,
      width,
      height,
      moved: p1,
      to: next1,
      other: p2,
      state,
    })
    p1 = next1
    const next2 = { x: f2.x + (dx * i) / steps, y: f2.y + (dy * i) / steps }
    const s2 = pinchStatlasGlobe({
      front: s1.front,
      up: s1.up,
      zoom: s1.zoom,
      width,
      height,
      moved: p2,
      to: next2,
      other: p1,
      state,
    })
    p2 = next2
    front = s2.front
    up = s2.up
    zoom = s2.zoom
  }

  const pannedCenter = vec3ToLatLon(front)
  assert.ok(Math.hypot(pannedCenter.lat - 18, pannedCenter.lon - 15) > 3, '24px two-finger move should pan globe')

  const afterPanPoint = statlasPointAt(
    front,
    up,
    width / 2,
    height / 2,
    radius * zoom,
    (f1.x + f2.x) / 2 + dx,
    (f1.y + f2.y) / 2 + dy,
  )
  assert.ok(afterPanPoint)
  const dot = held[0] * afterPanPoint[0] + held[1] * afterPanPoint[1] + held[2] * afterPanPoint[2]
  assert.ok(dot > 0.999, 'surface point under midpoint should stay anchored')

  // Small unintentional twist (< 0.26 rad) does not start roll rotation.
  const smallTwist = pinchStatlasGlobe({
    front,
    up,
    zoom,
    width,
    height,
    moved: p1,
    to: { x: p1.x, y: p1.y - 10 },
    other: p2,
    state,
  })
  assert.equal(state.twisting, false)
  assert.ok(Math.abs(statlasNorthRoll(smallTwist.front, smallTwist.up)) < 0.05)

  // Deliberate twist (> 0.26 rad) unlocks rotation and rolls `up`.
  const bigTwist = pinchStatlasGlobe({
    front: smallTwist.front,
    up: smallTwist.up,
    zoom: smallTwist.zoom,
    width,
    height,
    moved: { x: p1.x, y: p1.y - 10 },
    to: { x: p1.x + 30, y: p1.y - 45 },
    other: p2,
    state,
  })
  assert.equal(state.twisting, true)
  assert.ok(Math.abs(statlasNorthRoll(bigTwist.front, bigTwist.up)) > 0.2)
})

test('statlasForDay retries once on timeout or 503 and rejects immediately on 404 or wrong-date payload', async () => {
  const day = '2026-12-20'
  const rounds = makeRounds()
  const sheet = {
    format: 'publisher-edition/v1' as const,
    game: 'statlas' as const,
    editionId: statlasEditionNumber(day),
    sourceDate: day,
    sourceUrl: 'https://geographido.com/statlas',
    payload: {
      quizRamp: [
        [0.9, 0.91, 0.98],
        [0.73, 0.77, 0.98],
        [0.52, 0.58, 0.94],
        [0.27, 0.28, 0.7],
      ],
      rounds,
    },
  }
  const missingLocal = async () => {
    const err = new Error('ENOENT') as NodeJS.ErrnoException
    err.code = 'ENOENT'
    throw err
  }

  let timeoutCalls = 0
  const afterTimeout = await statlasForDay(day, {
    readLocal: missingLocal,
    retryDelayMs: 0,
    fetchImpl: async () => {
      timeoutCalls++
      if (timeoutCalls === 1) throw new DOMException('The operation timed out', 'TimeoutError')
      return new Response(JSON.stringify(sheet), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  assert.equal(timeoutCalls, 2)
  assert.equal(afterTimeout.date, day)
  assert.equal(afterTimeout.editionId, 23)
  assert.equal(afterTimeout.rounds.length, 5)

  let transient503Calls = 0
  const after503 = await statlasForDay(day, {
    readLocal: missingLocal,
    retryDelayMs: 0,
    fetchImpl: async () => {
      transient503Calls++
      if (transient503Calls === 1) return new Response('Service Unavailable', { status: 503 })
      return new Response(JSON.stringify(sheet), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  assert.equal(transient503Calls, 2)
  assert.equal(after503.date, day)

  let notFoundCalls = 0
  await assert.rejects(
    () =>
      statlasForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          notFoundCalls++
          return new Response('Not Found', { status: 404 })
        },
      }),
    /Statlas edition for this date is not released yet/,
  )
  assert.equal(notFoundCalls, 1)

  let wrongDateCalls = 0
  await assert.rejects(
    () =>
      statlasForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          wrongDateCalls++
          return new Response(JSON.stringify({ ...sheet, sourceDate: '2026-12-19' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        },
      }),
    /Publisher returned a different edition/,
  )
  assert.equal(wrongDateCalls, 1)

  let repeatedTimeoutCalls = 0
  await assert.rejects(
    () =>
      statlasForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          repeatedTimeoutCalls++
          throw new DOMException('The operation timed out', 'TimeoutError')
        },
      }),
    /Could not load Statlas edition \(request timed out\)/,
  )
  assert.equal(repeatedTimeoutCalls, 2)

  let repeated503Calls = 0
  await assert.rejects(
    () =>
      statlasForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          repeated503Calls++
          return new Response('Service Unavailable', { status: 503 })
        },
      }),
    /Could not load Statlas edition/,
  )
  assert.equal(repeated503Calls, 2)

  let forbiddenCalls = 0
  await assert.rejects(
    () =>
      statlasForDay(day, {
        readLocal: missingLocal,
        retryDelayMs: 0,
        fetchImpl: async () => {
          forbiddenCalls++
          return new Response('Forbidden', { status: 403 })
        },
      }),
    /Could not load Statlas edition/,
  )
  assert.equal(forbiddenCalls, 1)
})

test('buildStatlasSheet resolves Dec 24 rounds across index.json and singles.json and rejects unknown IDs', () => {
  const day = '2026-12-24'
  const dec24Daily = {
    day,
    rounds: [
      [
        'local-grows-olea-europaea',
        'local-suitable-peanut',
        'names-ovac',
        'local-plants-oxalis',
        'local-grows-olea-europaea',
      ],
      [
        'local-power-ws10m-min-avg',
        'local-range-alces-alces',
        'local-power-ws10m-min-avg',
        'local-near-ski-slope',
        'population-growth-2000-2025',
      ],
      [
        'local-plants-picea',
        'local-near-eclipse-2038',
        'local-plants-picea',
        'local-near-above-3000',
        'climate-ice-cap',
      ],
      [
        'local-crowd-1000',
        'local-range-arvicola-amphibius',
        'local-crowd-1000',
        'local-plants-primula',
        'local-near-g7',
      ],
      [
        'local-near-seven-summits',
        'local-plants-pistacia',
        'local-near-statue-of-liberty',
        'local-diversity-cr',
        'local-near-seven-summits',
      ],
    ],
  }
  const indexIds = ['names-ovac', 'population-growth-2000-2025', 'climate-ice-cap']
  const singlesIds = [
    'local-grows-olea-europaea',
    'local-suitable-peanut',
    'local-plants-oxalis',
    'local-power-ws10m-min-avg',
    'local-range-alces-alces',
    'local-near-ski-slope',
    'local-plants-picea',
    'local-near-eclipse-2038',
    'local-near-above-3000',
    'local-crowd-1000',
    'local-range-arvicola-amphibius',
    'local-plants-primula',
    'local-near-g7',
    'local-near-seven-summits',
    'local-plants-pistacia',
    'local-near-statue-of-liberty',
    'local-diversity-cr',
  ]
  const makeEntry = (id: string, group?: string) => ({
    id,
    name: `Name ${id}`,
    definition: `Definition ${id}`,
    legend: ['0', '100'],
    source: 'Test Source',
    licence: id === 'local-power-ws10m-min-avg' ? 'NASA open data' : 'CC BY 4.0',
    ...(group ? { group } : {}),
  })
  const index = {
    quizRamp: [
      [0.9, 0.91, 0.98],
      [0.73, 0.77, 0.98],
      [0.52, 0.58, 0.94],
      [0.27, 0.28, 0.7],
    ],
    stats: indexIds.map((id) => makeEntry(id)),
  }
  const singles = singlesIds.map((id) => makeEntry(id, 'earth'))

  assert.equal(needsSinglesCatalog(dec24Daily, index), true)
  assert.equal(
    needsSinglesCatalog(
      { day, rounds: [['names-ovac', 'names-ovac', 'climate-ice-cap', 'population-growth-2000-2025', 'names-ovac']] },
      index,
    ),
    false,
  )

  const sheet = buildStatlasSheet({ day, daily: dec24Daily, index, singles })
  assert.equal(sheet.sourceDate, day)
  assert.equal(sheet.editionId, statlasEditionNumber(day))
  const payload = sheet.payload as {
    rounds: Array<{ answer: { id: string; group?: string }; choices: Array<{ id: string }> }>
  }
  assert.deepEqual(
    payload.rounds.map((r) => r.answer.id),
    [
      'local-grows-olea-europaea',
      'local-power-ws10m-min-avg',
      'local-plants-picea',
      'local-crowd-1000',
      'local-near-seven-summits',
    ],
  )
  assert.deepEqual(
    payload.rounds.flatMap((r) => r.choices.map((c) => c.id)),
    dec24Daily.rounds.flatMap((entry) => entry.slice(1)),
  )
  assert.equal(payload.rounds[0]!.answer.group, 'earth')

  assert.throws(
    () =>
      buildStatlasSheet({
        day,
        daily: {
          day,
          rounds: [
            ['unknown-stat-id', 'unknown-stat-id', 'names-ovac', 'climate-ice-cap', 'population-growth-2000-2025'],
            ...dec24Daily.rounds.slice(1),
          ],
        },
        index,
        singles,
      }),
    /Unknown Statlas statistic id: unknown-stat-id/,
  )
})

test('resolveStatlasReliefUrl supports both local packed sheets and legacy cube-face tiles', () => {
  assert.equal(
    resolveStatlasReliefUrl(new URLSearchParams('stat=local-grows-olea-europaea&format=local')),
    'https://geographido.com/data/geo/stat-globe/local/local-grows-olea-europaea.webp',
  )
  assert.equal(
    resolveStatlasReliefUrl(new URLSearchParams('stat=sea&format=local')),
    'https://geographido.com/data/geo/stat-globe/local/sea.webp',
  )
  assert.equal(
    resolveStatlasReliefUrl(new URLSearchParams('stat=airports-per-person&face=2')),
    'https://geographido.com/data/geo/stat-globe/airports-per-person/height-256-2.webp',
  )
  assert.equal(resolveStatlasReliefUrl(new URLSearchParams('stat=../etc&format=local')), null)
  assert.equal(resolveStatlasReliefUrl(new URLSearchParams('stat=airports-per-person&face=6')), null)
  assert.equal(resolveStatlasReliefUrl(new URLSearchParams('stat=airports-per-person&format=other')), null)
})

test('archiveStatlas keeps a list the catalogs cannot resolve yet and builds it on a later day', async () => {
  const cwd = process.cwd()
  const dir = mkdtempSync(path.join(tmpdir(), 'statlas-'))
  process.chdir(dir)
  try {
    const ids = Array.from({ length: STATLAS_ROUNDS }, (_, i) => [0, 1, 2, 3].map((j) => `s${i}-${j}`))
    const stats = ids
      .flat()
      .map((id) => ({ id, name: id, definition: id, legend: ['0', '1'], source: 's', licence: 'l' }))
    const quizRamp = [
      [0.9, 0.91, 0.98],
      [0.73, 0.77, 0.98],
      [0.52, 0.58, 0.94],
      [0.27, 0.28, 0.7],
    ]
    const daily = (day: string) => ({ day, rounds: ids.map((c) => [c[0], ...c]) })
    let singlesCalls = 0
    const loadSingles = async () => {
      singlesCalls += 1
      return []
    }
    const pathFor = (name: string) => path.join(dir, '.publisher-editions/statlas', name)
    const has = (day: string) => existsSync(pathFor(`${day}.json`))

    const lagging = { quizRamp, stats: stats.slice(1) }
    await assert.rejects(
      archiveStatlas({ requestedDay: '2026-12-22', daily: daily('2026-12-22'), index: lagging, loadSingles }),
      /Unknown Statlas statistic id: s0-0/,
    )
    assert.equal(has('2026-12-22'), false)
    assert.equal(existsSync(pathFor('2026-12-22.rounds')), true)

    // Even when the API has moved to a later day, an older .rounds file is still built and cleaned up.
    await assert.rejects(
      archiveStatlas({
        requestedDay: '2026-12-23',
        daily: daily('2026-12-24'),
        index: { quizRamp, stats },
        loadSingles,
      }),
      /Statlas API returned 2026-12-24, expected 2026-12-23/,
    )
    assert.equal(has('2026-12-22'), true)
    assert.equal(existsSync(pathFor('2026-12-22.rounds')), false)

    await archiveStatlas({
      requestedDay: '2026-12-23',
      daily: daily('2026-12-23'),
      index: { quizRamp, stats },
      loadSingles,
    })
    assert.equal(has('2026-12-23'), true)
    assert.equal(existsSync(pathFor('2026-12-23.rounds')), false)

    // Re-running an already archived day never leaves a new .rounds file behind or re-fetches singles.
    const callsBeforeRerun = singlesCalls
    await archiveStatlas({
      requestedDay: '2026-12-23',
      daily: daily('2026-12-23'),
      index: { quizRamp, stats },
      loadSingles,
    })
    assert.equal(existsSync(pathFor('2026-12-23.rounds')), false)
    assert.equal(singlesCalls, callsBeforeRerun)
  } finally {
    process.chdir(cwd)
    rmSync(dir, { recursive: true, force: true })
  }
})
