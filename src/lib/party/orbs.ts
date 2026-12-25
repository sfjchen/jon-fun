/**
 * Rules of Orb Night, a party version of the Daily Orbs format: everyone solves the same 4 puzzles at once, each worth
 * up to 3 orbs, with 3 hearts a puzzle. Pure functions, with no answers inside, so the page can import it too.
 */
import { editDistance } from '@/lib/krillion'

export const ORB_ROUNDS = 4
export const ORB_HEARTS = 3
export const ORB_WIN = 6
export const ORB_MAX_PLAYERS = 16
export const ORB_GUESS_MAX = 60
/** Orbs come at 3, 6 and all 8 answers, unless a list sets its own goals. */
const GOALS = [3, 6, 8]

export type OrbColor = 'orange' | 'green' | 'blue' | 'purple'
export type OrbKind = 'type' | 'match' | 'sort' | 'list'
export type OrbPuzzle = {
  color: OrbColor
  title: string
  note: string
  kind: OrbKind
  secs: number
  /** Answers needed for the 1st, 2nd and 3rd orb. */
  goals?: [number, number, number]
  items: { clue?: string; answer: string; alts?: string[] }[]
}
/** 1 player's progress on 1 puzzle: the items answered, the wrong guesses and whether the player gave up. */
export type OrbRun = { found: number[]; misses: { item: number; guess: string }[]; quit: boolean }
export type OrbGuess = { item: number; guess: string }
export type OrbVerdict = 'right' | 'wrong' | 'repeat' | 'over'

/** What a phone sees of a puzzle. The answers come only once the round is over. */
export type OrbView = Pick<OrbPuzzle, 'color' | 'title' | 'note' | 'kind'> & {
  goals: number[]
  clues: string[]
  options: string[]
  total: number
}
export type OrbStanding = { id: string; name: string; orbs: number[]; total: number; found: number; done: boolean }
export type OrbState = {
  now: number
  sets: string[]
  set: number
  puzzle: OrbView | null
  mine: { found: { item: number; answer: string }[]; misses: OrbRun['misses']; orbs: number; done: boolean } | null
  answers: { clue: string; answer: string; by: string[] }[] | null
  standings: OrbStanding[]
}

export const EMPTY_RUN: OrbRun = { found: [], misses: [], quit: false }

/** Returns the answers needed for each orb. */
export const orbGoals = (p: OrbPuzzle): number[] => p.goals ?? GOALS

/** Counts the orbs a run has earned. Orbs earned before the hearts ran out stay. */
export const orbsOf = (p: OrbPuzzle, run: OrbRun): number => orbGoals(p).filter((g) => run.found.length >= g).length

/** Tells whether a run can still change: not once all is found, the hearts are gone or the player gave up. */
export const runOver = (p: OrbPuzzle, run: OrbRun): boolean =>
  run.quit || run.found.length >= p.items.length || (p.kind !== 'list' && run.misses.length >= ORB_HEARTS)

/** Reduces an answer to plain letters and digits, without accents, spaces, punctuation or a leading "the". */
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/^\s*the\s+/, '')
    .replace(/[^a-z0-9]/g, '')

/** Tells whether typed text is an item's answer, letting 1 typo pass from 5 letters and 2 from 9. */
function fits(item: OrbPuzzle['items'][number], guess: string, typos: boolean): boolean {
  const g = plain(guess)
  return [item.answer, ...(item.alts ?? [])].map(plain).some((a) => {
    const cap = !typos || a.length < 5 ? 0 : a.length < 9 ? 1 : 2
    return g === a || (cap > 0 && editDistance(g, a, cap, true) <= cap)
  })
}

/**
 * Judges 1 guess and returns the verdict with the updated run. A guess already made is free, so a double tap or a
 * resent request never costs a second heart.
 */
export function judgeOrb(p: OrbPuzzle, run: OrbRun, { item, guess }: OrbGuess): { verdict: OrbVerdict; run: OrbRun } {
  if (runOver(p, run)) return { verdict: 'over', run }
  if (p.kind === 'list') {
    const exact = p.items.findIndex((it) => fits(it, guess, false))
    const i = exact >= 0 ? exact : p.items.findIndex((it) => fits(it, guess, true))
    if (i < 0) return { verdict: 'wrong', run }
    return run.found.includes(i)
      ? { verdict: 'repeat', run }
      : { verdict: 'right', run: { ...run, found: [...run.found, i] } }
  }
  const it = p.items[item]
  if (!it || run.found.includes(item)) return { verdict: 'repeat', run }
  if (p.kind === 'type' ? fits(it, guess, true) : it.answer === guess)
    return { verdict: 'right', run: { ...run, found: [...run.found, item] } }
  if (run.misses.some((m) => m.item === item && plain(m.guess) === plain(guess))) return { verdict: 'repeat', run }
  return { verdict: 'wrong', run: { ...run, misses: [...run.misses, { item, guess }] } }
}

/** Builds what a phone may see while the round is on. Choices are in alphabetical order, so they give nothing away. */
export function orbView(p: OrbPuzzle): OrbView {
  const { color, title, note, kind, items } = p
  const pick = kind === 'match' || kind === 'sort'
  return {
    color,
    title,
    note,
    kind,
    goals: orbGoals(p),
    clues: kind === 'list' ? [] : items.map((i) => i.clue ?? ''),
    options: pick
      ? [...new Set(items.map((i) => i.answer))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      : [],
    total: items.length,
  }
}

/** Ranks players by orbs, then by answers found. */
export const rankOrbs = (rows: OrbStanding[]): OrbStanding[] =>
  [...rows].sort((a, b) => b.total - a.total || b.found - a.found || a.name.localeCompare(b.name))
