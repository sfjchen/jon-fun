import { createHash } from 'node:crypto'
import { z } from 'zod'
import { siteDay, validDay } from '@/lib/daily'
import { GUEST } from '@/lib/results'
import { supabaseAdmin } from '@/lib/supabase'
import { crosswordFirstDay, crosswordForDay, type CrosswordPuzzle } from './crossword'
import { cellEntry, MINI_TITLE, type Room, type RoomGame } from './types'

type StoredPuzzle = { game: 'crossword'; board: CrosswordPuzzle }
/** A seat in a room. `words` lists the clues (`12 Across`) this seat filled in, right or wrong, that are still filled. */
type Player = {
  seat: string
  name: string
  seq: number
  device?: string
  late?: true
  words?: string[]
  /** The letters this seat first put in for each word, so a word refilled with them goes back to it. */
  texts?: Record<string, string>
  /** The clues this seat was first to complete correctly. Never sent to a browser before the room is solved. */
  right?: string[]
}
type Row = {
  id: string
  puzzle: StoredPuzzle
  players: Player[]
  entries: Record<number, string>
  solved: boolean
  version: number
}
type Change = Partial<Pick<Row, 'players' | 'entries' | 'solved'>>

export class RoomError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const name = z.string().trim().min(1).max(32)
const seat = z.uuid()
const device = z.uuid().optional()
/** Rooms left untouched this long are deleted by the daily cron. */
const IDLE_DAYS = 30
/** A browser keeps this many seats, so a few open tabs can all edit while repeat joins stop adding up. */
const DEVICE_SEATS = 3
/** A room holds this many browsers, enough for a whole board while a flood of joins cannot grow it without end. */
const ROOM_BROWSERS = 100
export const createRoomBody = z.object({
  game: z.literal('crossword'),
  day: z.string(),
  name,
  seat,
  device,
  /** The board whose shared room for the day this opens. */
  group: z.string().regex(/^[a-z0-9-]{3,32}$/),
  mini: z.boolean().optional(),
})
export const roomAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('join'), name, seat, device, game: z.literal('crossword') }),
  z.object({
    action: z.literal('edit'),
    seat,
    seq: z.number().int().positive().max(1_000_000_000),
    edits: z
      .array(z.object({ cell: z.number().int().min(0).max(624), value: z.string().regex(cellEntry) }))
      .min(1)
      .max(32),
  }),
])

function publicRoom(row: Row): Room {
  const { id, puzzle, entries, solved, version } = row
  // A player who rejoins from a new tab takes a new seat, so the roster lists each name once with all its words.
  // Players with no name are told apart by device (or seat) as Guest1, Guest2 in the order they joined, and each
  // guest seat's label is listed under a hash of the seat, so its browser can find its own without seats going out.
  const nameless = new Map<string, string>()
  const guests: Record<string, string> = {}
  const words = new Map<string, number>()
  for (const player of row.players) {
    let who = player.name
    if (who === GUEST) {
      const dev = player.device ?? player.seat
      who = nameless.get(dev) ?? `${GUEST}${nameless.size + 1}`
      nameless.set(dev, who)
      guests[createHash('sha256').update(player.seat).digest('base64url').slice(0, 12)] = who
    }
    words.set(who, (words.get(who) ?? 0) + wordCount(row, player))
  }
  const players = [...words].map(([name, words]) => ({ name, words }))
  const {
    date,
    title,
    themeTitle,
    credit,
    creditUrl,
    editor,
    copyright,
    relatedUrl,
    editionId,
    width,
    height,
    blocks,
    circles,
    shades,
    external,
    notes,
    overlays,
    clues,
    nytV,
  } = puzzle.board
  const visibleOverlays = solved ? overlays : overlays?.beforeStart ? { beforeStart: overlays.beforeStart } : undefined
  return {
    id,
    puzzle: {
      game: 'crossword',
      board: {
        date,
        title,
        ...(themeTitle && { themeTitle }),
        credit,
        ...(creditUrl && { creditUrl }),
        ...(editor && { editor }),
        ...(copyright && { copyright }),
        ...(relatedUrl && { relatedUrl }),
        ...(editionId && { editionId }),
        width,
        height,
        blocks,
        ...(circles?.length && { circles }),
        ...(shades?.length && { shades }),
        ...(external?.length && { external }),
        ...(notes?.length && { notes }),
        ...(visibleOverlays && { overlays: visibleOverlays }),
        ...(nytV && { nytV }),
        clues,
      },
    },
    players,
    guests,
    entries,
    solved,
    version,
  }
}

async function loadRoom(id: string): Promise<Row | null> {
  const { data, error } = await supabaseAdmin.from('puzzle_rooms').select().eq('id', id).maybeSingle()
  if (error) throw new RoomError('Room storage is unavailable.', 503)
  return data as Row | null
}

/** Upgrades rooms created before full NYT metadata (circles, shades, notes, relatives, alternatives) was stored. */
async function maybeEnrichRoom(row: Row): Promise<Row> {
  const board = row.puzzle.board
  const mini = board.title === MINI_TITLE
  if (board.nytV || (!mini && board.date <= '2026-11-28')) return row
  try {
    const fresh = await crosswordForDay(board.date, mini)
    if (
      fresh.width !== board.width ||
      fresh.height !== board.height ||
      fresh.solution.join() !== board.solution.join()
    ) {
      return row
    }
    const puzzle: StoredPuzzle = { game: 'crossword', board: fresh }
    await supabaseAdmin.from('puzzle_rooms').update({ puzzle }).eq('id', row.id)
    return { ...row, puzzle }
  } catch {
    return row
  }
}

async function getPuzzle(game: RoomGame, day: string, mini: boolean): Promise<StoredPuzzle> {
  if (!validDay(day) || day < crosswordFirstDay(mini) || day > siteDay())
    throw new RoomError('Choose a published puzzle date.', 400)
  try {
    return { game, board: await crosswordForDay(day, mini) }
  } catch {
    throw new RoomError(`The puzzle for ${day} is unavailable. Try again or pick another date.`, 503)
  }
}

/**
 * Returns the id of a board's shared room for a game, day and edition.
 */
function sharedRoomId(group: string, game: RoomGame, day: string, mini: boolean): string {
  return createHash('sha256').update(`${group}:${game}:${day}:${mini}`).digest('base64url').slice(0, 16)
}

/**
 * Returns who has filled how many words in a board's full-size crossword for a day, and whether it is solved. A day
 * nobody opened has no players.
 */
export async function crosswordRoster(group: string, day: string) {
  const row = await loadRoom(sharedRoomId(group, 'crossword', day, false))
  return row ? { players: publicRoom(row).players, solved: row.solved } : { players: [], solved: false }
}

/**
 * Opens a board's 1 shared room for a game, day and edition. The first player creates it and every later player
 * joins it, so the whole board solves the same grid.
 */
export async function createRoom(input: z.infer<typeof createRoomBody>) {
  const { game, day, name, seat, device, group } = input
  const mini = input.mini ?? false
  const id = sharedRoomId(group, game, day, mini)
  const join = () => updateRoom(id, { action: 'join', name, seat, device, game })
  const existing = await loadRoom(id)
  if (existing) {
    await maybeEnrichRoom(existing)
    return join()
  }
  const puzzle = await getPuzzle(game, day, mini)
  const { data, error } = await supabaseAdmin
    .from('puzzle_rooms')
    .insert({ id, puzzle, players: [{ name, seat, seq: 0, ...(device && { device }) }] })
    .select()
    .single()
  if (!error) return publicRoom(data as Row)
  if (error.code === '23505') return join()
  throw new RoomError('Could not open the shared grid. Try again.', 503)
}

export async function readRoom(id: string) {
  const row = await loadRoom(id)
  if (!row) throw new RoomError('Room not found.', 404)
  return publicRoom(await maybeEnrichRoom(row))
}

/** Checks whether a player's square entry matches the primary answer or an NYT-approved alternative. */
function cellMatches(
  cell: number,
  entry: string | undefined,
  solution: readonly (string | null | undefined)[],
  alternatives?: Record<number, string[]>,
): boolean {
  const answer = solution[cell]
  if (!answer) return true
  const value = entry ?? ''
  if (value === answer) return true
  return Boolean(alternatives?.[cell]?.includes(value))
}

/**
 * Returns the seats with their word credit after an edit. Each seat keeps 3 records.
 * `words` is the live count shown while solving. A full word belongs to whoever first put in its current letters:
 * the player who filled its last open square, or who changed a letter of it. Erasing a square takes the credit away,
 * but refilling the same letters gives it back to that first player, so retyping a word earns nothing and only a
 * new answer moves the credit. The count follows letters alone, so it never tells anyone whether a guess was right.
 * `texts` holds the letters each seat first put in for each word, for that hand-back.
 * `right` is the final credit, read only once the grid is solved: a word goes for good to the first player who
 * completed it with the correct answer, even if someone erased and retyped it later.
 */
export function creditWords<
  P extends { seat: string; words?: string[]; right?: string[]; texts?: Record<string, string> },
>(
  players: P[],
  clues: { number: number | string; direction: string; cells: number[] }[],
  before: Record<number, string>,
  after: Record<number, string>,
  actor: { seat: string },
  solution: readonly (string | null | undefined)[] = [],
  alternatives?: Record<number, string[]>,
): P[] {
  const label = (clue: { number: number | string; direction: string }) => `${clue.number} ${clue.direction}`
  const text = (grid: Record<number, string>, clue: { cells: number[] }) =>
    clue.cells.every((cell) => grid[cell]) ? clue.cells.map((cell) => grid[cell]).join('|') : ''
  const correct = (grid: Record<number, string>, clue: { cells: number[] }) =>
    clue.cells.every((cell) => Boolean(solution[cell]) && cellMatches(cell, grid[cell], solution, alternatives))
  const open = new Set(clues.filter((clue) => !text(after, clue)).map(label))
  // Each word that is now full with letters it did not have before, and the seat that first put those letters in.
  const changed = new Map<string, string>()
  const fresh: Record<string, string> = {}
  for (const clue of clues) {
    const now = text(after, clue)
    if (!now || now === text(before, clue)) continue
    const word = label(clue)
    const first = players.find((p) => p.texts?.[word] === now)
    changed.set(word, first?.seat ?? actor.seat)
    if (!first) fresh[word] = now
  }
  const credited = new Set(players.flatMap((p) => p.right ?? []))
  const right = clues
    .filter((clue) => correct(after, clue) && !correct(before, clue))
    .map(label)
    .filter((word) => !credited.has(word))
  // A seat from before `texts` existed still gets back a word it held when the word was erased.
  const held = new Map(clues.map((clue) => [label(clue), text(before, clue)]))
  return players.map((p) => {
    const kept = (p.words ?? []).filter((w) => !open.has(w) && !changed.has(w))
    const won = [...changed].filter(([, seat]) => seat === p.seat).map(([word]) => word)
    const lost = (p.words ?? []).filter((w) => !kept.includes(w) && !p.texts?.[w] && held.get(w))
    const mine = p.seat === actor.seat
    const texts = {
      ...p.texts,
      ...Object.fromEntries(lost.map((w) => [w, held.get(w)!])),
      ...(mine ? fresh : {}),
    }
    if (kept.length === (p.words ?? []).length && !won.length && !(mine && (right.length || changed.size))) return p
    return {
      ...p,
      ...((p.words || won.length) && { words: [...kept, ...won] }),
      ...(Object.keys(texts).length && { texts }),
      ...(mine && right.length && { right: [...(p.right ?? []), ...right] }),
    }
  })
}

/**
 * Counts a seat's words: the final credit once the room is solved, the live one before. A room solved before the
 * final credit existed has none on any seat and keeps its live counts.
 */
const wordCount = (row: Pick<Row, 'solved' | 'players'>, p: Player) =>
  (row.solved && row.players.some((q) => q.right) ? (p.right ?? []) : (p.words ?? [])).length

function apply(row: Row, action: z.infer<typeof roomAction>): Change | null {
  const player = row.players.find((player) => player.seat === action.seat)
  if (action.action === 'join') {
    // A seat that joins again only takes its new name, as when a guest adds one.
    if (player)
      return player.name === action.name
        ? null
        : { players: row.players.map((p) => (p === player ? { ...p, name: action.name } : p)) }
    // A new tab takes a new seat, since each seat numbers its own edits. Seats are counted per browser, and a
    // browser's oldest seats are dropped, so rejoining never fills the room.
    const { device } = action
    const mine = device ? row.players.filter((p) => p.device === device) : []
    if (!mine.length && new Set(row.players.map((p) => p.device ?? p.seat)).size >= ROOM_BROWSERS)
      throw new RoomError(`This grid already has ${ROOM_BROWSERS} players.`, 409)
    const dropped = mine.slice(0, Math.max(0, mine.length - DEVICE_SEATS + 1))
    return {
      players: [
        ...row.players.filter((p) => !dropped.includes(p)),
        // A seat taken after the solve can look at the grid but earns no daily result for it, unless its browser
        // was already in before the solve. It keeps the words of the seats it replaces.
        {
          name: action.name,
          seat: action.seat,
          seq: 0,
          ...(device && { device }),
          ...(row.solved && !mine.some((p) => !p.late) && { late: true }),
          ...(dropped.some((p) => p.words) && { words: dropped.flatMap((p) => p.words ?? []) }),
          ...(dropped.some((p) => p.right) && { right: dropped.flatMap((p) => p.right ?? []) }),
          ...(dropped.some((p) => p.texts) && { texts: Object.assign({}, ...dropped.map((p) => p.texts)) }),
        },
      ],
    }
  }
  if (!player) throw new RoomError('Join this room to edit the puzzle.', 403)
  if (action.seq <= player.seq) return null
  if (row.solved) return null

  const entries = { ...row.entries }
  const { solution, alternatives, clues } = row.puzzle.board
  for (const edit of action.edits) {
    if (!solution[edit.cell]) throw new RoomError('Choose an open square.', 422)
    if (edit.value) entries[edit.cell] = edit.value
    else delete entries[edit.cell]
  }
  const players = creditWords(row.players, clues, row.entries, entries, player, solution, alternatives).map((p) =>
    p.seat === player.seat ? { ...p, seq: action.seq } : p,
  )
  return {
    players,
    entries,
    solved: solution.every((_, cell) => cellMatches(cell, entries[cell], solution, alternatives)),
  }
}

export async function updateRoom(id: string, action: z.infer<typeof roomAction>) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await loadRoom(id)
    if (!row) throw new RoomError('Room not found.', 404)
    const change = apply(row, action)
    if (!change) return publicRoom(row)
    const { data, error } = await supabaseAdmin
      .from('puzzle_rooms')
      .update({ ...change, version: row.version + 1, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('version', row.version)
      .select()
      .maybeSingle()
    if (error) throw new RoomError('Room storage is unavailable.', 503)
    if (data) return publicRoom(data as Row)
  }
  throw new RoomError('The room is busy. Retrying…', 503)
}

/** Deletes rooms nobody has joined or edited for IDLE_DAYS and returns how many went. */
export async function pruneRooms(): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('puzzle_rooms')
    .delete()
    .lt('updated_at', new Date(Date.now() - IDLE_DAYS * 86_400_000).toISOString())
    .select('id')
  if (error) throw error
  return data.length
}

/**
 * Returns how many words a seat's player filled in a room that finished the day's full-size crossword, for the
 * results check, or null when the solve does not count: a Mini room, another day's puzzle, or a seat that never
 * joined or joined after the solve.
 */
export async function solvedCrossword(id: string, seat: string, day: string): Promise<number | null> {
  const row = await loadRoom(id)
  const player = row?.players.find((p) => p.seat === seat && !p.late)
  if (!row?.solved || !player) return null
  const { solution } = await crosswordForDay(day, false)
  if (row.puzzle.board.date !== day || row.puzzle.board.solution.join() !== solution.join()) return null
  return row.players.filter((p) => p.name === player.name).reduce((sum, p) => sum + wordCount(row, p), 0)
}
