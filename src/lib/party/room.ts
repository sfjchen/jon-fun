/**
 * Coordinates party room transitions and atomic score updates, so 2 racing requests advance a room once and
 * concurrent votes never lose points.
 */
import { NextResponse } from 'next/server'
import { supabaseAdmin as supabase } from '@/lib/supabase'

export const TRANSITION_PHASE = 'party_transition'

/**
 * Updates a room only if its version and optional source phase still match, and tells whether this call won.
 * Retries a patch with no source phase against the latest version, up to 3 times.
 */
export async function bumpRoom(
  pin: string,
  patch: Record<string, unknown>,
  nowIso: string,
  fromPhase?: string,
  expectedVersion?: number,
): Promise<boolean> {
  for (let attempt = 0; attempt < (fromPhase === undefined ? 3 : 1); attempt++) {
    let version = fromPhase === undefined ? undefined : expectedVersion
    if (version === undefined) {
      const { data: room, error } = await supabase.from('party_rooms').select('version').eq('pin', pin).maybeSingle()
      if (error) throw error
      if (!room) return false
      version = room.version as number
    }

    const update = supabase
      .from('party_rooms')
      .update({ ...patch, updated_at: nowIso, last_activity: nowIso, version: version + 1 })
      .eq('pin', pin)
      .eq('version', version)
    if (fromPhase !== undefined) update.eq('phase', fromPhase)
    const { data, error } = await update.select('pin')
    if (error) throw error
    if (data.length > 0) return true
  }
  return false
}

/**
 * Returns the current room, for a request that lost a transition to another one.
 */
async function currentRoom(pin: string) {
  const { data: room, error } = await supabase.from('party_rooms').select('*').eq('pin', pin).maybeSingle()
  if (error) throw error
  return NextResponse.json({ success: true, room })
}

/**
 * Claims a transition from the caller's room snapshot, runs its writes, then publishes the next phase. With writes,
 * the room sits in TRANSITION_PHASE meanwhile, so a racing request sees the claim and returns the current room. When
 * the writes fail, the room goes back to its old phase so the host can try again instead of being stuck.
 */
export async function transitionRoom(
  pin: string,
  patch: { phase: string } & Record<string, unknown>,
  nowIso: string,
  room: { phase: string; version: number },
  apply?: () => Promise<{ error?: string } | void>,
) {
  const { phase, version } = room
  if (phase === TRANSITION_PHASE) return currentRoom(pin)
  const claim = apply ? { phase: TRANSITION_PHASE } : patch
  if (!(await bumpRoom(pin, claim, nowIso, phase, version))) return currentRoom(pin)

  if (apply) {
    const result = await apply()
    if (result?.error) {
      await bumpRoom(pin, { phase }, nowIso, TRANSITION_PHASE, version + 1)
      return NextResponse.json({ error: result.error }, { status: 500 })
    }
    if (!(await bumpRoom(pin, patch, nowIso, TRANSITION_PHASE, version + 1))) return currentRoom(pin)
  }
  return NextResponse.json({ success: true })
}

/**
 * Adds points in 1 SQL update, without reading the player's score first.
 */
export async function addScore(pin: string, playerId: string, delta: number) {
  const { error } = await supabase.rpc('party_add_score', { p_pin: pin, p_player: playerId, p_delta: delta })
  if (error) throw error
}
