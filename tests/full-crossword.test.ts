import assert from 'node:assert/strict'
import test from 'node:test'
import schedule from '../data/crossword/full-size.json'
import { firstDay, shiftDay } from '../src/lib/daily'
import { supabaseAdmin } from '../src/lib/supabase'
import { crosswordForDay, normalizeCrossword } from '../src/lib/puzzle-rooms/crossword'
import { normalizeNytCrossword } from '../src/lib/daily/nyt-puzzles'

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
  // Published alternative answers (moreAnswers) also earn final word credit.
  let altFinal: { seat: string; words?: string[]; right?: string[] }[] = [a, b]
  altFinal = creditWords(altFinal, clues, { 0: 'X' }, { 0: 'X', 1: 'H' }, b, ['X', 'ETA', 'W'], { 1: ['H', 'ETA/H'] })
  assert.deepEqual(altFinal[1]!.right, ['1 Across'])
})

test('NYT daily crossword preserves circles, shades, external cells, notes, overlays, formatted clues, relatives and alternatives without leaking answers', async (t) => {
  const day = '2026-12-06'
  const raw = {
    publicationDate: day,
    id: 24720,
    title: 'Stage Names',
    constructors: ['Alice Smith'],
    editor: 'Joel Fagliano',
    copyright: '2026',
    assets: [
      { uri: 'https://static01.nyt.com/sp-media/before.png' },
      { uri: 'https://static01.nyt.com/sp-media/after.png' },
    ],
    notes: [
      { text: 'Solve the <i>maze</i><script>alert(1)</script>', platforms: { web: true } },
      { text: 'PDF only note', platforms: { web: false } },
    ],
    relatedContent: { url: 'https://www.nytimes.com/2026/12/05/crosswords/daily-puzzle-2026-12-06.html' },
    body: [
      {
        dimensions: { width: 3, height: 3 },
        overlays: { beforeStart: 1, afterSolve: 2 },
        cells: [
          { answer: 'ETA', type: 2, moreAnswers: { valid: ['H', 'ETA/H'] } },
          { answer: 'A', type: 3 },
          { type: 4 },
          { answer: 'B', type: 1 },
          { answer: 'C', type: 1 },
          {},
          { answer: 'D', type: 1 },
          { answer: 'E', type: 1 },
          { answer: 'F', type: 1 },
        ],
        clues: [
          {
            label: '1',
            direction: 'Across',
            cells: [0, 1],
            relatives: [1],
            text: [{ plain: 'First', formatted: '<i>First</i>' }],
          },
          { label: '1', direction: 'Down', cells: [0, 3, 6], relatives: [0], text: [{ plain: 'Second' }] },
          { label: '3', direction: 'Across', cells: [3, 4], text: [{ plain: 'Third' }] },
          { label: '2', direction: 'Down', cells: [1, 4, 7], text: [{ plain: 'Fourth' }] },
          { label: '4', direction: 'Across', cells: [6, 7, 8], text: [{ plain: 'Fifth' }] },
          { label: '5', direction: 'Down', cells: [8], text: [{ plain: 'Sixth' }] },
        ],
      },
    ],
  }
  const normalized = normalizeNytCrossword(raw, day)
  assert.deepEqual(normalized.circles, [0])
  assert.deepEqual(normalized.shades, [1])
  assert.deepEqual(normalized.external, [2])
  assert.deepEqual(normalized.notes, [{ text: 'Solve the <i>maze</i>' }])
  assert.deepEqual(normalized.overlays, {
    beforeStart: 'https://static01.nyt.com/sp-media/before.png',
    afterSolve: 'https://static01.nyt.com/sp-media/after.png',
  })
  assert.equal(normalized.clues[0]?.formatted, '<i>First</i>')
  assert.deepEqual(normalized.clues[0]?.relatives, ['1 Down'])
  assert.deepEqual(normalized.alternatives, { 0: ['H', 'ETA/H'] })

  // Upgrades a stale v1 snapshot in daily_game_content and applies alternatives + afterSolve hiding in rooms.
  const staleV1 = {
    date: day,
    title: 'Stage Names',
    credit: 'Alice Smith · 2026',
    width: 3,
    height: 3,
    cells: ['ETA', 'A', null, 'B', 'C', null, 'D', 'E', 'F'],
    clues: [
      { number: '1', direction: 'Across', text: 'First', cells: [0, 1] },
      { number: '1', direction: 'Down', text: 'Second', cells: [0, 3, 6] },
      { number: '3', direction: 'Across', text: 'Third', cells: [3, 4] },
      { number: '2', direction: 'Down', text: 'Fourth', cells: [1, 4, 7] },
      { number: '4', direction: 'Across', text: 'Fifth', cells: [6, 7, 8] },
      { number: '5', direction: 'Down', text: 'Sixth', cells: [8] },
    ],
  }
  let storedPayload: { format?: string; puzzle?: unknown } = { format: 'crossword-feed-v1', puzzle: staleV1 }
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(raw), { status: 200 }))
  t.mock.method(supabaseAdmin, 'from', () => ({
    select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { payload: storedPayload } }) }) }) }),
    update: (next: { payload: { format?: string; puzzle?: unknown } }) => {
      storedPayload = next.payload
      return {
        eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { source_day: day } }) }) }) }),
      }
    },
    upsert: () => ({ select: () => ({ maybeSingle: async () => ({ data: { source_day: day } }) }) }),
  }))

  const board = await crosswordForDay(day, false)
  assert.equal(storedPayload.format, 'crossword-nyt-v2')
  assert.deepEqual(board.circles, [0])
  assert.deepEqual(board.shades, [1])
  assert.deepEqual(board.external, [2])
  assert.deepEqual(board.alternatives, { 0: ['H', 'ETA/H'] })

  // Room state hides alternatives always, hides afterSolve until solved, and accepts alternatives when solving.
  const { readRoom, updateRoom } = await import('../src/lib/puzzle-rooms/server')
  const seat = '11111111-1111-4111-8111-111111111111'
  let roomRow = {
    id: 'testroom12345678',
    puzzle: { game: 'crossword' as const, board },
    players: [{ seat, name: 'Alice', seq: 0 }],
    entries: {} as Record<number, string>,
    solved: false,
    version: 1,
  }
  t.mock.method(supabaseAdmin, 'from', () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: roomRow, error: null }) }) }),
    update: (change: Partial<typeof roomRow>) => {
      roomRow = { ...roomRow, ...change }
      return {
        eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: roomRow, error: null }) }) }) }),
      }
    },
  }))
  const before = await readRoom(roomRow.id)
  assert.equal('alternatives' in before.puzzle.board, false)
  assert.deepEqual(before.puzzle.board.overlays, { beforeStart: 'https://static01.nyt.com/sp-media/before.png' })

  const after = await updateRoom(roomRow.id, {
    action: 'edit',
    seat,
    seq: 1,
    edits: [
      { cell: 0, value: 'H' },
      { cell: 1, value: 'A' },
      { cell: 3, value: 'B' },
      { cell: 4, value: 'C' },
      { cell: 6, value: 'D' },
      { cell: 7, value: 'E' },
      { cell: 8, value: 'F' },
    ],
  })
  assert.equal(after.solved, true)
  assert.deepEqual(after.puzzle.board.overlays, {
    beforeStart: 'https://static01.nyt.com/sp-media/before.png',
    afterSolve: 'https://static01.nyt.com/sp-media/after.png',
  })
})
