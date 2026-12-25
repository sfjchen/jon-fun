import { NextResponse } from 'next/server'
import { dailyPuzzle } from '@/lib/daily/server'
import { playableDay, siteDay } from '@/lib/daily'
import { GAME_IDS, type GameId } from '@/lib/results'
export const maxDuration = 60

/** Checks whether a loader error represents a missing edition for Pyralinks or Wonderhop. */
function isMissingEditionError(game: string, error: unknown): error is Error {
  return (
    (game === 'pyralinks' || game === 'wonderhops') &&
    error instanceof Error &&
    (error as { kind?: unknown }).kind === 'missing-edition'
  )
}

export async function GET(req: Request, { params }: { params: Promise<{ game: string }> }) {
  const { game } = await params
  const requested = new URL(req.url).searchParams.get('d')
  const day = requested ?? siteDay()
  if (!GAME_IDS.includes(game as GameId) || !playableDay(game, day)) {
    return NextResponse.json({ error: 'Invalid game or date' }, { status: 400 })
  }
  try {
    return NextResponse.json(await dailyPuzzle(game as GameId, day), {
      headers: { 'Cache-Control': requested ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store' },
    })
  } catch (e) {
    if (isMissingEditionError(game, e)) {
      return NextResponse.json(
        { error: e.message, missingEdition: true },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Puzzle unavailable' }, { status: 503 })
  }
}
