/** Checks the same Spelling Bee entry-length limit in the player and the score verifier. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { VERIFIERS } from '../src/lib/daily/verify'
import { check, makePuzzle } from '../src/lib/spelling-bee'

test('Spelling Bee caps entries at 19 letters', () => {
  const max = 'a'.repeat(19)
  const over = max + 'a'
  const puzzle = makePuzzle('abcdefg', [max, over])
  assert.equal(check(max, puzzle, []), null)
  assert.equal(check(over, puzzle, []), 'Too long')
  assert.equal(VERIFIERS.bee.moves.safeParse([max]).success, true)
  assert.equal(VERIFIERS.bee.moves.safeParse([over]).success, false)
})
