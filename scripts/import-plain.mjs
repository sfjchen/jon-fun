/**
 * Captures the published Plain archive after the publisher reveals a finished day's seven rounds.
 * Preserves reveal labels, values and image references in publisher order.
 * Use --answers with one date to capture complete candidate tables for private replay.
 */
import { parse } from 'node-html-parser'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { plainAnswerTable } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const [requested = 'archive', option] = process.argv.slice(2)
const includeAnswers = option === '--answers' && validDay(requested)
if ((requested !== 'archive' && !validDay(requested)) || (option && !includeAnswers))
  throw new Error('Expected archive or YYYY-MM-DD [--answers]')
const base = 'https://playplain.app'
/** Reads a successful publisher HTML page with a bounded wait. */
async function documentAt(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Plain returned HTTP ' + response.status)
  return parse(await response.text())
}
const index = await documentAt(base + '/archive')
const paths = [
  ...new Set(
    index
      .querySelectorAll('a')
      .map((a) => a.getAttribute('href'))
      .filter((p) => /^\/archive\/\d+$/.test(p)),
  ),
]
let count = 0
for (const path of paths) {
  const editionId = Number(path.split('/').pop())
  const date = new Date(Date.parse('2026-10-18') + (editionId - 1) * 86400000).toISOString().slice(0, 10)
  if (date > siteDay() || (requested !== 'archive' && requested !== date)) continue
  const sourceUrl = base + path
  const doc = await documentAt(sourceUrl)
  const title = doc.querySelector('title')?.text
  const label = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))
  if (!title?.includes('Plain #' + editionId + ' answers (' + label + ')'))
    throw new Error('Unexpected Plain edition ' + date)
  const rounds = doc.querySelectorAll('article').map((el, i) => {
    const prompt = el.querySelector('h2')?.text.trim()
    if (!prompt || !el.text.includes('Round ' + (i + 1))) throw new Error('Unexpected Plain round')
    return {
      prompt,
      reveal: el.structuredText,
      images: el.querySelectorAll('img').map((img) => ({
        src: img.getAttribute('src'),
        alt: img.getAttribute('alt'),
      })),
    }
  })
  if (rounds.length !== 7) throw new Error('Incomplete Plain edition ' + date)
  if (includeAnswers) {
    for (const [i, round] of rounds.entries()) {
      if (!round.reveal.split('\n').some((line) => /^Target/i.test(line))) continue
      const url = new URL('/api/round/answers', base)
      url.search = new URLSearchParams({ puzzleId: date, roundIndex: String(i) }).toString()
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!response.ok)
        throw new Error(`Plain answer table for ${date} round ${i + 1} returned HTTP ${response.status}`)
      round.answerTable = plainAnswerTable.parse(await response.json())
    }
  }
  await savePublisherEdition('plain', date, {
    format: 'publisher-edition/v1',
    game: 'plain',
    sourceDate: date,
    editionId,
    sourceUrl,
    payload: { rounds },
  })
  count++
}
if (!count) throw new Error('No published Plain archive edition for ' + requested)
console.log('Archived', count, 'Plain editions')
