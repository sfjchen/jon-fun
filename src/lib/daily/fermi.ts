/** Loads the exact Fermi sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { fermiEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated sheet or throws when its snapshot is unavailable. */
export async function fermiForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Fermi date')
  const edition = await readPublisherEdition('fermi', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/fermi/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error('No Fermi edition is archived for this date')
    return validatePublisherEdition('fermi', day, await response.json())
  })
  return { date: edition.sourceDate, editionId: edition.editionId, ...fermiEdition.parse(edition.payload) }
}

export type FermiPuzzle = Awaited<ReturnType<typeof fermiForDay>>
