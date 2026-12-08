/**
 * Captures one dated Statlas edition from Geographido's public daily API and
 * stat-globe index, saving it as a publisher-edition/v1 sheet.
 */
import { siteDay, validDay } from '../src/lib/daily.ts'
import { statlasEditionNumber } from '../src/lib/statlas.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const requestedDay = process.argv[2] ?? siteDay()
if (!validDay(requestedDay) || requestedDay > siteDay()) {
  throw new Error('Expected a released Statlas date')
}

const sourceUrl = 'https://geographido.com/statlas'
const [dailyRes, indexRes] = await Promise.all([
  fetch('https://geographido.com/api/daily/statlas', { signal: AbortSignal.timeout(15000) }),
  fetch('https://geographido.com/data/geo/stat-globe/index.json', { signal: AbortSignal.timeout(15000) }),
])

if (!dailyRes.ok) throw new Error('Statlas daily API returned HTTP ' + dailyRes.status)
if (!indexRes.ok) throw new Error('Statlas index returned HTTP ' + indexRes.status)

const daily = await dailyRes.json()
const index = await indexRes.json()

if (daily.day !== requestedDay) {
  throw new Error(`Statlas API returned ${daily.day}, expected ${requestedDay}`)
}

const byId = new Map((index.stats ?? []).map((s) => [s.id, s]))
const pickMeta = (id) => {
  const s = byId.get(id)
  if (!s) throw new Error(`Unknown Statlas statistic id: ${id}`)
  return {
    id: s.id,
    name: s.name,
    definition: s.definition ?? '',
    legend: [String(s.legend?.[0] ?? '0'), String(s.legend?.[1] ?? '')],
    source: s.source ?? '',
    licence: s.licence ?? '',
  }
}

const rounds = (daily.rounds ?? []).map((entry) => {
  if (!Array.isArray(entry) || entry.length < 5) {
    throw new Error('Invalid Statlas round entry')
  }
  const [answerId, ...choiceIds] = entry
  return {
    answer: pickMeta(answerId),
    choices: choiceIds.map(pickMeta),
  }
})

const editionId = statlasEditionNumber(requestedDay)
const sheet = validatePublisherEdition('statlas', requestedDay, {
  format: 'publisher-edition/v1',
  game: 'statlas',
  editionId,
  sourceDate: requestedDay,
  sourceUrl,
  payload: {
    quizRamp: index.quizRamp,
    rounds,
  },
})

await savePublisherEdition('statlas', requestedDay, sheet)
console.log('Archived Statlas', editionId, requestedDay)
