/** Loads the exact Worldle sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { validatePublisherEdition, worldleEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { worldleCountry, worldleShapeUrl } from '@/lib/worldle'

/** Returns the requested dated Worldle sheet or throws when its snapshot is unavailable. */
export async function worldleForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Worldle date')
  const edition = await readPublisherEdition('worldle', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/worldle/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Worldle edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Worldle edition')
    return validatePublisherEdition('worldle', day, await response.json())
  })
  const parsed = worldleEdition.parse(edition.payload)
  const country = worldleCountry(parsed.countryCode)
  if (!country) throw new Error(`Unknown Worldle country code: ${parsed.countryCode}`)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
    countryName: country.name,
    shapeUrl: worldleShapeUrl(country.code),
  }
}

export type WorldlePuzzle = Awaited<ReturnType<typeof worldleForDay>>
