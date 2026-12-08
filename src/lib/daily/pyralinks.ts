/** Loads the exact Pyralinks sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { pyralinksEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated Pyralinks sheet, or throws when unavailable. */
export async function pyralinksForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Pyralinks date')
  const edition = await readPublisherEdition('pyralinks', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/pyralinks/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Pyralinks edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Pyralinks edition')
    return validatePublisherEdition('pyralinks', day, await response.json())
  })
  const parsed = pyralinksEdition.parse(edition.payload)
  return {
    day: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type PyralinksSheet = Awaited<ReturnType<typeof pyralinksForDay>>
