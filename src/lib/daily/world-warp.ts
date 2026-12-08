/**
 * Loads the archived World Warp daily edition for a given Pacific date.
 */
import { readPublisherEdition } from '@/lib/publisher-editions/local'
import type { WorldWarpCountryMeta, WorldWarpPuzzle, WorldWarpRound } from '@/lib/world-warp'

type WorldWarpPayload = {
  countryMeta: Record<string, WorldWarpCountryMeta>
  rounds: WorldWarpRound[]
}

/**
 * Returns the World Warp puzzle for `day`, or null if no edition is archived.
 */
export async function worldWarpForDay(day: string): Promise<WorldWarpPuzzle | null> {
  const sheet = await readPublisherEdition('world-warp', day)
  const payload = sheet?.payload as WorldWarpPayload | undefined
  if (!payload?.rounds?.length) return null
  return {
    day,
    countryMeta: payload.countryMeta ?? {},
    rounds: payload.rounds,
  }
}
