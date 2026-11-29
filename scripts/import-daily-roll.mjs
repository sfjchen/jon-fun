/**
 * Captures the released Daily Roll sheet with its official answer aliases, labels and base rarity tiers.
 * Checks the date against the independently published schedule before saving.
 */
import { parse } from 'node-html-parser'
import ts from 'typescript'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'
import { literal } from './publisher-literal.mjs'

const day = process.argv[2] ?? siteDay()
if (!validDay(day) || day > siteDay()) throw new Error('Expected a released Daily Roll date')
const sourceUrl = 'https://playdailyroll.com/'
const [page, schedule] = await Promise.all(
  ['', 'schedule.json'].map((path) => fetch(new URL(path, sourceUrl), { signal: AbortSignal.timeout(15000) })),
)
if (!page.ok || !schedule.ok) throw new Error('Daily Roll publication unavailable')
const categoryKey = (await schedule.json()).days?.[day]
if (!categoryKey) throw new Error('No Daily Roll category scheduled for ' + day)
const script = parse(await page.text())
  .querySelectorAll('script')
  .find((s) => s.rawText.includes('const CATEGORIES ='))
if (!script) throw new Error('Missing Daily Roll categories')
const source = ts.createSourceFile('daily.js', script.rawText, ts.ScriptTarget.Latest)
let sheet, category
/** Finds the publisher's schedule and selected category even inside its application closure. */
function visit(statement) {
  if (!ts.isVariableStatement(statement)) {
    ts.forEachChild(statement, visit)
    return
  }
  for (const variable of statement.declarationList.declarations) {
    if (variable.name.text === 'DAILY') sheet = literal(variable.initializer).find((row) => row.date === day)
    if (variable.name.text === 'CATEGORIES') {
      const prop = variable.initializer.properties.find((prop) => prop.name?.text === categoryKey)
      if (prop) category = literal(prop.initializer)
    }
  }
}
visit(source)
if (!sheet || !Number.isSafeInteger(sheet.n) || !category?.name || !(category.answers?.length || category.numeric))
  throw new Error('Incomplete Daily Roll sheet for ' + day)
await savePublisherEdition('daily-roll', day, {
  game: 'daily-roll',
  format: 'publisher-edition/v1',
  sourceDate: day,
  editionId: sheet.n,
  sourceUrl,
  payload: { categoryKey, category },
})
console.log(day, sheet.n, category.name, category.answers?.length ?? 'numeric')
