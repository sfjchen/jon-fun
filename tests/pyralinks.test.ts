import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PYRALINKS_DEFAULT_MAX_GUESSES,
  PYRALINKS_SHARE_COLORS,
  attemptPyralinksSwap,
  brokenEdgesForMode,
  brokenEdgesFromRejected,
  buildPyralinksShareSpec,
  computeGroupSwap,
  connectedMarkedEdges,
  evalMathOp,
  evaluatePyralinksExpressions,
  evaluatePyralinksGuess,
  formatPyralinksShare,
  formatPyralinksShareDate,
  greenEdgesForVerified,
  isInternalLinkValid,
  isPyralinksSolved,
  lockedNodesFromEdges,
  pyralinksCanonicalExpressionStates,
  pyralinksExpressionStates,
  pyralinksLinkStates,
  readPyralinksAdvancedShare,
  readPyralinksExpertMode,
  recordRejectedPairings,
  replayPyralinks,
  seededShuffleIndices,
  upgradeLegacyRejectedPairings,
  writePyralinksAdvancedShare,
  writePyralinksExpertMode,
  type PyralinksMove,
  type PyralinksPuzzle,
} from '../src/lib/pyralinks'
import { PyralinksMissingEditionError, pyralinksForDay } from '../src/lib/daily/pyralinks'
import { GET as dailyRouteGet } from '../src/app/api/daily/[game]/route'
import { VERIFIERS } from '../src/lib/daily/verify'
import { supabaseAdmin } from '../src/lib/supabase'

const WORD_PUZZLE: PyralinksPuzzle = {
  day: '2026-02-16',
  category: 'pyraphemes',
  nodes: [
    { text: 'ren' },
    { text: 'own', clue: 'widespread fame' },
    { text: 'ter', clue: 'person who pays rent' },
    { text: 'er', clue: 'person who owns' },
    { text: 'ed', clue: 'possessed' },
    { text: 'rain', clue: 'land features' },
    { text: 'race', clue: 'level outdoor area' },
    { text: 'adicate', clue: 'destroy completely' },
    { text: 'go', clue: 'therefore' },
    { text: 'ge', clue: 'outer limit' },
    { text: 'itorship', clue: 'leading a publication' },
    { text: 'bow', clue: 'sky arc' },
    { text: 'water', clue: 'fallen rain' },
    { text: 'horse', clue: 'racing horse' },
    { text: 'course', clue: 'racing track' },
  ],
}

const MATH_PUZZLE: PyralinksPuzzle = {
  day: '2026-12-06',
  category: 'pyrithmeticPlus',
  nodes: [
    { text: '28' },
    { text: '22' },
    { text: '6' },
    { text: '-66' },
    { text: '-3' },
    { text: '-77' },
    { text: '-83' },
    { text: '-27' },
    { text: '39' },
    { text: '-45' },
    { text: '-42' },
    { text: '14' },
    { text: '-91' },
    { text: '-30' },
    { text: '53' },
  ],
  operators: ['+', '÷', '-', '-', '-', '+', '-'],
}

test('seededShuffleIndices keeps root 0 fixed and permutes 1..14 deterministically', () => {
  const a = seededShuffleIndices('2026-02-16')
  const b = seededShuffleIndices('2026-02-16')
  assert.deepEqual(a, b)
  assert.equal(a[0], 0)
  assert.equal(new Set(a).size, 15)
  assert.equal(isPyralinksSolved(WORD_PUZZLE, a), false)
})

test('evalMathOp handles +, -, ×, ÷ and division by zero', () => {
  assert.equal(evalMathOp(22, '+', 6), 28)
  assert.equal(evalMathOp(-66, '÷', -3), 22)
  assert.equal(evalMathOp(-77, '-', -83), 6)
  assert.equal(evalMathOp(10, '÷', 0), null)
})

test('isPyralinksSolved validates both word and math pyramids', () => {
  const identity = Array.from({ length: 15 }, (_, i) => i)
  assert.equal(isPyralinksSolved(WORD_PUZZLE, identity), true)
  assert.equal(isPyralinksSolved(MATH_PUZZLE, identity), true)
  for (let p = 0; p < 7; p += 1) {
    assert.equal(isInternalLinkValid(MATH_PUZZLE, identity, p), true)
  }
})

test('replayPyralinks solves from shuffled state using swaps', () => {
  const start = seededShuffleIndices(WORD_PUZZLE.day)
  const arr = [...start]
  const swaps: [number, number][] = []
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      swaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }
  const result = replayPyralinks(WORD_PUZZLE, swaps)
  assert.equal(result.solved, true)
  assert.equal(result.moves, swaps.length)
})

test('evaluatePyralinksGuess locks verified green links and marks others broken', () => {
  const arr = [0, 1, 2, 3, 4, 6, 5, 7, 8, 9, 10, 11, 12, 13, 14]
  const res = evaluatePyralinksGuess(WORD_PUZZLE, arr)
  assert.equal(res.solved, false)
  assert.ok(res.greenEdges.has(1))
  assert.ok(res.greenEdges.has(2))
  assert.ok(res.greenEdges.has(3))
  assert.ok(res.greenEdges.has(4))
  assert.ok(res.brokenEdges.has(5))
  assert.ok(res.brokenEdges.has(6))
  const locked = lockedNodesFromEdges(res.greenEdges)
  assert.ok(locked.has(1))
  assert.ok(!locked.has(5))
})

test('computeGroupSwap moves orange-marked groups together and decomposes into swaps', () => {
  const start = Array.from({ length: 15 }, (_, i) => i)
  const marked = new Set([3, 4])
  const locked = new Set([0])
  const move = computeGroupSwap(start, 1, 2, marked, locked)
  assert.equal(move.ok, true)
  if (!move.ok) return
  assert.equal(move.arrangement[2], 1)
  assert.equal(move.arrangement[5], 3)
  assert.equal(move.arrangement[6], 4)
  assert.equal(move.arrangement[1], 2)
  assert.equal(move.arrangement[3], 5)
  assert.equal(move.arrangement[4], 6)
  assert.ok(move.markedEdges.has(5))
  assert.ok(move.markedEdges.has(6))
  assert.equal(move.swaps.length, 3)

  // Cannot drop a 2-row group onto the bottom row
  const bad = computeGroupSwap(start, 1, 7, marked, locked)
  assert.equal(bad.ok, false)
})

test('replayPyralinks and VERIFIERS.pyralinks count linked group moves as 1 swap and preserve legacy swaps', async () => {
  // Linking slots 1 and 3 (edge 3) and moving slot 1 onto slot 2 counts as 1 swap, not 2
  const marked = new Set([3, 14])
  assert.deepEqual(connectedMarkedEdges(1, marked), [3])
  const start = seededShuffleIndices(WORD_PUZZLE.day)
  const expectedGroup = computeGroupSwap(start, 1, 2, new Set([3]), new Set([0]))
  assert.equal(expectedGroup.ok, true)
  if (!expectedGroup.ok) return
  assert.equal(expectedGroup.swaps.length, 2)

  const afterGroup = replayPyralinks(WORD_PUZZLE, [{ from: 1, to: 2, marked: [3] }])
  assert.equal(afterGroup.moves, 1)
  assert.deepEqual(afterGroup.arrangement, expectedGroup.arrangement)

  // Solving the remainder after that 1 group move charges 1 for the group move plus remaining single swaps
  const arr = [...afterGroup.arrangement]
  const restSwaps: PyralinksMove[] = [{ from: 1, to: 2, marked: [3] }]
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      restSwaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }
  const solvedWithGroup = replayPyralinks(WORD_PUZZLE, restSwaps)
  assert.equal(solvedWithGroup.solved, true)
  assert.equal(solvedWithGroup.moves, restSwaps.length)

  // Verifier accepts both historical [a, b][] swaps and mixed { from, to, marked } group moves
  const day = '2026-12-12'
  const sheet = await pyralinksForDay(day)
  const legacySwaps: [number, number][] = []
  const legacyArr = seededShuffleIndices(sheet.day)
  for (let i = 1; i < 15; i += 1) {
    if (legacyArr[i] !== i) {
      const j = legacyArr.indexOf(i)
      legacySwaps.push([i, j])
      ;[legacyArr[i], legacyArr[j]] = [legacyArr[j]!, legacyArr[i]!]
    }
  }
  const parsedLegacy = VERIFIERS.pyralinks.moves.parse(legacySwaps)
  const legacyChecked = await VERIFIERS.pyralinks.check(day, parsedLegacy as never, { mistakes: 1, seconds: 20 })
  assert.equal(typeof legacyChecked, 'object')
  if (typeof legacyChecked === 'object') assert.equal(legacyChecked.score, legacySwaps.length)

  const groupStart = seededShuffleIndices(sheet.day)
  const firstGroup = computeGroupSwap(groupStart, 1, 2, new Set([3]), new Set([0]))
  assert.equal(firstGroup.ok, true)
  if (!firstGroup.ok) return
  const mixedArr = [...firstGroup.arrangement]
  const mixedMoves: PyralinksMove[] = [{ from: 1, to: 2, marked: [3] }]
  for (let i = 1; i < 15; i += 1) {
    if (mixedArr[i] !== i) {
      const j = mixedArr.indexOf(i)
      mixedMoves.push([i, j])
      ;[mixedArr[i], mixedArr[j]] = [mixedArr[j]!, mixedArr[i]!]
    }
  }
  const parsedMixed = VERIFIERS.pyralinks.moves.parse(mixedMoves)
  const mixedChecked = await VERIFIERS.pyralinks.check(day, parsedMixed as never, { mistakes: 1, seconds: 18 })
  assert.equal(typeof mixedChecked, 'object')
  if (typeof mixedChecked === 'object') assert.equal(mixedChecked.score, mixedMoves.length)

  // Invalid group move (e.g. dropping 2-row group onto bottom row) is rejected cleanly as a 400 string
  const badParsed = VERIFIERS.pyralinks.moves.parse([{ from: 1, to: 7, marked: [3] }])
  const badChecked = await VERIFIERS.pyralinks.check(day, badParsed as never, {})
  assert.equal(typeof badChecked, 'string')
})

test('PYRALINKS_DEFAULT_MAX_GUESSES is bounded and evaluatePyralinksGuess supports math pyramids', () => {
  assert.equal(PYRALINKS_DEFAULT_MAX_GUESSES, 4)
  const arr = [0, 1, 2, 3, 4, 5, 6, 8, 7, 9, 10, 11, 12, 13, 14]
  const res = evaluatePyralinksGuess(MATH_PUZZLE, arr)
  assert.equal(res.solved, false)
  assert.ok(res.greenEdges.has(1))
  assert.ok(res.greenEdges.has(2))
  assert.ok(res.brokenEdges.has(7))
  assert.ok(res.brokenEdges.has(8))

  const solvedRes = evaluatePyralinksGuess(
    MATH_PUZZLE,
    Array.from({ length: 15 }, (_, i) => i),
  )
  assert.equal(solvedRes.solved, true)
  assert.equal(solvedRes.greenEdges.size, 14)
  assert.equal(solvedRes.brokenEdges.size, 0)
})

test('pyralinksForDay keeps missing dates unavailable', async () => {
  await assert.rejects(() => pyralinksForDay('1999-01-01'), /not released|could not load/i)
})

test('pyralinksForDay recovers from transient timeout and 503 archive failures on the same request and keeps missing dates unavailable', async () => {
  const day = '2099-03-04'
  const origFetch = globalThis.fetch
  const fullSheet = {
    format: 'publisher-edition/v1',
    game: 'pyralinks',
    editionId: day,
    sourceDate: day,
    sourceUrl: 'https://www.pyralinks.com/',
    payload: {
      category: WORD_PUZZLE.category,
      nodes: WORD_PUZZLE.nodes,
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
    const recoveredTimeout = await pyralinksForDay(day)
    assert.equal(calls, 2)
    assert.equal(recoveredTimeout.day, day)
    assert.equal(recoveredTimeout.nodes.length, 15)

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
    const recovered503 = await pyralinksForDay(day)
    assert.equal(calls, 2)
    assert.equal(recovered503.day, day)

    // 3. Missing date (404) stays unavailable without pointless retries
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Response('Not Found', { status: 404 })
    }
    await assert.rejects(() => pyralinksForDay('2099-03-05'), /not released yet/i)
    assert.equal(calls, 1)

    // 4. Repeated timeouts fail cleanly as unavailable
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    }
    await assert.rejects(() => pyralinksForDay('2099-03-06'), /could not load pyralinks edition/i)
    assert.equal(calls, 3)
  } finally {
    globalThis.fetch = origFetch
  }
})

test('Pyralinks settings helpers persist expert and advancedShare preferences independently of locked run state', () => {
  const store = new Map<string, string>()
  const origWindow = globalThis.window
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    },
  })
  try {
    assert.equal(readPyralinksExpertMode(), false)
    assert.equal(readPyralinksAdvancedShare(), true)

    writePyralinksExpertMode(true)
    writePyralinksAdvancedShare(false)
    assert.equal(readPyralinksExpertMode(), true)
    assert.equal(readPyralinksAdvancedShare(), false)

    // Locked per-puzzle Normal Mode (expert = false) still reveals broken links even when global preference is true
    const wrong = [0, 1, 2, 4, 3, 5, 6, 9, 8, 7, 10, 11, 12, 13, 14]
    const { greenEdges } = evaluatePyralinksGuess(WORD_PUZZLE, wrong)
    const rejected = recordRejectedPairings(WORD_PUZZLE, wrong, greenEdges)
    assert.ok(brokenEdgesForMode(WORD_PUZZLE, wrong, greenEdges, rejected, false).size > 0)
    assert.equal(brokenEdgesForMode(WORD_PUZZLE, wrong, greenEdges, rejected, true).size, 0)
  } finally {
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window
    else Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow })
  }
})

test('pyralinksForDay serves valid Supabase fallback within request budget when archive is slow', async (t) => {
  const day = '2099-03-07'
  const origFetch = globalThis.fetch
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const fullSheet = {
    format: 'publisher-edition/v1',
    game: 'pyralinks',
    editionId: day,
    sourceDate: day,
    sourceUrl: 'https://www.pyralinks.com/',
    payload: {
      category: WORD_PUZZLE.category,
      nodes: WORD_PUZZLE.nodes,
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
    const resolved = await pyralinksForDay(day)
    const elapsedMs = Date.now() - startedAt
    assert.equal(calls, 1)
    assert.equal(resolved.day, day)
    assert.equal(resolved.nodes.length, 15)
    assert.ok(elapsedMs < 5000, `expected fallback within 5000ms budget, got ${elapsedMs}ms`)
  } finally {
    globalThis.fetch = origFetch
    if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl
    if (origKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = origKey
  }
})

test('pyralinksForDay bounds stalled body reads, stalled Supabase awaits, and preserves same-date validation', async (t) => {
  const day = '2099-03-08'
  const origFetch = globalThis.fetch
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const fullSheet = {
    format: 'publisher-edition/v1',
    game: 'pyralinks',
    editionId: day,
    sourceDate: day,
    sourceUrl: 'https://www.pyralinks.com/',
    payload: {
      category: WORD_PUZZLE.category,
      nodes: WORD_PUZZLE.nodes,
    },
  }
  const wrongDateSheet = {
    ...fullSheet,
    editionId: '2099-03-01',
    sourceDate: '2099-03-01',
  }

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role'

    // 1. Stalled body after immediate 200 headers falls back to valid Supabase within budget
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

    let calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Response(new ReadableStream({ start() {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const bodyStart = Date.now()
    const bodyFallback = await pyralinksForDay(day)
    const bodyElapsed = Date.now() - bodyStart
    assert.equal(calls, 1)
    assert.equal(bodyFallback.day, day)
    assert.ok(bodyElapsed < 5000, `expected stalled-body fallback within 5000ms, got ${bodyElapsed}ms`)

    // 2. Stalled Supabase on 404 archive does not hang
    supabaseMode = 'stalled'
    globalThis.fetch = async () => new Response('Not Found', { status: 404 })
    const sbStart = Date.now()
    await assert.rejects(() => pyralinksForDay(day), /not released yet/i)
    const sbElapsed = Date.now() - sbStart
    assert.ok(sbElapsed < 4000, `expected stalled Supabase + 404 to finish within 4000ms, got ${sbElapsed}ms`)

    // 3. Stalled body + stalled Supabase both fail cleanly within budget
    supabaseMode = 'stalled'
    globalThis.fetch = async () =>
      new Response(new ReadableStream({ start() {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    const bothStart = Date.now()
    await assert.rejects(() => pyralinksForDay(day), /could not load pyralinks edition/i)
    const bothElapsed = Date.now() - bothStart
    assert.ok(bothElapsed < 7500, `expected stalled body + Supabase to abort within 7500ms, got ${bothElapsed}ms`)

    // 3b. Stalled body whose stream cancel() promise never settles does not hang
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
    await assert.rejects(() => pyralinksForDay(day), /could not load pyralinks edition/i)
    const neverCancelElapsed = Date.now() - neverCancelStart
    assert.ok(
      neverCancelElapsed < 7500,
      `expected never-settling stream cancel to abort within 7500ms, got ${neverCancelElapsed}ms`,
    )

    // 3c. Stalled headers + stalled Supabase both fail cleanly within budget
    globalThis.fetch = async () => new Promise<Response>(() => {})
    const stalledHdrStart = Date.now()
    await assert.rejects(() => pyralinksForDay(day), /could not load pyralinks edition/i)
    const stalledHdrElapsed = Date.now() - stalledHdrStart
    assert.ok(
      stalledHdrElapsed < 7500,
      `expected stalled headers + Supabase to abort within 7500ms, got ${stalledHdrElapsed}ms`,
    )

    // 4. Slow-but-streaming multi-chunk body (>3500ms total) still completes cleanly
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
    const streamed = await pyralinksForDay(day)
    assert.equal(streamed.day, day)
    assert.equal(streamed.nodes.length, 15)

    // 5. Wrong-date archive and wrong-date Supabase are rejected (no retries on 200 mismatch)
    supabaseMode = 'wrong-date'
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return new Response(JSON.stringify(wrongDateSheet), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    await assert.rejects(() => pyralinksForDay(day), /different edition/i)
    assert.equal(calls, 1)
  } finally {
    globalThis.fetch = origFetch
    if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl
    if (origKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = origKey
  }
})

test('pyralinksLinkStates and formatPyralinksShare distinguish first-guess, later-guess, and wrong links', () => {
  const all14 = Array.from({ length: 14 }, (_, i) => i + 1)

  // First-guess win: all 14 purple, no tiles or clues leaked
  const firstWinStates = pyralinksLinkStates([all14], true, 1)
  assert.equal(firstWinStates.length, 14)
  assert.ok(firstWinStates.every((s) => s === 'first'))
  const firstShare = formatPyralinksShare({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: true,
    guesses: 1,
    maxGuesses: 4,
    swaps: 11,
    timeText: '0:23',
    linkStates: firstWinStates,
  })
  assert.match(firstShare, /^Pyraphemes - Sat, 12\/12\/2026 ✅\n🎯 1 🔀 11 🕓 0:23\n⠀⠀⠀⠀⠀⠀⠀▪️/m)
  assert.match(firstShare, /https:\/\/sfjc\.dev\/games\/pyralinks\?d=2026-12-12$/)
  assert.equal((firstShare.match(/🟪/g) ?? []).length, 14)
  assert.equal((firstShare.match(/🟩/g) ?? []).length, 0)
  assert.equal((firstShare.match(/🟥/g) ?? []).length, 0)
  assert.ok(!/G\d+:|ren|own|widespread|🏅/.test(firstShare))

  // Expert Mode solve appends the 🏅 marker in the share header
  const expertShare = formatPyralinksShare({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: true,
    expert: true,
    guesses: 2,
    maxGuesses: 4,
    swaps: 11,
    timeText: '0:23',
    linkStates: firstWinStates,
  })
  assert.match(expertShare, /^Pyraphemes - Sat, 12\/12\/2026 ✅ 🏅\n🎯 2 🔀 11 🕓 0:23/m)

  // Later win: edges 1,2,3,4 on guess 1, remainder by guess 3
  const laterStates = pyralinksLinkStates([[1, 2, 3, 4], [1, 2, 3, 4, 5, 6], all14], true, 3)
  assert.deepEqual(laterStates.slice(0, 4), ['first', 'first', 'first', 'first'])
  assert.ok(laterStates.slice(4).every((s) => s === 'later'))
  const laterShare = formatPyralinksShare({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: true,
    guesses: 3,
    maxGuesses: 4,
    swaps: 14,
    timeText: '1:05',
    linkStates: laterStates,
  })
  assert.equal((laterShare.match(/🟪/g) ?? []).length, 4)
  assert.equal((laterShare.match(/🟩/g) ?? []).length, 10)
  assert.equal((laterShare.match(/🟥/g) ?? []).length, 0)

  // Word loss: edges 1,2 on guess 1, edges 3,4 by guess 4, remaining 10 still wrong (no medal on failed run)
  const lossStates = pyralinksLinkStates(
    [
      [1, 2],
      [1, 2, 3],
      [1, 2, 3, 4],
      [1, 2, 3, 4],
    ],
    false,
    4,
  )
  assert.deepEqual(lossStates.slice(0, 4), ['first', 'first', 'later', 'later'])
  assert.ok(lossStates.slice(4).every((s) => s === 'wrong'))
  const lossWordShare = formatPyralinksShare({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: false,
    expert: true,
    guesses: 4,
    maxGuesses: 4,
    swaps: 9,
    timeText: '1:40',
    linkStates: lossStates,
  })
  assert.match(lossWordShare, /^Pyraphemes - Sat, 12\/12\/2026 ❌\n🎯 4 🔀 9 🕓 1:40\n⠀⠀⠀⠀⠀⠀⠀▪️/m)
  assert.ok(!lossWordShare.includes('🏅'))
  assert.equal((lossWordShare.match(/🟪/g) ?? []).length, 2)
  assert.equal((lossWordShare.match(/🟩/g) ?? []).length, 2)
  assert.equal((lossWordShare.match(/🟥/g) ?? []).length, 10)

  const compactLossShare = formatPyralinksShare({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: false,
    guesses: 4,
    maxGuesses: 4,
    swaps: 9,
    timeText: '1:40',
    includeTimeAndSwaps: false,
    linkStates: lossStates,
  })
  assert.match(compactLossShare, /^Pyraphemes - Sat, 12\/12\/2026 ❌\n🎯 4\n⠀⠀⠀⠀⠀⠀⠀▪️/m)
  assert.ok(!/🔀|🕓|Time:|Swaps:/.test(compactLossShare))
})

test('pyralinksExpressionStates and formatPyralinksShare summarize Pyrithmetic+ by its 7 expressions', () => {
  const all14 = Array.from({ length: 14 }, (_, i) => i + 1)

  // First-guess win: 7 purple expression squares, swaps before time, blank line before math grid
  const mathFirst = pyralinksExpressionStates([all14], true, 1)
  assert.deepEqual(mathFirst, Array(7).fill('first'))
  const mathFirstShare = formatPyralinksShare({
    category: 'pyrithmeticPlus',
    day: '2026-12-13',
    solved: true,
    expert: true,
    guesses: 1,
    maxGuesses: 4,
    swaps: 9,
    timeText: '0:49',
    linkStates: mathFirst,
  })
  assert.match(mathFirstShare, /^Pyrithmetic Plus - Sun, 12\/13\/2026 ✅ 🏅\n🎯 1 🔀 9 🕓 0:49\n\n⠀⠀⠀🟪/m)
  assert.match(mathFirstShare, /https:\/\/sfjc\.dev\/games\/pyralinks\?d=2026-12-13$/)
  assert.equal((mathFirstShare.match(/🟪/g) ?? []).length, 7)
  assert.equal((mathFirstShare.match(/🟩|🟥|▪️/g) ?? []).length, 0)

  // Later win: expr 0 had both edges (1,2) on guess 1; expr 1 only had edge 3 (not 4) on guess 1 -> later
  const mathLater = pyralinksExpressionStates([[1, 2, 3], [1, 2, 3, 4, 5, 6], all14], true, 3)
  assert.deepEqual(mathLater, ['first', 'later', 'later', 'later', 'later', 'later', 'later'])
  const mathLaterShare = formatPyralinksShare({
    category: 'pyrithmeticPlus',
    day: '2026-12-13',
    solved: true,
    guesses: 3,
    maxGuesses: 4,
    swaps: 14,
    timeText: '1:12',
    linkStates: mathLater,
  })
  assert.equal((mathLaterShare.match(/🟪/g) ?? []).length, 1)
  assert.equal((mathLaterShare.match(/🟩/g) ?? []).length, 6)
  assert.equal((mathLaterShare.match(/🟥/g) ?? []).length, 0)

  // Loss: expr 0 solved on guess 1, expr 1 solved on guess 3, expr 2 has only 1 of 2 edges (5 without 6) -> wrong
  const mathLoss = pyralinksExpressionStates(
    [
      [1, 2, 5],
      [1, 2, 3, 5],
      [1, 2, 3, 4, 5],
      [1, 2, 3, 4, 5],
    ],
    false,
    4,
  )
  assert.deepEqual(mathLoss, ['first', 'later', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong'])
  const mathLossShare = formatPyralinksShare({
    category: 'pyrithmeticPlus',
    day: '2026-12-13',
    solved: false,
    guesses: 4,
    maxGuesses: 4,
    swaps: 12,
    timeText: '1:40',
    linkStates: mathLoss,
  })
  assert.match(mathLossShare, /^Pyrithmetic Plus - Sun, 12\/13\/2026 ❌\n🎯 4 🔀 12 🕓 1:40\n\n⠀⠀⠀🟪/m)
  assert.equal((mathLossShare.match(/🟪/g) ?? []).length, 1)
  assert.equal((mathLossShare.match(/🟩/g) ?? []).length, 1)
  assert.equal((mathLossShare.match(/🟥/g) ?? []).length, 5)

  const mathCompactShare = formatPyralinksShare({
    category: 'pyrithmeticPlus',
    day: '2026-12-13',
    solved: true,
    guesses: 2,
    maxGuesses: 4,
    swaps: 10,
    timeText: '0:55',
    includeTimeAndSwaps: false,
    linkStates: mathLater,
  })
  assert.match(mathCompactShare, /^Pyrithmetic Plus - Sun, 12\/13\/2026 ✅\n🎯 2\n\n⠀⠀⠀🟪/m)
  assert.ok(!/🔀|🕓/.test(mathCompactShare))

  const canonicalLoss = pyralinksCanonicalExpressionStates([[0], [0, 4], [0, 4], [0, 4]], false, 4)
  assert.deepEqual(canonicalLoss, ['first', 'wrong', 'wrong', 'wrong', 'later', 'wrong', 'wrong'])
})

test('2026-12-13 math partial guess grades commutative sum green, leaves path to solution, and remembers rejected pairings', async () => {
  const sheet = await pyralinksForDay('2026-12-13')
  // Swap children of 86 = 39 + 47 (slots 1 and 2) and keep wrong pairings at slots 3, 4, 5
  const partialArr = [0, 2, 1, 3, 4, 5, 6, 8, 7, 11, 10, 9, 12, 13, 14]
  const eval1 = evaluatePyralinksExpressions(sheet, partialArr)
  assert.equal(eval1.solved, false)
  // Expression 0 (86 = 47 + 39) is green -> edges 1 and 2 green
  assert.ok(eval1.greenEdges.has(1))
  assert.ok(eval1.greenEdges.has(2))
  assert.equal(eval1.matchedExpressions.get(0), 0)
  // Expression 3 (-3 = -30 ÷ 90) is wrong -> edges 7 and 8 broken
  assert.ok(eval1.brokenEdges.has(7))
  assert.ok(eval1.brokenEdges.has(8))

  const verifiedExprs = new Set(eval1.matchedExpressions.values())
  const rejected = recordRejectedPairings(sheet, partialArr, eval1.greenEdges)

  // Cannot break 86 = 47 + 39 by swapping slot 1 (47) with slot 5 (-28)
  const illegal = attemptPyralinksSwap(sheet, partialArr, 1, 5, new Set(), eval1.greenEdges, verifiedExprs)
  assert.equal(illegal.ok, false)

  // Can swap commutative sibling children 1 (47) and 2 (39), preserving green edges 1 & 2 and reaching solved
  const siblingSwap = attemptPyralinksSwap(sheet, partialArr, 1, 2, new Set(), eval1.greenEdges, verifiedExprs)
  assert.equal(siblingSwap.ok, true)
  if (!siblingSwap.ok) return
  const greenAfterSibling = greenEdgesForVerified(sheet, siblingSwap.arrangement, new Set(), verifiedExprs)
  assert.ok(greenAfterSibling.has(1))
  assert.ok(greenAfterSibling.has(2))

  // Broken pairing at slot 3 (-3 = -30 ÷ 90) clears when swapped away, then reappears when restored
  const moveAway = attemptPyralinksSwap(
    sheet,
    siblingSwap.arrangement,
    7,
    9,
    new Set(),
    greenAfterSibling,
    verifiedExprs,
  )
  assert.equal(moveAway.ok, true)
  if (!moveAway.ok) return
  const brokenWhileAway = brokenEdgesFromRejected(sheet, moveAway.arrangement, greenAfterSibling, rejected)
  assert.equal(brokenWhileAway.has(7), false)

  const restoreBad = attemptPyralinksSwap(
    sheet,
    moveAway.arrangement,
    7,
    9,
    new Set(),
    greenAfterSibling,
    verifiedExprs,
  )
  assert.equal(restoreBad.ok, true)
  if (!restoreBad.ok) return
  const brokenRestored = brokenEdgesFromRejected(sheet, restoreBad.arrangement, greenAfterSibling, rejected)
  assert.equal(brokenRestored.has(7), true)
  assert.equal(brokenRestored.has(8), true)

  // And completing the remaining unlocked swaps reaches the solved pyramid
  const fixSlot3 = attemptPyralinksSwap(
    sheet,
    restoreBad.arrangement,
    7,
    8,
    new Set(),
    greenAfterSibling,
    verifiedExprs,
  )
  assert.equal(fixSlot3.ok, true)
  if (!fixSlot3.ok) return
  const fixSlots45 = attemptPyralinksSwap(
    sheet,
    fixSlot3.arrangement,
    9,
    11,
    new Set(),
    greenAfterSibling,
    verifiedExprs,
  )
  assert.equal(fixSlots45.ok, true)
  if (!fixSlots45.ok) return
  assert.equal(isPyralinksSolved(sheet, fixSlots45.arrangement), true)
})

test('Pyralinks word rejections stay tied to their slots, so a true pair fixed later is not marked broken', () => {
  const wrong = [0, 1, 2, 4, 3, 5, 6, 9, 8, 7, 10, 11, 12, 13, 14]
  const { greenEdges } = evaluatePyralinksGuess(WORD_PUZZLE, wrong)
  const rejected = recordRejectedPairings(WORD_PUZZLE, wrong, greenEdges)
  const solved = Array.from({ length: 15 }, (_, i) => i)
  assert.deepEqual([...brokenEdgesFromRejected(WORD_PUZZLE, solved, new Set(), rejected)], [])
  assert.ok(brokenEdgesFromRejected(WORD_PUZZLE, wrong, new Set(), rejected).size > 0)
})

test('Pyralinks word leaf swap clears broken markers, restores them on second swap, keeps unrelated clear and green locked', () => {
  // Wrong leaves at 7 and 8 (and 9, 10 swapped too so unrelated edges stay clear when 7 & 8 move)
  const start = [0, 1, 2, 3, 4, 5, 6, 8, 7, 10, 9, 11, 12, 13, 14]
  const eval1 = evaluatePyralinksGuess(WORD_PUZZLE, start)
  assert.deepEqual([...eval1.brokenEdges], [7, 8, 9, 10])
  const rejected = recordRejectedPairings(WORD_PUZZLE, start, eval1.greenEdges)

  // Green links stay locked (cannot swap slot 3 or slot 11)
  const lockedSwap = attemptPyralinksSwap(WORD_PUZZLE, start, 3, 7, new Set(), eval1.greenEdges, new Set())
  assert.equal(lockedSwap.ok, false)

  // Swap leaf slots 7 and 8 once -> 7 & 8 clear, unrelated 9 & 10 still broken
  const swap1 = attemptPyralinksSwap(WORD_PUZZLE, start, 7, 8, new Set(), eval1.greenEdges, new Set())
  assert.equal(swap1.ok, true)
  if (!swap1.ok) return
  assert.deepEqual([...brokenEdgesFromRejected(WORD_PUZZLE, swap1.arrangement, eval1.greenEdges, rejected)], [9, 10])

  // Swap leaf slots 7 and 8 again -> broken markers on {7, 8} are restored, unrelated non-rejected edges stay clear
  const swap2 = attemptPyralinksSwap(WORD_PUZZLE, swap1.arrangement, 7, 8, new Set(), eval1.greenEdges, new Set())
  assert.equal(swap2.ok, true)
  if (!swap2.ok) return
  assert.deepEqual(
    [...brokenEdgesFromRejected(WORD_PUZZLE, swap2.arrangement, eval1.greenEdges, rejected)],
    [7, 8, 9, 10],
  )
})

test('Pyralinks preserves broken-link markers from pre-4649ab1a saves without re-breaking fixed pairs later', () => {
  // Arrangement has slots 3 and 4 swapped, and leaves 7..10 swapped.
  const wrong = [0, 1, 2, 4, 3, 5, 6, 8, 7, 10, 9, 11, 12, 13, 14]
  const greenEdges = new Set([1, 2, 5, 6, 11, 12, 13, 14])
  // Legacy save from before 4649ab1a stored 2-part keys `${pNode}:${cNode}` (without leading `${c}:`).
  const legacyRejected = {
    wordEdges: ['1:4', '1:3', '4:8', '3:7', '3:10', '4:9'],
    mathExprs: [],
  }

  // Direct check still matches legacy 2-part keys on the saved arrangement.
  assert.deepEqual([...brokenEdgesFromRejected(WORD_PUZZLE, wrong, greenEdges, legacyRejected)], [3, 4, 7, 9])

  // Upgrading on restore anchors current broken edges to their slots (`c:pNode:cNode`).
  const upgraded = upgradeLegacyRejectedPairings(WORD_PUZZLE, wrong, greenEdges, legacyRejected, [3, 4, 7, 8, 9, 10])
  assert.deepEqual([...brokenEdgesFromRejected(WORD_PUZZLE, wrong, greenEdges, upgraded)], [3, 4, 7, 8, 9, 10])

  // After fixing slots 3 and 4 to the true pyramid, the upgraded keys do not falsely mark slots 3 or 4 broken.
  const solved = Array.from({ length: 15 }, (_, i) => i)
  assert.deepEqual([...brokenEdgesFromRejected(WORD_PUZZLE, solved, new Set(), upgraded)], [])
})

test('buildPyralinksShareSpec preserves canonical colors, omits answers, and honors time-and-swaps toggle', () => {
  const solvedWord = buildPyralinksShareSpec({
    category: 'pyraphemes',
    day: '2026-12-12',
    solved: true,
    expert: true,
    guesses: 2,
    maxGuesses: 4,
    swaps: 13,
    timeText: '0:42',
    includeTimeAndSwaps: true,
    linkStates: pyralinksLinkStates([[1, 2, 3, 4], Array.from({ length: 14 }, (_, i) => i + 1)], true, 2),
  })
  assert.equal(solvedWord.formattedDay, 'Sat, 12/12/2026')
  assert.equal(solvedWord.headerText, 'Pyraphemes - Sat, 12/12/2026 ✅ 🏅')
  assert.equal(solvedWord.metricsText, '🎯 2 🔀 13 🕓 0:42')
  assert.deepEqual(solvedWord.counts, { first: 4, later: 10, wrong: 0 })
  assert.equal(solvedWord.rows[0]![0]!.fill, PYRALINKS_SHARE_COLORS.root.fill)
  assert.equal(solvedWord.rows[1]![0]!.fill, PYRALINKS_SHARE_COLORS.first.fill)
  assert.equal(solvedWord.rows[2]![2]!.fill, PYRALINKS_SHARE_COLORS.later.fill)

  const failedMathCompact = buildPyralinksShareSpec({
    category: 'pyrithmeticPlus',
    day: '2026-12-13',
    solved: false,
    expert: true,
    guesses: 4,
    maxGuesses: 4,
    swaps: 15,
    timeText: '1:55',
    includeTimeAndSwaps: false,
    linkStates: ['first', 'later', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong'],
  })
  assert.equal(failedMathCompact.formattedDay, 'Sun, 12/13/2026')
  assert.equal(failedMathCompact.headerText, 'Pyrithmetic Plus - Sun, 12/13/2026 ❌')
  assert.equal(failedMathCompact.metricsText, '🎯 4')
  assert.deepEqual(failedMathCompact.counts, { first: 1, later: 1, wrong: 5 })
  assert.equal(failedMathCompact.rows[0]![0]!.fill, PYRALINKS_SHARE_COLORS.first.fill)
  assert.equal(failedMathCompact.rows[1]![0]!.fill, PYRALINKS_SHARE_COLORS.later.fill)
  assert.equal(failedMathCompact.rows[1]![1]!.fill, PYRALINKS_SHARE_COLORS.wrong.fill)

  const serialized = JSON.stringify({ solvedWord, failedMathCompact }).toLowerCase()
  for (const node of WORD_PUZZLE.nodes) {
    if (node.text.length >= 4) assert.equal(serialized.includes(node.text.toLowerCase()), false)
    if (node.clue) assert.equal(serialized.includes(node.clue.toLowerCase()), false)
  }
})

test('formatPyralinksShareDate, brokenEdgesForMode, and expert verifier stats agree', async () => {
  assert.equal(formatPyralinksShareDate('2026-12-11'), 'Fri, 12/11/2026')
  assert.equal(formatPyralinksShareDate('2026-02-05'), 'Thu, 2/5/2026')
  assert.equal(formatPyralinksShareDate('bad-date'), 'bad-date')

  const wrong = [0, 1, 2, 4, 3, 5, 6, 9, 8, 7, 10, 11, 12, 13, 14]
  const { greenEdges } = evaluatePyralinksGuess(WORD_PUZZLE, wrong)
  const rejected = recordRejectedPairings(WORD_PUZZLE, wrong, greenEdges)
  assert.ok(brokenEdgesForMode(WORD_PUZZLE, wrong, greenEdges, rejected, false).size > 0)
  assert.equal(brokenEdgesForMode(WORD_PUZZLE, wrong, greenEdges, rejected, true).size, 0)

  const day = '2026-12-12'
  const sheet = await pyralinksForDay(day)
  const swaps: [number, number][] = []
  const arr = seededShuffleIndices(sheet.day)
  for (let i = 1; i < 15; i += 1) {
    if (arr[i] !== i) {
      const j = arr.indexOf(i)
      swaps.push([i, j])
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    }
  }
  const checked = await VERIFIERS.pyralinks.check(day, VERIFIERS.pyralinks.moves.parse(swaps) as never, {
    hard: true,
    mistakes: 2,
    seconds: 31,
  })
  assert.equal(typeof checked, 'object')
  if (typeof checked === 'object') {
    assert.equal(checked.score, swaps.length)
    assert.equal(checked.stats.n, swaps.length)
    assert.equal(checked.stats.mistakes, 2)
    assert.equal(checked.stats.hard, true)
    assert.equal(checked.stats.solved, true)
  }
})

test('Pyralinks route returns 404 for unpublished dates, 503 for transient outages, and 200 for published dates while leaving other games at 503', async () => {
  const origFetch = globalThis.fetch
  const fullSheet = {
    format: 'publisher-edition/v1',
    game: 'pyralinks',
    editionId: '2026-12-12',
    sourceDate: '2026-12-12',
    sourceUrl: 'https://www.pyralinks.com/',
    payload: {
      category: WORD_PUZZLE.category,
      nodes: WORD_PUZZLE.nodes,
    },
  }
  try {
    // 1. Unpublished 2099-03-05 -> PyralinksMissingEditionError and HTTP 404
    globalThis.fetch = async () => new Response('Not Found', { status: 404 })
    await assert.rejects(
      () => pyralinksForDay('2099-03-05'),
      (err) =>
        err instanceof PyralinksMissingEditionError && err.kind === 'missing-edition' && err.day === '2099-03-05',
    )
    const missingRes = await dailyRouteGet(new Request('http://localhost/api/daily/pyralinks?d=2099-03-05'), {
      params: Promise.resolve({ game: 'pyralinks' }),
    })
    assert.equal(missingRes.status, 404)
    assert.equal(missingRes.headers.get('cache-control'), 'no-store')
    const missingBody = (await missingRes.json()) as { error?: string; missingEdition?: boolean }
    assert.equal(missingBody.missingEdition, true)
    assert.match(missingBody.error ?? '', /not released yet/i)

    // 2. Non-Pyralinks/Wonderhop game with 404 archive still returns 503
    const otherMissingRes = await dailyRouteGet(new Request('http://localhost/api/daily/statlas?d=2099-03-05'), {
      params: Promise.resolve({ game: 'statlas' }),
    })
    assert.equal(otherMissingRes.status, 503)

    // 3. Transient failure -> HTTP 503
    globalThis.fetch = async () => new Response('Service Unavailable', { status: 503 })
    const outageRes = await dailyRouteGet(new Request('http://localhost/api/daily/pyralinks?d=2099-03-06'), {
      params: Promise.resolve({ game: 'pyralinks' }),
    })
    assert.equal(outageRes.status, 503)

    // 4. Published date -> HTTP 200 with requested edition
    globalThis.fetch = async () =>
      new Response(JSON.stringify(fullSheet), { status: 200, headers: { 'content-type': 'application/json' } })
    const okRes = await dailyRouteGet(new Request('http://localhost/api/daily/pyralinks?d=2026-12-12'), {
      params: Promise.resolve({ game: 'pyralinks' }),
    })
    assert.equal(okRes.status, 200)
    const okBody = (await okRes.json()) as {
      day: string
      sourceDate: string
      puzzle: { day: string; nodes: unknown[] }
    }
    assert.equal(okBody.day, '2026-12-12')
    assert.equal(okBody.sourceDate, '2026-12-12')
    assert.equal(okBody.puzzle.day, '2026-12-12')
    assert.equal(okBody.puzzle.nodes.length, 15)
  } finally {
    globalThis.fetch = origFetch
  }
})

test('Pyralinks settings helpers persist expert and advancedShare preferences independently of locked run state', () => {
  const store = new Map<string, string>()
  const origWindow = globalThis.window
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    },
  })
  try {
    assert.equal(readPyralinksExpertMode(), false)
    assert.equal(readPyralinksAdvancedShare(), true)

    writePyralinksExpertMode(true)
    writePyralinksAdvancedShare(false)
    assert.equal(readPyralinksExpertMode(), true)
    assert.equal(readPyralinksAdvancedShare(), false)

    // Locked per-puzzle Normal Mode (expert = false) still reveals broken links even when global preference is true
    const wrong = [0, 1, 2, 4, 3, 5, 6, 9, 8, 7, 10, 11, 12, 13, 14]
    const { greenEdges } = evaluatePyralinksGuess(WORD_PUZZLE, wrong)
    const rejected = recordRejectedPairings(WORD_PUZZLE, wrong, greenEdges)
    assert.ok(brokenEdgesForMode(WORD_PUZZLE, wrong, greenEdges, rejected, false).size > 0)
    assert.equal(brokenEdgesForMode(WORD_PUZZLE, wrong, greenEdges, rejected, true).size, 0)
  } finally {
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window
    else Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow })
  }
})
