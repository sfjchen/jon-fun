import { siteDay } from '@/lib/daily'
import { FAMOUS_MAX_ROUNDS, famousRounds } from '@/lib/famous'
import { KABLOOM_MAX_ROUNDS, KABLOOM_ROUNDS } from '@/lib/kabloom'
import { rankAutochecked, type MiniRun } from '@/lib/mini'
import { TRAVLE_MAX_SCORE } from '@/lib/travle'
import {
  getDevicePlayer,
  saveDevicePlayer,
  ensureSyncIdentity,
  getDeviceId,
  deviceKind,
  tidyName,
  PLAYER_IDENTITY_CHANGED,
  type DeviceKind,
} from '@/lib/syncIdentity'
export type GameId =
  | 'bee'
  | 'connections'
  | 'mini'
  | 'krillion'
  | 'noillirk'
  | 'anthropeum'
  | 'fivefold'
  | 'orbs'
  | 'crossword'
  | 'chainle'
  | 'headcount'
  | 'kabloom'
  | 'famous'
  | 'fermi'
  | 'worldle'
  | 'travle'
  | 'maptap'
  | 'daily-roll'
  | 'perceptle'
  | 'poople'
  | 'contexto'
  | 'statlas'
  | 'world-warp'
  | 'pyralinks'
  | 'wonderhops'
export const GAMES: Record<
  GameId,
  { title: string; url: string; max: number; unit: string; rules: string; lowerIsBetter?: boolean }
> = {
  wonderhops: {
    title: 'Wonderhop',
    url: '/games/wonderhops',
    max: 700,
    unit: 'pts',
    rules: 'Pick a direction (Sky, Abyss, Past, Future) and answer 7 open-ended prompts (40s in Abyss, 30s otherwise).',
  },
  kabloom: {
    title: 'Kabloom',
    url: '/games/kabloom',
    max: KABLOOM_MAX_ROUNDS,
    unit: 'rounds',
    rules:
      'Climb the day’s 7 or 8 rounds, 25 seconds each, using each answer once. A point per round cleared, or metres for speed on a day scored by height. Your first finished climb ranks.',
  },
  famous: {
    title: 'Who’s More Famous?',
    url: '/games/famous',
    max: FAMOUS_MAX_ROUNDS,
    unit: 'picks',
    rules:
      'Pick the topic with more search interest in each comparison. A point per correct pick. Your first finished sheet ranks.',
  },
  fermi: {
    title: 'Fermi',
    url: '/games/fermi',
    max: 100000,
    unit: 'factor',
    lowerIsBetter: true,
    rules:
      '3 estimates, each scored by how many times off it is, up to 1,000×. The day’s score is their geometric mean, lower is better, stored in hundredths. Your first finished sheet ranks.',
  },
  worldle: {
    title: 'Worldle',
    url: '/games/worldle',
    max: 6,
    unit: 'points',
    rules:
      'Name the territory from its outline in 6 guesses. 6 points for the first guess down to 1 for the sixth, 0 for a miss. Your first finished sheet ranks.',
  },
  'daily-roll': {
    title: 'Daily Roll',
    url: '/games/daily-roll',
    max: 0,
    unit: 'points',
    rules:
      'Name as many as you can before the clock runs out. 10 points an answer times the multiplier, which climbs every 3 answers up to 5×, plus 10 a second left for naming them all. Your first finished roll ranks.',
  },
  perceptle: {
    title: 'Perceptle',
    url: '/games/perceptle',
    max: 100,
    unit: 'points',
    rules:
      '5 perception tests, each scored out of 100 by how far off you were. The day’s score is their average. Your first finished sheet ranks.',
  },
  statlas: {
    title: 'Statlas',
    url: '/games/statlas',
    max: 500,
    unit: 'points',
    rules:
      '5 daily 3D globes where land elevation represents a mystery statistic. Pick the right statistic for each globe (100 points each, 500 max).',
  },
  poople: {
    title: 'Poople',
    url: '/games/poople',
    max: 0,
    unit: 'steps',
    lowerIsBetter: true,
    rules:
      'Change 1 letter at a time, through real 4-letter words, from the day’s start word to POOP. Fewer steps is better, and par is the shortest ladder. Your first finished ladder ranks.',
  },
  contexto: {
    title: 'Contexto',
    url: '/games/contexto',
    max: 0,
    unit: 'guesses',
    lowerIsBetter: true,
    rules:
      'Find the secret word. Each guess shows how close it is in meaning. Fewer guesses is better. Hints have their own count, and giving up ranks last. Your first finished run ranks.',
  },
  'world-warp': {
    title: 'World Warp',
    url: '/games/world-warp',
    max: 5,
    unit: 'of 5',
    rules: 'Guess which statistic resized the world map across 5 rounds.',
  },
  pyralinks: {
    title: 'Pyralinks',
    url: '/games/pyralinks',
    max: 0,
    unit: 'moves',
    lowerIsBetter: true,
    rules:
      'Swap tiles across the 15-node pyramid until every parent-child link is valid. Fewer moves is better. Your first solved pyramid ranks.',
  },
  travle: {
    title: 'Travle',
    url: '/games/travle',
    max: TRAVLE_MAX_SCORE,
    unit: 'points',
    rules:
      'Link 2 countries through their neighbours. Fewer extra guesses ranks higher. Your first finished route ranks.',
  },
  maptap: {
    title: 'MapTap',
    url: '/games/maptap',
    max: 1000,
    unit: 'points',
    rules:
      'Tap 5 places on the map. Each tap scores up to 100 by distance, and rounds 3, 4 and 5 count 2, 3 and 3 times. Your first finished sheet ranks.',
  },
  headcount: {
    title: 'Headcount',
    url: '/games/headcount',
    max: 100,
    unit: 'points',
    rules: 'Predict the party in five rooms. Each room is worth 20 points. Your first finished night ranks.',
  },
  chainle: {
    title: 'Chainle',
    url: '/games/chainle',
    max: 5000,
    unit: 'points',
    rules: 'One guess per round. A word earns up to 1000 points for how closely it links the clues, 5000 in all.',
  },
  krillion: {
    title: 'Krillion',
    url: '/games/krillion',
    max: 700,
    unit: 'points',
    rules:
      'Seven 25-second rounds. Original rarity scores: 10, 15, 30, 60, 85 or 100 points per answer. Maximum 700. Your first finished dive counts.',
  },
  noillirk: {
    title: 'Crowdict',
    url: '/games/noillirk',
    max: 2500,
    unit: 'points',
    rules:
      'Ten 30-second rounds. More common accepted answers score more (10, 25, 50, 75, or 100 base points), multiplied by 1x–4x round weights. Maximum 2500.',
  },
  anthropeum: {
    title: 'Anthropeum',
    url: '/games/anthropeum',
    max: 100000,
    unit: 'points',
    rules:
      'Ten artifacts, 250-year guesses, up to 5,000 location and 5,000 time points each. Original scoring formulas. Your first finished game counts.',
  },
  connections: {
    title: 'Connections',
    url: '/games/connections/daily',
    max: 4,
    unit: 'matches',
    rules:
      'Four groups, four mistakes maximum. Solved puzzles rank by time, fastest first; unsolved ones rank below by groups found. Mistakes do not break ties. Your first finished game counts.',
  },
  fivefold: {
    title: 'Wordle',
    url: '/games/wordle',
    max: 6,
    unit: 'points',
    rules:
      'Guess the 5-letter word in 6 tries. Ranked by fewest guesses; equal guess counts share the rank. A loss counts as 7 guesses in averages. Your first finished game counts.',
  },
  mini: {
    title: 'Mini',
    url: '/games/mini',
    max: 864000,
    unit: 'time',
    lowerIsBetter: true,
    rules:
      'First unassisted solve time; lower is better. The clock pauses when you pause or leave. Autocheck ranks. Checks and reveals are unranked.',
  },
  bee: {
    title: 'Spelling Bee',
    url: '/games/spelling-bee',
    max: 1000,
    unit: 'points',
    rules: 'Word points; pangrams earn a 7-point bonus. Your score grows as you find words through the day.',
  },
  orbs: {
    title: 'Orbs',
    url: '/games/orbs',
    max: 12,
    unit: 'orbs',
    rules:
      'The 4 Daily Orbs puzzles of the day, each worth up to 3 orbs for its correct answers. 6 orbs win the day, and rounds still open keep adding to your score.',
  },
  crossword: {
    title: 'Crossword',
    url: '/games/crossword',
    max: 1,
    unit: 'solve',
    rules:
      'The full-size 15×15 daily, solved in a shared room alone or with friends. Everyone in the room when the grid is correct gets the solve. The Mini edition does not count here.',
  },
}
export type RetiredId = 'outline' | 'hop' | 'pin' | 'ballpark'
/**
 * sfjc.dev's own geography dailies, retired on 2026-11-28 for the publisher games they imitated. Their stored results
 * stay readable at the publisher game's page, apart from every board, and take no new results.
 */
export const RETIRED: Record<RetiredId, { title: string; rules: string }> = {
  outline: { title: 'Outline', rules: 'Name the country from its shape in 6 tries.' },
  hop: { title: 'Border hop', rules: 'Link 2 countries through their land neighbours, 100 for the shortest route.' },
  pin: { title: 'Pin drop', rules: 'Pin 5 cities on the map, up to 1,000 each.' },
  ballpark: { title: 'Ballpark', rules: '3 estimates, up to 100 each.' },
}
export const RETIRED_IDS = Object.keys(RETIRED) as RetiredId[]
/**
 * Formats a 6-try score, stored as 7 minus the guesses used, as guesses out of 6, or X/6 for a miss.
 */
function triesLabel(score: number): string {
  return score > 0 ? `${Number.isInteger(score) ? 7 - score : (7 - score).toFixed(1)}/6` : 'X/6'
}
/**
 * Formats a retired game's stored score the way its page showed it: Outline as guesses out of 6, the rest as points.
 */
export function retiredLabel(game: RetiredId, score: number): string {
  return game === 'outline' ? triesLabel(score) : formatScore(score)
}

/** The games a board plays together as 1 shared puzzle. Each shelf lists its own last, as a "Together" segment. */
export const COLLAB_IDS: GameId[] = ['bee', 'crossword']
/** The main games: the Daily drawer, its boards, streaks and nudges. The drawer and boards size to this list. */
export const DAILY_IDS: GameId[] = [
  'connections',
  'fivefold',
  'mini',
  'krillion',
  'anthropeum',
  'orbs',
  'worldle',
  'famous',
  'bee',
  'crossword',
]
/** The games still being built. They have their own Beta drawer and boards and never count toward Daily. */
export const BETA_IDS: GameId[] = [
  'kabloom',
  'headcount',
  'chainle',
  'fermi',
  'travle',
  'maptap',
  'daily-roll',
  'perceptle',
  'poople',
  'contexto',
  'statlas',
  'world-warp',
  'pyralinks',
  'wonderhops',
  'noillirk',
]
/** Every game with a daily puzzle and a verified score, Daily first. Each shelf lists its own in this order. */
export const GAME_IDS: GameId[] = [...DAILY_IDS, ...BETA_IDS]
export type Shelf = 'daily' | 'beta'
/** The 2 shelves of games. Each has its own drawer, score grid, standings, streak and stats. */
export const SHELVES: Record<Shelf, { title: string; ids: GameId[] }> = {
  daily: { title: 'Daily', ids: DAILY_IDS },
  beta: { title: 'Beta', ids: BETA_IDS },
}
/**
 * Games a shelf lists that have a page here but no verified score yet. They show as a tile in the drawer and stay off
 * the count, boards and streaks. One that gains a score moves into the shelf's id list and leaves this one.
 */
/** Storage prefix for the last day an unscored shelf link was opened in this browser, which fills its circle. */
export const LINK_OPENED = 'sfjc_link_opened:'
export const SHELF_LINKS: Record<Shelf, { id: string; title: string; url: string }[]> = {
  daily: [],
  beta: [],
}
/**
 * Returns the shelf a game sits on.
 */
export function shelfOf(game: GameId): Shelf {
  return BETA_IDS.includes(game) ? 'beta' : 'daily'
}
/**
 * Returns the shelf of the game a page belongs to, or Daily for any other page.
 */
export function shelfOfPath(path: string | null): Shelf {
  const game = GAME_IDS.find(
    (g) => path === GAMES[g].url || path?.startsWith(GAMES[g].url.replace(/\/daily$/, '') + '/'),
  )
  return game ? shelfOf(game) : 'daily'
}
export type Stats = {
  n?: number
  /** Spelling Bee: the words this player was first on their board to find. */
  own?: number
  seconds?: number
  mistakes?: number
  solved?: boolean
  max?: number
  sourceDate?: string
  puzzleId?: string
  scoringVersion?: number
  hard?: boolean
  moves?: unknown
}
export type Result = { game: GameId; day: string; score: number; stats: Stats }
/** A different finished game the same player sent from another device. The first result is the one that ranks. */
export type ResultConflict = { score: number; stats: Stats; device: DeviceKind | null }
export type BoardRow = Result & { name: string; device?: DeviceKind; conflict?: ResultConflict }
/** The version of the scoring rules that current results use. Rows stored under an older one stay off the boards. */
export const SCORING_VERSION = 2
/**
 * Formats a score, average or best in the game's unit. Kabloom and Who's More Famous get the plain number, since their
 * days differ in length and only a single result (resultLabel) knows what it is out of.
 */
export function formatGameScore(game: GameId, score: number): string {
  if (game === 'orbs') return `${Number.isInteger(score) ? score : score.toFixed(1)}/${GAMES.orbs.max}`
  if (game === 'crossword') return score > 0 ? 'Solved' : '–'
  if (game === 'fermi') return formatFactor(score / 100)
  // Shows the publisher's Worldle guess count or Travle extra-guess count.
  if (game === 'worldle') return `${score > 0 ? 7 - score : 'X'}/6`
  if (game === 'travle') return score > 0 ? `+${TRAVLE_MAX_SCORE - score}` : 'X'
  if (game === 'poople') return `${score} steps`
  if (game === 'contexto') return score > 0 ? `${score} ${score === 1 ? 'guess' : 'guesses'}` : 'Gave up'
  if (game === 'maptap' || game === 'perceptle' || game === 'statlas' || game === 'world-warp')
    return `${score}/${GAMES[game].max}`
  if (game === 'pyralinks') return `${score} moves`
  if (game === 'wonderhops') return `${score}/${GAMES[game].max}`
  return game === 'mini'
    ? score > 0
      ? formatTime(Math.round(score))
      : 'Assisted'
    : game === 'connections'
      ? `${Number.isInteger(score) ? score : score.toFixed(1)}/4`
      : game === 'fivefold'
        ? triesLabel(score)
        : formatScore(score)
}
/**
 * Tells whether a result is a Kabloom day scored in metres, whose max is the summit's height instead of its rounds.
 */
function isMetres(r: Result): boolean {
  return r.game === 'kabloom' && (r.stats.max ?? 0) > KABLOOM_MAX_ROUNDS
}
/**
 * Tells whether a finished game ranks below every real score: a Contexto give-up or a Mini solved with Check or
 * Reveal, stored as 0. They count as played and finished, and stay out of averages and wins.
 */
export function isUnranked(r: { game: GameId; score: number }): boolean {
  return (r.game === 'contexto' || r.game === 'mini') && r.score === 0
}
/**
 * Returns the number a result adds to averages, bests and trends across days. A Kabloom metres day counts the rounds
 * it cleared, so it adds up with the days scored in rounds.
 */
export function statScore(r: Result): number {
  return isMetres(r) ? (r.stats.n ?? 0) : r.score
}
export function bestGameScore(game: GameId, scores: number[]): number {
  if (!GAMES[game].lowerIsBetter) return Math.max(...scores)
  if (game !== 'contexto' && game !== 'mini') return Math.min(...scores)
  // A give-up or an assisted solve stores 0, which ranks below any real score.
  const done = scores.filter((s) => s > 0)
  return done.length ? Math.min(...done) : 0
}
export function compareResults(a: Result, b: Result): number {
  if (a.game === 'connections') {
    const complete = (r: Result) => r.score === 4 && typeof r.stats.seconds === 'number'
    const ac = complete(a),
      bc = complete(b)
    if (ac !== bc) return ac ? -1 : 1
    return ac && bc ? a.stats.seconds! - b.stats.seconds! : b.score - a.score
  }
  if (isUnranked(a) !== isUnranked(b)) return isUnranked(a) ? 1 : -1
  return (a.score - b.score) * (GAMES[a.game].lowerIsBetter ? 1 : -1)
}
export function resultLabel(r: Result): string {
  // Connections shows its solve time with the lives left out of 4, like the 4 mistake dots in the original.
  if (r.game === 'connections') {
    const time = r.stats.seconds === undefined ? '' : formatTime(r.stats.seconds)
    if (r.score === 4 && time) return r.stats.mistakes === undefined ? time : `${time} · ${4 - r.stats.mistakes}♥`
    return [`${r.stats.n ?? r.score}/4`, time].filter(Boolean).join(' · ')
  }
  // The crossword is solved together, so each player's own number is the words they filled in.
  if (r.game === 'crossword' && r.score > 0 && r.stats.n !== undefined) return `Solved · ${r.stats.n}`
  if (isMetres(r)) return `${r.score} m`
  if (r.game === 'kabloom') return `${r.score}/${r.stats.max ?? KABLOOM_ROUNDS}`
  if (r.game === 'famous') return `${r.score}/${r.stats.max ?? famousRounds(r.day)}`
  // Hard-mode Wordle results carry the same * that Wordle puts on its own share text.
  return formatGameScore(r.game, r.score) + (r.game === 'fivefold' && r.stats.hard ? '*' : '')
}
/**
 * Formats a Fermi error factor with the publisher's display precision: 2 decimals under 10×, 1 under 100×.
 */
export function formatFactor(factor: number): string {
  if (!Number.isFinite(factor)) return '—'
  if (factor < 10) return `${factor.toFixed(2)}×`
  if (factor < 100) return `${factor.toFixed(1)}×`
  return `${Math.round(factor).toLocaleString('en-US')}×`
}
export function formatScore(score: number): string {
  return Math.round(score).toLocaleString('en-US')
}
export function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
export type Player = { name: string; group: string }
/** Devices playing under this name can rename and remove players on their board (/api/sync/players). */
export const ADMIN_NAME = 'jon'
export const PUBLIC_GROUP = 'public'
/** The name a visitor with no name plays under in collaborative games. It never shows on a board. */
export const GUEST = 'Guest'
/** Collapses a name's spacing and escapes it for a case-insensitive exact match, so "jon" finds "Jon". */
export function likeName(name: string): string {
  return name.replace(/\s+/g, ' ').replace(/[\\%_]/g, '\\$&')
}
export function boardName(group: string): string {
  return group === PUBLIC_GROUP ? 'the public board' : `group ${group}`
}
const QUEUE_KEY = 'sfjc_results_queue_v2'
/** Marks the day a player is mid-game on, per game, so usePlayDay can resume it after a reload past midnight. */
export const PLAYING_KEY = 'sfjc_playing:'
/** A game a player started on a day with no result yet, as the results read returns it. */
export type GameStart = { name: string; game: GameId; day: string }
/**
 * Marks a game as started on a day in this browser, which the shelf drawer shows as a half ring until a result lands.
 * A game already finished that day (at 0) stays finished. The first start of a game and day is also sent once for
 * the saved player, so friends' drawers show it too.
 */
export function markStarted(game: string, day: string): void {
  try {
    const prev = JSON.parse(localStorage.getItem(PLAYING_KEY + game) ?? 'null') as { day?: string; at?: number } | null
    if (prev?.day === day && !prev.at) return
    localStorage.setItem(PLAYING_KEY + game, JSON.stringify({ day, at: Date.now() }))
    const player = getPlayer(),
      sent = `sfjc_start_sent:${game}:${day}:${player?.group}:${player?.name}`
    if (!player || !GAMES[game as GameId] || localStorage.getItem(sent)) return
    localStorage.setItem(sent, '1')
    void fetch('/api/results/start', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group: player.group, name: player.name, game, day }),
    }).catch(() => localStorage.removeItem(sent))
  } catch {
    /* Storage can be disabled in a private browser. */
  }
}
export const PLAYER_CHANGED = PLAYER_IDENTITY_CHANGED
export const RESULTS_CHANGED = 'sfjc-results-changed'
/** Fires when a result is saved on this device, before it syncs. */
export const RESULT_QUEUED = 'sfjc-score-queued'
/** Fires when the player finishes a scored game or a solo run, named or not, so prompts can follow a first win. */
export const GAME_DONE = 'sfjc-game-done'
/** Fired with `{ game, day }` when the board already held a different finished game for a result this device sent. */
export const RESULT_KEPT = 'sfjc-result-kept'
export function getPlayer(): Player | null {
  return getDevicePlayer()
}
export function setPlayer(p: Player): void {
  saveDevicePlayer(p)
  void flushResults()
}
/** A result waiting on this device. `shared` marks Spelling Bee words already sent as the guest, still owed to a name. */
type Queued = Result & { player: Player | null; shared?: true }
/** Reads the results saved on this device that are not yet synced, under the tidied name they were played as. */
export function queue(): Queued[] {
  try {
    return (JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as Queued[])
      .filter((q) => q.game in GAMES)
      .map((q) => (q.player ? { ...q, player: { ...q.player, name: tidyName(q.player.name) } } : q))
  } catch {
    return []
  }
}
let flushing = false,
  again = false
/**
 * Sends the queued results in order. Resolves false when a pass already in flight will cover this call, so the
 * caller cannot yet tell what is left behind.
 */
export async function flushResults(): Promise<boolean> {
  await ensureSyncIdentity()
  const player = getPlayer()
  // A result queued during a flush gets its own pass right after, instead of waiting for the next timer.
  if (flushing) {
    again = true
    return false
  }
  flushing = true
  try {
    for (const item of queue()) {
      if (item.day > siteDay()) continue
      // With no name yet only Spelling Bee words go out, once, as the public board's guest, so the shared hive gains
      // them. They stay queued with every other result until a name is saved, then go out under it.
      const guest = !item.player && !player
      if (guest && (item.game !== 'bee' || item.shared)) continue
      const owner = item.player ?? player ?? { name: GUEST, group: PUBLIC_GROUP }
      // A hung request times out, so it cannot hold the queue until the page reloads.
      const response = await fetch('/api/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          ...owner,
          deviceId: getDeviceId(),
          device: deviceKind(),
          today: item.day,
          game: item.game,
          score: item.score,
          stats: item.stats,
        }),
      })
      // A rate limit stops this pass. A server error keeps only that result for the next pass, so 1 result the
      // server cannot check never holds back the rest. Any other rejection is final, so the result leaves the queue.
      if (response.status === 429) break
      if (response.status >= 500) continue
      // The board keeps 1 spelling per name, so adopt its spelling when this device typed the name in another case.
      const reply = response.ok ? ((await response.json()) as { name?: string; kept?: boolean }) : undefined
      const saved = reply?.name
      if (reply?.kept)
        window.dispatchEvent(new CustomEvent(RESULT_KEPT, { detail: { game: item.game, day: item.day } }))
      const current = getPlayer()
      if (saved && saved !== owner.name && current?.name === owner.name && current.group === owner.group)
        saveDevicePlayer({ ...current, name: saved })
      // Re-read: a newer result may have arrived while this request was in flight.
      const sent = (q: Queued) =>
        q.game === item.game &&
        q.day === item.day &&
        (item.game === 'mini' ? q.score === item.score : q.score <= item.score) &&
        JSON.stringify(q.player) === JSON.stringify(item.player)
      const remaining = guest
        ? queue().map((q) => (sent(q) && response.ok ? { ...q, shared: true as const } : q))
        : queue().filter((q) => !sent(q))
      localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining))
      sessionStorage.setItem(POSTED_KEY, String(Date.now()))
      window.dispatchEvent(new CustomEvent(RESULTS_CHANGED, { detail: { game: item.game, day: item.day } }))
    }
  } catch {
    /* Keep the queue for the next connection/focus. */
  } finally {
    flushing = false
    if (again) {
      again = false
      void flushResults()
    }
  }
  return true
}
/** Future previews stay practice even after their calendar date arrives. */
export function markPracticeIfFuture(game: GameId, day?: string): void {
  if (!day || day <= siteDay()) return
  try {
    localStorage.setItem(`sfjc_future_practice:${game}:${day}`, '1')
  } catch {}
}
export function isPracticeResult(game: GameId, day: string): boolean {
  if (day > siteDay()) return true
  // Orbs has no future preview. A flag left by the earlier sfjc.dev-bank Orbs does not apply to the publisher's edition.
  if (game === 'orbs') return false
  try {
    return localStorage.getItem(`sfjc_future_practice:${game}:${day}`) === '1'
  } catch {
    return false
  }
}
const DONE_KEY = 'sfjc_done_games'
/**
 * Fires GAME_DONE the first time a game and day is finished on this device. Spelling Bee and Orbs log a growing
 * score mid-game, so they never count as finished here.
 */
function announceDone(game: GameId, day: string): void {
  if (game === 'bee' || game === 'orbs') return
  try {
    const seen = JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as string[]
    if (seen.includes(`${game}:${day}`)) return
    localStorage.setItem(DONE_KEY, JSON.stringify([...seen, `${game}:${day}`].slice(-60)))
    window.dispatchEvent(new Event(GAME_DONE))
  } catch {
    /* Storage can be disabled in a private browser. */
  }
}
/** Persist before sending; results earned before setting a player are sent after setup. */
export function logResult(game: GameId, score: number, n?: number, day = siteDay(), stats: Stats = {}): void {
  markPracticeIfFuture(game, day)
  try {
    localStorage.setItem(PLAYING_KEY + game, JSON.stringify({ day, at: 0 }))
  } catch {}
  if (isPracticeResult(game, day) || !Number.isFinite(score) || (stats.sourceDate && stats.sourceDate !== day)) return
  try {
    const player = getPlayer()
    if (game === 'connections' && n !== undefined) score = n
    const item: Queued = {
      game,
      day,
      score,
      stats: { scoringVersion: SCORING_VERSION, ...stats, ...(n === undefined ? {} : { n }) },
      player,
    }
    const saved = queue()
    const index = saved.findIndex(
      (q) => q.game === game && q.day === day && JSON.stringify(q.player) === JSON.stringify(player),
    )
    // Every game keeps its first finished result. Spelling Bee and Orbs are the exceptions: their scores grow through
    // the day, as words are found or rounds still open after an Orbs win add orbs.
    if (index >= 0 && ((game !== 'bee' && game !== 'orbs') || saved[index]!.score >= score)) {
      void flushResults()
      return
    }
    if (index >= 0) saved[index] = item
    else saved.push(item)
    localStorage.setItem(QUEUE_KEY, JSON.stringify(saved))
    window.dispatchEvent(new Event(RESULT_QUEUED))
    announceDone(game, day)
    void flushResults()
  } catch {
    /* Storage can be disabled in a private browser. */
  }
}
/**
 * Reloads every open board after a change made outside the results queue, skipping copies cached before it.
 */
export function boardChanged(): void {
  try {
    sessionStorage.setItem(POSTED_KEY, String(Date.now()))
  } catch {}
  window.dispatchEvent(new Event(RESULTS_CHANGED))
}
/**
 * Sends, once per browser, the daily Minis this browser finished with Autocheck before Autocheck solves ranked.
 * Each stored run is upgraded in place, so its page shows the ranked time too.
 */
export function sendAutocheckedMinis(): void {
  try {
    if (localStorage.getItem('mini:autocheck-sent')) return
    localStorage.setItem('mini:autocheck-sent', '1')
    for (const key of Object.keys(localStorage)) {
      const day = /^mini:v3:(\d{4}-\d{2}-\d{2}):\1$/.exec(key)?.[1]
      if (!day) continue
      const old = JSON.parse(localStorage.getItem(key) ?? 'null') as MiniRun | null
      if (!old || old.v === 2 || !Array.isArray(old.entries)) continue
      const run = rankAutochecked(old)
      localStorage.setItem(key, JSON.stringify(run))
      if (run.firstSolveSeconds !== null && !run.assisted && old.assisted)
        logResult('mini', run.firstSolveSeconds, undefined, day, {
          moves: run.entries,
          seconds: run.firstSolveSeconds,
          solved: true,
          sourceDate: day,
          puzzleId: `mini:${day}`,
        })
    }
  } catch {
    /* Storage can be disabled in a private browser. */
  }
}
export function pendingResults(): number {
  return queue().length
}
const POSTED_KEY = 'sfjc_posted_at'
/**
 * Builds the address of a board read. The server shares each read between visitors for about 10 seconds, so for a
 * minute after this device posts a result its reads carry the post time, which skips copies saved before the post.
 */
export function boardUrl(query: Record<string, string | number>): string {
  const q = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))
  let at = 0
  try {
    at = Number(sessionStorage.getItem(POSTED_KEY))
  } catch {}
  if (Date.now() - at < 60000) q.set('v', String(at))
  return `/api/results?${q}`
}
/**
 * Calls reload whenever other players' results may have changed: every 15 seconds while the page is visible, and when
 * the tab becomes visible, regains focus, comes back online or is restored from the back-forward cache (Safari
 * pauses background timers and often skips focus on these). Without `poll` only the returns to the page count.
 * Returns a cleanup function.
 */
export function onLiveRefresh(reload: () => void, poll = true): () => void {
  const visible = () => {
    if (document.visibilityState === 'visible') reload()
  }
  const timer = poll ? setInterval(visible, 15000) : undefined
  const events: [EventTarget, string][] = [
    [document, 'visibilitychange'],
    [window, 'focus'],
    [window, 'online'],
    [window, 'pageshow'],
  ]
  for (const [target, type] of events) target.addEventListener(type, visible)
  return () => {
    clearInterval(timer)
    for (const [target, type] of events) target.removeEventListener(type, visible)
  }
}
