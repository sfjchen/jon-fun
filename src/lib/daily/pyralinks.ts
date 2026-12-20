/** Loads the exact Pyralinks sheet from the local archive, Supabase cache, or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { pyralinksEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { supabaseAdmin } from '@/lib/supabase'

const ARCHIVE_BASE = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/pyralinks/'
const ARCHIVE_ATTEMPTS = 3
const ARCHIVE_RETRY_DELAYS_MS = [150, 350]

/** Returns whether an archive HTTP status is transient and worth retrying on the same request. */
function isTransientArchiveStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/** Fetches and validates the archived Pyralinks edition, retrying transient network, timeout, and 5xx failures. */
async function fetchArchivePyralinks(day: string): Promise<{
  status: number | null
  edition: ReturnType<typeof validatePublisherEdition> | null
}> {
  const url = `${ARCHIVE_BASE}${day}.json`
  let lastStatus: number | null = null

  for (let attempt = 0; attempt < ARCHIVE_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, ARCHIVE_RETRY_DELAYS_MS[attempt - 1] ?? 350))
    }
    let response: Response
    let raw: unknown
    try {
      response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
      lastStatus = response.status
      if (!response.ok) {
        if (!isTransientArchiveStatus(response.status)) {
          return { status: response.status, edition: null }
        }
        continue
      }
      raw = await response.json()
    } catch {
      lastStatus = null
      continue
    }
    return { status: response.status, edition: validatePublisherEdition('pyralinks', day, raw) }
  }

  return { status: lastStatus, edition: null }
}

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

  try {
    const localEdition = await readPublisherEdition('pyralinks', day)
    const parsed = pyralinksEdition.parse(localEdition.payload)
    return {
      day: localEdition.sourceDate,
      editionId: localEdition.editionId,
      ...parsed,
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const archive = await fetchArchivePyralinks(day)
  if (archive.edition) {
    const parsed = pyralinksEdition.parse(archive.edition.payload)
    return {
      day: archive.edition.sourceDate,
      editionId: archive.edition.editionId,
      ...parsed,
    }
  }

  const stored = await readSupabasePyralinks(day).catch(() => null)
  if (stored) return stored

  if (archive.status === 404) throw new Error('Pyralinks edition for this date is not released yet')
  throw new Error('Could not load Pyralinks edition')
}

export type PyralinksSheet = Awaited<ReturnType<typeof pyralinksForDay>>
