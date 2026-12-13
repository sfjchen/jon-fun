/**
 * Loads the archived World Warp daily edition for a given Pacific date, falling back
 * to the published archive branch when no local snapshot is staged, and attaches
 * Equal Earth reference country outlines built from the repo's Natural Earth dataset.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { validDay } from '@/lib/daily'
import { validatePublisherEdition, worldWarpEdition } from '@/lib/publisher-editions/formats'
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import type { WorldWarpCountryMeta, WorldWarpPuzzle, WorldWarpRound } from '@/lib/world-warp'

type WorldWarpPayload = {
  countryMeta: Record<string, WorldWarpCountryMeta>
  rounds: WorldWarpRound[]
}

const REGION_ALIASES: Record<string, string> = {
  us: 'USA',
  gb: 'the UK',
  tl: 'East Timor',
  ss: 'South Sudan',
  sb: 'Solomon Islands',
  eh: 'Western Sahara',
  gw: 'Guinea Bissau',
  ge: 'Georgia (Country)',
  gq: 'Equatorial Guinea',
  do: 'Dominican Republic',
  cz: 'Czech Republic',
  ci: 'Ivory Coast',
  cd: 'Democratic Republic of the Congo',
  cf: 'Central African Republic',
  ba: 'Bosnia and Herzegovina',
  bs: 'The Bahamas',
}

let cachedRefByName: Promise<Map<string, string>> | null = null

/** Projects a [lon, lat] point onto a 1000x500 Equal Earth SVG canvas. */
function projectEqualEarth(lonDeg: number, latDeg: number): [number, number] {
  const A1 = 1.340264
  const A2 = -0.081106
  const A3 = 0.000893
  const A4 = 0.003796
  const M = Math.sqrt(3) / 2
  const lam = (lonDeg * Math.PI) / 180
  const phi = (latDeg * Math.PI) / 180
  const theta = Math.asin(M * Math.sin(phi))
  const t2 = theta * theta
  const t6 = t2 * t2 * t2
  const ex = (2 * M * lam * Math.cos(theta)) / (3 * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)))
  const ey = theta * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))
  const scale = 960 / (2 * 2.71203)
  return [+(500 + ex * scale).toFixed(1), +(250 - ey * scale).toFixed(1)]
}

/** Builds and caches Equal Earth SVG paths keyed by lowercased country name from data/maptap/regions.json. */
async function loadReferenceByName(): Promise<Map<string, string>> {
  cachedRefByName ??= readFile(path.join(process.cwd(), 'data/maptap/regions.json'), 'utf8')
    .then((raw) => {
      const parsed = JSON.parse(raw) as { countries?: Array<{ name: string; polys: number[][][][] }> }
      const map = new Map<string, string>()
      for (const country of parsed.countries ?? []) {
        if (country.name === 'Antarctica') continue
        const d = country.polys
          .map((poly) =>
            poly
              .map((ring) => {
                if (ring.length < 3) return ''
                const parts = ring.map(([lon, lat], i) => {
                  const [x, y] = projectEqualEarth(lon!, lat!)
                  return `${i === 0 ? 'M' : 'L'}${x},${y}`
                })
                return parts.join('') + 'Z'
              })
              .join(''),
          )
          .join('')
        if (d) map.set(country.name.toLowerCase(), d)
      }
      return map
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

/**
 * Returns the World Warp puzzle for `day`, or null if no edition is archived.
 */
export async function worldWarpForDay(day: string): Promise<WorldWarpPuzzle | null> {
  if (!validDay(day)) return null
  let sheet: Awaited<ReturnType<typeof readPublisherEdition>> | null = null
  try {
    sheet = await readPublisherEdition('world-warp', day)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    const url = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/world-warp/' + day + '.json'
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) return null
    if (!response.ok) throw new Error('Could not load World Warp edition')
    const validated = validatePublisherEdition('world-warp', day, await response.json())
    sheet = { day, ...validated }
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
