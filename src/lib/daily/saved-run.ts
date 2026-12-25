'use client'

/**
 * Opens a day the player already finished on its saved result. Each game keeps its run in this browser, so a day
 * finished under the same name on another device would otherwise show a fresh board. Before a game mounts, the
 * player's saved result for the day is fetched and, unless this browser already holds a finished run, the run is
 * rebuilt from the saved moves and stored where the game restores it from. The check runs again each time the player
 * returns to an open page and every 15 seconds while it is open, so a day finished on a phone meanwhile shows on the
 * computer without a reload. A run another device is still playing arrives through the state mirror, and the page
 * reloads it the same way.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { siteDay } from '@/lib/daily'
import { artifactRunDone, artifactScore, restoreArtifactRun, type Artifact } from '@/lib/artifact-scoring'
import { FIVEFOLD_TRIES } from '@/lib/daily/fivefold'
import { famousRounds } from '@/lib/famous'
import { WONDERHOPS_MODES, WONDERHOPS_ROUNDS, type WonderhopsMode } from '@/lib/wonderhops'
import {
  getPlayer,
  isPracticeResult,
  onLiveRefresh,
  PLAYER_CHANGED,
  RESULT_KEPT,
  type GameId,
  type Stats,
} from '@/lib/results'
import { STATE_PULLED } from '@/lib/stateSync'

/** The games that play inside the shared daily shell. Spelling Bee and the crossword rooms have their own pages. */
export type DailyGameId = Exclude<GameId, 'bee' | 'crossword' | 'orbs'>
export type SavedResult = { score: number; stats: Stats; moves: unknown }

const PREFIX: Record<DailyGameId, string> = {
  fivefold: 'fivefold:nyt-v2',
  krillion: 'krillion:v3',
  noillirk: 'noillirk:v1',
  connections: 'connections:v2',
  mini: 'mini:v3',
  anthropeum: 'anthropeum:v2',
  kabloom: 'kabloom:v1',
  famous: 'famous:v1',
  fermi: 'fermi:v1',
  worldle: 'worldle:v1',
  travle: 'travle:v1',
  maptap: 'maptap:v1',
  'daily-roll': 'daily-roll:v1',
  perceptle: 'perceptle:v1',
  wonderhops: 'wonderhops:v1',
  poople: 'poople:v1',
  contexto: 'contexto:v1',
  statlas: 'statlas:v1',
  'world-warp': 'world-warp:v1',
  pyralinks: 'pyralinks:v1',
  headcount: 'headcount:v1',
  chainle: 'chainle:v1',
}

/**
 * Names the browser storage entry that holds a game's run for a day. The id is the part of the puzzle the run
 * belongs to: Wordle's answer, a Connections slug, or the puzzle date.
 */
export function runKey(game: DailyGameId, day: string, id: string): string {
  return `${PREFIX[game]}:${day}:${id}`
}

/** Browser storage shape for Wonderhops, preserving legacy single-run saves and all 4 daily directions. */
export type SavedWonderhopsStorage = {
  mode?: WonderhopsMode
  answers?: string[]
  seconds?: number
  firstMode?: WonderhopsMode
  runs?: Partial<Record<WonderhopsMode, { answers: string[]; seconds: number }>>
}

/** Checks whether a Wonderhops storage payload holds at least one completed 7-hop direction. */
export function wonderhopsRunDone(v: SavedWonderhopsStorage | null | undefined): boolean {
  if (!v || typeof v !== 'object') return false
  if (Array.isArray(v.answers) && v.answers.length === WONDERHOPS_ROUNDS) return true
  if (!v.runs || typeof v.runs !== 'object') return false
  return WONDERHOPS_MODES.some((m) => {
    const entry = v.runs?.[m]
    return Array.isArray(entry?.answers) && entry.answers.length === WONDERHOPS_ROUNDS
  })
}

/** Merges a ranked Wonderhops result into local storage without discarding other completed directions. */
export function mergeWonderhopsSavedRun(
  existing: SavedWonderhopsStorage | null | undefined,
  { moves, stats }: SavedResult,
): SavedWonderhopsStorage {
  const m = moves && typeof moves === 'object' ? (moves as { mode?: WonderhopsMode; answers?: string[] }) : null
  const sec = typeof stats.seconds === 'number' ? stats.seconds : 0
  const baseRuns = existing?.runs && typeof existing.runs === 'object' ? { ...existing.runs } : {}
  if (
    existing?.mode &&
    WONDERHOPS_MODES.includes(existing.mode) &&
    Array.isArray(existing.answers) &&
    existing.answers.length === WONDERHOPS_ROUNDS &&
    !baseRuns[existing.mode]
  ) {
    baseRuns[existing.mode] = {
      answers: existing.answers,
      seconds: typeof existing.seconds === 'number' ? existing.seconds : 0,
    }
  }
  const rankedMode = m?.mode && WONDERHOPS_MODES.includes(m.mode) ? m.mode : undefined
  if (rankedMode && Array.isArray(m?.answers) && m.answers.length === WONDERHOPS_ROUNDS) {
    baseRuns[rankedMode] = { answers: m.answers, seconds: sec }
  }
  const keepMode =
    rankedMode ??
    (existing?.firstMode && WONDERHOPS_MODES.includes(existing.firstMode) ? existing.firstMode : undefined)
  const keepAnswers =
    (Array.isArray(m?.answers) && m.answers.length === WONDERHOPS_ROUNDS ? m.answers : undefined) ??
    (keepMode ? baseRuns[keepMode]?.answers : undefined) ??
    existing?.answers
  return {
    ...(keepMode ? { firstMode: keepMode, mode: keepMode } : {}),
    ...(keepAnswers ? { answers: keepAnswers } : {}),
    seconds: sec,
    runs: baseRuns,
  }
}
/** A game's stored run: the entry that shows it is finished, the finished test, and the entries a saved result fills. */
type Local = { key: string; done: (v: never) => boolean; fill: (s: SavedResult) => Record<string, unknown> }

/**
 * Describes each game's stored run for a day's puzzle, in the shape its player component restores.
 */
const LOCAL: { [G in DailyGameId]: (day: string, puzzle: never) => Local } = {
  kabloom: (day) => {
    const key = runKey('kabloom', day, day)
    return {
      key,
      done: (v: { over?: boolean } | null) => !!v?.over,
      fill: ({ moves }) => ({ [key]: { moves, start: null, over: true } }),
    }
  },
  famous: (day) => {
    const key = runKey('famous', day, day)
    return {
      key,
      done: (v: unknown) => Array.isArray(v) && v.length === famousRounds(day),
      fill: ({ moves }) => ({ [key]: moves }),
    }
  },
  fermi: (day) => {
    const key = runKey('fermi', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length === 3, fill: ({ moves }) => ({ [key]: moves }) }
  },
  // A stored Worldle or Travle run is its guess list. Only a finished one is synced back, so any list is a done run.
  worldle: (day) => {
    const key = runKey('worldle', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length > 0, fill: ({ moves }) => ({ [key]: moves }) }
  },
  travle: (day) => {
    const key = runKey('travle', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length > 0, fill: ({ moves }) => ({ [key]: moves }) }
  },
  maptap: (day) => {
    const key = runKey('maptap', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length === 5, fill: ({ moves }) => ({ [key]: moves }) }
  },
  'daily-roll': (day) => {
    const key = runKey('daily-roll', day, day)
    return {
      key,
      done: (v: { over?: boolean } | null) => !!v?.over,
      fill: ({ moves }) => ({ [key]: { moves, startedAt: null, lastMoveAt: null, over: true } }),
    }
  },
  perceptle: (day) => {
    const key = runKey('perceptle', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length === 5, fill: ({ moves }) => ({ [key]: moves }) }
  },
  wonderhops: (day) => {
    const key = runKey('wonderhops', day, day)
    return {
      key,
      done: (v: SavedWonderhopsStorage | null) => wonderhopsRunDone(v),
      fill: (saved) => {
        let existing: SavedWonderhopsStorage | null = null
        try {
          if (typeof localStorage !== 'undefined') {
            existing = JSON.parse(localStorage.getItem(key) ?? 'null') as SavedWonderhopsStorage | null
          }
        } catch {}
        return { [key]: mergeWonderhopsSavedRun(existing, saved) }
      },
    }
  },
  poople: (day) => {
    const key = runKey('poople', day, day)
    return {
      key,
      done: (v: unknown) => Array.isArray(v) && v.at(-1) === 'poop',
      fill: ({ moves }) => ({ [key]: moves }),
    }
  },
  // A stored Contexto run is its resolved guesses, finished once the answer (rank 0) is among them or it was given up.
  contexto: (day) => {
    const key = runKey('contexto', day, day)
    return {
      key,
      done: (v: { guesses?: { distance?: number }[]; gaveUp?: boolean } | null) =>
        Boolean(v?.gaveUp) || Boolean(v?.guesses?.some((g) => g.distance === 0)),
      fill: ({ moves }) => ({ [key]: moves }),
    }
  },
  'world-warp': (day) => {
    const key = runKey('world-warp', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length === 5, fill: ({ moves }) => ({ [key]: moves }) }
  },
  statlas: (day) => {
    const key = runKey('statlas', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length === 5, fill: ({ moves }) => ({ [key]: moves }) }
  },
  pyralinks: (day) => {
    const key = runKey('pyralinks', day, day)
    return {
      key,
      done: (v: unknown) => Boolean(v && typeof v === 'object' && (v as { over?: boolean }).over),
      fill: ({ moves, stats }) => ({
        [key]: {
          moves,
          over: true,
          ...(stats.hard ? { expert: true } : {}),
          ...(typeof stats.mistakes === 'number' ? { guesses: stats.mistakes } : {}),
          ...(typeof stats.seconds === 'number' ? { seconds: stats.seconds } : {}),
        },
      }),
    }
  },
  headcount: (day) => {
    const key = runKey('headcount', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length === 5, fill: ({ moves }) => ({ [key]: moves }) }
  },
  chainle: (day) => {
    const key = runKey('chainle', day, day)
    return { key, done: (v: unknown) => Array.isArray(v) && v.length === 5, fill: ({ moves }) => ({ [key]: moves }) }
  },
  fivefold: (day, { answer }: { answer: string }) => {
    const key = runKey('fivefold', day, answer)
    return {
      key,
      done: (v: { guesses?: string[] } | null) =>
        v?.guesses?.at(-1) === answer || (v?.guesses?.length ?? 0) >= FIVEFOLD_TRIES,
      fill: (s) => ({ [key]: { guesses: s.moves, hard: !!s.stats.hard } }),
    }
  },
  noillirk: (day: string) => {
    const key = runKey('noillirk', day, day)
    return {
      key,
      done: (v: { phase?: string } | null) => v?.phase === 'done',
      fill: ({ moves }: SavedResult) => {
        const envelope =
          !Array.isArray(moves) && moves && typeof moves === 'object'
            ? (moves as { answers?: unknown; boardVersion?: unknown; matcherVersion?: unknown })
            : null
        const answers = Array.isArray(moves) ? moves : (envelope?.answers ?? [])
        const boardVersion = typeof envelope?.boardVersion === 'string' ? envelope.boardVersion : undefined
        const matcherVersion = envelope?.matcherVersion === 2 ? 2 : undefined
        return {
          [key]: {
            answers,
            phase: 'done',
            roundIndex: 9,
            savedScore: true,
            ...(boardVersion ? { boardVersion } : {}),
            ...(matcherVersion ? { matcherVersion } : {}),
          },
        }
      },
    }
  },
  krillion: (day, { date }: { date: string }) => {
    const key = runKey('krillion', day, date)
    return {
      key,
      done: (v: { phase?: string } | null) => v?.phase === 'done',
      fill: (s) => ({ [key]: { phase: 'done', index: 6, endsAt: null, draft: '', outcomes: s.moves } }),
    }
  },
  connections: (day, { slug }: { slug: string }) => {
    const key = runKey('connections', day, slug)
    return {
      key: `${key}:time`,
      done: (v: { done?: boolean } | null) => !!v?.done,
      fill: (s) => ({ [key]: s.moves, [`${key}:time`]: { ms: (s.stats.seconds ?? 0) * 1000, done: true } }),
    }
  },
  mini: (day, { date }: { date: string }) => {
    const key = runKey('mini', day, date)
    return {
      key,
      // A result of 0 is a grid finished with Check or Reveal: complete, assisted and untimed.
      done: (v: { firstSolveSeconds?: number | null; complete?: boolean } | null) =>
        !!v?.complete || typeof v?.firstSolveSeconds === 'number',
      fill: (s) => ({
        [key]: {
          entries: s.moves,
          elapsedMs: (s.score || s.stats.seconds || 0) * 1000,
          activeSince: null,
          started: true,
          complete: true,
          assisted: s.score === 0,
          firstSolveSeconds: s.score === 0 ? null : s.score,
          pencil: [],
          confirmed: [],
          v: 2,
        },
      }),
    }
  },
  anthropeum: (day, { date, artifacts }: { date: string; artifacts: Artifact[] }) => {
    const key = runKey('anthropeum', day, date)
    return {
      key,
      done: (v: unknown) => artifactRunDone(restoreArtifactRun(v, artifacts.length), artifacts.length),
      fill: (s) => ({
        [key]: {
          round: artifacts.length,
          guesses: (s.moves as { lat: number; lon: number; year: number }[]).map(({ year, ...pin }, i) => ({
            pin,
            year,
            total: artifactScore(artifacts[i]!, pin, year).total,
          })),
        },
      }),
    }
  },
}

/**
 * Follows the player's board and name as 1 string, empty when no name is set.
 */
function subscribePlayer(cb: () => void) {
  window.addEventListener(PLAYER_CHANGED, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(PLAYER_CHANGED, cb)
    window.removeEventListener('storage', cb)
  }
}

/**
 * Holds a game back until the player's saved result for the day has been checked. `ready` turns true once the
 * browser's run is settled, which takes 1 request, or no time without a name or on a practice day. `played` carries
 * a saved result that has no moves to rebuild from (saved before moves were kept), for the page to show in place
 * of a fresh board. `rev` rises when a later check fills in a run finished elsewhere, when the board kept another
 * device's finished game over this one's, or when another device's newer run was mirrored here, for the page to
 * remount the game.
 */
export function useSavedRun(
  game: DailyGameId,
  day: string,
  puzzle: unknown,
): { ready: boolean; rev: number; played?: SavedResult } {
  const who = useSyncExternalStore(
    subscribePlayer,
    () => {
      const p = getPlayer()
      return p ? `${p.group}\n${p.name}` : ''
    },
    () => '',
  )
  const key = `${game}:${day}:${who}`
  // A failed lookup resolves to undefined, apart from null for a day with no saved result.
  const request = useRef<{ key: string; saved: Promise<SavedResult | null | undefined> }>(undefined)
  // The run this hook filled in, which counts as finished even after the leaving game rewrote its own entry.
  const filled = useRef('')
  // The key whose first check has finished. Only checks after that one are returns that may leave the page as it is:
  // a return while the first check is still out (a tab opened in the background, then switched to) must still settle.
  const checked = useRef('')
  const [settled, setSettled] = useState<{ key: string; rev: number; played?: SavedResult }>()
  // Counts the player's returns to the open page. Each one checks again for a run finished on another device.
  const [seen, setSeen] = useState(0)
  // Counts the results this device sent that lost to an earlier finished game, which then replaces the run here.
  const [kept, setKept] = useState(0)
  const replaced = useRef(0)
  // Counts the newer copies of this day's run that the state mirror wrote here.
  const [pulled, setPulled] = useState(0)
  useEffect(() => {
    const onKept = (e: Event) => {
      const d = (e as CustomEvent<{ game: GameId; day: string }>).detail
      if (d.game === game && d.day === day) setKept((n) => n + 1)
    }
    const onPulled = (e: Event) => {
      if ((e as CustomEvent<string[]>).detail.some((k) => k.startsWith(`${PREFIX[game]}:${day}:`)))
        setPulled((n) => n + 1)
    }
    window.addEventListener(RESULT_KEPT, onKept)
    window.addEventListener(STATE_PULLED, onPulled)
    return () => {
      window.removeEventListener(RESULT_KEPT, onKept)
      window.removeEventListener(STATE_PULLED, onPulled)
    }
  }, [game, day])
  const skip = !who || day > siteDay() || isPracticeResult(game, day)
  useEffect(() => {
    if (skip) return
    // A return fires several events at once (visible, focus, pageshow), which count as 1.
    let last = 0
    return onLiveRefresh(() => {
      if (Date.now() - last < 2000) return
      last = Date.now()
      setSeen((n) => n + 1)
    })
  }, [skip])
  useEffect(() => {
    if (skip) return
    // Reports whether this browser already holds the day's finished run.
    const done = () => {
      if (filled.current === key) return true
      try {
        const local = LOCAL[game](day, puzzle as never)
        return local.done(JSON.parse(localStorage.getItem(local.key) ?? 'null') as never)
      } catch {
        return false
      }
    }
    // The board kept another finished game, so this browser's own run no longer counts as the day's.
    const force = kept !== replaced.current
    // A run this browser already finished has nothing to gain from a later check.
    if (checked.current === key && puzzle && done() && !force) return
    // The request starts with the puzzle's own, so the 2 overlap and the game waits for the slower one.
    const asked = `${key}:${seen}:${kept}`
    if (request.current?.key !== asked) {
      const [group, name] = who.split('\n')
      request.current = {
        key: asked,
        saved: fetch('/api/results/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({ group, name, game, day }),
        })
          .then((r) => (r.ok ? (r.json() as Promise<{ result: SavedResult | null }>) : undefined))
          .then((d) => d && (d.result ?? null))
          .catch(() => undefined),
      }
    }
    if (!puzzle) return
    let live = true
    void request.current.saved.then((saved) => {
      if (!live) return
      // A later check that fails or finds nothing new leaves the page as it is.
      if (checked.current === key && (!saved || (done() && !force))) return
      checked.current = key
      replaced.current = kept
      try {
        if (!saved || (done() && !force)) return setSettled({ key, rev: seen })
        if (saved.moves == null) return setSettled({ key, rev: seen, played: saved })
        const local = LOCAL[game](day, puzzle as never)
        for (const [k, v] of Object.entries(local.fill(saved))) localStorage.setItem(k, JSON.stringify(v))
        filled.current = key
        setSettled({ key, rev: seen + kept })
      } catch {
        // Without storage or with moves that no longer fit the puzzle, the saved score still shows.
        setSettled({ key, rev: seen, ...(saved ? { played: saved } : {}) })
      }
    })
    return () => {
      live = false
    }
  }, [skip, key, who, game, day, puzzle, seen, kept])
  if (skip) return { ready: true, rev: pulled }
  return settled?.key === key
    ? { ready: true, rev: settled.rev + pulled, ...(settled.played ? { played: settled.played } : {}) }
    : { ready: false, rev: 0 }
}
