/**
 * Reads and writes Orb Night progress on the server: what each viewer may see, and guesses judged 1 at a time.
 */
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { ORB_SETS } from './orb-sets'
import {
  EMPTY_RUN,
  judgeOrb,
  ORB_ROUNDS,
  orbsOf,
  orbView,
  rankOrbs,
  runOver,
  type OrbGuess,
  type OrbPuzzle,
  type OrbRun,
  type OrbState,
} from './orbs'

type Room = { pin: string; phase: string; round_index: number; settings: unknown }
type Player = { player_id: string; name: string }
type RunRow = OrbRun & { round_index: number; player_id: string; v: number }

/** Returns the room's set number, 0 when none was picked. */
export function orbSetOf(room: Pick<Room, 'settings'>): number {
  const set = (room.settings as { set?: unknown } | null)?.set
  return typeof set === 'number' && ORB_SETS[set] ? set : 0
}

/** Returns the puzzle of a round, counted from 1. */
export const orbPuzzleAt = (room: Room, round = room.round_index): OrbPuzzle | undefined =>
  ORB_SETS[orbSetOf(room)]!.puzzles[round - 1]

/** Loads every run of the room. */
async function loadRuns(pin: string): Promise<RunRow[]> {
  const { data, error } = await supabase
    .from('party_orbs_runs')
    .select('round_index, player_id, found, misses, quit, v')
    .eq('room_pin', pin)
  if (error) throw error
  return data as RunRow[]
}

/** Tells whether every player in the room is finished with the current round. */
export async function orbRoundDone(room: Room, players: Player[]): Promise<boolean> {
  const p = orbPuzzleAt(room)
  const runs = (await loadRuns(room.pin)).filter((r) => r.round_index === room.round_index)
  return (
    !!p &&
    players.every(({ player_id }) => {
      const run = runs.find((r) => r.player_id === player_id)
      return !!run && runOver(p, run)
    })
  )
}

/**
 * Builds the state for 1 viewer. While a round is on it holds only the viewer's own finds, and the answers with who
 * got each come once the round is over.
 */
export async function orbState(room: Room, players: Player[], viewer: string | null): Promise<OrbState> {
  const runs = await loadRuns(room.pin)
  const puzzle = room.phase === 'lobby' ? undefined : orbPuzzleAt(room)
  const over = room.phase === 'orbs_scores' || room.phase === 'finished'
  const runOf = (id: string, round: number) => runs.find((r) => r.player_id === id && r.round_index === round)
  const own = viewer && players.some((p) => p.player_id === viewer) ? runOf(viewer, room.round_index) : undefined
  const run = own ?? EMPTY_RUN
  return {
    now: Date.now(),
    sets: ORB_SETS.map((s) => s.name),
    set: orbSetOf(room),
    puzzle: puzzle ? orbView(puzzle) : null,
    mine:
      puzzle && viewer
        ? {
            found: run.found.map((item) => ({ item, answer: puzzle.items[item]!.answer })),
            misses: run.misses,
            orbs: orbsOf(puzzle, run),
            done: runOver(puzzle, run),
          }
        : null,
    answers:
      puzzle && over
        ? puzzle.items.map(({ clue, answer }, i) => ({
            clue: clue ?? '',
            answer,
            by: players.filter((p) => runOf(p.player_id, room.round_index)?.found.includes(i)).map((p) => p.name),
          }))
        : null,
    standings: rankOrbs(
      players.map(({ player_id: id, name }) => {
        const rounds = Array.from({ length: ORB_ROUNDS }, (_, i) => runOf(id, i + 1) ?? EMPTY_RUN)
        const orbs = rounds.map((r, i) => orbsOf(orbPuzzleAt(room, i + 1)!, r))
        return {
          id,
          name,
          orbs,
          total: orbs.reduce((a, b) => a + b, 0),
          found: rounds.reduce((n, r) => n + r.found.length, 0),
          done: !!puzzle && runOver(puzzle, rounds[room.round_index - 1] ?? EMPTY_RUN),
        }
      }),
    ),
  }
}

/**
 * Changes a player's run for the current round and returns the verdict. The write lands only on the version it read,
 * and is judged again on the newer run when another guess got there first.
 */
export async function playOrb(room: Room, playerId: string, move: OrbGuess | 'quit') {
  const p = orbPuzzleAt(room)
  if (!p) return null
  const key = { room_pin: room.pin, round_index: room.round_index, player_id: playerId }
  for (let i = 0; i < 6; i++) {
    const { data: row, error } = await supabase
      .from('party_orbs_runs')
      .select('found, misses, quit, v')
      .match(key)
      .maybeSingle()
    if (error) throw error
    if (!row) {
      const { error: failed } = await supabase
        .from('party_orbs_runs')
        .upsert(key, { onConflict: 'room_pin,round_index,player_id', ignoreDuplicates: true })
      if (failed) throw failed
      continue
    }
    const { v, ...old } = row as OrbRun & { v: number }
    const { verdict, run } =
      move === 'quit' ? { verdict: 'over' as const, run: { ...old, quit: true } } : judgeOrb(p, old, move)
    if (run === old) return { verdict, over: runOver(p, run) }
    const { data: won, error: failed } = await supabase
      .from('party_orbs_runs')
      .update({ ...run, v: v + 1 })
      .match({ ...key, v })
      .select('v')
    if (failed) throw failed
    if (won.length) return { verdict, over: runOver(p, run) }
  }
  return null
}
