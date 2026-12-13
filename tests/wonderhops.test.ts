/** Tests Wonderhops edition numbering, typo-tolerant matching, mode-specific tier scoring, and unavailable dates. */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_ROUNDS,
  replayWonderhops,
  scoreWonderhopsAnswer,
  wonderhopsPuzzleNumber,
  wonderhopsSecondsForMode,
  type WonderhopsPrompt,
} from '../src/lib/wonderhops'
import { wonderhopsForDay } from '../src/lib/daily/wonderhops'

test('wonderhopsPuzzleNumber increments daily from Wonderhop launch 2026-10-05', () => {
  assert.equal(wonderhopsPuzzleNumber('2026-10-05'), 1)
  assert.equal(wonderhopsPuzzleNumber('2026-10-06'), 2)
  assert.equal(wonderhopsPuzzleNumber('2026-12-13'), 70)
})

const skyPrompt: WonderhopsPrompt = {
  id: 'sky-test',
  prompt: 'Name something in a freezer',
  avecExcellent: true,
  cielSansPlanchers: true,
  pieges: ['nice'],
  entries: [
    { label: 'ice', popularity: 56.3, year: 0, hasYear: false },
    { label: 'ice cream', popularity: 19.4, year: 0, hasYear: false },
    { label: 'meat', popularity: 9.7, year: 0, hasYear: false },
    { label: 'peas', popularity: 2.5, year: 0, hasYear: false },
    { label: 'batteries', popularity: 0.01, year: 0, hasYear: false },
  ],
}

const abyssPrompt: WonderhopsPrompt = {
  id: 'abyss-test',
  prompt: 'Name a nocturnal animal',
  avecExcellent: true,
  evidences: true,
  paliersDoux: true,
  rareteRelative: true,
  plancherFixe: true,
  entries: [
    { label: 'Owl', popularity: 10.4, year: 0, hasYear: false },
    { label: 'Fox', popularity: 2.0, year: 0, hasYear: false },
    { label: 'Badger', popularity: 0.6, year: 0, hasYear: false },
    { label: 'Aye-aye', popularity: 0.08, year: 0, hasYear: false },
    { label: 'Woodcock', popularity: 0.014, year: 0, hasYear: false },
  ],
}

const timePrompt: WonderhopsPrompt = {
  id: 'time-test',
  prompt: 'Name an object used to measure time',
  avecExcellent: true,
  paliersDoux: true,
  limiteRouge: 0.5,
  superTemps: 0.29,
  entries: [
    { label: 'Water clock', popularity: 1.5, year: -1600, hasYear: true },
    { label: 'Sundial', popularity: 71.2, year: -1500, hasYear: true },
    { label: 'Mechanical clock', popularity: 12.4, year: 1283, hasYear: true },
    { label: 'Pocket watch', popularity: 1.2, year: 1510, hasYear: true },
    { label: 'Smartwatch', popularity: 2.1, year: 1994, hasYear: true },
  ],
}

const skyPrompts = Array.from({ length: WONDERHOPS_ROUNDS }, (_, i) => ({ ...skyPrompt, id: `${skyPrompt.id}-${i}` }))

test('scoreWonderhopsAnswer uses Wonderhop discrete tiers across Sky, Abyss, Past, and Future', () => {
  const skyTop = scoreWonderhopsAnswer(skyPrompt, 'sky', 'ice')
  assert.equal(skyTop.tier, 'parfait')
  assert.equal(skyTop.score, 100)
  assert.equal(skyTop.detail, "It's the #1 answer.")
  assert.ok(skyTop.otherAnswers.length >= 4)
  assert.equal(skyTop.otherAnswers[0]!.isMine, true)

  const skyGreat = scoreWonderhopsAnswer(skyPrompt, 'sky', 'ice cream')
  assert.equal(skyGreat.tier, 'bien')
  assert.equal(skyGreat.score, 60)

  const skyWeak = scoreWonderhopsAnswer(skyPrompt, 'sky', 'batteries')
  assert.equal(skyWeak.tier, 'rate')
  assert.equal(skyWeak.score, 10)

  const abyssRare = scoreWonderhopsAnswer(abyssPrompt, 'abyss', 'Woodcock')
  assert.equal(abyssRare.tier, 'parfait')
  assert.equal(abyssRare.score, 100)

  const abyssCommon = scoreWonderhopsAnswer(abyssPrompt, 'abyss', 'Owl')
  assert.equal(abyssCommon.tier, 'rate')
  assert.equal(abyssCommon.score, 10)

  const pastBest = scoreWonderhopsAnswer(timePrompt, 'past', 'Water clock')
  assert.equal(pastBest.tier, 'parfait')
  assert.equal(pastBest.score, 100)
  assert.match(pastBest.detail, /1600 BC/)

  const futureBest = scoreWonderhopsAnswer(timePrompt, 'future', 'Smartwatch')
  assert.equal(futureBest.tier, 'parfait')
  assert.equal(futureBest.score, 100)
  assert.match(futureBest.detail, /1994/)
})

test('scoreWonderhopsAnswer accepts bounded typos and leading articles while rejecting short/trap mismatches', () => {
  const articleMatch = scoreWonderhopsAnswer(skyPrompt, 'sky', 'the ice cream')
  assert.equal(articleMatch.accepted, true)
  assert.equal(articleMatch.matchedLabel, 'ice cream')

  const typoMatch = scoreWonderhopsAnswer(skyPrompt, 'sky', 'ice creem')
  assert.equal(typoMatch.accepted, true)
  assert.equal(typoMatch.matchedLabel, 'ice cream')
  assert.equal(typoMatch.score, 60)

  // Length < 5 requires exact match (0 edit budget)
  const shortTypo = scoreWonderhopsAnswer(skyPrompt, 'sky', 'iice')
  assert.equal(shortTypo.accepted, false)
  assert.equal(shortTypo.score, 0)
})

test('replayWonderhops sums 7 hops within [0, WONDERHOPS_MAX_SCORE]', () => {
  const answers = skyPrompts.map((p) => p.entries[0]!.label)
  const { score, hops } = replayWonderhops('sky', answers, skyPrompts)
  assert.equal(hops.length, WONDERHOPS_ROUNDS)
  assert.equal(score, WONDERHOPS_MAX_SCORE)
})

test('wonderhopsSecondsForMode uses 40s for abyss and 30s for other modes', () => {
  assert.equal(wonderhopsSecondsForMode('abyss'), 40)
  assert.equal(wonderhopsSecondsForMode('sky'), 30)
  assert.equal(wonderhopsSecondsForMode('past'), 30)
  assert.equal(wonderhopsSecondsForMode('future'), 30)
})

test('scoreWonderhopsAnswer rejects made-up answers with 0 points and builds timeout reveal', () => {
  const res = scoreWonderhopsAnswer(abyssPrompt, 'abyss', 'zzqa-invalid')
  assert.equal(res.accepted, false)
  assert.equal(res.score, 0)
  assert.equal(res.matchedLabel, null)
  assert.match(res.detail, /not an accepted answer/i)

  const timeout = scoreWonderhopsAnswer(abyssPrompt, 'abyss', '')
  assert.equal(timeout.accepted, false)
  assert.equal(timeout.tier, 'temps')
  assert.equal(timeout.score, 0)
  assert.equal(timeout.detail, "Time's up.")
  assert.ok(timeout.otherAnswers.length > 0)
})

test('replayWonderhops zeroes invalid or timed-out hops', () => {
  const answers = skyPrompts.map((p, idx) => (idx === 0 ? 'zzqa-invalid' : idx === 1 ? '' : p.entries[0]!.label))
  const { score, hops } = replayWonderhops('sky', answers, skyPrompts)
  assert.equal(hops.length, WONDERHOPS_ROUNDS)
  assert.equal(hops[0]!.score, 0)
  assert.equal(hops[0]!.accepted, false)
  assert.equal(hops[1]!.score, 0)
  assert.equal(hops[1]!.tier, 'temps')
  assert.equal(score, 500)
})

test('wonderhopsForDay keeps seed-only official editions unavailable', async () => {
  await assert.rejects(() => wonderhopsForDay('2026-12-07'), /unavailable|not released|waiting on/i)
})
