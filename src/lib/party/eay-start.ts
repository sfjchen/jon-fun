/**
 * Clears prior EAY data before intake opens.
 */
import { supabaseAdmin as supabase } from '@/lib/supabase'

/**
 * Clears prior EAY data before intake opens.
 */
export async function seedEayIntake(pin: string) {
  await supabase.from('party_eay_final_picks').delete().eq('room_pin', pin)
  await supabase.from('party_eay_final').delete().eq('room_pin', pin)
  const eayRounds = (await supabase.from('party_eay_rounds').select('id').eq('room_pin', pin)).data ?? []
  for (const r of eayRounds) {
    await supabase.from('party_eay_likes').delete().eq('round_id', r.id)
    await supabase.from('party_eay_picks').delete().eq('round_id', r.id)
    await supabase.from('party_eay_lies').delete().eq('round_id', r.id)
  }
  await supabase.from('party_eay_rounds').delete().eq('room_pin', pin)
  await supabase.from('party_eay_intake').delete().eq('room_pin', pin)
}
