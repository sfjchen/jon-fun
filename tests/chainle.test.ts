/** Checks Chainle’s scoring against scores recorded from the original, the bundled archive and the server verifier. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { chainleLinks, chainleOutcome, chainlePoints, chainleRelated, chainleSpacePoints } from '../src/lib/chainle-score'
import { chainleForDay, chainleJudge, chainleSpace } from '../src/lib/daily/chainle'
import { VERIFIERS } from '../src/lib/daily/verify'
import recorded from './fixtures/chainle-original-scores.json'
import synthetic from './fixtures/publisher/chainle-synthetic.json'

test('Chainle sends 5 judged rounds after advancing from the last reveal', () => {
  // index-DaGi9Vda.js Pf advances to done, then the final screen calls dm/em with 5 accepted guesses.
  assert.equal(chainleOutcome([1000, 1000, 1000, 1000], false), null)
  assert.equal(chainleOutcome([1000, 1000, 1000, 1000, 0], true), null)
  assert.equal(chainleOutcome([1000, 1000, 1000, 1000, null], false), null)
  assert.deepEqual(chainleOutcome([1000, 1000, 1000, 1000, 0], false), { score: 4000, stats: { n: 5, solved: false } })
  assert.deepEqual(chainleOutcome([1000, 1000, 1000, 1000, 1000], false), { score: 5000, stats: { n: 5, solved: true } })
})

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

test('the word space gives the points chainle.io gave 49 guesses on 2026-11-29 and refuses the words it refused', async () => {
  const space = await chainleSpace()
  for (const [day, round, guess, original] of recorded as [string, number, string, number | string][]) {
    const ours = chainleSpacePoints(space, (await chainleForDay(day)).pairs[round]!, guess)
    if (typeof original === 'number') assert.equal(ours, original, `${day} round ${round + 1} ${guess}`)
    else assert.equal(typeof ours, 'string', `${guess} is refused`)
  }
})

test('an edition from 2026-11-30 is judged by the word space, on the server and in the verifier', async (t) => {
  const { pairs } = await chainleForDay('2026-11-26')
  t.mock.method(globalThis, 'fetch', async () => Response.json({ date: '2026-11-30', pairs }))
  assert.equal((await chainleForDay('2026-11-30')).scoring, 'numberbatch-v1')
  const judged = await chainleJudge('2026-11-30', ['ring', 'Compound', 'data', 'topic', 'activism'])
  assert.deepEqual(judged, [636, 1000, 1000, 707, 1000])
  assert.equal(typeof (await chainleJudge('2026-11-30', ['cages']))[0], 'string')
  const check = VERIFIERS.chainle
  const moves = check.moves.parse(['ring', 'compound', 'data', 'topic', 'activism'])
  assert.deepEqual(await check.check('2026-11-30', moves as never, {}), { score: 4343, stats: { n: 5, solved: false } })
  const refused = check.moves.parse(['ring', 'compound', 'cages', 'topic', 'activism'])
  assert.equal(await check.check('2026-11-30', refused as never, {}), 'Invalid Chainle guess')
})
