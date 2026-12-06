/** Loads the exact Minute Cryptic sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { minuteCrypticEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated Minute Cryptic sheet, or throws when unavailable. */
export async function minuteCrypticForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Minute Cryptic date')
  const edition = await readPublisherEdition('minute-cryptic', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/minute-cryptic/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Minute Cryptic edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Minute Cryptic edition')
    return validatePublisherEdition('minute-cryptic', day, await response.json())
  })
  const parsed = minuteCrypticEdition.parse(edition.payload)
  return {
    ...parsed,
    date: edition.sourceDate,
    editionId: edition.editionId,
  }
}

export type MinuteCrypticDailyPuzzle = Awaited<ReturnType<typeof minuteCrypticForDay>>
