/**
 * Game rules, types, and move replay for World Warp, where players identify which statistic
 * a cartogram-warped world map represents across 5 daily rounds.
 */

export const WORLD_WARP_ROUNDS = 5
export const WORLD_WARP_CHOICES = 4
export const WORLD_WARP_POINTS_PER_ROUND = 100
export const WORLD_WARP_MAX_POINTS = WORLD_WARP_ROUNDS * WORLD_WARP_POINTS_PER_ROUND

export type WorldWarpPeriod = {
  kind: string
  start?: number
  end?: number
  date?: string
}

export type WorldWarpSource = {
  title?: string | null
  url: string
  license?: string | null
}

export type WorldWarpChoice = {
  id: string
  title: string
  year: number | null
  unit: string | null
  topic: string | null
  organization: string | null
  explanation: string | null
  about?: string | null
  period?: WorldWarpPeriod | null
  coverage?: number | null
  sources?: WorldWarpSource[]
  values?: Record<string, number>
  observationYears?: Record<string, string | number>
}

const COUNT_UNITS = new Set([
  'addresses',
  'airports',
  'animals',
  'arrivals',
  'articles',
  'authors',
  'births',
  'cases',
  'deaths',
  'games',
  'gold medals',
  'heliports',
  'households',
  'institutions',
  'lakes',
  'lines',
  'medals',
  'neighbors',
  'passenger journeys',
  'people',
  'scheduled-service airports',
  'sections',
  'ships',
  'small airstrips',
  'species',
  'subscriptions',
  'seaplane bases',
  'vehicles',
])

const READABLE_UNITS: Record<string, string> = {
  US$: 'USD',
  'current US$': 'USD',
  'US$ per person': 'USD per person',
  'US$ per adult': 'USD per adult',
  'square kilometers': 'km²',
  'metric tons': 'metric tonnes',
  Games: 'games',
  'Mbit/s': 'Mbps',
  '% (share) of land area': '% of land area',
  '% (share) of total electricity production': '% of total electricity production',
  '°C difference': '°C',
  BMI: 'kg/m²',
  'index (0–1)': '0–1 scale',
  'index: previous year = 100': 'previous year = 100',
}

/** Normalizes raw catalog unit labels to match Geographido's display unit strings. */
export function readableWorldWarpUnit(unit: string | null | undefined): string {
  const trimmed = (unit ?? '').trim()
  if (!trimmed) return ''
  return READABLE_UNITS[trimmed] ?? trimmed
}

/** Formats a statistic title with its display unit unless it is a count or already named. */
export function formatWorldWarpLabel(choice: Pick<WorldWarpChoice, 'title' | 'unit'>): string {
  const title = choice.title.trim()
  const unit = readableWorldWarpUnit(choice.unit)
  let labeled = title
  if (title && unit && !COUNT_UNITS.has(unit.toLowerCase()) && !title.toLowerCase().includes(unit.toLowerCase())) {
    labeled = `${title} (${unit})`
  }
  return labeled
    .replace(
      'Account ownership at a financial institution or with a mobile-money-service provider',
      'Financial or mobile-money account ownership',
    )
    .replaceAll('% of population ages', '% of people ages')
}

/** Formats the observation period string matching CountryFacts.periodLabel. */
export function formatWorldWarpPeriod(choice: Pick<WorldWarpChoice, 'period' | 'year'>): string {
  const p = choice.period
  if (!p) return choice.year != null ? `Latest year: ${choice.year}` : ''
  if (p.kind === 'undated') return 'Observation date not supplied'
  if (p.kind === 'compiled') return `Source snapshot: ${p.date ?? ''} · dates vary`
  if (p.kind === 'forecast') return `Estimate / forecast: ${p.end ?? ''}`
  if (p.kind === 'year') return `Year: ${p.end ?? ''}`
  if (p.kind === 'latest-common') return `Latest comparable year: ${p.end ?? ''}`
  if (p.kind === 'cumulative') return `Cumulative: ${p.start ?? ''}–${p.end ?? ''}`
  if (p.kind === 'average') return `Average: ${p.start ?? ''}–${p.end ?? ''}`
  if (p.kind === 'snapshot') return `Snapshot: ${p.date ?? ''}`
  const end = p.end ?? choice.year
  return end != null ? `Latest year: ${end}` : ''
}

/** Reports whether the statistic spans multiple years (shown directly on choice buttons). */
export function worldWarpSpansYears(choice: Pick<WorldWarpChoice, 'period'>): boolean {
  return choice.period?.kind === 'cumulative' || choice.period?.kind === 'average'
}

/** Formats a country value using Geographido's compact/precision number rules. */
export function formatWorldWarpValue(value: number): string {
  return new Intl.NumberFormat(
    'en',
    value > 0 && value < 1
      ? { maximumSignificantDigits: 3 }
      : { maximumFractionDigits: 1, notation: value >= 1e6 ? 'compact' : 'standard' },
  ).format(value)
}

/** Extracts the first sentence of a statistic's description without parenthetical asides. */
export function worldWarpGist(text: string): string {
  const sentence = /[.!?](?=\s+[A-Z“"‘]|\s*$)/g
  let end = text.length
  for (let m; (m = sentence.exec(text));) {
    if (/\b(?:U\.S|U\.K|e\.g|i\.e|St|Mt|Dr|No|vs|approx|incl|Inc|Co|Ltd)$/.test(text.slice(0, m.index))) continue
    end = m.index + 1
    break
  }
  return text
    .slice(0, end)
    .replace(/\s*\([^()]*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .trim()
}

/** Returns up to `count` highest finite country entries sorted descending by value. */
export function topWorldWarpValues(values: Record<string, number> | undefined, count = 3): Array<[string, number]> {
  if (!values) return []
  return Object.entries(values)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]))
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
}

/** Strips raw provider `uri:` / `publisher:` metadata from an organization string for display. */
export function worldWarpCleanOrg(organization: string | null | undefined): string | null {
  const raw = (organization ?? '').trim()
  if (!raw) return null
  const parts = raw
    .split(';')
    .map((part) => part.replace(/,\s*(?:uri|publisher):\s*[^;]+/gi, '').trim())
    .filter(Boolean)
  return parts.length > 0 ? parts.join('; ') : null
}

/** Combines explicit source objects and `uri:` links embedded in `organization`, deduplicated by URL. */
export function worldWarpInfoSources(choice: Pick<WorldWarpChoice, 'sources' | 'organization'>): WorldWarpSource[] {
  const out: WorldWarpSource[] = []
  for (const s of choice.sources ?? []) {
    if (s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url) && !out.some((x) => x.url === s.url)) {
      out.push({ title: s.title ?? null, url: s.url, ...(s.license ? { license: s.license } : {}) })
    }
  }
  for (const part of String(choice.organization ?? '').split(';')) {
    const match = part.match(/^(.*?),\s*uri:\s*(https?:\/\/[^\s,;]+)/i)
    if (match && !out.some((x) => x.url === match[2])) {
      out.push({ title: match[1]!.trim() || null, url: match[2]! })
    }
  }
  return out
}

export type WorldWarpCountry = {
  d: string
  enlarged?: boolean
  targetShare?: number | null
}

export type WorldWarpCountryMeta = {
  name: string
  continent: string
}

export type WorldWarpRound = {
  number: number
  width: number
  height: number
  countries: Record<string, WorldWarpCountry>
  correctIndex: number
  choices: WorldWarpChoice[]
}

export type WorldWarpPuzzle = {
  day: string
  countryMeta: Record<string, WorldWarpCountryMeta>
  rounds: WorldWarpRound[]
  referenceCountries?: Record<string, string>
}

/**
 * Replays a sequence of 5 choice indices (0..3) against the round answers and returns
 * the per-round correctness, total correct count, and score (0..5).
 */
export function replayWorldWarp(
  rounds: Pick<WorldWarpRound, 'correctIndex'>[],
  picks: number[],
): { score: number; correctCount: number; results: boolean[] } | string {
  if (rounds.length !== WORLD_WARP_ROUNDS) return 'Invalid World Warp puzzle'
  if (picks.length !== WORLD_WARP_ROUNDS) return 'Expected 5 round picks'
  const results: boolean[] = []
  let correctCount = 0
  for (let i = 0; i < WORLD_WARP_ROUNDS; i++) {
    const pick = picks[i]
    const round = rounds[i]
    if (pick === undefined || !round || !Number.isInteger(pick) || pick < 0 || pick >= WORLD_WARP_CHOICES) {
      return `Invalid choice index at round ${i + 1}`
    }
    const ok = pick === round.correctIndex
    if (ok) correctCount++
    results.push(ok)
  }
  return { score: correctCount, correctCount, results }
}
