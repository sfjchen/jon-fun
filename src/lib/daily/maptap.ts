/** Loads the exact MapTap sheet from the local or published snapshot archive, and the outlines its floors need. */

import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { validDay } from '@/lib/daily'
import { maptapOrderedCities, type MapTapCity, type MapTapGuess } from '@/lib/maptap'
import { maptapFloor, type MapTapRegions } from '@/lib/maptap-floor'
import { maptapEdition, validatePublisherEdition, type MapTapEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated MapTap sheet with rounds ordered by `readOrder` and resolved image URLs. */
export async function maptapForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid MapTap date')
  const edition = await readPublisherEdition('maptap', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/maptap/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('MapTap edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load MapTap edition')
    return validatePublisherEdition('maptap', day, await response.json())
  })
  const parsed = maptapEdition.parse(edition.payload)
  const origin = new URL(edition.sourceUrl).origin + '/'
  const cities = maptapOrderedCities(parsed).map((city) => ({
    ...city,
    showTriviaPicture:
      typeof city.showTriviaPicture === 'string' && city.showTriviaPicture
        ? new URL(city.showTriviaPicture, origin).toString()
        : undefined,
  }))
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
    cities,
  }
}

export type MapTapPuzzle = Awaited<ReturnType<typeof maptapForDay>>

let regions: Promise<MapTapRegions> | undefined

/**
 * Returns the taps with the floor each one earns against its round's target, read from the publisher's country and
 * state outlines. A floor a browser sent is replaced, so only the server decides it.
 */
export async function maptapWithFloors(
  sheet: { cities: readonly MapTapCity[]; scoring?: MapTapEdition['scoring'] },
  taps: readonly MapTapGuess[],
) {
  regions ??= readFile(path.join(process.cwd(), 'data/maptap/regions.json'), 'utf8').then(
    (raw) => JSON.parse(raw) as MapTapRegions,
  )
  const loaded = await regions.catch((error) => {
    regions = undefined
    throw error
  })
  return taps.map((tap, i) => ({
    lat: tap.lat,
    lng: tap.lng,
    floor: maptapFloor(tap, sheet.cities[i]!, loaded, sheet.scoring?.roundScoring),
  }))
}
