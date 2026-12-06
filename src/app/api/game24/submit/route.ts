import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import {
  GAME24_INTERMISSION_MS,
  GAME24_ROUND_DURATION_MS,
  Game24Status,
  check24,
  scoreForElapsed,
  validateRoomPin,
} from '@/lib/game24'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { pin, playerId, expression } = body

    if (!validateRoomPin(pin)) {
      return NextResponse.json({ error: 'Invalid room PIN' }, { status: 400 })
    }

    if (!playerId || !expression || typeof expression !== 'string') {
      return NextResponse.json({ error: 'playerId and expression are required' }, { status: 400 })
    }

    const { data: room, error: roomError } = await supabase.from('game24_rooms').select('*').eq('pin', pin).single()

    if (roomError || !room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    if (room.status !== 'active' || room.round_number < 1) {
      return NextResponse.json({ error: 'Round is not active' }, { status: 409 })
    }

    const { data: player, error: playerError } = await supabase
      .from('game24_players')
      .select('*')
      .eq('room_pin', pin)
      .eq('player_id', playerId)
      .single()

    if (playerError || !player) {
      return NextResponse.json({ error: 'Player not found' }, { status: 404 })
    }

    const { data: round, error: roundError } = await supabase
      .from('game24_rounds')
      .select('*')
      .eq('room_pin', pin)
      .eq('round_number', room.round_number)
      .single()

    if (roundError || !round) {
      return NextResponse.json({ error: 'Round not found' }, { status: 404 })
    }

    const roundNumbers = Array.isArray(round.numbers) ? round.numbers.map((n: number) => Number(n)) : []
    const wrong = check24(expression, roundNumbers)
    if (wrong) return NextResponse.json({ error: wrong }, { status: 400 })

    const { count: existing } = await supabase
      .from('game24_submissions')
      .select('*', { count: 'exact', head: true })
      .eq('room_pin', pin)
      .eq('round_number', room.round_number)
      .eq('player_id', playerId)
      .eq('is_correct', true)

    if ((existing ?? 0) > 0) {
      return NextResponse.json({ success: true, scoreAwarded: 0 })
    }

    const startedAt = room.current_round_started_at ? new Date(room.current_round_started_at).getTime() : null
    const nowMs = Date.now()
    const elapsedMs = startedAt ? nowMs - startedAt : GAME24_ROUND_DURATION_MS
    const scoreAwarded = scoreForElapsed(elapsedMs)

    const nowIso = new Date(nowMs).toISOString()

    const { error: insertError } = await supabase.from('game24_submissions').insert({
      room_pin: pin,
      round_number: room.round_number,
      player_id: playerId,
      expression,
      is_correct: true,
      score_awarded: scoreAwarded,
      submitted_at: nowIso,
    })

    if (insertError) {
      return NextResponse.json({ error: 'Failed to record submission' }, { status: 500 })
    }

    await Promise.all([
      supabase
        .from('game24_players')
        .update({ score: (player.score ?? 0) + scoreAwarded, is_connected: true })
        .eq('room_pin', pin)
        .eq('player_id', playerId),
      supabase.from('game24_rooms').update({ last_activity: nowIso }).eq('pin', pin),
    ])

    let roundFinished = false

    const [{ count: playerCount }, { count: correctCount }] = await Promise.all([
      supabase.from('game24_players').select('*', { count: 'exact', head: true }).eq('room_pin', pin),
      supabase
        .from('game24_submissions')
        .select('*', { count: 'exact', head: true })
        .eq('room_pin', pin)
        .eq('round_number', room.round_number)
        .eq('is_correct', true),
    ])

    if ((playerCount ?? 0) > 0 && correctCount !== null && correctCount >= (playerCount ?? 0)) {
      const intermissionUntil = new Date(Date.now() + GAME24_INTERMISSION_MS).toISOString()
      const { error: finishError } = await supabase
        .from('game24_rooms')
        .update({
          status: 'intermission' as Game24Status,
          intermission_until: intermissionUntil,
          last_activity: nowIso,
          updated_at: nowIso,
        })
        .eq('pin', pin)
        .eq('status', 'active')

      if (!finishError) {
        roundFinished = true
      }
    }

    return NextResponse.json({ success: true, scoreAwarded, roundFinished })
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
