/**
 * Checks which key is the owner's and what a request's rows sit under.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://localhost'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test'
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test'

test('the owner is whoever sends the key in OWNER_SYNC_KEY', async () => {
  const { isOwnerKey, resolveSyncUser } = await import('../src/lib/syncAccess')
  process.env.OWNER_SYNC_KEY = 'owner-test-key'
  assert.ok(isOwnerKey(' owner-test-key '))
  assert.equal(isOwnerKey('someone'), false)
  assert.deepEqual(resolveSyncUser(' owner-test-key '), { uid: 'owner-test-key' })
  assert.equal((resolveSyncUser('') as { status: number }).status, 400)
  process.env.OWNER_SYNC_KEY = ''
  for (const k of ['', 'owner-test-key', undefined]) assert.equal(isOwnerKey(k), false)
})
