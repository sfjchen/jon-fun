/**
 * Serves dated Crowdict Daily sheets for Noillirk, supporting optional historical `v` boardVersion lookups
 * so completed or resumed runs replay against the exact board version the player originally saw.
 */
import { NextResponse } from 'next/server'
import { playableDay, siteDay } from '@/lib/daily'
import { noillirkForDay } from '@/lib/daily/noillirk'

export const maxDuration = 60

/** Handles GET requests for a dated Noillirk puzzle, optionally pinned to a boardVersion hash. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const requested = params.get('d')
  const version = params.get('v') ?? undefined
  const day = requested ?? siteDay()
  if (!playableDay('noillirk', day)) {
    return NextResponse.json(
      { error: 'Invalid game or date' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  try {
    const puzzle = await noillirkForDay(day, version)
    return NextResponse.json(
      { day, sourceDate: puzzle.date, puzzle },
      {
        headers: {
          'Cache-Control': requested || version ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store',
        },
      },
    )
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Puzzle unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
