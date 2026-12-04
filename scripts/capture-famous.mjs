/**
 * Captures the people or topics in an official dated Who's More Famous sheet.
 * Keeps the publisher's ordering, totals, weekly curves, credits and image references.
 */
import { chromium } from 'playwright'
import { shiftDay, siteDay, validDay } from '../src/lib/daily.ts'
import { famousRounds } from '../src/lib/famous.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const [first = siteDay(), last = first] = process.argv.slice(2)
if (!validDay(first) || !validDay(last) || last < first || first < '2026-10-01' || last > siteDay())
  throw new Error('Expected an ordered range of released sheet dates')
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()))
  for (let date = first; date <= last; date = shiftDay(date, 1)) {
    const sourceUrl = 'https://whosmorefamous.com/play/daily/' + date
    const response = await page.goto(sourceUrl, { waitUntil: 'domcontentloaded' })
    if (!response?.ok() || page.url() !== sourceUrl) throw new Error('Dated sheet unavailable')
    const editionId = Number((await response.text()).match(/<title>[^<]*sheet N°(\d+)[^<]*<\/title>/i)?.[1])
    if (editionId !== 1 + (Date.parse(date) - Date.parse('2026-10-01')) / 86400000)
      throw new Error('Publisher sheet number does not match the date')
    const rounds = famousRounds(date)
    await page.getByText('1/' + rounds, { exact: true }).first().waitFor()
    const chain = await page.evaluate((size) => {
      for (const button of document.querySelectorAll('button')) {
        const key = Object.keys(button).find((k) => k.startsWith('__reactFiber'))
        for (let f = button[key]; f; f = f.return) {
          const chain = f.memoizedProps?.chain
          if (Array.isArray(chain) && chain.length === size) return chain
        }
      }
      throw new Error('Missing publisher comparison chain')
    }, rounds + 1)
    if (
      chain.some(
        (item) =>
          !item.name || !item.id || !Number.isFinite(item.total) || !Array.isArray(item.weekly) || !item.weekly.length,
      )
    )
      throw new Error('Incomplete publisher series')
    await savePublisherEdition('famous', date, {
      format: 'publisher-edition/v1',
      game: 'famous',
      sourceDate: date,
      editionId,
      sourceUrl,
      payload: { chain },
    })
    console.log(date, editionId, chain.length, 'topics')
  }
} finally {
  await browser.close()
}
