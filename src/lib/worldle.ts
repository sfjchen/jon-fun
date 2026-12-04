/**
 * Replays Worldle country guesses with distance, bearing, proximity and 6-guess scoring. Rules checked against the
 * publisher's bundle worldle.teuteuf.fr/static/js/main.149697a5.js (see tests/worldle.test.ts).
 * Country aliases and city indexes come from the public common/countries.json and common/cities.json files.
 */

import type { WorldleBonus } from './publisher-editions/formats'
import cityNames from '../../data/worldle/city-names.json'
import aliases from '../../data/worldle/country-aliases.json'
import countries from '../../data/worldle/countries.json'

export const WORLDLE_MAX_GUESSES = 6
export const WORLDLE_MAX_DISTANCE = 20_000_000
export const WORLDLE_RUN_PREFIX = 'worldle:v1'
export const WORLDLE_CAPITAL_EXCLUDED = ['VA', 'MC', 'MO', 'SG', 'HK', 'GI'] as const
export const WORLDLE_CAPITAL_NAME_MAX_GUESSES = 3
export const WORLDLE_ORIENTATION_DIRECTION_TOLERANCE_DEG = 36
export const WORLDLE_FLAG_MAX_GUESSES = 3
export const WORLDLE_EMBLEM_MAX_GUESSES = 3
export const WORLDLE_TRIVIA_PASS_MIN = 2
export const WORLDLE_LANDMARK_MAX_GUESSES = 2
export const WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES = 3
export const WORLDLE_LANGUAGE_PHRASE_MAX_GUESSES = 2
export const WORLDLE_GDP_NUMBER_MAX_GUESSES = 2
export const WORLDLE_GDP_COMPARISON_MAX_GUESSES = 1
export const WORLDLE_POPULATION_MAX_GUESSES = 1
export const WORLDLE_CURRENCY_MAX_GUESSES = 1
export const WORLDLE_AREA_MAX_GUESSES = 1
export const WORLDLE_GDP_THRESHOLDS = [1000, 2499, 7499, 19_999, 39_999, 59_999, 89_999, 90_000] as const
export const WORLDLE_GDP_BRACKETS = [
  '< $1K',
  '$1K - $2.5K',
  '$2.5K - $7.5K',
  '$7.5K - $20K',
  '$20K - $40K',
  '$40K - $60K',
  '$60K - $90K',
  '$90K+',
] as const
const EARTH_RADIUS = 6_378_137
const COMPASS: readonly WorldleDirection[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

export type WorldleCountry = {
  code: string
  name: string
  latitude: number
  longitude: number
}

export type WorldleDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'

export const WORLDLE_ARROW: Record<WorldleDirection, string> = {
  N: '⬆️',
  NE: '↗️',
  E: '➡️',
  SE: '↘️',
  S: '⬇️',
  SW: '↙️',
  W: '⬅️',
  NW: '↖️',
}

export type WorldleAttempt = {
  code: string
  name: string
  distance: number
  direction: WorldleDirection
  proximity: number
}

export const WORLDLE_COUNTRIES: readonly WorldleCountry[] = countries

const COUNTRY_BY_CODE = new Map(WORLDLE_COUNTRIES.map((country) => [country.code, country]))
const COUNTRY_ALIASES: Partial<Record<string, string[]>> = aliases
const CITY_BY_NAME: Partial<Record<string, number>> = cityNames

/** Matches a submitted territory name against the publisher's name and translations, ignoring case and outer spaces. */
export function resolveWorldleCountry(raw: string): WorldleCountry | undefined {
  const guess = raw.trim().toUpperCase()
  return WORLDLE_COUNTRIES.find(
    (country) =>
      country.name.toUpperCase() === guess ||
      COUNTRY_ALIASES[country.code]?.some((name) => name.toUpperCase() === guess),
  )
}

/** Returns the browser storage key for one day's Worldle run. */
export function worldleRunKey(day: string): string {
  return `${WORLDLE_RUN_PREFIX}:${day}:${day}`
}

/** Returns the territory metadata for an ISO-like two-letter code. */
export function worldleCountry(code: string): WorldleCountry | undefined {
  return COUNTRY_BY_CODE.get(code.trim().toUpperCase())
}

/** Returns the publisher's silhouette SVG URL for a territory code. */
export function worldleShapeUrl(code: string): string {
  return `https://cdn-assets.teuteuf.fr/data/common/country-shapes/${code.toLowerCase()}.svg`
}

/** Computes spherical surface distance in meters matching Worldle's geolib calculation. */
export function worldleDistance(from: WorldleCountry, to: WorldleCountry): number {
  if (from.code === to.code) return 0
  const rad = Math.PI / 180
  const lat1 = from.latitude * rad
  const lat2 = to.latitude * rad
  const dLon = (to.longitude - from.longitude) * rad
  const cos = Math.min(
    1,
    Math.max(-1, Math.sin(lat1) * Math.sin(lat2) + Math.cos(lat1) * Math.cos(lat2) * Math.cos(dLon)),
  )
  return Math.round(Math.acos(cos) * EARTH_RADIUS)
}

/** Computes the 8-point rhumb-line compass direction from a guess to the target territory. */
export function worldleDirection(from: WorldleCountry, to: WorldleCountry): WorldleDirection {
  const rad = Math.PI / 180
  const lat1 = from.latitude * rad
  const lat2 = to.latitude * rad
  let dLon = (to.longitude - from.longitude) * rad
  if (Math.abs(dLon) > Math.PI) {
    dLon = dLon > 0 ? -(2 * Math.PI - dLon) : 2 * Math.PI + dLon
  }
  const dPhi = Math.log(Math.tan(lat2 / 2 + Math.PI / 4) / Math.tan(lat1 / 2 + Math.PI / 4))
  const bearing = ((Math.atan2(dLon, dPhi) * 180) / Math.PI + 360) % 360
  return COMPASS[Math.round(bearing / 45) % 8]!
}

/** Converts a distance in meters into Worldle's integer proximity percentage (0 to 100). */
export function worldleProximity(distanceMeters: number): number {
  return Math.floor((Math.max(WORLDLE_MAX_DISTANCE - distanceMeters, 0) / WORLDLE_MAX_DISTANCE) * 100)
}

/** Formats a proximity percentage as five Worldle emoji squares. */
export function worldleSquares(proximity: number): string {
  const green = Math.floor(proximity / 20)
  const yellow = proximity - 20 * green >= 10 ? 1 : 0
  return '🟩'.repeat(green) + '🟨'.repeat(yellow) + '⬛'.repeat(5 - green - yellow)
}

/**
 * Replays ordered Worldle country-code guesses against a target territory. Scores 7 minus guess count on a win (6
 * down to 1) and 0 on a 6-guess loss, or returns an error message when the run is invalid or unfinished.
 */
export function replayWorldle(
  targetCode: string,
  guesses: readonly string[],
): { score: number; solved: boolean; attempts: WorldleAttempt[] } | string {
  const target = worldleCountry(targetCode)
  if (!target) return 'Unknown Worldle target territory'
  if (guesses.length === 0 || guesses.length > WORLDLE_MAX_GUESSES) {
    return 'Worldle needs 1 to 6 guesses'
  }
  const seen = new Set<string>()
  const attempts: WorldleAttempt[] = []
  let solved = false
  for (const [i, raw] of guesses.entries()) {
    if (solved) return 'Worldle cannot accept guesses after solving'
    const guess = worldleCountry(raw)
    if (!guess) return `Unknown Worldle country: ${raw}`
    if (seen.has(guess.code)) return `Duplicate Worldle guess: ${guess.code}`
    seen.add(guess.code)
    const distance = worldleDistance(guess, target)
    attempts.push({
      code: guess.code,
      name: guess.name,
      distance,
      direction: worldleDirection(guess, target),
      proximity: worldleProximity(distance),
    })
    if (guess.code === target.code) {
      solved = true
      if (i !== guesses.length - 1) return 'Worldle cannot accept guesses after solving'
    }
  }
  if (!solved && guesses.length < WORLDLE_MAX_GUESSES) return 'Worldle run is unfinished'
  return {
    score: solved ? WORLDLE_MAX_GUESSES + 1 - guesses.length : 0,
    solved,
    attempts,
  }
}

export type WorldleBonusMoves = {
  neighbours?: readonly string[] | undefined
  capital?: { names?: readonly string[] | undefined; pins?: readonly string[] | undefined } | undefined
  orientation?: { directionAngle?: number | undefined; distanceKm?: number | undefined } | undefined
  flag?: readonly string[] | undefined
  trivia?: { facts?: string | undefined; general?: string | undefined; history?: string | undefined } | undefined
  landmark?: { imageCodes?: readonly number[] | undefined; names?: readonly string[] | undefined } | undefined
  emblem?: readonly string[] | undefined
  spokenLanguages?:
    | {
        spoken?: readonly string[] | undefined
        phrases?: readonly { languageCode: string; phrase: string }[] | undefined
      }
    | undefined
  gdp?: { brackets?: readonly string[] | undefined; comparisonCode?: string | undefined } | undefined
  populationCurrency?: { populationBracket?: string | undefined; currencyName?: string | undefined } | undefined
  populousCities?: readonly number[] | undefined
  area?: string | undefined
}

export type WorldleBonusReplay = {
  passed: number
  emojis: string
  rounds: Record<string, boolean>
}

/** Returns the neighbours round try limit from border count (2496 `se`). */
export function worldleNeighboursMaxGuesses(borderCount: number): number {
  return Math.max(5, Math.ceil(1.5 * borderCount))
}

/** Returns the capital pinpoint round try limit from capital count (42087 `tf`). */
export function worldleCapitalPinpointMaxGuesses(capitalCount: number): number {
  return capitalCount + 1
}

/** Returns the orientation distance tolerance in km (72999 `I`). */
export function worldleOrientationDistanceToleranceKm(targetKm: number): number {
  return Math.max(25, Math.round(0.1 * targetKm))
}

/** Returns the upper bound for the publisher's orientation distance control. */
export function worldleOrientationMaxDistanceKm(targetKm: number): number {
  return Math.min(7000, Math.max(1400, Math.ceil((1.9 * targetKm) / 100) * 100))
}

/** Computes the shortest angular difference in degrees between two bearings (92391 `j`). */
export function worldleAngularDiff(a: number, b: number): number {
  const normA = ((a % 360) + 360) % 360
  const normB = ((b % 360) + 360) % 360
  const diff = Math.abs(normA - normB)
  return Math.min(diff, 360 - diff)
}

/** Normalizes a city name for capital matching (21068 `a`). */
export function normalizeWorldleCityName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[- '()]/g, '')
    .toLowerCase()
}

/** Resolves a typed city using the publisher's ordered city-name catalog. */
export function worldleCityIndex(name: string): number | undefined {
  const key = normalizeWorldleCityName(name)
  return Object.hasOwn(CITY_BY_NAME, key) ? CITY_BY_NAME[key] : undefined
}

/** Maps a GDP per capita value to Worldle's USD compact bracket label (954 `B`). */
export function worldleGdpBracket(gdpPerCapita: number): string {
  const idx = WORLDLE_GDP_THRESHOLDS.slice(0, 7).findIndex((t) => gdpPerCapita < t)
  return WORLDLE_GDP_BRACKETS[idx === -1 ? 7 : idx]!
}

/** Maps a population count to Worldle's bracket label and four choices (7580 `Zo`). */
export function worldlePopulationBracket(population: number): { bracket: string; choices: string[] } {
  const tiers: readonly { max: number; thresholds: readonly [number, number, number]; choices: string[] }[] = [
    { max: 1e4, thresholds: [25, 100, 2000], choices: ['Less than 25', '25 - 100', '100 - 2000', 'Over 2000'] },
    {
      max: 2_500_000,
      thresholds: [50_000, 500_000, 1_000_000],
      choices: ['< 50 thousand', '50 - 500 thousand', '500k - 1 million', '1+ million'],
    },
    {
      max: 1e7,
      thresholds: [3_000_000, 5_000_000, 8_000_000],
      choices: ['< 3 million', '3 - 5 million', '5 - 8 million', '8+ million'],
    },
    {
      max: 5e7,
      thresholds: [15_000_000, 25_000_000, 35_000_000],
      choices: ['< 15 million', '15 - 25 million', '25 - 35 million', '35+ million'],
    },
    {
      max: Infinity,
      thresholds: [60_000_000, 80_000_000, 100_000_000],
      choices: ['< 60 million', '60 - 80 million', '80 - 100 million', '100+ million'],
    },
  ]
  const tier = tiers.find((t) => population < t.max)!
  const [t0, t1, t2] = tier.thresholds
  const idx = population < t0 ? 0 : population < t1 ? 1 : population < t2 ? 2 : 3
  return { bracket: tier.choices[idx]!, choices: tier.choices }
}

/** Replays ordered unique guesses against a target set or single target, enforcing max tries and stop-on-solve. */
function replayChoiceGuesses(
  label: string,
  guesses: readonly string[],
  maxTries: number,
  allowed: ReadonlySet<string> | null,
  isHit: (norm: string) => boolean,
  neededHits: number,
  normalize: (s: string) => string = (s) => s.trim().toUpperCase(),
): boolean | string {
  if (guesses.length > maxTries) return `Too many ${label} guesses`
  const seen = new Set<string>()
  let hits = 0
  for (const [i, raw] of guesses.entries()) {
    const val = normalize(raw)
    if (!val) return `Empty ${label} guess`
    if (allowed && !allowed.has(val)) return `Invalid ${label} guess: ${raw}`
    if (seen.has(val)) return `Duplicate ${label} guess: ${raw}`
    seen.add(val)
    if (isHit(val)) hits += 1
    if (hits >= neededHits && i !== guesses.length - 1) return `Cannot guess ${label} after solving`
  }
  return hits >= neededHits
}

/**
 * Replays all submitted Worldle bonus rounds from raw player answers against the edition's stored bonus data.
 * Rejects moves for ineligible rounds, out-of-range inputs, duplicates or guesses after solving.
 */
export function replayWorldleBonus(
  bonus: WorldleBonus | undefined,
  countryCode: string,
  moves: WorldleBonusMoves,
): WorldleBonusReplay | string {
  const target = countryCode.trim().toUpperCase()
  const rounds: Record<string, boolean> = {}
  const emojis: string[] = []
  const isCapitalExcluded = (WORLDLE_CAPITAL_EXCLUDED as readonly string[]).includes(target)

  if (moves.neighbours !== undefined) {
    if (!bonus?.neighbours?.length) return 'Worldle neighbours round is not eligible'
    const targets = new Set(bonus.neighbours.map((c) => c.toUpperCase()))
    const maxTries = worldleNeighboursMaxGuesses(targets.size)
    if (moves.neighbours.length === 0 || moves.neighbours.length > maxTries) {
      return 'Worldle neighbours needs 1 to ' + maxTries + ' guesses'
    }
    const seen = new Set<string>()
    let hits = 0
    for (const [i, raw] of moves.neighbours.entries()) {
      const c = worldleCountry(raw)
      if (!c) return `Unknown Worldle neighbour: ${raw}`
      if (c.code === target) return 'Cannot guess target country in neighbours round'
      if (seen.has(c.code)) return `Duplicate neighbour guess: ${c.code}`
      seen.add(c.code)
      if (targets.has(c.code)) hits += 1
      if (hits === targets.size && i !== moves.neighbours.length - 1) {
        return 'Cannot guess neighbours after finding all'
      }
    }
    rounds.neighbours = hits === targets.size
    if (rounds.neighbours) emojis.push('🧭')
  }

  if (moves.capital !== undefined) {
    if (!bonus?.capital || isCapitalExcluded) return 'Worldle capital round is not eligible'
    let capEmoji = ''
    if (moves.capital.names !== undefined) {
      const indexes = moves.capital.names.map(worldleCityIndex)
      if (indexes.some((index) => index === undefined)) return 'Unknown Worldle city'
      const accepted = new Set(bonus.capital.capitals.map((c) => String(c.index)))
      const res = replayChoiceGuesses(
        'capital name',
        indexes.map(String),
        WORLDLE_CAPITAL_NAME_MAX_GUESSES,
        null,
        (v) => accepted.has(v),
        1,
      )
      if (typeof res === 'string') return res
      rounds.capitalName = res
      if (res) capEmoji += '⭐'
    }
    if (moves.capital.pins !== undefined) {
      const pin = bonus.capital.pinpoint
      if (!pin) return 'Worldle capital pinpoint round is not eligible'
      if (!rounds.capitalName && moves.capital.names?.length !== WORLDLE_CAPITAL_NAME_MAX_GUESSES) {
        return 'Finish the Worldle capital name before pinpointing'
      }
      const right = new Set(pin.rightIds)
      const allowed = new Set([...pin.rightIds, ...pin.wrongIds])
      const maxPins = worldleCapitalPinpointMaxGuesses(bonus.capital.capitals.length)
      const res = replayChoiceGuesses(
        'capital pin',
        moves.capital.pins,
        maxPins,
        allowed,
        (v) => right.has(v),
        right.size,
        (s) => s.trim(),
      )
      if (typeof res === 'string') return res
      rounds.capitalPinpoint = res
      if (res) capEmoji += '📍'
    }
    if (capEmoji) emojis.push(capEmoji)
  }

  if (moves.orientation !== undefined) {
    if (!bonus?.orientation || isCapitalExcluded) return 'Worldle orientation round is not eligible'
    let oriEmoji = ''
    if (moves.orientation.directionAngle !== undefined) {
      const angle = moves.orientation.directionAngle
      if (!Number.isFinite(angle) || angle < 0 || angle > 360) return 'Invalid orientation angle'
      const ok =
        worldleAngularDiff(angle, bonus.orientation.targetBearingDeg) <= WORLDLE_ORIENTATION_DIRECTION_TOLERANCE_DEG
      rounds.orientationDirection = ok
      if (ok) oriEmoji += '🗺️'
    }
    if (moves.orientation.distanceKm !== undefined) {
      if (moves.orientation.directionAngle === undefined) return 'Finish the Worldle direction before distance'
      const km = moves.orientation.distanceKm
      if (!Number.isFinite(km) || km < 0 || km > worldleOrientationMaxDistanceKm(bonus.orientation.targetDistanceKm)) {
        return 'Invalid orientation distance'
      }
      const tol = worldleOrientationDistanceToleranceKm(bonus.orientation.targetDistanceKm)
      const ok = Math.abs(km - bonus.orientation.targetDistanceKm) <= tol
      rounds.orientationDistance = ok
      if (ok) oriEmoji += '📏'
    }
    if (oriEmoji) emojis.push(oriEmoji)
  }

  if (moves.flag !== undefined) {
    if (!bonus?.flag) return 'Worldle flag round is not eligible'
    const allowed = new Set(bonus.flag.choices.map((c) => c.toUpperCase()))
    const res = replayChoiceGuesses('flag', moves.flag, WORLDLE_FLAG_MAX_GUESSES, allowed, (v) => v === target, 1)
    if (typeof res === 'string') return res
    rounds.flag = res
    if (res) emojis.push('🚩')
  }

  if (moves.trivia !== undefined) {
    if (!bonus?.trivia) return 'Worldle trivia round is not eligible'
    let correct = 0
    let pending = false
    for (const key of ['facts', 'general', 'history'] as const) {
      const ans = moves.trivia[key]
      const q = bonus.trivia[key]
      if (ans === undefined) {
        pending ||= q !== undefined
        continue
      }
      if (!q) return `Worldle trivia ${key} is not eligible`
      if (pending) return 'Finish the preceding Worldle trivia question first'
      if (!q.choices.includes(ans)) return `Invalid trivia ${key} choice: ${ans}`
      if (ans === q.answer) correct += 1
    }
    rounds.trivia = correct >= WORLDLE_TRIVIA_PASS_MIN
    if (rounds.trivia) emojis.push('🧠')
  }

  if (moves.landmark !== undefined) {
    if (!bonus?.landmark) return 'Worldle landmark round is not eligible'
    let lmEmoji = ''
    if (moves.landmark.imageCodes !== undefined) {
      const allowed = new Set(bonus.landmark.imageChoices.map((c) => String(c.landmarkCode)))
      const res = replayChoiceGuesses(
        'landmark image',
        moves.landmark.imageCodes.map(String),
        WORLDLE_LANDMARK_MAX_GUESSES,
        allowed,
        (v) => v === String(bonus.landmark!.landmarkCode),
        1,
        (s) => s,
      )
      if (typeof res === 'string') return res
      rounds.landmarkImage = res
      if (res) lmEmoji += '🗿'
    }
    if (moves.landmark.names !== undefined) {
      if (!rounds.landmarkImage && moves.landmark.imageCodes?.length !== WORLDLE_LANDMARK_MAX_GUESSES) {
        return 'Finish the Worldle landmark image before naming it'
      }
      const allowed = new Set(bonus.landmark.nameChoices.map((c) => c.name.trim().toLowerCase()))
      const ans = bonus.landmark.name.trim().toLowerCase()
      const res = replayChoiceGuesses(
        'landmark name',
        moves.landmark.names,
        WORLDLE_LANDMARK_MAX_GUESSES,
        allowed,
        (v) => v === ans,
        1,
        (s) => s.trim().toLowerCase(),
      )
      if (typeof res === 'string') return res
      rounds.landmarkName = res
      if (res) lmEmoji += '📜'
    }
    if (lmEmoji) emojis.push(lmEmoji)
  }

  if (moves.emblem !== undefined) {
    if (!bonus?.emblem) return 'Worldle emblem round is not eligible'
    const allowed = new Set(bonus.emblem.choices.map((c) => c.toUpperCase()))
    const res = replayChoiceGuesses('emblem', moves.emblem, WORLDLE_EMBLEM_MAX_GUESSES, allowed, (v) => v === target, 1)
    if (typeof res === 'string') return res
    rounds.emblem = res
    if (res) emojis.push('🛡️')
  }

  if (moves.spokenLanguages !== undefined) {
    if (!bonus?.spokenLanguages) return 'Worldle spoken languages round is not eligible'
    let langEmoji = ''
    const targetCodes = new Set(bonus.spokenLanguages.languages.map((l) => l.code.toLowerCase()))
    if (moves.spokenLanguages.spoken !== undefined) {
      const allowed = new Set(bonus.spokenLanguages.choices.map((c) => c.code.toLowerCase()))
      const res = replayChoiceGuesses(
        'spoken language',
        moves.spokenLanguages.spoken,
        WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES,
        allowed,
        (v) => targetCodes.has(v),
        targetCodes.size,
        (s) => s.trim().toLowerCase(),
      )
      if (typeof res === 'string') return res
      rounds.spokenLanguages = res
      if (res) langEmoji += '🔤'
    }
    if (moves.spokenLanguages.phrases !== undefined) {
      if (!rounds.spokenLanguages && moves.spokenLanguages.spoken?.length !== WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES) {
        return 'Finish the Worldle spoken-language guesses before matching phrases'
      }
      const pairs = moves.spokenLanguages.phrases
      if (pairs.length !== 2) return 'Language phrases requires 2 pairs'
      const expected = new Map(bonus.spokenLanguages.languages.map((l) => [l.code.toLowerCase(), l.phrase ?? '']))
      if ([...expected.values()].some((p) => !p)) return 'Language phrases are not available'
      const seenCodes = new Set<string>()
      let okCount = 0
      for (const pair of pairs) {
        const code = pair.languageCode.trim().toLowerCase()
        if (!expected.has(code) || seenCodes.has(code)) return `Invalid language phrase code: ${pair.languageCode}`
        seenCodes.add(code)
        if (pair.phrase === expected.get(code)) okCount += 1
      }
      rounds.spokenPhrase = okCount === 2
      if (rounds.spokenPhrase) langEmoji += '🗣️'
    }
    if (langEmoji) emojis.push(langEmoji)
  }

  if (moves.gdp !== undefined) {
    if (!bonus?.gdp) return 'Worldle GDP round is not eligible'
    let gdpEmoji = ''
    if (moves.gdp.brackets !== undefined) {
      const allowed = new Set(WORLDLE_GDP_BRACKETS.map((b) => b.toLowerCase()))
      const ans = bonus.gdp.bracket.toLowerCase()
      const res = replayChoiceGuesses(
        'GDP bracket',
        moves.gdp.brackets,
        WORLDLE_GDP_NUMBER_MAX_GUESSES,
        allowed,
        (v) => v === ans,
        1,
        (s) => s.trim().toLowerCase(),
      )
      if (typeof res === 'string') return res
      rounds.gdpNumber = res
      if (res) gdpEmoji += '💰'
    }
    if (moves.gdp.comparisonCode !== undefined) {
      if (!bonus.gdp.comparisonCountries || !bonus.gdp.highestCode) {
        return 'Worldle GDP comparison round is not eligible'
      }
      if (!rounds.gdpNumber && moves.gdp.brackets?.length !== WORLDLE_GDP_NUMBER_MAX_GUESSES) {
        return 'Finish the Worldle GDP bracket before comparing countries'
      }
      const allowed = new Set(bonus.gdp.comparisonCountries.map((c) => c.code.toUpperCase()))
      const choice = moves.gdp.comparisonCode.trim().toUpperCase()
      if (!allowed.has(choice)) return `Invalid GDP comparison country: ${moves.gdp.comparisonCode}`
      const ok = choice === bonus.gdp.highestCode.toUpperCase()
      rounds.gdpComparison = ok
      if (ok) gdpEmoji += '💸'
    }
    if (gdpEmoji) emojis.push(gdpEmoji)
  }

  if (moves.populationCurrency !== undefined) {
    if (!bonus?.populationCurrency) return 'Worldle population & currency round is not eligible'
    let pcEmoji = ''
    if (moves.populationCurrency.populationBracket !== undefined) {
      const pop = bonus.populationCurrency.population
      if (!pop) return 'Worldle population round is not eligible'
      if (!pop.choices.includes(moves.populationCurrency.populationBracket)) {
        return `Invalid population bracket: ${moves.populationCurrency.populationBracket}`
      }
      const ok = moves.populationCurrency.populationBracket === pop.bracket
      rounds.population = ok
      if (ok) pcEmoji += '👫'
    }
    if (moves.populationCurrency.currencyName !== undefined) {
      if (bonus.populationCurrency.population && moves.populationCurrency.populationBracket === undefined) {
        return 'Finish the Worldle population question before currency'
      }
      const cur = bonus.populationCurrency.currency
      if (!cur) return 'Worldle currency round is not eligible'
      const allowed = new Set(cur.choices.map((c) => c.trim().toLowerCase()))
      const guess = moves.populationCurrency.currencyName.trim().toLowerCase()
      if (!allowed.has(guess)) return `Invalid currency choice: ${moves.populationCurrency.currencyName}`
      const ok = guess === cur.name.trim().toLowerCase()
      rounds.currency = ok
      if (ok) pcEmoji += '🪙'
    }
    if (pcEmoji) emojis.push(pcEmoji)
  }

  if (moves.populousCities !== undefined) {
    if (!bonus?.populousCities?.length) return 'Worldle populous cities round is not eligible'
    const expected = bonus.populousCities
    if (moves.populousCities.length !== expected.length) return 'Populous cities requires 4 ordered indices'
    const allowed = new Set(expected.map((c) => c.index))
    const seen = new Set<number>()
    for (const idx of moves.populousCities) {
      if (!allowed.has(idx) || seen.has(idx)) return `Invalid or duplicate city index: ${idx}`
      seen.add(idx)
    }
    const popByIdx = new Map(expected.map((c) => [c.index, c.population]))
    const ok = moves.populousCities.every((idx, i) => popByIdx.get(idx) === expected[i]!.population)
    rounds.populousCities = ok
    if (ok) emojis.push('🏙')
  }

  if (moves.area !== undefined) {
    if (!bonus?.area) return 'Worldle area round is not eligible'
    const allowed = new Set(bonus.area.choices.map((c) => c.code.toUpperCase()))
    const choice = moves.area.trim().toUpperCase()
    if (!allowed.has(choice)) return `Invalid area choice: ${moves.area}`
    const ok = choice === bonus.area.largestCode.toUpperCase()
    rounds.area = ok
    if (ok) emojis.push('📐')
  }

  return {
    passed: Object.values(rounds).filter(Boolean).length,
    emojis: emojis.join(''),
    rounds,
  }
}

/**
 * Returns the publisher's rotation-mode transform for a day: an angle of 360 times the first draw of seedrandom's
 * alea generator seeded with the YYYY-MM-DD day, and the scale that keeps the rotated square inside its frame.
 */
export function worldleRotation(day: string): { angle: number; scale: number } {
  let n = 0xefc8249d
  const mash = (data: string) => {
    for (let i = 0; i < data.length; i++) {
      n += data.charCodeAt(i)
      let h = 0.02519603282416938 * n
      n = h >>> 0
      h -= n
      h *= n
      n = h >>> 0
      h -= n
      n += h * 0x100000000
    }
    return (n >>> 0) * 2.3283064365386963e-10
  }
  const s = [mash(' '), mash(' '), mash(' ')].map((v) => {
    const r = v - mash(day)
    return r < 0 ? r + 1 : r
  })
  const t = 2091639 * s[0]! + 2.3283064365386963e-10
  const angle = 360 * (t - (t | 0))
  return { angle, scale: 1 / (Math.cos(((45 - (angle % 90)) * Math.PI) / 180) * Math.SQRT2) }
}

/**
 * Formats the share summary for a completed Worldle edition like the publisher's own text: header with the edition
 * number (days since 2022-01-21), DD.MM.YYYY date, guess count, best proximity and a mark for blind (🙈) or rotation
 * (🌀) mode, the streak line when a streak is given, one row of squares plus direction arrow (a party popper on the
 * hit) per guess, and the bonus emoji line.
 */
export function worldleShareText(
  puzzle: { date: string; countryCode: string },
  guesses: readonly string[],
  opts: { bonus?: string; streak?: number; hidden?: boolean; rotated?: boolean } = {},
): string {
  const replayed = replayWorldle(puzzle.countryCode, guesses)
  if (typeof replayed === 'string') return ''
  const num = Math.floor((Date.parse(puzzle.date) - Date.parse('2022-01-21')) / 86_400_000)
  const [y, m, d] = puzzle.date.split('-')
  const best = Math.max(...replayed.attempts.map((a) => a.proximity))
  const rows = replayed.attempts.map(
    (a) => worldleSquares(a.proximity) + (a.distance === 0 ? '🎉' : WORLDLE_ARROW[a.direction]),
  )
  const n = replayed.solved ? guesses.length : 'X'
  const mode = opts.hidden ? ' 🙈' : opts.rotated ? ' 🌀' : ''
  return [
    `#Worldle #${num} (${d}.${m}.${y}) ${n}/${WORLDLE_MAX_GUESSES} (${best}%)${mode}`,
    ...(opts.streak !== undefined ? [`🔥 Current Win Streak: ${opts.streak} days`] : []),
    ...rows,
    ...(opts.bonus ? [opts.bonus] : []),
    'sfjc.dev/games/worldle',
  ].join('\n')
}
