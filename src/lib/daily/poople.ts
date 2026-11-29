/** Loads the exact Poople sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { poopleEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated Poople sheet, or throws when unavailable. */
export async function poopleForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Poople date')
  const edition = await readPublisherEdition('poople', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/poople/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Poople edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Poople edition')
    return validatePublisherEdition('poople', day, await response.json())
  })
  const parsed = poopleEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type PooplePuzzle = Awaited<ReturnType<typeof poopleForDay>>
