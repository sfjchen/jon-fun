/** Checks exact-date sheet loading and replay on a synthetic Fermi edition. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { fermiForDay } from '../src/lib/daily/fermi'
import { VERIFIERS } from '../src/lib/daily/verify'
import {
  fermiAverageFactor,
  fermiRunKey,
  fermiShareText,
  fermiSide,
  formatFermiFactor,
  parseFermiInput,
  replayFermi,
} from '../src/lib/fermi'
import { fermiEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/fermi-synthetic.json'

const exact = [100, 1000, 50]
const puzzle = fermiEdition.parse(synthetic.payload)

test('Fermi scores geometric mean error factors and rejects invalid guesses', () => {
  assert.deepEqual(replayFermi(puzzle, exact), {
    score: 100,
    average: 1,
    factors: [1, 1, 1],
    sides: ['exact', 'exact', 'exact'],
  })
  const mixed = replayFermi(puzzle, [200, 250, 50])
  assert.ok(typeof mixed !== 'string')
  assert.deepEqual(mixed.factors, [2, 4, 1])
  assert.deepEqual(mixed.sides, ['high', 'low', 'exact'])
  assert.equal(mixed.score, 200)
  assert.equal(fermiAverageFactor([2, 2000, 2]), Number((10 ** ((Math.log10(2) + 3 + Math.log10(2)) / 3)).toFixed(15)))
  assert.match(String(replayFermi(puzzle, [100, 1000])), /three guesses/)
  assert.match(String(replayFermi(puzzle, [100, 0, 50])), /positive numbers/)
  assert.match(String(replayFermi(puzzle, [100, Number.NaN, 50])), /positive numbers/)
})

test('Fermi refuses incomplete sheets and non-positive answers', () => {
  const badAnswer = structuredClone(synthetic)
  badAnswer.payload.rounds[0]!.answer = 0
  assert.throws(() => validatePublisherEdition('fermi', synthetic.sourceDate, badAnswer))
  const incomplete = structuredClone(synthetic)
  incomplete.payload.rounds.pop()
  assert.throws(() => validatePublisherEdition('fermi', synthetic.sourceDate, incomplete))
})

test('Fermi verifier scores only the requested archived sheet', async (t) => {
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  assert.equal(VERIFIERS.fermi.moves.safeParse([100, 1000]).success, false)
  assert.equal(VERIFIERS.fermi.moves.safeParse([100, -5, 50]).success, false)
  const parsed = VERIFIERS.fermi.moves.parse(exact)
  assert.deepEqual(await VERIFIERS.fermi.check(synthetic.sourceDate, parsed as never, {}), {
    score: 100,
    stats: { n: 3, solved: true, sourceDate: synthetic.sourceDate, puzzleId: synthetic.editionId },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/fermi/' + synthetic.sourceDate + '.json',
  )
  assert.deepEqual((await fermiForDay(synthetic.sourceDate)).rounds, synthetic.payload.rounds)
  await assert.rejects(fermiForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(fermiForDay('2000-01-02'), /No Fermi edition/)
})

test('Fermi helpers format keys, sides, factors and share text', () => {
  assert.equal(parseFermiInput('1,500'), 1500)
  assert.equal(parseFermiInput('2.5k'), 2500)
  assert.equal(parseFermiInput('1.2M'), 1_200_000)
  assert.equal(parseFermiInput('1e4'), 10_000)
  assert.equal(parseFermiInput('0'), null)
  assert.equal(parseFermiInput('-5'), null)
  assert.equal(parseFermiInput('abc'), null)
  assert.equal(fermiRunKey('2026-07-27'), 'fermi:v1:2026-07-27:2026-07-27')
  assert.equal(fermiSide(150, 100), 'high')
  assert.equal(fermiSide(50, 100), 'low')
  assert.equal(fermiSide(100, 100), 'exact')
  assert.equal(formatFermiFactor(1), '1.00×')
  assert.equal(formatFermiFactor(12.34), '12.3×')
  assert.equal(formatFermiFactor(123.6), '124×')
  assert.equal(
    fermiShareText({ ...puzzle, editionId: synthetic.editionId }, [200, 250, 50]),
    `Fermi · No. ${synthetic.editionId}\n01 ↑ 2.00×\n02 ↓ 4.00×\n03 = 1.00×\n─────────\n2.00× score\nsfjc.dev/games/fermi`,
  )
})
