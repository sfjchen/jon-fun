/**
 * Captures one dated Wonderhops edition from wonderhop.io and saves it as a publisher-edition/v1 sheet.
 */
import { siteDay, validDay } from '../src/lib/daily.ts'
import { WONDERHOPS_MODES, wonderhopsPuzzleNumber } from '../src/lib/wonderhops.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const day = process.argv[2] ?? siteDay()
if (!validDay(day) || day > siteDay()) throw new Error('Expected a released Wonderhops date')

const sourceUrl = 'https://wonderhop.io/en/oldest-or-newest-game'
const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(15000) })
if (!response.ok) throw new Error('Wonderhops returned HTTP ' + response.status)
const html = await response.text()
if (!html.toLowerCase().includes('wonderhop')) throw new Error('Unexpected Wonderhops page')

const editionId = wonderhopsPuzzleNumber(day)

const sheet = validatePublisherEdition('wonderhops', day, {
  format: 'publisher-edition/v1',
  game: 'wonderhops',
  editionId,
  sourceDate: day,
  sourceUrl,
  payload: {
    seed: day,
    modes: [...WONDERHOPS_MODES],
  },
})

await savePublisherEdition('wonderhops', day, sheet)
console.log('Archived Wonderhops', editionId, day)
