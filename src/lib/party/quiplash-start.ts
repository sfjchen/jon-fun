/**
 * Clears prior Quiplash data and seeds the first matchups.
 */
import { v4 as uuidv4 } from 'uuid'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { shuffle } from '@/lib/random'
import { QUIPLASH_PROMPT_POOL } from './prompts-quiplash'
import { buildQuiplashMatchups } from './quiplash-pairing'

/**
 * Clears prior Quiplash data and seeds the first matchups.
 */
export async function seedQuiplashRound1(pin: string, playerIds: string[]): Promise<{ error?: string }> {
  const existing = (await supabase.from('party_quiplash_matchups').select('id').eq('room_pin', pin)).data ?? []
  const mids = existing.map((m) => m.id)
  if (mids.length > 0) {
    await supabase.from('party_quiplash_votes').delete().in('matchup_id', mids)
  }
  await supabase.from('party_quiplash_answers').delete().eq('room_pin', pin)
  await supabase.from('party_quiplash_matchups').delete().eq('room_pin', pin)
  await supabase.from('party_quiplash_final_votes').delete().eq('room_pin', pin)
  await supabase.from('party_quiplash_final_answers').delete().eq('room_pin', pin)
  await supabase.from('party_quiplash_final_prompt').delete().eq('room_pin', pin)

  const shuffled = shuffle(QUIPLASH_PROMPT_POOL)
  const pairs = buildQuiplashMatchups(playerIds, shuffled, 1)

  const { error } = await supabase.from('party_quiplash_matchups').insert(
    pairs.map((p, i) => ({
      id: uuidv4(),
      room_pin: pin,
      round_index: 1,
      sort_order: i,
      prompt_text: p.promptText,
      player_a: p.a,
      player_b: p.b,
    })),
  )
  if (error) return { error: 'Failed to create matchups' }
  return {}
}
