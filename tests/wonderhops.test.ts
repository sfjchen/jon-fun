import assert from 'node:assert/strict'
import test from 'node:test'
import {
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  WONDERHOPS_TIER_POINTS,
  replayWonderhops,
  scoreWonderhopsAnswer,
  wonderhopsComparisons,
  wonderhopsPromptsForDay,
  wonderhopsPuzzleNumber,
  wonderhopsSecondsForMode,
} from '../src/lib/wonderhops'
import { wonderhopsForDay } from '../src/lib/daily/wonderhops'

test('wonderhopsPuzzleNumber increments daily from 2025-01-01', () => {
  assert.equal(wonderhopsPuzzleNumber('2025-01-01'), 1)
  assert.equal(wonderhopsPuzzleNumber('2025-01-02'), 2)
})

test('wonderhopsPromptsForDay returns 7 deterministic prompts per mode', () => {
  for (const mode of WONDERHOPS_MODES) {
    const a = wonderhopsPromptsForDay('2026-12-08', mode)
    const b = wonderhopsPromptsForDay('2026-12-08', mode)
    assert.equal(a.length, WONDERHOPS_ROUNDS)
    assert.deepEqual(
      a.map((p) => p.id),
      b.map((p) => p.id),
    )
  }
})

test('scoreWonderhopsAnswer scores sky top-answer, abyss relative rarity, and past/future date ranking', () => {
  const prompts = wonderhopsPromptsForDay('2026-12-08', 'sky')
  const prompt = prompts[0]!
  const top = [...prompt.entries].sort((a, b) => b.popularity - a.popularity)[0]!
  const rare = [...prompt.entries].sort((a, b) => a.popularity - b.popularity)[0]!
  const oldest = [...prompt.entries].sort((a, b) => a.year - b.year)[0]!
  const newest = [...prompt.entries].sort((a, b) => b.year - a.year)[0]!

  const skyTop = scoreWonderhopsAnswer(prompt, 'sky', top.label)
  const skyRare = scoreWonderhopsAnswer(prompt, 'sky', rare.label)
  assert.equal(skyTop.tier, 'parfait')
  assert.equal(skyTop.score, WONDERHOPS_TIER_POINTS.parfait)
  assert.ok(skyTop.score > skyRare.score)

  const abyssRare = scoreWonderhopsAnswer(prompt, 'abyss', rare.label)
  const abyssTop = scoreWonderhopsAnswer(prompt, 'abyss', top.label)
  assert.equal(abyssRare.tier, 'parfait')
  assert.equal(abyssRare.score, 100)
  assert.equal(abyssTop.tier, 'rate')
  assert.equal(abyssTop.score, 10)

  const pastOldest = scoreWonderhopsAnswer(prompt, 'past', oldest.label)
  const pastNewest = scoreWonderhopsAnswer(prompt, 'past', newest.label)
  assert.equal(pastOldest.tier, 'parfait')
  assert.equal(pastOldest.score, 100)
  assert.equal(pastNewest.tier, 'rate')
  assert.equal(pastNewest.score, 10)

  const futureNewest = scoreWonderhopsAnswer(prompt, 'future', newest.label)
  const futureOldest = scoreWonderhopsAnswer(prompt, 'future', oldest.label)
  assert.equal(futureNewest.tier, 'parfait')
  assert.equal(futureNewest.score, 100)
  assert.equal(futureOldest.tier, 'rate')
  assert.equal(futureOldest.score, 10)
})

test('scoreWonderhopsAnswer accepts normalized aliases and builds mode comparisons', () => {
  const planet = wonderhopsPromptsForDay('2026-12-08', 'sky').find((p) => p.id === 'planet-moon')
    ?? {
      id: 'planet-moon',
      prompt: 'Name a planet or moon in our solar system',
      entries: [
        { label: 'Mars', popularity: 96, year: -2000 },
        { label: 'Moon', aliases: ['luna'], popularity: 78, year: -3000 },
        { label: 'Titan', popularity: 32, year: 1655 },
        { label: 'Deimos', popularity: 8, year: 1877 },
      ],
    }
  const aliasRes = scoreWonderhopsAnswer(planet, 'sky', '  Luna ')
  assert.equal(aliasRes.accepted, true)
  assert.equal(aliasRes.matchedLabel, 'Moon')
  assert.ok(aliasRes.score === 80 || aliasRes.score === 60)

  const skyComps = wonderhopsComparisons(planet, 'sky', aliasRes)
  assert.ok(skyComps.some((c) => c.label === 'Moon' && c.isPlayer))
  const abyssRes = scoreWonderhopsAnswer(planet, 'abyss', 'Deimos')
  const abyssComps = wonderhopsComparisons(planet, 'abyss', abyssRes)
  assert.ok(abyssComps.some((c) => c.isPlayer && c.label === 'Deimos'))
})

test('replayWonderhops sums 7 hops within [0, WONDERHOPS_MAX_SCORE]', () => {
  const prompts = wonderhopsPromptsForDay('2026-12-08', 'past')
  const answers = prompts.map((p) => p.entries[0]!.label)
  const { score, hops } = replayWonderhops('2026-12-08', 'past', answers)
  assert.equal(hops.length, WONDERHOPS_ROUNDS)
  assert.ok(score > 0 && score <= WONDERHOPS_MAX_SCORE)
})

test('wonderhopsSecondsForMode uses 40s for abyss and 30s for other modes', () => {
  assert.equal(wonderhopsSecondsForMode('abyss'), 40)
  assert.equal(wonderhopsSecondsForMode('sky'), 30)
  assert.equal(wonderhopsSecondsForMode('past'), 30)
  assert.equal(wonderhopsSecondsForMode('future'), 30)
})

test('scoreWonderhopsAnswer rejects made-up answers with 0 points', () => {
  const prompt = wonderhopsPromptsForDay('2026-12-08', 'abyss')[0]!
  const res = scoreWonderhopsAnswer(prompt, 'abyss', 'zzqa-invalid')
  assert.equal(res.accepted, false)
  assert.equal(res.score, 0)
  assert.equal(res.matchedLabel, null)
  assert.match(res.detail, /not an accepted answer/i)

  const timeout = scoreWonderhopsAnswer(prompt, 'abyss', '')
  assert.equal(timeout.accepted, false)
  assert.equal(timeout.score, 0)
  assert.equal(timeout.detail, 'Time up')
})

test('replayWonderhops uses fixture prompts and zeroes invalid or timed-out hops', () => {
  const prompts = wonderhopsPromptsForDay('2026-12-08', 'sky')
  const answers = prompts.map((p, idx) => (idx === 0 ? 'zzqa-invalid' : idx === 1 ? '' : p.entries[0]!.label))
  const { score, hops } = replayWonderhops('2026-12-08', 'sky', answers, prompts)
  assert.equal(hops.length, WONDERHOPS_ROUNDS)
  assert.equal(hops[0]!.score, 0)
  assert.equal(hops[0]!.accepted, false)
  assert.equal(hops[1]!.score, 0)
  assert.equal(hops[1]!.detail, 'Time up')
  assert.ok(score > 0 && score < WONDERHOPS_MAX_SCORE)
})

test('wonderhopsForDay keeps seed-only official editions unavailable', async () => {
  await assert.rejects(() => wonderhopsForDay('2026-12-07'), /unavailable|not released|waiting on/i)
})
