/**
 * Loads the archived World Warp daily edition for a given Pacific date, falling back
 * to the published archive branch when no local snapshot is staged, and attaches
 * Equal Earth reference country outlines built from Natural Earth 1:50m (public domain).
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { validDay } from '@/lib/daily'
import { validatePublisherEdition, worldWarpEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import type { WorldWarpCountryMeta, WorldWarpPuzzle, WorldWarpRound } from '@/lib/world-warp'

type WorldWarpPayload = {
  countryMeta: Record<string, WorldWarpCountryMeta>
  rounds: WorldWarpRound[]
}

const REGION_ALIASES: Record<string, string> = {
  mk: 'North Macedonia',
  gm: 'Gambia',
  us: 'United States of America',
  gb: 'United Kingdom',
  tl: 'Timor-Leste',
  ss: 'S. Sudan',
  sb: 'Solomon Is.',
  eh: 'W. Sahara',
  gw: 'Guinea-Bissau',
  gq: 'Eq. Guinea',
  do: 'Dominican Rep.',
  cz: 'Czechia',
  ci: "Côte d'Ivoire",
  cd: 'Democratic Republic of the Congo',
  cg: 'Republic of the Congo',
  cf: 'Central African Rep.',
  ba: 'Bosnia and Herz.',
  bs: 'Bahamas',
  sz: 'eSwatini',
  ps: 'Palestine',
}

let cachedRefByName: Promise<Map<string, string>> | null = null

/** Loads and caches pre-projected Equal Earth SVG paths keyed by lowercased country name from Natural Earth 1:50m. */
async function loadReferenceByName(): Promise<Map<string, string>> {
  cachedRefByName ??= readFile(path.join(process.cwd(), 'data/world-warp/reference.json.gz'))
    .then((gz) => {
      const parsed = JSON.parse(gunzipSync(gz).toString('utf8')) as { paths?: Record<string, string> }
      return new Map(Object.entries(parsed.paths ?? {}))
    })
    .catch(() => new Map<string, string>())
  return cachedRefByName
}

/** Maps World Warp country codes to Equal Earth SVG paths for the reference-geography toggle. */
async function referenceCountriesForMeta(
  countryMeta: Record<string, WorldWarpCountryMeta>,
): Promise<Record<string, string> | undefined> {
  const byName = await loadReferenceByName()
  if (byName.size === 0) return undefined
  const out: Record<string, string> = {}
  for (const [id, meta] of Object.entries(countryMeta)) {
    const alias = REGION_ALIASES[id]?.toLowerCase()
    const d = byName.get(meta.name.toLowerCase()) ?? (alias ? byName.get(alias) : undefined)
    if (d) out[id] = d
  }
  return Object.keys(out).length > 0 ? out : undefined
}

const ARCHIVE_TIMEOUT_MS = 10000
const ARCHIVE_RETRY_DELAY_MS = 250

export type WorldWarpLoadOptions = {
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

/** Fetches the archived World Warp sheet once, retrying at most once after a transient timeout or 5xx/429 failure. */
async function fetchWorldWarpArchive(
  day: string,
  {
    fetchImpl = fetch,
    retryDelayMs = ARCHIVE_RETRY_DELAY_MS,
    timeoutMs = ARCHIVE_TIMEOUT_MS,
  }: Pick<WorldWarpLoadOptions, 'fetchImpl' | 'retryDelayMs' | 'timeoutMs'> = {},
) {
  const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/world-warp/' + day + '.json'
  let raw: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
      if (response.status === 404) return null
      if (!response.ok) {
        const message = 'Could not load World Warp edition'
        if (attempt === 0 && isTransientArchiveStatus(response.status)) throw new Error(message)
        throw new PermanentArchiveError(message)
      }
      raw = await response.json()
      break
    } catch (error) {
      if (error instanceof PermanentArchiveError || attempt > 0) {
        if (error instanceof Error && error.name === 'TimeoutError') {
          throw new Error('Could not load World Warp edition (request timed out)', { cause: error })
        }
        throw error
      }
      if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
    }
  }
  return { day, ...validatePublisherEdition('world-warp', day, raw) }
}

/**
 * Returns the World Warp puzzle for `day`, or null if no edition is archived.
 */
export async function worldWarpForDay(day: string, options?: WorldWarpLoadOptions): Promise<WorldWarpPuzzle | null> {
  if (!validDay(day)) return null
  const readLocal = options?.readLocal ?? readPublisherEdition
  let sheet: Awaited<ReturnType<typeof readPublisherEdition>> | null = null
  try {
    sheet = await readLocal('world-warp', day)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    sheet = await fetchWorldWarpArchive(day, options)
    if (!sheet) return null
  }
  if (String(sheet.editionId) !== day || sheet.sourceDate !== day) {
    throw new Error('World Warp edition date mismatch')
  }
  const parsed = worldWarpEdition.parse(sheet.payload)
  const payload = parsed as WorldWarpPayload
  const countryMeta = payload.countryMeta
  const referenceCountries = await referenceCountriesForMeta(countryMeta)
  return {
    day,
    countryMeta,
    rounds: payload.rounds,
    ...(referenceCountries ? { referenceCountries } : {}),
  }
}
