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
const ARCHIVE_BODY_TOTAL_TIMEOUT_MS = 20000
const ARCHIVE_CANCEL_TIMEOUT_MS = 100
const SUPABASE_FALLBACK_TIMEOUT_MS = 2500

/** Typed error thrown when a valid Pyralinks date has no published edition yet. */
export class PyralinksMissingEditionError extends Error {
  readonly kind = 'missing-edition' as const
  readonly day: string

  constructor(day: string, message = 'Pyralinks edition for this date is not released yet') {
    super(message)
    this.name = 'PyralinksMissingEditionError'
    this.day = day
  }
}

/** Returns whether an archive HTTP status is transient and worth retrying on the same request. */
function isTransientArchiveStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/** Races a promise against a wall-clock timeout and always clears the timer. */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  promise.catch(() => {})
  if (timeoutMs <= 0) return Promise.resolve(fallback)
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), timeoutMs)
  })
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

/** Races an async step against a timeout and aborts the shared fetch controller if it expires. */
function raceAbortTimeout<T>(promise: Promise<T>, timeoutMs: number, controller: AbortController): Promise<T> {
  promise.catch(() => {})
  if (timeoutMs <= 0) {
    const err = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    controller.abort(err)
    return Promise.reject(err)
  }
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      controller.abort(err)
      reject(err)
    }, timeoutMs)
  })
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

/** Reads and parses a JSON response body with an idle-chunk timeout and a total transfer ceiling. */
async function readResponseJson(
  response: Response,
  controller: AbortController,
  idleTimeoutMs: number,
  bodyDeadline: number,
): Promise<unknown> {
  if (!response.body) {
    return raceAbortTimeout(response.json(), Math.min(idleTimeoutMs, bodyDeadline - Date.now()), controller)
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (true) {
      const stepTimeout = Math.min(idleTimeoutMs, bodyDeadline - Date.now())
      const result = await raceAbortTimeout(reader.read(), stepTimeout, controller)
      if (result.done) break
      if (result.value) {
        chunks.push(result.value)
        totalBytes += result.value.byteLength
      }
    }
  } catch (err) {
    controller.abort(err)
    await withTimeout(
      reader.cancel(err).catch(() => {}),
      ARCHIVE_CANCEL_TIMEOUT_MS,
      undefined,
    )
    throw err
  } finally {
    reader.releaseLock()
  }
  const merged = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return JSON.parse(new TextDecoder().decode(merged))
}

/** Fetches an archive URL and reads its JSON body with bounded header, idle-stream, and total timeouts. */
async function fetchArchiveJson(
  url: string,
  headerTimeoutMs: number,
  idleTimeoutMs: number,
): Promise<{ status: number; ok: boolean; raw?: unknown }> {
  const controller = new AbortController()
  const response = await raceAbortTimeout(
    fetch(url, { cache: 'no-store', signal: controller.signal }),
    headerTimeoutMs,
    controller,
  )
  if (!response.ok) {
    if (response.body) {
      await withTimeout(
        response.body.cancel().catch(() => {}),
        ARCHIVE_CANCEL_TIMEOUT_MS,
        undefined,
      )
    }
    return { status: response.status, ok: false }
  }
  const raw = await readResponseJson(response, controller, idleTimeoutMs, Date.now() + ARCHIVE_BODY_TOTAL_TIMEOUT_MS)
  return { status: response.status, ok: true, raw }
}

/** Fetches and validates the archived Pyralinks edition within a bounded retry budget. */
async function fetchArchivePyralinks(
  day: string,
  hasFallbackReady?: () => boolean,
): Promise<{
  status: number | null
  edition: ReturnType<typeof validatePublisherEdition> | null
  validationError?: Error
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
    let fetched: { status: number; ok: boolean; raw?: unknown }
    try {
      fetched = await fetchArchiveJson(url, attemptTimeout, attemptTimeout)
    } catch {
      lastStatus = null
      if (Date.now() - startedAt >= attemptTimeout && hasFallbackReady?.()) break
      continue
    }
    lastStatus = fetched.status
    if (!fetched.ok) {
      if (!isTransientArchiveStatus(fetched.status)) {
        return { status: fetched.status, edition: null }
      }
      continue
    }
    try {
      return { status: fetched.status, edition: validatePublisherEdition('pyralinks', day, fetched.raw) }
    } catch (error) {
      return {
        status: fetched.status,
        edition: null,
        validationError: error instanceof Error ? error : new Error('Invalid Pyralinks archive edition'),
      }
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
  const raw = data.payload as { format?: string; sourceDate?: unknown }
  if (raw.format === 'publisher-edition/v1') {
    const edition = validatePublisherEdition('pyralinks', day, raw)
    return {
      day: edition.sourceDate,
      editionId: edition.editionId,
      ...pyralinksEdition.parse(edition.payload),
    }
  }
  if (typeof raw.sourceDate === 'string' && raw.sourceDate !== day) return null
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
  const supabasePromise = withTimeout(
    readSupabasePyralinks(day).catch(() => null),
    SUPABASE_FALLBACK_TIMEOUT_MS,
    null,
  ).then((stored) => {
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

  if (archive.validationError) throw archive.validationError
  if (archive.status === 404) throw new PyralinksMissingEditionError(day)
  throw new Error('Could not load Pyralinks edition')
}

export type PyralinksSheet = Awaited<ReturnType<typeof pyralinksForDay>>
