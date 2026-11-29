/** Checks Chainle’s versioned partial credit against the bundled archive and the server verifier. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { chainleLinks, chainlePoints, chainleRelated } from '../src/lib/chainle-score'
import { chainleForDay } from '../src/lib/daily/chainle'
import { VERIFIERS } from '../src/lib/daily/verify'
import synthetic from './fixtures/publisher/chainle-synthetic.json'

test('an unlisted guess needs a positive archive link to every clue and cannot repeat a clue', () => {
  const pairs = [
    { anchors: ['first'], answers: [{ word: ' shared ', points: 1000 }], accepted: [] },
    {
      anchors: ['second'],
      answers: [{ word: ' SHARED', points: 1000 }],
      accepted: [{ word: 'rejected', points: 0 }],
    },
    { anchors: ['first', 'second'], answers: [{ word: 'exact', points: 1000 }], accepted: [] },
  ]
  const links = chainleLinks([{ date: synthetic.sourceDate, pairs }])
  const round = pairs[2]!
  const scored = { ...round, related: chainleRelated(round, links) }
  assert.equal(chainlePoints(scored, 'shared'), 500)
  assert.equal(chainlePoints(scored, 'first'), 0)
  assert.equal(chainlePoints(scored, 'rejected'), 0)
  assert.equal(links.get('second')?.has('rejected'), false)
  assert.deepEqual(chainleRelated({ ...round, anchors: ['shared', 'first'] }, links), [])
})

test('the versioned fixture scores on the server and preserves published scores', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const loaded = await chainleForDay(synthetic.sourceDate)
  const round = loaded.pairs[4]!
  assert.equal(chainlePoints(round, ' CAR '), 500)
  assert.equal(chainlePoints(round, 'taxi'), 1000)
  assert.equal(chainlePoints(round, 'rail'), 0)
  assert.equal(chainlePoints(round, 'carpet'), 0)
  const check = VERIFIERS.chainle
  const moves = check.moves.parse(['cage', 'complex', 'data', 'current', 'car'])
  assert.deepEqual(await check.check(synthetic.sourceDate, moves as never, {}), {
    score: 3750,
    stats: { n: 5, solved: false },
  })
})

test('legacy editions replay with published points only', async () => {
  const legacy = await chainleForDay('2026-11-26')
  assert.equal(chainlePoints(legacy.pairs[4]!, 'activist'), 1000)
  assert.equal(chainlePoints(legacy.pairs[4]!, 'organizer'), 0)
  assert.equal('related' in legacy.pairs[4]!, false)
})
