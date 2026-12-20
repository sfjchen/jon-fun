/** Loads the exact Pyralinks sheet from the local archive, Supabase cache, or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { pyralinksEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { supabaseAdmin } from '@/lib/supabase'

const ARCHIVE_BASE = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/pyralinks/'
const ARCHIVE_ATTEMPTS = 3
const ARCHIVE_RETRY_DELAYS_MS = [150, 350]
const ARCHIVE_ATTEMPT_TIMEOUT_MS = 3500
const ARCHIVE_BUDGET_MS = 6000

/** Returns whether an archive HTTP status is transient and worth retrying on the same request. */
function isTransientArchiveStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/** Fetches an archive URL with a strict wall-clock timeout even if the underlying fetch ignores AbortSignal. */
async function fetchArchiveResponse(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | null = null
  const fetchPromise = fetch(url, { cache: 'no-store', signal: controller.signal })
  fetchPromise.catch(() => {})
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      controller.abort(err)
      reject(err)
    }, timeoutMs)
  })
  try {
    return await Promise.race([fetchPromise, timeoutPromise])
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

/** Fetches and validates the archived Pyralinks edition within a bounded retry budget. */
async function fetchArchivePyralinks(
  day: string,
  hasFallbackReady?: () => boolean,
): Promise<{
  status: number | null
  edition: ReturnType<typeof validatePublisherEdition> | null
}> {
  const url = `${ARCHIVE_BASE}${day}.json`
  const deadline = Date.now() + ARCHIVE_BUDGET_MS
  let lastStatus: number | null = null

  for (let attempt = 0; attempt < ARCHIVE_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      if (hasFallbackReady?.()) break
      const delay = ARCHIVE_RETRY_DELAYS_MS[attempt - 1] ?? 350
      const remainingBeforeDelay = deadline - Date.now()
      if (remainingBeforeDelay <= delay) break
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    const attemptTimeout = Math.min(ARCHIVE_ATTEMPT_TIMEOUT_MS, remaining)
    const startedAt = Date.now()
    let response: Response
    try {
      response = await fetchArchiveResponse(url, attemptTimeout)
      lastStatus = response.status
      if (!response.ok) {
        if (!isTransientArchiveStatus(response.status)) {
          return { status: response.status, edition: null }
        }
        continue
      }
      const raw: unknown = await response.json()
      return { status: response.status, edition: validatePublisherEdition('pyralinks', day, raw) }
    } catch {
      lastStatus = null
      if (Date.now() - startedAt >= attemptTimeout && hasFallbackReady?.()) break
      continue
    }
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

  let fallbackReady = false
  const supabasePromise = readSupabasePyralinks(day)
    .catch(() => null)
    .then((stored) => {
      if (stored) fallbackReady = true
      return stored
    })

  const archive = await fetchArchivePyralinks(day, () => fallbackReady)
  if (archive.edition) {
    const parsed = pyralinksEdition.parse(archive.edition.payload)
    return {
      day: archive.edition.sourceDate,
      editionId: archive.edition.editionId,
      ...parsed,
    }
  }

  const stored = await supabasePromise
  if (stored) return stored

  if (archive.status === 404) throw new Error('Pyralinks edition for this date is not released yet')
  throw new Error('Could not load Pyralinks edition')
}

export type PyralinksSheet = Awaited<ReturnType<typeof pyralinksForDay>>
