/**
 * Sends finished solo runs of the main-page games (a 24 solve, a SET deck clear) to the Games leaderboard under the
 * device player's name and board group. The server checks each run before it counts.
 */

import { GAME_DONE } from '@/lib/results'
import { getDeviceId, getDevicePlayer } from '@/lib/syncIdentity'

export type SoloRun =
  | { game: '24'; startedAt: string; ms: number; numbers: number[]; expression: string }
  | { game: 'set'; startedAt: string; ms: number; order: number[]; claims: number[][]; hints: number }

/**
 * Posts 1 run in the background and announces a finished SET deck. Without a saved name the run stays off the board, like a
 * Daily score.
 */
export function postSoloRun(run: SoloRun): void {
  // A SET deck clear ends a game. A 24 solve is 1 hand of many, so it never interrupts with a prompt.
  if (run.game === 'set') window.dispatchEvent(new Event(GAME_DONE))
  const player = getDevicePlayer()
  if (!player) return
  void fetch('/api/match-results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({ ...run, ...player, deviceId: getDeviceId() }),
  }).catch(() => {})
}
