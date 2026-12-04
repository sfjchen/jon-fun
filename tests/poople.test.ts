/** Checks exact-date sheet loading, one-letter word-ladder validation and par scoring on Poople. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { poopleIsOneLetterDiff, poopleRunKey, poopleShareText, replayPoople } from '../src/lib/poople'
import { poopleForDay } from '../src/lib/daily/poople'
import { VERIFIERS } from '../src/lib/daily/verify'
import { poopleEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/poople-synthetic.json'
import real from './fixtures/publisher/poople-2026-11-29.json'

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
  const parsed = VERIFIERS.poople.moves.parse(['barn', 'born', 'boon', 'boop', 'poop'])
  assert.deepEqual(await VERIFIERS.poople.check(synthetic.sourceDate, parsed as never, {}), {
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
      poopleShareText({ editionId: synthetic.editionId, ...puzzle }, replay),
      'Poople #472 4/4\n⬜⬜⬜⬜\n⬜🟫⬜⬜\n⬜🟫🟫⬜\n⬜🟫🟫🟫\n🟫🟫🟫🟫\n\nsfjc.dev/games/poople',
    )
  }
})

test('Poople accepts long ladders with legal revisits', async (t) => {
  // The publisher's v0 and Enter handler validate only the next step until the first poop.
  t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const backtracks = Array.from({ length: 251 }, () => ['born', 'barn']).flat()
  const path = ['barn', ...backtracks, 'born', 'boon', 'boop', 'poop']
  const moves = VERIFIERS.poople.moves.parse(path)
  const checked = await VERIFIERS.poople.check(synthetic.sourceDate, moves as never, {})
  assert.equal(typeof checked === 'string' ? checked : checked.score, 506)
})

test('Poople replays a real captured sheet (#472, 2026-11-29) against the publisher word list', () => {
  // Checked against the bundle of https://poople.io/ (index-*.js): the day number Zt() is 472 on 2026-11-29 and
  // Wl() returns row 472 of its start-word table, "furl" (not row 471, "trek"); par jt("furl") is 5 in its word list.
  const sheet = poopleEdition.parse(real.payload)
  assert.equal(real.editionId, 472)
  assert.equal(sheet.startWord, 'furl')
  assert.equal(sheet.par, 5)
  assert.equal(sheet.dictionary.length, 2398)
  // The par is the shortest ladder to poop through the list: breadth-first search from poop.
  const dist = new Map([['poop', 0]])
  for (const queue = ['poop']; queue.length;) {
    const word = queue.shift()!
    for (const next of sheet.dictionary) {
      if (!dist.has(next) && poopleIsOneLetterDiff(word, next)) {
        dist.set(next, dist.get(word)! + 1)
        queue.push(next)
      }
    }
  }
  assert.equal(dist.get('furl'), sheet.par)
  // Walk a shortest ladder down the distances.
  const path = ['furl']
  while (path.at(-1) !== 'poop') {
    const here = path.at(-1)!
    path.push(sheet.dictionary.find((w) => poopleIsOneLetterDiff(here, w) && dist.get(w) === dist.get(here)! - 1)!)
  }
  const par = replayPoople(sheet, path)
  assert.deepEqual(typeof par === 'string' ? par : [par.steps, par.overPar], [5, 0])
  // The game ends at the first poop, so a ladder cannot pass through it.
  assert.match(String(replayPoople(sheet, [...path, 'boop', 'poop'])), /after poop/)
  assert.match(String(replayPoople(sheet, ['trek', ...path.slice(1)])), /starting word/)
  assert.equal(
    poopleShareText({ editionId: real.editionId, par: sheet.par }, par as Exclude<typeof par, string>).split('\n')[0],
    'Poople #472 5/5',
  )
})
