/** Loads dated Chainle puzzles and prepares any versioned partial-credit word lists. */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { CHAINLE_ARCHIVE_SCORING, chainleLinks, chainleRelated, type ChainleRound } from '@/lib/chainle-score'
import { shiftDay, validDay } from '@/lib/daily'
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
export type ChainlePuzzle = Omit<Edition, 'pairs'> & { pairs: ChainleRound[] }

let archivedLinks: Promise<ReturnType<typeof chainleLinks>> | undefined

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

/** Returns the requested puzzle and uses archive-based scoring only when its edition selects that version. */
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
  if (!wrapped?.scoringVersion) return parsed
  if (wrapped.scoringVersion !== CHAINLE_ARCHIVE_SCORING) throw new Error('Unknown Chainle scoring version')
  archivedLinks ??= chainleArchiveLinks().catch((error) => {
    archivedLinks = undefined
    throw error
  })
  const links = await archivedLinks
  return { ...parsed, pairs: parsed.pairs.map((round) => ({ ...round, related: chainleRelated(round, links) })) }
}
