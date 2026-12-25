/**
 * Loads the dated Wonderhops edition from the local archive, Supabase cache, or published snapshot archive.
 * Official editions remain unavailable until verified publisher prompts are supplied.
 */
import { validDay } from '@/lib/daily'
import { wonderhopsEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { supabaseAdmin } from '@/lib/supabase'
import { wonderhopsPuzzleNumber } from '@/lib/wonderhops'

const ARCHIVE_BASE = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/wonderhops/'
const ARCHIVE_ATTEMPTS = 3
const ARCHIVE_RETRY_DELAYS_MS = [150, 350]
const ARCHIVE_ATTEMPT_TIMEOUT_MS = 3500
const ARCHIVE_BUDGET_MS = 6000
const ARCHIVE_BODY_TOTAL_TIMEOUT_MS = 20000
const ARCHIVE_CANCEL_TIMEOUT_MS = 100
const SUPABASE_FALLBACK_TIMEOUT_MS = 2500

/** Typed error thrown when a valid Wonderhops date has no published edition with verified prompts yet. */
export class WonderhopsMissingEditionError extends Error {
  readonly kind = 'missing-edition' as const
  readonly day: string

  constructor(day: string, message = 'Wonderhops edition for this date is not released yet') {
    super(message)
    this.name = 'WonderhopsMissingEditionError'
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

/** Fetches and validates the archived Wonderhops edition within a bounded retry budget. */
async function fetchArchiveWonderhops(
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
      return { status: fetched.status, edition: validatePublisherEdition('wonderhops', day, fetched.raw) }
    } catch (error) {
      return {
        status: fetched.status,
        edition: null,
        validationError: error instanceof Error ? error : new Error('Invalid Wonderhop archive edition'),
      }
    }
  }

  return { status: lastStatus, edition: null }
}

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
  const raw = data.payload as { format?: string; sourceDate?: unknown }
  if (raw.format === 'publisher-edition/v1') {
    return validatePublisherEdition('wonderhops', day, raw)
  }
  if (typeof raw.sourceDate === 'string' && raw.sourceDate !== day) return null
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

  let fallbackComplete: ReturnType<typeof extractCompleteEdition> | null = null
  let fallbackSeedOnly = false
  const supabasePromise = withTimeout(
    readSupabaseWonderhops(day).catch(() => null),
    SUPABASE_FALLBACK_TIMEOUT_MS,
    null,
  ).then((stored) => {
    if (!stored) return null
    const complete = extractCompleteEdition(stored)
    if (complete) fallbackComplete = complete
    else fallbackSeedOnly = true
    return stored
  })

  const archive = await fetchArchiveWonderhops(day, () => fallbackComplete !== null)
  if (archive.edition) {
    const complete = extractCompleteEdition(archive.edition)
    if (complete) return complete
    sawSeedOnly = true
  }

  await supabasePromise
  if (fallbackComplete) return fallbackComplete
  if (fallbackSeedOnly) sawSeedOnly = true

  if (sawSeedOnly) {
    throw new WonderhopsMissingEditionError(
      day,
      'Wonderhops edition for this date is waiting on a verified publisher prompt source',
    )
  }
  if (archive.validationError) throw archive.validationError
  if (archive.status === 404) throw new WonderhopsMissingEditionError(day)
  throw new Error('Could not load Wonderhops edition')
}

export type WonderhopsPuzzle = Awaited<ReturnType<typeof wonderhopsForDay>>
