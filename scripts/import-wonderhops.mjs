/**
 * Captures one dated Wonderhops edition (all 4 modes, 7 prompts each) from wonderhop.io's daily endpoint
 * and saves it as a publisher-edition/v1 sheet. Past Montreal dates return HTTP 402 (Hop Pass required).
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { validDay } from '../src/lib/daily.ts'
import { WONDERHOPS_MODES, WONDERHOPS_ROUNDS, wonderhopsPuzzleNumber } from '../src/lib/wonderhops.ts'
import { validatePublisherEdition, wonderhopsEdition } from '../src/lib/publisher-editions/formats.ts'

const ENDPOINT = 'https://eacwrs3qpd6x54hggm5yaxbhbi0nuleh.lambda-url.us-east-1.on.aws/questions/jour'
const SENS_BY_MODE = {
  sky: 'monter',
  abyss: 'plonger',
  past: 'passe',
  future: 'futur',
}

/** Returns today's calendar date in America/Montreal (Wonderhop's daily reset timezone). */
export function montrealDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montreal',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/** Converts one raw Wonderhop answer into the schema expected by wonderhopsEdition. */
function mapAnswer(raw) {
  const names = Array.isArray(raw.names) ? raw.names.map((s) => String(s).trim()).filter(Boolean) : []
  const allNoms =
    raw.noms && typeof raw.noms === 'object'
      ? Object.values(raw.noms)
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(Boolean)
      : []
  const enName = typeof raw.noms?.en === 'string' ? raw.noms.en.trim() : ''
  const label = enName || names[1] || names[0] || ''
  const aliases = [...new Set([...(enName ? [enName] : []), ...allNoms, ...names])]
  const hasYear = typeof raw.annee === 'number' && Number.isFinite(raw.annee)
  return {
    label,
    ...(aliases.length ? { aliases } : {}),
    popularity: Number(raw.p ?? 0),
    year: hasYear ? raw.annee : 0,
    hasYear,
    ...(raw.horsListe ? { offList: true } : {}),
    ...(raw.affichage === -1 ? { hideInReveal: true } : {}),
    ...(typeof raw.depart === 'number' ? { minTier: raw.depart } : {}),
  }
}

/** Converts one raw Wonderhop question into a WonderhopsPrompt record. */
function mapPrompt(raw) {
  const prompt = String(raw.text?.en ?? raw.text?.fr ?? '').trim()
  const entries = (Array.isArray(raw.answers) ? raw.answers : []).map(mapAnswer).filter((e) => e.label.length > 0)
  return {
    id: String(raw.id),
    prompt,
    entries,
    ...(raw.avecExcellent ? { avecExcellent: true } : {}),
    ...(raw.cielSansPlanchers ? { cielSansPlanchers: true } : {}),
    ...(raw.evidences ? { evidences: true } : {}),
    ...(raw.paliersDoux ? { paliersDoux: true } : {}),
    ...(raw.rareteRelative ? { rareteRelative: true } : {}),
    ...(raw.plancherFixe ? { plancherFixe: true } : {}),
    ...(typeof raw.limiteRouge === 'number' ? { limiteRouge: raw.limiteRouge } : {}),
    ...(typeof raw.limiteRougeHaute === 'number' ? { limiteRougeHaute: raw.limiteRougeHaute } : {}),
    ...(typeof raw.superTemps === 'number' ? { superTemps: raw.superTemps } : {}),
    ...(typeof raw.paliersFans === 'number' ? { paliersFans: raw.paliersFans } : {}),
    ...(Array.isArray(raw.queue) ? { queue: raw.queue } : {}),
    ...(Array.isArray(raw.pieges) ? { pieges: raw.pieges.map(String) } : {}),
    ...(typeof raw.fautesMax === 'number' ? { fautesMax: raw.fautesMax } : {}),
    ...(typeof raw.fautesDes === 'number' ? { fautesDes: raw.fautesDes } : {}),
  }
}

/** Validates that a Wonderhops edition is complete: all 4 modes contain 7 validated prompts. */
export function validateCompleteWonderhopsEdition(day, raw) {
  const edition = validatePublisherEdition('wonderhops', day, raw)
  const payload = wonderhopsEdition.parse(edition.payload)
  if (!payload.prompts) {
    throw new Error(`Wonderhops edition ${day} is missing prompts (seed-only)`)
  }
  const modes = new Set(payload.modes)
  for (const mode of WONDERHOPS_MODES) {
    if (!modes.has(mode)) {
      throw new Error(`Wonderhops edition ${day} is missing mode ${mode}`)
    }
    const prompts = payload.prompts[mode]
    if (!Array.isArray(prompts) || prompts.length !== WONDERHOPS_ROUNDS) {
      throw new Error(`Wonderhops edition ${day} mode ${mode} must contain ${WONDERHOPS_ROUNDS} prompts`)
    }
  }
  return edition
}

/** Returns the archive file path for one dated Wonderhops edition. */
function wonderhopsArchivePath(day, archiveDir = path.resolve(process.cwd(), '.publisher-editions')) {
  if (!validDay(day)) throw new Error('Expected a valid YYYY-MM-DD Wonderhops date')
  return path.join(archiveDir, 'wonderhops', `${day}.json`)
}

/** Checks whether an archived Wonderhops file exists and contains all 4 modes with 7 validated prompts. */
export async function isCompleteWonderhopsArchived(
  day,
  archiveDir = path.resolve(process.cwd(), '.publisher-editions'),
) {
  try {
    const raw = JSON.parse(await readFile(wonderhopsArchivePath(day, archiveDir), 'utf8'))
    validateCompleteWonderhopsEdition(day, raw)
    return true
  } catch {
    return false
  }
}

/** Atomically writes a validated Wonderhops edition, replacing any incomplete or seed-only entry. */
async function writeAtomicEdition(destination, sheet) {
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })
  const temporary = path.join(path.dirname(destination), `.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, JSON.stringify(sheet, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    await rename(temporary, destination)
  } finally {
    await rm(temporary, { force: true })
  }
}

/** Fetches all 7 prompts for a single Wonderhop mode and edition number. */
async function fetchModePrompts(jour, mode, day, fetchImpl = fetch) {
  const sens = SENS_BY_MODE[mode]
  const response = await fetchImpl(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jour, sens }),
    signal: AbortSignal.timeout(15000),
  })
  if (response.status === 402) {
    throw new Error(`Wonderhop edition #${jour} (${day}) requires Hop Pass (HTTP 402)`)
  }
  if (!response.ok) {
    throw new Error(`Wonderhop ${mode} (${sens}) returned HTTP ${response.status}`)
  }
  const data = await response.json()
  if (!Array.isArray(data?.questions) || data.questions.length !== WONDERHOPS_ROUNDS) {
    throw new Error(`Unexpected Wonderhop ${mode} response: expected ${WONDERHOPS_ROUNDS} questions`)
  }
  return data.questions.map(mapPrompt)
}

/** Captures a dated Wonderhops edition if it is missing or incomplete, skipping complete archived editions. */
export async function captureWonderhopsEdition(day, options = {}) {
  const archiveDir = options.archiveDir ?? path.resolve(process.cwd(), '.publisher-editions')
  const fetchImpl = options.fetchImpl ?? fetch
  const maxDay = options.maxDay ?? montrealDay()
  if (!validDay(day) || day > maxDay) throw new Error('Expected a released Wonderhops date')

  const destination = wonderhopsArchivePath(day, archiveDir)
  const editionId = wonderhopsPuzzleNumber(day)
  if (await isCompleteWonderhopsArchived(day, archiveDir)) {
    return { status: 'already-archived', editionId, day, path: destination }
  }

  const [sky, abyss, past, future] = await Promise.all(
    WONDERHOPS_MODES.map((m) => fetchModePrompts(editionId, m, day, fetchImpl)),
  )

  const sheet = validateCompleteWonderhopsEdition(day, {
    format: 'publisher-edition/v1',
    game: 'wonderhops',
    editionId,
    sourceDate: day,
    sourceUrl: 'https://wonderhop.io/',
    payload: {
      seed: day,
      modes: [...WONDERHOPS_MODES],
      prompts: { sky, abyss, past, future },
    },
  })

  await writeAtomicEdition(destination, sheet)
  return { status: 'captured', editionId, day, path: destination }
}

/** CLI entrypoint for `--check` or capturing one dated Wonderhops edition. */
async function main() {
  const checkOnly = process.argv[2] === '--check'
  const day = (checkOnly ? process.argv[3] : process.argv[2]) ?? montrealDay()
  if (checkOnly) {
    const raw = JSON.parse(await readFile(wonderhopsArchivePath(day), 'utf8'))
    validateCompleteWonderhopsEdition(day, raw)
    console.log('Complete Wonderhops edition', day)
  } else {
    const res = await captureWonderhopsEdition(day)
    console.log(
      res.status === 'already-archived' ? 'Already archived Wonderhops' : 'Archived Wonderhops',
      res.editionId,
      res.day,
    )
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 1
  })
}
