/*
 * Daily Riddle schedule and local progress. The bank is sorted by difficulty and cut into 7 equal weekday pools,
 * so Monday draws from the easiest seventh and Sunday from the hardest. Each pool is shuffled once with a fixed
 * seed, and week n of the schedule takes item n of every pool, so a riddle repeats only after a full cycle.
 * Progress (hints shown, answer shown, solved) lives in localStorage under `riddle:v1:<id>`, which state sync mirrors.
 */
import bank from '@/data/riddles.json'
import { shiftDay, validDay } from '@/lib/daily'

export type Riddle = {
  id: string
  title: string
  category: string
  tags: string[]
  setup: string
  hints: string[]
  answer: string
  explanation: string
  difficulty: number
  img?: string
  answer_img?: string
}

export type RiddleProgress = { hints: number; answer: boolean; solved: boolean }

export const RIDDLES = bank as Riddle[]
/** First Monday of the schedule. */
export const RIDDLE_EPOCH = '2026-11-02'
export const PROGRESS_KEY = 'riddle:v1:'
/** Window event fired when this tab saves progress. */
export const PROGRESS_SAVED = 'riddle-progress'
const EMPTY: RiddleProgress = { hints: 0, answer: false, solved: false }

/**
 * Hashes a string to an unsigned 32-bit number (FNV-1a), the fixed seed for the schedule order.
 */
function hash(s: string): number {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

/** Weekday pools, Monday first: the bank by difficulty in 7 slices, each in a fixed shuffled order. */
const POOLS = (() => {
  const sorted = [...RIDDLES].sort((a, b) => a.difficulty - b.difficulty || hash(a.id) - hash(b.id))
  const size = Math.ceil(sorted.length / 7)
  return Array.from({ length: 7 }, (_, i) =>
    sorted.slice(i * size, (i + 1) * size).sort((a, b) => hash(`${a.id}#pool`) - hash(`${b.id}#pool`)),
  )
})()

/**
 * Counts whole days from the epoch to a YYYY-MM-DD day.
 */
function dayIndex(day: string): number {
  return Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${RIDDLE_EPOCH}T12:00:00Z`)) / 86400000)
}

/**
 * Returns the riddle scheduled for a Pacific day, or null before the epoch or for a malformed day.
 */
export function riddleFor(day: string): Riddle | null {
  if (!validDay(day)) return null
  const n = dayIndex(day)
  if (n < 0) return null
  const pool = POOLS[n % 7]!
  return pool[Math.floor(n / 7) % pool.length] ?? null
}

/**
 * Lists every scheduled day from today back to the epoch, newest first, with its riddle.
 */
export function riddleDays(today: string): { day: string; riddle: Riddle }[] {
  const out: { day: string; riddle: Riddle }[] = []
  for (let d = today; dayIndex(d) >= 0; d = shiftDay(d, -1)) {
    const riddle = riddleFor(d)
    if (riddle) out.push({ day: d, riddle })
  }
  return out
}

/**
 * Reads this browser's progress on a riddle.
 */
export function loadProgress(id: string): RiddleProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY + id)
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<RiddleProgress>) } : EMPTY
  } catch {
    return EMPTY
  }
}

/**
 * Saves this browser's progress on a riddle.
 */
export function saveProgress(id: string, p: RiddleProgress) {
  try {
    localStorage.setItem(PROGRESS_KEY + id, JSON.stringify(p))
  } catch {}
  window.dispatchEvent(new Event(PROGRESS_SAVED))
}

/**
 * Tells whether a riddle is a matchstick or move-one-line puzzle, whose pictures show at full width.
 */
export function isMatchstick(r: Riddle): boolean {
  return r.category === 'matchstick' || r.tags.includes('matchstick')
}
