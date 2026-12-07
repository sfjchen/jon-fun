/**
 * Archives the publisher's Worldle, MapTap or Travle edition for the requested date.
 * Parses MapTap's public data declarations as literals and preserves its reveal and art data.
 */
import ts from 'typescript'
import { literal } from './publisher-literal.mjs'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'
import {
  WORLDLE_CAPITAL_EXCLUDED,
  worldleCountry,
  worldleDistance,
  worldleGdpBracket,
  worldlePopulationBracket,
} from '../src/lib/worldle.ts'

const CDN = 'https://cdn-assets.teuteuf.fr/data/'
const EXCLUDED_TERRITORIES = new Set(['IL', 'PS', 'RU'])
const TERRITORY_EQUIV = [
  ['NO', 'BV', 'SJ'],
  ['AU', 'HM'],
  ['NL', 'BQ'],
  ['FR', 'YT'],
  ['GB', 'SH'],
  ['TD', 'RO'],
]
const CY_FLAGS = ['EG', 'IL', 'JO', 'LB', 'CY', 'PS', 'SY', 'TR']
const EXCLUDED_TRIVIA_KEYS = new Set([
  'top20ObesityRate',
  'hasNuclearWeapons',
  'sameSexMarriageLegal',
  'sameSexActivitiesIllegal',
  'hasAlcoholBan',
  'top20AlcoholConsumption',
])

/** Deterministic arc4 PRNG matching seedrandom(seed) used by Worldle's N3 shuffle. */
function seedrandom(seed) {
  const key = []
  for (let i = 0; i < seed.length; i++) key.push(seed.charCodeAt(i))
  if (!key.length) key.push(0)
  const S = Array.from({ length: 256 }, (_, i) => i)
  let j = 0
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 255
    ;[S[i], S[j]] = [S[j], S[i]]
  }
  let a = 0
  let b = 0
  const nextByte = (n) => {
    let r = 0
    while (n--) {
      a = (a + 1) & 255
      b = (b + S[a]) & 255
      ;[S[a], S[b]] = [S[b], S[a]]
      r = r * 256 + S[(S[a] + S[b]) & 255]
    }
    return r
  }
  nextByte(256)
  const pow6 = 256 ** 6
  const pow52 = 2 ** 52
  return () => {
    let n = nextByte(6)
    let d = pow6
    let x = 0
    while (n < pow52) {
      n = (n + x) * 256
      d *= 256
      x = nextByte(1)
    }
    while (n >= 2 * pow52) {
      n /= 2
      d /= 2
      x >>>= 1
    }
    return (n + x) / d
  }
}

/** Deterministic Fisher-Yates shuffle matching Worldle's module 50019 `N3`. */
function shuffleSeeded(items, seed) {
  const rng = seedrandom(seed)
  const pool = items.map((_, i) => i)
  const out = []
  for (let i = 0; i < items.length; i++) {
    const idx = Math.floor(rng() * pool.length)
    out.push(items[pool[idx]])
    pool.splice(idx, 1)
  }
  return out
}

/** Computes great-circle initial bearing in rounded degrees (0..359) matching geolib. */
function bearingDeg(from, to) {
  const rad = Math.PI / 180
  const lat1 = from.latitude * rad
  const lat2 = to.latitude * rad
  const dLon = (to.longitude - from.longitude) * rad
  const y = Math.sin(dLon) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360) % 360
}

/** Fetches optional JSON, returning null on 404. */
async function readOptional(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(url + ' returned HTTP ' + r.status)
  return r.json()
}

/** Builds the complete Worldle bonus-round answer sheet for one edition from the publisher's public data files. */
async function buildWorldleBonus(date, payload) {
  const code = payload.countryCode.toUpperCase()
  const lc = code.toLowerCase()
  const [countryData, cities, countries, languages, landmarks, factsData, geogridData, shapeRes, shieldRes] =
    await Promise.all([
      read(CDN + 'common/countries/' + lc + '.json'),
      read(CDN + 'common/cities.json'),
      read(CDN + 'common/countries.json'),
      read(CDN + 'common/languages.json'),
      read(CDN + 'common/landmarks.json'),
      readOptional(CDN + 'common/facts/' + lc + '.json'),
      readOptional(CDN + 'geogrid/countries/' + lc + '.json'),
      fetch(CDN + 'common/country-shapes/' + lc + '.svg', { signal: AbortSignal.timeout(20000) }),
      fetch(CDN + 'common/shields/' + lc + '.svg', { signal: AbortSignal.timeout(20000) }),
    ])

  const bonus = {}
  const borders = (countryData.borders ?? []).map((b) => b.toUpperCase())
  if (borders.length > 0) bonus.neighbours = borders

  const countryCapitals = cities.filter((c) => c.countryCode === code && c.capital)
  const isExcludedCap = WORLDLE_CAPITAL_EXCLUDED.includes(code)
  if (countryCapitals.length > 0 && !isExcludedCap) {
    const capEntry = {
      capitals: countryCapitals.map((c) => ({
        index: c.index,
        name: c.names?.en || c.name,
        acceptedNames: [...new Set([c.name, ...Object.values(c.names ?? {})].filter(Boolean))],
      })),
    }
    if (shapeRes.ok) {
      const svg = await shapeRes.text()
      const circles = [...svg.matchAll(/<circle\b([^>]*)>/g)].map((m) => m[1])
      const rightIds = []
      const wrongIds = []
      for (const attrs of circles) {
        const fill = attrs.match(/fill="([^"]+)"/)?.[1]
        const id = attrs.match(/id="([^"]+)"/)?.[1]
        if (fill === '#E52A0D') wrongIds.push('wrong-' + wrongIds.length)
        else rightIds.push('right-' + (id || rightIds.length))
      }
      if (circles.length >= 4 && rightIds.length === countryCapitals.length && wrongIds.length > 2) {
        capEntry.pinpoint = { rightIds, wrongIds }
      }
    }
    bonus.capital = capEntry
  }

  const fromCap = countryCapitals.find((c) => c.coordinates)
  const borderData = await Promise.all(
    borders.map((b) => readOptional(CDN + 'common/countries/' + b.toLowerCase() + '.json')),
  )
  if (borders.length > 0 && !isExcludedCap && fromCap) {
    const fromCoords = {
      code,
      name: countryData.name,
      latitude: fromCap.coordinates.lat,
      longitude: fromCap.coordinates.lon,
    }
    const pairs = borders
      .map((b, i) => {
        const nc = borderData[i]
        const cap = cities.find((c) => c.countryCode === b && c.capital && c.coordinates)
        if (!nc || !cap) return null
        const toCoords = { code: b, name: nc.name, latitude: cap.coordinates.lat, longitude: cap.coordinates.lon }
        const distM = worldleDistance(fromCoords, toCoords)
        return distM >= 10_000 ? { b, nc, cap, toCoords, distM } : null
      })
      .filter(Boolean)
    if (pairs.length > 0) {
      const picked = shuffleSeeded(pairs, date + '-orientation')[0]
      bonus.orientation = {
        fromCapitalName: fromCap.names?.en || fromCap.name,
        toCountryCode: picked.b,
        toCountryName: picked.nc.name,
        toCapitalName: picked.cap.names?.en || picked.cap.name,
        targetBearingDeg: bearingDeg(fromCoords, picked.toCoords),
        targetDistanceKm: Math.max(1, Math.round(picked.distM / 1000)),
      }
    }
  }

  const targetMeta = worldleCountry(code) ?? countryData
  // The publisher's candidate list (module 99110 `z`): the target's borders in countries.json order, then the 10
  // countries nearest to it, without repeats.
  const nearest = [
    ...new Set([
      ...countries.filter((c) => borders.includes(c.code.toUpperCase())),
      ...countries
        .filter((c) => c.code.toUpperCase() !== code)
        .map((c) => ({ c, dist: worldleDistance(targetMeta, c) }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 10)
        .map(({ c }) => c),
    ]),
  ]
  if (code === 'CY') {
    bonus.flag = { choices: CY_FLAGS }
  } else {
    const flagChoices = [code]
    for (const c of nearest) {
      const cc = c.code.toUpperCase()
      const equiv = TERRITORY_EQUIV.find((g) => g.includes(cc))
      if (cc === 'GZ' || cc === code || EXCLUDED_TERRITORIES.has(cc)) continue
      if (flagChoices.some((x) => equiv?.includes(x))) continue
      flagChoices.push(cc)
      if (flagChoices.length >= 8) break
    }
    bonus.flag = { choices: shuffleSeeded(flagChoices, date) }
  }

  const trivia = {}
  if (geogridData) {
    const bools = [
      ...Object.entries(geogridData.factsInfo ?? {}),
      ...Object.entries(geogridData.politicalInfo ?? {}),
    ].filter(([k, v]) => typeof v === 'boolean' && !EXCLUDED_TRIVIA_KEYS.has(k))
    const trues = bools.filter(([, v]) => v).map(([k]) => k)
    const falses = bools.filter(([, v]) => !v).map(([k]) => k)
    if ((trues.length >= 1 && falses.length >= 3) || (falses.length >= 1 && trues.length >= 3)) {
      const wantFalse = trues.length > falses.length
      const oddPool = wantFalse ? falses : trues
      const samePool = wantFalse ? trues : falses
      const answer = shuffleSeeded(oddPool, date)[0]
      const others = shuffleSeeded(samePool, date).slice(0, 3)
      trivia.facts = { mode: wantFalse ? 'false' : 'true', choices: shuffleSeeded([answer, ...others], date), answer }
    }
  }
  const fillFacts = factsData?.fillFacts ?? []
  const genFact = fillFacts.find((f) => f.category === 'general' && f.factCode === payload.factData?.generalFactCode)
  if (genFact?.translations?.en) {
    trivia.general = {
      question: genFact.translations.en.question,
      choices: genFact.translations.en.answers,
      answer: genFact.translations.en.answer,
    }
  }
  const histFact = fillFacts.find((f) => f.category === 'history' && f.factCode === payload.factData?.historyFactCode)
  if (histFact?.translations?.en) {
    trivia.history = {
      question: histFact.translations.en.question,
      choices: histFact.translations.en.answers,
      answer: histFact.translations.en.answer,
    }
  }
  if (Object.keys(trivia).length > 0) bonus.trivia = trivia

  if (payload.landmarkData) {
    const targetLm = landmarks.find((l) => l.landmarkCode === payload.landmarkData.landmarkCode)
    if (targetLm) {
      // The publisher (chunk 8310) draws 4 choices for the image stage and 8 for the name stage, each from other
      // countries' landmarks shuffled with `<date>-<n>`, a random image of each, then the final order.
      const pool = landmarks.filter(
        (l) =>
          l.countryCode.toUpperCase() !== code &&
          l.landmarkCode !== targetLm.landmarkCode &&
          !EXCLUDED_TERRITORIES.has(l.countryCode.toUpperCase()),
      )
      const draw = (n) => {
        const picked = [{ ...targetLm, imageCode: payload.landmarkData.imageCode }]
        for (const l of shuffleSeeded(pool, date + '-' + n)) {
          if (picked.length >= n) break
          if (!l.images?.length) continue
          const img = shuffleSeeded(
            l.images.map((i) => i.imageCode),
            date + '-landmark-images',
          )[0]
          picked.push({ ...l, imageCode: img })
        }
        return shuffleSeeded(picked, date + '-landmarks').map((l) => ({
          landmarkCode: l.landmarkCode,
          imageCode: l.imageCode,
          countryCode: l.countryCode.toUpperCase(),
          name: l.names?.en || '',
        }))
      }
      bonus.landmark = {
        landmarkCode: payload.landmarkData.landmarkCode,
        imageCode: payload.landmarkData.imageCode,
        name: targetLm.names?.en || '',
        imageChoices: draw(4),
        nameChoices: draw(8),
      }
    }
  }

  if ((shieldRes.headers.get('content-type') ?? '').includes('image/svg+xml')) {
    const emblemPool = shuffleSeeded(
      countries.filter(
        (c) => c.names && c.code.toUpperCase() !== code && !EXCLUDED_TERRITORIES.has(c.code.toUpperCase()),
      ),
      date,
    )
    const emblemCodes = [code]
    for (const c of emblemPool) {
      if (emblemCodes.length >= 8) break
      const res = await fetch(CDN + 'common/shields/' + c.code.toLowerCase() + '.svg', {
        method: 'HEAD',
        signal: AbortSignal.timeout(10000),
      })
      if ((res.headers.get('content-type') ?? '').includes('image/svg+xml')) emblemCodes.push(c.code.toUpperCase())
    }
    bonus.emblem = { choices: shuffleSeeded(emblemCodes, date + '-emblems') }
  }

  const langList = countryData.languageData?.languages ?? []
  if (langList.length === 2) {
    const byCode = new Map(languages.map((l) => [l.languageCode, l]))
    const targetLangs = langList
      .map((l) => {
        const meta = byCode.get(l.languageCode)
        return meta
          ? {
              code: l.languageCode,
              name: meta.names?.en || l.languageCode,
              percentage: l.percentage,
              phrase: meta.phrases?.myNameIs,
            }
          : null
      })
      .filter(Boolean)
    if (targetLangs.length === 2) {
      const targetSet = new Set(targetLangs.map((l) => l.code))
      const others = shuffleSeeded(
        languages.filter((l) => !targetSet.has(l.languageCode)),
        'language-options-' + date,
      )
        .slice(0, 6)
        .map((l) => ({ code: l.languageCode, name: l.names?.en || l.languageCode }))
      bonus.spokenLanguages = {
        languages: targetLangs,
        choices: shuffleSeeded(
          [...others, ...targetLangs.map(({ code: c, name }) => ({ code: c, name }))],
          'language-all-' + date,
        ),
      }
    }
  }

  if (countryData.gdpPerCapita) {
    const gdp = { perCapita: countryData.gdpPerCapita, bracket: worldleGdpBracket(countryData.gdpPerCapita) }
    const withGdp = borderData.filter((b) => b?.gdpPerCapita)
    if (withGdp.length >= 3) {
      const picked = shuffleSeeded(withGdp, date).slice(0, 3)
      // Neighbours first, as the publisher reduces over them, so a tie goes to the first neighbour.
      const all = [...picked, countryData].map((c) => ({
        code: c.code.toUpperCase(),
        name: c.name,
        gdpPerCapita: c.gdpPerCapita,
      }))
      const highest = all.reduce((best, cur) => (cur.gdpPerCapita > best.gdpPerCapita ? cur : best))
      gdp.comparisonCountries = all
      gdp.highestCode = highest.code
    }
    bonus.gdp = gdp
  }

  const hasCurrency = Boolean(
    countryData.currencyData?.name?.trim() && countryData.currencyData?.nameChoices?.some((c) => c?.trim()),
  )
  if (countryData.population || hasCurrency) {
    const pc = {}
    if (countryData.population) {
      pc.population = { value: countryData.population, ...worldlePopulationBracket(countryData.population) }
    }
    if (hasCurrency) {
      const choices = countryData.currencyData.nameChoices.filter((c) => c?.trim())
      if (!choices.some((c) => c.toLowerCase() === countryData.currencyData.name.toLowerCase())) {
        choices.push(countryData.currencyData.name)
      }
      pc.currency = { name: countryData.currencyData.name, choices: shuffleSeeded(choices, date + '-currency-choices') }
    }
    bonus.populationCurrency = pc
  }

  const popCities = cities
    .filter((c) => c.countryCode === code && c.population)
    .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
    .slice(0, 4)
  if (popCities.length === 4) {
    bonus.populousCities = popCities.map((c) => ({
      index: c.index,
      name: c.names?.en || c.name,
      population: c.population,
    }))
  }

  if (countryData.size > 0) {
    const candidates = nearest.filter(
      (c) => c.code.toUpperCase() !== code && !EXCLUDED_TERRITORIES.has(c.code.toUpperCase()),
    )
    const sized = (
      await Promise.all(candidates.map((c) => readOptional(CDN + 'common/countries/' + c.code.toLowerCase() + '.json')))
    )
      .filter((c) => c?.size > 0)
      .sort((a, b) => Math.abs(a.size - countryData.size) - Math.abs(b.size - countryData.size))
    if (sized.length > 0) {
      const other = sized[0]
      const pair = shuffleSeeded(
        [
          { code, name: countryData.name, size: countryData.size },
          { code: other.code.toUpperCase(), name: other.name, size: other.size },
        ],
        date,
      )
      // The publisher reduces over the shuffled pair, so a tie goes to the second.
      bonus.area = { choices: pair, largestCode: pair.reduce((a, b) => (a.size > b.size ? a : b)).code }
    }
  }

  return bonus
}

const [game, date = siteDay()] = process.argv.slice(2)
if (!validDay(date) || date > siteDay()) throw new Error('Expected a released YYYY-MM-DD')
const stamp = Date.parse(date)

/** Fetches a public source, checking HTTP status before parsing its body. */
async function read(url, json = true) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(url + ' returned HTTP ' + r.status)
  return json ? r.json() : r.text()
}

let sourceUrl, payload, editionId
switch (game) {
  case 'worldle': {
    sourceUrl = 'https://cdn-assets.teuteuf.fr/data/worldle/games/' + date.slice(0, 4) + '/' + date + '.json'
    payload = await read(sourceUrl)
    if (!/^[A-Z]{2}$/.test(payload.countryCode)) throw new Error('Worldle country missing')
    payload.bonus = await buildWorldleBonus(date, payload)
    editionId = date
    break
  }
  case 'travle': {
    sourceUrl = 'https://travle.earth/'
    const html = await read(sourceUrl, false)
    // Reads the route's fields one by one, since a route that bans countries adds `avoid:[...]` to it.
    const found = html.match(/gameID:"countries"[^{}]*route:\{([^{}]*)\},hardMode:false,puzzleIx:(\d+)/)
    const field = (re) => found?.[1].match(re)?.[1]
    const route = [, field(/start:"([A-Z0-9]{3})"/), field(/target:"([A-Z0-9]{3})"/), field(/dist:(\d+)/), found?.[2]]
    const avoid = (field(/avoid:\[([^\]]*)\]/) ?? '').match(/[A-Z0-9]{3}/g) ?? []
    if (!route[1] || !route[2] || !route[3] || Number(route[4]) !== (stamp - Date.parse('2022-12-14')) / 86400000)
      throw new Error('Travle returned a different route date or format')
    editionId = Number(route[4])
    const adjacency = await read(sourceUrl + 'data/countries/adjacency.json')
    if (![route[1], route[2]].every((code) => Object.keys(adjacency).some((id) => id.split('#')[0] === code)))
      throw new Error('Missing Travle endpoint')
    payload = {
      start: route[1],
      target: route[2],
      distance: Number(route[3]),
      adjacency,
      ...(avoid.length && { avoid }),
    }
    break
  }
  case 'maptap': {
    const d = new Date(stamp)
    const key = d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }) + d.getUTCDate()
    sourceUrl = 'https://maptap.gg/data/this_day_in_history/' + key + '.js'
    const publisherScript = ts.createSourceFile('edition.js', await read(sourceUrl, false), ts.ScriptTarget.Latest)
    payload = {}
    for (const statement of publisherScript.statements) {
      const expr = statement.expression
      if (
        expr &&
        ts.isBinaryExpression(expr) &&
        expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ['cities', 'readOrder', 'globeOverlays'].includes(expr.left.text)
      )
        payload[expr.left.text] = literal(expr.right)
    }
    // An edition file with no read order plays its cities in the order listed.
    payload.readOrder ??= payload.cities?.map((city) => city.id)
    if (
      payload.readOrder?.length !== 5 ||
      new Set(payload.readOrder).size !== 5 ||
      !payload.readOrder.every(
        (id) =>
          typeof id === 'string' &&
          id.startsWith(date + '-') &&
          payload.cities.some((city) => city.id === id && Number.isFinite(city.lat) && Number.isFinite(city.lng)),
      )
    )
      throw new Error('MapTap round dates, coordinates or order do not match')
    payload.scoring = await read('https://maptap.gg/data/scoring-config.json')
    editionId = (stamp - Date.parse('2024-06-21')) / 86400000
    break
  }
  default:
    throw new Error('Expected worldle, travle or maptap')
}
await savePublisherEdition(game, date, {
  format: 'publisher-edition/v1',
  game,
  sourceDate: date,
  sourceUrl,
  editionId,
  payload,
})
console.log(game, date, editionId)
