/** Loads the dated Noillirk (Crowdict) sheet and live leaderboard/stats from Crowdict. */

import { z } from 'zod'
import { validDay } from '@/lib/daily'
import { crowdictEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

const leaderboardSchema = z.object({
  date: z.string(),
  players: z.number().int().nonnegative(),
  closes: z.number().int().nonnegative(),
  scores: z.array(
    z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().positive()]),
  ),
})

const dailyStatsSchema = z.object({
  played: z.number().int().nonnegative(),
  crowd: z.number().int().nonnegative(),
  rare: z.number().int().nonnegative(),
  avg: z.number().nullable(),
})

export type CrowdictLeaderboard = z.infer<typeof leaderboardSchema>
export type CrowdictDailyStats = z.infer<typeof dailyStatsSchema>

/** Returns the requested dated Crowdict sheet, or throws when its snapshot is unavailable. */
export async function noillirkForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Noillirk date')
  const edition = await readPublisherEdition('crowdict', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/crowdict/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Noillirk edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Noillirk edition')
    return validatePublisherEdition('crowdict', day, await response.json())
  })
  const parsed = crowdictEdition.parse(edition.payload)
  if (parsed.prompts.every((p) => !p.board?.length && !p.top?.length)) {
    const res = await fetch(`https://crowdict.com/api/results/${day}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    if (res?.ok) {
      const raw = (await res.json().catch(() => null)) as {
        date?: unknown
        players?: unknown
        prompts?: unknown
      } | null
      const enriched =
        raw?.date === day ? crowdictEdition.safeParse({ players: raw.players, prompts: raw.prompts }) : null
      if (enriched?.success) {
        return {
          date: edition.sourceDate,
          editionId: edition.editionId,
          ...enriched.data,
        }
      }
    }
  }
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

/** Fetches Crowdict's live leaderboard [score, people, count] distribution for a day. */
export async function noillirkLeaderboard(day: string): Promise<CrowdictLeaderboard> {
  if (!validDay(day)) throw new Error('Invalid Noillirk date')
  const response = await fetch(`https://crowdict.com/api/leaderboard/${day}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`Could not load Noillirk leaderboard (HTTP ${response.status})`)
  return leaderboardSchema.parse(await response.json())
}

/** Fetches Crowdict's live daily player counts and average score for a day. */
export async function noillirkDailyStats(day: string): Promise<CrowdictDailyStats> {
  if (!validDay(day)) throw new Error('Invalid Noillirk date')
  const response = await fetch(`https://crowdict.com/api/daily-stats/${day}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`Could not load Noillirk daily stats (HTTP ${response.status})`)
  return dailyStatsSchema.parse(await response.json())
}

export type NoillirkPuzzle = Awaited<ReturnType<typeof noillirkForDay>>
