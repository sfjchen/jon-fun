/** Loads the dated Noillirk (Crowdict) sheet (and archived board versions) and live leaderboard/stats from Crowdict. */

import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { validDay } from '@/lib/daily'
import {
  crowdictEdition,
  validatePublisherEdition,
  type CrowdictEdition,
  type CrowdictPrompt,
} from '@/lib/publisher-editions/formats'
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

const BOARD_VERSION_RE = /^[0-9a-f]{8,64}$/
const ARCHIVE_BASE = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/crowdict/'

/** Computes a deterministic version hash over each prompt's board, top-5 and once answers. */
export function crowdictBoardVersion(prompts: readonly CrowdictPrompt[]): string {
  const key = prompts.map((p) => ({
    id: p.id,
    board: p.board ?? null,
    top: p.top ?? null,
    once: p.once ?? null,
  }))
  return createHash('sha256').update(JSON.stringify(key)).digest('hex').slice(0, 12)
}

/** Reads a specific archived board version from local .publisher-editions or GitHub publisher-archive. */
async function readVersionedEdition(day: string, version: string) {
  const localPath = path.resolve(process.cwd(), '.publisher-editions', 'crowdict', `${day}.${version}.json`)
  try {
    const raw = JSON.parse(await readFile(localPath, 'utf8'))
    return validatePublisherEdition('crowdict', day, raw)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const url = `${ARCHIVE_BASE}${day}.${version}.json`
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (response.status === 404) throw new Error(`Noillirk board version ${version} for ${day} is not available`)
  if (!response.ok) throw new Error('Could not load Noillirk board version')
  return validatePublisherEdition('crowdict', day, await response.json())
}

/**
 * Fills a sheet captured with no boards from the publisher's next-day results. The board version is the hash of the
 * saved sheet, not of this fill, so an archived version replays the same way after the capture upgrades the day.
 */
async function withLiveResults(day: string, parsed: CrowdictEdition): Promise<CrowdictEdition> {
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
      if (enriched?.success) return enriched.data
    }
  }
  return parsed
}

/** Returns the requested dated Crowdict sheet (or a specific boardVersion), or throws when unavailable. */
export async function noillirkForDay(day: string, requestedVersion?: string) {
  if (!validDay(day)) throw new Error('Invalid Noillirk date')
  if (requestedVersion !== undefined && !BOARD_VERSION_RE.test(requestedVersion)) {
    throw new Error('Invalid Noillirk board version')
  }
  const edition = await readPublisherEdition('crowdict', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = `${ARCHIVE_BASE}${day}.json`
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Noillirk edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Noillirk edition')
    return validatePublisherEdition('crowdict', day, await response.json())
  })
  const parsed = crowdictEdition.parse(edition.payload)
  const boardVersion = crowdictBoardVersion(parsed.prompts)
  if (!requestedVersion || boardVersion === requestedVersion) {
    return {
      date: edition.sourceDate,
      editionId: edition.editionId,
      ...(await withLiveResults(day, parsed)),
      boardVersion,
    }
  }
  const versioned = await readVersionedEdition(day, requestedVersion)
  const versionedParsed = crowdictEdition.parse(versioned.payload)
  const versionedHash = crowdictBoardVersion(versionedParsed.prompts)
  if (versionedHash !== requestedVersion) {
    throw new Error(`Noillirk board version mismatch for ${day}`)
  }
  return {
    date: versioned.sourceDate,
    editionId: versioned.editionId,
    ...(await withLiveResults(day, versionedParsed)),
    boardVersion: versionedHash,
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
