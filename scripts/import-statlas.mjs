/**
 * Captures one dated Statlas edition from Geographido's public daily API and
 * stat-globe catalogs (index.json and singles.json), saving it as a publisher-edition/v1 sheet.
 */
import { pathToFileURL } from 'node:url'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { STATLAS_ROUNDS, statlasEditionNumber } from '../src/lib/statlas.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const BASE_URL = 'https://geographido.com'

/** Reports whether any Statlas daily round requires the local singles.json catalog. */
export function needsSinglesCatalog(daily, index) {
  const indexIds = new Set((index?.stats ?? []).map((s) => s.id))
  return (daily?.rounds ?? []).some(
    (entry) =>
      Array.isArray(entry) &&
      entry.some((id) => typeof id === 'string' && (id.startsWith('local-') || !indexIds.has(id))),
  )
}

/** Builds and strictly validates a Statlas publisher-edition/v1 sheet from daily IDs and both catalogs. */
export function buildStatlasSheet({
  day,
  daily,
  index,
  singles = /** @type {Array<Record<string, any>>} */ ([]),
  sourceUrl = BASE_URL + '/statlas',
}) {
  if (!daily || daily.day !== day) {
    throw new Error(`Statlas API returned ${daily?.day ?? 'none'}, expected ${day}`)
  }
  const rawRounds = daily.rounds
  if (!Array.isArray(rawRounds) || rawRounds.length !== STATLAS_ROUNDS) {
    throw new Error(`Expected ${STATLAS_ROUNDS} Statlas rounds for ${day}, got ${rawRounds?.length ?? 0}`)
  }

  const byId = new Map((index?.stats ?? []).map((s) => [s.id, s]))
  for (const s of singles ?? []) {
    if (s?.id) byId.set(s.id, s)
  }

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
      ...(s.group ? { group: s.group } : {}),
      ...(s.focus ? { focus: s.focus } : {}),
      ...(s.point ? { point: s.point } : {}),
    }
  }

  const rounds = rawRounds.map((entry) => {
    if (!Array.isArray(entry) || entry.length < 5) {
      throw new Error('Invalid Statlas round entry')
    }
    const [answerId, ...choiceIds] = entry
    if (!choiceIds.includes(answerId)) {
      throw new Error(`Statlas round answer "${answerId}" is not among choices`)
    }
    return {
      answer: pickMeta(answerId),
      choices: choiceIds.map(pickMeta),
    }
  })

  const editionId = statlasEditionNumber(day)
  return validatePublisherEdition('statlas', day, {
    format: 'publisher-edition/v1',
    game: 'statlas',
    editionId,
    sourceDate: day,
    sourceUrl,
    payload: {
      quizRamp: index.quizRamp,
      rounds,
    },
  })
}

async function main() {
  const requestedDay = process.argv[2] ?? siteDay()
  if (!validDay(requestedDay) || requestedDay > siteDay()) {
    throw new Error('Expected a released Statlas date')
  }

  const [dailyRes, indexRes] = await Promise.all([
    fetch(`${BASE_URL}/api/daily/statlas`, { signal: AbortSignal.timeout(15000) }),
    fetch(`${BASE_URL}/data/geo/stat-globe/index.json`, { signal: AbortSignal.timeout(15000) }),
  ])

  if (!dailyRes.ok) throw new Error('Statlas daily API returned HTTP ' + dailyRes.status)
  if (!indexRes.ok) throw new Error('Statlas index returned HTTP ' + indexRes.status)

  const daily = await dailyRes.json()
  const index = await indexRes.json()

  let singles = []
  if (needsSinglesCatalog(daily, index)) {
    const singlesRes = await fetch(`${BASE_URL}/data/geo/stat-globe/singles.json`, {
      signal: AbortSignal.timeout(20000),
    })
    if (!singlesRes.ok) throw new Error('Statlas singles returned HTTP ' + singlesRes.status)
    singles = await singlesRes.json()
  }

  const sheet = buildStatlasSheet({ day: requestedDay, daily, index, singles })
  await savePublisherEdition('statlas', requestedDay, sheet)
  console.log('Archived Statlas', sheet.editionId, requestedDay)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
