/** Contexto page: the day's secret word, ranked by meaning, in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
export const metadata = { title: 'Contexto' }

/**
 * Renders the game for the `?d=` day, or today.
 */
export default function Page() {
  return <DailyGame game="contexto" />
}
