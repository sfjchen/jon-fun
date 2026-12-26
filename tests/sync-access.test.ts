/**
 * Checks which keys open the owner's account and what each device gets back when it links.
 */
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://localhost'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test'
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test'

const load = () => import('../src/lib/syncAccess')
beforeEach(() => {
  process.env.OWNER_SYNC_KEY = 'private-key'
})

test('only the private key opens the owner account', async () => {
  const { isOwnerKey, resolveSyncUser } = await load()
  assert.deepEqual(resolveSyncUser(' private-key '), { uid: 'sfjc' })
  assert.ok(isOwnerKey('private-key'))
  for (const k of ['sfjc', ' sfjc ', 'owner link']) {
    assert.equal(isOwnerKey(k), false)
    assert.equal((resolveSyncUser(k) as { status: number }).status, 401)
  }
  assert.deepEqual(resolveSyncUser('someone'), { uid: 'someone' })
  assert.equal((resolveSyncUser('') as { status: number }).status, 400)
})

test('nobody is the owner while the key is unset', async () => {
  const { isOwnerKey, linkKey, resolveSyncUser } = await load()
  process.env.OWNER_SYNC_KEY = ''
  assert.equal(isOwnerKey(''), false)
  assert.equal((resolveSyncUser('sfjc') as { status: number }).status, 401)
  assert.deepEqual(linkKey('sfjc', 'owner link'), { key: 'sfjc', link: '' })
})

test('a device ID never brings back the owner key', async () => {
  const { linkKey } = await load()
  assert.deepEqual(linkKey('private-key', null), { key: 'private-key', link: 'owner link' })
  for (const prev of [null, 'sfjc', 'owner link', 'someone'])
    assert.deepEqual(linkKey('sfjc', prev), { key: 'sfjc', link: '' })
  for (const prev of ['sfjc', 'owner link']) assert.deepEqual(linkKey('', prev), { key: '', link: '' })
  assert.deepEqual(linkKey('', 'someone'), { key: 'someone', link: 'someone' })
  assert.deepEqual(linkKey('other', 'owner link'), { key: 'other', link: 'other' })
})
