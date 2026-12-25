/**
 * Archives Contexto's daily top-500 word list from api.contexto.me/machado/en/top/<id>,
 * computing the English edition ID from the 2022-09-18 epoch.
 */
import { contextoEditionId } from '../src/lib/contexto.ts'
import { shiftDay, siteDay, validDay } from '../src/lib/daily.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const epoch = '2022-09-18'
const [first = siteDay(), last = first] = process.argv.slice(2)
if (!validDay(first) || !validDay(last) || first < epoch || last < first || last > siteDay())
  throw new Error('Choose released, ordered Contexto dates')

for (let date = first; date <= last; date = shiftDay(date, 1)) {
  const editionId = contextoEditionId(date)
  const sourceUrl = `https://api.contexto.me/machado/en/top/${editionId}`
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error('Contexto returned HTTP ' + response.status)
  const data = await response.json()
  if (!data || !Array.isArray(data.words) || data.words.length !== 500)
    throw new Error('Unexpected Contexto top-500 payload for ' + date)

  await savePublisherEdition('contexto', date, {
    format: 'publisher-edition/v1',
    game: 'contexto',
    editionId,
    sourceDate: date,
    sourceUrl,
    payload: { words: data.words },
  })
  console.log(date, editionId, data.words.length)
}
