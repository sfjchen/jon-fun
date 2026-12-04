/**
 * Rules shared by the Daily Orbs player and the score check: answer matching, a round's size and end, and the replay
 * of a round's attempts into its correct answers, misses and orbs. A round's orbs are final once the lives are spent
 * or all 3 are earned, and the player may go on for fun until every answer is found or shown.
 */

import type {
  PublisherAliases,
  PublisherAnswer as Answer,
  PublisherAnswerFields,
  PublisherMask,
  PublisherMatching,
  PublisherPuzzle,
} from '@/lib/daily/publisher-orbs-play'

export type { PublisherPuzzle } from '@/lib/daily/publisher-orbs-play'

export const PUBLISHER_ORBS_FIRST_DAY = '2026-04-17'
/** The first day whose publisher edition ranks. Earlier Orbs scores came from the sfjc.dev bank. */
export const PUBLISHER_ORBS_RANKED_FROM = '2026-11-26'
/** The first day judged with the original's pools and near misses. The 4 ranked days before keep the old matching. */
export const PUBLISHER_ORBS_MATCHING_FROM = '2026-11-30'
export const ORB_LIVES = 3
const FOUND = 'You already found that answer.'
const MISS = 'Try another answer.'
export const ORB_COLORS = ['orange', 'green', 'blue', 'purple'] as const
export type OrbColor = (typeof ORB_COLORS)[number]

export type PublisherOrbsEdition = {
  day: string
  originalDate?: string | null
  playable: Record<OrbColor, PublisherPuzzle>
}

export const answerText = (answer: Answer) => (typeof answer === 'string' ? answer : (answer.display ?? answer.name))
export const orbsAnswerName = (answer: Answer) => (typeof answer === 'string' ? answer : answer.name)
/** Reads a record's own entry for a name, never an inherited property. */
export const orbsListed = <T>(record: Record<string, T> | undefined, name: string) =>
  record && Object.hasOwn(record, name) ? record[name] : undefined

function normalizedAnswer(value: string) {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\p{M}'’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * Matches the published name or an explicitly accepted spelling. Judges only the days ranked before
 * `PUBLISHER_ORBS_MATCHING_FROM`, whose saved rounds must replay to the same result.
 */
function findOrbsAnswerOld(guess: string, answers: Answer[], puzzle: PublisherAnswerFields) {
  const key = normalizedAnswer(guess)
  if (!key) return -1
  const overrides = typeof puzzle.context === 'object' ? puzzle.context.overrides?.aliases : undefined
  const aliasesFor = (name: string) => [
    ...(orbsListed(puzzle.aliases, name) ?? []),
    ...(orbsListed(overrides, name) ?? []),
  ]
  const exact = answers.findIndex((answer) => normalizedAnswer(orbsAnswerName(answer)) === key)
  if (exact >= 0) return exact
  const alternative = answers.findIndex((answer) =>
    aliasesFor(orbsAnswerName(answer)).some((alias) => typeof alias === 'string' && normalizedAnswer(alias) === key),
  )
  if (alternative >= 0) return alternative
  return answers.findIndex((answer) =>
    aliasesFor(orbsAnswerName(answer)).some((alias) => {
      if (typeof alias === 'string') return false
      const part = normalizedAnswer(alias.value)
      return !!part && (alias.wholeWord ? ` ${key} `.includes(` ${part} `) : key.includes(part))
    }),
  )
}

/**
 * Normalizes a text the way the original compares it: lowercase, trimmed, without periods or flag emoji. A dictionary
 * pool keeps the letters a to z only.
 */
function orbsKey(text: string, kind: PublisherMatching['kind']) {
  if (kind === 'dictionary') return text.replace(/[^a-zA-Z]/g, '').toLowerCase()
  const plain = text.toLowerCase().trim().replace(/\./g, '')
  return plain.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '').trim() || plain
}

type PoolIndex = {
  /** Each pool name's own key followed by the keys of its plain spellings. */
  keys: Map<string, string[]>
  /** The pool names a key spells. */
  names: Map<string, Set<string>>
  /** The pool's `contains` spellings: the name, the part to find and whether it must stand as a whole word. */
  parts: [name: string, part: string, whole: boolean][]
}
const indexes = new WeakMap<PublisherMatching, PoolIndex>()

/**
 * Indexes a pool once: the keys of each name, the names behind each key, and the `contains` spellings.
 */
function poolIndex(matching: PublisherMatching): PoolIndex {
  let index = indexes.get(matching)
  if (index) return index
  index = { keys: new Map(), names: new Map(), parts: [] }
  for (const [name, spellings] of Object.entries(matching.pool)) {
    const keys = [name, ...spellings.filter((entry) => typeof entry === 'string')].map((entry) =>
      orbsKey(entry, matching.kind),
    )
    index.keys.set(name, keys)
    for (const key of keys) index.names.set(key, (index.names.get(key) ?? new Set()).add(name))
    for (const entry of spellings)
      if (typeof entry !== 'string') index.parts.push([name, orbsKey(entry.value, matching.kind), !!entry.wholeWord])
  }
  indexes.set(matching, index)
  return index
}

/**
 * Scores how alike 2 keys are, from 0 to 1: 1 minus the edits between them (insert, delete, replace, or swap 2
 * neighbors) over the longer length. 2 different numbers score 0.
 */
function orbsSimilarity(a: string, b: string) {
  if (a !== b && /^\d+$/.test(a) && /^\d+$/.test(b)) return 0
  const longer = Math.max(a.length, b.length)
  if (!longer) return 1
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)])
  for (let k = 0; k <= b.length; k++) rows[0]![k] = k
  for (let i = 1; i <= a.length; i++)
    for (let k = 1; k <= b.length; k++) {
      const edits = Math.min(
        rows[i - 1]![k]! + 1,
        rows[i]![k - 1]! + 1,
        rows[i - 1]![k - 1]! + (a[i - 1] === b[k - 1] ? 0 : 1),
      )
      const swapped = i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]
      rows[i]![k] = swapped ? Math.min(edits, rows[i - 2]![k - 2]! + 1) : edits
    }
  return 1 - rows[a.length]![b.length]! / longer
}

/**
 * Finds the name a guess means among `names`, in the original's order. 1) A name or plain spelling that equals the
 * guess. 2) Nothing, when the guess equals another pool name. 3) The `contains` spellings: the name when they point at
 * exactly 1 and it is among `names`, else nothing. 4) The single closest name at a similarity of 0.8 or more, which a
 * dictionary or domain pool skips. `listed` holds the puzzle's own spellings, on top of the pool's.
 */
export function findOrbsAnswer(guess: string, names: string[], matching: PublisherMatching, listed?: PublisherAliases) {
  const key = orbsKey(guess, matching.kind)
  if (!key) return null
  const index = poolIndex(matching)
  const own = (name: string) => orbsListed(listed, name) ?? []
  const spelled = names.map((name) => [
    ...(index.keys.get(name) ?? [orbsKey(name, matching.kind)]),
    ...own(name).flatMap((entry) => (typeof entry === 'string' ? [orbsKey(entry, matching.kind)] : [])),
  ])
  const exact = spelled.findIndex((keys) => keys.includes(key))
  if (exact >= 0) return names[exact]!
  if ([...(index.names.get(key) ?? [])].some((name) => !names.includes(name))) return null
  const parts = names.flatMap((name) =>
    own(name).flatMap((entry): PoolIndex['parts'] =>
      typeof entry === 'string' ? [] : [[name, orbsKey(entry.value, matching.kind), !!entry.wholeWord]],
    ),
  )
  const held = new Set<string>()
  for (const [name, part, whole] of [...index.parts, ...parts]) {
    const safe = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const word = new RegExp('(?:^|[^\\p{L}\\p{N}_])' + safe + '(?=$|[^\\p{L}\\p{N}_])', 'u')
    if (part && (whole ? word.test(key) : key.includes(part))) held.add(name)
  }
  const [only] = held
  if (only !== undefined) return held.size === 1 && names.includes(only) ? only : null
  if (matching.kind) return null
  let best = 0
  let closest: string[] = []
  spelled.forEach((keys, i) => {
    for (const other of keys) {
      // A length gap over a fifth of the longer key cannot reach 0.8, so it is not measured.
      if (Math.abs(other.length - key.length) * 5 > Math.max(other.length, key.length)) continue
      const score = orbsSimilarity(other, key)
      if (score > best) closest = []
      if (score >= best && !closest.includes(names[i]!)) closest.push(names[i]!)
      best = Math.max(best, score)
    }
  })
  return best >= 0.8 && closest.length === 1 ? closest[0]! : null
}

/**
 * Counts the orbs a round has earned: the publisher's thresholds its scoring answers reach. An answer found after the
 * lives ran out does not score.
 */
export function orbsOrbCount(puzzle: PublisherPuzzle, run: OrbsRun) {
  const found = run.scored ?? run.correct.length
  return puzzle.starThresholds.filter((threshold) => found >= threshold).length
}

/**
 * 1 attempt in a round: a matching pair `[left, right]`, a sorted item `[item id, category]`, a clue answer
 * `[clue id, guess]` or `[clue id, guess, blank]` for a clue with a blank per answer, a list guess `[guess]`, or `[]`
 * to end the round and show its answers.
 */
export type OrbsMove = string[]
export type OrbsMoves = Record<OrbColor, OrbsMove[]>
/**
 * A round's state. A run saved before attempts were kept has no `moves` and cannot rank. `moves` holds the attempts up
 * to the point the orbs became final. `scored` is the count of answers that score, set once an answer is found after
 * the lives ran out. `neutral` lists the accepted non-answers as `[clue id, name]`. `wrong` lists the misses: a written
 * one as `[clue id, guess in lowercase, name it resolved to, line shown for it]` with '' for the id outside clues, and
 * on the days that play by the original's rules a wrong pair as `[left, right]` and a missorted item, which is then
 * closed, as `[item id, category]`.
 */
export type OrbsRun = {
  correct: string[]
  misses: number
  ended?: boolean
  scored?: number
  moves?: OrbsMove[]
  neutral?: string[][]
  wrong?: string[][]
}

type WrittenPuzzle = Exclude<PublisherPuzzle, { type: 'bijection' | 'categorization' }>
type Clue = Extract<PublisherPuzzle, { type: 'themed' }>['clues'][number]

/**
 * Lists the ids a clue's answers score as: the clue's own id for 1 answer, and 1 id per answer for a clue that asks
 * for several, which the days before `PUBLISHER_ORBS_MATCHING_FROM` closed on the first.
 */
export const orbsClueIds = (clue: Clue) =>
  clue.pool !== undefined && clue.answers.length > 1 ? clue.answers.map((_, i) => clue.id + '::' + i) : [clue.id]

/**
 * Tells whether a clue has 1 blank per answer in its hint. Each blank takes only its own answer, so an attempt at such
 * a clue names its blank.
 */
export const orbsSlotted = (clue: Clue) => orbsClueIds(clue).length > 1 && clue.hint.split('{{input}}').length > 2

/** Caps the original's written answer fields before puzzle-specific masks. */
export const ORBS_INPUT_LIMIT = 100

/**
 * Types a guess the way the original's input does. A dictionary puzzle keeps letters and a domain lowercase letters
 * and periods. The puzzle's input mask, with the clue's own on top, then drops the characters outside `allow` and
 * those in `disallowChars`, sets the case and cuts at `maxLength`. The days before `PUBLISHER_ORBS_MATCHING_FROM` keep
 * the guess as typed.
 */
export function orbsTyped(raw: string, puzzle: WrittenPuzzle, clue?: Clue) {
  const matching = puzzle.type === 'themed' ? orbsListed(puzzle.pools, clue?.pool ?? '') : puzzle.matching
  if (!matching) return raw
  raw = raw.slice(0, ORBS_INPUT_LIMIT)
  const mask: PublisherMask = { ...puzzle.inputMask, ...clue?.inputMask }
  const allowed = orbsListed({ letters: /[^a-zA-Z]/g, digits: /\D/g, alphanumeric: /[^a-zA-Z0-9]/g }, mask.allow ?? '')
  const banned = mask.disallowChars?.replace(/[\\\]^-]/g, '\\$&')
  let text = matching.kind === 'dictionary' && !clue ? raw.replace(/[^a-zA-Z]/g, '') : raw
  if (matching.kind === 'domain') text = text.toLowerCase().replace(/[^a-z.]/g, '')
  if (allowed) text = text.replace(allowed, '')
  if (banned) text = text.replace(new RegExp('[' + banned + ']', 'gi'), '')
  text = mask.case === 'upper' ? text.toUpperCase() : mask.case === 'lower' ? text.toLowerCase() : text
  return text.slice(0, Math.min(mask.maxLength ?? ORBS_INPUT_LIMIT, ORBS_INPUT_LIMIT))
}

/**
 * Counts the answers that complete a round.
 */
export function orbsSize(puzzle: PublisherPuzzle) {
  switch (puzzle.type) {
    case 'bijection':
      return puzzle.pairs.length
    case 'categorization':
      return puzzle.items.length
    case 'themed':
      return puzzle.clues.reduce((total, clue) => total + orbsClueIds(clue).length, 0)
    default:
      return puzzle.answers.length
  }
}

/**
 * Tells whether a round is over: every answer found, or ended by the player. A sorting round that plays by the
 * original's rules is over once every item has had its 1 try.
 */
export function orbsDone(puzzle: PublisherPuzzle, run: OrbsRun) {
  const closed = puzzle.type === 'categorization' && puzzle.original ? (run.wrong ?? []).length : 0
  return run.correct.length + closed >= orbsSize(puzzle) || !!run.ended
}

/**
 * Tells whether a round's orbs are final: the round is over, the lives are spent, or all 3 orbs are earned. A round
 * that is not over goes on for fun, without lives.
 */
export function orbsScored(puzzle: PublisherPuzzle, run: OrbsRun) {
  return orbsDone(puzzle, run) || run.misses >= ORB_LIVES || orbsOrbCount(puzzle, run) === 3
}

/** Orbs that win the day, as in the original's `ls` outcome: its Victory screen opens at the 6th orb. */
export const ORBS_WIN = 6

/**
 * Tells whether a day counts, by the original's outcome: won at 6 orbs, or done once every round ends or runs out of lives.
 * Rounds still open after a win go on scoring, so the day's total can grow to 12.
 */
export function orbsDayCounts(puzzles: Record<OrbColor, PublisherPuzzle>, runs: Record<OrbColor, OrbsRun>) {
  const total = ORB_COLORS.reduce((sum, c) => sum + orbsOrbCount(puzzles[c], runs[c]), 0)
  return total >= ORBS_WIN || ORB_COLORS.every((c) => orbsDone(puzzles[c], runs[c]) || runs[c].misses >= ORB_LIVES)
}

/**
 * An attempt's verdict: the answer id it finds, the feedback line, whether a miss is free, whether the input mask
 * refused the guess, and what the run keeps.
 */
type Judged = {
  id: string | null
  message: string
  neutral?: boolean
  refused?: boolean
  keep?: string[]
  wrong?: string[]
}
/** The answers 1 written guess is judged against: a clue's or an open puzzle's, with the id each answer scores as. */
type Written = {
  answers: Answer[]
  ids: string[]
  neutral: Answer[] | undefined
  unexpected: Answer[] | undefined
  matching: PublisherMatching
  listed: PublisherAliases | undefined
  clue: string
  /** The 1 answer a blank of its own takes. */
  only?: string | undefined
  mask?: PublisherMask | undefined
  reveal?: string | undefined
  /** The note a miss the publisher did not list is shown with. */
  miss?: string | undefined
  /** The letters every answer holds: a miss without them says so. */
  lacks?: string | undefined
}

/**
 * Judges a written guess, already typed through `orbsTyped`, in the original's order. Free, changing nothing: an
 * empty guess, a guess the input mask's pattern refuses, an answer or accepted non-answer already given, and a miss
 * already made. Then an open answer scores, a listed non-answer is accepted for free, and anything else is a miss. A
 * clue tries its open answers 1 at a time, or only the answer of the blank typed in, and lets a hit outrank a repeated
 * miss. An open puzzle tries the open answers together, after an answer already found.
 */
function judgeWritten(typed: string, written: Written, run: OrbsRun): Judged {
  const { answers, ids, matching, listed, clue, mask } = written
  const guess = typed.trim()
  const free = (message: string): Judged => ({ id: null, message, neutral: true })
  if (!guess) return free('Type an answer.')
  // The pattern is the publisher's, so it reads no more of a guess than the input lets a player type.
  let fits = true
  try {
    fits = !mask?.pattern || new RegExp(mask.pattern, mask.flags ?? 'i').test(guess.slice(0, 200))
  } catch {}
  if (!fits)
    return {
      ...free(
        mask?.hint ||
          orbsListed(
            { digits: 'Digits only.', letters: 'Letters only.', alphanumeric: 'Letters and digits only.' },
            mask?.allow ?? '',
          ) ||
          (mask?.maxLength === undefined
            ? 'That input isn’t accepted for this puzzle.'
            : `Up to ${mask.maxLength} characters.`),
      ),
      refused: true,
    }
  const find = (list: string[]) => findOrbsAnswer(guess, list, matching, listed)
  const names = answers.map(orbsAnswerName)
  const neutral = (written.neutral ?? []).map(orbsAnswerName)
  const unexpected = (written.unexpected ?? []).map(orbsAnswerName)
  const open = names.filter((_, i) => !run.correct.includes(ids[i]!))
  const kept = (run.neutral ?? []).flatMap(([from, name]) => (from === clue && name !== undefined ? [name] : []))
  const hit = find(names)
  if (hit && !open.includes(hit) && (clue || [null, hit].includes(find(open)))) return free(FOUND)
  const known = !clue && hit ? null : find(neutral)
  if (known && kept.includes(known)) return free(FOUND)
  const pending = neutral.filter((name) => !kept.includes(name))
  const found = clue ? open.find((name) => [undefined, name].includes(written.only) && find([name])) : find(open)
  const spare = found ? undefined : clue ? pending.find((name) => find([name])) : find(pending)
  const repeated = poolIndex(matching).names.get(orbsKey(guess, matching.kind))?.size ?? 0
  const shown =
    (!matching.kind && repeated > 1 ? null : findOrbsAnswer(guess, Object.keys(matching.pool), matching)) ?? guess
  const tried = (run.wrong ?? []).some(
    ([from, text, name]) =>
      from === clue && (text === guess.toLowerCase() || name?.toLowerCase() === shown.toLowerCase()),
  )
  if (tried && !(clue && (found || spare))) return free('You already tried that answer.')
  if (found)
    return { id: ids[names.indexOf(found)]!, message: written.reveal ?? answerText(answers[names.indexOf(found)]!) }
  if (spare) return { ...free(answerText(written.neutral![neutral.indexOf(spare)]!)), keep: [clue, spare] }
  // The line a miss is shown with, as the original words it: the publisher's note on a listed miss, or the name
  // with what it lacks or the puzzle's note for any other.
  const expected = find(unexpected)
  const note = expected ? written.unexpected![unexpected.indexOf(expected)]! : undefined
  const name = expected ?? shown
  const message =
    note !== undefined
      ? typeof note === 'string'
        ? note
        : (note.display ?? written.miss ?? note.name)
      : written.lacks && !name.toLowerCase().includes(written.lacks.toLowerCase())
        ? `${name} {{dim:— This answer does not contain the required Roman numeral: ${written.lacks}.}}`
        : written.miss
          ? `${name} *- ${written.miss}*`
          : name
  return { id: null, message, wrong: [clue, guess.toLowerCase(), name, message] }
}

/**
 * Words the hint the original gives for a wrong pair of a puzzle that compares lifespans or counts: which side came
 * first, or whether the right answer is more or fewer.
 */
function pairNudge(puzzle: Extract<PublisherPuzzle, { type: 'bijection' }>, left: string, right: string) {
  const plain = (text: string) => text.replace(/\s*\{\{dim:[^{}]*\}\}/g, '').trim()
  const a = puzzle.pairs.find((pair) => pair.itemA === left)
  const b = puzzle.pairs.find((pair) => pair.itemB === right)
  if (puzzle.wrongPairNudge === 'lifespan-comparison') {
    if (!a?.lifespanA || !b?.lifespanB) return
    if (a.lifespanA[1] < b.lifespanB[0]) return `${plain(left)} was before ${plain(right)}'s time.`
    return a.lifespanA[0] > b.lifespanB[1] ? `${plain(left)} was after ${plain(right)}'s time.` : undefined
  }
  if (puzzle.wrongPairNudge !== 'numeric-comparison') return
  // 1 side is a count: the hint compares the count picked with the count the other side goes with.
  const counted = Number.isFinite(Number(right))
  const pair = counted ? a : Number.isFinite(Number(left)) ? b : undefined
  if (!pair) return
  const [truth, picked] = [Number(counted ? pair.itemB : pair.itemA), Number(counted ? right : left)]
  if (!Number.isFinite(truth) || !Number.isFinite(picked) || truth === picked) return
  const readings = picked === 1 ? '1 distinct clock reading' : picked + ' distinct clock readings'
  return `${counted ? left : right} shows ${truth > picked ? 'more' : 'fewer'} than ${readings}.`
}

/**
 * Judges 1 attempt against the answers still open. Returns the id of the answer it finds (null for a miss), the
 * publisher's feedback line, and whether a miss is free. Returns null for an attempt the round cannot take. A written
 * puzzle without a resolved pool is from the days before `PUBLISHER_ORBS_MATCHING_FROM` and keeps their matching.
 */
export function judgeOrbs(puzzle: PublisherPuzzle, run: OrbsRun, move: OrbsMove): Judged | null {
  const { correct } = run
  const [first, second] = move
  if (first === undefined) return null
  if (puzzle.type === 'bijection') {
    if (second === undefined) return null
    const available = puzzle.pairs.filter((entry) => !correct.includes(entry.id))
    if (puzzle.original && (!available.some((p) => p.itemA === first) || !available.some((p) => p.itemB === second)))
      return null
    const matches = (pair: { itemA: string; itemB: string }) => pair.itemA === first && pair.itemB === second
    const pair = available.find(matches)
    const neutral = puzzle.neutralPairs?.find(matches)
    const wrong = puzzle.expectedWrong?.find(matches)
    // By the original's rules a wrong pair tried again is free.
    const tried =
      puzzle.original &&
      [...(run.wrong ?? []), ...(run.neutral ?? [])].some(([left, right]) => left === first && right === second)
    const miss = tried
      ? 'You already tried that match.'
      : (pairNudge(puzzle, first, second) ?? 'Try a different match.')
    return {
      id: pair?.id ?? null,
      message: pair?.display ?? neutral?.display ?? wrong?.display ?? (pair ? 'Match found.' : miss),
      neutral: !!neutral || !!tried,
      ...(puzzle.original && neutral && !tried && { keep: [first, second] }),
      ...(puzzle.original && !pair && !neutral && !tried && { wrong: [first, second] }),
    }
  }
  if (puzzle.type === 'categorization') {
    const closed = puzzle.original ? (run.wrong ?? []).map(([id]) => id) : []
    const item = puzzle.items.find((entry) => entry.id === first && ![...correct, ...closed].includes(entry.id))
    if (!item || second === undefined || (puzzle.original && !puzzle.categories.includes(second))) return null
    if (item.category === second) return { id: item.id, message: item.reveal ?? 'Correct category.' }
    // By the original's rules an item has 1 try: a miss closes it and shows where it belongs.
    return puzzle.original
      ? { id: null, message: item.category + (item.reveal ? ' — ' + item.reveal : ''), wrong: [item.id, second] }
      : { id: null, message: 'Try a different category.' }
  }
  if (puzzle.type === 'themed') {
    const clue = puzzle.clues.find((entry) => entry.id === first)
    const ids = clue ? orbsClueIds(clue) : []
    if (!clue || second === undefined || ids.every((id) => correct.includes(id))) return null
    const slot = orbsSlotted(clue) && /^\d+$/.test(move[2] ?? '') ? Number(move[2]) : undefined
    if (orbsSlotted(clue) && (slot === undefined || !ids[slot] || correct.includes(ids[slot]))) return null
    const matching = orbsListed(puzzle.pools, clue.pool ?? '')
    if (matching)
      return judgeWritten(
        orbsTyped(second, puzzle, clue),
        {
          answers: clue.answers,
          ids: clue.answers.map((_, i) => ids[i] ?? clue.id),
          neutral: clue.neutralAnswers,
          unexpected: clue.expectedWrong,
          matching,
          listed: { ...puzzle.aliases, ...clue.aliases },
          clue: clue.id,
          only: slot === undefined ? undefined : orbsAnswerName(clue.answers[slot]!),
          mask: { ...puzzle.inputMask, ...clue.inputMask },
          reveal: ids.length > 1 ? undefined : clue.reveal,
          miss: clue.expectedWrongDefault,
          lacks: clue.wrongAnswerMissingSubstring,
        },
        run,
      )
    const found = findOrbsAnswerOld(second, clue.answers, puzzle)
    if (found >= 0) return { id: clue.id, message: clue.reveal ?? answerText(clue.answers[found]!) }
    const unexpected = clue.expectedWrong ?? []
    const wrong = findOrbsAnswerOld(second, unexpected, puzzle)
    return { id: null, message: wrong >= 0 ? answerText(unexpected[wrong]!) : MISS }
  }
  if (puzzle.matching)
    return judgeWritten(
      orbsTyped(first, puzzle),
      {
        answers: puzzle.answers,
        ids: puzzle.answers.map((_, i) => String(i)),
        neutral: puzzle.neutralAnswers,
        unexpected: puzzle.expectedWrong,
        matching: puzzle.matching,
        listed: puzzle.aliases,
        clue: '',
        mask: puzzle.inputMask,
        miss: puzzle.expectedWrongDefault,
      },
      run,
    )
  const found = findOrbsAnswerOld(first, puzzle.answers, puzzle)
  if (found >= 0) return { id: String(found), message: answerText(puzzle.answers[found]!) }
  const neutral = puzzle.neutralAnswers ?? []
  const neutralIndex = findOrbsAnswerOld(first, neutral, puzzle)
  if (neutralIndex >= 0) return { id: null, message: answerText(neutral[neutralIndex]!), neutral: true }
  const wrong = puzzle.expectedWrong ?? []
  const wrongIndex = findOrbsAnswerOld(first, wrong, puzzle)
  return {
    id: null,
    message: wrongIndex >= 0 ? answerText(wrong[wrongIndex]!) : (puzzle.expectedWrongDefault ?? MISS),
  }
}

/**
 * Applies 1 attempt to a round and returns the new state with the publisher's feedback line, or null when the round
 * is over or cannot take the attempt. An answer found twice and a free miss change nothing, apart from a non-answer
 * accepted for the first time, which the run keeps. A long list has no lives but keeps its misses. `[]` ends the round
 * at any time. Once the orbs are final the round goes on for fun: a miss costs no life and an answer found after the
 * lives ran out does not score. At 3 orbs, keeps the moves needed to replay completion. The last pair of a
 * matching round is matched along with the pair before it. `refused` marks a guess the input mask turned away.
 */
export function playOrbs(
  puzzle: PublisherPuzzle,
  run: OrbsRun,
  move: OrbsMove,
): { run: OrbsRun; message: string; refused?: boolean | undefined } | null {
  if (orbsDone(puzzle, run)) return null
  const fun = orbsScored(puzzle, run)
  const next = (change: Partial<OrbsRun>, closes = false) => ({
    ...run,
    ...change,
    ...(run.moves && (!fun || (closes && run.misses < ORB_LIVES)) && { moves: [...run.moves, move] }),
  })
  if (!move.length) return { run: next({ ended: true }, true), message: '' }
  const result = judgeOrbs(puzzle, run, move)
  if (!result) return null
  const { id, message, neutral, refused, keep, wrong } = result
  if (id !== null) {
    if (run.correct.includes(id)) return { run, message: FOUND }
    const scored = run.misses >= ORB_LIVES ? { scored: run.scored ?? run.correct.length } : {}
    const open = puzzle.type === 'bijection' && puzzle.original ? puzzle.pairs.filter((pair) => pair.id !== id) : []
    const [last, more] = open.filter((pair) => !run.correct.includes(pair.id))
    return { run: next({ correct: [...run.correct, id, ...(last && !more ? [last.id] : [])], ...scored }, true), message }
  }
  if (keep) return { run: next({ neutral: [...(run.neutral ?? []), keep] }), message }
  const lives = !fun && puzzle.type !== 'long-list'
  if (neutral || (!lives && !wrong)) return { run, message, refused }
  const misses = run.misses + (lives ? 1 : 0)
  return {
    run: next({ misses, ...(wrong && { wrong: [...(run.wrong ?? []), wrong] }) }, puzzle.type === 'categorization'),
    message,
  }
}

/**
 * Replays a round's attempts from an empty round. Returns null when any attempt is not a legal one.
 */
export function replayOrbs(puzzle: PublisherPuzzle, moves: OrbsMove[]): OrbsRun | null {
  let run: OrbsRun = { correct: [], misses: 0, moves: [] }
  for (const move of moves) {
    const next = playOrbs(puzzle, run, move)
    if (!next) return null
    run = next.run
  }
  return run
}

/** Ends a restored 3-orb round on replay if it finished when only scoring moves were saved. */
export function orbsResultMoves(puzzle: PublisherPuzzle, run: OrbsRun) {
  const moves = run.moves
  if (!moves || !orbsDone(puzzle, run) || orbsOrbCount(puzzle, run) !== 3) return moves
  const replay = replayOrbs(puzzle, moves)
  return replay && !orbsDone(puzzle, replay) && orbsOrbCount(puzzle, replay) === 3 ? [...moves, []] : moves
}
