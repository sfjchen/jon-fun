/**
 * World Warp daily page: loads the archived Pacific-day edition on the server and renders
 * the native WorldWarpPlay client component.
 */

import Link from 'next/link'
import WorldWarpPlay from '@/components/daily/WorldWarpPlay'
import { siteDay, validDay } from '@/lib/daily'
import { worldWarpForDay } from '@/lib/daily/world-warp'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'World Warp' }

export default async function WorldWarpPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const params = await searchParams
  const rawDay = params.d?.trim()
  const day = rawDay || siteDay()

  let puzzle = null
  let loadFailed = false
  if (validDay(day)) {
    try {
      puzzle = await worldWarpForDay(day)
    } catch {
      loadFailed = true
    }
  }

  if (!puzzle) {
    return (
      <div className="ww-stage">
        <div className="ww-summary-card mx-auto my-12 max-w-xl text-center">
          <h1 className="mb-2 text-2xl font-bold">World Warp</h1>
          <p className="mb-6 text-sm" style={{ color: 'var(--muted)' }}>
            {!validDay(day)
              ? `Invalid World Warp date (${day}).`
              : loadFailed
                ? `Could not load World Warp edition for ${day}.`
                : `No World Warp edition is archived for ${day} yet.`}
          </p>
          <Link href="/games/daily-collection" className="ww-btn">
            Back to Daily
          </Link>
        </div>
      </div>
    )
  }

  return <WorldWarpPlay puzzle={puzzle} />
}
