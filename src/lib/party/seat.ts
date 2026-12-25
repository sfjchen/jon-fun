/**
 * Signs party seats. Player ids are visible to the whole room, so a player proves a seat with this token, which only
 * the server can make and only the seat's own phone receives.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'

/** Returns the token for a player id. */
export const seatToken = (playerId: string): string =>
  createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'local')
    .update(`seat:${playerId}`)
    .digest('base64url')

/** Tells whether a token belongs to a player id. */
export function ownsSeat(playerId: string, token: string | null | undefined): boolean {
  const want = Buffer.from(seatToken(playerId))
  const got = Buffer.from(token ?? '')
  return got.length === want.length && timingSafeEqual(got, want)
}
