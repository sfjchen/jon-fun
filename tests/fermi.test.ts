/** Checks Fermi loading, input conversion and replay against synthetic and published rounds. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { fermiForDay } from '../src/lib/daily/fermi'
import { VERIFIERS } from '../src/lib/daily/verify'
import {
  fermiAverageFactor,
  fermiReveal,
  fermiRunKey,
  fermiShareText,
  fermiSide,
  fermiUnit,
  fermiUnitSystem,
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

// Scoring fields from the saved October 26 edition. Prompts are irrelevant to the input rules.
const october26 = {
  ...synthetic,
  editionId: 92,
  sourceDate: '2026-10-26',
  sourceUrl: 'https://fermi.gg/',
  payload: {
    rounds: [
      { id: 'q485', prompt: 'q485', unit: 'pounds', answer: 770 },
      { id: 'q462', prompt: 'q462', unit: 'US dollars', answer: 794000 },
      { id: 'q517', prompt: 'q517', unit: 'minutes', answer: 3208, stopwatch: true },
    ] as const,
  },
}
const [pounds, dollars, minutes] = october26.payload.rounds

test('Fermi matches publisher locale, unit conversion, fixed units and reveal labels', () => {
  assert.equal(fermiUnitSystem(['en-GB', 'en-US'], null), 'imperial')
  assert.equal(fermiUnitSystem(['en-LR'], null), 'imperial')
  assert.equal(fermiUnitSystem(['my-MM'], null), 'imperial')
  assert.equal(fermiUnitSystem(['en-GB'], null), 'metric')
  assert.equal(fermiUnitSystem(['en-US'], 'metric'), 'metric')
  assert.deepEqual(fermiUnit(pounds, 'metric'), { label: 'kilograms', factor: 0.45359237, canSwap: true })
  assert.equal(parseFermiInput('350', pounds, 'metric'), 350 / 0.45359237)
  assert.equal(parseFermiInput('350', pounds, 'imperial'), 350)
  assert.deepEqual(fermiReveal(pounds, 350 / 0.45359237, 'metric'), {
    label: 'Kilograms',
    answer: 349,
    guess: 350,
    swapped: true,
  })
  const fixed = { ...pounds, fixedUnit: true }
  assert.deepEqual(fermiUnit(fixed, 'metric'), { label: 'pounds', factor: 1, canSwap: false })
  assert.equal(parseFermiInput('350', fixed, 'metric'), 350)
  assert.equal(fermiReveal({ ...dollars, unit: 'cards', answer: 1, unitOne: 'card' }, 2, 'metric').label, 'Card')
})

test('Fermi takes positive digits only, with 18 digits for numbers and 6 for the clock', () => {
  for (const input of ['', '0', '-5', '2.5', '1e4', '2k', '1,500', ' 15 ', '1234567890123456789']) {
    assert.equal(parseFermiInput(input, dollars, 'metric'), null, input)
  }
  assert.equal(parseFermiInput('123456789012345678', dollars, 'metric'), Number('123456789012345678'))
  assert.equal(parseFermiInput('532800', minutes, 'metric'), 3208)
  assert.equal(parseFermiInput('30', minutes, 'imperial'), 0.5)
  assert.equal(parseFermiInput('99', minutes, 'imperial'), 99 / 60)
  assert.equal(parseFermiInput('000000', minutes, 'metric'), null)
  assert.equal(parseFermiInput('0532800', minutes, 'metric'), null)
  assert.equal(parseFermiInput('53:28:00', minutes, 'metric'), null)
})

test('Fermi verifier replays the saved October 26 metric and stopwatch guesses', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(october26))
  const moves = [{ input: '175', system: 'metric' }, 794000, { input: '532800', system: 'imperial' }]
  const factor = 770 / (175 / 0.45359237)
  const expected = Math.round(10 ** (Math.log10(factor) / 3) * 100)
  const parsed = VERIFIERS.fermi.moves.parse(moves)
  assert.deepEqual(await VERIFIERS.fermi.check(october26.sourceDate, parsed as never, {}), {
    score: expected,
    stats: { n: 3, solved: false, sourceDate: october26.sourceDate, puzzleId: '92' },
  })
  moves[2] = { input: '5328000', system: 'metric' }
  const invalid = VERIFIERS.fermi.moves.parse(moves)
  assert.match(String(await VERIFIERS.fermi.check(october26.sourceDate, invalid as never, {})), /positive numbers/)
})
