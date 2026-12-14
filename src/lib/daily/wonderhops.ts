/**
 * Loads the dated Wonderhops edition from the local archive, Supabase cache, or published snapshot archive.
 * Official editions remain unavailable until verified publisher prompts are supplied.
 */
import { validDay } from '@/lib/daily'
import { wonderhopsEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { supabaseAdmin } from '@/lib/supabase'
import { wonderhopsPuzzleNumber } from '@/lib/wonderhops'

/** Reads a validated Wonderhops snapshot from Supabase `daily_game_content` when configured. */
async function readSupabaseWonderhops(day: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return null
  const { data, error } = await supabaseAdmin
    .from('daily_game_content')
    .select('payload')
    .eq('game', 'wonderhops')
    .eq('source_day', day)
    .maybeSingle()
  if (error || !data?.payload) return null
  const raw = data.payload as { format?: string }
  if (raw.format === 'publisher-edition/v1') {
    return validatePublisherEdition('wonderhops', day, raw)
  }
  const parsed = wonderhopsEdition.safeParse(raw)
  if (!parsed.success) return null
  return {
    format: 'publisher-edition/v1' as const,
    game: 'wonderhops' as const,
    editionId: wonderhopsPuzzleNumber(day),
    sourceDate: day,
    sourceUrl: 'https://wonderhop.io/',
    payload: parsed.data,
  }
}

/** Extracts the 4x7 dated puzzle from a validated Wonderhops edition, or returns null when seed-only. */
function extractCompleteEdition(edition: ReturnType<typeof validatePublisherEdition>) {
  const parsed = wonderhopsEdition.parse(edition.payload)
  if (!parsed.prompts) return null
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    seed: parsed.seed,
    modes: parsed.modes,
    prompts: parsed.prompts,
  }
}

/** Returns the requested dated Wonderhops sheet, or throws when unavailable or missing verified prompts. */
export async function wonderhopsForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Wonderhops date')

  let sawSeedOnly = false

  try {
    const localEdition = await readPublisherEdition('wonderhops', day)
    const complete = extractCompleteEdition(localEdition)
    if (complete) return complete
    sawSeedOnly = true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/wonderhops/' + day + '.json'
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => null)
  if (response?.ok) {
    const archiveEdition = validatePublisherEdition('wonderhops', day, await response.json())
    const complete = extractCompleteEdition(archiveEdition)
    if (complete) return complete
    sawSeedOnly = true
  }

  const stored = await readSupabaseWonderhops(day).catch(() => null)
  if (stored) {
    const complete = extractCompleteEdition(stored)
    if (complete) return complete
    sawSeedOnly = true
  }

  if (sawSeedOnly) {
    throw new Error('Wonderhops edition for this date is waiting on a verified publisher prompt source')
  }
  if (!response) throw new Error('Could not load Wonderhops edition')
  if (response.status === 404) throw new Error('Wonderhops edition for this date is not released yet')
  throw new Error('Could not load Wonderhops edition')
}

export type WonderhopsPuzzle = Awaited<ReturnType<typeof wonderhopsForDay>>
