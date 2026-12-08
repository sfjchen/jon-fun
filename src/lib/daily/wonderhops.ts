/**
 * Loads the dated Wonderhops edition from the local or published snapshot archive.
 */
import { validDay } from '@/lib/daily'
import { wonderhopsEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import { wonderhopsPuzzleNumber } from '@/lib/wonderhops'

/** Returns the requested dated Wonderhops sheet, falling back to deterministic seed if not yet archived. */
export async function wonderhopsForDay(day: string) {
  if (!validDay(day)) throw new Error('Invalid Wonderhops date')
  const edition = await readPublisherEdition('wonderhops', day).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/wonderhops/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => null)
    if (response && response.ok) {
      return validatePublisherEdition('wonderhops', day, await response.json())
    }
    return {
      format: 'publisher-edition/v1' as const,
      game: 'wonderhops' as const,
      editionId: wonderhopsPuzzleNumber(day),
      sourceDate: day,
      sourceUrl: 'https://wonderhop.io/en/oldest-or-newest-game',
      payload: { seed: day, modes: ['sky', 'abyss', 'past', 'future'] as const },
    }
  })
  const parsed = wonderhopsEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type WonderhopsPuzzle = Awaited<ReturnType<typeof wonderhopsForDay>>
