/** Statlas page: the daily 3D globe data-trivia game in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'

export const metadata = { title: 'Statlas' }

/** Renders the Statlas edition for the `?d=` day, or today. */
export default function Page() {
  return <DailyGame game="statlas" />
}
