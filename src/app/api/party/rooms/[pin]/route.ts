/**
 * Reads party rooms and handles lobby, start and reset actions.
 */
import { NextRequest, NextResponse } from 'next/server'
import { v4 as uuidv4 } from 'uuid'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { validateRoomPin } from '@/lib/poker'
import { PARTY_MAX_PLAYERS_DEFAULT, PARTY_NAME_MAX_LEN, PARTY_PHASE_SECONDS_DEFAULT } from '@/lib/party/constants'
import { seedQuiplashRound1 } from '@/lib/party/quiplash-start'
import { seedFibbageGame } from '@/lib/party/fibbage-start'
import { seedEayIntake } from '@/lib/party/eay-start'
import { EAY_INTAKE_QUESTIONS } from '@/lib/party/prompts-eay'
import { setsFor } from '@/lib/party/orb-sets'
import { orbPuzzles, orbSetOf, orbState } from '@/lib/party/orbs-room'
import { ownsSeat, seatToken } from '@/lib/party/seat'
import { letIn } from '@/lib/gated-sites'
import { transitionRoom } from '@/lib/party/room'

/**
 * Loads the room and its player list.
 */
async function loadPartyRoom(pin: string) {
  const { data: room, error: roomError } = await supabase.from('party_rooms').select('*').eq('pin', pin).single()
  if (roomError || !room) return { room: null as null, err: 'Room not found' as const }
  const { data: players, error: playersError } = await supabase
    .from('party_players')
    .select('*')
    .eq('room_pin', pin)
    .order('joined_at', { ascending: true })
  if (playersError) return { room: null as null, err: 'Failed to fetch players' as const }
  return { room, players: players ?? [], err: null as null }
}

/** Tells whether a browser may use a room: a room made on the Sibbos site needs that site's cookie. */
const mayEnter = async (request: NextRequest, room: { settings: unknown }) =>
  (room.settings as { site?: unknown } | null)?.site !== 'sibbos' || (await letIn(request, 'sibbos'))

/**
 * Returns the current room and game data.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ pin: string }> }) {
  try {
    const { pin } = await params
    if (!validateRoomPin(pin)) {
      return NextResponse.json({ error: 'Invalid room PIN' }, { status: 400 })
    }

    const { room, players, err } = await loadPartyRoom(pin)
    if (err || !room || !(await mayEnter(request, room))) {
      return NextResponse.json({ error: err ?? 'Room not found' }, { status: 404 })
    }

    const kind = room.game_kind as string

    if (kind === 'orbs') {
      const { searchParams } = request.nextUrl
      const id = searchParams.get('playerId')
      const viewer = id && ownsSeat(id, searchParams.get('seat')) ? id : null
      return NextResponse.json({ room, players, orbs: await orbState(room, players, viewer) })
    }

    if (kind === 'quiplash') {
      const { data: matchups } = await supabase
        .from('party_quiplash_matchups')
        .select('*')
        .eq('room_pin', pin)
        .order('round_index', { ascending: true })
        .order('sort_order', { ascending: true })
      const matchupIds = (matchups ?? []).map((m) => m.id)
      const [{ data: answers }, { data: votes }, { data: finalPrompt }, { data: finalAnswers }, { data: finalVotes }] =
        await Promise.all([
          supabase.from('party_quiplash_answers').select('*').eq('room_pin', pin),
          matchupIds.length
            ? supabase.from('party_quiplash_votes').select('*').in('matchup_id', matchupIds)
            : Promise.resolve({
                data: [] as { id: string; matchup_id: string; voter_player_id: string; choice: number }[],
              }),
          supabase.from('party_quiplash_final_prompt').select('*').eq('room_pin', pin).maybeSingle(),
          supabase.from('party_quiplash_final_answers').select('*').eq('room_pin', pin),
          supabase.from('party_quiplash_final_votes').select('*').eq('room_pin', pin),
        ])

      return NextResponse.json({
        room,
        players,
        quiplash: {
          matchups: matchups ?? [],
          answers: answers ?? [],
          votes: votes ?? [],
          finalPrompt: finalPrompt ?? null,
          finalAnswers: finalAnswers ?? [],
          finalVotes: finalVotes ?? [],
        },
      })
    }

    if (kind === 'fibbage') {
      const [{ data: rounds }, { data: allLies }, { data: allPicks }, { data: allLikes }] = await Promise.all([
        supabase.from('party_fibbage_rounds').select('*').eq('room_pin', pin).order('round_index'),
        supabase.from('party_fibbage_lies').select('*'),
        supabase.from('party_fibbage_picks').select('*'),
        supabase.from('party_fibbage_likes').select('*'),
      ])
      const roundIds = new Set((rounds ?? []).map((r) => r.id))
      return NextResponse.json({
        room,
        players,
        fibbage: {
          rounds: rounds ?? [],
          lies: (allLies ?? []).filter((l) => roundIds.has(l.round_id)),
          picks: (allPicks ?? []).filter((p) => roundIds.has(p.round_id)),
          likes: (allLikes ?? []).filter((l) => roundIds.has(l.round_id)),
        },
      })
    }

    const [
      { data: intake },
      { data: rounds },
      { data: allLies },
      { data: allPicks },
      { data: allLikes },
      { data: finals },
      { data: finalPicks },
    ] = await Promise.all([
      supabase.from('party_eay_intake').select('*').eq('room_pin', pin),
      supabase.from('party_eay_rounds').select('*').eq('room_pin', pin).order('round_index'),
      supabase.from('party_eay_lies').select('*'),
      supabase.from('party_eay_picks').select('*'),
      supabase.from('party_eay_likes').select('*'),
      supabase.from('party_eay_final').select('*').eq('room_pin', pin),
      supabase.from('party_eay_final_picks').select('*').eq('room_pin', pin),
    ])
    const eayRoundIds = new Set((rounds ?? []).map((r) => r.id))
    return NextResponse.json({
      room,
      players,
      eay: {
        intake: intake ?? [],
        rounds: rounds ?? [],
        lies: (allLies ?? []).filter((l) => eayRoundIds.has(l.round_id)),
        picks: (allPicks ?? []).filter((p) => eayRoundIds.has(p.round_id)),
        likes: (allLikes ?? []).filter((l) => eayRoundIds.has(l.round_id)),
        finals: finals ?? [],
        finalPicks: finalPicks ?? [],
      },
    })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * Applies player and host actions to the room.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ pin: string }> }) {
  try {
    const { pin } = await params
    const body = await request.json()
    const { action, playerName, playerId } = body as {
      action?: string
      playerName?: string
      playerId?: string
    }

    if (!validateRoomPin(pin)) {
      return NextResponse.json({ error: 'Invalid room PIN' }, { status: 400 })
    }

    const { data: room, error: roomError } = await supabase.from('party_rooms').select('*').eq('pin', pin).single()
    if (roomError || !room || !(await mayEnter(request, room))) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    const now = new Date().toISOString()

    switch (action) {
      case 'join': {
        if (!playerName || typeof playerName !== 'string' || playerName.trim().length === 0) {
          return NextResponse.json({ error: 'Player name is required' }, { status: 400 })
        }
        const trimmedJoinName = playerName.trim()
        if (trimmedJoinName.length > PARTY_NAME_MAX_LEN) {
          return NextResponse.json(
            { error: `Player name must be at most ${PARTY_NAME_MAX_LEN} characters` },
            { status: 400 },
          )
        }
        if (room.game_kind === 'orbs') {
          /* A name already in the room takes its seat back mid-game, so a dead phone or closed tab loses nothing. */
          const { data: seats, error } = await supabase
            .from('party_players')
            .select('player_id, name')
            .eq('room_pin', pin)
          if (error) return NextResponse.json({ error: 'Failed to join room' }, { status: 500 })
          const seat = seats.find((s) => s.name.trim().toLowerCase() === trimmedJoinName.toLowerCase())
          if (seat && room.phase === 'lobby') {
            return NextResponse.json({ error: 'That name is taken, add an initial' }, { status: 400 })
          }
          if (seat) {
            const hostId = seat.player_id === room.host_id ? { hostId: room.host_id } : {}
            return NextResponse.json({ playerId: seat.player_id, seat: seatToken(seat.player_id), ...hostId })
          }
        }
        const { count } = await supabase
          .from('party_players')
          .select('*', { count: 'exact', head: true })
          .eq('room_pin', pin)
        if ((count ?? 0) >= (room.max_players ?? PARTY_MAX_PLAYERS_DEFAULT)) {
          return NextResponse.json({ error: 'Room is full' }, { status: 400 })
        }
        const newPlayerId = uuidv4()
        const { error: joinError } = await supabase.from('party_players').insert({
          id: uuidv4(),
          room_pin: pin,
          player_id: newPlayerId,
          name: trimmedJoinName,
          score: 0,
          is_connected: true,
          joined_at: now,
        })
        if (joinError) {
          return NextResponse.json({ error: 'Failed to join room' }, { status: 500 })
        }
        if (!room.host_id) {
          await supabase.from('party_rooms').update({ host_id: newPlayerId, last_activity: now }).eq('pin', pin)
        } else {
          await supabase.from('party_rooms').update({ last_activity: now }).eq('pin', pin)
        }
        return NextResponse.json({ playerId: newPlayerId, seat: seatToken(newPlayerId) })
      }

      case 'start': {
        if (!playerId) {
          return NextResponse.json({ error: 'playerId is required' }, { status: 400 })
        }
        if (room.host_id !== playerId) {
          return NextResponse.json({ error: 'Only host can start' }, { status: 403 })
        }
        if (room.phase !== 'lobby') {
          return NextResponse.json({ success: true, alreadyStarted: true, room })
        }
        const { data: players } = await supabase.from('party_players').select('player_id').eq('room_pin', pin)
        const n = players?.length ?? 0
        const min = { orbs: 1, fibbage: 2 }[room.game_kind as string] ?? 3
        if (n < min) {
          return NextResponse.json({ error: `Need at least ${min} player${min === 1 ? '' : 's'}` }, { status: 400 })
        }
        const playerIds = (players ?? []).map((p) => p.player_id)
        const deadline = new Date(Date.now() + PARTY_PHASE_SECONDS_DEFAULT * 1000).toISOString()
        const initial =
          room.game_kind === 'quiplash'
            ? { phase: 'quiplash_1_answer', round_index: 1 }
            : room.game_kind === 'fibbage'
              ? { phase: 'fibbage_lie', round_index: 1 }
              : room.game_kind === 'orbs'
                ? {
                    phase: 'orbs_answer',
                    round_index: 1,
                    deadline_at: new Date(Date.now() + (await orbPuzzles(room))[0]!.secs * 1000).toISOString(),
                  }
                : {
                    phase: 'eay_intake',
                    round_index: 0,
                    settings: { eayQuestionIds: EAY_INTAKE_QUESTIONS.map((q) => q.id) },
                  }
        return await transitionRoom(pin, { deadline_at: deadline, ...initial, step_index: 0 }, now, room, async () => {
          const { error } = await supabase.from('party_players').update({ score: 0 }).eq('room_pin', pin)
          if (error) return { error: 'Failed to reset scores' }
          if (room.game_kind === 'orbs') {
            const { error: failed } = await supabase.from('party_orbs_runs').delete().eq('room_pin', pin)
            return failed ? { error: 'Failed to clear the last game' } : undefined
          }
          if (room.game_kind === 'quiplash') return seedQuiplashRound1(pin, playerIds)
          if (room.game_kind === 'fibbage') return seedFibbageGame(pin, playerIds)
          await seedEayIntake(pin)
        })
      }

      case 'leave': {
        if (!playerId) {
          return NextResponse.json({ error: 'playerId is required' }, { status: 400 })
        }
        await supabase.from('party_players').delete().eq('room_pin', pin).eq('player_id', playerId)
        const { data: remaining, error: leftError } = await supabase
          .from('party_players')
          .select('player_id')
          .eq('room_pin', pin)
          .order('joined_at', { ascending: true })
        if (leftError) return NextResponse.json({ error: 'Failed to leave room' }, { status: 500 })
        if (!remaining.length) {
          await supabase.from('party_rooms').delete().eq('pin', pin)
        } else {
          /* The longest-seated player takes over when the host leaves. */
          const host = playerId === room.host_id ? { host_id: remaining[0]!.player_id } : {}
          await supabase
            .from('party_rooms')
            .update({ last_activity: now, ...host })
            .eq('pin', pin)
        }
        return NextResponse.json({ success: true })
      }

      case 'play-again': {
        if (!playerId) {
          return NextResponse.json({ error: 'playerId is required' }, { status: 400 })
        }
        if (room.host_id !== playerId) {
          return NextResponse.json({ error: 'Only host can reset' }, { status: 403 })
        }
        const sets = room.game_kind === 'orbs' ? await setsFor(room.settings) : null
        return await transitionRoom(
          pin,
          {
            phase: 'lobby',
            round_index: 0,
            step_index: 0,
            deadline_at: null,
            /* Orb Night moves on to the next set, so a rematch never repeats a puzzle. */
            ...(sets ? { settings: { ...room.settings, set: (orbSetOf(room, sets) + 1) % sets.length } } : {}),
          },
          now,
          room,
          async () => {
            const mids =
              (await supabase.from('party_quiplash_matchups').select('id').eq('room_pin', pin)).data?.map(
                (m) => m.id,
              ) ?? []
            if (mids.length > 0) {
              await supabase.from('party_quiplash_votes').delete().in('matchup_id', mids)
            }
            await supabase.from('party_quiplash_answers').delete().eq('room_pin', pin)
            await supabase.from('party_quiplash_matchups').delete().eq('room_pin', pin)
            await supabase.from('party_quiplash_final_votes').delete().eq('room_pin', pin)
            await supabase.from('party_quiplash_final_answers').delete().eq('room_pin', pin)
            await supabase.from('party_quiplash_final_prompt').delete().eq('room_pin', pin)

            const fibRounds = (await supabase.from('party_fibbage_rounds').select('id').eq('room_pin', pin)).data ?? []
            for (const r of fibRounds) {
              await supabase.from('party_fibbage_likes').delete().eq('round_id', r.id)
              await supabase.from('party_fibbage_picks').delete().eq('round_id', r.id)
              await supabase.from('party_fibbage_lies').delete().eq('round_id', r.id)
            }
            await supabase.from('party_fibbage_rounds').delete().eq('room_pin', pin)

            const eayRounds = (await supabase.from('party_eay_rounds').select('id').eq('room_pin', pin)).data ?? []
            for (const r of eayRounds) {
              await supabase.from('party_eay_likes').delete().eq('round_id', r.id)
              await supabase.from('party_eay_picks').delete().eq('round_id', r.id)
              await supabase.from('party_eay_lies').delete().eq('round_id', r.id)
            }
            await supabase.from('party_eay_rounds').delete().eq('room_pin', pin)
            await supabase.from('party_eay_intake').delete().eq('room_pin', pin)
            await supabase.from('party_eay_final_picks').delete().eq('room_pin', pin)
            await supabase.from('party_eay_final').delete().eq('room_pin', pin)

            const { error } = await supabase.from('party_players').update({ score: 0 }).eq('room_pin', pin)
            if (error) return { error: 'Failed to reset scores' }
          },
        )
      }

      default:
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
