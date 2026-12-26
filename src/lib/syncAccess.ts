/**
 * Server-side sync access shared by Daily Learn, Notes and the Reader shelf.
 * The sync key is the account: whoever sends it reads and writes its rows. Device-only data lives under the
 * device ID. The owner key (OWNER_SYNC_KEY env var) unlocks owner-only features and opens the rows saved under
 * OWNER_UID, which is only a row label and never works as a key.
 */
import { supabaseAdmin } from '@/lib/supabase'
import { RETIRED_KEY } from '@/lib/syncIdentity'

/** The user_id the owner's rows are saved under, which is the key before it was made private. */
const OWNER_UID = RETIRED_KEY
/** What sync_devices stores for a device on the owner key, so the key itself stays out of the table. */
export const OWNER_LINK = 'owner link'
export const SYNC_DEVICES_TABLE = 'sync_devices'
/** The HttpOnly cookie that carries a browser's device ID and sync key to /api/sync routes. */
export const SYNC_COOKIE = 'sfjc_ids'
export const OWNER_ONLY = "Only the site owner's sync key can do this. Everything else still works locally."

export type SyncDevice = {
  device_id: string
  sync_key: string | null
  label: string
  last_seen: string
  player_name?: string
  player_group?: string
  /** The name this device played as before an admin renamed it, until the device adopts the new one. */
  player_was?: string | null
  device_kind?: string
}

/** Returns the owner's sync key, or '' when it is unset, in which case nobody is the owner. */
const ownerKey = () => process.env.OWNER_SYNC_KEY?.trim() ?? ''

/** Reports whether a key names the owner's account without being its key: the old public key and the link marker. */
const isRetired = (k: string) => k === RETIRED_KEY || k === OWNER_LINK

/**
 * Returns the key a device holds after it sends `sent`, and the value sync_devices stores for it. A device ID is no
 * proof of who asks, so it never brings back the owner key, only typing the key does. A device that sends the retired
 * key keeps it and links to nothing, so its syncs are refused and its data stays put until the new key is typed.
 */
export function linkKey(
  sent: string | null | undefined,
  prev: string | null | undefined,
): { key: string; link: string } {
  const k = (sent ?? '').trim()
  if (isOwnerKey(k)) return { key: k, link: OWNER_LINK }
  if (isRetired(k)) return { key: k, link: '' }
  const key = k || (prev && !isRetired(prev) ? prev : '')
  return { key, link: key }
}

/**
 * Fetches a device's link row, or null when the device has never linked a key.
 */
export async function getDevice(deviceId: string | null | undefined): Promise<SyncDevice | null> {
  const id = (deviceId ?? '').trim()
  if (!id) return null
  const { data } = await supabaseAdmin.from(SYNC_DEVICES_TABLE).select('*').eq('device_id', id).maybeSingle()
  return (data as SyncDevice | null) ?? null
}

/**
 * Resolves the user_id a request's rows sit under, or an error when the key is missing or retired.
 */
export function resolveSyncUser(
  userId: string | null | undefined,
): { uid: string } | { error: string; status: number } {
  const k = (userId ?? '').trim()
  if (!k) return { error: 'userId required', status: 400 }
  if (isOwnerKey(k)) return { uid: OWNER_UID }
  return isRetired(k) ? { error: 'This sync key was replaced', status: 401 } : { uid: k }
}

/** Reports whether the request carries the owner key (gates Notes AI and Reader shelf edits). */
export function isOwnerKey(userId: string | null | undefined): boolean {
  const owner = ownerKey()
  return !!owner && (userId ?? '').trim() === owner
}
