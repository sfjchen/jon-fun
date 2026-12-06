import type { Metadata } from 'next'
import { GamesBoard } from '@/components/GamesBoard'
import { ScoresHub } from '@/components/Scores'

export const metadata: Metadata = { title: 'Leaderboard' }

/**
 * Shows the Daily games leaderboard, or the Anytime games one for ?tab=games (?tab=multiplayer, its old address).
 */
export default async function LeaderboardsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams
  return tab === 'games' || tab === 'multiplayer' ? <GamesBoard /> : <ScoresHub />
}
