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

export default async function WorldWarpPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string }>
}) {
  const params = await searchParams
  const day = params.d && validDay(params.d) ? params.d : siteDay()
  const puzzle = await worldWarpForDay(day)

  if (!puzzle) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <h1 className="mb-2 text-2xl font-bold">World Warp</h1>
        <p className="mb-6 text-sm text-neutral-600 dark:text-neutral-400">
          No World Warp edition is archived for {day} yet.
        </p>
        <Link
          href="/games/daily-collection"
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
        >
          Back to Daily
        </Link>
      </div>
    )
  }

  return <WorldWarpPlay puzzle={puzzle} />
}
