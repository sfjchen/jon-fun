import assert from 'node:assert/strict'
import test from 'node:test'
import {
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  replayWonderhops,
  scoreWonderhopsAnswer,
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

test('scoreWonderhopsAnswer scores sky vs abyss and past vs future', () => {
  const prompts = wonderhopsPromptsForDay('2026-12-08', 'sky')
  const prompt = prompts[0]!
  const top = [...prompt.entries].sort((a, b) => b.popularity - a.popularity)[0]!
  const rare = [...prompt.entries].sort((a, b) => a.popularity - b.popularity)[0]!
  const oldest = [...prompt.entries].sort((a, b) => a.year - b.year)[0]!
  const newest = [...prompt.entries].sort((a, b) => b.year - a.year)[0]!

  assert.ok(
    scoreWonderhopsAnswer(prompt, 'sky', top.label).score >= scoreWonderhopsAnswer(prompt, 'sky', rare.label).score,
  )
  assert.ok(
    scoreWonderhopsAnswer(prompt, 'abyss', rare.label).score >= scoreWonderhopsAnswer(prompt, 'abyss', top.label).score,
  )
  assert.ok(
    scoreWonderhopsAnswer(prompt, 'past', oldest.label).score >=
      scoreWonderhopsAnswer(prompt, 'past', newest.label).score,
  )
  assert.ok(
    scoreWonderhopsAnswer(prompt, 'future', newest.label).score >=
      scoreWonderhopsAnswer(prompt, 'future', oldest.label).score,
  )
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
