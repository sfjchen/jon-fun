/** Verifies NYT Mini alternative entries and the active timer through clears. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dailyPuzzle } from '../src/lib/daily/server'
import { VERIFIERS } from '../src/lib/daily/verify'
import {
  clearMini,
  emptyMini,
  finishMini,
  miniGridMatches,
  pauseMini,
  restoreMini,
  resumeMini,
  type MiniPuzzle,
} from '../src/lib/mini'
import { normalizeNytCrossword } from '../src/lib/daily/nyt-puzzles'

test('Mini banks whole-second intervals and clearing preserves elapsed time and confirmed cells', () => {
  const puzzle: MiniPuzzle = {
    date: '2026-11-19',
    width: 2,
    height: 1,
    cells: ['A', 'B'],
    clues: [],
    constructors: [],
    copyright: '',
  }
  const paused = pauseMini(resumeMini(emptyMini(puzzle), 1200), 4900)
  const run = { ...resumeMini(paused, 10500), entries: ['A', 'X'], confirmed: [0] }
  const cleared = clearMini(run)
  assert.deepEqual(cleared.entries, ['A', ''])
  assert.equal(cleared.activeSince, 10500)
  const solved = finishMini({ ...cleared, entries: ['A', 'B'] }, puzzle, 12800)
  assert.equal(solved.firstSolveSeconds, 5)
  assert.equal(clearMini(solved), solved)
})

test('Mini accepts publisher alternatives and non-letter cells on archived editions', async () => {
  for (const [day, alternatives] of [
    ['2018-01-23', ['ONE', '2', 'THREE']],
    ['2019-04-01', ['—']],
  ] as const) {
    const puzzle = (await dailyPuzzle('mini', day)).puzzle as MiniPuzzle
    const entries = puzzle.cells.map((entry) => entry ?? '')
    assert.equal(Object.keys(puzzle.alternatives ?? {}).length, alternatives.length)
    Object.keys(puzzle.alternatives ?? {}).forEach((index, i) => {
      entries[Number(index)] = alternatives[i]!
    })
    const run = finishMini({ ...resumeMini(emptyMini(puzzle), 0), entries }, puzzle, 42000)
    assert.equal(run.complete, true)
    assert.equal(restoreMini(run, puzzle).complete, true)
    assert.deepEqual(await VERIFIERS.mini.check(day, entries as never, { seconds: 42 }), {
      score: 42,
      stats: { solved: true },
    })
  }
})

test('Mini preserves the original rebus answers without imposing a shorter verifier limit', () => {
  const day = '2026-11-19'
  const alternate = 'ELEVEN LETTERS'
  const puzzle = normalizeNytCrossword(
    {
      publicationDate: day,
      id: 1,
      body: [
        {
          dimensions: { width: 1, height: 1 },
          cells: [{ answer: 'A', moreAnswers: { valid: [alternate] } }],
          clues: [{ label: 1, direction: 'Across', cells: [0], text: [{ plain: 'Rebus' }] }],
        },
      ],
    },
    day,
  )
  assert.equal(VERIFIERS.mini.moves.safeParse([alternate]).success, true)
  assert.equal(miniGridMatches(puzzle, [alternate]), true)
  assert.equal(miniGridMatches(puzzle, ['ELEVEN']), false)
})
