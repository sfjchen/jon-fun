/**
 * Reads the publisher's puzzles into the fields the player uses, and resolves each written puzzle's answer pool the
 * way the original's page script does, so the player and the score check judge a guess against the same names.
 */

import { z } from 'zod'
import data from '../../../data/orbs/pools.json'
import {
  ORB_COLORS,
  orbsAnswerName,
  orbsListed,
  PUBLISHER_ORBS_MATCHING_FROM,
  PUBLISHER_ORBS_RANKED_FROM,
} from '@/lib/publisher-orbs'

const text = z.string()
const optionalText = text.optional()
/** A text the player can do without: any other shape reads as absent, so it never makes a day unplayable. */
const soft = text.optional().catch(undefined)
const texts = z.array(text)
const alias = z.union([text, z.object({ value: text, mode: z.literal('contains'), wholeWord: z.boolean().optional() })])
const aliases = z.record(text, z.array(alias))
const answer = z.union([text, z.object({ name: text, display: optionalText })])
const answers = z.array(answer)
const overrides = z.object({ add: aliases.optional(), remove: texts.optional(), aliases: aliases.optional() })
const context = z.union([
  text,
  z.object({ base: optionalText, resolutions: texts.optional(), overrides: overrides.optional() }),
])
/** A resolved pool: each known name with its accepted spellings. `kind` marks the 2 pools that take no near miss. */
const matching = z.object({ pool: aliases, kind: z.enum(['dictionary', 'domain']).optional() })
/**
 * What a puzzle's or a clue's input takes: the characters, the case, the length and a pattern to fit. A mask in a
 * shape not read here is dropped, so it never makes a day unplayable.
 */
const mask = z.object({
  allow: optionalText,
  disallowChars: optionalText,
  case: optionalText,
  maxLength: z.number().int().nonnegative().optional(),
  pattern: optionalText,
  flags: optionalText,
  hint: optionalText,
  size: z.number().positive().optional().catch(undefined),
})
const answerFields = {
  aliases: aliases.optional(),
  context: context.optional(),
  inputMask: mask.optional().catch(undefined),
}
const threshold = z.number().int().positive()
const seriesNavigation = z
  .object({
    id: text,
    currentEdition: threshold,
    editions: z.array(z.object({ id: text, title: text, edition: threshold, path: text })),
  })
  .optional()
  .catch(undefined)
const base = {
  id: text,
  title: text,
  description: text,
  explanation: optionalText,
  notice: optionalText,
  footnote: optionalText,
  reveal: soft,
  seriesNavigation,
  topics: texts.optional().catch(undefined),
  /** Set here, not by the publisher: the round plays by the original's rules, which the first ranked days did not. */
  original: z.literal(true).optional(),
  starThresholds: z.tuple([threshold, threshold, threshold]),
}
const pair = z.object({ itemA: text, itemB: text, display: optionalText })
const span = z.tuple([z.number(), z.number()]).optional().catch(undefined)
const puzzleSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('bijection'),
    pairs: z
      .array(
        pair.extend({
          id: text,
          sortA: z.number().optional(),
          sortB: z.number().optional(),
          matchedDisplay: soft,
          lifespanA: span,
          lifespanB: span,
        }),
      )
      .min(1),
    separator: soft,
    wrongPairNudge: soft,
    revealOrder: soft,
    columnA: optionalText,
    columnB: optionalText,
    neutralPairs: z.array(pair).optional(),
    expectedWrong: z.array(pair).optional(),
  }),
  z.object({
    ...base,
    type: z.literal('categorization'),
    categories: texts.min(1),
    categoryIcons: z.record(text, text).optional(),
    categoryButtonLabels: z.record(text, text).optional().catch(undefined),
    showCategoryRemainingCounts: z.boolean().optional().catch(undefined),
    categoryLayout: z.enum(['stacked', 'side-by-side']).optional().catch(undefined),
    items: z
      .array(z.object({ id: text, text, description: optionalText, category: text, reveal: optionalText }))
      .min(1),
  }),
  z.object({
    ...base,
    ...answerFields,
    type: z.literal('themed'),
    clues: z
      .array(
        z.object({
          id: text,
          hint: text,
          answers: answers.min(1),
          reveal: optionalText,
          revealedHint: soft,
          placeholder: soft,
          inputType: soft,
          neutralAnswers: answers.optional(),
          expectedWrong: answers.optional(),
          expectedWrongDefault: soft,
          wrongAnswerMissingSubstring: soft,
          ...answerFields,
          pool: optionalText,
        }),
      )
      .min(1),
    placeholder: optionalText,
    consonantVowelFeedback: z.boolean().optional().catch(undefined),
    disableBlurSubmit: z.boolean().optional().catch(undefined),
    pools: z.record(text, matching).optional(),
  }),
  z.object({
    ...base,
    ...answerFields,
    type: z.enum(['open-ended', 'long-list']),
    answers: answers.min(1),
    neutralAnswers: answers.optional(),
    expectedWrong: answers.optional(),
    expectedWrongDefault: optionalText,
    // Capped, since the player resolves its markers with patterns that slow down on a very long text.
    progressList: text.max(20000).optional().catch(undefined),
    groups: z
      .array(z.object({ key: text, label: text, members: texts }))
      .optional()
      .catch(undefined),
    groupDisplay: soft,
    placeholderNoun: soft,
    placeholderMode: soft,
    disableBlurSubmit: z.boolean().optional().catch(undefined),
    matching: matching.optional(),
  }),
])

export type PublisherPuzzle = z.infer<typeof puzzleSchema>
export type PublisherAnswer = z.infer<typeof answer>
export type PublisherAliases = z.infer<typeof aliases>
export type PublisherMatching = z.infer<typeof matching>
export type PublisherMask = z.infer<typeof mask>
export type PublisherAnswerFields = Pick<Extract<PublisherPuzzle, { type: 'themed' }>, 'aliases' | 'context'>
type Context = z.infer<typeof context> | undefined
type Answers = PublisherAnswer[] | undefined

const POOLS = data.pools as unknown as Record<string, PublisherAliases>
const OLYMPIC = data.olympic as { pool: PublisherAliases; paths: Record<string, { sources: string[]; target: string }> }

/**
 * Builds the pool of a clue or an open puzzle. A context that names a built-in pool takes it with the context's own
 * changes applied: Olympic teams folded into their successors, names removed, names added and spellings appended.
 * Any other context takes the answers with their plain spellings: a people pool adds a last name no other answer
 * shares, and a general pool the listed non-answers in `others`. `shared` marks a pool that ignores the answers.
 */
function resolveMatching(
  named: Context,
  listed: PublisherAliases | undefined,
  answers: PublisherAnswer[],
  others: Answers[],
): PublisherMatching & { shared?: true } {
  const base = typeof named === 'object' ? named.base : named
  const olympic = typeof named === 'object' && base === 'olympic-countries'
  const builtIn = olympic ? OLYMPIC.pool : orbsListed(POOLS, base ?? '')
  if (builtIn) {
    const pool = { ...builtIn }
    if (typeof named !== 'object') return { pool, shared: true }
    for (const path of olympic ? (named.resolutions ?? []) : [])
      for (const from of orbsListed(OLYMPIC.paths, path)?.sources ?? []) {
        const { target } = OLYMPIC.paths[path]!
        const moved = pool[from] ?? []
        delete pool[from]
        pool[target] = [...new Set([...(pool[target] ?? []), from, ...moved])]
      }
    for (const name of named.overrides?.remove ?? []) delete pool[name]
    Object.assign(pool, named.overrides?.add)
    for (const [name, added] of Object.entries(named.overrides?.aliases ?? {}))
      if (Object.hasOwn(pool, name)) pool[name] = [...pool[name]!, ...added]
    return { pool, shared: true }
  }
  const names = (list: Answers) => (list ?? []).map(orbsAnswerName)
  const spellings = (name: string) => (orbsListed(listed, name) ?? []).filter((entry) => typeof entry === 'string')
  const own = names(answers)
  if (named === 'domain') return { pool: Object.fromEntries(own.map((name) => [name, []])), kind: 'domain' }
  const pool: PublisherAliases = Object.fromEntries(own.map((name) => [name, spellings(name)]))
  if (named === 'dictionary') return { pool, kind: 'dictionary' }
  if (named !== 'people') {
    for (const name of others.flatMap(names)) if (!Object.hasOwn(pool, name)) pool[name] = spellings(name)
    return { pool }
  }
  const lastName = (name: string) => {
    const parts = name.split(' ')
    const last = parts.length - (/^Jr\.?$/i.test(parts.at(-1)!) ? 2 : 1)
    if (parts.length < 2 || last < 1) return null
    const particle = last >= 2 && /^(de|del|di|van|von|le|la|el|al)$/i.test(parts[last - 1]!)
    return (particle ? parts[last - 1] + ' ' : '') + parts[last]
  }
  const lower = own.map((name) => name.toLowerCase())
  const lasts = own.map((name) => lastName(name)?.toLowerCase())
  for (const name of own) {
    const last = lastName(name)
    const key = last?.toLowerCase()
    if (!last || lasts.filter((other) => other === key).length !== 1 || lower.includes(key!)) continue
    if (!pool[name]!.some((entry) => typeof entry === 'string' && entry.toLowerCase() === key)) pool[name]!.push(last)
  }
  return { pool }
}

/**
 * Sends the fields used by the player. The source snapshot retains the full published payload. A written puzzle
 * carries its resolved pools: 1 for an open puzzle, and for clues a table that each clue points into, so a built-in
 * pool is sent once. The days ranked before pools were read send none and keep the spelling-only matching their saved
 * rounds were played with.
 */
export function publisherOrbsPlayable(puzzles: Record<(typeof ORB_COLORS)[number], unknown>, day: string) {
  const old = day >= PUBLISHER_ORBS_RANKED_FROM && day < PUBLISHER_ORBS_MATCHING_FROM
  return Object.fromEntries(
    ORB_COLORS.map((color) => {
      const parsed = puzzleSchema.safeParse(puzzles[color])
      if (!parsed.success) throw new Error(`Unsupported Daily Orbs puzzle in the ${color} slot.`)
      const puzzle = { ...parsed.data, original: old ? undefined : (true as const) }
      if (puzzle.type === 'bijection' || puzzle.type === 'categorization') return [color, puzzle]
      if (puzzle.type !== 'themed') {
        const { pool, kind } = resolveMatching(puzzle.context, puzzle.aliases, puzzle.answers, [
          puzzle.expectedWrong,
          puzzle.neutralAnswers,
        ])
        return [color, { ...puzzle, matching: old ? undefined : { pool, kind } }]
      }
      const pools: Record<string, PublisherMatching> = {}
      const clues = puzzle.clues.map((clue) => {
        const named = clue.context ?? puzzle.context
        const own = typeof named === 'string' && ['general', 'people', 'dictionary', 'domain'].includes(named)
        const listed = own ? { ...puzzle.aliases, ...clue.aliases } : puzzle.aliases
        const { shared, pool, kind } = resolveMatching(named, listed, clue.answers, [
          clue.neutralAnswers,
          clue.expectedWrong,
        ])
        const key = shared ? JSON.stringify(named) : clue.id
        pools[key] ??= { pool, kind }
        return { ...clue, pool: old ? undefined : key }
      })
      return [color, { ...puzzle, clues, pools: old ? undefined : pools }]
    }),
  ) as Record<(typeof ORB_COLORS)[number], PublisherPuzzle>
}
