/**
 * Core answer matching, typo tolerance, tier scoring, and reveal formatting for archived Wonderhops prompts,
 * aligned with wonderhop.io's client verdict logic.
 */

export const WONDERHOPS_MODES = ['sky', 'abyss', 'past', 'future'] as const
export type WonderhopsMode = (typeof WONDERHOPS_MODES)[number]

export const WONDERHOPS_ROUNDS = 7
export const WONDERHOPS_MAX_SCORE = WONDERHOPS_ROUNDS * 100
export const WONDERHOPS_DAY_MAX_SCORE = WONDERHOPS_MODES.length * WONDERHOPS_MAX_SCORE
export const WONDERHOPS_SECONDS_PER_HOP = 30
export const WONDERHOPS_ABYSS_SECONDS = 40

export type WonderhopsTier = 'parfait' | 'excellent' | 'bien' | 'bof' | 'rate' | 'temps'

const TIER_POINTS: Record<WonderhopsTier, number> = {
  parfait: 100,
  excellent: 80,
  bien: 60,
  bof: 30,
  rate: 10,
  temps: 0,
}

const TIER_ORDER: readonly WonderhopsTier[] = ['parfait', 'excellent', 'bien', 'bof', 'rate']

const MODE_META: Record<
  WonderhopsMode,
  { label: string; symbol: string; emoji: string; hint: string; shortHint: string }
> = {
  sky: {
    label: 'Sky',
    symbol: '▲',
    emoji: '☁️',
    hint: 'Give the most common answer everyone thinks of',
    shortHint: 'Most common answer',
  },
  abyss: {
    label: 'Abyss',
    symbol: '▽',
    emoji: '🌊',
    hint: 'Give a rare answer nobody else will pick',
    shortHint: 'Rarest answer',
  },
  past: {
    label: 'Past',
    symbol: '◁',
    emoji: '⏳',
    hint: 'Give the oldest valid answer',
    shortHint: 'Oldest answer',
  },
  future: {
    label: 'Future',
    symbol: '▷',
    emoji: '🔮',
    hint: 'Give the most recent valid answer',
    shortHint: 'Newest answer',
  },
}

export const WONDERHOPS_TIER_EMOJI: Record<WonderhopsTier, string> = {
  parfait: '⭐',
  excellent: '🟩',
  bien: '🟨',
  bof: '🟧',
  rate: '🟥',
  temps: '⬜',
}

export type WonderhopsEntry = {
  label: string
  aliases?: string[] | undefined
  popularity: number
  year: number
  hasYear?: boolean | undefined
  offList?: boolean | undefined
  hideInReveal?: boolean | undefined
  minTier?: number | undefined
}

export type WonderhopsPrompt = {
  id: string
  prompt: string
  entries: WonderhopsEntry[]
  avecExcellent?: boolean | undefined
  cielSansPlanchers?: boolean | undefined
  evidences?: boolean | undefined
  paliersDoux?: boolean | undefined
  rareteRelative?: boolean | undefined
  plancherFixe?: boolean | undefined
  limiteRouge?: number | undefined
  limiteRougeHaute?: number | undefined
  superTemps?: number | undefined
  paliersFans?: number | undefined
  queue?: [number, number][] | undefined
  pieges?: string[] | undefined
  fautesMax?: number | undefined
  fautesDes?: number | undefined
}

export type WonderhopsOtherAnswer = {
  label: string
  popularity: number
  year: number | null
  tier?: WonderhopsTier | undefined
  isMine: boolean
}

export type WonderhopsRejectionReason = 'timeout' | 'no-letters' | 'non-answer' | 'not-in-archive'

export type WonderhopsHopResult = {
  promptId: string
  prompt: string
  answer: string
  matchedLabel: string | null
  accepted: boolean
  rejectionReason?: WonderhopsRejectionReason | undefined
  tier: WonderhopsTier
  score: number
  detail: string
  otherAnswers: WonderhopsOtherAnswer[]
}

/** Returns the hop clock duration in seconds for a Wonderhops mode (40s in Abyss, 30s otherwise). */
export function wonderhopsSecondsForMode(mode: WonderhopsMode): number {
  return mode === 'abyss' ? WONDERHOPS_ABYSS_SECONDS : WONDERHOPS_SECONDS_PER_HOP
}

/** Returns display metadata for a Wonderhops mode. */
export function wonderhopsModeMeta(mode: WonderhopsMode) {
  return MODE_META[mode]
}

/** Computes the 1-based daily edition number from Wonderhop's 2026-10-05 launch date. */
export function wonderhopsPuzzleNumber(day: string): number {
  const epoch = Date.UTC(2026, 9, 5)
  const [y = 2026, m = 10, d = 5] = day.split('-').map(Number)
  const target = Date.UTC(y, m - 1, d)
  return Math.max(1, Math.floor((target - epoch) / 86400000) + 1)
}

/** Normalizes case, accents, ligatures, leading articles, and punctuation for answer matching. */
function normalizeAnswer(raw: string): string {
  const mapped = raw
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/ł/gi, 'l')
    .replace(/ı/g, 'i')
    .replace(/[đð]/gi, 'd')
    .replace(/ø/gi, 'o')
    .replace(/þ/gi, 'th')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/([a-z])\s?\+\+(?![a-z0-9])/g, '$1 plus plus')
    .replace(/([a-z])#(?![a-z0-9])/g, '$1 sharp')
  const withoutArticle = mapped.replace(
    /^(?:the |a |an |l'|le |la |les |un |une |des |du |el |los |las |una |il |lo |gli |i |uno |o |os |as |um |uma |der |die |das |ein |eine |de |het |een )/,
    '',
  )
  const base = withoutArticle.trim() ? withoutArticle : mapped
  return base.replace(/[^a-z0-9\p{L}\p{N}]+/gu, ' ').trim()
}

const NON_ANSWER_PHRASES =
  /^(?:idk|idc|dunno|no idea|i ?dont know|i do not know|i have no idea|no clue|skip|pass|je (?:ne )?sais pas|j sais pas|jsais pas|jsp|chais pas|aucune idee|j en sais rien|je passe|no se|no lo se|ni idea|nao sei|sei la|nem ideia|nao faco ideia|keine ahnung|ich weiss (?:es )?nicht|weiss nicht|weiss ich nicht|non lo so|boh|non so|geen idee|weet ik niet|weet niet|nie wiem|nie mam pojecia|bilmiyorum|bilmem|fikrim yok|tidak tahu|gak tau|ga tau|gatau|nggak tau|ngga tau|entahlah)(?: .*)?$/u
const SKIP_WORDS = new Set(['skip', 'pass', 'boh'])
const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'azertyuiop', 'qsdfghjklm', 'wxcvbn']

/** Checks whether input is a skip phrase, repeated-character mash, or keyboard walk (`ky` in wonderhop.io). */
function isNonAnswerInput(raw: string): boolean {
  const norm = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/['’`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  if (!norm) return false
  const firstWord = norm.split(' ')[0] ?? ''
  if (NON_ANSWER_PHRASES.test(norm) && (!SKIP_WORDS.has(firstWord) || norm === firstWord)) return true
  const compact = norm.replace(/ /g, '')
  if (/^[a-z]+$/.test(compact) && /(.)\1{3,}/.test(compact) && new Set(compact).size <= 3) return true
  if (/^[a-z]+$/.test(compact)) {
    for (const row of KEYBOARD_ROWS) {
      for (const dir of [row, [...row].reverse().join('')]) {
        for (let i = 0; i + 6 <= dir.length; i += 1) {
          if (compact.includes(dir.slice(i, i + 6))) return true
        }
      }
    }
  }
  return false
}

/** Checks singular/plural equivalence (`s`, `es`, `y`/`ies`) for normalized answer variants. */
function isPluralVariant(a: string, b: string): boolean {
  if (a === b) return true
  const checkOneWay = (singular: string, plural: string) => {
    if (singular.length >= 3 && plural === `${singular}s`) return true
    if ((singular.length >= 4 || /(?:s|x|z|ch|sh)$/.test(singular)) && plural === `${singular}es`) return true
    if (singular.length >= 3 && singular.endsWith('y') && !/[aeiou]y$/.test(singular)) {
      if (plural === `${singular.slice(0, -1)}ies`) return true
    }
    return false
  }
  return checkOneWay(a, b) || checkOneWay(b, a)
}

/** Checks whether normalized input matches a prompt's explicit typo trap (`pieges`). */
function isPromptTrap(prompt: WonderhopsPrompt, cleaned: string): boolean {
  if (!prompt.pieges?.length) return false
  const compactTarget = cleaned.replace(/ /g, '')
  return prompt.pieges.some((trap) => {
    const t = normalizeAnswer(trap)
    return t === cleaned || t.replace(/ /g, '') === compactTarget
  })
}

/** Computes optimal string alignment (Damerau-Levenshtein) distance between two normalized strings. */
function damerauDistance(a: string, b: string): number {
  const n = a.length
  const m = b.length
  const dp = Array.from({ length: n + 1 }, (_, i) => {
    const row = Array<number>(m + 1).fill(0)
    row[0] = i
    return row
  })
  for (let j = 0; j <= m; j += 1) dp[0]![j] = j
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let val = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2]![j - 2]! + 1)
      }
      dp[i]![j] = val
    }
  }
  return dp[n]![m]!
}

/** Returns Wonderhop's allowed typo edit budget for a given string length. */
function allowedTypos(len: number): number {
  return len < 5 ? 0 : len <= 8 ? 1 : 2
}

/** Extracts numeric/roman tokens so typo matching never swaps distinct numbers (e.g. World War 1 vs 2). */
function extractNumerals(norm: string): string {
  const romanRe = /^x{0,3}(?:ix|iv|v?i{0,3})$/
  return norm
    .split(' ')
    .filter((tok) => /^\d+$/.test(tok) || (tok !== '' && romanRe.test(tok)))
    .join(' ')
}

/** Checks word-by-word edit distance when comparing multi-word phrases of equal word count. */
function wordsMatchWithinTypos(a: string, b: string): boolean {
  const wa = a.split(' ')
  const wb = b.split(' ')
  if (wa.length < 2 || wa.length !== wb.length) return true
  for (let i = 0; i < wa.length; i += 1) {
    const minLen = Math.min(wa[i]!.length, wb[i]!.length)
    const maxEdit = minLen >= 6 && wa[i]![0] === wb[i]![0] ? 2 : Math.max(1, allowedTypos(minLen))
    if (damerauDistance(wa[i]!, wb[i]!) > maxEdit) return false
  }
  return true
}

/** Normalizes common British/American suffix variants (`S` in wonderhop.io verdict.js). */
function normalizeBritishAmerican(norm: string): string {
  return norm
    .replace(/our\b/g, 'or')
    .replace(/tre\b/g, 'ter')
    .replace(/bre\b/g, 'ber')
    .replace(/ise\b/g, 'ize')
    .replace(/yse\b/g, 'yze')
    .replace(/ogue\b/g, 'og')
}

/** Strips trailing parenthetical qualifiers for fallback exact matching. */
function stripParens(raw: string): string {
  return raw.replace(/\s*\([^()]*\)\s*$/, '')
}

/** Picks the highest-scoring matching entry index, preferring listed entries over off-list entries (`je` in verdict.js). */
function pickBestEntryIndex(prompt: WonderhopsPrompt, mode: WonderhopsMode, indices: number[]): number {
  const listed = indices.filter((idx) => !prompt.entries[idx]!.offList)
  const pool = listed.length > 0 ? listed : indices
  const scoreKey = (idx: number) => {
    const e = prompt.entries[idx]!
    if (mode === 'past') return e.hasYear !== false ? -e.year : -Infinity
    if (mode === 'future') return e.hasYear !== false ? e.year : -Infinity
    return mode === 'sky' ? e.popularity : -e.popularity
  }
  return pool.reduce((best, idx) => (scoreKey(idx) > scoreKey(best) ? idx : best), pool[0]!)
}

/** Collects all normalized strings for an entry (label plus aliases). */
function entryForms(entry: WonderhopsEntry): string[] {
  const raw = [entry.label, ...(entry.aliases ?? [])]
  const seen = new Set<string>()
  const out: string[] = []
  for (const r of raw) {
    const norm = normalizeAnswer(r)
    if (norm && !seen.has(norm)) {
      seen.add(norm)
      out.push(norm)
    }
  }
  return out
}

/** Matches user input against prompt entries using exact normalization first, then bounded typo distance. */
function findMatchingEntry(prompt: WonderhopsPrompt, mode: WonderhopsMode, rawAnswer: string): WonderhopsEntry | null {
  const cleaned = normalizeAnswer(rawAnswer)
  if (!cleaned) return null

  const formsPerEntry = prompt.entries.map((e) => entryForms(e))
  const exactHits: number[] = []
  for (let i = 0; i < formsPerEntry.length; i += 1) {
    const forms = formsPerEntry[i]!
    if (forms.includes(cleaned)) {
      exactHits.push(i)
      continue
    }
    const entry = prompt.entries[i]!
    if (!entry.offList) {
      const strippedForms = [entry.label, ...(entry.aliases ?? [])]
        .map((s) => (stripParens(s) !== s ? normalizeAnswer(stripParens(s)) : ''))
        .filter((s) => s.length >= 4)
      if (strippedForms.includes(cleaned)) exactHits.push(i)
    }
  }

  if (exactHits.length > 0) {
    return prompt.entries[pickBestEntryIndex(prompt, mode, exactHits)]!
  }

  // Check verified compact (space-collapsed), British/American spelling, and singular/plural variants
  const compactCleaned = cleaned.replace(/ /g, '')
  const britCleaned = normalizeBritishAmerican(cleaned)
  if (!isPromptTrap(prompt, cleaned)) {
    const variantHits: number[] = []
    for (let i = 0; i < formsPerEntry.length; i += 1) {
      const forms = formsPerEntry[i]!
      const entry = prompt.entries[i]!
      const stripped = !entry.offList
        ? [entry.label, ...(entry.aliases ?? [])]
            .map((s) => (stripParens(s) !== s ? normalizeAnswer(stripParens(s)) : ''))
            .filter((s) => s.length >= 4)
        : []
      const candidates = [...forms, ...stripped]
      const matchedVariant = candidates.some((form) => {
        const compactForm = form.replace(/ /g, '')
        if (compactCleaned.length >= 3 && compactCleaned === compactForm) return true
        if (britCleaned === normalizeBritishAmerican(form)) return true
        return (
          isPluralVariant(cleaned, form) ||
          isPluralVariant(britCleaned, normalizeBritishAmerican(form)) ||
          (compactCleaned.length >= 3 && isPluralVariant(compactCleaned, compactForm))
        )
      })
      if (matchedVariant) variantHits.push(i)
    }
    if (variantHits.length > 0) {
      return prompt.entries[pickBestEntryIndex(prompt, mode, variantHits)]!
    }
  }

  const maxEditsCap = prompt.fautesMax ?? Infinity
  const minWordLen = prompt.fautesDes ?? 0
  const compact = (s: string) => (minWordLen ? s.replace(/ /g, '') : s)
  const targetNum = extractNumerals(cleaned)
  const compactTarget = compact(cleaned)

  let bestDist = Infinity
  const bestIndices: number[] = []

  for (let i = 0; i < formsPerEntry.length; i += 1) {
    for (const form of formsPerEntry[i]!) {
      const candidate = compact(form)
      if (Math.min(candidate.length, compactTarget.length) < minWordLen) continue
      const budget = Math.min(allowedTypos(Math.min(candidate.length, compactTarget.length)), maxEditsCap)
      if (budget === 0 || Math.abs(candidate.length - compactTarget.length) > budget) continue
      if (extractNumerals(form) !== targetNum) continue
      const dist = damerauDistance(candidate, compactTarget)
      if (dist > budget || !wordsMatchWithinTypos(candidate, compactTarget)) continue
      if (dist < bestDist) {
        bestDist = dist
        bestIndices.length = 0
        bestIndices.push(i)
      } else if (dist === bestDist && !bestIndices.includes(i)) {
        bestIndices.push(i)
      }
    }
  }

  if (bestIndices.length === 0) return null
  if (
    prompt.pieges?.some((trap) => {
      const t = compact(normalizeAnswer(trap))
      return t && Math.abs(t.length - compactTarget.length) <= bestDist && damerauDistance(t, compactTarget) <= bestDist
    })
  ) {
    return null
  }
  return prompt.entries[pickBestEntryIndex(prompt, mode, bestIndices)]!
}

/** Computes cumulative popularity share for Sky tail fallback (`rt` in verdict.js). */
function skyTailShare(p: number, ps: number[]): number {
  if (ps.length === 0) return 1
  const total = ps.reduce((s, x) => s + x, 0)
  if (total <= 0) return 1
  const above = ps.filter((x) => x > p).reduce((s, x) => s + x, 0)
  return Math.min(1, (above + p) / total)
}

/** Computes Wonderhop's cumulative rarity percentile (`R` in verdict.js). */
function abyssRarityRatio(p: number, ps: number[], queue: [number, number][] = [], splitTies = false): number {
  const total = ps.reduce((s, x) => s + x, 0) + queue.reduce((s, [v, w]) => s + v * w, 0)
  if (total <= 0) return 1
  const above =
    ps.filter((x) => x > p).reduce((s, x) => s + x, 0) + queue.reduce((s, [v, w]) => s + (v > p ? v * w : 0), 0)
  const ties = splitTies
    ? ps.filter((x) => x === p).reduce((s, x) => s + x, 0) + queue.reduce((s, [v, w]) => s + (v === p ? v * w : 0), 0)
    : 0
  return Math.min(1, (above + Math.max(ties, p) / 2) / total)
}

/** Computes Abyss tier thresholds (`ot` in verdict.js). */
function abyssThresholds(prompt: WonderhopsPrompt) {
  if (prompt.paliersFans === 1) {
    return { parfait: 0.9, excellent: 0.6, bien: 0.35, bof: 0.15 }
  }
  const n = prompt.entries.length
  const t = prompt.paliersDoux ? Math.min(1, Math.max(0, (n - 50) / 150)) : 0
  const lerp = (a: number, b: number) => a + t * (b - a)
  return {
    parfait: lerp(0.97, 0.93),
    excellent: lerp(0.78, 0.65),
    bien: lerp(0.6, 0.45),
    bof: lerp(0.4, 0.25),
  }
}

/** Computes the tier for Sky or Abyss (`ut` + `pt` in verdict.js). */
function scoreVerticalTier(prompt: WonderhopsPrompt, mode: 'sky' | 'abyss', entry: WonderhopsEntry): WonderhopsTier {
  const listed = prompt.entries.filter((e) => !e.offList)
  const top = listed.reduce((m, e) => Math.max(m, e.popularity), 0)
  const listedPs = listed.map((e) => e.popularity)
  const p = entry.popularity

  if (mode === 'sky') {
    if (p >= top) return 'parfait'
    if (prompt.cielSansPlanchers) {
      if (p >= top * 0.6) return 'excellent'
      if (p >= top * 0.3) return 'bien'
      if (p >= 4 || skyTailShare(p, listedPs) <= 0.8) return 'bof'
      return 'rate'
    }
    if (prompt.avecExcellent && p >= Math.max(8, top * 0.6)) return 'excellent'
    const greatFloor = prompt.avecExcellent ? Math.max(8, top * 0.3) : Math.max(8, top * 0.4)
    if (p >= greatFloor) return 'bien'
    if (p >= 4) return 'bof'
    return 'rate'
  }

  const queueMin = prompt.queue?.length ? Math.min(...prompt.queue.map(([v]) => v)) : Infinity
  const minP = Math.min(listed.length ? listed.reduce((m, e) => Math.min(m, e.popularity), Infinity) : 0, queueMin)
  const allPs = prompt.entries.map((e) => e.popularity)

  let tier: WonderhopsTier
  if (prompt.evidences) {
    if (p <= minP) {
      tier = 'parfait'
    } else {
      const ratio = abyssRarityRatio(p, allPs, prompt.queue ?? [], true)
      const th = abyssThresholds(prompt)
      tier =
        ratio >= th.parfait
          ? 'parfait'
          : ratio >= th.excellent
            ? 'excellent'
            : ratio >= th.bien
              ? 'bien'
              : ratio >= th.bof
                ? 'bof'
                : 'rate'
    }
  } else if (prompt.rareteRelative && prompt.avecExcellent) {
    if (p <= minP || p <= 0.1) tier = 'parfait'
    else {
      const ratio = abyssRarityRatio(p, allPs)
      tier = ratio >= 0.78 ? 'excellent' : ratio >= 0.6 ? 'bien' : ratio >= 0.4 ? 'bof' : 'rate'
    }
  } else if (p <= minP || p <= 0.5) {
    tier = 'parfait'
  } else if (prompt.rareteRelative) {
    const ratio = abyssRarityRatio(p, allPs)
    tier = ratio >= 0.9 && p <= 2 ? 'parfait' : ratio >= 0.65 ? 'bien' : ratio >= 0.4 ? 'bof' : 'rate'
  } else {
    tier = p <= 1.5 ? 'bien' : p <= 3 ? 'bof' : 'rate'
  }

  if (prompt.plancherFixe) {
    const fixedTier: WonderhopsTier = p <= 0.1 ? 'bien' : p <= 0.5 ? 'bof' : 'rate'
    const order: WonderhopsTier[] = ['rate', 'bof', 'bien', 'excellent', 'parfait']
    if (order.indexOf(fixedTier) > order.indexOf(tier)) tier = fixedTier
  }

  if (entry.minTier !== undefined) {
    const order: WonderhopsTier[] = ['rate', 'bof', 'bien', 'excellent', 'parfait']
    const idx = order.indexOf(tier)
    const cap = Math.min(entry.minTier, Math.max(entry.minTier - 1, idx))
    if (idx >= 0 && order[cap]) tier = order[cap]!
  }

  return tier
}

/** Computes the tier for Past or Future (`G` in verdict.js). */
function scoreTimeTier(prompt: WonderhopsPrompt, mode: 'past' | 'future', entry: WonderhopsEntry): WonderhopsTier {
  const years = prompt.entries.filter((e) => e.hasYear !== false).map((e) => e.year)
  if (entry.hasYear === false || years.length === 0) return 'bof'

  const betterCount = years.filter((y) => (mode === 'past' ? y < entry.year : y > entry.year)).length
  const ratio = betterCount / years.length
  const parfaitLimit = prompt.avecExcellent ? 0.03 : 0.05
  const okLimit =
    typeof prompt.limiteRougeHaute === 'number' && prompt.limiteRougeHaute > 0.75 && prompt.limiteRougeHaute <= 0.99
      ? prompt.limiteRougeHaute
      : typeof prompt.limiteRouge === 'number' && prompt.limiteRouge >= 0.5 && prompt.limiteRouge <= 0.75
        ? prompt.limiteRouge
        : 0.5
  const greatLimit =
    typeof prompt.superTemps === 'number' && prompt.superTemps >= 0.25 && prompt.superTemps <= 0.9
      ? prompt.superTemps
      : prompt.paliersDoux
        ? 0.4
        : 0.25

  if (betterCount === 0 || ratio <= parfaitLimit) return 'parfait'
  if (prompt.avecExcellent && ratio <= 0.12) return 'excellent'
  if (ratio <= greatLimit) return 'bien'
  if (ratio <= okLimit) return 'bof'
  return 'rate'
}

/** Formats a popularity percentage the way Wonderhop does (`<1%` uses 2 decimals, otherwise 1). */
export function formatWonderhopsPercent(p: number): string {
  const digits = p < 1 ? 2 : 1
  const factor = 10 ** digits
  const rounded = Math.round(p * factor) / factor
  return `${rounded.toLocaleString('en-CA', { maximumFractionDigits: digits })}%`
}

/** Formats a historical year the way Wonderhop does (BCE suffix for negative years). */
export function formatWonderhopsYear(year: number): string {
  return year < 0 ? `${Math.abs(year)} BC` : `${year}`
}

/** Computes tier and score for a matched entry in a prompt and mode. */
function evaluateEntryTier(prompt: WonderhopsPrompt, mode: WonderhopsMode, entry: WonderhopsEntry): WonderhopsTier {
  return mode === 'sky' || mode === 'abyss'
    ? scoreVerticalTier(prompt, mode, entry)
    : scoreTimeTier(prompt, mode, entry)
}

/** Builds Wonderhop's reveal list of other answers (`Lt` / `It` in verdict.js). */
function buildOtherAnswers(
  prompt: WonderhopsPrompt,
  mode: WonderhopsMode,
  matched: WonderhopsEntry | null,
): WonderhopsOtherAnswer[] {
  if (mode === 'sky') {
    const top4 = [...prompt.entries]
      .sort((a, b) => b.popularity - a.popularity)
      .filter((e) => !e.hideInReveal)
      .slice(0, 4)
    const list: WonderhopsOtherAnswer[] = top4.map((e) => ({
      label: e.label,
      popularity: e.popularity,
      year: null,
      isMine: e === matched,
    }))
    if (matched && !top4.includes(matched)) {
      list.push({ label: matched.label, popularity: matched.popularity, year: null, isMine: true })
    }
    return list
  }

  const byTier = new Map<WonderhopsTier, WonderhopsEntry>()
  const sorted = [...prompt.entries].sort((a, b) => b.popularity - a.popularity)
  for (const e of sorted) {
    if (e.hideInReveal) continue
    if ((mode === 'past' || mode === 'future') && e.hasYear === false) continue
    const tier = evaluateEntryTier(prompt, mode, e)
    if (!byTier.has(tier)) byTier.set(tier, e)
  }

  const matchedTier = matched ? evaluateEntryTier(prompt, mode, matched) : null
  const isTime = mode === 'past' || mode === 'future'
  const out: WonderhopsOtherAnswer[] = []
  for (const tier of TIER_ORDER) {
    const rep = byTier.get(tier)
    if (rep && tier !== matchedTier) {
      out.push({
        label: rep.label,
        popularity: rep.popularity,
        year: isTime ? rep.year : null,
        tier,
        isMine: false,
      })
    }
  }
  if (matched && matchedTier) {
    out.push({
      label: matched.label,
      popularity: matched.popularity,
      year: isTime ? matched.year : null,
      tier: matchedTier,
      isMine: true,
    })
  }
  return out.sort((a, b) => TIER_ORDER.indexOf(a.tier ?? 'rate') - TIER_ORDER.indexOf(b.tier ?? 'rate'))
}

/** Builds Wonderhop's English verdict sentence (`Gt` / `Kt` / `qt` in verdict.js). */
function buildVerdictDetail(
  prompt: WonderhopsPrompt,
  mode: WonderhopsMode,
  entry: WonderhopsEntry,
  tier: WonderhopsTier,
): string {
  if (mode === 'sky') {
    if (entry.offList) return 'Not on the list: just a small step up.'
    const pct = formatWonderhopsPercent(entry.popularity)
    if (tier === 'rate') return `Rarely given (${pct}): just a small step up.`
    const rank = prompt.entries.filter((e) => e.popularity > entry.popularity).length + 1
    return rank === 1 ? "It's the #1 answer." : `It's the #${rank} answer: ${pct} gave it.`
  }

  if (mode === 'abyss') {
    const pct = formatWonderhopsPercent(entry.popularity)
    return tier === 'rate' ? `Too common (${pct}): just a small step down.` : `Well hidden: only ${pct} gave it.`
  }

  if (entry.hasYear === false) return 'Date unknown: it counts as OK.'
  const yearText = formatWonderhopsYear(entry.year)
  if (tier === 'rate') {
    return mode === 'past'
      ? `Too recent (${yearText}): just a small step into the past.`
      : `Too old (${yearText}): just a small step into the future.`
  }
  const years = prompt.entries.filter((e) => e.hasYear !== false).map((e) => e.year)
  const rank = years.filter((y) => (mode === 'past' ? y < entry.year : y > entry.year)).length + 1
  if (rank === 1) {
    return mode === 'past'
      ? `The oldest answer on the list: ${yearText}.`
      : `The most recent answer on the list: ${yearText}.`
  }
  return mode === 'past' ? `The #${rank} oldest answer: ${yearText}.` : `The #${rank} most recent answer: ${yearText}.`
}

/** Scores a single Wonderhops answer for a prompt and mode; rejects unaccepted entries with 0 points. */
export function scoreWonderhopsAnswer(
  prompt: WonderhopsPrompt,
  mode: WonderhopsMode,
  rawAnswer: string,
): WonderhopsHopResult {
  const cleaned = rawAnswer.trim()
  if (!cleaned) {
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: '',
      matchedLabel: null,
      accepted: false,
      rejectionReason: 'timeout',
      tier: 'temps',
      score: 0,
      detail: "Time's up.",
      otherAnswers: buildOtherAnswers(prompt, mode, null),
    }
  }

  const match = findMatchingEntry(prompt, mode, cleaned)
  if (!match) {
    const rejectionReason: WonderhopsRejectionReason = !/\p{L}/u.test(cleaned)
      ? 'no-letters'
      : isNonAnswerInput(cleaned)
        ? 'non-answer'
        : 'not-in-archive'
    const detail =
      rejectionReason === 'no-letters'
        ? 'Write it out in letters.'
        : rejectionReason === 'non-answer'
          ? "That doesn't look like an answer. Give it a real try!"
          : 'Not in the dated archive for this prompt — unlisted answers require Wonderhop’s live judge.'
    return {
      promptId: prompt.id,
      prompt: prompt.prompt,
      answer: cleaned,
      matchedLabel: null,
      accepted: false,
      rejectionReason,
      tier: 'rate',
      score: 0,
      detail,
      otherAnswers: [],
    }
  }

  const tier = evaluateEntryTier(prompt, mode, match)
  const score = TIER_POINTS[tier]
  return {
    promptId: prompt.id,
    prompt: prompt.prompt,
    answer: cleaned,
    matchedLabel: match.label,
    accepted: true,
    tier,
    score,
    detail: buildVerdictDetail(prompt, mode, match, tier),
    otherAnswers: buildOtherAnswers(prompt, mode, match),
  }
}

/** Replays a full 7-hop Wonderhops run and returns total score and per-hop results. */
export function replayWonderhops(
  mode: WonderhopsMode,
  answers: string[],
  prompts: readonly WonderhopsPrompt[],
): { score: number; hops: WonderhopsHopResult[] } {
  const hops = prompts.map((p, i) => scoreWonderhopsAnswer(p, mode, answers[i] ?? ''))
  const score = hops.reduce((sum, h) => sum + h.score, 0)
  return { score, hops }
}

/** Formats Wonderhop's single-direction share text for clipboard sharing. */
export function formatWonderhopsShare(input: {
  editionId: string | number
  day: string
  mode: WonderhopsMode
  results: readonly WonderhopsHopResult[]
}): string {
  const meta = MODE_META[input.mode]
  const total = input.results.reduce((sum, r) => sum + r.score, 0)
  const blocks = input.results.map((r) => WONDERHOPS_TIER_EMOJI[r.tier]).join('')
  return [
    `Wonderhop #${input.editionId} · ${meta.emoji} ${meta.label} ${total}/${WONDERHOPS_MAX_SCORE}`,
    blocks,
    `https://sfjc.dev/games/wonderhops?d=${input.day}`,
  ].join('\n')
}

/** Formats Wonderhop's day-wide share text across all 4 daily directions (Sky, Abyss, Past, Future). */
export function formatWonderhopsDayShare(input: {
  editionId: string | number
  day: string
  runs: Partial<Record<WonderhopsMode, readonly WonderhopsHopResult[]>>
}): string {
  const playedTotal = WONDERHOPS_MODES.reduce((sum, m) => {
    const hops = input.runs[m]
    return sum + (hops ? hops.reduce((s, h) => s + h.score, 0) : 0)
  }, 0)
  const lines = WONDERHOPS_MODES.map((m) => {
    const meta = MODE_META[m]
    const hops = input.runs[m]
    if (!hops) return `${meta.emoji} ${meta.label} ${'⬜'.repeat(WONDERHOPS_ROUNDS)} 😢`
    const score = hops.reduce((s, h) => s + h.score, 0)
    const blocks = hops.map((r) => WONDERHOPS_TIER_EMOJI[r.tier]).join('')
    return `${meta.emoji} ${meta.label} ${blocks} ${score}`
  })
  return [
    `Wonderhop #${input.editionId} · ${playedTotal}/${WONDERHOPS_DAY_MAX_SCORE}`,
    ...lines,
    `https://sfjc.dev/games/wonderhops?d=${input.day}`,
  ].join('\n')
}
