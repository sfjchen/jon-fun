/** World Warp page: the daily distorted-map statistic game in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'

export const metadata = { title: 'World Warp' }

/** Renders the World Warp edition for the `?d=` day, or today. */
export default function Page() {
  return <DailyGame game="world-warp" />
}
