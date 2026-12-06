/** Checks exact-date sheet loading, closeness formula, rounding, year/Golden/Finale rules and replay on Plain. */

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PLAIN_MAX_POINTS,
  parsePlainNumber,
  parsePlainRound,
  plainK,
  plainRoundAltitude,
  plainRunKey,
  plainPercentile,
  plainShareText,
  replayPlain,
  scorePlainRound,
} from '../src/lib/plain'
import { plainForDay } from '../src/lib/daily/plain'
import { plainVerifier } from '../src/lib/daily/verify'
import { plainEdition, validatePublisherEdition } from '../src/lib/publisher-editions/formats'
import synthetic from './fixtures/publisher/plain-synthetic.json'
import real1120 from './fixtures/publisher/plain-2026-11-20.json'
import real1019 from './fixtures/publisher/plain-2026-10-19.json'
import real1113 from './fixtures/publisher/plain-2026-11-13.json'
import real1201 from './fixtures/publisher/plain-2026-12-01.json'

const puzzle = plainEdition.parse(synthetic.payload)

test('Plain parses numbers with commas, currency, percents and suffixes', () => {
  assert.equal(parsePlainNumber('7,600'), 7600)
  assert.equal(parsePlainNumber('$499'), 499)
  assert.equal(parsePlainNumber('77.7%'), 77.7)
  assert.equal(parsePlainNumber('2.5k'), 2500)
  assert.equal(parsePlainNumber('1.2 million'), 1200000)
  assert.equal(parsePlainNumber('325M paid memberships'), 325000000)
  assert.equal(parsePlainNumber('333 m'), 333)
  assert.equal(parsePlainNumber('not a number'), null)
})

test('Plain scores worked examples, year rules, Golden Round x2 and altitude sinking', () => {
  // Worked examples from playplain.app/how-to-play (target 6,200 m)
  assert.deepEqual(scorePlainRound(6200, 6190), { points: 125, base: 100, tier: 'Dialed', dialed: true })
  assert.deepEqual(scorePlainRound(6200, 5895), { points: 90, base: 90, tier: 'Close', dialed: false })
  assert.deepEqual(scorePlainRound(6200, 4806), { points: 60, base: 60, tier: 'Warm', dialed: false })
  assert.deepEqual(scorePlainRound(6200, 8849), { points: 49, base: 49, tier: 'Cold', dialed: false })
  assert.deepEqual(scorePlainRound(6200, 1345), { points: 5, base: 5, tier: 'Miss', dialed: false })
  assert.deepEqual(scorePlainRound(6200, null), { points: 0, base: 0, tier: 'Miss', dialed: false })

  // Year rule: exact year = Dialed, <= 3 yr = Close, <= 9 yr = Warm, <= 22 yr = Cold, >= 23 yr = Miss,
  // with base = round(100 * exp(-k * |diff| / 32)) from playplain.app's RevealView scale helper.
  assert.deepEqual(scorePlainRound(1886, 1886, { yearMode: true }), {
    points: 125,
    base: 100,
    tier: 'Dialed',
    dialed: true,
  })
  assert.deepEqual(scorePlainRound(1886, 1887, { yearMode: true }), {
    points: 94,
    base: 94,
    tier: 'Close',
    dialed: false,
  })
  assert.deepEqual(scorePlainRound(1886, 1889, { yearMode: true }), {
    points: 83,
    base: 83,
    tier: 'Close',
    dialed: false,
  })
  assert.deepEqual(scorePlainRound(1886, 1890, { yearMode: true }), {
    points: 78,
    base: 78,
    tier: 'Warm',
    dialed: false,
  })
  assert.deepEqual(scorePlainRound(1886, 1895, { yearMode: true }), {
    points: 57,
    base: 57,
    tier: 'Warm',
    dialed: false,
  })
  assert.deepEqual(scorePlainRound(1886, 1896, { yearMode: true }), {
    points: 54,
    base: 54,
    tier: 'Cold',
    dialed: false,
  })
  assert.deepEqual(scorePlainRound(1886, 1908, { yearMode: true }), {
    points: 25,
    base: 25,
    tier: 'Cold',
    dialed: false,
  })
  assert.deepEqual(scorePlainRound(1886, 1909, { yearMode: true }), {
    points: 24,
    base: 24,
    tier: 'Miss',
    dialed: false,
  })
  assert.equal(scorePlainRound(1886, 1908, { yearMode: true, k: 3.3 }).base, 10)

  // Golden Round doubles points including Dialed bonus (125 * 2 = 250)
  assert.deepEqual(scorePlainRound(499, 499, { golden: true }), {
    points: 250,
    base: 100,
    tier: 'Dialed',
    dialed: true,
  })

  // Altitude sinking: 3 free seconds, 4 m/s after (Denali 12s -> 1,250 - 36 = 1,214 m), at most 108 m a round
  assert.equal(plainRoundAltitude(125, 12), 1214)
  assert.equal(plainRoundAltitude(0, 30), -108)
  assert.equal(plainRoundAltitude(0, 60), -108)
  assert.equal(plainRoundAltitude(0, undefined, true), -108)
  assert.equal(plainRoundAltitude(50, 2), 500)
})

test('Plain parses rounds and replays a full 7-round sheet including Finale candidates', () => {
  const parsed = puzzle.rounds.map((r, i) => parsePlainRound(r, i))
  assert.equal(parsed[0]!.yearMode, true)
  assert.equal(parsed[3]!.golden, true)
  assert.equal(parsed[6]!.finale, true)
  assert.equal(parsed[6]!.kind, 'target')
  assert.equal(parsed[6]!.candidates.length, 4)

  const perfect = replayPlain(puzzle, ['1886', 88, 333, '$499', '7.6k', '325M', 'Brazil'])
  assert.equal(typeof perfect, 'object')
  if (typeof perfect !== 'string') {
    assert.equal(perfect.score, PLAIN_MAX_POINTS)
    assert.equal(perfect.dialedCount, 7)
  }

  const mixed = replayPlain(puzzle, [1886, 88, 333, 499, 7600, 325000000, 'Spain'])
  assert.equal(typeof mixed, 'object')
  if (typeof mixed !== 'string') {
    // 6 * 125 + 125 (Golden) + 86 (Spain) = 961
    assert.equal(mixed.score, 961)
    assert.equal(mixed.rounds[6]!.points, 86)
  }

  assert.match(String(replayPlain(puzzle, [1886])), /seven round guesses/)
  assert.match(String(replayPlain(puzzle, [1886, 88, 333, 499, 7600, 325000000, 'Atlantis'])), /Invalid Plain guess/)
  assert.match(String(replayPlain(puzzle, [999, 88, 333, 499, 7600, 325000000, 'Brazil'])), /Invalid Plain year/)
  assert.match(String(replayPlain(puzzle, [1886.5, 88, 333, 499, 7600, 325000000, 'Brazil'])), /Invalid Plain year/)
})

test('Plain loader and verifier validate and score only the requested archived sheet', async (t) => {
  assert.throws(() =>
    validatePublisherEdition('plain', synthetic.sourceDate, { ...synthetic, payload: { rounds: [] } }),
  )
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(synthetic))
  const guesses = ['1886', 88, 333, '$499', '7.6k', '325M', 'Brazil']
  const parsed = plainVerifier.moves.parse(guesses)
  assert.deepEqual(await plainVerifier.check(synthetic.sourceDate, parsed as never, {}), {
    score: PLAIN_MAX_POINTS,
    stats: {
      n: 7,
      max: PLAIN_MAX_POINTS,
      solved: true,
      sourceDate: synthetic.sourceDate,
      puzzleId: String(synthetic.editionId),
    },
  })
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/plain/' + synthetic.sourceDate + '.json',
  )
  const loaded = await plainForDay(synthetic.sourceDate)
  assert.equal(loaded.parsedRounds.length, 7)
  await assert.rejects(plainForDay('2000-01-02'), /different edition/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(plainForDay('2000-01-02'), /not released yet/)
  archive.mock.mockImplementation(async () => new Response(null, { status: 500 }))
  await assert.rejects(plainForDay('2000-01-02'), /Could not load/)
})

test('Plain helpers format storage keys and share text', () => {
  assert.equal(plainRunKey('2026-11-28'), 'plain:v1:2026-11-28:2026-11-28')
  const replay = replayPlain(puzzle, [1886, 88, 333, 499, 7600, 325000000, 'Spain'])
  assert.equal(typeof replay, 'object')
  if (typeof replay !== 'string') {
    assert.equal(
      plainShareText({ editionId: synthetic.editionId }, replay, 9502),
      'Plain #41 ✈️ 9,502 m\n🎯🎯🎯🎯🎯🎯🟩\nsfjc.dev/games/plain',
    )
    assert.equal(
      plainShareText({ editionId: synthetic.editionId }, replay, 9502, 3),
      'Plain #41 ✈️ 9,502 m\n🎯🎯🎯🎯🎯🎯🟩\n🔥 3-day streak\nsfjc.dev/games/plain',
    )
  }
})

test('Plain reads flight-time target rounds as minutes and scores them like the publisher', () => {
  const round = parsePlainRound(
    {
      prompt: 'Name a capital city about 14h 45m away from London by plane.',
      reveal:
        'Round 4·✈️ Flight Time from London\nName a capital city about 14h 45m away from London by plane.\nTarget14h 45m\n' +
        'Best answer\nPalikir\nDialed\n14h 40m·0.6% under·99 points\nAlso close\nDili\nDialed\n14h 38m·0.82% under·98 points\n' +
        'Majuro\nClose\n14h 57m·1.3% over·97 points\nSouth Tarawa\nClose\n15h 40m·6.2% over·89 points',
    },
    3,
  )
  assert.equal(round.target, 885)
  assert.deepEqual(
    round.candidates.map((c) => [c.name, c.value, scorePlainRound(round.target, c.value).base]),
    [
      ['Palikir', 880, 99],
      ['Dili', 878, 98],
      ['Majuro', 897, 97],
      ['South Tarawa', 940, 89],
    ],
  )
})

/** Reads each answer chip of a target round's reveal: its tier, points and error label ("2.5% under", "2.4× over"). */
function chips(reveal: string) {
  const lines = reveal.split('\n').map((l) => l.trim())
  const out: Array<{ tier: string; points: number; ratio: number }> = []
  lines.forEach((line, i) => {
    if (!/^(Dialed|Close|Warm|Cold|Miss)$/.test(line)) return
    const [, diff = '', pts = ''] = lines[i + 1]!.split('·')
    const p = parseFloat(diff) / 100
    const x = parseFloat(diff)
    const ratio =
      diff === 'Exact'
        ? 1
        : diff.includes('%')
          ? diff.includes('over')
            ? 1 + p
            : 1 - p
          : diff.includes('over')
            ? x
            : 1 / x
    out.push({ tier: line, points: Number(pts.match(/(\d+) point/)![1]), ratio })
  })
  return out
}

test('Plain scores every archived answer chip of two real sheets as the publisher printed it', () => {
  // Checked against playplain.app: tiers use the client's ratio limits (1.1, 1.35, 2) and the 1% Dialed band, K is
  // 3.3 before 2026-10-22 and 2 after (client constants module), and the base points are the printed chip points
  // (the points curve itself runs on the publisher's server). Printed errors are rounded, so points may differ by 1.
  let total = 0
  for (const sheet of [real1019, real1120]) {
    const k = plainK(sheet.sourceDate)
    assert.equal(k, sheet.sourceDate < '2026-10-22' ? 3.3 : 2)
    for (const [i, raw] of plainEdition.parse(sheet.payload).rounds.entries()) {
      const round = parsePlainRound(raw, i, sheet.sourceDate)
      if (round.kind !== 'target') continue
      for (const chip of chips(raw.reveal)) {
        const res = scorePlainRound(round.target, round.target * chip.ratio, { k })
        assert.ok(Math.abs(res.base - chip.points) <= 1, `${sheet.sourceDate} r${i + 1} ${chip.tier} ${chip.points}`)
        total++
      }
    }
  }
  assert.ok(total >= 20)
  // Under K = 2 the same early chip would score 100, not the printed 99 (Amman, 0.19% over a 4M target).
  assert.equal(scorePlainRound(4e6, 4.0076e6, { k: plainK('2026-10-19') }).base, 99)
  assert.equal(scorePlainRound(4e6, 4.0076e6, { k: plainK('2026-11-20') }).base, 100)
})

test('Plain tiers use the ratio limits, not the rounded points', () => {
  assert.equal(scorePlainRound(1000, 1100).tier, 'Close')
  assert.equal(scorePlainRound(1000, 1000 / 1.1).tier, 'Close')
  // 1.1005x rounds to 83 points like a Close answer but is past the 1.1 limit, so it is Warm.
  assert.deepEqual(scorePlainRound(1000, 1100.5), { points: 83, base: 83, tier: 'Warm', dialed: false })
  assert.equal(scorePlainRound(1000, 1350).tier, 'Warm')
  assert.equal(scorePlainRound(1000, 1350.5).tier, 'Cold')
  assert.equal(scorePlainRound(1000, 2000).tier, 'Cold')
  assert.equal(scorePlainRound(1000, 500).tier, 'Cold')
  assert.equal(scorePlainRound(1000, 499).tier, 'Miss')
  // Dialed is within 1% either way, inclusive.
  assert.equal(scorePlainRound(1000, 990).dialed, true)
  assert.equal(scorePlainRound(1000, 1010).dialed, true)
  assert.equal(scorePlainRound(1000, 1010.5).dialed, false)
  // The curve: 100 * exp(-k * |ln ratio|), rounded; 2x away is 25 at k = 2 and 10 at k = 3.3.
  assert.equal(scorePlainRound(1000, 2000).base, 25)
  assert.equal(scorePlainRound(1000, 2000, { k: 3.3 }).base, 10)
  assert.equal(scorePlainRound(1000, 1e9).points, 0)
})

test('Plain replays a real sheet with Golden, year and Finale rounds', () => {
  const sheet = { ...plainEdition.parse(real1120.payload), date: real1120.sourceDate }
  const parsed = sheet.rounds.map((r, i) => parsePlainRound(r, i, sheet.date))
  assert.deepEqual(
    parsed.map((r) => [r.kind, r.golden, r.yearMode, r.finale]),
    [
      ['target', false, false, false],
      ['estimate', false, true, false],
      ['estimate', false, false, false],
      ['estimate', false, true, false],
      ['estimate', true, false, false],
      ['estimate', false, false, false],
      ['target', false, false, true],
    ],
  )
  const exact = replayPlain(sheet, [...parsed.map((r) => r.target)])
  assert.equal(typeof exact, 'object')
  if (typeof exact !== 'string') {
    // 6 Dialed rounds of 125 plus the Golden one doubled: the printed maximum.
    assert.equal(exact.score, PLAIN_MAX_POINTS)
    assert.equal(exact.dialedCount, 7)
  }
  const off = replayPlain(
    sheet,
    parsed.map((r) => (r.yearMode ? r.target + 2 : r.target)),
  )
  if (typeof off !== 'string') {
    // Two years that are 2 years off: Close, round(100 * exp(-2 * 2 / 32)) = 88 base points, no Dialed bonus.
    assert.deepEqual([off.rounds[1]!.tier, off.rounds[3]!.tier, off.dialedCount], ['Close', 'Close', 5])
    assert.deepEqual([off.rounds[1]!.points, off.rounds[3]!.points], [88, 88])
    assert.equal(off.score, PLAIN_MAX_POINTS - 2 * (125 - 88))
  }
})

test('Plain replays a published candidate outside the reveal chips for flight #34', () => {
  // /api/round/answers?puzzleId=2026-11-20&roundIndex=0 lists 287 tours.
  // These entries exercise the publisher's Warm and Miss tiers without storing its catalogue.
  const answerTable = {
    puzzleId: real1120.sourceDate,
    roundIndex: 0,
    categoryId: 'concert-tour-gross',
    answers: [
      {
        id: 'm72-world-tour-metallica',
        name: 'M72 World Tour (Metallica)',
        value: 668400000,
        tier: 'warm',
        points: 79,
        aka: ['M72 Tour', 'Metallica M72 World Tour'],
      },
      {
        id: 'michael-jackson-the-immortal-world-tour-cirque-du-soleil',
        name: 'Michael Jackson: The Immortal World Tour (Cirque du Soleil)',
        value: 371000000,
        tier: 'miss',
        points: 24,
      },
    ],
  }
  const rounds = real1120.payload.rounds.map((round, index) => (index === 0 ? { ...round, answerTable } : round))
  const edition = validatePublisherEdition('plain', real1120.sourceDate, { ...real1120, payload: { rounds } })
  const sheet = { ...plainEdition.parse(edition.payload), date: edition.sourceDate }
  const parsed = sheet.rounds.map((round, index) => parsePlainRound(round, index, sheet.date))
  const moves: (number | string)[] = parsed.map((round) => round.target)
  for (const candidate of answerTable.answers) {
    const result = replayPlain(sheet, moves.with(0, candidate.aka?.[0] ?? candidate.name))
    assert.equal(typeof result, 'object')
    if (typeof result === 'string') assert.fail(result)
    assert.equal(result.rounds[0]?.tier.toLowerCase(), candidate.tier)
    assert.equal(result.rounds[0]?.points, candidate.points)
    assert.equal(result.score, PLAIN_MAX_POINTS - 125 + candidate.points)
  }
  assert.match(String(replayPlain(sheet, moves)), /Invalid Plain guess in round 1/)
  assert.throws(
    () =>
      validatePublisherEdition('plain', real1120.sourceDate, {
        ...real1120,
        payload: { rounds: rounds.with(0, { ...rounds[0]!, answerTable: { ...answerTable, roundIndex: 1 } }) },
      }),
    /different date or round/,
  )
})

test('Plain scores a real percent round on the linear scale and keeps duration rounds on the ratio curve', () => {
  const sheet = { ...plainEdition.parse(real1113.payload), date: real1113.sourceDate }
  const parsed = sheet.rounds.map((r, i) => parsePlainRound(r, i, sheet.date))
  assert.deepEqual(
    parsed.map((r) => [r.yearMode, r.percentMode]),
    [
      [false, false],
      [false, true],
      [false, false],
      [false, false],
      [false, false],
      [true, false],
      [false, false],
    ],
  )
  const nitrogen = parsed[1]!
  const score = (guess: number) => scorePlainRound(nitrogen.target, guess, nitrogen)
  // exp(0.5 / 55) is within 1% of the target, exp(0.6 / 55) is not.
  assert.deepEqual([score(78.6).tier, score(78.7).tier], ['Dialed', 'Close'])
  // Close ends at 55 * ln(1.1) = 5.24 points off.
  assert.deepEqual(score(83.3), { points: 83, base: 83, tier: 'Close', dialed: false })
  assert.equal(score(83.4).tier, 'Warm')
  const moves = parsed.map((r) => r.target)
  assert.match(String(replayPlain(sheet, moves.with(1, 0.5))), /Invalid Plain percent/)
  assert.match(String(replayPlain(sheet, moves.with(1, 101))), /Invalid Plain percent/)
  assert.equal(typeof replayPlain(sheet, moves), 'object')
})

test('Plain replays a live-captured same-day sheet (#45, 2026-12-01) through the verifier', async (t) => {
  validatePublisherEdition('plain', real1201.sourceDate, real1201)
  t.mock.method(globalThis, 'fetch', async () => Response.json(real1201))
  const parsed = plainVerifier.moves.parse([1914, 6, '16.5%', 300, 15, '4.2%', 'Holy See'])
  assert.deepEqual(await plainVerifier.check(real1201.sourceDate, parsed as never, {}), {
    score: PLAIN_MAX_POINTS,
    stats: {
      n: 7,
      max: PLAIN_MAX_POINTS,
      solved: true,
      sourceDate: real1201.sourceDate,
      puzzleId: String(real1201.editionId),
    },
  })
})

test('Plain share text follows the publisher: altitude, marks, Top N% from the curve, streak', () => {
  const replay = { rounds: [{ tier: 'Dialed' }, { tier: 'Close' }, { tier: 'Miss' }] } as never
  const curve = { status: 'ready', binSize: 100, histogram: [10, 30, 40, 20] }
  assert.equal(plainPercentile(curve, 350), 90)
  assert.equal(plainPercentile({ ...curve, status: 'pending' }, 350), null)
  assert.equal(
    plainShareText({ editionId: 45 }, replay, 12345, 3, 90),
    'Plain #45 ✈️ 12,345 m\n🎯🟩🟥\nTop 10% today · 🔥 3-day streak\nsfjc.dev/games/plain',
  )
  assert.equal(
    plainShareText({ editionId: 45 }, replay, -40, 0, 40),
    'Plain #45 ✈️ −40 m\n🎯🟩🟥\nsfjc.dev/games/plain',
  )
})

test('Plain formats the share result of live-captured flight #45 with publisher rounding and grouping', () => {
  const sheet = { ...plainEdition.parse(real1201.payload), date: real1201.sourceDate }
  const flight = { editionId: real1201.editionId }
  const replay = replayPlain(sheet, [1914, 6, '16.5%', 300, 15, '4.2%', 'Holy See'])
  if (typeof replay === 'string') assert.fail(replay)

  const meters = replay.rounds.reduce((sum, round, i) => sum + plainRoundAltitude(round.points, i === 0 ? 3.2 : 3), 0)
  assert.equal(meters, 9999)
  assert.equal(
    plainShareText(flight, replay, meters, 1000, 49.9999999999),
    'Plain #45 ✈️ 9,999 m\n🎯🎯🎯🎯🎯🎯🎯\nTop 50% today · 🔥 1,000-day streak\nsfjc.dev/games/plain',
  )
  for (const [value, formatted] of [
    [9999.5, '10,000 m'],
    [-0.5, '0 m'],
    [-1.5, '−1 m'],
    [NaN, '—'],
    [Infinity, '—'],
    [1.0000000000000001e21, '1,000,000,000,000,000,131,072 m'],
  ] as const) {
    assert.equal(plainShareText(flight, replay, value).split('\n')[0], `Plain #45 ✈️ ${formatted}`)
  }
})
