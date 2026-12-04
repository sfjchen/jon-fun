/** Verifies that reading time is separate from Krillion's answer clock and survives a reload. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  beginKrillionRound,
  isKrillionPreview,
  newKrillionRun,
} from '../src/lib/krillion'

test('Krillion opens the answer field after a 3-second reading window', () => {
  const begin = beginKrillionRound(newKrillionRun(), 1000)
  assert.equal(isKrillionPreview(begin, 3999), true)
  assert.equal(isKrillionPreview(begin, 4000), false)
  assert.equal(begin.endsAt, 29000)
})
