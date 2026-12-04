/**
 * Loads the dated Contexto top-500 sheet from the local or published snapshot archive,
 * and caches per-day lookups for words ranked past 500 from api.contexto.me.
 */

import { z } from 'zod'
import { contextoEditionId, normalizeContextoGuess } from '@/lib/contexto'
import { validDay } from '@/lib/daily'
import { contextoEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

const upstreamLookup = z.object({
  lemma: z.string().min(1),
  distance: z.number().int().nonnegative(),
  error: z.string().optional(),
})

type CachedWord = { lemma: string; distance: number }
const dayWordCache = new Map<string, Map<string, CachedWord>>()

/** Returns the requested dated Contexto top-500 sheet, or throws when unavailable. */
export async function contextoForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Contexto date')
  const edition = await readPublisherEdition('contexto', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/contexto/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Contexto edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Contexto edition')
    return validatePublisherEdition('contexto', day, await response.json())
  })
  const parsed = contextoEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: typeof edition.editionId === 'number' ? edition.editionId : contextoEditionId(edition.sourceDate),
    ...parsed,
  }
}

/** Marks a word the publisher does not know, which the guess route answers with 404 and the publisher's message. */
export class UnknownContextoWord extends Error {}

/**
 * Resolves a single Contexto guess: checks the archived top-500 words first, then a per-day cache,
 * and falls back to 1 upstream GET to api.contexto.me/machado/en/game/<id>/<word>.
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

  let cache = dayWordCache.get(day)
  if (!cache) {
    cache = new Map()
    dayWordCache.set(day, cache)
  }
  const hit = cache.get(word)
  if (hit) return { ...hit, fromSheet: false }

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
  cache.set(word, entry)
  cache.set(parsed.lemma, entry)
  return { ...entry, fromSheet: false }
}

export type ContextoPuzzle = Awaited<ReturnType<typeof contextoForDay>>
