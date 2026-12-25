/**
 * Recomputes every daily game's result on the server from the moves the browser sends, using the same rules the
 * game plays by, so the stored score never comes from the browser. Each game names the shape of its moves and a
 * check that replays them against that day's puzzle. The registry is typed by GameId, so a new daily game cannot
 * build without one. The results API keeps checked moves apart from the scores it serves, so boards never reveal answers.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { GameId, Stats } from '@/lib/results'
import { dailyPuzzle } from '@/lib/daily/server'
import { replayFivefold } from '@/lib/daily/fivefold'
import { judgeAnswer } from '@/lib/daily/krillion'
import { BEE_MAX_ENTRY_LENGTH, score as beeScore } from '@/lib/spelling-bee'
import { findMatchingGroup, guessKey, wordKey, type ConnectionsPuzzle } from '@/lib/connections'
import { artifactScore, type Artifact } from '@/lib/artifact-scoring'
import { headcountOutcome, roomPoints } from '../headcount'
import { chainleOutcome } from '../chainle-score'
import { KABLOOM_MAX_ROUNDS, replayKabloom } from '../kabloom'
import { FAMOUS_MAX_ROUNDS, FAMOUS_ROUNDS, replayFamous } from '../famous'
import { FERMI_ROUNDS, fermiMove, replayFermi } from '../fermi'
import {
  WORLDLE_EMBLEM_MAX_GUESSES,
  WORLDLE_FLAG_MAX_GUESSES,
  WORLDLE_GDP_NUMBER_MAX_GUESSES,
  WORLDLE_LANDMARK_MAX_GUESSES,
  WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES,
  WORLDLE_MAX_GUESSES,
  WORLDLE_CAPITAL_NAME_MAX_GUESSES,
  replayWorldle,
  replayWorldleBonus,
} from '../worldle'
import { replayTravle } from '../travle'
import { MAPTAP_MAX, MAPTAP_ROUNDS, replayMapTap } from '../maptap'
import { replayDailyRoll } from '../daily-roll'
import { CONTEXTO_MAX_GUESSES, normalizeContextoGuess, replayContexto } from '../contexto'
import { PLAIN_MAX_POINTS, PLAIN_ROUNDS, replayPlain } from '../plain'
import { NOILLIRK_MAX_POINTS, NOILLIRK_ROUNDS, replayNoillirk } from '../noillirk'
import { PERCEPTLE_EVENTS, replayPerceptle } from '../perceptle'
import { WONDERHOPS_MAX_SCORE, replayWonderhops, WONDERHOPS_MODES, WONDERHOPS_ROUNDS } from '../wonderhops'
import { replayPoople } from '../poople'
import { STATLAS_MAX_SCORE, STATLAS_ROUNDS, replayStatlas } from '../statlas'
import { WORLD_WARP_CHOICES, WORLD_WARP_ROUNDS, replayWorldWarp } from '../world-warp'
import { replayPyralinks } from '../pyralinks'
import { kabloomForDay } from './kabloom'
import { famousForDay } from './famous'
import { fermiForDay } from './fermi'
import { worldleForDay } from './worldle'
import { travleForDay } from './travle'
import { maptapForDay, maptapWithFloors } from './maptap'
import { dailyRollForDay } from './daily-roll'
import { contextoForDay, lookupContextoWords } from './contexto'
import { plainForDay } from './plain'
import { noillirkForDay } from './noillirk'
import { perceptleForDay } from './perceptle'
import { wonderhopsForDay } from './wonderhops'
import { poopleForDay } from './poople'
import { statlasForDay } from './statlas'
import { worldWarpForDay } from './world-warp'
import { pyralinksForDay } from './pyralinks'
import { headcountForDay } from './headcount'
import { chainleJudge } from './chainle'
import { publisherOrbsForDay } from './publisher-orbs'
import { publisherOrbsPlayable } from './publisher-orbs-play'
import {
  ORB_COLORS,
  ORBS_WIN,
  orbsDayCounts,
  orbsOrbCount,
  PUBLISHER_ORBS_RANKED_FROM,
  replayOrbs,
  type OrbsRun,
} from '../publisher-orbs'
import { miniGridMatches, type MiniPuzzle } from '@/lib/mini'
import { solvedCrossword } from '@/lib/puzzle-rooms/server'
import { validRoomId } from '@/lib/puzzle-rooms/types'

/** A recomputed result: the score to store and the stats it replaces, or the reason the moves are not a valid game. */
type Replayed = { score: number; stats: Stats } | string
/** The sent stats a check may read: the hard-mode claim, solve time, and guess/mistake count, which moves alone omit. */
type Sent = {
  hard?: boolean | undefined
  seconds?: number | undefined
  solved?: boolean | undefined
  mistakes?: number | undefined
}
type Verifier = { moves: z.ZodType; check: (day: string, moves: never, sent: Sent) => Promise<Replayed> }

/**
 * Pairs a moves schema with its check, so each check receives its moves already typed.
 */
function verifier<T>(moves: z.ZodType<T>, check: (day: string, moves: T, sent: Sent) => Promise<Replayed>): Verifier {
  return { moves, check: check as Verifier['check'] }
}

let words: Promise<Set<string>> | null = null

/**
 * Solve times cannot be replayed, so these floors only turn away times no person can reach, such as a posted 0:00.
 * They sit well under record pace: about 4 seconds for a 5x5 Mini and 4 seconds for a 4-guess Connections.
 */
const MIN_CELL_SECONDS = 0.15,
  MIN_GUESS_SECONDS = 1

export const VERIFIERS: Record<GameId, Verifier> = {
  // Wordle replays each guess for its marks, word list and hard-mode rule, scoring 7 minus guesses (0 for a loss).
  fivefold: verifier(
    z
      .array(z.string().regex(/^[a-z]{5}$/))
      .min(1)
      .max(6),
    async (day, guesses, stats) => {
      words ??= readFile(path.join(process.cwd(), 'public/fivefold/words.json'), 'utf8')
        .then((t) => new Set(JSON.parse(t) as string[]))
        .catch((e) => {
          words = null
          throw e
        })
      const [{ puzzle }, list] = await Promise.all([dailyPuzzle('fivefold', day), words])
      const r = replayFivefold(guesses, (puzzle as { answer: string }).answer, (w) => list.has(w), !!stats.hard)
      return 'error' in r ? r.error : { score: r.score, stats: { n: r.n, solved: r.solved } }
    },
  ),
  // Spelling Bee sums the points of each distinct found word, every one of which must be on the day's answer list.
  bee: verifier(
    z
      .array(
        z
          .string()
          .min(4)
          .max(BEE_MAX_ENTRY_LENGTH)
          .regex(/^[a-z]+$/),
      )
      .min(1)
      .max(500),
    async (day, found) => {
      const pz = (await dailyPuzzle('bee', day)).puzzle as { id: string; answers: string[]; max: number }
      const answers = new Set(pz.answers),
        uniq = [...new Set(found)]
      const bad = uniq.find((w) => !answers.has(w))
      if (bad) return `"${bad}" is not an answer today`
      const pts = uniq.reduce((t, w) => t + beeScore(w), 0)
      return { score: pts, stats: { n: uniq.length, max: pz.max, solved: pts === pz.max, puzzleId: pz.id } }
    },
  ),
  // Connections replays the guesses in order until all 4 groups are found, 4 mistakes are made or the player gives
  // up. The solve time cannot be replayed, so it is kept as sent unless it is impossibly fast.
  connections: verifier(
    z.object({ guesses: z.array(z.array(z.string().max(60)).length(4)).max(7), gaveUp: z.boolean() }),
    async (day, { guesses, gaveUp }, stats) => {
      const pz = (await dailyPuzzle('connections', day)).puzzle as ConnectionsPuzzle
      const available = new Set(pz.groups.flatMap((group) => group.words.map(wordKey)))
      const found = new Set<ConnectionsPuzzle['groups'][number]>(),
        seen = new Set<string>()
      let mistakes = 0
      for (const g of guesses) {
        if (found.size === 4 || mistakes >= 4) return 'Guesses continue after the game ended'
        const keys = g.map(wordKey)
        if (new Set(keys).size !== 4 || keys.some((word) => !available.has(word)))
          return 'A guess must use four distinct unsolved tiles'
        const key = guessKey(g)
        if (seen.has(key)) return 'A guess is repeated'
        seen.add(key)
        const group = findMatchingGroup(pz.groups, g)
        if (group) {
          found.add(group)
          for (const word of keys) available.delete(word)
        } else mistakes++
      }
      if (found.size < 4 && mistakes < 4 && !gaveUp) return 'The game is not finished'
      if (found.size === 4 && stats.seconds !== undefined && stats.seconds < guesses.length * MIN_GUESS_SECONDS) {
        return 'That solve time is too fast to count'
      }
      return { score: found.size, stats: { n: found.size, mistakes, solved: found.size === 4, puzzleId: pz.id } }
    },
  ),
  // The Mini's grid must match the solution. Its time cannot be replayed, so the sent unassisted time is the score.
  // A grid finished with Check or Reveal (sent as not solved) is complete but unranked, stored as 0.
  mini: verifier(z.array(z.string().max(40)), async (day, entries, stats) => {
    const pz = (await dailyPuzzle('mini', day)).puzzle as MiniPuzzle
    if (!miniGridMatches(pz, entries)) return 'The grid is not solved'
    if (stats.solved === false) return { score: 0, stats: { solved: false } }
    if (stats.seconds === undefined) return 'Mini needs a completed solve time'
    if (stats.seconds < pz.cells.filter(Boolean).length * MIN_CELL_SECONDS)
      return 'That solve time is too fast to count'
    return { score: stats.seconds, stats: { solved: true } }
  }),
  // Anthropeum rescores every pin and period with the original formulas against the day's 10 artifacts.
  anthropeum: verifier(
    z.array(z.object({ lat: z.number().min(-90).max(90), lon: z.number(), year: z.number() })).max(10),
    async (day, pins) => {
      const { artifacts } = (await dailyPuzzle('anthropeum', day)).puzzle as { artifacts: Artifact[] }
      if (pins.length !== artifacts.length) return 'The game is not finished'
      const pts = pins.reduce((t, p, i) => t + artifactScore(artifacts[i]!, p, p.year).total, 0)
      return { score: pts, stats: { n: pins.length, solved: true, max: 100000 } }
    },
  ),
  // The crossword is solved in a shared room, so the room is the proof: it must hold the day's full-size puzzle,
  // be solved, and have the sender's seat in it. Every player in the room earns the same solve.
  crossword: verifier(
    z.object({ room: z.string().refine(validRoomId), seat: z.uuid() }),
    async (day, { room, seat }) => {
      const words = await solvedCrossword(room, seat, day)
      // The score is the shared solve, and `n` is the number of words this player filled in.
      return words === null
        ? 'This room has not solved that day’s full-size crossword'
        : { score: 1, stats: { n: words, solved: true } }
    },
  ),
  // Kabloom replays each round's answer against the edition, the 1-use rule and the answer clock. A null is a round
  // missed on a metres day.
  kabloom: verifier(
    z
      .array(z.object({ id: z.string().min(1).max(120).nullable(), ms: z.number().int().min(0) }))
      .max(KABLOOM_MAX_ROUNDS),
    async (day, moves) => replayKabloom(await kabloomForDay(day), moves),
  ),
  headcount: verifier(z.array(z.array(z.number()).min(1).max(4)).length(5), async (day, moves) => {
    const party = await headcountForDay(day)
    const scores: number[] = []
    for (const [i, guess] of moves.entries()) {
      const points = roomPoints(party.questions[i]!, guess, party.number)
      if (points === null) return 'Invalid Headcount guess'
      scores.push(points)
    }
    return headcountOutcome(scores, false) ?? 'Incomplete Headcount party'
  }),
  chainle: verifier(z.array(z.string().trim().min(1).max(64)).length(5), async (day, moves) => {
    return chainleOutcome(await chainleJudge(day, moves), false) ?? 'Invalid Chainle guess'
  }),
  famous: verifier(
    z.array(z.string().min(1).max(120)).min(FAMOUS_ROUNDS).max(FAMOUS_MAX_ROUNDS),
    async (day, picks) => {
      const sheet = await famousForDay(day)
      const rounds = sheet.chain.length - 1
      const score = replayFamous(sheet, picks)
      return typeof score === 'string'
        ? score
        : {
            score,
            stats: {
              n: score,
              max: rounds,
              solved: score === rounds,
              sourceDate: sheet.date,
              puzzleId: String(sheet.editionId),
            },
          }
    },
  ),
  // Orbs replays each round's attempts against the publisher's edition of the day: its answers, lives and orb
  // thresholds. A day counts once won at 6 orbs or once every round's orbs are final, and a later send from the same
  // day may raise the score. Days before the publisher's editions ranked were scored on the sfjc.dev bank and take no
  // new result.
  orbs: verifier(
    z.record(z.enum(ORB_COLORS), z.array(z.array(z.string().max(1000)).max(3)).max(400)),
    async (day, moves) => {
      if (day < PUBLISHER_ORBS_RANKED_FROM)
        return 'Orbs ranks the publisher’s editions from ' + PUBLISHER_ORBS_RANKED_FROM
      const playable = publisherOrbsPlayable((await publisherOrbsForDay(day)).edition.puzzles, day)
      const runs = {} as Record<(typeof ORB_COLORS)[number], OrbsRun>
      for (const color of ORB_COLORS) {
        const run = replayOrbs(playable[color], moves[color] ?? [])
        if (!run) return 'Invalid Orbs run'
        runs[color] = run
      }
      if (!orbsDayCounts(playable, runs)) return 'Unfinished Orbs run'
      const score = ORB_COLORS.reduce((sum, color) => sum + orbsOrbCount(playable[color], runs[color]), 0)
      return { score, stats: { n: score, solved: score >= ORBS_WIN } }
    },
  ),
  // Krillion re-judges each round's accepted answer against the original's answer list. A round sends '' when nothing
  // was accepted, which scores 0, and the per-round clock cannot be replayed.
  get noillirk() {
    return noillirkVerifier
  },
  krillion: verifier(z.array(z.string().max(256)).length(7), async (day, answers) => {
    const rounds = await Promise.all(answers.map((a, i) => (a.trim() ? judgeAnswer(day, i, a) : null)))
    const accepted = rounds.filter((r) => r?.accepted)
    return { score: accepted.reduce((t, r) => t + r!.score, 0), stats: { n: accepted.length, solved: true, max: 700 } }
  }),
  // Fermi converts the submitted input to archived units before scoring the 3 estimates.
  fermi: verifier(z.array(fermiMove).length(FERMI_ROUNDS), async (day, guesses) => {
    const sheet = await fermiForDay(day)
    const result = replayFermi(sheet, guesses)
    return typeof result === 'string'
      ? result
      : {
          score: result.score,
          stats: {
            n: FERMI_ROUNDS,
            solved: result.factors.every((factor) => factor === 1),
            sourceDate: sheet.date,
            puzzleId: String(sheet.editionId),
          },
        }
  }),
  // Worldle replays the main guesses and any raw bonus round answers against the day's archived edition.
  worldle: verifier(
    z.union([
      z
        .array(z.string().regex(/^[A-Z]{2}$/))
        .min(1)
        .max(WORLDLE_MAX_GUESSES),
      z.strictObject({
        guesses: z
          .array(z.string().regex(/^[A-Z]{2}$/))
          .min(1)
          .max(WORLDLE_MAX_GUESSES),
        bonus: z
          .strictObject({
            neighbours: z
              .array(z.string().regex(/^[A-Z]{2}$/))
              .min(1)
              .max(30)
              .optional(),
            capital: z
              .strictObject({
                names: z.array(z.string().trim().min(1)).max(WORLDLE_CAPITAL_NAME_MAX_GUESSES).optional(),
                pins: z.array(z.string().trim().min(1)).max(10).optional(),
              })
              .optional(),
            orientation: z
              .strictObject({
                directionAngle: z.number().finite().min(0).max(360).optional(),
                distanceKm: z.number().finite().min(0).optional(),
              })
              .optional(),
            flag: z
              .array(z.string().regex(/^[A-Z]{2}$/))
              .min(1)
              .max(WORLDLE_FLAG_MAX_GUESSES)
              .optional(),
            trivia: z
              .strictObject({
                facts: z.string().trim().min(1).optional(),
                general: z.string().trim().min(1).optional(),
                history: z.string().trim().min(1).optional(),
              })
              .optional(),
            landmark: z
              .strictObject({
                imageCodes: z.array(z.number().int().nonnegative()).max(WORLDLE_LANDMARK_MAX_GUESSES).optional(),
                names: z.array(z.string().trim().min(1)).max(WORLDLE_LANDMARK_MAX_GUESSES).optional(),
              })
              .optional(),
            emblem: z
              .array(z.string().regex(/^[A-Z]{2}$/))
              .min(1)
              .max(WORLDLE_EMBLEM_MAX_GUESSES)
              .optional(),
            spokenLanguages: z
              .strictObject({
                spoken: z.array(z.string().trim().min(1)).max(WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES).optional(),
                phrases: z
                  .array(
                    z.strictObject({
                      languageCode: z.string().trim().min(1),
                      phrase: z.string().trim().min(1),
                    }),
                  )
                  .length(2)
                  .optional(),
              })
              .optional(),
            gdp: z
              .strictObject({
                brackets: z.array(z.string().trim().min(1)).max(WORLDLE_GDP_NUMBER_MAX_GUESSES).optional(),
                comparisonCode: z
                  .string()
                  .regex(/^[A-Z]{2}$/)
                  .optional(),
              })
              .optional(),
            populationCurrency: z
              .strictObject({
                populationBracket: z.string().trim().min(1).optional(),
                currencyName: z.string().trim().min(1).optional(),
              })
              .optional(),
            populousCities: z.array(z.number().int().nonnegative()).length(4).optional(),
            area: z
              .string()
              .regex(/^[A-Z]{2}$/)
              .optional(),
          })
          .optional(),
      }),
    ]),
    async (day, rawMoves) => {
      const sheet = await worldleForDay(day)
      const guesses = Array.isArray(rawMoves) ? rawMoves : rawMoves.guesses
      const result = replayWorldle(sheet.countryCode, guesses)
      if (typeof result === 'string') return result
      const bonusMoves = Array.isArray(rawMoves) ? undefined : rawMoves.bonus
      const bonus = bonusMoves ? replayWorldleBonus(sheet.bonus, sheet.countryCode, bonusMoves) : undefined
      if (typeof bonus === 'string') return bonus
      return {
        score: result.score,
        stats: {
          n: guesses.length,
          max: WORLDLE_MAX_GUESSES,
          solved: result.solved,
          sourceDate: sheet.date,
          puzzleId: String(sheet.editionId),
          ...(bonus ? { bonus: bonus.emojis, bonusPassed: bonus.passed } : {}),
        },
      }
    },
  ),

  // Travle replays the moves against the day's archived edition.
  travle: verifier(
    z
      .array(z.string().regex(/^[A-Z0-9]{3}$/))
      .min(1)
      .max(100),
    async (day, guesses) => {
      const sheet = await travleForDay(day)
      const result = replayTravle(sheet, guesses)
      return typeof result === 'string'
        ? result
        : {
            score: result.score,
            stats: {
              n: guesses.length,
              max: sheet.maxGuesses,
              solved: result.solved,
              sourceDate: sheet.date,
              puzzleId: String(sheet.editionId),
            },
          }
    },
  ),

  // MapTap replays the moves against the day's archived edition, with each tap's country or continent floor.
  maptap: verifier(
    z
      .array(z.object({ lat: z.number().finite().min(-90).max(90), lng: z.number().finite().min(-180).max(180) }))
      .length(MAPTAP_ROUNDS),
    async (day, taps) => {
      const sheet = await maptapForDay(day)
      const result = replayMapTap(sheet, await maptapWithFloors(sheet, taps))
      return typeof result === 'string'
        ? result
        : {
            score: result.score,
            stats: {
              n: MAPTAP_ROUNDS,
              max: MAPTAP_MAX,
              solved: result.score === MAPTAP_MAX,
              sourceDate: sheet.date,
              puzzleId: String(sheet.editionId),
            },
          }
    },
  ),
  // Daily Roll replays each timed answer against the day's list: the clock, the multiplier, its stall drain and Whiteout.
  'daily-roll': verifier(
    z.array(z.object({ guess: z.string().trim().min(1).max(120), dtS: z.number().finite().min(0).max(3600) })).max(500),
    async (day, moves) => {
      const sheet = await dailyRollForDay(day)
      const result = replayDailyRoll(sheet, moves)
      return typeof result === 'string'
        ? result
        : {
            score: result.score,
            stats: {
              n: result.n,
              solved: result.whiteoutBonus > 0,
              sourceDate: sheet.date,
              puzzleId: String(sheet.editionId),
            },
          }
    },
  ),
  wonderhops: verifier(
    z.object({
      mode: z.enum(WONDERHOPS_MODES),
      answers: z.array(z.string().max(120)).length(WONDERHOPS_ROUNDS),
    }),
    async (day, moves, sent) => {
      const sheet = await wonderhopsForDay(day)
      const { score, hops } = replayWonderhops(moves.mode, moves.answers, sheet.prompts[moves.mode])
      const solvedCount = hops.filter((h) => h.score > 0).length
      return {
        score,
        stats: {
          n: solvedCount,
          max: WONDERHOPS_MAX_SCORE,
          solved: solvedCount > 0,
          ...(sent.seconds != null ? { seconds: sent.seconds } : {}),
          sourceDate: sheet.date,
          puzzleId: String(sheet.editionId),
        },
      }
    },
  ),
  // Perceptle scores the 5 raw errors the player measured, since the taps and drags themselves are not replayable.
  perceptle: verifier(z.array(z.number().finite().min(0)).length(PERCEPTLE_EVENTS.length), async (day, rawErrors) => {
    const sheet = await perceptleForDay(day)
    const result = replayPerceptle(sheet, rawErrors)
    return typeof result === 'string'
      ? result
      : {
          score: result.total,
          stats: {
            n: PERCEPTLE_EVENTS.length,
            max: 100,
            solved: result.grade === 'S',
            sourceDate: sheet.date,
            puzzleId: String(sheet.editionId),
          },
        }
  }),
  // Statlas replays the 5 chosen statistic IDs against the day's archived edition.
  statlas: verifier(z.array(z.string().min(1)).length(STATLAS_ROUNDS), async (day, guesses) => {
    const sheet = await statlasForDay(day)
    const result = replayStatlas(sheet.rounds, guesses)
    return {
      score: result.score,
      stats: {
        n: result.correctCount,
        max: STATLAS_MAX_SCORE,
        solved: result.completed,
        sourceDate: sheet.date,
        puzzleId: String(sheet.editionId),
      },
    }
  }),
  // World Warp replays the 5 statistic picks against the day's archived edition and scores 0..5.
  'world-warp': verifier(
    z
      .array(
        z
          .number()
          .int()
          .min(0)
          .max(WORLD_WARP_CHOICES - 1),
      )
      .length(WORLD_WARP_ROUNDS),
    async (day, picks) => {
      const puzzle = await worldWarpForDay(day)
      if (!puzzle) return 'No World Warp puzzle for that day'
      const result = replayWorldWarp(puzzle.rounds, picks)
      return typeof result === 'string'
        ? result
        : {
            score: result.score,
            stats: {
              n: result.correctCount,
              max: WORLD_WARP_ROUNDS,
              solved: result.correctCount > 0,
              sourceDate: day,
              puzzleId: day,
            },
          }
    },
  ),
  // Contexto resolves each guess to its rank on the day's list and stores the guess count (0 for a give-up).
  contexto: verifier(
    z.object({
      guesses: z
        .array(
          z.object({
            word: z.string().min(1).max(60),
            distance: z.number().int().nonnegative().optional(),
            hint: z.boolean().optional(),
          }),
        )
        .max(CONTEXTO_MAX_GUESSES),
      gaveUp: z.boolean().optional(),
    }),
    async (day, moves) => {
      const sheet = await contextoForDay(day)
      const secret = sheet.words[0]
      const normalized = moves.guesses.map((g) => normalizeContextoGuess(g.word))
      if (normalized.some((w) => !w)) return 'Contexto guesses must be a single word'
      const secretIndex = normalized.findIndex((w) => w === secret)
      if (secretIndex >= 0 && secretIndex < moves.guesses.length - 1) {
        return 'Contexto has guesses after the secret word was found'
      }
      if (secretIndex >= 0 && moves.gaveUp) {
        return 'Contexto cannot give up after solving'
      }
      const hits = await lookupContextoWords(
        day,
        moves.guesses.map((g) => g.word),
      )
      const resolved = []
      for (let i = 0; i < moves.guesses.length; i++) {
        const g = moves.guesses[i]!
        const hit = hits[i]!
        if (g.distance !== undefined && g.distance !== hit.distance) {
          return 'Invalid Contexto word distance'
        }
        resolved.push({ word: hit.lemma, distance: hit.distance, ...(g.hint ? { hint: true } : {}) })
      }
      const result = replayContexto(resolved, { gaveUp: Boolean(moves.gaveUp) })
      return typeof result === 'string'
        ? result
        : {
            score: result.score,
            stats: {
              n: result.guesses,
              solved: result.solved,
              sourceDate: sheet.date,
              puzzleId: String(sheet.editionId),
            },
          }
    },
  ),
  // Poople replays the word ladder against the day's archived edition and stores its step count.
  poople: verifier(
    z
      .array(z.string().regex(/^[a-zA-Z]{4}$/))
      .min(2)
      .max(5000),
    async (day, path) => {
      const sheet = await poopleForDay(day)
      const result = replayPoople(sheet, path)
      return typeof result === 'string'
        ? result
        : {
            score: result.steps,
            stats: {
              n: result.steps,
              solved: true,
              sourceDate: sheet.date,
              puzzleId: String(sheet.editionId),
            },
          }
    },
  ),
  // Pyralinks replays single swaps and linked-group moves against the day's archived pyramid and stores the move count.
  pyralinks: verifier(
    z
      .array(
        z.union([
          z.tuple([z.number().int().min(1).max(14), z.number().int().min(1).max(14)]),
          z.object({
            from: z.number().int().min(1).max(14),
            to: z.number().int().min(1).max(14),
            marked: z.array(z.number().int().min(1).max(14)).min(1).max(14),
          }),
        ]),
      )
      .min(0)
      .max(5000),
    async (day, swaps, sent) => {
      const sheet = await pyralinksForDay(day)
      let result
      try {
        result = replayPyralinks(sheet, swaps)
      } catch (err) {
        return err instanceof Error ? err.message : 'Invalid Pyralinks moves'
      }
      if (!result.solved) return 'Pyramid is not solved'
      return {
        score: result.moves,
        stats: {
          n: result.moves,
          solved: true,
          ...(sent.hard ? { hard: true } : {}),
          ...(sent.seconds != null ? { seconds: sent.seconds } : {}),
          ...(sent.mistakes != null ? { mistakes: sent.mistakes } : {}),
          category: sheet.category,
          sourceDate: sheet.day,
          puzzleId: String(sheet.editionId),
        },
      }
    },
  ),
}

/** Replays 7 Plain round guesses against the day's archived edition; ready to wire into VERIFIERS on registration. */
export const plainVerifier = verifier(
  z.array(z.union([z.string().max(120), z.number().positive().finite(), z.null()])).length(PLAIN_ROUNDS),
  async (day, guesses) => {
    const sheet = await plainForDay(day)
    const result = replayPlain(sheet, guesses)
    return typeof result === 'string'
      ? result
      : {
          score: result.score,
          stats: {
            n: PLAIN_ROUNDS,
            max: PLAIN_MAX_POINTS,
            solved: result.dialedCount === PLAIN_ROUNDS,
            sourceDate: sheet.date,
            puzzleId: String(sheet.editionId),
          },
        }
  },
)

const noillirkAnswer = z.union([z.string().max(120), z.null()])

/** Replays ten Noillirk (Crowdict) prompt answers against the exact boardVersion the player saw. */
export const noillirkVerifier = verifier(
  z.union([
    z.array(noillirkAnswer).length(NOILLIRK_ROUNDS),
    z.object({
      answers: z.array(noillirkAnswer).length(NOILLIRK_ROUNDS),
      boardVersion: z
        .string()
        .regex(/^[0-9a-f]{8,64}$/)
        .optional(),
      matcherVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    }),
  ]),
  async (day, moves) => {
    const answers = Array.isArray(moves) ? moves : moves.answers
    const boardVersion = Array.isArray(moves) ? undefined : moves.boardVersion
    const matcherVersion = Array.isArray(moves) ? 1 : (moves.matcherVersion ?? 1)
    const sheet = await noillirkForDay(day, boardVersion)
    const result = replayNoillirk(sheet, answers, matcherVersion)
    return typeof result === 'string'
      ? result
      : {
          score: result.score,
          stats: {
            n: NOILLIRK_ROUNDS,
            max: NOILLIRK_MAX_POINTS,
            solved: result.rounds.some((r) => r.band !== null),
            sourceDate: sheet.date,
            puzzleId: String(sheet.editionId),
          },
        }
  },
)
