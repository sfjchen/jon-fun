import type { Metadata } from 'next'
import { GamesBoard } from '@/components/GamesBoard'
import { ScoresHub } from '@/components/Scores'

export const metadata: Metadata = { title: 'Leaderboard' }

/**
 * Shows the Daily or Beta leaderboard, or the Anytime games one for ?shelf=any (also its older ?tab= addresses).
 */
export default async function LeaderboardsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; shelf?: string }>
}) {
  const { tab, shelf } = await searchParams
  return shelf === 'any' || tab === 'games' || tab === 'multiplayer' ? <GamesBoard /> : <ScoresHub />
}
