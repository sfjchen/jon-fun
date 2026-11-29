import assert from 'node:assert/strict'
import { test } from 'node:test'
import party from '../data/headcount/2026-11-26.json'
import { headcountForDay } from '../src/lib/daily/headcount'
import { headcountEdition, roomPoints } from '../src/lib/headcount'

test('Headcount replays all five rooms and rejects malformed moves', () => {
  const board = headcountEdition.parse(party)
  const perfect = [[44], [1, 2, 0, 3], [3], [1], [46, 22, 32]]
  const invalid = [[101], [0, 0, 2, 3], [-1], [9], [46, 22, 31]]
  for (const [i, q] of board.questions.entries()) {
    assert.equal(roomPoints(q, perfect[i]!), 20)
    assert.equal(roomPoints(q, invalid[i]!), null)
  }
  assert.equal(roomPoints(board.questions[0]!, [37]), 18)
  assert.equal(roomPoints(board.questions[3]!, [0]), 20)
  assert.equal(roomPoints(board.questions[4]!, [36, 32, 32]), 17)
})

test('Headcount loads past parties from publisher-archive and rejects mismatched dates', async (t) => {
  const pastDay = '2000-01-01'
  const pastParty = { ...party, date: pastDay, number: 99 }
  const sheet = {
    format: 'publisher-edition/v1',
    game: 'headcount',
    editionId: 99,
    sourceDate: pastDay,
    sourceUrl: 'https://headcountgame.com/archive/99',
    payload: { date: pastDay, party: pastParty },
  }
  const archive = t.mock.method(globalThis, 'fetch', async () => Response.json(sheet))
  const loaded = await headcountForDay(pastDay)
  assert.equal(loaded.date, pastDay)
  assert.equal(loaded.number, 99)
  assert.equal(
    archive.mock.calls[0]?.arguments[0],
    'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/headcount/' + pastDay + '.json',
  )
  await assert.rejects(headcountForDay('2000-01-02'), /different edition/)
})
