/** Checks the seasonal phases, snow pile growth, ball drop timing in Pacific time and the banner pun banks. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ballProgress, countdownText, pileTarget, seasonAt } from '../src/lib/season'
import { NEW_YEAR, NYE, XMAS, XMAS_DAY, XMAS_EVE, quipAt } from '../src/data/season-quips'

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

test('pun banks cover their windows without repeats and stay short', () => {
  for (const [bank, days, max] of [
    [XMAS, 23, 32],
    [NYE, 6, 32],
    [XMAS_EVE, 1, 45],
    [XMAS_DAY, 1, 45],
    [NEW_YEAR, 1, 45],
  ] as const) {
    assert.ok(bank.length >= days)
    assert.equal(new Set(bank).size, bank.length)
    for (const q of bank) assert.ok(q.length <= max, q)
  }
  assert.equal(quipAt(XMAS, -1), XMAS[XMAS.length - 1])
})
