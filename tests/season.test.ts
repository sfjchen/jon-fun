/** Checks the seasonal phases, snow pile growth, ball drop timing in Pacific time and the banner pun banks. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ballProgress, countdownText, headerCountdown, pileTarget, seasonAt } from '../src/lib/season'
import { QUIPS, dailyQuip, seasonQuip } from '../src/data/season-quips'

process.env.TZ = 'America/Los_Angeles'
const at = (iso: string) => new Date(iso).getTime()

test('phases run Christmas to Dec 25, New Year’s Eve from Dec 26, New Year’s Day until Jan 2 PT', () => {
  assert.equal(seasonAt(at('2026-11-30T23:59:59'))?.phase, undefined)
  assert.equal(seasonAt(at('2026-12-07T12:00:00'))?.phase, 'xmas')
  assert.equal(seasonAt(at('2026-12-25T23:59:59'))?.phase, 'xmas')
  assert.equal(seasonAt(at('2026-12-26T00:00:00'))?.phase, 'nye')
  assert.equal(seasonAt(at('2026-12-31T23:59:59'))?.phase, 'nye')
  assert.equal(seasonAt(at('2027-01-01T00:00:00'))?.phase, 'newyear')
  assert.equal(seasonAt(at('2027-01-01T23:59:59'))?.phase, 'newyear')
  assert.equal(seasonAt(at('2027-01-02T00:00:00')), null)
})

test('the snow pile grows every day through Dec 31', () => {
  const days = [1, 7, 15, 25, 31].map((d) => pileTarget(at(`2026-12-${String(d).padStart(2, '0')}T12:00:00`)))
  for (let i = 1; i < days.length; i++) assert.ok(days[i]! > days[i - 1]!)
})

test('the ball creeps down until the last minute, then lands at midnight', () => {
  const s = seasonAt(at('2026-12-28T00:00:00'))!
  assert.equal(ballProgress(at('2026-12-26T00:00:00'), s), 0)
  const lastMin = ballProgress(at('2026-12-31T23:59:00'), s)
  assert.ok(Math.abs(lastMin - 0.85) < 1e-9)
  assert.ok(ballProgress(at('2026-12-31T23:59:30'), s) > lastMin)
  assert.equal(ballProgress(at('2027-01-01T00:00:00'), s), 1)
  assert.equal(countdownText(at('2026-12-31T23:59:50'), s), '0:10 till 2027')
  assert.equal(countdownText(at('2026-12-29T21:00:00'), s), '2d 3h till 2027')
})

test('every theme has distinct short puns, and the daily pick wraps and steps', () => {
  for (const [theme, bank] of Object.entries(QUIPS)) {
    assert.ok(bank.length >= 2, theme)
    assert.equal(new Set(bank.map((q) => JSON.stringify(q))).size, bank.length, theme)
    for (const q of bank) {
      if (typeof q === 'string') assert.ok(q.length <= 45, q)
      else assert.ok(q.q.length <= 45 && q.a.length <= 30, q.q)
    }
  }
  const len = QUIPS.christmas.length
  assert.equal(dailyQuip('christmas', 0), QUIPS.christmas[0])
  assert.equal(dailyQuip('christmas', len - 1, 1), QUIPS.christmas[0])
  assert.equal(dailyQuip('christmas', -1), QUIPS.christmas[len - 1])
})

test('the header countdown runs to Christmas, then to the new year until its last hour', () => {
  const xmas = seasonAt(at('2026-12-07T12:00:00'))!
  assert.equal(headerCountdown(at('2026-12-07T12:00:00'), xmas), '18 days to christmas')
  assert.equal(headerCountdown(at('2026-12-24T12:00:00'), xmas), '1 day to christmas')
  assert.equal(headerCountdown(at('2026-12-25T12:00:00'), xmas), '')
  const nye = seasonAt(at('2026-12-29T21:00:00'))!
  assert.equal(headerCountdown(at('2026-12-29T21:00:00'), nye), '2d 3h till 2027')
  assert.equal(headerCountdown(at('2026-12-31T23:30:00'), nye), '')
})

test('a holiday with 2+ puns takes the eve too, with a different pick, and a holiday on the day beats an eve', () => {
  const pick = (iso: string) => seasonQuip(new Date(iso), 'christmas')
  for (const y of [2026, 2027, 2028]) {
    const eve = pick(`${y}-12-23T12:00:00`)
    const day = pick(`${y}-12-24T12:00:00`)
    assert.ok((QUIPS.christmasEve as readonly unknown[]).includes(eve))
    assert.notEqual(JSON.stringify(eve), JSON.stringify(day))
    assert.ok((QUIPS.christmasEve as readonly unknown[]).includes(day))
    assert.ok((QUIPS.christmasDay as readonly unknown[]).includes(pick(`${y}-12-25T12:00:00`)))
    assert.ok((QUIPS.christmas as readonly unknown[]).includes(pick(`${y}-12-22T12:00:00`)))
    assert.ok((QUIPS.nye as readonly unknown[]).includes(seasonQuip(new Date(`${y}-12-31T12:00:00`), 'nye')))
    const may3 = seasonQuip(new Date(`${y}-05-03T12:00:00`), 'spring')
    const may4 = seasonQuip(new Date(`${y}-05-04T12:00:00`), 'spring')
    assert.ok([may3, may4].every((q) => (QUIPS.may4th as readonly unknown[]).includes(q)))
    assert.notEqual(JSON.stringify(may3), JSON.stringify(may4))
  }
})
