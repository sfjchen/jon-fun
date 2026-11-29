/** Loads the exact Travle sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { travleEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { travleCountryName, travleMaxGuesses, travleMinGuesses, travleValidCodes } from '@/lib/travle'

/** Returns the requested dated Travle sheet or throws when its snapshot is unavailable. */
export async function travleForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Travle date')
  const edition = await readPublisherEdition('travle', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/travle/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Travle edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Travle edition')
    return validatePublisherEdition('travle', day, await response.json())
  })
  const parsed = travleEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
    startName: travleCountryName(parsed.start),
    targetName: travleCountryName(parsed.target),
    minGuesses: travleMinGuesses(parsed.distance),
    maxGuesses: travleMaxGuesses(parsed.distance),
    countries: travleValidCodes(parsed).map((code) => ({ code, name: travleCountryName(code) })),
  }
}

export type TravlePuzzle = Awaited<ReturnType<typeof travleForDay>>
