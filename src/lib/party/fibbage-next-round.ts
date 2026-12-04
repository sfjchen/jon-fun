/**
 * Seeds the next Fibbage round with an unused prompt when available.
 */
import { v4 as uuidv4 } from 'uuid'
import { supabaseAdmin as supabase } from '@/lib/supabase'
import { FIBBAGE_BANK } from './prompts-fibbage'

/**
 * Seeds the next Fibbage round with an unused prompt when available.
 */
export async function insertFibbageRound(
  pin: string,
  roundIndex: number,
  playerIds: string[],
): Promise<{ error?: string }> {
  const used = (await supabase.from('party_fibbage_rounds').select('prompt_template').eq('room_pin', pin)).data?.map(
    (r) => r.prompt_template,
  )
  const pool = FIBBAGE_BANK.filter((p) => !used?.includes(p.template))
  const bank = pool.length > 0 ? pool : FIBBAGE_BANK
  const pick = bank[Math.floor(Math.random() * bank.length)]!
  const picker = playerIds[Math.floor(Math.random() * playerIds.length)]!

  const { error } = await supabase.from('party_fibbage_rounds').upsert(
    {
      id: uuidv4(),
      room_pin: pin,
      round_index: roundIndex,
      category: pick.category,
      prompt_template: pick.template,
      truth: pick.truth,
      option_order: null,
      picker_player_id: picker,
    },
    { onConflict: 'room_pin,round_index', ignoreDuplicates: true },
  )
  if (error) return { error: 'Failed to create fibbage round' }
  return {}
}
