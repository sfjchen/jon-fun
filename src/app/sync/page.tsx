/**
 * Sync page: links this device to the player's own sync key, so their games follow them to every phone and computer.
 * The Daily drawer links here next to the player's name.
 */

import type { Metadata } from 'next'
import SyncSettings from '@/components/SyncSettings'

export const metadata: Metadata = { title: 'Sync devices' }

/**
 * Renders the sync key form on the notebook card every inner page uses.
 */
export default function SyncPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="mb-6 font-lora text-2xl font-semibold" style={{ color: 'var(--ink-text)' }}>
        Sync devices
      </h1>
      <div
        className="rounded-lg border p-6"
        style={{ backgroundColor: 'var(--ink-paper)', borderColor: 'var(--ink-border)' }}
      >
        <SyncSettings testIdPrefix="games" />
      </div>
    </div>
  )
}
