/** Checks the Daily Riddle schedule: every riddle once per cycle, and difficulty rising from Monday to Sunday. */

import assert from 'node:assert/strict'
import test from 'node:test'
import { RIDDLE_EPOCH, RIDDLES, riddleFor } from '../src/lib/riddle'
import { shiftDay } from '../src/lib/daily'

test('Daily Riddle uses each riddle once per cycle and ramps difficulty through the week', () => {
  const days = Math.ceil(RIDDLES.length / 7) * 7
  const ids = new Set<string>()
  const avg = Array.from({ length: 7 }, () => 0)
  for (let i = 0; i < days; i++) {
    const r = riddleFor(shiftDay(RIDDLE_EPOCH, i))!
    ids.add(r.id)
    avg[i % 7]! += r.difficulty
  }
  assert.equal(ids.size, RIDDLES.length)
  for (let i = 1; i < 7; i++) assert.ok(avg[i]! >= avg[i - 1]!, `day ${i} is not harder than day ${i - 1}`)
  assert.equal(riddleFor(shiftDay(RIDDLE_EPOCH, -1)), null)
  assert.equal(riddleFor(shiftDay(RIDDLE_EPOCH, days))!.id, riddleFor(RIDDLE_EPOCH)!.id)
})

test('Daily Riddle keeps published days on the same riddle when the bank changes', () => {
  const pinned = {
    '2026-11-02': 'countdown-21',
    '2026-11-19': 'tournament-line-up',
    '2026-12-06': 'odds-and-evens-fingers',
    '2026-12-07': 'ms-7seg-19m1e9-mv1',
  }
  for (const [day, id] of Object.entries(pinned)) assert.equal(riddleFor(day)?.id, id, day)
})
