/** Checks Kabloom judging, score replay and the exact-date loader against the synthetic publisher fixture only. */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import synthetic from './fixtures/publisher/kabloom-synthetic.json'
import { siteDay } from '../src/lib/daily'
import { kabloomForDay } from '../src/lib/daily/kabloom'
import {
  judgeKabloom,
  kabloomClock,
  kabloomHeight,
  kabloomMetres,
  kabloomZone,
  missKabloom,
  replayKabloom,
  type KabloomPuzzle,
} from '../src/lib/kabloom'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import { savePublisherEdition } from '../src/lib/publisher-editions/local'
import { compareResults, formatGameScore, resultLabel, statScore } from '../src/lib/results'

const puzzle = { date: synthetic.sourceDate, editionId: synthetic.editionId, ...synthetic.payload } as KabloomPuzzle
const { complete, spentAnswer } = synthetic.payload.referenceRuns

test('Kabloom replays the reference runs and rejects forged or illegal climbs', () => {
  const moves = (ids: string[], ms = 1000) => ids.map((id) => ({ id, ms }))
  const won = (n: number) => ({ score: n, stats: { n, solved: n === 7, max: 7 } })
  assert.deepEqual(replayKabloom(puzzle, moves(complete.answers)), won(complete.cleared))
  assert.deepEqual(replayKabloom(puzzle, moves(spentAnswer.answers)), won(spentAnswer.cleared))
  assert.deepEqual(replayKabloom(puzzle, []), won(0))
  assert.match(String(replayKabloom(puzzle, [{ id: null, ms: 25000 }])), /ends the climb/)
  assert.match(String(replayKabloom(puzzle, moves(['ember', 'ember']))), /twice/)
  assert.match(String(replayKabloom(puzzle, moves(['twig']))), /does not fit/)
  assert.match(String(replayKabloom(puzzle, moves(['coal'], 25001))), /after its clock/)
  assert.match(String(replayKabloom(puzzle, moves([...complete.answers, 'oak']))), /Too many/)
})

test('Kabloom judges aliases, spent answers, wrong rounds and spelling suggestions', () => {
  assert.deepEqual(judgeKabloom(puzzle, 0, [], '  Glowing EMBER! '), { kind: 'clear', id: 'ember' })
  assert.deepEqual(judgeKabloom(puzzle, 1, ['ember'], 'ember'), { kind: 'spent', id: 'ember' })
  assert.deepEqual(judgeKabloom(puzzle, 0, [], 'oak'), { kind: 'miss', id: 'oak' })
  assert.deepEqual(judgeKabloom(puzzle, 0, [], 'volcano'), { kind: 'unknown' })
  assert.deepEqual(judgeKabloom(puzzle, 4, [], 'birchh'), { kind: 'suggest', id: 'birch', label: 'Birch' })
  assert.deepEqual(judgeKabloom(puzzle, 4, [], 'birchh', true), { kind: 'clear', id: 'birch' })
  // Spending Ember in round 1 leaves round 2 with no unused accepted answer.
  const left = puzzle.rounds[1]!.accepted.filter((id) => !spentAnswer.answers.includes(id))
  assert.equal(left.length, 0)
})

test('Kabloom judges as the original: keys, numeral forms, swaps, part names and spelling allowances', () => {
  const lines = (id: string, label: string, aliases: string[] = []) => ({ id, label, aliases })
  const extra = {
    ...puzzle,
    answers: [
      ...puzzle.answers,
      lines('rocky', 'Rocky II', ['Søren']),
      lines('person:lincoln', 'Abraham Lincoln', ['A. Lincoln']),
      lines('person:ted', 'Ted Kennedy'),
      lines('person:rfk', 'Robert Kennedy'),
      lines('person:george', 'George Washington'),
    ],
    rounds: puzzle.rounds.map((r) => ({
      ...r,
      prompt: 'Name a famous politician.',
      accepted: [...r.accepted, 'rocky', 'person:lincoln', 'person:ted', 'person:rfk', 'person:george'],
    })),
  }
  const judge = (text: string, confirm = false, used: string[] = []) => judgeKabloom(extra, 0, used, text, confirm)
  // Quotes, accents and dots in initials fold away, and "ø", which has no accent mark to drop, reads as a space.
  assert.equal(judge("E'mber").kind, 'clear')
  assert.deepEqual(judge('A. Lincoln'), { kind: 'clear', id: 'person:lincoln' })
  assert.deepEqual(judge('Søren'), { kind: 'clear', id: 'rocky' })
  // A final number in its other form is a suggestion, as is a swap, a part of a name and a long typo.
  assert.deepEqual(judge('rocky 2'), { kind: 'suggest', id: 'rocky', label: 'Rocky II' })
  assert.deepEqual(judge('rocky 2', true), { kind: 'clear', id: 'rocky' })
  assert.deepEqual(judge('ebmer'), { kind: 'suggest', id: 'ember', label: 'Ember' })
  assert.deepEqual(judge('lincoln'), { kind: 'suggest', id: 'person:lincoln', label: 'Abraham Lincoln' })
  assert.deepEqual(judge('abrahm lincln'), { kind: 'suggest', id: 'person:lincoln', label: 'Abraham Lincoln' })
  assert.deepEqual(judge('emer'), { kind: 'suggest', id: 'ember', label: 'Ember' })
  assert.deepEqual(judge('emberxxxxx'), { kind: 'unknown' })
  // A first name many people share, a word of the prompt and a lone clue word never clear.
  assert.deepEqual(judge('george'), { kind: 'unknown' })
  assert.deepEqual(judge('politician'), { kind: 'unknown' })
  // Two accepted answers share a surname, so the first unused one is offered, and a used answer is named as used.
  assert.deepEqual(judge('kennedy'), { kind: 'suggest', id: 'person:ted', label: 'Ted Kennedy' })
  assert.deepEqual(judge('ted kennedy', false, ['person:ted']), { kind: 'spent', id: 'person:ted' })
  assert.deepEqual(judge('kennedy', false, ['person:ted']), {
    kind: 'suggest',
    id: 'person:rfk',
    label: 'Robert Kennedy',
  })
  // A near miss of a wrong-round answer is not offered, it just fails.
  assert.deepEqual(judgeKabloom(extra, 1, [], 'coall'), { kind: 'miss', id: 'coal' })
})

test('Kabloom clock reads first, then answers, and a reload resumes the same wall-clock deadline', () => {
  assert.deepEqual(kabloomClock(puzzle, 0, 500), { reading: 1500, left: 25000 })
  assert.deepEqual(kabloomClock(puzzle, 0, 12000), { reading: 0, left: 15000 })
  assert.deepEqual(kabloomClock(puzzle, 0, 30000), { reading: 0, left: 0 })
})

test('Kabloom loads only the exact archived date, keyed by the Pacific day at New York midnight', async () => {
  const cwd = process.cwd()
  const dir = await mkdtemp(path.join(tmpdir(), 'kabloom-'))
  try {
    process.chdir(dir)
    await savePublisherEdition('kabloom', synthetic.sourceDate, synthetic)
    const loaded = await kabloomForDay(synthetic.sourceDate)
    assert.equal(loaded.editionId, synthetic.editionId)
    assert.equal('referenceRuns' in loaded, false)
    await assert.rejects(kabloomForDay('2000-01-02'), /No Kabloom edition/)
    // 00:30 in New York on Nov 28 is still Nov 27 in the site's Pacific calendar, so Nov 27's edition opens.
    assert.equal(siteDay(new Date('2026-11-28T05:30:00Z')), '2026-11-27')
  } finally {
    process.chdir(cwd)
    await rm(dir, { recursive: true, force: true })
  }
})

test('Kabloom metres days score height by speed, climb on after a miss and rank by metres', () => {
  const ids = [...complete.answers, 'spare']
  const day8: KabloomPuzzle = {
    ...puzzle,
    metres: {},
    rounds: [...puzzle.rounds, { prompt: 'Name a spare.', accepted: ['spare'] }],
  }
  const at = (ms: (number | null)[]) => ms.map((t, i) => ({ id: t === null ? null : ids[i]!, ms: t ?? 25000 }))
  // Expected numbers come from running kabloom.io's own functions on the same clocks.
  assert.equal(kabloomMetres(day8, 0, 0), 100)
  assert.equal(Math.round(kabloomMetres(day8, 7, 25000)), 75)
  assert.equal(kabloomHeight(day8, at(Array(8).fill(2000))).total, 1000)
  assert.equal(kabloomHeight(day8, at(Array(8).fill(25000))).total, 500)
  const mixed = at([1500, 4000, null, 9000, 24000, null, 12345, 3000])
  const climbed = kabloomHeight(day8, mixed)
  assert.deepEqual(climbed, {
    total: 630,
    each: [100, 102, 0, 103, 67, 0, 111, 147],
    marks: ['🔥', '⚡', '💀', '⚡', '🐢', '💀', '⚡', '🔥'],
  })
  assert.equal(
    climbed.each.reduce((t, m) => t + m, 0),
    climbed.total,
  )
  assert.deepEqual(replayKabloom(day8, mixed), { score: climbed.total, stats: { n: 6, solved: false, max: 1000 } })
  assert.match(String(replayKabloom(day8, mixed.slice(0, 7))), /plays every round/)
  assert.deepEqual(
    [0, 199, 200, 999, 1000].map((m) => kabloomZone(m).name),
    ['Jungle Foot', 'Jungle Foot', 'Pine Ridge', 'Dark Crown', 'Dark Crown'],
  )
  // A miss ends a normal climb, and on a metres day only the last round does.
  const open = { moves: [], start: 5, over: false }
  assert.deepEqual(missKabloom(puzzle, open, 7000), { ...open, over: true })
  assert.deepEqual(missKabloom(day8, open, 7000), { moves: [{ id: null, ms: 7000 }], start: null, over: false })
  assert.equal(missKabloom(day8, { ...open, moves: mixed.slice(0, 7) }, 25000).over, true)
  // Boards show and rank metres, and stats across days count the rounds cleared.
  const row = (score: number, n: number) => ({
    game: 'kabloom' as const,
    day: '2026-12-10',
    score,
    stats: { n, max: 1000 },
  })
  assert.equal(resultLabel(row(612, 6)), '612 m')
  assert.ok(compareResults(row(612, 6), row(598, 7)) < 0)
  assert.equal(statScore(row(612, 6)), 6)
  assert.equal(statScore({ game: 'kabloom', day: '2026-12-09', score: 7, stats: { n: 7, max: 8 } }), 7)
})

test('Kabloom takes 7 or 8 rounds, scores a day out of its own count and loads a metres day', async () => {
  const { payload } = synthetic
  const day = synthetic.sourceDate
  const withRounds = (n: number, publisherDay = {}) => ({
    ...synthetic,
    payload: { ...payload, publisherDay, rounds: Array.from({ length: n }, (_, i) => payload.rounds[i % 7]!) },
  })
  for (const n of [7, 8]) assert.doesNotThrow(() => validatePublisherEdition('kabloom', day, withRounds(n)))
  for (const n of [6, 9]) assert.throws(() => validatePublisherEdition('kabloom', day, withRounds(n)))
  assert.equal(resultLabel({ game: 'kabloom', day, score: 7, stats: {} }), '7/7')
  assert.equal(resultLabel({ game: 'kabloom', day, score: 7, stats: { max: 8 } }), '7/8')
  // A best or average spans days of both lengths, so it has no "out of".
  assert.equal(formatGameScore('kabloom', 7), '7')
  const cwd = process.cwd()
  const dir = await mkdtemp(path.join(tmpdir(), 'kabloom-'))
  try {
    process.chdir(dir)
    await savePublisherEdition('kabloom', day, withRounds(8, { test: { start: 'A test day.' } }))
    const loaded = await kabloomForDay(day)
    assert.equal(loaded.rounds.length, 8)
    assert.equal(loaded.intro, 'A test day.')
    await rm(path.join(dir, '.publisher-editions'), { recursive: true })
    await savePublisherEdition('kabloom', day, withRounds(8, { metres: {} }))
    assert.deepEqual((await kabloomForDay(day)).metres, {})
  } finally {
    process.chdir(cwd)
    await rm(dir, { recursive: true, force: true })
  }
})
