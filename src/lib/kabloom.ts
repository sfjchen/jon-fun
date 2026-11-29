/**
 * Plays and replays the Kabloom climb from a publisher edition: answer matching with spelling suggestions, the
 * per-round reading and answer clocks, the 1-use rule for answers, and the score, which is the rounds cleared.
 * The browser and the server's score check share it, so both judge a run the same way.
 */

import { editDistance } from '@/lib/krillion'
import type { KabloomEdition } from '@/lib/publisher-editions/formats'

export const KABLOOM_ROUNDS = 7
export type KabloomPuzzle = Pick<KabloomEdition, 'category' | 'readingMs' | 'answerMs' | 'answers' | 'rounds'> & {
  date: string
  editionId: string | number
}
/** A cleared round: the canonical answer ID and the answer clock's elapsed milliseconds when it was sent. */
export type KabloomMove = { id: string; ms: number }
/** A stored run. `start` is when the current round's reading clock began, null before the climb starts. */
export type KabloomRun = { moves: KabloomMove[]; start: number | null; over: boolean }
export type KabloomVerdict =
  | { kind: 'clear'; id: string }
  | { kind: 'spent' | 'miss'; id: string }
  | { kind: 'suggest'; id: string; label: string }
  | { kind: 'unknown' }

/** The words the original's spelling and part-of-name suggestions skip. */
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

/**
 * Judges typed text for a round as the original does. A label or alias with the same key, also as "II" or "2" for a
 * final number from 2 to 10, picks its answer. Otherwise the round's answers are searched for a suggestion, which
 * counts once the player sends it again (`confirm`): one that holds the typed words whole (3+ letters, 40% of its
 * length), else the unique closest spelling of any answer (1 edit from 5 letters, 2 from 9), else the closest of the
 * round's answers within 45% of the typed length (from 4 letters) by label, alias or label word. A swap of 2 neighbors
 * is 1 edit. A picked answer clears the round when the round accepts it and the run has not used it.
 */
export function judgeKabloom(
  puzzle: KabloomPuzzle,
  round: number,
  used: string[],
  text: string,
  confirm = false,
): KabloomVerdict {
  const key = kabloomKey(text)
  if (!key) return { kind: 'unknown' }
  const accepted = puzzle.rounds[round]?.accepted ?? []
  const verdict = (a: { id: string }): KabloomVerdict => ({
    kind: used.includes(a.id) ? 'spent' : accepted.includes(a.id) ? 'clear' : 'miss',
    id: a.id,
  })
  const rows = puzzle.answers.map((a) => {
    const names = [a.label, ...a.aliases]
    const keys = names.map(kabloomKey)
    return {
      a,
      keys,
      forms: keys.flatMap((k) => {
        const m = /^(.+) (\d{1,2}|[ivx]{2,4}|v|x)$/.exec(k)
        const n = m && (/^\d+$/.test(m[2]!) ? Number(m[2]) : ROMAN.indexOf(m[2]!))
        return m && n! >= 2 && n! <= 10 ? [k, `${m[1]} ${/^\d+$/.test(m[2]!) ? ROMAN[n!] : n}`] : [k]
      }),
      bare: names.map((n) => kabloomKey(n.replace(/ \([^()]+\)$/, ''))),
      words: kabloomKey(a.label.replace(/ \([^()]+\)$/, ''))
        .split(' ')
        .filter((w) => w.length >= 4),
    }
  })
  const exact = rows.find((r) => r.forms.includes(key))
  if (exact) return verdict(exact.a)
  const open = rows.filter((r) => accepted.includes(r.a.id))
  const part =
    key.length < 3 || STOP.has(key)
      ? []
      : open.filter((r) => r.bare.some((k) => ` ${k} `.includes(` ${key} `) && key.length >= k.length * 0.4))
  // The unique closest spelling of any answer, 1 edit from 5 letters and 2 from 9.
  const near = key.length >= 9 ? 2 : +(key.length >= 5)
  let best = { d: near + 1, rows: new Set<(typeof rows)[number]>() }
  for (const r of rows)
    for (const k of r.forms) {
      const d = editDistance(key, k, near, true)
      if (d < best.d) best = { d, rows: new Set([r]) }
      else if (d === best.d) best.rows.add(r)
    }
  const spelled = best.rows.size === 1 ? [...best.rows] : []
  // The closest of the round's answers by label, alias or label word, allowing 45% of the typed length.
  const typed = key.replace(/^([a-z]{3}) (.+)$/, (m, w: string, rest: string) =>
    w !== 'the' && editDistance(w, 'the', 1, true) <= 1 ? rest : m,
  )
  const far = Math.max(typed.length >= 9 ? 3 : typed.length >= 5 ? 2 : 1, Math.floor(typed.length * 0.45))
  const dist =
    typed.length < 4
      ? []
      : open.map((r) => ({ r, d: Math.min(...[...r.keys, ...r.words].map((k) => editDistance(typed, k, far, true))) }))
  const low = Math.min(...dist.map((x) => x.d))
  const close = dist
    .filter((x) => x.d <= far && x.d <= low + 1)
    .sort((x, y) => x.d - y.d)
    .slice(0, 2)
    .map((x) => x.r)
  const picks = part.length
    ? part
    : spelled[0] && accepted.includes(spelled[0].a.id)
      ? spelled
      : close.length
        ? close
        : spelled
  const pick = picks.find((r) => !used.includes(r.a.id)) ?? picks[0]
  if (!pick) return { kind: 'unknown' }
  if (confirm || used.includes(pick.a.id) || !accepted.includes(pick.a.id)) return verdict(pick.a)
  return { kind: 'suggest', id: pick.a.id, label: pick.a.label }
}

/**
 * Splits a round's wall-clock time into what is left of the reading and answer clocks.
 */
export function kabloomClock(puzzle: KabloomPuzzle, start: number, now: number) {
  const reading = Math.max(0, start + puzzle.readingMs - now)
  return { reading, left: reading ? puzzle.answerMs : Math.max(0, start + puzzle.readingMs + puzzle.answerMs - now) }
}

/**
 * Replays cleared rounds in order and returns the score, or why the moves are not a legal climb: each answer must be
 * accepted by its round, used once, and sent within the answer clock. Fewer than 7 moves is a climb the clock ended.
 */
export function replayKabloom(puzzle: KabloomPuzzle, moves: KabloomMove[]): number | string {
  if (moves.length > puzzle.rounds.length) return 'Too many Kabloom rounds'
  for (const [i, { id, ms }] of moves.entries()) {
    if (!Number.isInteger(ms) || ms < 0 || ms > puzzle.answerMs) return 'A Kabloom answer was sent after its clock'
    if (moves.findIndex((m) => m.id === id) !== i) return 'A Kabloom answer was used twice'
    if (!puzzle.rounds[i]!.accepted.includes(id)) return 'A Kabloom answer does not fit its round'
  }
  return moves.length
}
