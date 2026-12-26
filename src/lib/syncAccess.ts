/**
 * Server-side sync access shared by Daily Learn, Notes and the Reader shelf.
 * The sync key is the account: whoever sends it reads and writes its rows. Device-only data lives under the
 * device ID. The owner key (OWNER_SYNC_KEY env var) unlocks owner-only features.
 */
import { supabaseAdmin } from '@/lib/supabase'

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
 * Resolves the user_id for a request, its sync key or device ID, or a 400 error when it is missing.
 */
export function resolveSyncUser(
  userId: string | null | undefined,
): { uid: string } | { error: string; status: number } {
  const uid = (userId ?? '').trim()
  return uid ? { uid } : { error: 'userId required', status: 400 }
}

/** Reports whether the request carries the owner key (gates Notes AI and Reader shelf edits). Unset, nobody is. */
export function isOwnerKey(userId: string | null | undefined): boolean {
  const owner = process.env.OWNER_SYNC_KEY?.trim()
  return !!owner && (userId ?? '').trim() === owner
}
