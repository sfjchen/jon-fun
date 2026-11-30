/** Loads the exact Plain sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { parsePlainRound } from '@/lib/plain'
import { plainEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated Plain sheet with parsed round targets, or throws when unavailable. */
export async function plainForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Plain date')
  const edition = await readPublisherEdition('plain', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/plain/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Plain edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Plain edition')
    return validatePublisherEdition('plain', day, await response.json())
  })
  const parsed = plainEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
    parsedRounds: parsed.rounds.map((r, i) => parsePlainRound(r, i, edition.sourceDate)),
  }
}

export type PlainPuzzle = Awaited<ReturnType<typeof plainForDay>>
