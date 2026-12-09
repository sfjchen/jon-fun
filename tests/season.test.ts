/** Checks the seasonal phases, snow pile growth, ball drop timing in Pacific time and the banner pun banks. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ballProgress,
  countdownText,
  decemberExtras,
  headerCountdown,
  holidayOn,
  seasonAt,
  snowAt,
  PILE_PEAK,
  yearThemeAt,
} from '../src/lib/season'
import { QUIPS, quipsOn } from '../src/data/season-quips'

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

test('the snow pile peaks on Christmas, holds through New Year’s Day and melts away by March', () => {
  const pile = (iso: string) => snowAt(at(`${iso}T12:00:00`)).pile
  const grow = ['2026-12-01', '2026-12-07', '2026-12-15', '2026-12-24', '2026-12-25'].map(pile)
  for (let i = 1; i < grow.length; i++) assert.ok(grow[i]! > grow[i - 1]!)
  assert.equal(pile('2026-12-25'), PILE_PEAK)
  assert.equal(pile('2027-01-01'), PILE_PEAK)
  const melt = ['2027-01-02', '2027-01-20', '2027-02-10', '2027-02-28'].map(pile)
  for (let i = 1; i < melt.length; i++) assert.ok(melt[i]! < melt[i - 1]!)
  assert.equal(pile('2027-03-01'), 0)
  assert.equal(pile('2026-11-30'), 0)
  assert.equal(snowAt(at('2027-02-10T12:00:00')).fall, 0)
  assert.ok(snowAt(at('2026-12-24T12:00:00')).fall > snowAt(at('2026-12-02T12:00:00')).fall)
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

test('every theme has distinct short puns', () => {
  for (const [theme, bank] of Object.entries(QUIPS)) {
    assert.ok(bank.length >= 2, theme)
    assert.equal(new Set(bank.map((q) => JSON.stringify(q))).size, bank.length, theme)
    for (const q of bank) {
      const len = typeof q === 'string' ? q.length : q.q.length + 1 + q.a.length
      assert.ok(len <= 110, typeof q === 'string' ? q : q.q)
    }
  }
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

test('December walks 1 pun a day, and its big days hold a few a tap steps through', () => {
  for (const y of [2026, 2027, 2028]) {
    const on = (m: number, d: number) => quipsOn(new Date(y, m, d))
    assert.deepEqual(on(11, 1), [QUIPS.christmas[0]])
    assert.deepEqual(on(11, 22), [QUIPS.christmas[21 % QUIPS.christmas.length]])
    assert.deepEqual(on(11, 23), [QUIPS.christmas[22 % QUIPS.christmas.length]])
    assert.deepEqual(on(11, 24), QUIPS.christmasEve)
    assert.deepEqual(on(11, 25), QUIPS.christmasDay)
    assert.deepEqual([26, 27, 28, 29, 30].map((d) => on(11, d)[0]), QUIPS.nye.slice(1, 6))
    assert.deepEqual(on(11, 31), [QUIPS.nye[0], ...QUIPS.nye.slice(6)])
    assert.deepEqual(quipsOn(new Date(y + 1, 0, 1)), QUIPS.newYear)
    assert.deepEqual(quipsOn(new Date(y + 1, 4, 4)), QUIPS.may4th)
    assert.equal(quipsOn(new Date(y + 1, 4, 3)).length, 1)
  }
  assert.deepEqual(quipsOn(new Date(2026, 11, 4)), QUIPS.hanukkah)
})

test('the year runs base seasons broken up by holidays, and December keeps its own season', () => {
  const id = (iso: string) => yearThemeAt(at(iso))?.id
  assert.equal(id('2026-12-07T12:00:00'), undefined)
  assert.equal(id('2027-01-02T09:00:00'), 'winter')
  assert.equal(id('2027-01-29T12:00:00'), 'puzzleDay')
  assert.equal(id('2027-02-06T12:00:00'), 'lunarNewYear')
  assert.equal(id('2027-02-12T12:00:00'), 'lunarNewYear')
  assert.equal(id('2027-02-14T12:00:00'), 'valentine')
  assert.equal(id('2027-02-13T12:00:00'), 'winter')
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

test('a run gives its eve the 2nd line and its other days the rest, then the base season, which runs on', () => {
  assert.deepEqual(quipsOn(new Date(2027, 1, 14)), QUIPS.valentine)
  assert.equal(quipsOn(new Date(2027, 1, 13)).length, 1)
  assert.notDeepEqual(quipsOn(new Date(2027, 1, 13)), [QUIPS.valentine[1]])
  assert.deepEqual(quipsOn(new Date(2027, 0, 3)), [QUIPS.winter[1]])
  const lny = (d: number) => quipsOn(new Date(2029, 1, d))[0]
  assert.deepEqual([12, 13, 14].map(lny), [QUIPS.lunarNewYear[1], QUIPS.lunarNewYear[0], QUIPS.valentine[0]])
  const tg = (d: number) => quipsOn(new Date(2027, 10, d))
  const bank = QUIPS.thanksgiving
  assert.deepEqual([22, 23, 24].map((d) => tg(d)), [[bank[2]], [bank[3]], [bank[1]]])
  assert.deepEqual(tg(25), [bank[0]!, ...bank.slice(5)])
  const n = QUIPS.winter.length
  const day = new Date(2027, 0, 2 + n)
  const g = Math.round((Date.UTC(2027, 0, 2 + n) - Date.UTC(2026, 0, 1)) / 86_400_000)
  assert.deepEqual(quipsOn(day), [QUIPS.general[g % QUIPS.general.length]])
})
