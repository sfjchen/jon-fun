/**
 * Captures one dated Poople edition (start word, par and 4-letter dictionary)
 * from poople.io's public bundle and saves it as a publisher-edition/v1 sheet.
 */
import { siteDay, validDay } from '../src/lib/daily.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const epoch = '2025-08-15'
const day = process.argv[2] ?? siteDay()
if (!validDay(day) || day < epoch || day > siteDay()) throw new Error('Expected a released Poople date')

const base = 'https://poople.io'
const page = await fetch(base + '/', { signal: AbortSignal.timeout(15000) })
if (!page.ok) throw new Error('Poople returned HTTP ' + page.status)
const html = await page.text()
const scriptPath = html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1]
if (!scriptPath) throw new Error('Missing Poople bundle script')

const bundle = await fetch(base + scriptPath, { signal: AbortSignal.timeout(15000) })
if (!bundle.ok) throw new Error('Poople bundle returned HTTP ' + bundle.status)
const js = await bundle.text()

const dictMatch = js.match(/xE=`([^`]+)`/)
const dailyMatch = js.match(/FE=`([^`]+)`/)
if (!dictMatch || !dailyMatch) throw new Error('Missing Poople word tables')

const dictionary = dictMatch[1]
  .split(/\\r?\n|\r?\n/)
  .map((line) =>
    line
      .replace(/\\r|\r/g, '')
      .split(',')[0]
      ?.trim()
      .toLowerCase(),
  )
  .filter((w) => w && /^[a-z]{4}$/.test(w))

const dailyRows = dailyMatch[1]
  .split(/\\r?\n|\r?\n/)
  .map((line) => {
    const [w, p] = line.replace(/\\r|\r/g, '').split(',')
    const par = p ? Number(p.trim()) : NaN
    return w && Number.isInteger(par) ? { startWord: w.trim().toLowerCase(), par } : null
  })
  .filter(Boolean)

const index = Math.round((Date.parse(day) - Date.parse(epoch)) / 86400000)
const entry = dailyRows[index % dailyRows.length]
if (!entry) throw new Error('No Poople entry for ' + day)

const sheet = validatePublisherEdition('poople', day, {
  format: 'publisher-edition/v1',
  game: 'poople',
  editionId: index + 1,
  sourceDate: day,
  sourceUrl: base + '/',
  payload: {
    startWord: entry.startWord,
    par: entry.par,
    dictionary,
  },
})

await savePublisherEdition('poople', day, sheet)
console.log('Archived Poople', index + 1, day, entry.startWord, 'par', entry.par, dictionary.length, 'words')
