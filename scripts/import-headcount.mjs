/**
 * Captures published Headcount past parties from headcountgame.com/archive/<number>
 * as publisher-edition/v1 sheets. Checks the archive number and date before saving.
 */
import { parse } from 'node-html-parser'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { headcountEdition } from '../src/lib/headcount.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { readPublisherEdition, savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const MONTHS = {
  Jan: '01',
  Feb: '02',
  Mar: '03',
  Apr: '04',
  May: '05',
  Jun: '06',
  Jul: '07',
  Aug: '08',
  Sep: '09',
  Oct: '10',
  Nov: '11',
  Dec: '12',
}
const base = 'https://headcountgame.com'
const requested = process.argv[2] ?? 'archive'
if (requested !== 'archive' && !validDay(requested)) throw new Error('Expected archive or YYYY-MM-DD')

/**
 * Parses "Headcount #39 — Nov 28" into { editionId: 39, date: "2026-11-28" }. The label has no year, so the date comes
 * from the publisher's 1 party a day since #1 on 2026-10-22, and the label's month and day must agree with it.
 */
export function parseArchiveLabel(label) {
  const match = label.match(/Headcount #(\d+)\s*[—-]\s*([A-Z][a-z]{2})\s+(\d{1,2})/)
  if (!match) return null
  const month = MONTHS[match[2]]
  if (!month) return null
  const editionId = Number(match[1])
  const date = new Date(Date.UTC(2026, 9, 21 + editionId)).toISOString().slice(0, 10)
  if (date.slice(5) !== `${month}-${String(Number(match[3])).padStart(2, '0')}`)
    throw new Error(`Headcount #${editionId} is labeled ${match[2]} ${match[3]}, not ${date} as its number gives`)
  return { editionId, date }
}

const ROOM_TYPES = {
  Kitchen: 'split',
  'Living Room': 'ranking',
  Backyard: 'typical',
  Basement: 'underdog',
  Rooftop: 'pie',
}

/** Fetches and parses a public Headcount HTML page. */
async function documentAt(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Headcount returned HTTP ' + response.status)
  return parse(await response.text())
}

/** Parses the five room sections of a Headcount archive page into a validated Party. */
export function parseHeadcountArchive(html, editionId, date) {
  const doc = parse(html)
  const title = doc.querySelector('title')?.text ?? ''
  if (!title.includes(`Headcount #${editionId}`)) {
    throw new Error(`Unexpected Headcount archive title for #${editionId}`)
  }
  const questions = doc.querySelectorAll('section.q').map((section) => {
    const room = section.querySelector('.room')?.text.trim() ?? ''
    const type = ROOM_TYPES[room]
    const text = section.querySelector('h2')?.text.trim() ?? ''
    if (!type || !text) throw new Error(`Unexpected Headcount room "${room}" in #${editionId}`)
    if (type === 'typical') {
      const rawNum = section.querySelector('p.num')?.text.trim() ?? ''
      const match = rawNum.match(/The typical answer:\s*([^\d-]*)(-?\d+(?:\.\d+)?)\s*(.*)$/i)
      if (!match) throw new Error(`Missing typical answer in #${editionId}`)
      const median = Number(match[2])
      const unit = match[1].trim() || match[3].trim() || undefined
      return { type, text, ...(unit ? { unit } : {}), median }
    }
    const items = section.querySelectorAll('ul.bars li')
    const options = items.map((li) => li.querySelector('.opt')?.text.trim() ?? '')
    const crowd = items.map((li) => Number((li.querySelector('.pct')?.text ?? '').replace('%', '').trim()))
    return { type, text, options, crowd }
  })
  return headcountEdition.parse({ date, number: editionId, questions })
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const index = await documentAt(base + '/archive')
  const entries = index
    .querySelectorAll('a')
    .map((a) => ({ href: a.getAttribute('href') ?? '', info: parseArchiveLabel(a.text) }))
    .filter((item) => /^\/archive\/\d+$/.test(item.href) && item.info)
  const seen = new Set()
  let count = 0
  for (const { href, info } of entries) {
    if (seen.has(href)) continue
    seen.add(href)
    const { editionId, date } = info
    if (date > siteDay() || (requested !== 'archive' && requested !== date)) continue
    // A party the daily capture already archived keeps that copy: players scored on it, and its archive page has
    // another source URL and later crowd counts, which the archive refuses as a different edition.
    if (
      requested === 'archive' &&
      (await readPublisherEdition('headcount', date).then(
        () => true,
        () => false,
      ))
    ) {
      count++
      continue
    }
    const sourceUrl = base + href
    const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error('Headcount returned HTTP ' + response.status)
    const party = parseHeadcountArchive(await response.text(), editionId, date)
    const sheet = validatePublisherEdition('headcount', date, {
      format: 'publisher-edition/v1',
      game: 'headcount',
      editionId,
      sourceDate: date,
      sourceUrl,
      payload: { date, party },
    })
    await savePublisherEdition('headcount', date, sheet)
    count++
  }
  if (!count) throw new Error('No published Headcount archive edition for ' + requested)
  console.log('Archived', count, 'Headcount editions')
}
