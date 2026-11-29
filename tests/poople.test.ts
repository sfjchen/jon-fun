/** Checks exact-date sheet loading, one-letter word-ladder validation and par scoring on Poople. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { poopleIsOneLetterDiff, poopleRunKey, poopleShareText, replayPoople } from '../src/lib/poople'
import { poopleForDay } from '../src/lib/daily/poople'
import { poopleVerifier } from '../src/lib/daily/verify'
import { poopleEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/poople-synthetic.json'

const puzzle = poopleEdition.parse(synthetic.payload)

test('Poople validates one-letter steps, dictionary membership and par delta', () => {
  assert.equal(poopleIsOneLetterDiff('barn', 'born'), true)
  assert.equal(poopleIsOneLetterDiff('barn', 'boon'), false)

  const parRun = replayPoople(puzzle, ['barn', 'born', 'boon', 'boop', 'poop'])
  assert.deepEqual(parRun, {
    steps: 4,
    overPar: 0,
    path: ['barn', 'born', 'boon', 'boop', 'poop'],
  })

  assert.match(String(replayPoople(puzzle, ['bark', 'born', 'boon', 'boop', 'poop'])), /starting word/)
  assert.match(String(replayPoople(puzzle, ['barn', 'born', 'boon', 'boop'])), /end at poop/)
  assert.match(String(replayPoople(puzzle, ['barn', 'boon', 'boop', 'poop'])), /one letter/)
  assert.match(String(replayPoople(puzzle, ['barn', 'zzzz', 'boop', 'poop'])), /not in the Poople word list/)
})

test('Poople loader and verifier validate and score only the requested archived sheet', async (t) => {
  assert.throws(() => validatePublisherEdition('poople', synthetic.sourceDate, { ...synthetic, payload: {} }))
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const parsed = poopleVerifier.moves.parse(['barn', 'born', 'boon', 'boop', 'poop'])
  assert.deepEqual(await poopleVerifier.check(synthetic.sourceDate, parsed as never, {}), {
    score: 4,
    stats: { n: 4, solved: true, sourceDate: synthetic.sourceDate, puzzleId: String(synthetic.editionId) },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/poople/' + synthetic.sourceDate + '.json',
  )
  const loaded = await poopleForDay(synthetic.sourceDate)
  assert.equal(loaded.startWord, 'barn')
  await assert.rejects(poopleForDay('2000-01-02'), /different edition/)
})

test('Poople helpers format storage keys and share text', () => {
  assert.equal(poopleRunKey('2026-11-29'), 'poople:v1:2026-11-29:2026-11-29')
  const replay = replayPoople(puzzle, ['barn', 'born', 'boon', 'boop', 'poop'])
  assert.equal(typeof replay, 'object')
  if (typeof replay !== 'string') {
    assert.equal(
      poopleShareText({ date: synthetic.sourceDate, editionId: synthetic.editionId, ...puzzle }, replay),
      'Poople #472 · 2000-01-01\nBARN → POOP in 4 (par)\nsfjc.dev/games/poople',
    )
  }
})
