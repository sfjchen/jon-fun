/** Checks that Anthropeum finishes after the final reveal and restores older finished runs. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifactRunDone, restoreArtifactRun } from '../src/lib/artifact-scoring'

test('Anthropeum saves the final reveal as in progress until the player advances', () => {
  const guesses = Array.from({ length: 10 }, () => ({ pin: { lat: 0, lon: 0 }, year: 0, total: 1000 }))
  const lastReveal = restoreArtifactRun({ guesses, round: 9 }, 10)
  assert.equal(lastReveal.round, 9)
  assert.equal(artifactRunDone(lastReveal, 10), false)
  assert.equal(artifactRunDone(restoreArtifactRun({ guesses, round: 10 }, 10), 10), true)
  assert.equal(artifactRunDone(restoreArtifactRun(guesses, 10), 10), true)
})
