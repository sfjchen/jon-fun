/** Loads the exact Pyralinks sheet from the local archive, Supabase cache, or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { pyralinksEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { supabaseAdmin } from '@/lib/supabase'

/** Reads a validated Pyralinks snapshot from Supabase `daily_game_content` when configured. */
async function readSupabasePyralinks(day: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return null
  const { data, error } = await supabaseAdmin
    .from('daily_game_content')
    .select('payload')
    .eq('game', 'pyralinks')
    .eq('source_day', day)
    .maybeSingle()
  if (error || !data?.payload) return null
  const raw = data.payload as { format?: string; editionId?: string | number }
  if (raw.format === 'publisher-edition/v1') {
    const edition = validatePublisherEdition('pyralinks', day, raw)
    return {
      day: edition.sourceDate,
      editionId: edition.editionId,
      ...pyralinksEdition.parse(edition.payload),
    }
  }
  const parsed = pyralinksEdition.safeParse(raw)
  if (!parsed.success) return null
  return {
    day,
    editionId: day,
    ...parsed.data,
  }
}

/** Returns the requested dated Pyralinks sheet, or throws when unavailable. */
export async function pyralinksForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Pyralinks date')
  const edition = await readPublisherEdition('pyralinks', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/pyralinks/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => null)
    if (response?.ok) {
      return validatePublisherEdition('pyralinks', day, await response.json())
    }
    const stored = await readSupabasePyralinks(day).catch(() => null)
    if (stored) return stored
    if (!response) throw new Error('Could not load Pyralinks edition')
    if (response.status === 404) throw new Error('Pyralinks edition for this date is not released yet')
    throw new Error('Could not load Pyralinks edition')
  })
  if ('nodes' in edition) return edition
  const parsed = pyralinksEdition.parse(edition.payload)
  return {
    day: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type PyralinksSheet = Awaited<ReturnType<typeof pyralinksForDay>>
