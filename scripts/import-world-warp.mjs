/**
 * Captures one dated World Warp edition (5 warped-map rounds, 4 statistic choices each, and country metadata)
 * from geographido.com/world-warp and saves it as a publisher-edition/v1 sheet.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'
import { WORLD_WARP_CHOICES, WORLD_WARP_ROUNDS } from '../src/lib/world-warp.ts'

const BASE_URL = 'https://geographido.com'

/** Extracts the country-facts.js bundle path from World Warp HTML when present. */
export function discoverFactsScriptUrl(html) {
  return html.match(/src="(\/assets\/[^"]+\/country-facts\.js[^"]*)"/)?.[1] ?? null
}

/** Discovers the country-facts.json catalog URL from World Warp HTML or country-facts.js. */
export function discoverCatalogUrl(html, factsScript = '') {
  const fromHtml = html.match(
    /(?:href|src)="((?:https?:\/\/[^"]+\/|\/(?:assets|data)\/)[^"]*country-facts\.json[^"]*)"/,
  )?.[1]
  if (fromHtml) return fromHtml
  const fromScript = factsScript.match(/['"](\/(?:assets|data)\/[^'"]*country-facts\.json[^'"]*)['"]/)?.[1]
  if (fromScript) return fromScript
  throw new Error('Missing country-facts.json URL in World Warp HTML')
}

/** Decodes delta-v1 ring coordinates into SVG path strings keyed by country code. */
export function decodeMap(data) {
  if (!data || typeof data !== 'object' || !data.countries || typeof data.countries !== 'object') {
    throw new Error('World Warp map payload is missing countries')
  }
  if (data.format !== 'delta-v1') return data
  const precision = data.precision || 100
  const countries = {}
  for (const [id, c] of Object.entries(data.countries)) {
    const d = c.rings
      .map((r) => {
        let x = 0
        let y = 0
        const path = []
        for (let i = 0; i < r.length; i += 2) {
          x += r[i]
          y += r[i + 1]
          path.push(`${i ? 'L' : 'M'}${x / precision},${y / precision}`)
        }
        return path.join('') + 'Z'
      })
      .join('')
    const meta = { ...c }
    delete meta.rings
    countries[id] = { ...meta, d }
  }
  return { ...data, countries }
}

/**
 * Identifies the unique matching choice index by comparing the map's targetShare values
 * against each candidate statistic's country values, throwing if any answer key is missing
 * or ambiguous so a sheet cannot be published without verified answers.
 */
export function findVerifiedCorrectIndex(mapCountries, candidateFacts) {
  if (!Array.isArray(candidateFacts) || candidateFacts.length !== WORLD_WARP_CHOICES) {
    throw new Error(`Expected ${WORLD_WARP_CHOICES} World Warp candidate facts`)
  }
  const scored = []
  for (let i = 0; i < candidateFacts.length; i++) {
    const values = candidateFacts[i]?.values
    if (!values || typeof values !== 'object') {
      throw new Error(`Missing World Warp answer values for candidate ${candidateFacts[i]?.id ?? i}`)
    }
    let total = 0
    for (const v of Object.values(values)) {
      if (typeof v === 'number' && v > 0) total += v
    }
    if (total <= 0) {
      throw new Error(`Empty World Warp answer values for candidate ${candidateFacts[i]?.id ?? i}`)
    }
    let err = 0
    let count = 0
    for (const [id, c] of Object.entries(mapCountries)) {
      if (typeof c.targetShare !== 'number' || c.targetShare <= 0) continue
      const share = (values[id] ?? 0) / total
      const diff = share - c.targetShare
      err += diff * diff
      count++
    }
    if (count < 5) {
      throw new Error('Missing targetShare answer key in World Warp map')
    }
    scored.push({ index: i, err })
  }
  scored.sort((a, b) => a.err - b.err)
  const best = scored[0]
  const runnerUp = scored[1]
  if (!best || !runnerUp || !Number.isFinite(best.err) || best.err >= 0.01 || runnerUp.err <= best.err * 10) {
    throw new Error(
      `Could not verify World Warp answer key (best=${best?.err ?? 'none'}, next=${runnerUp?.err ?? 'none'})`,
    )
  }
  return best.index
}

/** Extracts the requested day's round definitions or throws when the edition date does not match. */
export function extractDayRounds(daily, day) {
  if (!daily || typeof daily !== 'object' || !Array.isArray(daily.facts) || daily.facts.length === 0) {
    throw new Error('World Warp daily API returned an invalid facts list')
  }
  let rawRounds = null
  if (daily.today?.day === day) {
    rawRounds = daily.today.rounds
  } else if (daily.days?.[day]) {
    rawRounds = Array.isArray(daily.days[day]) ? daily.days[day] : daily.days[day].rounds
  } else {
    throw new Error(`World Warp daily API returned ${daily.today?.day ?? 'none'}, expected ${day}`)
  }
  if (!Array.isArray(rawRounds) || rawRounds.length !== WORLD_WARP_ROUNDS) {
    throw new Error(`Expected ${WORLD_WARP_ROUNDS} World Warp rounds for ${day}, got ${rawRounds?.length ?? 0}`)
  }
  return rawRounds
}

/** Builds and strictly validates a World Warp publisher-edition/v1 sheet before archiving. */
export function buildWorldWarpSheet({
  day,
  daily,
  book,
  countryMeta,
  mapsByRound,
  sourceUrl = BASE_URL + '/world-warp',
}) {
  const rawRounds = extractDayRounds(daily, day)
  if (!Array.isArray(mapsByRound) || mapsByRound.length !== WORLD_WARP_ROUNDS) {
    throw new Error(`Expected ${WORLD_WARP_ROUNDS} World Warp maps for ${day}`)
  }
  const factList = Array.isArray(book?.facts) ? book.facts : Object.values(book?.facts ?? {})
  const factsById = new Map(factList.map((f) => [f.id, f]))

  const rounds = []
  for (let i = 0; i < rawRounds.length; i++) {
    const number = i + 1
    const entry = rawRounds[i]
    if (!Array.isArray(entry) || (entry.length !== WORLD_WARP_CHOICES && entry.length !== WORLD_WARP_CHOICES + 1)) {
      throw new Error(`Invalid World Warp round ${number} choices for ${day}`)
    }
    const hasExplicitTarget = entry.length === WORLD_WARP_CHOICES + 1
    const choiceIndices = hasExplicitTarget ? entry.slice(1) : entry
    const candidateFacts = choiceIndices.map((idx) => {
      const id = daily.facts[idx]
      if (!id) throw new Error(`Missing World Warp fact index ${idx} in round ${number}`)
      const fact = factsById.get(id)
      if (!fact) throw new Error(`Unknown World Warp fact id "${id}" in round ${number}`)
      return fact
    })

    const decoded = decodeMap(mapsByRound[i])
    let correctIndex
    if (hasExplicitTarget) {
      const targetId = daily.facts[entry[0]]
      correctIndex = candidateFacts.findIndex((f) => f.id === targetId)
      if (correctIndex < 0) {
        throw new Error(`World Warp explicit target "${targetId ?? entry[0]}" not found among choices`)
      }
    } else {
      correctIndex = findVerifiedCorrectIndex(decoded.countries, candidateFacts)
    }

    rounds.push({
      number,
      width: decoded.width ?? 1000,
      height: decoded.height ?? 500,
      countries: decoded.countries,
      correctIndex,
      choices: candidateFacts.map((f, idx) => {
        const sources = Array.isArray(f.sources)
          ? f.sources
              .filter((s) => s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url))
              .map((s) => ({
                title: s.title ?? null,
                url: s.url,
                ...(s.license ? { license: s.license } : {}),
              }))
          : []
        const verifiedValues =
          idx === correctIndex && f.values && typeof f.values === 'object'
            ? Object.fromEntries(
                Object.entries(f.values).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)),
              )
            : undefined
        if (idx === correctIndex && (!verifiedValues || Object.keys(verifiedValues).length === 0)) {
          throw new Error(`Missing World Warp answer values for round ${number}`)
        }
        const observationYears =
          idx === correctIndex &&
          f.observationYears &&
          typeof f.observationYears === 'object' &&
          Object.keys(f.observationYears).length > 0
            ? f.observationYears
            : undefined
        return {
          id: f.id,
          title: f.title,
          year: f.year ?? null,
          unit: f.unit ?? null,
          topic: f.topic ?? null,
          organization: f.organization ?? null,
          explanation: f.explanation ?? null,
          about: f.about ?? null,
          period: f.period ?? null,
          coverage: typeof f.coverage === 'number' ? f.coverage : null,
          sources,
          ...(verifiedValues ? { values: verifiedValues } : {}),
          ...(observationYears ? { observationYears } : {}),
        }
      }),
    })
  }

  return validatePublisherEdition('world-warp', day, {
    format: 'publisher-edition/v1',
    game: 'world-warp',
    editionId: day,
    sourceDate: day,
    sourceUrl,
    payload: {
      countryMeta,
      rounds,
    },
  })
}

/** Builds one bilateral trade statistic object matching Geographido's WorldWarp.tradeFact. */
function buildTradeFact(bank, baseFactsById, row) {
  const { ids, markets } = bank
  const [id, imports, key, values] = row
  const destination = (markets?.[key] ?? key).replace(/^The /, 'the ').replace(/^Landlocked /, 'landlocked ')
  const partner = key === 'world' ? 'worldwide' : (imports ? 'from ' : 'to ') + destination
  const base = baseFactsById.get(id)
  if (!base) throw new Error(`Missing World Warp base trade fact "${id}"`)
  const product = base.title.replace(/^Total export value: /i, '')
  const title = product[0].toUpperCase() + product.slice(1) + (imports ? ' imports ' : ' exports ') + partner
  const about = `Each country’s size shows the dollar value of ${product} ${imports ? 'imported' : 'exported'} ${partner} in 2024. Re-exports count. A zero means no recorded trade.`
  return {
    id: `trade-${imports}-${key}-${id}`,
    title,
    about,
    explanation: about,
    year: 2024,
    period: { kind: 'year', end: 2024 },
    unit: 'USD',
    topic: imports ? 'Imports' : 'Exports',
    sources: base.sources,
    coverage: ids.length,
    values: Object.fromEntries(ids.map((code, idx) => [code, values[idx]])),
  }
}

/**
 * Merges World Warp's expansion catalogs (trade, urban, speakers, collections) into the base fact book.
 * @param {any} book
 * @param {any} expansion
 * @param {string[] | undefined} [wantedIds]
 */
export function expandWorldWarpBook(book, expansion, wantedIds) {
  if (!expansion) return book
  const baseFacts = Array.isArray(book?.facts) ? book.facts : Object.values(book?.facts ?? {})
  const baseFactsById = new Map(baseFacts.map((f) => [f.id, f]))
  const wanted = wantedIds ? new Set(wantedIds) : null
  const tradeRows = expansion.trade?.rows ?? []
  const filteredRows = wanted
    ? tradeRows.filter(([id, imports, key]) => wanted.has(`trade-${imports}-${key}-${id}`))
    : tradeRows
  const tradeFacts = filteredRows.map((row) => buildTradeFact(expansion.trade, baseFactsById, row))
  const urbanFacts = (expansion.urban ?? []).map((f) => ({ ...f, topic: 'People and cities', urban: true }))
  const subjectFacts = [...(expansion.speakers ?? []), ...(expansion.collections ?? [])]
  return {
    ...book,
    facts: [...baseFacts, ...tradeFacts, ...urbanFacts, ...subjectFacts],
  }
}

/**
 * Saves the requested day's rounds and maps, then builds every saved day that has no sheet yet. Maps are only served on
 * their day, and the daily list can name a statistic before the catalog carries it, so a later run finishes it.
 * @param {{ day: string, daily: any, countryMeta: any, book: any, loadMaps: () => Promise<any>, loadExpansion?: () => Promise<any> }} args
 */
export async function archiveWorldWarp({ day, daily, countryMeta, book, loadMaps, loadExpansion }) {
  const dir = path.resolve('.publisher-editions/world-warp')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const pendingPath = (d) => path.join(dir, `${d}.pending`)
  const initialFiles = new Set(await readdir(dir))

  // Clean up any stale .pending files whose .json edition already exists.
  for (const f of initialFiles) {
    if (f.endsWith('.pending')) {
      const d = f.slice(0, -'.pending'.length)
      if (initialFiles.has(`${d}.json`)) await rm(pendingPath(d), { force: true })
    }
  }

  let failure
  if (!initialFiles.has(`${day}.json`) && !initialFiles.has(`${day}.pending`)) {
    try {
      // Validates the edition date before requesting per-round maps.
      extractDayRounds(daily, day)
      const mapsByRound = await loadMaps()
      await writeFile(pendingPath(day), gzipSync(JSON.stringify({ daily, countryMeta, mapsByRound })))
    } catch (error) {
      failure = error
    }
  }

  const baseList = Array.isArray(book?.facts) ? book.facts : Object.values(book?.facts ?? {})
  const baseIds = new Set(baseList.map((f) => f.id))
  let expansionPromise
  const bookForDaily = async (savedDaily) => {
    const factIds = Array.isArray(savedDaily?.facts) ? savedDaily.facts : []
    const missing = factIds.filter((id) => !baseIds.has(id))
    if (missing.length === 0 || !loadExpansion) return book
    expansionPromise ??= loadExpansion()
    return expandWorldWarpBook(book, await expansionPromise, missing)
  }

  const files = new Set(await readdir(dir))
  const pending = [...files]
    .filter((f) => f.endsWith('.pending'))
    .map((f) => f.slice(0, -'.pending'.length))
    .filter((d) => validDay(d) && d <= day && !files.has(`${d}.json`))
  for (const d of pending.sort()) {
    try {
      const saved = JSON.parse(gunzipSync(await readFile(pendingPath(d))).toString('utf8'))
      const resolvedBook = await bookForDaily(saved.daily)
      const sheet = buildWorldWarpSheet({ day: d, book: resolvedBook, ...saved })
      await savePublisherEdition('world-warp', d, sheet)
      await rm(pendingPath(d), { force: true })
      console.log('Archived World Warp', d, sheet.payload.rounds.length, 'rounds')
    } catch (error) {
      // An older day that still cannot be built must not fail the requested one.
      if (d === day) failure = error
      else console.warn(`World Warp ${d} still pending: ${error instanceof Error ? error.message : error}`)
    }
  }
  if (failure && !(await readdir(dir)).includes(`${day}.json`)) throw failure
}

/** Fetches the publisher's daily list, catalogs and maps, then archives the requested day. */
async function main() {
  const day = process.argv[2] ?? siteDay()
  if (!validDay(day) || day > siteDay()) throw new Error('Expected a released World Warp date')

  const page = await fetch(BASE_URL + '/world-warp', { signal: AbortSignal.timeout(15000) })
  if (!page.ok) throw new Error('World Warp returned HTTP ' + page.status)
  const html = await page.text()
  let factsScript = ''
  const scriptPath = discoverFactsScriptUrl(html)
  if (
    !html.match(/(?:href|src)="((?:https?:\/\/[^"]+\/|\/(?:assets|data)\/)[^"]*country-facts\.json[^"]*)"/) &&
    scriptPath
  ) {
    const scriptRes = await fetch(BASE_URL + scriptPath, { signal: AbortSignal.timeout(15000) })
    if (scriptRes.ok) factsScript = await scriptRes.text()
  }
  const factsUrl = new URL(discoverCatalogUrl(html, factsScript), BASE_URL).href

  const [dailyRes, factsRes, countriesRes] = await Promise.all([
    fetch(BASE_URL + '/api/daily/world-warp', { signal: AbortSignal.timeout(15000) }),
    fetch(factsUrl, { signal: AbortSignal.timeout(30000) }),
    fetch(BASE_URL + '/data/geo/world-warp/countries.json', { signal: AbortSignal.timeout(15000) }),
  ])
  if (!dailyRes.ok) throw new Error('World Warp daily API returned HTTP ' + dailyRes.status)
  if (!factsRes.ok) throw new Error('World Warp country-facts.json returned HTTP ' + factsRes.status)
  if (!countriesRes.ok) throw new Error('World Warp countries.json returned HTTP ' + countriesRes.status)

  const daily = await dailyRes.json()
  const book = await factsRes.json()
  const countryMeta = await countriesRes.json()

  await archiveWorldWarp({
    day,
    daily,
    countryMeta,
    book,
    loadMaps: async () => {
      const mapsByRound = []
      for (let number = 1; number <= WORLD_WARP_ROUNDS; number++) {
        const mapRes = await fetch(`${BASE_URL}/api/daily/world-warp/map/${day}/${number}.json.gz`, {
          signal: AbortSignal.timeout(15000),
        })
        if (!mapRes.ok) throw new Error(`World Warp map ${day}/${number} returned HTTP ${mapRes.status}`)
        const buf = Buffer.from(await mapRes.arrayBuffer())
        mapsByRound.push(JSON.parse(gunzipSync(buf).toString('utf8')))
      }
      return mapsByRound
    },
    loadExpansion: async () => {
      const fetchJson = async (rel) => {
        const res = await fetch(BASE_URL + rel, { signal: AbortSignal.timeout(30000) })
        if (!res.ok) throw new Error(`World Warp ${rel} returned HTTP ${res.status}`)
        return res.json()
      }
      const [trade, urban, speakers, collections] = await Promise.all([
        fetchJson('/data/geo/world-warp/trade.json'),
        fetchJson('/data/geo/world-warp/urban.json'),
        fetchJson('/data/geo/world-warp/speakers.json'),
        fetchJson('/data/geo/world-warp/collections.json'),
      ])
      return { trade, urban, speakers, collections }
    },
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
