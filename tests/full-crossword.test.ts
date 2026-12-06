import assert from 'node:assert/strict'
import test from 'node:test'
import schedule from '../data/crossword/full-size.json'
import { firstDay, shiftDay } from '../src/lib/daily'
import { supabaseAdmin } from '../src/lib/supabase'
import { crosswordForDay, normalizeCrossword } from '../src/lib/puzzle-rooms/crossword'

test('full-size crossword editions have consecutive dates and distinct fully checked grids', () => {
  const grids = new Set<string>()
  const first = schedule[0]!.date
  assert.equal(firstDay('crossword'), '1993-11-21', 'The full-size picker includes the verified NYT archive')
  for (const [index, edition] of schedule.entries()) {
    const day = shiftDay(first, index)
    const board = normalizeCrossword(edition, day)
    assert.equal(board.width, 15, day)
    assert.equal(board.height, 15, day)
    const open = board.blocks.flatMap((block, cell) => (block ? [] : [cell]))
    for (const direction of ['Across', 'Down']) {
      const cells = board.clues.filter((clue) => clue.direction === direction).flatMap((clue) => clue.cells)
      assert.deepEqual(
        cells.sort((a, b) => a - b),
        open,
        `${day} ${direction}`,
      )
    }
    const grid = board.solution.map((cell) => cell ?? '#').join('')
    assert.ok(!grids.has(grid), `Repeated grid on ${day}`)
    grids.add(grid)
  }
})

test('unavailable NYT editions stay unavailable and existing collaborative boards retain their date', async (t) => {
  const archived = await crosswordForDay('2026-11-28', false)
  assert.equal(archived.title, 'Daily Crossword')
  const source = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }))
  t.mock.method(supabaseAdmin, 'from', () => ({
    select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  }))
  await assert.rejects(crosswordForDay('2026-11-29', false), /NYT daily crossword unavailable/)
  assert.equal(source.mock.callCount(), 1)
})

test('a crossword word goes to whoever first put in its letters, and retyping them earns nothing', async () => {
  const { creditWords } = await import('../src/lib/puzzle-rooms/server')
  const clues = [
    { number: 1, direction: 'Across', cells: [0, 1] },
    { number: 1, direction: 'Down', cells: [0, 2] },
  ]
  const a = { seat: 'a' },
    b = { seat: 'b' }
  let players: { seat: string; words?: string[]; texts?: Record<string, string> }[] = [a, b]
  players = creditWords(players, clues, { 0: 'X' }, { 0: 'X', 1: 'Y' }, a)
  assert.deepEqual(players[0]!.words, ['1 Across'])
  // Erasing a square takes the credit away, and retyping the same letters hands it back.
  players = creditWords(players, clues, { 0: 'X', 1: 'Y' }, { 0: 'X' }, b)
  assert.deepEqual([players[0]!.words, players[1]!.words], [[], undefined])
  players = creditWords(players, clues, { 0: 'X' }, { 0: 'X', 1: 'Y' }, b)
  assert.deepEqual([players[0]!.words, players[1]!.words], [['1 Across'], undefined])
  // Typing over a letter with the same letter changes nothing, and a new letter moves the word to its typist.
  players = creditWords(players, clues, { 0: 'X', 1: 'Y' }, { 0: 'X', 1: 'Y' }, b)
  assert.deepEqual(players[0]!.words, ['1 Across'])
  players = creditWords(players, clues, { 0: 'X', 1: 'Y' }, { 0: 'X', 1: 'Z' }, b)
  assert.deepEqual([players[0]!.words, players[1]!.words], [[], ['1 Across']])
  // Changing it back to the first letters returns it to the player who put them in first.
  players = creditWords(players, clues, { 0: 'X', 1: 'Z' }, { 0: 'X', 1: 'Y' }, b)
  assert.deepEqual([players[0]!.words, players[1]!.words], [['1 Across'], []])
  // The final credit goes for good to the first player who completed the word correctly.
  const solution = ['X', 'Y', 'W']
  let final: { seat: string; words?: string[]; right?: string[] }[] = [a, b]
  final = creditWords(final, clues, { 0: 'X' }, { 0: 'X', 1: 'Y' }, a, solution)
  final = creditWords(final, clues, { 0: 'X', 1: 'Y' }, { 0: 'X' }, b, solution)
  final = creditWords(final, clues, { 0: 'X' }, { 0: 'X', 1: 'Y' }, b, solution)
  assert.deepEqual([final[0]!.right, final[1]!.right], [['1 Across'], undefined])
})
