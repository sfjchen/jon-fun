/**
 * Captures one dated Perceptle edition from the publisher's public bundle rules
 * and saves it as a publisher-edition/v1 sheet.
 */
import { siteDay, validDay } from '../src/lib/daily.ts'
import { PERCEPTLE_EVENTS, perceptlePuzzleNumber, perceptleVariant } from '../src/lib/perceptle.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const day = process.argv[2] ?? siteDay()
if (!validDay(day) || day > siteDay()) throw new Error('Expected a released Perceptle date')

const sourceUrl = 'https://perceptle.net/'
const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(15000) })
if (!response.ok) throw new Error('Perceptle returned HTTP ' + response.status)
const html = await response.text()
if (!html.includes('Perceptle')) throw new Error('Unexpected Perceptle page')

const editionId = perceptlePuzzleNumber(day)
const variant = perceptleVariant(day)

const sheet = validatePublisherEdition('perceptle', day, {
  format: 'publisher-edition/v1',
  game: 'perceptle',
  editionId,
  sourceDate: day,
  sourceUrl,
  payload: {
    variant,
    // The publisher seeds every variant with the plain date.
    seed: day,
    events: [...PERCEPTLE_EVENTS],
  },
})

await savePublisherEdition('perceptle', day, sheet)
console.log('Archived Perceptle', editionId, day, variant)
