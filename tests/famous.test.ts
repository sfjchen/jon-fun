/** Checks exact-date sheet loading and replay on a synthetic Who’s More Famous? edition. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { famousForDay } from '../src/lib/daily/famous'
import { VERIFIERS } from '../src/lib/daily/verify'
import { famousRunKey, famousShareText, famousTrendPath, famousWinner, replayFamous } from '../src/lib/famous'
import { famousEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/famous-synthetic.json'

const winners = ['copper', 'silver', 'silver', 'gold', 'gold']
const misses = ['iron', 'iron', 'tin', 'tin', 'zinc']
const puzzle = famousEdition.parse(synthetic.payload)

test('Famous scores the greater total in each adjacent pair and rejects out-of-round picks', () => {
  assert.equal(replayFamous(puzzle, winners), 5)
  assert.equal(replayFamous(puzzle, misses), 0)
  assert.equal(replayFamous(puzzle, [...winners.slice(0, 3), ...misses.slice(3)]), 3)
  assert.match(String(replayFamous(puzzle, winners.slice(0, 4))), /five picks/)
  assert.match(String(replayFamous(puzzle, [...winners.slice(0, 4), 'silver'])), /does not belong/)
})

test('Famous refuses ambiguous pairs and incomplete sheets', () => {
  const tied = structuredClone(synthetic)
  tied.payload.chain[1]!.total = tied.payload.chain[0]!.total
  assert.throws(() => validatePublisherEdition('famous', synthetic.sourceDate, tied))
  const incomplete = structuredClone(synthetic)
  incomplete.payload.chain.pop()
  assert.throws(() => validatePublisherEdition('famous', synthetic.sourceDate, incomplete))
})

test('Famous verifier scores only the requested archived sheet', async (t) => {
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const check = VERIFIERS.famous
  assert.equal(check.moves.safeParse(winners.slice(1)).success, false)
  const parsed = check.moves.parse(winners)
  assert.deepEqual(await check.check(synthetic.sourceDate, parsed as never, {}), {
    score: 5,
    stats: { n: 5, max: 5, solved: true, sourceDate: synthetic.sourceDate, puzzleId: synthetic.editionId },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/famous/' + synthetic.sourceDate + '.json',
  )
  const loaded = await famousForDay(synthetic.sourceDate)
  assert.deepEqual(
    loaded.chain,
    synthetic.payload.chain.map((topic) => ({
      ...topic,
      image: { ...topic.image, src: new URL(topic.image.src, synthetic.sourceUrl).toString() },
    })),
  )
  const mixed = structuredClone(synthetic)
  mixed.payload.chain[0]!.image.src = 'https://cdn.example/custom.png'
  archive.mock.mockImplementation(async () => Response.json(mixed))
  assert.equal((await famousForDay(synthetic.sourceDate)).chain[0]!.image.src, 'https://cdn.example/custom.png')
  archive.mock.mockImplementation(async () => Response.json(synthetic))
  await assert.rejects(famousForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(famousForDay('2000-01-02'), /not released yet/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 500 }))
  await assert.rejects(famousForDay('2000-01-02'), /Could not load/)
})

test('Famous helpers format keys, share text and trend paths', () => {
  assert.equal(famousRunKey('2026-10-01'), 'famous:v1:2026-10-01:2026-10-01')
  assert.equal(famousWinner(puzzle.chain[0]!, puzzle.chain[1]!).id, 'copper')
  assert.equal(
    famousShareText({ ...puzzle, date: synthetic.sourceDate, editionId: synthetic.editionId }, [
      ...winners.slice(0, 3),
      ...misses.slice(3),
    ]),
    `Who’s More Famous? #${synthetic.editionId} · ${synthetic.sourceDate}\n🟩🟩🟩🟥🟥\n3/5 · sfjc.dev/games/famous`,
  )
  const path = famousTrendPath([0, 5, 10], 10, 120, 60, 10)
  assert.equal(path, 'M10.0,50.0 L60.0,30.0 L110.0,10.0')
})
