/** Loads the exact Daily Roll sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { dailyRollEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated Daily Roll sheet, or throws when its snapshot is unavailable. */
export async function dailyRollForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Daily Roll date')
  const edition = await readPublisherEdition('daily-roll', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/daily-roll/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Daily Roll edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Daily Roll edition')
    return validatePublisherEdition('daily-roll', day, await response.json())
  })
  const parsed = dailyRollEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type DailyRollPuzzle = Awaited<ReturnType<typeof dailyRollForDay>>
