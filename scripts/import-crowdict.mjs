/**
 * Archives Crowdict's ten ordered prompt IDs and labels from a public numbered archive page.
 * Checks the embedded date and number against the requested day and the labels against the visible list.
 */
import { parse } from 'node-html-parser'
import { shiftDay, siteDay, validDay } from '../src/lib/daily.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const epoch = '2026-10-15'
const [first = siteDay(), last = first] = process.argv.slice(2)
if (!validDay(first) || !validDay(last) || first < epoch || last < first || last > siteDay())
  throw new Error('Choose released, ordered Crowdict dates')

for (let date = first; date <= last; date = shiftDay(date, 1)) {
  const editionId = 1 + (Date.parse(date) - Date.parse(epoch)) / 86400000
  const sourceUrl = 'https://crowdict.com/archive/' + editionId
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error('Crowdict returned HTTP ' + response.status)
  const doc = parse(await response.text())
  const visible = doc.querySelectorAll('.ar-questions ol li').map((item) => item.text.trim())
  const state = doc
    .querySelectorAll('script')
    .map((script) => script.rawText)
    .find((text) => text.includes('$_TSR.router='))
  const day = state?.match(
    /day:\$R\[\d+\]=\{number:(\d+),date:"([\d-]+)",latest:\d+,prompts:\$R\[\d+\]=\[([\s\S]*?)\]\},seo:/,
  )
  if (!day || Number(day[1]) !== editionId || day[2] !== date)
    throw new Error('Unexpected Crowdict archive day ' + date)
  const prompts = Array.from(day[3].matchAll(/\{id:("(?:\\.|[^"\\])*"),text:("(?:\\.|[^"\\])*")\}/g), (match) => ({
    id: JSON.parse(match[1]),
    text: JSON.parse(match[2]),
  }))
  if (
    visible.length !== 10 ||
    prompts.length !== 10 ||
    new Set(prompts.map((p) => p.id)).size !== 10 ||
    prompts.some((prompt, i) => prompt.text !== visible[i])
  )
    throw new Error('Incomplete Crowdict prompts for ' + date)
  await savePublisherEdition('crowdict', date, {
    format: 'publisher-edition/v1',
    game: 'crowdict',
    editionId,
    sourceDate: date,
    sourceUrl,
    payload: { prompts },
  })
  console.log(date, editionId, prompts.length)
}
