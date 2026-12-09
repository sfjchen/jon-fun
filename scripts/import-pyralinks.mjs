/**
 * Captures one dated Pyralinks edition (Pyraphemes or PyrithmeticPlus) from pyralinks.com
 * and saves it as a publisher-edition/v1 sheet. Checks manifest.daily first, then manifest.monthly.
 */
import { inflateRawSync } from 'node:zlib'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const BASE = 'https://www.pyralinks.com'
const day = process.argv[2] ?? siteDay()
const requestedCategory = process.argv[3]
if (!validDay(day) || day > siteDay()) throw new Error('Expected a released Pyralinks date')
if (requestedCategory && requestedCategory !== 'pyraphemes' && requestedCategory !== 'pyrithmeticPlus') {
  throw new Error('Expected Pyralinks category to be pyraphemes or pyrithmeticPlus')
}

/** Reads all entries from a ZIP buffer via its Central Directory. */
function readZipEntries(buf) {
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd === -1) throw new Error('Invalid zip directory')
  const cdSize = buf.readUInt32LE(eocd + 12)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  const entries = new Map()
  let pos = cdOffset
  while (pos < cdOffset + cdSize) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw new Error('Invalid central directory header')
    const method = buf.readUInt16LE(pos + 10)
    const compSize = buf.readUInt32LE(pos + 20)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    const localOffset = buf.readUInt32LE(pos + 42)
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Invalid local zip header')
    const lNameLen = buf.readUInt16LE(localOffset + 26)
    const lExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + lNameLen + lExtraLen
    const raw = buf.subarray(dataStart, dataStart + compSize)
    if (method === 0) entries.set(name, raw)
    else if (method === 8) entries.set(name, inflateRawSync(raw))
    else throw new Error(`Unsupported zip compression method: ${method}`)
    pos += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

/** Parses a monthDays range string like "1,5-8,12-15" into a set of day numbers. */
function parseMonthDays(spec) {
  const days = new Set()
  for (const part of String(spec).split(',')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const [a, b] = trimmed.split('-').map(Number)
    if (b === undefined) {
      if (Number.isInteger(a)) days.add(a)
    } else {
      for (let d = a; d <= b; d += 1) days.add(d)
    }
  }
  return days
}

/** Extracts the first file's text from a single-entry zip buffer. */
function unzipFirstText(buf) {
  const entries = readZipEntries(buf)
  const first = entries.values().next().value
  if (!first) throw new Error('Empty zip archive')
  return first.toString('utf8')
}

const cookieRes = await fetch(`${BASE}/api/issue-puzzle-cookie`, {
  method: 'POST',
  signal: AbortSignal.timeout(15000),
})
if (!cookieRes.ok) throw new Error(`Pyralinks cookie endpoint returned HTTP ${cookieRes.status}`)

const setCookies = cookieRes.headers.getSetCookie?.() ?? []
const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ')
if (!cookieHeader) throw new Error('Missing CloudFront puzzle cookies')

const manifestRes = await fetch(`${BASE}/puzzles/manifest.json`, {
  headers: { Cookie: cookieHeader },
  signal: AbortSignal.timeout(15000),
})
if (!manifestRes.ok) throw new Error(`Pyralinks manifest returned HTTP ${manifestRes.status}`)
const manifest = await manifestRes.json()
const daily = manifest.daily ?? {}
const monthly = manifest.monthly ?? {}
const monthDays = manifest.monthDays ?? {}

const categories = requestedCategory ? [requestedCategory] : ['pyraphemes', 'pyrithmeticPlus']
let category = null
let zipRelPath = null
let isMonthly = false
for (const cat of categories) {
  const key = `${cat}:${day}`
  if (daily[key]) {
    category = cat
    zipRelPath = daily[key]
    break
  }
}

if (!category) {
  const monthKey = day.slice(0, 7)
  const dayNum = Number(day.slice(8, 10))
  for (const cat of categories) {
    const mKey = `${cat}:${monthKey}`
    if (!monthly[mKey]) continue
    if (monthDays[mKey] && !parseMonthDays(monthDays[mKey]).has(dayNum)) continue
    category = cat
    zipRelPath = monthly[mKey]
    isMonthly = true
    break
  }
}
if (!category || !zipRelPath) throw new Error(`No Pyralinks entry for ${day}`)

const manifestKey = `${category}:${day}`
const maxGuesses =
  typeof manifest.maxGuesses?.[manifestKey] === 'number'
    ? manifest.maxGuesses[manifestKey]
    : category === 'pyraphemes' || category === 'pyrithmeticPlus'
      ? 4
      : 3

const zipRes = await fetch(`${BASE}/puzzles/${zipRelPath}`, {
  headers: { Cookie: cookieHeader },
  signal: AbortSignal.timeout(15000),
})
if (!zipRes.ok) throw new Error(`Pyralinks puzzle zip returned HTTP ${zipRes.status}`)
const zipBuf = Buffer.from(await zipRes.arrayBuffer())

let csv
if (isMonthly) {
  const outer = readZipEntries(zipBuf)
  const compactDay = day.replaceAll('-', '')
  const innerBuf = outer.get(`Puzzle_${compactDay}.zip`)
  if (!innerBuf) throw new Error(`Monthly archive ${zipRelPath} did not contain Puzzle_${compactDay}.zip`)
  csv = unzipFirstText(innerBuf).trim()
} else {
  csv = unzipFirstText(zipBuf).trim()
}
const parts = csv.split('|').map((s) => s.trim())

let nodes
let operators
if (category === 'pyraphemes') {
  if (parts.length < 15) throw new Error(`Expected 15 parts in pyraphemes CSV, got ${parts.length}`)
  nodes = parts.slice(0, 15).map((part, idx) => {
    const colon = part.indexOf(':')
    if (idx === 0) return { text: colon === -1 ? part : part.slice(0, colon) }
    if (colon === -1) return { text: part }
    const clue = part.slice(colon + 1)
    return clue ? { text: part.slice(0, colon), clue } : { text: part.slice(0, colon) }
  })
} else {
  if (parts.length < 22) throw new Error(`Expected 22 parts in pyrithmeticPlus CSV, got ${parts.length}`)
  nodes = parts.slice(0, 15).map((text) => ({ text }))
  operators = parts.slice(15, 22)
}

const sheet = validatePublisherEdition('pyralinks', day, {
  format: 'publisher-edition/v1',
  game: 'pyralinks',
  editionId: day,
  sourceDate: day,
  sourceUrl: `${BASE}/`,
  payload: {
    category,
    maxGuesses,
    nodes,
    ...(operators ? { operators } : {}),
  },
})

await savePublisherEdition('pyralinks', day, sheet)
console.log('Archived Pyralinks', day, category, nodes[0].text)
