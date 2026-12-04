/**
 * Works out MapTap's score floor for a tap: the publisher lifts a round's score when the tap lands in the target's
 * country (or, on land, its continent). Ported from maptap.gg's `js/geography.js` (smallest containing country,
 * US states) and `js/continent-progress.js` (`getContinentFromCoords`), read 2026-11-29. Server only, since it
 * needs the publisher's country and state outlines in `data/maptap/regions.json`.
 */

import type { MapTapEdition } from './publisher-editions/formats'
import { MAPTAP_FLOOR_CAP } from './maptap'

/** A country or state with its polygons, each a list of rings of `[lng, lat]` points with the outer ring first. */
export type MapTapRegion = { name: string; polys: number[][][][]; area?: number }
export type MapTapRegions = { countries: MapTapRegion[]; states: MapTapRegion[] }
/** The publisher's live floors, from `maptap.gg/data/scoring-config.json` (version 2, 2026-06-19). */
const MAPTAP_FLOORS = { countryFloor: 25, continentFloor: 10, scoreCap: MAPTAP_FLOOR_CAP }

const MIDDLE_EAST_RE =
  /\b(?:israel|jerusalem|tel aviv|turkey|ankara|istanbul|iran|tehran|iraq|baghdad|saudi|riyadh|jordan|amman|lebanon|beirut|syria|damascus|yemen|sanaa|oman|muscat|qatar|doha|bahrain|manama|kuwait|emirates|dubai|abu dhabi|palestine|gaza)\b/
const OCEANIA_RE =
  /\b(?:papua new guinea|solomon islands|marshall islands|micronesia|tuvalu|nauru|naoero|palau|kiribati|fiji|vanuatu|samoa|tonga)\b/
const NORTH_AFRICA_RE = /\b(?:algeria|morocco|tunisia|libya|western sahara|sudan|eritrea|ethiopia|egypt|cairo)\b/

const CONTINENT_BOUNDS = [
  ['Europe', 35, 71, -25, 40],
  ['Africa', -35, 37, -20, 55],
  ['Asia', -10, 77, 60, 180],
  ['Oceania', -50, 0, 110, 180],
  ['North_America', 7, 84, -170, -50],
  ['South_America', -56, 13, -82, -34],
] as const

/** Tests whether coordinates inside the West Asia box lie west of the Red Sea in Africa. */
function isWestOfRedSea(lat: number, lng: number): boolean {
  return lat <= 31.7 && lng < 32.6 + 0.62 * Math.max(0, 30 - lat)
}

/** Tests whether coordinates in the North/South America overlap lie on South American territory. */
function isNorthernSouthAmerica(lat: number, lng: number): boolean {
  if (lat >= 12.4 && lat <= 13.5 && lng >= -81.9 && lng <= -81.2) return true
  if (lat < 7 || lat > 13 || lng < -77.4 || lng > -50) return false
  if (lat < 10) return true
  if (lng >= -62.0) return false
  if (lat < 11.0) return true
  if (lat < 12.0 && lng > -68.0) return true
  if (lat < 11.8 && lng > -69.6) return true
  if (lat <= 12.2 && lng >= -70.5 && lng < -69.6) return true
  if (lat <= 12.5 && lng >= -75.0 && lng < -70.5) return true
  return false
}

/** Determines MapTap's continent key from coordinates and an optional location or country name hint. */
export function maptapContinent(lat: number, lng: number, name = ''): string | null {
  if (name) {
    const lower = name.toLowerCase()
    if (MIDDLE_EAST_RE.test(lower)) return 'Middle_East'
    if (OCEANIA_RE.test(lower)) return 'Oceania'
    if (NORTH_AFRICA_RE.test(lower)) return 'Africa'
  }
  if (lat >= 12 && lat <= 42 && lng >= 25 && lng <= 63) {
    return isWestOfRedSea(lat, lng) ? 'Africa' : 'Middle_East'
  }
  if (isNorthernSouthAmerica(lat, lng)) return 'South_America'
  for (const [continent, latMin, latMax, lngMin, lngMax] of CONTINENT_BOUNDS) {
    if (lat >= latMin && lat <= latMax && lng >= lngMin && lng <= lngMax) return continent
  }
  if (lat >= 10 && lat <= 30 && lng >= -90 && lng <= -60) return 'North_America'
  if (lat >= -20 && lat <= 20 && (lng > 150 || lng < -150)) return 'Oceania'
  if (lat > 50 && lng >= 40 && lng <= 60) return 'Europe'
  if (lat > 71 && lat <= 85 && lng >= -25 && lng <= 40) return 'Europe'
  if (lat >= -56 && lat < 7 && lng >= -120 && lng < -82) return 'South_America'
  if (lat >= -50 && lat < -20 && (lng > 150 || lng < -150)) return 'Oceania'
  if (lat >= -35 && lat <= 13 && lng > -34 && lng < -20) return 'South_America'
  if (lat >= -25 && lat <= -3 && lng > 55 && lng <= 64) return 'Africa'
  if (lng >= 40 && lng <= 180) return 'Asia'
  if (lng >= -180 && lng <= -120 && lat >= 0) return 'Asia'
  if (lat >= 14 && lat <= 18 && lng >= -26 && lng <= -22) return 'Africa'
  if (lat >= 36 && lat <= 40 && lng >= -32 && lng <= -24) return 'Europe'
  if (lat >= -42 && lat <= -36 && lng >= -15 && lng <= -9) return 'Africa'
  if (lat >= -30 && lat <= -5 && lng >= -155 && lng < -120) return 'Oceania'
  if (lat >= 59 && lat <= 84 && lng >= -75 && lng <= -10) return 'North_America'
  if (lat >= -72 && lat <= -55 && lng >= -80 && lng <= -50) return 'South_America'
  if (lat >= -80 && lat < -60 && lng >= -65 && lng <= -10) return 'South_America'
  if (lat >= -80 && lat < -60 && (lng >= 160 || lng <= -140)) return 'Oceania'
  return null
}

/** Tests whether a point is inside 1 ring by ray casting, as the publisher's `_ringContains` does. */
function inRing(lat: number, lng: number, ring: number[][]): boolean {
  if (ring.length < 3) return false
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number]
    const [xj, yj] = ring[j] as [number, number]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Tests whether a point is inside any polygon of a region: inside the outer ring and outside every hole. */
function inRegion(lat: number, lng: number, { polys }: MapTapRegion): boolean {
  return polys.some(
    ([outer, ...holes]) => !!outer && inRing(lat, lng, outer) && !holes.some((h) => inRing(lat, lng, h)),
  )
}

/** Returns a region's bounding-box area in square degrees over all its polygons, cached, to break overlaps. */
function boxArea(region: MapTapRegion): number {
  if (region.area !== undefined) return region.area
  let [minLat, maxLat, minLng, maxLng] = [90, -90, 180, -180]
  for (const poly of region.polys)
    for (const ring of poly)
      for (const [lng, lat] of ring as [number, number][]) {
        if (lat < minLat) minLat = lat
        if (lat > maxLat) maxLat = lat
        if (lng < minLng) minLng = lng
        if (lng > maxLng) maxLng = lng
      }
  return (region.area = (maxLat - minLat) * (maxLng - minLng))
}

/**
 * Returns the country a point is in, or null at sea. Any US state hit means USA, since the coarse country outlines
 * misplace towns near the US border. Otherwise the smallest containing country wins, so an enclave beats the
 * country around it.
 */
export function maptapCountryAt(lat: number, lng: number, { countries, states }: MapTapRegions): string | null {
  if (states.some((s) => inRegion(lat, lng, s))) return 'USA'
  let best: MapTapRegion | null = null
  for (const c of countries) if (inRegion(lat, lng, c) && (!best || boxArea(c) < boxArea(best))) best = c
  return best?.name ?? null
}

/**
 * Returns the floor a tap earns against a point target: the country floor in the target's country, the continent
 * floor on land in its continent, else 0. A country-only, state-only or region-only target has no floor.
 */
export function maptapFloor(
  tap: { lat: number; lng: number },
  city: {
    lat: number
    lng: number
    name?: string
    isCountryOnly?: unknown
    isStateOnly?: unknown
    isRegionOnly?: unknown
  },
  regions: MapTapRegions,
  config: NonNullable<MapTapEdition['scoring']>['roundScoring'] = MAPTAP_FLOORS,
): number {
  if (city.isCountryOnly || city.isStateOnly || city.isRegionOnly) return 0
  const [to, from] = [maptapCountryAt(city.lat, city.lng, regions), maptapCountryAt(tap.lat, tap.lng, regions)]
  if (!from) return 0
  if (to === from) return config.countryFloor
  const land = maptapContinent(city.lat, city.lng, to || city.name || '')
  return land && land === maptapContinent(tap.lat, tap.lng, from) ? config.continentFloor : 0
}
