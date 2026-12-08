/** Checks the seasonal phases, snow pile growth, ball drop timing in Pacific time and the banner pun banks. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ballProgress,
  countdownText,
  decemberExtras,
  headerCountdown,
  holidayOn,
  pileTarget,
  seasonAt,
  yearThemeAt,
} from '../src/lib/season'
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
      const len = typeof q === 'string' ? q.length : q.q.length + 1 + q.a.length
      assert.ok(len <= 110, typeof q === 'string' ? q : q.q)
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

test('a holiday shows its best pun on the day and its second on the eve, and a holiday on the day beats an eve', () => {
  for (const y of [2026, 2027, 2028]) {
    const pick = (iso: string) => seasonQuip(new Date(iso), 'christmas', new Date(y, 11, 1))
    assert.equal(pick(`${y}-12-01T12:00:00`), QUIPS.christmas[0])
    assert.equal(pick(`${y}-12-22T12:00:00`), QUIPS.christmas[21 % QUIPS.christmas.length])
    assert.equal(pick(`${y}-12-23T12:00:00`), QUIPS.christmasEve[1])
    assert.equal(pick(`${y}-12-24T12:00:00`), QUIPS.christmasEve[0])
    assert.equal(pick(`${y}-12-25T12:00:00`), QUIPS.christmasDay[0])
    const nye = (d: number) => seasonQuip(new Date(y, 11, d, 12), 'nye', new Date(y, 11, 26))
    assert.deepEqual([26, 27, 28, 29, 30, 31].map(nye), QUIPS.nye.slice(0, 6))
    const may = (d: number) => seasonQuip(new Date(y, 4, d, 12), 'spring', new Date(y, 2, 20))
    assert.deepEqual([may(3), may(4)], [QUIPS.may4th[1], QUIPS.may4th[0]])
  }
})

test('the year runs base seasons broken up by holidays, and December keeps its own season', () => {
  const id = (iso: string) => yearThemeAt(at(iso))?.id
  assert.equal(id('2026-12-07T12:00:00'), undefined)
  assert.equal(id('2027-01-02T09:00:00'), 'winter')
  assert.equal(id('2027-01-29T12:00:00'), 'puzzleDay')
  assert.equal(id('2027-02-06T12:00:00'), 'lunarNewYear')
  assert.equal(id('2027-02-12T12:00:00'), 'lunarNewYear')
  assert.equal(id('2027-02-14T12:00:00'), 'valentine')
  assert.equal(id('2027-02-13T12:00:00'), 'valentine')
  assert.equal(id('2027-02-05T12:00:00'), 'lunarNewYear')
  assert.equal(id('2027-03-13T12:00:00'), 'winter')
  assert.equal(id('2027-03-27T12:00:00'), 'easter')
  assert.equal(id('2027-06-19T12:00:00'), 'juneteenth')
  assert.equal(id('2027-07-03T12:00:00'), 'july4')
  assert.equal(id('2027-10-22T12:00:00'), 'fall')
  assert.equal(id('2027-03-20T12:00:00'), 'spring')
  assert.equal(id('2027-03-28T12:00:00'), 'easter')
  assert.equal(id('2027-05-09T12:00:00'), 'mothersDay')
  assert.equal(id('2027-06-20T12:00:00'), 'fathersDay')
  assert.equal(id('2027-07-04T12:00:00'), 'july4')
  assert.equal(id('2027-08-02T12:00:00'), 'eclipse')
  assert.equal(id('2027-08-12T12:00:00'), 'perseids')
  assert.equal(id('2027-09-22T12:00:00'), 'fall')
  assert.equal(id('2027-10-28T12:00:00'), 'diwali')
  assert.equal(id('2027-10-31T12:00:00'), 'halloween')
  assert.equal(id('2027-11-25T12:00:00'), 'thanksgiving')
  assert.equal(yearThemeAt(at('2027-10-26T12:00:00'))?.start.getDate(), 26)
  assert.deepEqual(decemberExtras(at('2026-12-07T12:00:00')), ['hanukkah'])
  assert.deepEqual(decemberExtras(at('2026-12-13T12:00:00')), [])
  assert.deepEqual(decemberExtras(at('2027-12-21T12:00:00')), ['crossword'])
  assert.equal(holidayOn(new Date(2027, 1, 14)), 'valentine')
  assert.equal(holidayOn(new Date(2027, 1, 6)), 'lunarNewYear')
  assert.equal(holidayOn(new Date(2027, 1, 7)), null)
  assert.deepEqual(decemberExtras(at('2028-01-01T12:00:00')), ['hanukkah'])
})

test('a holiday takes the pun line on its day and eve, and a base season runs on into the any-day bank', () => {
  const winter = new Date(2027, 0, 2)
  assert.equal(seasonQuip(new Date(2027, 1, 14), 'valentine', new Date(2027, 1, 14)), QUIPS.valentine[0])
  assert.equal(seasonQuip(new Date(2027, 1, 13), 'winter', winter), QUIPS.valentine[1])
  assert.equal(seasonQuip(new Date(2027, 0, 3), 'winter', winter, 0, true), QUIPS.winter[1])
  const lnyEve = new Date(2029, 1, 12)
  const lny = (d: number) => seasonQuip(new Date(2029, 1, d), 'lunarNewYear', lnyEve, 0, false, true)
  assert.deepEqual([12, 13, 14].map(lny), [QUIPS.lunarNewYear[1], QUIPS.lunarNewYear[0], QUIPS.valentine[0]])
  const tg = (d: number) => seasonQuip(new Date(2027, 10, d), 'thanksgiving', new Date(2027, 10, 22), 0, false, true)
  const bank = QUIPS.thanksgiving
  assert.deepEqual(
    [22, 23, 24, 25, 26].map(tg),
    [2, 3, 1, 0, 4].map((i) => bank[i % bank.length]),
  )
  const n = QUIPS.winter.length
  assert.equal(seasonQuip(new Date(2027, 0, 2 + n), 'winter', winter, 0, true), QUIPS.general[0])
})
