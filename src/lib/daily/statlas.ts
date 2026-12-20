/** Loads the exact Statlas sheet from the local or published snapshot archive. */

import { validDay } from '@/lib/daily'
import { statlasEdition, validatePublisherEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'

const ARCHIVE_TIMEOUT_MS = 10000
const ARCHIVE_RETRY_DELAY_MS = 250

export type StatlasLoadOptions = {
  fetchImpl?: typeof fetch
  readLocal?: typeof readPublisherEdition
  retryDelayMs?: number
  timeoutMs?: number
}

/** Reports whether an HTTP failure from the archive endpoint is transient and worth one retry. */
function isTransientArchiveStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

/** Sentinel error for non-transient HTTP failures that should not be retried. */
class PermanentArchiveError extends Error {}

/** Fetches the archived Statlas sheet once, retrying at most once after a transient timeout or 5xx/429 failure. */
async function fetchStatlasArchive(
  day: string,
  {
    fetchImpl = fetch,
    retryDelayMs = ARCHIVE_RETRY_DELAY_MS,
    timeoutMs = ARCHIVE_TIMEOUT_MS,
  }: Pick<StatlasLoadOptions, 'fetchImpl' | 'retryDelayMs' | 'timeoutMs'> = {},
) {
  const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/statlas/' + day + '.json'
  let raw: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
      if (response.status === 404) {
        throw new PermanentArchiveError('Statlas edition for this date is not released yet')
      }
      if (!response.ok) {
        const message = 'Could not load Statlas edition'
        if (attempt === 0 && isTransientArchiveStatus(response.status)) throw new Error(message)
        throw new PermanentArchiveError(message)
      }
      raw = await response.json()
      break
    } catch (error) {
      if (error instanceof PermanentArchiveError || attempt > 0) {
        if (error instanceof Error && error.name === 'TimeoutError') {
          throw new Error('Could not load Statlas edition (request timed out)', { cause: error })
        }
        throw error
      }
      if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
    }
  }
  return validatePublisherEdition('statlas', day, raw)
}

/** Returns the requested dated Statlas sheet, or throws when unavailable. */
export async function statlasForDay(day: string, options?: StatlasLoadOptions) {
  if (!validDay(day)) throw new Error('Invalid Statlas date')
  const readLocal = options?.readLocal ?? readPublisherEdition
  let edition: Awaited<ReturnType<typeof readPublisherEdition>>
  try {
    edition = await readLocal('statlas', day)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    edition = { day, ...(await fetchStatlasArchive(day, options)) }
  }
  if (edition.sourceDate !== day) {
    throw new Error('Statlas edition date mismatch')
  }
  const parsed = statlasEdition.parse(edition.payload)
  return {
    date: edition.sourceDate,
    editionId: edition.editionId,
    ...parsed,
  }
}

export type StatlasPuzzle = Awaited<ReturnType<typeof statlasForDay>>
