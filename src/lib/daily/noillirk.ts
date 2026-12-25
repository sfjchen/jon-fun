/** Loads the dated Noillirk (Crowdict) sheet (and archived board versions) and live leaderboard/stats from Crowdict. */

import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { validDay } from '@/lib/daily'
import {
  NOILLIRK_ROUNDS,
  noillirkPromptCoverage,
  noillirkPromptScoreSpec,
  normalizeNoillirkAnswer,
} from '@/lib/noillirk'
import {
  crowdictEdition,
  validatePublisherEdition,
  type CrowdictEdition,
  type CrowdictPrompt,
} from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { supabaseAdmin } from '@/lib/supabase'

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

/** Computes a deterministic version hash over each prompt's score-affecting board, top-5, once, and accepted answers. */
export function crowdictBoardVersion(prompts: readonly CrowdictPrompt[]): string {
  const key = prompts.map((p) => noillirkPromptScoreSpec(p))
  return createHash('sha256').update(JSON.stringify(key)).digest('hex').slice(0, 12)
}

/** Strips added `accepted` lists from prompts so pre-enrichment boardVersion hashes can be matched cleanly. */
function withoutAcceptedAnswers(parsed: CrowdictEdition): CrowdictEdition {
  return {
    ...parsed,
    prompts: parsed.prompts.map((p) => {
      const copy = { ...(p as Record<string, unknown>) }
      delete copy.accepted
      delete copy.acceptedComplete
      return copy as CrowdictPrompt
    }),
  }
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

/** Tells whether every prompt in a sheet lacks captured boards and top-5 entries. */
function isPromptOnlyEdition(parsed: CrowdictEdition): boolean {
  return parsed.prompts.every((p) => !p.board?.length && !p.top?.length)
}

/** Tells whether every one of the 10 prompts contains at least one scorable answer. */
function hasAllScorableRounds(parsed: CrowdictEdition): boolean {
  return (
    parsed.prompts.length === NOILLIRK_ROUNDS && parsed.prompts.every((p) => noillirkPromptCoverage(p).totalEntries > 0)
  )
}

/** Extracts string entries from an optional `accepted` list on a Crowdict prompt. */
function acceptedStrings(prompt: CrowdictPrompt): string[] {
  const raw = (prompt as { accepted?: unknown }).accepted
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : []
}

/** Tells whether a prompt explicitly declares complete off-board accepted-answer coverage. */
function isAcceptedComplete(prompt: CrowdictPrompt): boolean {
  return (prompt as { acceptedComplete?: unknown }).acceptedComplete === true
}

/**
 * Enriches a sheet from Crowdict's next-day /api/results/<date> endpoint.
 * Fills empty prompt-only sheets in full, upgrades partial/top-5 boards when a fuller results board is available,
 * and attaches confirmed off-board `once` and `accepted` entries onto captured boards.
 */
async function withLiveResults(day: string, parsed: CrowdictEdition): Promise<CrowdictEdition> {
  const promptOnly = isPromptOnlyEdition(parsed)
  const needsEnrichment = parsed.prompts.some(
    (p) =>
      p.once === undefined ||
      !isAcceptedComplete(p) ||
      (!p.board?.length && Boolean(p.top?.length) && (typeof p.distinct !== 'number' || p.distinct > p.top!.length)),
  )
  if (!promptOnly && !needsEnrichment) return parsed

  const res = await fetch(`https://crowdict.com/api/results/${day}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  }).catch(() => null)
  if (!res?.ok) return parsed

  const raw = (await res.json().catch(() => null)) as {
    date?: unknown
    players?: unknown
    prompts?: unknown
  } | null
  const enriched = raw?.date === day ? crowdictEdition.safeParse({ players: raw.players, prompts: raw.prompts }) : null
  if (!enriched?.success) return parsed

  const byId = new Map(enriched.data.prompts.map((p) => [p.id, p]))
  let changed = false
  const prompts = parsed.prompts.map((p) => {
    const match = byId.get(p.id)
    if (!match) return p
    const existingBoard = p.board ?? []
    const existingBoardRanked = existingBoard.filter((entry) => entry.band > 0).length
    const existingRanked = existingBoard.length > 0 ? existingBoardRanked : (p.top?.length ?? 0)
    const matchBoard = match.board ?? []
    const matchBoardRanked = matchBoard.filter((entry) => entry.band > 0).length
    const needsBoardData = !p.board?.length && !p.top?.length
    const upgradesBoard =
      matchBoard.length > 0 &&
      (existingBoard.length === 0
        ? matchBoardRanked > (p.top?.length ?? 0) ||
          matchBoard.length > (p.top?.length ?? 0) ||
          matchBoard.some((entry) => entry.band === 1)
        : matchBoardRanked > existingRanked ||
          (matchBoardRanked >= existingRanked && matchBoard.length > existingBoard.length))
    const attachBoard = (needsBoardData || upgradesBoard) && Boolean(match.board?.length)
    const attachTop = needsBoardData && !attachBoard && Boolean(match.top?.length)
    const attachCrowd = attachBoard && Boolean(match.crowd?.length)
    const attachOthers = attachBoard && match.others !== undefined
    const rawMatchAccepted = (match as { accepted?: unknown }).accepted
    const matchAccepted = acceptedStrings(match)
    const existingAccepted = acceptedStrings(p)
    const matchComplete = isAcceptedComplete(match)
    const existingComplete = isAcceptedComplete(p)
    const attachOnce = (p.once === undefined || p.once === null) && typeof match.once === 'string'
    const hasNewAccepted = matchAccepted.some((item) => !existingAccepted.includes(item))
    const attachEmptyAccepted =
      !existingComplete &&
      matchComplete &&
      Array.isArray(rawMatchAccepted) &&
      !Array.isArray((p as { accepted?: unknown }).accepted)
    const attachAccepted = (hasNewAccepted && !existingComplete) || attachEmptyAccepted
    const attachComplete = !existingComplete && matchComplete
    const attachCategory = p.category === undefined && match.category !== undefined
    const attachDifficulty = p.difficulty === undefined && match.difficulty !== undefined
    const attachAnswered = p.answered === undefined && match.answered !== undefined
    const attachDistinct = p.distinct === undefined && match.distinct !== undefined
    if (
      !attachBoard &&
      !attachTop &&
      !attachOnce &&
      !attachAccepted &&
      !attachComplete &&
      !attachCategory &&
      !attachDifficulty &&
      !attachAnswered &&
      !attachDistinct
    ) {
      return p
    }
    const mergedAccepted =
      existingAccepted.length === 0
        ? matchAccepted
        : [...existingAccepted, ...matchAccepted.filter((item) => !existingAccepted.includes(item))]
    let mergedBoard: CrowdictPrompt['board'] | undefined
    if (attachBoard && match.board?.length) {
      if (existingBoard.length === 0) {
        mergedBoard = match.board
      } else {
        const seenNorm = new Set(match.board.map((entry) => normalizeNoillirkAnswer(entry.canonical)).filter(Boolean))
        const usedAids = new Set(match.board.map((entry) => entry.aid))
        let nextAid = match.board.reduce((max, entry) => Math.max(max, entry.aid), -1) + 1
        const preservedOffBoard: NonNullable<CrowdictPrompt['board']> = []
        for (const entry of existingBoard) {
          if (entry.band !== 0) continue
          const norm = normalizeNoillirkAnswer(entry.canonical)
          if (!norm || seenNorm.has(norm)) continue
          seenNorm.add(norm)
          let aid = entry.aid
          if (usedAids.has(aid)) {
            while (usedAids.has(nextAid)) nextAid++
            aid = nextAid++
          }
          usedAids.add(aid)
          preservedOffBoard.push({ ...entry, aid })
        }
        mergedBoard = preservedOffBoard.length > 0 ? [...match.board, ...preservedOffBoard] : match.board
      }
    }
    changed = true
    return {
      ...p,
      ...(mergedBoard ? { board: mergedBoard } : {}),
      ...(attachCrowd ? { crowd: match.crowd } : {}),
      ...(attachOthers ? { others: match.others } : {}),
      ...(attachTop ? { top: match.top } : {}),
      ...(attachOnce ? { once: match.once } : {}),
      ...(attachAccepted ? { accepted: mergedAccepted } : {}),
      ...(attachComplete ? { acceptedComplete: true } : {}),
      ...(attachCategory ? { category: match.category } : {}),
      ...(attachDifficulty ? { difficulty: match.difficulty } : {}),
      ...(attachAnswered ? { answered: match.answered } : {}),
      ...(attachDistinct ? { distinct: match.distinct } : {}),
    }
  })
  if (!changed) return parsed
  return {
    ...parsed,
    ...(parsed.players === undefined && enriched.data.players !== undefined ? { players: enriched.data.players } : {}),
    prompts,
  }
}

const MAX_ISSUED_VERSIONS = 128

interface NoillirkVersionRecord {
  date: string
  editionId: string | number
  boardVersion: string
  players?: number | undefined
  prompts: CrowdictPrompt[]
}

const issuedVersions = new Map<string, NoillirkVersionRecord>()

/** Clears the in-memory issued boardVersion cache (used by tests to simulate a cold process). */
export function clearNoillirkVersionCache(): void {
  issuedVersions.clear()
}

/** Checks whether the Supabase service-role client is configured for server-side version snapshots. */
function hasSupabaseAdmin(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL)
}

/** Caches an issued boardVersion snapshot in memory so subsequent versioned lookups stay invariant. */
function rememberIssuedVersion(snapshot: NoillirkVersionRecord): void {
  if (crowdictBoardVersion(snapshot.prompts) !== snapshot.boardVersion) return
  const key = `${snapshot.date}:${snapshot.boardVersion}`
  issuedVersions.delete(key)
  issuedVersions.set(key, snapshot)
  if (issuedVersions.size > MAX_ISSUED_VERSIONS) {
    const oldest = issuedVersions.keys().next().value
    if (oldest) issuedVersions.delete(oldest)
  }
}

/** Reads an issued boardVersion snapshot from Supabase `daily_game_content` when configured. */
async function readSupabaseVersion(
  day: string,
  version: string,
  throwOnError = false,
): Promise<NoillirkVersionRecord | null> {
  if (!hasSupabaseAdmin()) return null
  try {
    const { data, error } = await supabaseAdmin
      .from('daily_game_content')
      .select('payload')
      .eq('game', `noillirk-v:${version}`)
      .eq('source_day', day)
      .maybeSingle()
    if (error) {
      if (throwOnError) throw new Error(`Could not read Noillirk board version ${version} for ${day}`)
      return null
    }
    if (!data?.payload || typeof data.payload !== 'object') return null
    const raw = data.payload as { date?: unknown; editionId?: unknown; boardVersion?: unknown }
    if (
      raw.date !== day ||
      (typeof raw.editionId !== 'number' && typeof raw.editionId !== 'string') ||
      raw.boardVersion !== version
    )
      return null
    const parsed = crowdictEdition.safeParse(raw)
    if (!parsed.success || crowdictBoardVersion(parsed.data.prompts) !== version) return null
    return {
      date: day,
      editionId: raw.editionId,
      ...parsed.data,
      boardVersion: version,
    }
  } catch (error) {
    if (throwOnError) throw error
    return null
  }
}

/** Persists the first issued snapshot for a (day, boardVersion) pair in Supabase when configured and confirms it. */
async function persistIssuedVersion(snapshot: NoillirkVersionRecord): Promise<NoillirkVersionRecord> {
  if (!hasSupabaseAdmin()) return snapshot
  const { error } = await supabaseAdmin.from('daily_game_content').upsert(
    {
      game: `noillirk-v:${snapshot.boardVersion}`,
      source_day: snapshot.date,
      payload: snapshot,
    },
    { onConflict: 'game,source_day', ignoreDuplicates: true },
  )
  if (error) {
    throw new Error(`Could not save Noillirk board version ${snapshot.boardVersion} for ${snapshot.date}`)
  }
  const retained = await readSupabaseVersion(snapshot.date, snapshot.boardVersion, true)
  if (!retained) {
    throw new Error(`Could not confirm Noillirk board version ${snapshot.boardVersion} for ${snapshot.date}`)
  }
  return retained
}

/** Returns the requested dated Crowdict sheet (or a specific boardVersion), or throws when unavailable. */
export async function noillirkForDay(day: string, requestedVersion?: string) {
  if (!validDay(day)) throw new Error('Invalid Noillirk date')
  if (requestedVersion !== undefined && !BOARD_VERSION_RE.test(requestedVersion)) {
    throw new Error('Invalid Noillirk board version')
  }

  if (requestedVersion !== undefined) {
    const cached = issuedVersions.get(`${day}:${requestedVersion}`)
    if (cached && crowdictBoardVersion(cached.prompts) === requestedVersion) {
      return cached
    }
    const stored = await readSupabaseVersion(day, requestedVersion)
    if (stored) {
      rememberIssuedVersion(stored)
      return stored
    }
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
  const rawVersion = crowdictBoardVersion(parsed.prompts)
  const promptOnly = isPromptOnlyEdition(parsed)

  if (!requestedVersion) {
    const filled = await withLiveResults(day, parsed)
    if (!hasAllScorableRounds(filled)) {
      throw new Error(`Noillirk scoring data for ${day} is temporarily unavailable`)
    }
    const boardVersion = crowdictBoardVersion(filled.prompts)
    const snapshot: NoillirkVersionRecord = {
      date: edition.sourceDate,
      editionId: edition.editionId,
      ...filled,
      boardVersion,
    }
    try {
      const persisted = await persistIssuedVersion(snapshot)
      rememberIssuedVersion(persisted)
      return persisted
    } catch (error) {
      // Editions whose exact scoring board is already archived remain replayable without Supabase persistence.
      const hasArchivedBoard =
        (!promptOnly && boardVersion === rawVersion) ||
        Boolean(
          await readVersionedEdition(day, boardVersion)
            .then((v) => crowdictBoardVersion(crowdictEdition.parse(v.payload).prompts) === boardVersion)
            .catch(() => false),
        )
      if (hasArchivedBoard) {
        rememberIssuedVersion(snapshot)
        return snapshot
      }
      if (!promptOnly && hasAllScorableRounds(parsed)) {
        const archivedFallback: NoillirkVersionRecord = {
          date: edition.sourceDate,
          editionId: edition.editionId,
          ...parsed,
          boardVersion: rawVersion,
        }
        rememberIssuedVersion(archivedFallback)
        return archivedFallback
      }
      throw error
    }
  }

  if (requestedVersion === rawVersion) {
    const snapshot: NoillirkVersionRecord = {
      date: edition.sourceDate,
      editionId: edition.editionId,
      ...parsed,
      boardVersion: rawVersion,
    }
    rememberIssuedVersion(snapshot)
    return snapshot
  }

  try {
    const versioned = await readVersionedEdition(day, requestedVersion)
    const versionedParsed = crowdictEdition.parse(versioned.payload)
    const versionedHash = crowdictBoardVersion(versionedParsed.prompts)
    if (versionedHash !== requestedVersion) {
      throw new Error(`Noillirk board version mismatch for ${day}`)
    }
    const snapshot: NoillirkVersionRecord = {
      date: versioned.sourceDate,
      editionId: versioned.editionId,
      ...versionedParsed,
      boardVersion: versionedHash,
    }
    rememberIssuedVersion(snapshot)
    return snapshot
  } catch (error) {
    if (error instanceof Error && error.message.includes('not available')) {
      if (!promptOnly) {
        const stripped = withoutAcceptedAnswers(parsed)
        if (crowdictBoardVersion(stripped.prompts) === requestedVersion) {
          const snapshot: NoillirkVersionRecord = {
            date: edition.sourceDate,
            editionId: edition.editionId,
            ...stripped,
            boardVersion: requestedVersion,
          }
          rememberIssuedVersion(snapshot)
          return snapshot
        }
      }
      const filled = await withLiveResults(day, parsed)
      const filledVersion = crowdictBoardVersion(filled.prompts)
      if (filledVersion === requestedVersion) {
        const snapshot: NoillirkVersionRecord = {
          date: edition.sourceDate,
          editionId: edition.editionId,
          ...filled,
          boardVersion: filledVersion,
        }
        rememberIssuedVersion(snapshot)
        return snapshot
      }
      if (!promptOnly) {
        const filledStripped = withoutAcceptedAnswers(filled)
        if (crowdictBoardVersion(filledStripped.prompts) === requestedVersion) {
          const snapshot: NoillirkVersionRecord = {
            date: edition.sourceDate,
            editionId: edition.editionId,
            ...filledStripped,
            boardVersion: requestedVersion,
          }
          rememberIssuedVersion(snapshot)
          return snapshot
        }
      }
    }
    throw error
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
