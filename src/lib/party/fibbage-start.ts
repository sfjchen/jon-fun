/**
 * Clears prior Fibbage data and seeds the first round.
 */
import { v4 as uuidv4 } from 'uuid'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { FIBBAGE_BANK } from './prompts-fibbage'

/**
 * Clears prior Fibbage data and seeds the first round.
 */
export async function seedFibbageGame(pin: string, playerIds: string[]): Promise<{ error?: string }> {
  const fibRounds = (await supabase.from('party_fibbage_rounds').select('id').eq('room_pin', pin)).data ?? []
  for (const r of fibRounds) {
    await supabase.from('party_fibbage_likes').delete().eq('round_id', r.id)
    await supabase.from('party_fibbage_picks').delete().eq('round_id', r.id)
    await supabase.from('party_fibbage_lies').delete().eq('round_id', r.id)
  }
  await supabase.from('party_fibbage_rounds').delete().eq('room_pin', pin)

  const pick = FIBBAGE_BANK[Math.floor(Math.random() * FIBBAGE_BANK.length)]!
  const picker = playerIds[Math.floor(Math.random() * playerIds.length)]!
  const roundId = uuidv4()

  const { error: ins } = await supabase.from('party_fibbage_rounds').upsert(
    {
      id: roundId,
      room_pin: pin,
      round_index: 1,
      category: pick.category,
      prompt_template: pick.template,
      truth: pick.truth,
      option_order: null,
      picker_player_id: picker,
    },
    { onConflict: 'room_pin,round_index', ignoreDuplicates: true },
  )
  if (ins) return { error: 'Failed to start fibbage round' }
  return {}
}
