/** Checks that the daily Connections verifier replays the same tile pool as the player. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dailyPuzzle } from '../src/lib/daily/server'
import { VERIFIERS } from '../src/lib/daily/verify'
import type { ConnectionsProgress, ConnectionsPuzzle } from '../src/lib/connections'

test('Connections accepts only four distinct tiles from groups still on the board', async () => {
  const day = '2023-06-12'
  const { puzzle } = await dailyPuzzle('connections', day)
  const groups = (puzzle as ConnectionsPuzzle).groups.map((g) => g.words)
  const check = (guesses: ConnectionsProgress['guesses']) =>
    VERIFIERS.connections.check(day, { guesses, gaveUp: false } as never, { seconds: 60 })

  assert.equal(
    await check([groups[0]!, [...groups[1]!.slice(0, 3), groups[0]![0]]]),
    'A guess must use four distinct unsolved tiles',
  )
  assert.equal(
    await check([[...groups[0]!.slice(0, 3), 'not a tile']]),
    'A guess must use four distinct unsolved tiles',
  )
  assert.equal(
    await check([[groups[0]![0], ...groups[0]!.slice(0, 3)]]),
    'A guess must use four distinct unsolved tiles',
  )
  const won = await check(groups)
  assert.equal(typeof won === 'string' ? won : won.score, 4)
})
