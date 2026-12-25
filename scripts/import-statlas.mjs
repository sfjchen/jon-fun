/**
 * Captures one dated Statlas edition from Geographido's public daily API and
 * stat-globe catalogs (index.json and singles.json), saving it as a publisher-edition/v1 sheet.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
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

/**
 * Saves the publisher's daily list, then builds every listed day up to requestedDay that has no sheet yet. The daily
 * API only serves the current list and can name statistics before the catalogs carry them, so a later run finishes it.
 */
export async function archiveStatlas({ requestedDay, daily, index, loadSingles }) {
  const dir = path.resolve('.publisher-editions/statlas')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const initialFiles = new Set(await readdir(dir))
  const roundsPath = (day) => path.join(dir, `${day}.rounds`)

  // Clean up any stale .rounds files for editions that already have a built .json sheet.
  for (const f of initialFiles) {
    if (f.endsWith('.rounds')) {
      const day = f.slice(0, -'.rounds'.length)
      if (initialFiles.has(`${day}.json`)) await rm(roundsPath(day), { force: true })
    }
  }

  // A later day is not saved, since the archive branch is public and its list holds the answers.
  if (
    validDay(daily?.day) &&
    daily.day <= requestedDay &&
    !initialFiles.has(`${daily.day}.json`) &&
    !initialFiles.has(`${daily.day}.rounds`) &&
    Array.isArray(daily.rounds) &&
    daily.rounds.length === STATLAS_ROUNDS
  ) {
    await writeFile(roundsPath(daily.day), JSON.stringify(daily) + '\n')
  }

  const files = new Set(await readdir(dir))
  const pending = [...files]
    .filter((f) => f.endsWith('.rounds'))
    .map((f) => f.slice(0, -'.rounds'.length))
    .filter((day) => validDay(day) && day <= requestedDay && !files.has(`${day}.json`))

  let failure
  if (!files.has(`${requestedDay}.json`) && !pending.includes(requestedDay)) {
    failure = new Error(`Statlas API returned ${daily?.day ?? 'none'}, expected ${requestedDay}`)
  }

  let singlesPromise
  const getSingles = () => (singlesPromise ??= Promise.resolve(loadSingles()))

  for (const day of pending.sort()) {
    try {
      const saved = JSON.parse(await readFile(roundsPath(day), 'utf8'))
      const singles = needsSinglesCatalog(saved, index) ? await getSingles() : []
      const sheet = buildStatlasSheet({ day, daily: saved, index, singles })
      await savePublisherEdition('statlas', day, sheet)
      await rm(roundsPath(day), { force: true })
      console.log('Archived Statlas', sheet.editionId, day)
    } catch (error) {
      // An older day that still cannot be built must not fail the requested one.
      if (day === requestedDay) failure = error
      else console.warn(`Statlas ${day} still pending: ${error instanceof Error ? error.message : error}`)
    }
  }
  if (failure && !(await readdir(dir)).includes(`${requestedDay}.json`)) throw failure
}

/** Fetches the publisher's daily list and catalogs, then archives the requested day. */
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

  await archiveStatlas({
    requestedDay,
    daily: await dailyRes.json(),
    index: await indexRes.json(),
    loadSingles: async () => {
      const res = await fetch(`${BASE_URL}/data/geo/stat-globe/singles.json`, {
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) throw new Error('Statlas singles returned HTTP ' + res.status)
      return res.json()
    },
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
