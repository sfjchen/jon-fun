/**
 * Captures one dated Wonderhops edition (all 4 modes, 7 prompts each) from wonderhop.io's daily endpoint
 * and saves it as a publisher-edition/v1 sheet. Past Montreal dates return HTTP 402 (Hop Pass required).
 */
import { validDay } from '../src/lib/daily.ts'
import { WONDERHOPS_MODES, wonderhopsPuzzleNumber } from '../src/lib/wonderhops.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const ENDPOINT = 'https://eacwrs3qpd6x54hggm5yaxbhbi0nuleh.lambda-url.us-east-1.on.aws/questions/jour'
const SENS_BY_MODE = {
  sky: 'monter',
  abyss: 'plonger',
  past: 'passe',
  future: 'futur',
}

/** Returns today's calendar date in America/Montreal (Wonderhop's daily reset timezone). */
function montrealDay(date = new Date()) {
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
  const enName = typeof raw.noms?.en === 'string' ? raw.noms.en.trim() : ''
  const label = enName || names[1] || names[0] || ''
  const aliases = [...new Set([...(enName ? [enName] : []), ...names])]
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

/** Fetches all 7 prompts for a single Wonderhop mode and edition number. */
async function fetchModePrompts(jour, mode) {
  const sens = SENS_BY_MODE[mode]
  const response = await fetch(ENDPOINT, {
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
  if (!Array.isArray(data?.questions) || data.questions.length !== 7) {
    throw new Error(`Unexpected Wonderhop ${mode} response: expected 7 questions`)
  }
  return data.questions.map(mapPrompt)
}

const day = process.argv[2] ?? montrealDay()
if (!validDay(day) || day > montrealDay()) throw new Error('Expected a released Wonderhops date')

const editionId = wonderhopsPuzzleNumber(day)
const [sky, abyss, past, future] = await Promise.all(WONDERHOPS_MODES.map((m) => fetchModePrompts(editionId, m)))

const sheet = validatePublisherEdition('wonderhops', day, {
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

await savePublisherEdition('wonderhops', day, sheet)
console.log('Archived Wonderhops', editionId, day)
