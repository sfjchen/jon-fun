import type { PartyGameKind } from './types'

/** Wall-clock cap for party API calls from the browser (prevents infinite spinners if a route hangs). */
const PARTY_FETCH_TIMEOUT_MS = 25_000

/**
 * `fetch` with timeout; forwards `init.signal` so callers can still abort early (e.g. Playwright / navigation).
 */
export async function partyFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const c = new AbortController()
  const timer = setTimeout(() => c.abort(), PARTY_FETCH_TIMEOUT_MS)
  const outer = init?.signal
  const onOuterAbort = () => c.abort()
  if (outer) {
    if (outer.aborted) {
      clearTimeout(timer)
      throw new DOMException('Aborted', 'AbortError')
    }
    outer.addEventListener('abort', onOuterAbort, { once: true })
  }
  try {
    return await fetch(input, { ...init, signal: c.signal })
  } finally {
    clearTimeout(timer)
    if (outer) outer.removeEventListener('abort', onOuterAbort)
  }
}

export const PARTY_MAX_PLAYERS_DEFAULT = 8

export const PARTY_NAME_MAX_LEN = 24
export const ANSWER_MAX_LEN = 280
export const PARTY_PHASE_SECONDS_DEFAULT = 120
export const PARTY_VOTE_SECONDS_DEFAULT = 90

/** Base point pool per head-to-head matchup (round 1). Round 2 doubles. */
export const QUIPLASH_MATCHUP_POOL_R1 = 1000
export const QUIPLASH_FINAL_POOL = 3000

export function sessionKeyPrefix(kind: PartyGameKind): string {
  if (kind === 'quiplash') return 'party_quiplash'
  if (kind === 'fibbage') return 'party_fibbage'
  if (kind === 'orbs') return 'party_orbs'
  return 'party_eay'
}

export function sessionKeys(kind: PartyGameKind) {
  const p = sessionKeyPrefix(kind)
  return {
    pin: `${p}_pin`,
    playerId: `${p}_playerId`,
    hostId: `${p}_hostId`,
    playerName: `${p}_playerName`,
    seat: `${p}_seat`,
  } as const
}

/**
 * Returns the URL that reads a room. Orb Night adds the viewer's saved seat, since the server hides other players' finds.
 */
export function partyRoomUrl(pin: string, kind: PartyGameKind): string {
  const keys = sessionKeys(kind)
  const id = kind === 'orbs' ? sessionStorage.getItem(keys.playerId) : null
  return `/api/party/rooms/${pin}${id ? `?playerId=${id}&seat=${sessionStorage.getItem(keys.seat) ?? ''}` : ''}`
}

/** Phase a room sits in while 1 request runs a transition's writes (see src/lib/party/room.ts). */
export const TRANSITION_PHASE = 'party_transition'

/** A transition claim older than this is treated as abandoned (its request died), and the host may reset the room. */
export const STUCK_TRANSITION_MS = 60_000
