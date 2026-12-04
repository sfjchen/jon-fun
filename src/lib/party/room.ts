/**
 * Coordinates party room transitions, so 2 racing requests advance a room once, and scores each transition exactly
 * once, together with its next phase.
 */
import { NextResponse } from 'next/server'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { STUCK_TRANSITION_MS, TRANSITION_PHASE } from './constants'

export { TRANSITION_PHASE }

/**
 * Updates a room only if it is still at expectedVersion and in fromPhase, bumping its version, and tells whether
 * this call won.
 */
async function bumpRoom(
  pin: string,
  patch: Record<string, unknown>,
  nowIso: string,
  fromPhase: string,
  expectedVersion: number,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('party_rooms')
    .update({ ...patch, updated_at: nowIso, last_activity: nowIso, version: expectedVersion + 1 })
    .eq('pin', pin)
    .eq('version', expectedVersion)
    .eq('phase', fromPhase)
    .select('pin')
  if (error) throw error
  return data.length > 0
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
 * the room sits in TRANSITION_PHASE meanwhile, so a racing request sees the claim and returns the current room. The
 * writes report points through award() instead of adding them, and party_publish_transition adds them in the same
 * transaction that publishes the phase, so a failed and retried transition never scores twice. When
 * the writes fail or throw, the room goes back to its old phase so the host can try again instead of being stuck.
 * A claim left by a request that died (older than STUCK_TRANSITION_MS) can be taken over only by a reset to the
 * lobby, which the host can always send.
 */
export async function transitionRoom(
  pin: string,
  patch: { phase: string } & Record<string, unknown>,
  nowIso: string,
  room: { phase: string; version: number; updated_at?: string | null },
  apply?: (award: (playerId: string, delta: number) => void) => Promise<{ error?: string } | void>,
) {
  const { phase, version } = room
  const abandoned = Date.now() - Date.parse(room.updated_at ?? '') > STUCK_TRANSITION_MS
  if (phase === TRANSITION_PHASE && !(abandoned && patch.phase === 'lobby')) return currentRoom(pin)
  const claim = apply ? { phase: TRANSITION_PHASE } : patch
  if (!(await bumpRoom(pin, claim, nowIso, phase, version))) return currentRoom(pin)

  if (apply) {
    let failed: string | undefined
    const awards: { player: string; delta: number }[] = []
    try {
      failed = (await apply((player, delta) => awards.push({ player, delta })))?.error
    } catch (e) {
      failed = e instanceof Error ? e.message : 'Transition failed'
    }
    if (failed) {
      const back = phase === TRANSITION_PHASE ? 'lobby' : phase
      await bumpRoom(pin, { phase: back }, nowIso, TRANSITION_PHASE, version + 1)
      return NextResponse.json({ error: failed }, { status: 500 })
    }
    const { data: published, error } = await supabase.rpc('party_publish_transition', {
      p_pin: pin,
      p_version: version + 1,
      p_patch: patch,
      p_awards: awards,
    })
    if (error) throw error
    if (!published) return currentRoom(pin)
  }
  return NextResponse.json({ success: true })
}
