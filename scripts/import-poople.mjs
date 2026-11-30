/**
 * Captures one dated Poople edition (start word, par and 4-letter dictionary)
 * from poople.io's public bundle and saves it as a publisher-edition/v1 sheet.
 * Follows the bundle's own functions: Zt() is the day number (days since 2025-08-15 08:00 UTC, plus 1), Wl() the
 * start word FE[Zt()] (no wrap-around), jt(word) the par (the word's distance to poop in table xE).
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

const rows = (table) =>
  table
    .split(/\\r?\\n|\r?\n/)
    .map((line) => line.replace(/\\r|\r/g, '').split(','))
    .filter(([w]) => w?.trim())
const dist = new Map(rows(dictMatch[1]).map(([w, d]) => [w.trim().toLowerCase(), Number(d)]))
const dictionary = [...dist.keys()].filter((w) => /^[a-z]{4}$/.test(w))
const dailyWords = rows(dailyMatch[1]).map(([w]) => w.trim().toLowerCase())

// Zt(): the day number is 1 on 2025-08-15 from 08:00 UTC, so the word is the table row with that number.
const number = Math.round((Date.parse(day) - Date.parse(epoch)) / 86400000) + 1
const startWord = dailyWords[number]
const par = dist.get(startWord)
if (!startWord || !Number.isInteger(par)) throw new Error('No Poople entry for ' + day)

const sheet = validatePublisherEdition('poople', day, {
  format: 'publisher-edition/v1',
  game: 'poople',
  editionId: number,
  sourceDate: day,
  sourceUrl: base + '/',
  payload: {
    startWord,
    par,
    dictionary,
  },
})

await savePublisherEdition('poople', day, sheet)
console.log('Archived Poople', number, day, startWord, 'par', par, dictionary.length, 'words')
