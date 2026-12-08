/** Loads the exact Statlas sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { statlasEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated Statlas sheet, or throws when unavailable. */
export async function statlasForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Statlas date')
  const edition = await readPublisherEdition('statlas', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/statlas/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Statlas edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Statlas edition')
    return validatePublisherEdition('statlas', day, await response.json())
  })
  const parsed = statlasEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type StatlasPuzzle = Awaited<ReturnType<typeof statlasForDay>>
