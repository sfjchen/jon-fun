/** Loads the exact Perceptle sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { perceptleEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated Perceptle sheet, or throws when unavailable. */
export async function perceptleForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Perceptle date')
  const edition = await readPublisherEdition('perceptle', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/perceptle/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Perceptle edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Perceptle edition')
    return validatePublisherEdition('perceptle', day, await response.json())
  })
  const parsed = perceptleEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type PerceptlePuzzle = Awaited<ReturnType<typeof perceptleForDay>>
