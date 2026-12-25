/** Validates publisher-provided inputs for private local player development. */
import { z } from 'zod'
import { validDay } from '@/lib/daily'
import { FAMOUS_MAX_ROUNDS, FAMOUS_ROUNDS, famousRounds } from '@/lib/famous'
import { headcountEdition } from '@/lib/headcount'

export const publisherGames = [
  'kabloom',
  'orbs',
  'chainle',
  'headcount',
  'crowdict',
  'famous',
  'plain',
  'bandle',
  'daily-roll',
  'fermi',
  'poople',
  'world-warp',
  'pyralinks',
  'perceptle',
  'statlas',
  'wonderhops',
  'travle',
  'worldle',
  'maptap',
  'contexto',
  'krillion',
  'wordle',
  'connections',
  'nyt-crossword',
] as const

const day = z.string().refine(validDay)
const identifier = z.union([z.string().trim().min(1).max(120), z.number().int().nonnegative()])
const text = z.string().trim().min(1)
const https = z.url({ protocol: /^https$/ })
export const publisherGame = z.enum(publisherGames)
export type PublisherGame = z.infer<typeof publisherGame>

const edition = z.object({
  format: z.literal('publisher-edition/v1'),
  game: publisherGame,
  editionId: identifier,
  sourceDate: day,
  sourceUrl: https,
  scoringVersion: text.optional(),
  originalDate: day.optional(),
  payload: z.record(z.string(), z.unknown()),
})
export type PublisherEdition = z.infer<typeof edition>

const kabloomEdition = z.looseObject({
  category: text,
  readingMs: z.number().int().nonnegative(),
  answerMs: z.number().int().positive(),
  answers: z.array(z.looseObject({ id: text, label: text, aliases: z.array(text) })).min(1),
  rounds: z
    .array(z.looseObject({ prompt: text, accepted: z.array(text).nonempty() }))
    .min(7)
    .max(8),
})
export type KabloomEdition = z.infer<typeof kabloomEdition>

const famousTopic = z.looseObject({
  id: text.max(120),
  name: text,
  total: z.number().int().nonnegative(),
  weekly: z.array(z.number().int().nonnegative()).nonempty(),
  image: z.looseObject({ src: text, credit: z.string(), license: z.string(), sourceUrl: z.string() }),
})
export const famousEdition = z.object({
  chain: z
    .array(famousTopic)
    .refine((chain) => [FAMOUS_ROUNDS + 1, FAMOUS_MAX_ROUNDS + 1].includes(chain.length))
    .refine((chain) =>
      chain.slice(1).every((topic, i) => {
        const previous = chain[i]!
        return (
          topic.id !== previous.id && topic.total !== previous.total && topic.weekly.length === previous.weekly.length
        )
      }),
    ),
})
export type FamousEdition = z.infer<typeof famousEdition>

export const fermiEdition = z.looseObject({
  rounds: z
    .array(
      z.looseObject({
        id: text.optional(),
        prompt: text,
        unit: text,
        answer: z.number().positive(),
        source: z.string().optional(),
        qualifier: z.string().optional(),
        reference: https.optional(),
      }),
    )
    .length(3),
})
export type FermiEdition = z.infer<typeof fermiEdition>

const dailyRollCategory = z
  .looseObject({
    name: text,
    short: text.optional(),
    unit: text,
    placeholder: text.optional(),
    moonAt: z.number().positive().optional(),
    open: z.boolean().optional(),
    lenient: z.boolean().optional(),
    strict: z.boolean().optional(),
    stState: z.boolean().optional(),
    newestFirst: z.boolean().optional(),
    maxTypos: z.number().int().nonnegative().optional(),
    numeric: z.boolean().optional(),
    tiers: z
      .looseObject({
        common: z.array(text).optional(),
        mid: z.array(text).optional(),
        rare: z.array(text).optional(),
      })
      .optional(),
    pct: z
      .object({
        common: z.number().min(0).max(100),
        mid: z.number().min(0).max(100),
        rare: z.number().min(0).max(100),
        other: z.number().min(0).max(100),
      })
      .optional(),
    answers: z.array(text).nonempty().optional(),
  })
  .refine((cat) => Boolean(cat.numeric || (cat.answers && cat.answers.length > 0)), {
    message: 'Daily Roll category needs answers or numeric mode',
  })

export const dailyRollEdition = z.looseObject({
  categoryKey: text,
  category: dailyRollCategory,
})
export type DailyRollEdition = z.infer<typeof dailyRollEdition>
export type DailyRollCategory = z.infer<typeof dailyRollCategory>

const plainImage = z.looseObject({
  src: z.string().nullable().optional(),
  alt: z.string().nullable().optional(),
})

export const plainAnswerTable = z.looseObject({
  puzzleId: day,
  roundIndex: z.number().int().min(0).max(6),
  categoryId: text,
  answers: z
    .array(
      z.looseObject({
        id: text,
        name: text,
        value: z.number().positive(),
        tier: z.enum(['dialed', 'close', 'warm', 'cold', 'miss']),
        points: z.number().int().min(0).max(100),
        aka: z.array(text).optional(),
      }),
    )
    .min(1),
})

const plainRound = z.looseObject({
  prompt: text,
  reveal: text,
  images: z.array(plainImage).optional(),
  answerTable: plainAnswerTable.optional(),
})

export const plainEdition = z.looseObject({
  rounds: z.array(plainRound).length(7),
})
export type PlainEdition = z.infer<typeof plainEdition>
export type PlainRawRound = z.infer<typeof plainRound>

export const perceptleEventIds = ['count', 'predict', 'level', 'tempo', 'split'] as const
export type PerceptleEventId = (typeof perceptleEventIds)[number]

export const perceptleEdition = z.looseObject({
  variant: z.enum(['normal', 'friday']),
  seed: text,
  events: z.array(z.enum(perceptleEventIds)).length(5),
})
export type PerceptleEdition = z.infer<typeof perceptleEdition>

const wonderhopsEntrySchema = z.looseObject({
  label: text,
  aliases: z.array(text).optional(),
  popularity: z.number().min(0).max(100),
  year: z.number().finite(),
})

const wonderhopsPromptSchema = z.looseObject({
  id: text,
  prompt: text,
  entries: z.array(wonderhopsEntrySchema).min(1),
})

export const wonderhopsEdition = z.looseObject({
  seed: z.string().trim().min(1),
  modes: z.array(z.enum(['sky', 'abyss', 'past', 'future'])).length(4),
  prompts: z
    .object({
      sky: z.array(wonderhopsPromptSchema).length(7),
      abyss: z.array(wonderhopsPromptSchema).length(7),
      past: z.array(wonderhopsPromptSchema).length(7),
      future: z.array(wonderhopsPromptSchema).length(7),
    })
    .optional(),
})
export type WonderhopsEdition = z.infer<typeof wonderhopsEdition>

export const poopleEdition = z.looseObject({
  startWord: z.string().regex(/^[a-z]{4}$/),
  par: z.number().int().min(1),
  dictionary: z.array(z.string().regex(/^[a-z]{4}$/)).min(1),
})
export type PoopleEdition = z.infer<typeof poopleEdition>

export const statlasStatMeta = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  definition: z.string(),
  legend: z.tuple([z.string(), z.string()]),
  source: z.string(),
  licence: z.string(),
})
export type StatlasStatMeta = z.infer<typeof statlasStatMeta>

export const statlasRound = z.looseObject({
  answer: statlasStatMeta,
  choices: z.array(statlasStatMeta).min(4),
})
export type StatlasRound = z.infer<typeof statlasRound>

export const statlasEdition = z.looseObject({
  quizRamp: z.array(z.tuple([z.number(), z.number(), z.number()])).length(4),
  rounds: z.array(statlasRound).length(5),
})
export type StatlasEdition = z.infer<typeof statlasEdition>

const worldWarpPeriod = z
  .looseObject({
    kind: z.string().min(1),
    start: z.number().optional(),
    end: z.number().optional(),
    date: z.string().optional(),
  })
  .nullable()
  .optional()

const worldWarpSource = z.looseObject({
  title: z.string().nullable().optional(),
  url: z.url({ protocol: /^https?$/ }),
  license: z.string().nullable().optional(),
})

const worldWarpChoice = z.looseObject({
  id: text,
  title: text,
  year: z.number().nullable().optional(),
  unit: z.string().nullable().optional(),
  topic: z.string().nullable().optional(),
  organization: z.string().nullable().optional(),
  explanation: z.string().nullable().optional(),
  about: z.string().nullable().optional(),
  period: worldWarpPeriod,
  coverage: z.number().int().nonnegative().nullable().optional(),
  sources: z.array(worldWarpSource).optional(),
  values: z.record(z.string().min(1), z.number().finite()).optional(),
  observationYears: z.record(z.string().min(1), z.union([z.string(), z.number()])).optional(),
})

const worldWarpCountry = z.looseObject({
  d: text,
  enlarged: z.boolean().optional(),
  targetShare: z.number().nullable().optional(),
})

const worldWarpCountryMeta = z.looseObject({
  name: text,
  continent: text,
})

const worldWarpRound = z.looseObject({
  number: z.number().int().min(1).max(5),
  width: z.number().positive(),
  height: z.number().positive(),
  countries: z.record(z.string().min(1), worldWarpCountry).refine((c) => Object.keys(c).length > 0, {
    message: 'World Warp round requires country paths',
  }),
  correctIndex: z.number().int().min(0).max(3),
  choices: z.array(worldWarpChoice).length(4),
})

export const worldWarpEdition = z.looseObject({
  countryMeta: z.record(z.string().min(1), worldWarpCountryMeta).refine((m) => Object.keys(m).length > 0, {
    message: 'World Warp edition requires country metadata',
  }),
  rounds: z.array(worldWarpRound).length(5),
})
export type WorldWarpEdition = z.infer<typeof worldWarpEdition>

export const pyralinksNode = z.looseObject({
  text: text,
  clue: z.string().optional(),
})

export const pyralinksEdition = z.looseObject({
  category: z.enum(['pyraphemes', 'pyrithmeticPlus']),
  nodes: z.array(pyralinksNode).length(15),
  operators: z
    .array(z.enum(['+', '-', '×', '÷', '*']))
    .length(7)
    .optional(),
  maxGuesses: z.number().int().min(1).max(10).optional(),
})
export type PyralinksEdition = z.infer<typeof pyralinksEdition>

const worldleCountryCode = z.string().regex(/^[A-Z]{2}$/)

const worldleTriviaQuestion = z.looseObject({
  question: text.optional(),
  mode: z.enum(['true', 'false']).optional(),
  choices: z.array(text).min(2),
  answer: text,
})

export const worldleBonus = z.looseObject({
  neighbours: z.array(worldleCountryCode).min(1).optional(),
  capital: z
    .looseObject({
      capitals: z
        .array(
          z.looseObject({
            index: z.number().int().nonnegative(),
            name: text,
            acceptedNames: z.array(text).min(1),
          }),
        )
        .min(1),
      pinpoint: z
        .looseObject({
          rightIds: z.array(text).min(1),
          wrongIds: z.array(text).min(3),
        })
        .optional(),
    })
    .optional(),
  orientation: z
    .looseObject({
      fromCapitalName: text,
      toCountryCode: worldleCountryCode,
      toCountryName: text,
      toCapitalName: text,
      targetBearingDeg: z.number().int().min(0).max(360),
      targetDistanceKm: z.number().int().min(1),
    })
    .optional(),
  flag: z
    .looseObject({
      choices: z.array(worldleCountryCode).min(2).max(8),
    })
    .optional(),
  trivia: z
    .looseObject({
      facts: worldleTriviaQuestion.optional(),
      general: worldleTriviaQuestion.optional(),
      history: worldleTriviaQuestion.optional(),
    })
    .optional(),
  landmark: z
    .looseObject({
      landmarkCode: z.number().int().nonnegative(),
      imageCode: z.number().int().nonnegative(),
      name: text,
      imageChoices: z
        .array(
          z.looseObject({
            landmarkCode: z.number().int().nonnegative(),
            imageCode: z.number().int().nonnegative(),
            countryCode: worldleCountryCode,
            name: text,
          }),
        )
        .length(4),
      nameChoices: z
        .array(
          z.looseObject({
            landmarkCode: z.number().int().nonnegative(),
            imageCode: z.number().int().nonnegative(),
            countryCode: worldleCountryCode,
            name: text,
          }),
        )
        .length(8),
    })
    .optional(),
  emblem: z
    .looseObject({
      choices: z.array(worldleCountryCode).min(2).max(8),
    })
    .optional(),
  spokenLanguages: z
    .looseObject({
      languages: z
        .array(
          z.looseObject({
            code: text,
            name: text,
            percentage: z.number().nonnegative().optional(),
            phrase: text.optional(),
          }),
        )
        .length(2),
      choices: z
        .array(
          z.looseObject({
            code: text,
            name: text,
          }),
        )
        .min(2),
    })
    .optional(),
  gdp: z
    .looseObject({
      perCapita: z.number().positive(),
      bracket: text,
      comparisonCountries: z
        .array(
          z.looseObject({
            code: worldleCountryCode,
            name: text,
            gdpPerCapita: z.number().positive(),
          }),
        )
        .min(4)
        .optional(),
      highestCode: worldleCountryCode.optional(),
    })
    .optional(),
  populationCurrency: z
    .looseObject({
      population: z
        .looseObject({
          value: z.number().int().positive(),
          bracket: text,
          choices: z.array(text).length(4),
        })
        .optional(),
      currency: z
        .looseObject({
          name: text,
          choices: z.array(text).min(2),
        })
        .optional(),
    })
    .optional(),
  populousCities: z
    .array(
      z.looseObject({
        index: z.number().int().nonnegative(),
        name: text,
        population: z.number().int().positive(),
      }),
    )
    .length(4)
    .optional(),
  area: z
    .looseObject({
      choices: z
        .array(
          z.looseObject({
            code: worldleCountryCode,
            name: text,
            size: z.number().positive(),
          }),
        )
        .length(2),
      largestCode: worldleCountryCode,
    })
    .optional(),
})
export type WorldleBonus = z.infer<typeof worldleBonus>

export const worldleEdition = z.looseObject({
  countryCode: worldleCountryCode,
  bonus: worldleBonus.optional(),
})
export type WorldleEdition = z.infer<typeof worldleEdition>

export const travleEdition = z.looseObject({
  start: z.string().regex(/^[A-Z0-9]{3}$/),
  target: z.string().regex(/^[A-Z0-9]{3}$/),
  distance: z.number().int().min(2),
  adjacency: z.record(z.string().min(1), z.array(z.string().min(1))),
  avoid: z.array(z.string().regex(/^[A-Z0-9]{3}$/)).optional(),
})
export type TravleEdition = z.infer<typeof travleEdition>

const maptapCity = z.looseObject({
  id: text,
  name: text,
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
})
export const maptapEdition = z
  .looseObject({
    cities: z.array(maptapCity).min(5),
    readOrder: z.array(text).length(5),
    scoring: z
      .looseObject({
        roundScoring: z.object({
          countryFloor: z.number().min(0).max(100),
          continentFloor: z.number().min(0).max(100),
          scoreCap: z.number().min(0).max(100),
        }),
      })
      .optional(),
  })
  .refine(
    (data) => new Set(data.readOrder).size === 5 && data.readOrder.every((id) => data.cities.some((c) => c.id === id)),
    { message: 'MapTap readOrder must name 5 distinct cities' },
  )
export type MapTapEdition = z.infer<typeof maptapEdition>

const chainleAnswer = z.looseObject({ word: text, points: z.number().int().min(0).max(1000) })
const chainleEdition = z.looseObject({
  date: day,
  pairs: z
    .array(
      z.looseObject({
        anchors: z.array(text),
        answers: z.array(chainleAnswer).nonempty(),
        accepted: z.array(chainleAnswer),
      }),
    )
    .length(5)
    .refine((pairs) => pairs.every((pair, i) => pair.anchors.length === [2, 2, 2, 3, 1][i])),
})
const orbsEdition = z.looseObject({
  dateKey: day,
  state: z.enum(['ready', 'deja-vu']).optional(),
  originalDate: day.nullish(),
  puzzles: z.record(z.enum(['orange', 'green', 'blue', 'purple']), z.looseObject({ id: text, type: text })),
})

/** Ensures every round has declared answers, with aliases attached to a single canonical answer. */
function validateKabloom(value: unknown) {
  const climb = kabloomEdition.parse(value)
  const ids = new Set(climb.answers.map(({ id }) => id))
  if (
    ids.size !== climb.answers.length ||
    climb.rounds.some(
      (round) => new Set(round.accepted).size !== round.accepted.length || round.accepted.some((id) => !ids.has(id)),
    )
  )
    throw new Error('Kabloom has duplicate or undeclared answer IDs')
}

const crowdictTopAnswer = z.looseObject({
  name: text,
  count: z.number().int().nonnegative(),
  share: z.number().nonnegative(),
})

const crowdictBoardAnswer = z.strictObject({
  aid: z.number().int().nonnegative(),
  canonical: text,
  band: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
})

export const crowdictPrompt = z.looseObject({
  id: text,
  text: text,
  category: text.optional(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  answered: z.number().int().nonnegative().optional(),
  distinct: z.number().int().nonnegative().optional(),
  top: z.array(crowdictTopAnswer).min(1).max(5).optional(),
  once: text.nullable().optional(),
  board: z.array(crowdictBoardAnswer).min(1).optional(),
  crowd: z.array(z.tuple([z.number().int().nonnegative(), z.number().nonnegative()])).optional(),
  others: z.number().nonnegative().optional(),
})

export const crowdictEdition = z.looseObject({
  boardVersion: text.optional(),
  players: z.number().int().nonnegative().optional(),
  prompts: z
    .array(crowdictPrompt)
    .length(10)
    .refine((prompts) => new Set(prompts.map((p) => p.id)).size === 10, {
      message: 'Crowdict prompts must have 10 distinct IDs',
    }),
})
export type CrowdictPrompt = z.infer<typeof crowdictPrompt>
export type CrowdictEdition = z.infer<typeof crowdictEdition>

export const contextoEdition = z.looseObject({
  words: z
    .array(text)
    .length(500)
    .refine((words) => new Set(words).size === 500, {
      message: 'Contexto edition must have 500 distinct words',
    }),
})
export type ContextoEdition = z.infer<typeof contextoEdition>

/** Retains the exact supplied payload and checks its embedded date where the source exposes one. */
export function validatePublisherEdition(game: PublisherGame, sourceDate: string, value: unknown): PublisherEdition {
  const result = edition.parse(value)
  if (result.game !== game || result.sourceDate !== sourceDate)
    throw new Error('Publisher returned a different edition')
  const { payload } = result
  if (game === 'kabloom') validateKabloom(payload)
  if (game === 'contexto') contextoEdition.parse(payload)
  if (game === 'crowdict') crowdictEdition.parse(payload)
  if (game === 'famous' && famousEdition.parse(payload).chain.length !== famousRounds(sourceDate) + 1)
    throw new Error('Wrong comparison count for the dated Who’s More Famous? sheet')
  if (game === 'fermi') fermiEdition.parse(payload)
  if (game === 'daily-roll') dailyRollEdition.parse(payload)
  if (game === 'plain') {
    const { rounds } = plainEdition.parse(payload)
    if (
      rounds.some(
        ({ answerTable }, i) => answerTable && (answerTable.puzzleId !== sourceDate || answerTable.roundIndex !== i),
      )
    )
      throw new Error('Plain answer table has a different date or round')
  }
  if (game === 'perceptle') perceptleEdition.parse(payload)
  if (game === 'wonderhops') wonderhopsEdition.parse(payload)
  if (game === 'poople') poopleEdition.parse(payload)
  if (game === 'statlas') statlasEdition.parse(payload)
  if (game === 'world-warp') {
    const ww = worldWarpEdition.parse(payload)
    if (String(result.editionId) !== sourceDate) {
      throw new Error('The World Warp edition date does not match')
    }
    if (ww.rounds.some((round, index) => round.number !== index + 1)) {
      throw new Error('World Warp rounds must be numbered 1 through 5')
    }
  }
  if (game === 'pyralinks') pyralinksEdition.parse(payload)
  if (game === 'worldle') worldleEdition.parse(payload)
  if (game === 'travle') travleEdition.parse(payload)
  if (game === 'maptap') maptapEdition.parse(payload)
  if (game === 'headcount') {
    const party = headcountEdition.parse(payload.party ?? payload)
    if (party.date !== sourceDate || String(party.number) !== String(result.editionId)) {
      throw new Error('The nested Headcount party has a different date or edition number')
    }
  }
  if (game === 'chainle' && chainleEdition.parse(payload).date !== sourceDate) {
    throw new Error('The Chainle puzzle has a different date')
  }
  if (game === 'orbs') {
    const orbs = orbsEdition.parse(payload)
    if (
      orbs.dateKey !== sourceDate ||
      result.originalDate !== (orbs.originalDate ?? undefined) ||
      (orbs.state === 'deja-vu' && (!orbs.originalDate || orbs.originalDate >= sourceDate))
    ) {
      throw new Error('The Orbs edition date or repeat origin does not match')
    }
  }
  return result
}

/** Returns Fermi's unrounded error factor for a positive guess. */
export function fermiErrorFactor(guess: number, answer: number): number {
  if (!Number.isFinite(guess) || guess <= 0 || !Number.isFinite(answer) || answer <= 0) {
    throw new Error('Fermi scores require positive finite values')
  }
  return Math.max(guess, answer) / Math.min(guess, answer)
}
