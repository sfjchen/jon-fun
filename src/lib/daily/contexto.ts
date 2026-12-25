/**
 * Loads the dated Contexto top-500 sheet from the local archive, GitHub publisher-archive,
 * Supabase daily_game_content, or on-demand from api.contexto.me for playable Pacific days,
 * memoizes sheets per day, shares concurrent word lookups, and caches words past rank 500.
 */

import { z } from 'zod'
import { CONTEXTO_EPOCH, contextoEditionId, normalizeContextoGuess } from '@/lib/contexto'
import { firstDay, siteDay, validDay } from '@/lib/daily'
import { contextoEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { supabaseAdmin } from '@/lib/supabase'

const upstreamLookup = z.object({
  lemma: z.string().min(1),
  distance: z.number().int().nonnegative(),
  error: z.string().optional(),
})

const MAX_CACHED_DAYS = 60
const MAX_WORDS_PER_DAY = 5000
const LOOKUP_CONCURRENCY = 6

export type ContextoPuzzle = {
  date: string
  editionId: number
  words: string[]
}

type CachedWord = { lemma: string; distance: number }
const sheetCache = new Map<string, Promise<ContextoPuzzle>>()
const dayWordCache = new Map<string, Map<string, CachedWord>>()
const pendingWordCache = new Map<string, Promise<CachedWord>>()

/** Clears in-memory Contexto sheet and word caches (used by unit tests). */
export function clearContextoCache(): void {
  sheetCache.clear()
  dayWordCache.clear()
  pendingWordCache.clear()
}

/** Checks whether the Supabase service-role client is configured for persisting dated sheets. */
function hasSupabaseAdmin(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL)
}

/** Reads a validated Contexto edition from Supabase `daily_game_content` when configured. */
async function readSupabaseContexto(day: string) {
  if (!hasSupabaseAdmin()) return null
  const { data, error } = await supabaseAdmin
    .from('daily_game_content')
    .select('payload')
    .eq('game', 'contexto')
    .eq('source_day', day)
    .maybeSingle()
  if (error || !data?.payload) return null
  return validatePublisherEdition('contexto', day, data.payload)
}

/** Persists the first valid live-fetched Contexto edition in Supabase and reads back the retained copy. */
async function persistSupabaseContexto(day: string, edition: ReturnType<typeof validatePublisherEdition>) {
  if (!hasSupabaseAdmin()) return edition
  const { error } = await supabaseAdmin
    .from('daily_game_content')
    .upsert(
      { game: 'contexto', source_day: day, payload: edition },
      { onConflict: 'game,source_day', ignoreDuplicates: true },
    )
  if (error) return edition
  return (await readSupabaseContexto(day).catch(() => null)) ?? edition
}

/** Loads a Contexto edition from local disk, GitHub publisher-archive, Supabase, or api.contexto.me. */
async function loadEdition(day: string) {
  try {
    return await readPublisherEdition('contexto', day)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const archiveUrl = `https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/contexto/${day}.json`
  const archiveRes = await fetch(archiveUrl, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (archiveRes.ok) return validatePublisherEdition('contexto', day, await archiveRes.json())
  if (archiveRes.status !== 404) throw new Error('Could not load Contexto edition')

  if (day < CONTEXTO_EPOCH || day < firstDay('contexto') || day > siteDay()) {
    throw new Error('Contexto edition for this date is not released yet')
  }

  const stored = await readSupabaseContexto(day).catch(() => null)
  if (stored) return stored

  const editionId = contextoEditionId(day)
  const sourceUrl = `https://api.contexto.me/machado/en/top/${editionId}`
  const liveRes = await fetch(sourceUrl, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
  if (liveRes.status === 404) throw new Error('Contexto edition for this date is not released yet')
  if (!liveRes.ok) throw new Error('Could not load Contexto edition')
  const json = (await liveRes.json()) as { words?: unknown }
  const validated = validatePublisherEdition('contexto', day, {
    format: 'publisher-edition/v1',
    game: 'contexto',
    editionId,
    sourceDate: day,
    sourceUrl,
    payload: { words: json.words },
  })
  return persistSupabaseContexto(day, validated)
}

/** Loads and parses one day's sheet, without touching the memo cache directly. */
async function fetchSheet(day: string): Promise<ContextoPuzzle> {
  const edition = await loadEdition(day)
  const parsed = contextoEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: typeof edition.editionId === 'number' ? edition.editionId : contextoEditionId(edition.sourceDate),
    words: parsed.words,
  }
}

/** Returns the memoized dated Contexto top-500 sheet, dropping rejected loads so later tries can recover. */
export async function contextoForDay(day: string): Promise<ContextoPuzzle> {
  if (!validDay(day)) throw new Error('Invalid Contexto date')
  if (day < firstDay('contexto') || day > siteDay()) {
    throw new Error('Contexto edition for this date is not released yet')
  }
  const existing = sheetCache.get(day)
  if (existing) return existing

  const promise = fetchSheet(day).catch((error) => {
    sheetCache.delete(day)
    throw error
  })
  sheetCache.set(day, promise)
  if (sheetCache.size > MAX_CACHED_DAYS) {
    const oldest = sheetCache.keys().next().value
    if (oldest) sheetCache.delete(oldest)
  }
  return promise
}

/** Marks a word the publisher does not know, which the guess route answers with 404 and the publisher's message. */
export class UnknownContextoWord extends Error {}

/** Stores one resolved >500 word in the bounded per-day cache. */
function rememberWord(day: string, word: string, entry: CachedWord): void {
  let cache = dayWordCache.get(day)
  if (!cache) {
    cache = new Map()
    dayWordCache.set(day, cache)
    if (dayWordCache.size > MAX_CACHED_DAYS) {
      const oldestDay = dayWordCache.keys().next().value
      if (oldestDay) dayWordCache.delete(oldestDay)
    }
  }
  if (cache.size >= MAX_WORDS_PER_DAY) {
    const oldestWord = cache.keys().next().value
    if (oldestWord) cache.delete(oldestWord)
  }
  cache.set(word, entry)
  if (entry.lemma !== word) cache.set(entry.lemma, entry)
}

/**
 * Resolves a single Contexto guess: checks the memoized top-500 sheet first, then a per-day cache,
 * shares any in-flight request for the same word, and falls back to 1 upstream GET.
 */
export async function lookupContextoWord(
  day: string,
  rawWord: string,
): Promise<{ lemma: string; distance: number; fromSheet: boolean }> {
  const word = normalizeContextoGuess(rawWord)
  if (!word) throw new Error('Type just one word')
  const sheet = await contextoForDay(day)
  const idx = sheet.words.indexOf(word)
  if (idx >= 0) return { lemma: word, distance: idx, fromSheet: true }

  const hit = dayWordCache.get(day)?.get(word)
  if (hit) return { ...hit, fromSheet: false }

  const pendingKey = `${day}:${word}`
  let inflight = pendingWordCache.get(pendingKey)
  if (!inflight) {
    inflight = (async () => {
      const url = `https://api.contexto.me/machado/en/game/${sheet.editionId}/${encodeURIComponent(word)}`
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
      // The publisher answers a word it does not know with 404 and its own message, which the player shows as is.
      if (response.status === 404) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        throw new UnknownContextoWord(body.error ?? "I'm sorry, I don't know this word")
      }
      if (!response.ok) throw new Error(`Contexto word lookup failed (HTTP ${response.status})`)
      const json = (await response.json()) as { error?: string; lemma?: string; distance?: number }
      if (json.error) throw new UnknownContextoWord(json.error)
      const parsed = upstreamLookup.parse(json)
      const entry: CachedWord = { lemma: parsed.lemma, distance: parsed.distance }
      rememberWord(day, word, entry)
      return entry
    })().finally(() => {
      pendingWordCache.delete(pendingKey)
    })
    pendingWordCache.set(pendingKey, inflight)
  }

  return { ...(await inflight), fromSheet: false }
}

/**
 * Resolves a list of Contexto words using the memoized sheet and a bounded worker pool so long runs
 * verify without timing out or bursting upstream.
 */
export async function lookupContextoWords(
  day: string,
  rawWords: readonly string[],
  concurrency = LOOKUP_CONCURRENCY,
): Promise<Array<{ lemma: string; distance: number; fromSheet: boolean }>> {
  const results = new Array<{ lemma: string; distance: number; fromSheet: boolean }>(rawWords.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(Math.max(1, concurrency), rawWords.length) }, async () => {
    while (nextIndex < rawWords.length) {
      const i = nextIndex++
      results[i] = await lookupContextoWord(day, rawWords[i]!)
    }
  })
  await Promise.all(workers)
  return results
}
