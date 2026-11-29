/** Loads the exact Who’s More Famous? sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { famousEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

/** Returns the requested dated sheet with resolved image URLs, or throws when its snapshot is unavailable. */
export async function famousForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Who’s More Famous? date')
  const edition = await readPublisherEdition('famous', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/famous/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) throw new Error('Who’s More Famous? edition for this date is not released yet')
    if (!response.ok) throw new Error('Could not load Who’s More Famous? edition')
    return validatePublisherEdition('famous', day, await response.json())
  })
  const parsed = famousEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
    chain: parsed.chain.map((topic) => ({
      ...topic,
      image: { ...topic.image, src: new URL(topic.image.src, edition.sourceUrl).toString() },
    })),
  }
}

export type FamousPuzzle = Awaited<ReturnType<typeof famousForDay>>
