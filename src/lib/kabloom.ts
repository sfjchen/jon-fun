/**
 * Plays and replays the Kabloom climb from a publisher edition: answer matching with spelling suggestions, the
 * per-round reading and answer clocks, the 1-use rule for answers, and the score: the rounds cleared, or on a metres
 * day (#46, 2026-12-10) the height climbed, where a missed round earns 0 m and the climb goes on.
 * The browser and the server's score check share it, so both judge a run the same way.
 */

import { KABLOOM_CATEGORY_WORDS, KABLOOM_CLUE_STOP, KABLOOM_CLUES, KABLOOM_FIRST_NAMES } from '@/lib/kabloom-data'
import { editDistance } from '@/lib/krillion'
import type { KabloomEdition } from '@/lib/publisher-editions/formats'

/** Climbs have 7 rounds through 2026-12-08 (#44) and 8 from #45, so a day's count is its edition's own. */
export const KABLOOM_ROUNDS = 7
export const KABLOOM_MAX_ROUNDS = 8
/** The height of a metres day: every round right within its first 2 seconds. */
export const KABLOOM_SUMMIT_METRES = 1000
export type KabloomPuzzle = Pick<KabloomEdition, 'category' | 'readingMs' | 'answerMs' | 'answers' | 'rounds'> & {
  date: string
  editionId: string | number
  /** The publisher's category ID for the day, such as "t_film". */
  start?: string | undefined
  /** The volcano's own opening line on a publisher test day. */
  intro?: string | undefined
  /** Set on a day scored in metres. `speed` is the share of a round's metres that its clock decides, half by default. */
  metres?: { speed?: number } | undefined
}
/**
 * A played round: the canonical answer ID and the answer clock's elapsed milliseconds when it was sent. A null ID is a
 * round missed on a metres day.
 */
export type KabloomMove = { id: string | null; ms: number }
/** A stored run. `start` is when the current round's reading clock began, null before the climb starts. */
export type KabloomRun = { moves: KabloomMove[]; start: number | null; over: boolean }
export type KabloomVerdict =
  | { kind: 'clear'; id: string }
  | { kind: 'spent' | 'miss'; id: string }
  | { kind: 'suggest'; id: string; label: string }
  | { kind: 'unknown' }

/** The words the original's part-of-name and spelling suggestions skip. */
const STOP = new Set('the a an of and in on to for my me you i it la le el de di du der'.split(' '))
const ROMAN = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']

/**
 * Returns the original's key for a text: accents, case, quotes and dots in initials dropped, "&" read as "and", other
 * marks as spaces, and a leading "the" removed.
 */
function kabloomKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’‘`´]/g, '')
    .toLowerCase()
    .replace(/\b(?:[a-z]\.){2,}/g, (m) => m.replaceAll('.', ''))
    .replaceAll('&', ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '')
}

/** A day's answer with the keys the original's answer box reads it by. */
type Row = {
  a: KabloomPuzzle['answers'][number]
  /** Keys of the label, then each alias. */
  keys: string[]
  /** Keys with a final number from 2 to 10 also in its other form ("II" and "2"). */
  forms: string[]
  /** Keys of the label and aliases without a closing "(...)". */
  bare: string[]
  /** The label's key without a closing "(...)", and the words of that "(...)". */
  lead: string
  paren: string[]
  /** The label's words of 4 letters or more. */
  words: string[]
}
type Hit = { kind: 'item'; row: Row; corrected: boolean } | { kind: 'which'; rows: Row[] } | { kind: 'unknown' }
/** The question data the original's answer box reads beside the accepted list. */
type KabloomQuestion = { start?: string; shy?: boolean; obvious?: string[]; top?: string[] }

/**
 * Judges typed text for a round as the original's answer box does, step by step, with each day's answers standing in
 * for its item catalogue. Only a key equal to the label, an alias or the label without its "(...)" clears at once.
 * Every other pick, which is the part-of-name, word-by-word and spelling suggestions, a final number in its other
 * form, one of several answers sharing a key, or a surname, comes back as a suggestion that counts once the player
 * sends it again (`confirm`). Used answers, clue words of the prompt, a first name that many people share, and a
 * category's own words never clear. A picked answer clears the round when the round accepts it and the run has not
 * used it.
 */
export function judgeKabloom(
  puzzle: KabloomPuzzle,
  round: number,
  used: string[],
  text: string,
  confirm = false,
): KabloomVerdict {
  const key = kabloomKey(text)
  const unknown: KabloomVerdict = { kind: 'unknown' }
  if (!key) return unknown
  const prompt = puzzle.rounds[round]?.prompt ?? ''
  const accepted = puzzle.rounds[round]?.accepted ?? []
  const info = (puzzle.rounds[round] as { publisherQuestion?: KabloomQuestion } | undefined)?.publisherQuestion
  const cat = KABLOOM_CATEGORY_WORDS[info?.start ?? puzzle.start ?? '']
  const dist = (a: string, b: string, limit: number) => editDistance(a, b, limit, true)
  const rows: Row[] = puzzle.answers.map((a) => {
    const keys = [a.label, ...a.aliases].map(kabloomKey)
    const lead = kabloomKey(a.label.replace(/ \([^()]+\)$/, ''))
    return {
      a,
      keys,
      forms: keys.flatMap((k) => {
        const m = /^(.+) (\d{1,2}|[ivx]{2,4}|v|x)$/.exec(k)
        const n = m && (/^\d+$/.test(m[2]!) ? Number(m[2]) : ROMAN.indexOf(m[2]!))
        return m && n! >= 2 && n! <= 10 ? [k, `${m[1]} ${/^\d+$/.test(m[2]!) ? ROMAN[n!] : n}`] : [k]
      }),
      bare: [a.label, ...a.aliases].map((n) => kabloomKey(n.replace(/ \([^()]+\)$/, ''))),
      lead,
      paren: kabloomKey(/\(([^()]+)\)$/.exec(a.label)?.[1] ?? '')
        .split(' ')
        .filter(Boolean),
      words: lead.split(' ').filter((w) => w.length >= 4),
    }
  })
  const spent = (r: Row) => used.includes(r.a.id)
  const right = (r: Row) => accepted.includes(r.a.id) && !spent(r)
  const rightRows = rows.filter(right)
  const spentRows = rows.filter(spent)
  const rank = (r: Row) => (info?.top?.includes(r.a.label) ? info.top.indexOf(r.a.label) : 99)
  const byFame = (list: Row[]) => [...list].sort((x, y) => rank(x) - rank(y))
  const verdict = (r: Row): KabloomVerdict => ({
    kind: spent(r) ? 'spent' : accepted.includes(r.a.id) ? 'clear' : 'miss',
    id: r.a.id,
  })
  const ask = (r: Row): KabloomVerdict => (confirm ? verdict(r) : { kind: 'suggest', id: r.a.id, label: r.a.label })

  // The prompt's own words, which the answer box never takes as an answer, and a typed text made only of them.
  const clueWords = [
    ...kabloomKey(prompt)
      .split(' ')
      .filter((w) => w.length >= 3 && !STOP.has(w) && !KABLOOM_CLUE_STOP.has(w)),
    ...(cat?.words ?? []),
  ]
  const typedWords = key.split(' ')
  const isClue = (w: string) => STOP.has(w) || clueWords.includes(w)
  const echo =
    typedWords.slice(0, -1).every(isClue) &&
    (isClue(typedWords.at(-1)!) || clueWords.some((w) => w.startsWith(typedWords.at(-1)!)))
  const clue = KABLOOM_CLUES.some(
    ([asks, words]) => asks.test(prompt) && words.split('|').some((w) => kabloomKey(w) === key),
  )
  const category =
    !!cat?.noun &&
    typedWords.some((w) => !STOP.has(w)) &&
    typedWords.filter((w) => !STOP.has(w)).every((w) => cat.words.includes(w))
  const typed = key.replace(/^([a-z]{3}) (.+)$/, (m, w: string, rest: string) =>
    w !== 'the' && dist(w, 'the', 1) <= 1 ? rest : m,
  )
  // Whether a word is the same as, or one or two edits from, another of 4 letters or more.
  const near = (e: string, t: string) =>
    e === t || (t.length >= 4 && e.length >= 3 && dist(e, t, 2) <= (Math.min(e.length, t.length) >= 8 ? 2 : 1))
  const whole = (r: Row, ratio: number) =>
    key.length >= 3 &&
    !STOP.has(key) &&
    r.bare.some((n) => ` ${n} `.includes(` ${key} `) && key.length >= n.length * ratio)
  // A "shy" answer only counts when the typed text names it, and a lone first name many people share never does.
  const named = (r: Row) =>
    r.bare.includes(key) ||
    r.bare.some((n) => {
      const w = n.split(' ')
      const last = w.at(-1)!
      const t = typedWords.filter((x) => x !== 'the')
      if (w.length < 2 || last.length < 3) return false
      if (t.length === 1) return t[0] === last || (last.length >= 6 && near(t[0]!, last))
      return (
        t.length >= 2 &&
        t.every((x) => w.some((y) => near(x, y))) &&
        (t.some((x) => near(x, last)) || t.every((x) => w.includes(x)))
      )
    })
  const blocked = (r: Row) =>
    (!!info?.shy && !info.obvious?.includes(r.a.id) && !named(r)) ||
    (typedWords.length === 1 &&
      !r.bare.includes(key) &&
      KABLOOM_FIRST_NAMES.has(key) &&
      r.bare.some((n) => n.split(' ').includes(key)))
  // Picks what the player sees for a list of suggested answers: the first unused one the round accepts, else a used
  // one, else a lone wrong one when the list is a plain "Did you mean".
  const settle = (list: Row[], plain: boolean): KabloomVerdict => {
    const t = list.filter((r) => !(right(r) && blocked(r)))
    const r = t.find(right)
    if (r) return ask(r)
    const s = t.find(spent)
    if (s) return verdict(s)
    return t.length === 1 && plain ? verdict(t[0]!) : unknown
  }

  // How the original reads a typed text against the answers: an exact key, a surname, a word of the "(...)" part, or
  // the one answer a spelling mistake is closest to.
  const match = (pref: (r: Row) => boolean): Hit => {
    const l = rows.filter((r) => r.forms.includes(key))
    const lb = rows.filter((r) => r.paren.length && r.lead === key)
    if (typedWords.length === 1 && !l.some(pref) && !lb.some(pref)) {
      const sn = byFame(
        rows.filter(
          (r) =>
            pref(r) &&
            r.a.id.startsWith('person:') &&
            r.lead
              .split(' ')
              .filter((w) => !/^(jr|sr|ii|iii|iv)$/.test(w))
              .slice(1)
              .at(-1) === key,
        ),
      )
      if (sn.length === 1 || (sn.length > 1 && rank(sn[0]!) < rank(sn[1]!)))
        return { kind: 'item', row: sn[0]!, corrected: true }
      if (sn.length > 1) return { kind: 'which', rows: sn.slice(0, 4) }
    }
    const d = l.some(pref) ? l.filter(pref) : lb.some(pref) ? lb.filter(pref) : l
    if (d.length === 1) return { kind: 'item', row: d[0]!, corrected: false }
    if (d.length > 1) {
      const e = d.filter((r) => r.keys[0] === key)
      return e.length === 1 ? { kind: 'item', row: e[0]!, corrected: false } : { kind: 'which', rows: d }
    }
    for (let e = typedWords.length - 1; e >= 1; e--) {
      const t = typedWords.slice(e)
      const r = rows.filter((x) => x.lead === typedWords.slice(0, e).join(' ') && t.every((w) => x.paren.includes(w)))
      const i = r.some(pref) ? r.filter(pref) : r
      if (i.length === 1) return { kind: 'item', row: i[0]!, corrected: false }
      if (i.length > 1) return { kind: 'which', rows: i }
    }
    const near1 = key.length >= 9 ? 2 : +(key.length >= 5)
    let best = { d: near1 + 1, rows: new Set<Row>() }
    for (const r of rows)
      for (const k of r.forms) {
        const d = dist(key, k, near1)
        if (d < best.d) best = { d, rows: new Set([r]) }
        else if (d === best.d) best.rows.add(r)
      }
    return best.rows.size === 1 ? { kind: 'item', row: [...best.rows][0]!, corrected: true } : { kind: 'unknown' }
  }
  // Used answers a typed text names whole or in part.
  const usedNamed = (h: Hit) => {
    if (h.kind === 'item' && !h.corrected && !spent(h.row) && h.row.lead === key) return null
    const r = spentRows.find((s) => s.lead === key || (key.length >= 3 && ` ${s.lead} `.includes(` ${key} `)))
    const w = spentRows.filter((s) => whole(s, 0))
    return r ?? (w.length === 1 ? w[0]! : null)
  }
  // The suggestions the original draws from the round's answers, each from 3 letters and none for a clue echo.
  const part = () => (echo ? [] : byFame(rightRows.filter((r) => whole(r, 0.4))))
  const words = () => {
    const w = typed.split(' ').filter((x) => x && x !== 'the')
    if (echo || w.length < 2 || w.some((x) => x.length < 2)) return []
    const near2 = (e: string, t: string) =>
      e === t ||
      (e.length >= 4 &&
        t.length >= 4 &&
        Math.abs(e.length - t.length) <= (Math.min(e.length, t.length) >= 8 ? 2 : 1) &&
        dist(e, t, 2) <= (Math.min(e.length, t.length) >= 8 ? 2 : 1))
    return byFame(rightRows.filter((r) => w.every((x) => r.bare.flatMap((n) => n.split(' ')).some((t) => near2(x, t)))))
  }
  const edge = () =>
    key.length < 3 || STOP.has(key) || echo
      ? []
      : byFame(rightRows.filter((r) => r.bare.some((n) => n.startsWith(`${key} `) || n.endsWith(` ${key}`))))
  // The round's answers closest to the typed text by label, alias or label word, within 45% of its length and no
  // farther than `cap`, and the best 1 or 2 of them.
  const close = (pool: Row[], far: number, extra: boolean, text = typed) => {
    const scored = pool.flatMap((r) => {
      const names = extra ? [...r.keys, ...r.words.filter((w) => !clueWords.includes(w))] : r.keys
      const d = Math.min(
        ...names.filter((k) => Math.abs(k.length - text.length) <= far).map((k) => dist(text, k, far)),
        far + 1,
      )
      return d <= far ? [{ r, d }] : []
    })
    const low = Math.min(...scored.map((x) => x.d))
    return scored
      .filter((x) => x.d <= low + 1)
      .sort((x, y) => x.d - y.d || rank(x.r) - rank(y.r))
      .slice(0, 2)
      .map((x) => x.r)
  }
  const spelled = (cap = Infinity) =>
    echo || typed.length < 4
      ? []
      : close(
          rightRows,
          Math.min(Math.max(typed.length >= 9 ? 3 : typed.length >= 5 ? 2 : 1, Math.floor(typed.length * 0.45)), cap),
          true,
        )
  const anyKey = () =>
    echo || key.length < 3 ? [] : close(rows, key.length >= 9 ? 3 : key.length >= 5 ? 2 : 1, false, key)
  const contains = () =>
    key.length < 4 || STOP.has(key) || echo
      ? []
      : rows
          .filter((r) => [r.lead, ...r.keys.slice(1)].some((n) => ` ${n} `.includes(` ${key} `)))
          .sort((x, y) => +right(y) - +right(x) || rank(x) - rank(y))
          .slice(0, 3)

  const m = match(right)
  const exact = (r: Row) => r.keys.includes(key) || r.lead === key
  const exactRight = m.kind === 'item' && right(m.row) && exact(m.row)
  const used1 = spentRows.find(exact)
  if (used1 && !exactRight) return verdict(used1)
  if (!exactRight && clue) return unknown
  if (
    typedWords.length === 1 &&
    KABLOOM_FIRST_NAMES.has(key) &&
    accepted.some((id) => id.startsWith('person:')) &&
    !exactRight
  )
    return unknown
  if (m.kind === 'item' && right(m.row) && (!m.corrected || whole(m.row, 0)) && !blocked(m.row))
    return exact(m.row) ? verdict(m.row) : ask(m.row)
  if (m.kind === 'item' && !right(m.row)) {
    const american = rows.find((r) => r.keys.includes('american football') && right(r))
    if (!m.corrected && key === 'football' && american) return verdict(american)
    const kind = m.row.a.id.split(':')[0]!
    const names = m.row.bare.map((n) => n.replace(/^the /, '')).filter((n) => n.length >= 3 && !STOP.has(n))
    const series = !['tv', 'film', 'music', 'game', 'book'].includes(kind)
      ? []
      : byFame(
          rightRows.filter(
            (r) => r !== m.row && r.bare.some((b) => names.some((n) => b.replace(/^the /, '').startsWith(`${n} `))),
          ),
        )
    if (series.length) return settle(series.slice(0, 3), true)
  }
  if (clue || category) return unknown
  const o = match(() => true)
  if (o.kind !== 'item' || o.corrected) {
    const found = [part, words].map((f) => f().filter((r) => !blocked(r))).find((l) => l.length)
    if (found) return settle(found.slice(0, 3), true)
    const edged = o.kind === 'which' ? edge().filter((r) => !blocked(r)) : []
    if (edged.length === 1) return settle(edged, true)
  } else if (o.row.keys[0] !== key && o.row.lead !== key && !spent(o.row) && !usedNamed(o)) {
    const edged = edge().filter((r) => !blocked(r))
    if (edged.length === 1) return settle(edged, true)
  }
  const earlier = usedNamed(o)
  if (earlier) return verdict(earlier)
  if (o.kind === 'item' && o.corrected && !echo) {
    const better = right(o.row) ? [] : spelled(Math.min(...o.row.keys.map((k) => dist(typed, k, Infinity))))
    return settle(better.length ? better : [o.row], true)
  }
  if (o.kind === 'unknown' || (o.kind === 'item' && o.corrected)) {
    const t = spelled()
    const r = t.length ? [] : edge()
    const c = t.length || r.length === 1 ? [] : contains().slice(0, 1)
    const a = t.length ? t : r.length === 1 ? r : c.length ? c : echo ? [] : anyKey()
    return a.length ? settle(a, a === c || a === r) : unknown
  }
  if (o.kind === 'which') return echo ? unknown : settle(o.rows.slice(0, 4), false)
  return o.kind === 'item' ? verdict(o.row) : unknown
}

/**
 * Splits a round's wall-clock time into what is left of the reading and answer clocks.
 */
export function kabloomClock(puzzle: KabloomPuzzle, start: number, now: number) {
  const reading = Math.max(0, start + puzzle.readingMs - now)
  return { reading, left: reading ? puzzle.answerMs : Math.max(0, start + puzzle.readingMs + puzzle.answerMs - now) }
}

/**
 * Returns the most metres a round can earn. Later rounds earn more, from 80% to 120% of an even share of the summit.
 */
function kabloomWorth(puzzle: KabloomPuzzle, round: number): number {
  const n = puzzle.rounds.length
  const first = 0.8
  // Keeps the original's arithmetic, since 0.4 in place of 2 - 2 * 0.8 breaks some rounding ties the other way.
  return (KABLOOM_SUMMIT_METRES / n) * (first + (2 - 2 * first) * (round / (n - 1)))
}

/**
 * Returns the unrounded metres a right answer earns: all of the round's worth in the first 2 seconds of the answer
 * clock, then falling evenly to the part the clock does not decide.
 */
export function kabloomMetres(puzzle: KabloomPuzzle, round: number, ms: number): number {
  const speed = Math.max(0, Math.min(1, puzzle.metres?.speed ?? 0.5))
  const full = Math.min(2000, puzzle.answerMs)
  const left = ms <= full ? 1 : Math.max(0, 1 - (Math.min(ms, puzzle.answerMs) - full) / (puzzle.answerMs - full || 1))
  return kabloomWorth(puzzle, round) * (1 - speed + speed * left)
}

/**
 * Returns a metres day's height so far, the whole metres of each played round, which add up to that height (the
 * largest fractions round up first), and the share mark of each round by how much of its worth it earned.
 */
export function kabloomHeight(puzzle: KabloomPuzzle, moves: KabloomMove[]) {
  const raw = moves.map(({ id, ms }, i) => (id === null ? 0 : kabloomMetres(puzzle, i, ms)))
  const total = Math.round(raw.reduce((t, m) => t + m, 0))
  const each = raw.map(Math.floor)
  const spare = total - each.reduce((t, m) => t + m, 0)
  const order = raw.map((m, i) => ({ i, part: m % 1 })).filter(({ i }) => moves[i]!.id !== null)
  for (const { i } of order.sort((a, b) => b.part - a.part || a.i - b.i).slice(0, spare)) each[i]! += 1
  const marks = each.map((m, i) => {
    const part = m / kabloomWorth(puzzle, i)
    return m <= 0 ? '💀' : part >= 0.97 ? '🔥' : part >= 0.75 ? '⚡' : '🐢'
  })
  return { total, each, marks }
}

const ZONES = [
  { name: 'Jungle Foot', color: '#7dff6a' },
  { name: 'Pine Ridge', color: '#3dffb4' },
  { name: 'Frost Shelf', color: '#4de3ff' },
  { name: 'Fire Belt', color: '#ff5252' },
  { name: 'Dark Crown', color: '#9d7bff' },
]
/**
 * Returns the mountain zone a height is in, 1 per 200 m.
 */
export function kabloomZone(metres: number) {
  return ZONES[Math.min(ZONES.length - 1, Math.floor(metres / 200))]!
}

/**
 * Ends the open round without an answer, on an expired clock or Give up. That ends the climb, except on a metres day,
 * where the round counts as missed and only the last one ends it.
 */
export function missKabloom(puzzle: KabloomPuzzle, run: KabloomRun, ms: number): KabloomRun {
  if (!puzzle.metres) return { ...run, over: true }
  const moves = [...run.moves, { id: null, ms: Math.max(0, Math.min(puzzle.answerMs, ms)) }]
  return { moves, start: null, over: moves.length === puzzle.rounds.length }
}

/**
 * Returns a finished climb's score and stats. `n` is always the rounds cleared, and `max` tells a metres day's score
 * from a normal one.
 */
export function kabloomResult(puzzle: KabloomPuzzle, moves: KabloomMove[]) {
  const n = moves.filter((m) => m.id !== null).length
  const rounds = puzzle.rounds.length
  return {
    score: puzzle.metres ? kabloomHeight(puzzle, moves).total : n,
    stats: { n, solved: n === rounds, max: puzzle.metres ? KABLOOM_SUMMIT_METRES : rounds },
  }
}

/**
 * Replays a finished climb in order and returns its score and stats, or why the moves are not a legal climb: each
 * answer must be accepted by its round, used once, and sent within the answer clock. Fewer moves than rounds is a climb
 * the clock ended, while a metres day plays every round and may miss some.
 */
export function replayKabloom(puzzle: KabloomPuzzle, moves: KabloomMove[]): ReturnType<typeof kabloomResult> | string {
  if (moves.length > puzzle.rounds.length) return 'Too many Kabloom rounds'
  if (puzzle.metres && moves.length < puzzle.rounds.length) return 'A Kabloom metres climb plays every round'
  for (const [i, { id, ms }] of moves.entries()) {
    if (!Number.isInteger(ms) || ms < 0 || ms > puzzle.answerMs) return 'A Kabloom answer was sent after its clock'
    if (id === null) {
      if (puzzle.metres) continue
      return 'A missed Kabloom round ends the climb'
    }
    if (moves.findIndex((m) => m.id === id) !== i) return 'A Kabloom answer was used twice'
    if (!puzzle.rounds[i]!.accepted.includes(id)) return 'A Kabloom answer does not fit its round'
  }
  return kabloomResult(puzzle, moves)
}
