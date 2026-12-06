/**
 * Checks the server checks behind solo runs on the Games leaderboard: 24 answers and SET full-deck replays.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check24 } from '../src/lib/game24'
import { findTriple, isOver, newDeal, removeTriple, replayClear } from '../src/lib/triples'

test('24 answers must use the 4 numbers once and make 24', () => {
  assert.equal(check24('((4 × 6) × (8 - 7))', [4, 6, 8, 7]), null)
  assert.equal(check24('(8 ÷ (3 - (8 ÷ 3)))', [8, 3, 8, 3]), null)
  assert.match(check24('(4 × 6)', [4, 6, 8, 7])!, /provided numbers/)
  assert.match(check24('((4 + 6) + (8 + 7))', [4, 6, 8, 7])!, /evaluate to 24/)
  assert.match(check24('alert(1)', [1, 1, 1, 1])!, /Invalid characters/)
  assert.match(check24('((3 ** 3) - 2) - 1', [3, 3, 2, 1])!, /Invalid characters/)
  assert.match(check24('(2.4 * 10) * 1', [2, 4, 10, 1])!, /Invalid characters/)
})

test('a SET clear replays from its deck order and rejects partial or forged runs', () => {
  const first = newDeal()
  const order = [...first.board, ...first.deck]
  const claims: number[][] = []
  for (let deal = first; !isOver(deal);) {
    const t = findTriple(deal.board)!
    claims.push(t)
    deal = removeTriple(deal, t)
  }
  assert.equal(replayClear(order, claims), true)
  assert.equal(replayClear(order, claims.slice(0, -1)), false)
  assert.equal(replayClear([...order.slice(0, 80), order[0]!], claims), false)
  assert.equal(replayClear(order, [[order[0]!, order[1]!, order[2]!], ...claims]), false)
})
