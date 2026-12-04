/**
 * Replays Daily Roll timed runs, answer matching, momentum/streak multipliers,
 * Whiteout completion bonuses and live or estimated rarity tiers.
 * Each rule below was checked against the inline script of playdailyroll.com (functions norm, lev, match, matchOne,
 * matchNumber, submit, the loop's momentum drain, pct, freq, isRareName, diam, fmtHeight, sizeLabel and the share text).
 */

import type { DailyRollCategory, DailyRollEdition } from './publisher-editions/formats'

export const DAILY_ROLL_START_TIME_S = 30
export const DAILY_ROLL_TIME_BONUS_S = 7
export const DAILY_ROLL_STEP = 3
export const DAILY_ROLL_STALL_S = 6
export const DAILY_ROLL_MAX_MULT = 5
export const DAILY_ROLL_BASE_POINTS = 10
export const DAILY_ROLL_WHITEOUT_BONUS_PER_S = 10
export const DAILY_ROLL_RARITY_MIN_PLAYERS = 10
export const DAILY_ROLL_GOLD_MIN_PLAYERS = 50
export const DAILY_ROLL_RUN_PREFIX = 'daily-roll:v1'
// The snowball's growth: x1.2 an answer from 0.05 m, reaching the Moon (3,474,000 m) at about 99 answers on a
// 195-answer list. Shorter lists grow faster and longer ones slower, unless the category sets its own moonAt.
const GROWTH_REF_POOL = 195
const GROWTH_RATE = 1.2
const GROWTH_START_M = 0.05
const GROWTH_MOON_AT = Math.log(3474000 / GROWTH_START_M) / Math.log(GROWTH_RATE)

// The scale objects the snowball passes, in the publisher's order: name, article and the size ("s") in meters.
const SCALE_OBJECTS: ReadonlyArray<readonly [string, string, number]> = [
  ['baseball', 'a', 0.074],
  ['basketball', 'a', 0.24],
  ['snow boot', 'a', 0.35],
  ['house cat', 'a', 0.46],
  ['traffic cone', 'a', 0.71],
  ['fire hydrant', 'a', 0.85],
  ['golden retriever', 'a', 1.1],
  ['person', 'a', 1.75],
  ['grizzly bear', 'a', 2.5],
  ['basketball hoop', 'a', 3.05],
  ['car', 'a', 4.6],
  ['house', 'a', 8.5],
  ['T. rex', 'a', 12.3],
  ['blue whale', 'a', 30],
  ['apartment building', 'an', 45],
  ['Statue of Liberty', 'the', 93],
  ['Great Pyramid', 'the', 139],
  ['Eiffel Tower', 'the', 330],
  ['Empire State Building', 'the', 443],
  ['Burj Khalifa', 'the', 828],
  ['Mount Fuji', '', 3776],
  ['Mount Everest', '', 8849],
  ['Manhattan', '', 21600],
  ['Lake Erie', '', 388000],
  ['Hawaii', '', 566328],
  ['France', '', 1103862],
  ['Moon', 'the', 3474000],
  ['continental US', 'the', 4500000],
  ['Earth', '', 12742000],
  ['Jupiter', '', 139820000],
  ['Sun', 'the', 1392700000],
]

export type DailyRollMove = {
  guess: string
  dtS: number
}

export type DailyRollRarity = {
  players: number
  counts: Record<string, number>
}

export type DailyRollReplay = {
  score: number
  n: number
  maxMult: number
  remainingTimeS: number
  whiteoutBonus: number
  foundNames: string[]
}

type CompiledCategory = {
  category: DailyRollCategory
  names: string[]
  keys: Array<[string, number]>
  exact: Map<string, number[]>
  numIdx: Map<string, number>
}

/** Returns the browser storage key for one day's Daily Roll run. */
export function dailyRollRunKey(day: string): string {
  return `${DAILY_ROLL_RUN_PREFIX}:${day}:${day}`
}

/** Returns the playable-clock start after the publisher's daily reveal or archive countdown. */
export function dailyRollStartsAt(now: number, isToday: boolean): number {
  return now + (isToday ? 4700 : 3000)
}

/** Normalizes a Daily Roll guess or alias using the publisher's normalization rules. */
export function normalizeDailyRoll(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/\bsaint\b/g, 'st')
    .replace(/\bst\./g, 'st')
    .replace(/^\s*the\s+/, '')
    .replace(/[^a-z0-9]/g, '')
}

/** Computes Damerau-Levenshtein edit distance with adjacent swaps costing 1. */
export function damerauLev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i])
  for (let j = 1; j <= b.length; j++) d[0]![j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const row = d[i]!
      const prev = d[i - 1]!
      let cost = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, d[i - 2]![j - 2]! + 1)
      }
      row[j] = cost
    }
  }
  return d[a.length]![b.length]!
}

/** Builds the lookup tables for a Daily Roll category. */
export function compileDailyRollCategory(category: DailyRollCategory): CompiledCategory {
  const names: string[] = []
  const keys: Array<[string, number]> = []
  const exact = new Map<string, number[]>()
  const numIdx = new Map<string, number>()

  if (!category.numeric && category.answers) {
    category.answers.forEach((entry, i) => {
      const parts = entry.split('|')
      names.push(parts[0]!)
      for (const p of parts) keys.push([normalizeDailyRoll(p), i])
    })
    for (const [k, i] of keys) {
      const list = exact.get(k)
      if (!list) exact.set(k, [i])
      else if (!list.includes(i)) list.push(i)
    }
    if (category.newestFirst) {
      exact.forEach((c) => c.sort((x, y) => y - x))
    }
  }

  return { category, names, keys, exact, numIdx }
}

/** Matches a single raw guess without St-as-State substitution. */
function matchOne(compiled: CompiledCategory, raw: string, foundSet: ReadonlySet<number>): number {
  const { category, names, keys, exact, numIdx } = compiled
  if (category.numeric) {
    const trimmed = raw.replace(/[,\s]/g, '')
    if (!/^-?\d+$/.test(trimmed)) return -1
    const key = BigInt(trimmed).toString()
    if (!numIdx.has(key)) {
      numIdx.set(key, names.length)
      names.push(key)
    }
    return numIdx.get(key)!
  }

  const g = normalizeDailyRoll(raw)
  if (!g) return -1
  const pick = (c: number[]) => c.find((i) => !foundSet.has(i)) ?? c[0]!
  const exactHit = exact.get(g)
  if (exactHit) return pick(exactHit)

  if (category.lenient) {
    for (const alt of [g.replace(/es$/, ''), g.replace(/s$/, ''), `${g}s`, `${g}es`]) {
      if (alt !== g && alt.length >= 3) {
        const hit = exact.get(alt)
        if (hit) return pick(hit)
      }
    }
    if (g.length >= 6) {
      const hits = new Set<number>()
      for (const [k, i] of keys) {
        if (k.includes(g)) hits.add(i)
      }
      if (hits.size === 1) return [...hits][0]!
    }
  }

  if (category.strict) return -1
  const baseTol = category.lenient
    ? g.length >= 11
      ? 3
      : g.length >= 7
        ? 2
        : g.length >= 4
          ? 1
          : 0
    : g.length >= 13
      ? 3
      : g.length >= 9
        ? 2
        : g.length >= 4
          ? 1
          : 0
  const tol = Math.min(category.maxTypos ?? 9, baseTol)
  if (!tol) return -1

  let best = -1
  let bestD = 99
  let tie = false
  const sortedG = g.length === 4 ? [...g].sort().join('') : ''

  for (const [k, i] of keys) {
    let dd = damerauLev(g, k)
    if (dd === 1 && g.length === 4 && sortedG !== [...k].sort().join('')) dd = 2
    if (dd < bestD) {
      bestD = dd
      best = i
      tie = false
    } else if (dd === bestD && i !== best) {
      tie = true
    }
  }
  return bestD <= tol && !tie ? best : -1
}

/** Resolves a guess, or checks only unclaimed exact names and aliases for auto-accept. */
export function matchDailyRollGuess(
  compiled: CompiledCategory,
  raw: string,
  foundSet: ReadonlySet<number>,
  exactOnly = false,
): number {
  if (exactOnly) {
    if (compiled.category.numeric) return -1
    return compiled.exact.get(normalizeDailyRoll(raw))?.find((i) => !foundSet.has(i)) ?? -1
  }
  if (compiled.category.stState && /\bst\b\.?/i.test(raw)) {
    const alt = raw.replace(/\bst\b\.?/gi, 'State')
    const ex = (k: string) => {
      const c = compiled.exact.get(k)
      return c ? (c.find((i) => !foundSet.has(i)) ?? c[0]!) : -1
    }
    const a = ex(normalizeDailyRoll(raw))
    if (a >= 0) return a
    const b = ex(normalizeDailyRoll(alt))
    if (b >= 0) return b
    const f = matchOne(compiled, raw, foundSet)
    return f >= 0 ? f : matchOne(compiled, alt, foundSet)
  }
  return matchOne(compiled, raw, foundSet)
}

/** Replays timed Daily Roll moves and returns the score, multiplier peak and Whiteout bonus. */
export function replayDailyRoll(edition: DailyRollEdition, moves: readonly DailyRollMove[]): DailyRollReplay | string {
  const compiled = compileDailyRollCategory(edition.category)
  const found: number[] = []
  const foundSet = new Set<number>()
  let time = DAILY_ROLL_START_TIME_S
  let score = 0
  let mult = 1
  let maxMult = 1
  let prog = 0
  let stall = 0
  let whiteoutBonus = 0
  let whiteoutTriggered = false

  for (const move of moves) {
    if (whiteoutTriggered) return 'Daily Roll moves continue after Whiteout'
    if (!Number.isFinite(move.dtS) || move.dtS < 0) return 'Daily Roll move has invalid elapsed time'

    time -= move.dtS
    if (time <= 0) return 'Daily Roll move occurred after time expired'

    if (mult > 1 || prog > 0) {
      stall += move.dtS
      if (stall >= DAILY_ROLL_STALL_S) {
        const drops = Math.floor(stall / DAILY_ROLL_STALL_S)
        mult = Math.max(1, mult - drops)
        prog = 0
        stall = mult > 1 ? stall % DAILY_ROLL_STALL_S : 0
      }
    } else {
      stall = 0
    }

    const idx = matchDailyRollGuess(compiled, move.guess, foundSet)
    if (idx < 0) return 'Guess is not on the Daily Roll list'
    if (foundSet.has(idx)) return 'Duplicate Daily Roll answer'

    foundSet.add(idx)
    found.push(idx)
    score += DAILY_ROLL_BASE_POINTS * mult
    stall = 0

    if (found.length % DAILY_ROLL_STEP === 0) time += DAILY_ROLL_TIME_BONUS_S
    prog++
    if (prog >= DAILY_ROLL_STEP) {
      if (mult < DAILY_ROLL_MAX_MULT) {
        mult++
        prog = 0
        maxMult = Math.max(maxMult, mult)
      } else {
        prog = DAILY_ROLL_STEP
      }
    }

    if (!compiled.category.numeric && foundSet.size === compiled.names.length) {
      whiteoutBonus = Math.ceil(time) * DAILY_ROLL_WHITEOUT_BONUS_PER_S
      score += whiteoutBonus
      whiteoutTriggered = true
    }
  }

  return {
    score,
    n: found.length,
    maxMult,
    remainingTimeS: time,
    whiteoutBonus,
    foundNames: found.map((i) => compiled.names[i]!),
  }
}

/** Returns the percentage (0..100) of players who named an answer, falling back to estimated tiers. */
export function dailyRollAnswerPct(category: DailyRollCategory, name: string, rarity?: DailyRollRarity | null): number {
  if (rarity && rarity.players >= DAILY_ROLL_RARITY_MIN_PLAYERS) {
    return Math.round(((rarity.counts[name] || 0) / rarity.players) * 100)
  }
  if (category.numeric) {
    const num = Math.abs(Number(name))
    return num <= 10 ? 80 : num <= 100 ? 35 : num <= 1000 ? 10 : 3
  }
  const tiers = category.tiers ?? {}
  const pct = category.pct ?? { common: 80, mid: 50, rare: 10, other: 25 }
  if (tiers.common?.includes(name)) return pct.common
  if (tiers.mid?.includes(name)) return pct.mid
  if (tiers.rare?.includes(name)) return pct.rare
  return pct.other
}

/** Reports whether an answer qualifies as rare under live or estimated rarity rules. */
export function isDailyRollRare(category: DailyRollCategory, name: string, rarity?: DailyRollRarity | null): boolean {
  const real = Boolean(rarity && rarity.players >= DAILY_ROLL_RARITY_MIN_PLAYERS)
  if (category.open && real && rarity) {
    return ((rarity.counts[name] || 0) / rarity.players) * 100 < 5
  }
  const threshold = real ? 15 : category.numeric ? 3 : (category.pct?.rare ?? 10)
  return dailyRollAnswerPct(category, name, rarity) <= threshold
}

/** Returns the single untied rarest answer named on the day when enough players exist; none for numeric lists. */
export function dailyRollRarestOfDay(
  names: readonly string[],
  rarity?: DailyRollRarity | null,
  numeric = false,
): string | null {
  if (numeric || !rarity || rarity.players < DAILY_ROLL_RARITY_MIN_PLAYERS) return null
  const pool = names.filter((n) => (rarity.counts[n] ?? 0) > 0)
  if (pool.length === 0) return null
  const lo = Math.min(...pool.map((n) => rarity.counts[n]!))
  const top = pool.filter((n) => rarity.counts[n] === lo)
  return top.length === 1 ? top[0]! : null
}

/** Other players a day needs before a name nobody else found counts as a first find (publisher's FIRST_MIN_PLAYERS). */
export const DAILY_ROLL_FIRST_MIN_PLAYERS = 10

/**
 * Returns the names this run found that no other player had named, from the day's counts taken before the run,
 * once enough others have played. The publisher marks these as first finds the moment they are typed.
 */
export function dailyRollFirsts(foundNames: readonly string[], before?: DailyRollRarity | null): string[] {
  if (!before || before.players < DAILY_ROLL_FIRST_MIN_PLAYERS) return []
  return foundNames.filter((n) => !before.counts[n])
}

/** Adds a finished run to the day's counts, as the publisher does once a counted round ends. */
export function dailyRollWithRun(before: DailyRollRarity | null | undefined, foundNames: readonly string[]) {
  if (!before) return null
  const counts = { ...before.counts }
  for (const n of foundNames) counts[n] = (counts[n] || 0) + 1
  return { players: before.players + 1, counts }
}

/**
 * Picks the run's Rarest Flake and its caption like the publisher's result card: the least named answer (a first find
 * always wins), gold when it is the day's single rarest on a closed list, or a first find or under 1% on an open list.
 */
export function dailyRollFlake(
  category: DailyRollCategory,
  names: readonly string[],
  foundNames: readonly string[],
  rarity: DailyRollRarity | null | undefined,
  firsts: readonly string[],
): { name: string; note: string; gold: boolean } | null {
  const live = rarity && rarity.players >= 3 ? rarity : null
  const real = Boolean(rarity && rarity.players >= DAILY_ROLL_RARITY_MIN_PLAYERS)
  const freq = (n: string) => (live ? (live.counts[n] || 0) / live.players : dailyRollAnswerPct(category, n) / 100)
  let rare = ''
  for (const n of foundNames) if (!rare || freq(n) < freq(rare)) rare = n
  rare = foundNames.find((n) => firsts.includes(n)) ?? rare
  if (!rare) return null
  const pct = dailyRollAnswerPct(category, rare, rarity)
  const gold = category.open
    ? firsts.includes(rare) ||
      Boolean(rarity && rarity.players >= DAILY_ROLL_GOLD_MIN_PLAYERS && real && freq(rare) * 100 < 1)
    : dailyRollRarestOfDay(names, rarity, category.numeric) === rare
  const note = firsts.includes(rare)
    ? '🏅 You were the first to find it today'
    : gold && category.open
      ? 'Named by under 1% of players'
      : gold
        ? real
          ? `Rarest answer of the day · ${pct}% of players named it`
          : 'Rarest answer of the day'
        : real
          ? `${pct}% of players named this one`
          : 'Your rarest answer'
  return { name: rare, note, gold }
}

/** Joins first-found names as the publisher's result note does ("A, B and C"). */
export function dailyRollFirstNote(firsts: readonly string[]): string {
  if (!firsts.length) return ''
  const list = firsts.length === 1 ? firsts[0] : firsts.slice(0, -1).join(', ') + ' and ' + firsts[firsts.length - 1]
  return `🏅 You were the first to find ${list} today.`
}

/** Returns the snowball's height text ("6.1 ft") and its "taller than ..." phrase after n answers. */
export function dailyRollSnowball(category: DailyRollCategory, n: number): { height: string; tall: string } {
  const pool = category.numeric ? Infinity : (category.answers?.length ?? 0)
  const moonAt =
    category.moonAt ||
    (pool === Infinity ? GROWTH_MOON_AT : Math.min(pool * 0.9, GROWTH_MOON_AT * Math.pow(pool / GROWTH_REF_POOL, 0.6)))
  const meters = GROWTH_START_M * Math.pow(GROWTH_RATE, (n * GROWTH_MOON_AT) / moonAt)
  const ft = meters * 3.28084
  const height =
    ft < 1
      ? `${Math.max(1, Math.round(ft * 12))} in`
      : ft < 10
        ? `${ft.toFixed(1)} ft`
        : ft < 52800
          ? `${Math.round(ft).toLocaleString('en-US')} ft`
          : `${Math.round(ft / 5280).toLocaleString('en-US')} miles`
  const passed = SCALE_OBJECTS.filter(([, , size]) => meters > size).pop()
  return {
    height,
    tall: passed ? `taller than ${passed[1] ? passed[1] + ' ' : ''}${passed[0]}` : 'about the size of a marble',
  }
}

/**
 * Formats the share summary for a completed Daily Roll run, with the snowball height and the rare-pick lines.
 * The "first to find" count comes from the day's publisher counts taken before the run (dailyRollFirsts).
 */
export function dailyRollShareText(
  puzzle: { date: string; editionId: number | string; category: DailyRollCategory },
  replay: DailyRollReplay,
  rarity?: DailyRollRarity | null,
  firsts = 0,
): string {
  const cat = puzzle.category
  // The publisher counts against the list only when it is closed: an open or numeric category shows no total or bar.
  const pool = cat.numeric || cat.open ? 0 : (cat.answers?.length ?? 0)
  const lines = [
    `Daily Roll #${puzzle.editionId} · ${cat.short ?? cat.name}`,
    `❄️ ${replay.n}${pool ? `/${pool}` : ''} named · ${replay.score.toLocaleString('en-US')} pts`,
  ]
  if (pool > 0) {
    const filled = Math.round((replay.n / pool) * 10)
    lines.push('🟦'.repeat(filled) + '⬜'.repeat(10 - filled))
  }
  if (replay.whiteoutBonus > 0) {
    lines.push(`🌨️ WHITEOUT · every answer, +${replay.whiteoutBonus.toLocaleString('en-US')} time bonus`)
  }
  const snow = dailyRollSnowball(cat, replay.n)
  lines.push(`⛄ ${snow.height} tall (${snow.tall})`)
  // A name's share of players: live counts from 3 players, otherwise the category's estimate.
  const freq = (name: string) =>
    rarity && rarity.players >= 3 ? (rarity.counts[name] || 0) / rarity.players : dailyRollAnswerPct(cat, name) / 100
  // No answer names in the share text, as the publisher's: they would spoil the day for friends.
  if (firsts) lines.push(`🏅 First to find ${firsts} ${firsts === 1 ? 'answer' : 'answers'}`)
  let rare = ''
  for (const name of replay.foundNames) if (!rare || freq(name) < freq(rare)) rare = name
  const rareCount = replay.foundNames.filter((name) => isDailyRollRare(cat, name, rarity)).length
  if (rare && rarity && rarity.players >= DAILY_ROLL_RARITY_MIN_PLAYERS) {
    const rp = dailyRollAnswerPct(cat, rare, rarity)
    const count = rareCount > 1 ? `${rareCount} rare picks · ` : ''
    lines.push(`✨ ${count}Rarest Flake: named by ${rp < 1 ? 'under 1%' : rp + '%'} of players`)
  } else if (rareCount) {
    lines.push(`✨ ${rareCount} rare ${rareCount === 1 ? 'pick' : 'picks'}`)
  }
  lines.push(`${puzzle.date} · sfjc.dev/games/daily-roll`)
  return lines.join('\n')
}
