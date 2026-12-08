/**
 * Captures one dated World Warp edition (5 warped-map rounds, 4 statistic choices each, and country metadata)
 * from geographido.com/world-warp and saves it as a publisher-edition/v1 sheet.
 */
import { gunzipSync } from 'node:zlib'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const day = process.argv[2] ?? siteDay()
if (!validDay(day) || day > siteDay()) throw new Error('Expected a released World Warp date')

const base = 'https://geographido.com'

function decodeMap(data) {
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

function findBestChoice(mapCountries, candidateFacts) {
  let bestIdx = 0
  let bestErr = Infinity
  for (let i = 0; i < candidateFacts.length; i++) {
    const values = candidateFacts[i]?.values ?? {}
    let total = 0
    for (const v of Object.values(values)) {
      if (typeof v === 'number' && v > 0) total += v
    }
    if (total <= 0) continue
    let err = 0
    let count = 0
    for (const [id, c] of Object.entries(mapCountries)) {
      if (typeof c.targetShare !== 'number' || c.targetShare <= 0) continue
      const share = (values[id] ?? 0) / total
      const diff = share - c.targetShare
      err += diff * diff
      count++
    }
    if (count > 0 && err < bestErr) {
      bestErr = err
      bestIdx = i
    }
  }
  return bestIdx
}

const page = await fetch(base + '/world-warp', { signal: AbortSignal.timeout(15000) })
if (!page.ok) throw new Error('World Warp returned HTTP ' + page.status)
const html = await page.text()
const factsPath = html.match(/href="(\/assets\/[^"]+\/country-facts\.json[^"]*)"/)?.[1]
if (!factsPath) throw new Error('Missing country-facts.json URL in World Warp HTML')

const [dailyRes, factsRes, countriesRes] = await Promise.all([
  fetch(base + '/api/daily/world-warp', { signal: AbortSignal.timeout(15000) }),
  fetch(base + factsPath, { signal: AbortSignal.timeout(30000) }),
  fetch(base + '/data/geo/world-warp/countries.json', { signal: AbortSignal.timeout(15000) }),
])
if (!dailyRes.ok) throw new Error('World Warp daily API returned HTTP ' + dailyRes.status)
if (!factsRes.ok) throw new Error('World Warp country-facts.json returned HTTP ' + factsRes.status)
if (!countriesRes.ok) throw new Error('World Warp countries.json returned HTTP ' + countriesRes.status)

const daily = await dailyRes.json()
const book = await factsRes.json()
const countryMeta = await countriesRes.json()

const factList = Array.isArray(book.facts) ? book.facts : Object.values(book.facts ?? {})
const factsById = new Map(factList.map((f) => [f.id, f]))

const dayEntry = daily.today?.day === day ? daily.today : daily.days?.[day]
if (!dayEntry || !Array.isArray(dayEntry.rounds) || dayEntry.rounds.length === 0) {
  throw new Error('No World Warp rounds for ' + day)
}

const rounds = []
for (let i = 0; i < dayEntry.rounds.length; i++) {
  const number = i + 1
  const choiceIndices = dayEntry.rounds[i]
  const mapRes = await fetch(`${base}/api/daily/world-warp/map/${day}/${number}.json.gz`, {
    signal: AbortSignal.timeout(15000),
  })
  if (!mapRes.ok) throw new Error(`World Warp map ${day}/${number} returned HTTP ${mapRes.status}`)
  const buf = Buffer.from(await mapRes.arrayBuffer())
  const rawMap = JSON.parse(gunzipSync(buf).toString('utf8'))
  const decoded = decodeMap(rawMap)

  const candidateFacts = choiceIndices.map((idx) => {
    const id = daily.facts[idx]
    return factsById.get(id)
  })
  const correctIndex = findBestChoice(decoded.countries, candidateFacts)

  rounds.push({
    number,
    width: decoded.width ?? 1000,
    height: decoded.height ?? 500,
    countries: decoded.countries,
    correctIndex,
    choices: candidateFacts.map((f, idx) => ({
      id: f?.id ?? daily.facts[choiceIndices[idx]],
      title: f?.title ?? daily.facts[choiceIndices[idx]],
      year: f?.year ?? null,
      unit: f?.unit ?? null,
      topic: f?.topic ?? null,
      organization: f?.organization ?? null,
      explanation: f?.explanation ?? null,
    })),
  })
}

const sheet = validatePublisherEdition('world-warp', day, {
  format: 'publisher-edition/v1',
  game: 'world-warp',
  editionId: day,
  sourceDate: day,
  sourceUrl: base + '/world-warp',
  payload: {
    countryMeta,
    rounds,
  },
})

await savePublisherEdition('world-warp', day, sheet)
console.log('Archived World Warp', day, rounds.length, 'rounds')
