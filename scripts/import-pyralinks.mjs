/**
 * Captures one dated Pyralinks edition (Pyraphemes or PyrithmeticPlus) from pyralinks.com
 * and saves it as a publisher-edition/v1 sheet.
 */
import { inflateRawSync } from 'node:zlib'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const BASE = 'https://www.pyralinks.com'
const day = process.argv[2] ?? siteDay()
if (!validDay(day) || day > siteDay()) throw new Error('Expected a released Pyralinks date')

/** Extracts the first file's text from a single-entry zip buffer. */
function unzipFirstText(buf) {
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error('Invalid zip header')
  const method = buf.readUInt16LE(8)
  const compSize = buf.readUInt32LE(18)
  const nameLen = buf.readUInt16LE(26)
  const extraLen = buf.readUInt16LE(28)
  const start = 30 + nameLen + extraLen
  const data = buf.subarray(start, start + compSize)
  if (method === 0) return data.toString('utf8')
  if (method === 8) return inflateRawSync(data).toString('utf8')
  throw new Error(`Unsupported zip compression method: ${method}`)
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

let category = null
let zipRelPath = null
for (const cat of ['pyraphemes', 'pyrithmeticPlus']) {
  const key = `${cat}:${day}`
  if (daily[key]) {
    category = cat
    zipRelPath = daily[key]
    break
  }
}
if (!category || !zipRelPath) throw new Error(`No Pyralinks entry for ${day}`)

const zipRes = await fetch(`${BASE}/puzzles/${zipRelPath}`, {
  headers: { Cookie: cookieHeader },
  signal: AbortSignal.timeout(15000),
})
if (!zipRes.ok) throw new Error(`Pyralinks puzzle zip returned HTTP ${zipRes.status}`)
const zipBuf = Buffer.from(await zipRes.arrayBuffer())
const csv = unzipFirstText(zipBuf).trim()
const parts = csv.split('|').map((s) => s.trim())

let nodes
let operators
if (category === 'pyraphemes') {
  if (parts.length < 15) throw new Error(`Expected 15 parts in pyraphemes CSV, got ${parts.length}`)
  nodes = parts.slice(0, 15).map((part, idx) => {
    if (idx === 0) return { text: part }
    const colon = part.indexOf(':')
    if (colon === -1) return { text: part }
    return { text: part.slice(0, colon), clue: part.slice(colon + 1) }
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
    nodes,
    ...(operators ? { operators } : {}),
  },
})

await savePublisherEdition('pyralinks', day, sheet)
console.log('Archived Pyralinks', day, category, nodes[0].text)
