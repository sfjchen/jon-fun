/**
 * Handles Orb Night actions: picking a set, guessing, giving up, ending a round and moving on.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { validateRoomPin } from '@/lib/poker'
import { setsFor } from '@/lib/party/orb-sets'
import { ORB_GUESS_MAX, ORB_ROUNDS } from '@/lib/party/orbs'
import { orbPuzzles, orbRoundDone, playOrb } from '@/lib/party/orbs-room'
import { ownsSeat } from '@/lib/party/seat'
import { transitionRoom, TRANSITION_PHASE } from '@/lib/party/room'

const seat = { playerId: z.uuid(), seat: z.string() }
const round = z.number().int()
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('set'), ...seat, set: z.number().int().min(0) }),
  z.object({
    action: z.literal('guess'),
    ...seat,
    round,
    item: z.number().int().min(0),
    guess: z.string().trim().min(1).max(ORB_GUESS_MAX),
  }),
  z.object({ action: z.literal('quit'), ...seat, round }),
  z.object({ action: z.literal('end'), ...seat, round }),
  z.object({ action: z.literal('expire'), round }),
  z.object({ action: z.literal('advance'), ...seat, round }),
])

/** Answers with an error message and status. */
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

/**
 * Applies 1 action. The round ends when everyone is finished, the host ends it, or any phone reports that the time
 * is up, which the server checks against its own clock.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ pin: string }> }) {
  try {
    const { pin } = await params
    const parsed = Body.safeParse(await request.json())
    if (!validateRoomPin(pin) || !parsed.success) return fail('Invalid request')
    const body = parsed.data

    const [{ data: room }, { data: players, error }] = await Promise.all([
      supabase.from('party_rooms').select('*').eq('pin', pin).single(),
      supabase.from('party_players').select('player_id, name').eq('room_pin', pin),
    ])
    if (!room || room.game_kind !== 'orbs') return fail('Room not found', 404)
    if (room.phase === TRANSITION_PHASE) return fail('The round is changing, try again in a moment', 409)
    if (error) throw error
    const now = new Date().toISOString()
    const endRound = () => transitionRoom(pin, { phase: 'orbs_scores', deadline_at: null }, now, room)
    const timeUp = room.deadline_at !== null && Date.now() >= Date.parse(room.deadline_at)

    if (body.action === 'expire') {
      const due = room.phase === 'orbs_answer' && room.round_index === body.round && timeUp
      return due ? await endRound() : NextResponse.json({ success: true })
    }

    if (!ownsSeat(body.playerId, body.seat)) return fail('Join the room again', 403)

    if (body.action === 'guess' || body.action === 'quit') {
      if (!players.some((p) => p.player_id === body.playerId)) return fail('You are not in this room', 403)
      if (room.phase !== 'orbs_answer' || room.round_index !== body.round || timeUp) return fail('Time is up', 409)
      const played = await playOrb(room, body.playerId, body.action === 'quit' ? 'quit' : body)
      if (!played) return fail('Try that again', 409)
      if (played.over && (await orbRoundDone(room, players))) await endRound()
      return NextResponse.json({ verdict: played.verdict })
    }

    if (room.host_id !== body.playerId) return fail('Host only', 403)

    if (body.action === 'set') {
      if (room.phase !== 'lobby' || !(await setsFor(room.settings))[body.set]) return fail('Pick a set in the lobby')
      const { error: failed } = await supabase
        .from('party_rooms')
        .update({ settings: { ...room.settings, set: body.set }, last_activity: now })
        .eq('pin', pin)
        .eq('phase', 'lobby')
      if (failed) throw failed
      return NextResponse.json({ success: true })
    }

    /* A double tap or late resend names a round or phase that has passed, and changes nothing. */
    const from = body.action === 'end' ? 'orbs_answer' : 'orbs_scores'
    if (room.phase !== from || room.round_index !== body.round) return NextResponse.json({ success: true })
    if (body.action === 'end') return await endRound()
    if (room.round_index >= ORB_ROUNDS) return await transitionRoom(pin, { phase: 'finished' }, now, room)
    const next = room.round_index + 1
    const deadline = new Date(Date.now() + (await orbPuzzles(room))[next - 1]!.secs * 1000).toISOString()
    return await transitionRoom(pin, { phase: 'orbs_answer', round_index: next, deadline_at: deadline }, now, room)
  } catch {
    return fail('Something broke, try again', 500)
  }
}
