/** Loads dated Chainle puzzles, marks the scoring each edition uses and judges guesses on the server. */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import {
  CHAINLE_ARCHIVE_SCORING,
  CHAINLE_SPACE_FROM,
  CHAINLE_SPACE_SCORING,
  chainleLinks,
  chainlePoints,
  chainleRelated,
  chainleSpacePoints,
  type ChainleRound,
  type ChainleSpace,
} from '@/lib/chainle-score'
import { shiftDay, validDay } from '@/lib/daily'
import { supabaseAdmin } from '@/lib/supabase'
import { validatePublisherEdition } from '@/lib/publisher-editions/formats'

const answer = z.object({ word: z.string(), points: z.number().int().min(0).max(1000) })
const edition = z.object({
  date: z.string(),
  pairs: z
    .array(
      z.object({
        anchors: z.array(z.string()).min(1).max(3),
        answers: z.array(answer).min(1),
        accepted: z.array(answer),
      }),
    )
    .length(5),
})
export type Edition = z.infer<typeof edition>
export type ChainlePuzzle = Omit<Edition, 'pairs'> & { pairs: ChainleRound[]; scoring?: typeof CHAINLE_SPACE_SCORING }

let archivedLinks: Promise<ReturnType<typeof chainleLinks>> | undefined
let space: Promise<ChainleSpace> | undefined

/** Reads one shipped archive snapshot without falling back to the publisher. */
async function readChainle(day: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(process.cwd(), 'data/chainle', day + '.json'), 'utf8'))
}

/** Pins the scoring evidence to the 99 shipped snapshots from August 20 through November 26, 2026. */
async function chainleArchiveLinks() {
  const days = Array.from({ length: 99 }, (_, i) => shiftDay('2026-08-20', i))
  const archive = await Promise.all(
    days.map(async (day) => {
      const snapshot = edition.parse(await readChainle(day))
      if (snapshot.date !== day) throw new Error('Wrong Chainle archive edition')
      return snapshot
    }),
  )
  return chainleLinks(archive)
}

/**
 * Returns the requested puzzle. An edition from `CHAINLE_SPACE_FROM` is marked for the original's scoring, an
 * earlier one keeps its published points, and archive-based scoring applies only to a sheet that selects it.
 */
export async function chainleForDay(day: string): Promise<ChainlePuzzle> {
  if (!validDay(day)) throw new Error('Invalid Chainle date')
  let raw: unknown
  try {
    raw = await readChainle(day)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    const response = await fetch('https://chainle.io/api/archive?date=' + day, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw new Error('Unavailable')
    raw = await response.json()
  }
  const wrapped =
    raw && typeof raw === 'object' && 'format' in raw && raw.format === 'publisher-edition/v1'
      ? validatePublisherEdition('chainle', day, raw)
      : undefined
  const parsed = edition.parse(wrapped?.payload ?? raw)
  if (parsed.date !== day) throw new Error('Wrong edition')
  if (!wrapped?.scoringVersion)
    return day >= CHAINLE_SPACE_FROM ? { ...parsed, scoring: CHAINLE_SPACE_SCORING } : parsed
  if (wrapped.scoringVersion !== CHAINLE_ARCHIVE_SCORING) throw new Error('Unknown Chainle scoring version')
  archivedLinks ??= chainleArchiveLinks().catch((error) => {
    archivedLinks = undefined
    throw error
  })
  const links = await archivedLinks
  return { ...parsed, pairs: parsed.pairs.map((round) => ({ ...round, related: chainleRelated(round, links) })) }
}

/**
 * Reads 1 word space file from the local checkout, or on Vercel from the private Supabase bucket `server-data`, which
 * keeps the 11 MB out of every deployment's function bundles. After rebuilding the space, upload both files there.
 */
async function spaceFile(name: string): Promise<Buffer> {
  try {
    return await readFile(path.join(process.cwd(), 'data/chainle-space', name))
  } catch {
    const { data, error } = await supabaseAdmin.storage.from('server-data').download(`chainle-space/${name}`)
    if (error || !data) throw new Error(`Chainle word space ${name} is unavailable`)
    return Buffer.from(await data.arrayBuffer())
  }
}

/**
 * Reads the original's word space, built by `scripts/build-chainle-space.mts`, once for the life of the server.
 */
export function chainleSpace(): Promise<ChainleSpace> {
  return (space ??= (async () => {
    const [lists, bytes] = await Promise.all([
      spaceFile('space.json').then((b) => b.toString('utf8')),
      spaceFile('vectors.bin'),
    ])
    const forms = z.record(z.string(), z.array(z.string()))
    const parsed = z
      .object({ guesses: z.array(z.string()), families: forms, kin: forms, variants: forms, unrelated: forms })
      .parse(JSON.parse(lists))
    if (bytes.length !== parsed.guesses.length * 300) throw new Error('Chainle word space is incomplete')
    return {
      rows: new Map(parsed.guesses.map((word, i) => [word, i])),
      vectors: new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length),
      families: new Map(Object.entries(parsed.families)),
      kin: new Map(Object.entries(parsed.kin)),
      variants: new Map(Object.entries(parsed.variants)),
      unrelated: new Map(Object.entries(parsed.unrelated)),
    }
  })().catch((error) => {
    space = undefined
    throw error
  }))
}

/**
 * Judges a day's guesses in round order: the points of each, or the reason the original would refuse the word.
 * Loads the word space only for an edition that uses it.
 */
export async function chainleJudge(day: string, moves: readonly string[]): Promise<(number | string)[]> {
  const puzzle = await chainleForDay(day)
  if (!puzzle.scoring) return moves.map((word, i) => chainlePoints(puzzle.pairs[i]!, word))
  const loaded = await chainleSpace()
  return moves.map((word, i) => chainleSpacePoints(loaded, puzzle.pairs[i]!, word))
}
