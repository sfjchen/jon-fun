/**
 * Imports dated Fermi rounds from the public player into the publisher-edition archive.
 * Reads literal data from the publisher bundle without evaluating remote code.
 */
import { randomUUID } from 'node:crypto'
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import ts from 'typescript'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { readPublisherEdition, savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const origin = 'https://fermi.gg/'
const [day = siteDay(), file] = process.argv.slice(2)
if (day !== '--flags' && day !== 'archive' && !validDay(day)) {
  throw new Error('Expected --flags, archive or YYYY-MM-DD')
}

const flagKeys = ['stopwatch', 'fixedUnit', 'unitOne']

/** Reads a successful response with a bounded wait. */
async function fetchText(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Fermi returned HTTP ' + response.status)
  return response.text()
}

/** Finds the question bank and dated schedule linked from the public game. */
async function publisherBundle() {
  const html = await fetchText(origin)
  const paths = [...new Set(html.match(/\.\/_app\/immutable\/chunks\/[\w-]+\.js/g))]
  for (let index = 0; index < paths.length; index += 4) {
    const chunks = await Promise.all(paths.slice(index, index + 4).map((path) => fetchText(new URL(path, origin))))
    const match = chunks.find(
      (chunk) => chunk.includes('dateStr:') && chunk.includes('prompt:') && chunk.includes('answer:'),
    )
    if (match) return match
  }
  throw new Error('Could not identify the current Fermi publisher format')
}

const source = ts.createSourceFile(
  'fermi.js',
  file ? await readFile(file, 'utf8') : await publisherBundle(),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.JS,
)
const questions = new Map()
const dates = new Map()

/** Collects question fields and the ordered IDs assigned to each published date. */
function visit(node) {
  if (ts.isObjectLiteralExpression(node)) {
    const props = Object.fromEntries(
      node.properties
        .filter(ts.isPropertyAssignment)
        .map((prop) => [prop.name.getText(source).replace(/^["']|["']$/g, ''), prop.initializer]),
    )
    if (props.id && props.prompt && props.answer && props.unit) {
      const flags = Object.fromEntries(
        flagKeys
          .filter((key) => props[key])
          .map((key) => {
            const prop = props[key]
            const literal = prop.getText(source)
            if (key === 'unitOne' && ts.isStringLiteral(prop)) return [key, prop.text]
            if (key !== 'unitOne' && ['true', '!0', 'false', '!1'].includes(literal)) {
              return [key, literal === 'true' || literal === '!0']
            }
            throw new Error('Unrecognized Fermi ' + key + ' for ' + props.id.text)
          }),
      )
      questions.set(props.id.text, {
        id: props.id.text,
        prompt: props.prompt.text,
        unit: props.unit.text,
        answer: Number(props.answer.text),
        source: props.source?.text,
        qualifier: props.qualifier?.text,
        ...flags,
      })
    }
    if (props.dateStr && props.questions && ts.isArrayLiteralExpression(props.questions)) {
      const date = node.parent.name?.text
      if (validDay(date))
        dates.set(
          date,
          props.questions.elements.map((id) => id.text),
        )
    }
  }
  ts.forEachChild(node, visit)
}
visit(source)

/** Adds flag metadata to saved rounds by ID, preserving the archived sheet and all other fields. */
async function backfillFlags() {
  const directory = '.publisher-editions/fermi'
  const sheets = (await readdir(directory)).filter((name) => name.endsWith('.json') && validDay(name.slice(0, -5)))
  if (!sheets.length) throw new Error('No saved Fermi sheets in ' + directory)
  const changes = []
  for (const name of sheets.sort()) {
    const path = directory + '/' + name
    const saved = JSON.parse(await readFile(path, 'utf8'))
    await readPublisherEdition('fermi', name.slice(0, -5))
    let changed = false
    for (const round of saved.payload.rounds) {
      const question = questions.get(round.id)
      if (!question) throw new Error('Missing Fermi question ' + round.id + ' in ' + name)
      for (const key of flagKeys) {
        if (round[key] === undefined && question[key] !== undefined) {
          round[key] = question[key]
          changed = true
        }
      }
    }
    if (changed) changes.push({ path, saved })
  }
  for (const { path, saved } of changes) {
    const temporary = path + '.' + randomUUID() + '.tmp'
    try {
      await writeFile(temporary, JSON.stringify(saved, null, 2) + '\n', { flag: 'wx' })
      await rename(temporary, path)
    } finally {
      await rm(temporary, { force: true })
    }
  }
  console.log(`Backfilled Fermi flags in ${changes.length} of ${sheets.length} saved editions`)
}

if (day === '--flags') {
  await backfillFlags()
  process.exit(0)
}

const wanted = day === 'archive' ? [...dates.keys()].filter((date) => date <= siteDay()).sort() : [day]
if (!wanted.length) throw new Error('Empty schedule')
let kept = 0
for (const date of wanted) {
  // An archive pass keeps days already saved, as players scored on them, even if the publisher later edits a round.
  if (
    day === 'archive' &&
    (await readPublisherEdition('fermi', date).then(
      () => true,
      () => false,
    ))
  ) {
    kept++
    continue
  }
  const ids = dates.get(date)
  if (!ids || ids.length !== 3) throw new Error('Missing Fermi edition for ' + date)
  const editionId = 1 + (Date.parse(date) - Date.parse('2026-07-27')) / 86400000
  await savePublisherEdition('fermi', date, {
    format: 'publisher-edition/v1',
    game: 'fermi',
    editionId,
    sourceDate: date,
    sourceUrl: origin,
    payload: { rounds: ids.map((id) => questions.get(id)) },
  })
}
console.log(
  `Archived ${wanted.length - kept} Fermi editions (${kept} already archived), ${wanted[0]} to ${wanted.at(-1)}`,
)
