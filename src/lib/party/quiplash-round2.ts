/**
 * Seeds the second set of Quiplash matchups.
 */
import { v4 as uuidv4 } from 'uuid'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { shuffle } from '@/lib/random'
import { QUIPLASH_PROMPT_POOL } from './prompts-quiplash'
import { buildQuiplashMatchups } from './quiplash-pairing'

/**
 * Seeds the second set of Quiplash matchups.
 */
export async function seedQuiplashRound2(pin: string, playerIds: string[]): Promise<{ error?: string }> {
  const shuffled = shuffle(QUIPLASH_PROMPT_POOL)
  const pairs = buildQuiplashMatchups(playerIds, shuffled, 2)

  const { error } = await supabase.from('party_quiplash_matchups').insert(
    pairs.map((p, i) => ({
      id: uuidv4(),
      room_pin: pin,
      round_index: 2,
      sort_order: i,
      prompt_text: p.promptText,
      player_a: p.a,
      player_b: p.b,
    })),
  )
  if (error) return { error: 'Failed to create round 2 matchups' }
  return {}
}
