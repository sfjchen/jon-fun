export type CrosswordClue = {
  number: string
  direction: 'Across' | 'Down'
  text: string
  formatted?: string
  relatives?: string[]
  cells: number[]
}

export type CrosswordNote = {
  text: string
  spoiler?: boolean
}

export type CrosswordBoard = {
  date: string
  title: string
  themeTitle?: string
  editionId?: string
  credit: string
  creditUrl?: string
  editor?: string
  copyright?: string
  relatedUrl?: string
  width: number
  height: number
  blocks: boolean[]
  circles?: number[]
  shades?: number[]
  external?: number[]
  notes?: CrosswordNote[]
  overlays?: { beforeStart?: string; afterSolve?: string }
  clues: CrosswordClue[]
  /** Marks NYT crosswords normalized with full metadata (circles, shades, relatives, notes, overlays, alternatives). */
  nytV?: number
}

export type RoomPuzzle = { game: 'crossword'; board: CrosswordBoard }

export type RoomGame = RoomPuzzle['game']
export type RoomEdit = { cell: number; value: string }
export type Room = {
  id: string
  puzzle: RoomPuzzle
  /** Each player by name, with the number of words they were first to fill in. */
  players: { name: string; words: number }[]
  /** Each guest seat's label (Guest1, Guest2), keyed by `seatTag` of the seat. */
  guests?: Record<string, string>
  entries: Record<number, string>
  solved: boolean
  version: number
}

/** Returns the first 12 characters of a seat's base64url SHA-256, the key of its label in `Room.guests`. */
export async function seatTag(seat: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seat)))
  return btoa(String.fromCharCode(...d))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .slice(0, 12)
}

export const roomPath: Record<RoomGame, string> = {
  crossword: '/games/crossword',
}

/** The title every Mini edition room carries, which tells it apart from the full-size daily. */
export const MINI_TITLE = 'Daily Mini Crossword'

export const roomTopic = (id: string) => `puzzle-room:${id}`
export const validRoomId = (id: string) => /^[a-zA-Z0-9_-]{16}$/.test(id)

export const cellEntry = /^[A-Z0-9 &+.!?/$@#%*=:'—–-]{0,32}$/
export const cleanCellEntry = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9 &+.!?/$@#%*=:'—–-]/g, '')
    .slice(0, 32)
