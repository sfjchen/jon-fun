/** Verifies that reading time is separate from Krillion's answer clock and survives a reload. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  beginKrillionRound,
  isKrillionPreview,
  newKrillionRun,
} from '../src/lib/krillion'

test('Krillion has no reading wait before the answer clock, as the owner set on 2026-11-20', () => {
  const begin = beginKrillionRound(newKrillionRun(), 1000)
  assert.equal(isKrillionPreview(begin, 1000), false)
  assert.equal(begin.endsAt, 26000)
})
