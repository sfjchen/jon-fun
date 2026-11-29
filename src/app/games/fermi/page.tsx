/** Daily Fermi page: the publisher's dated sheet in the shared daily shell, with the retired Ballpark results. */

import DailyGame from '@/components/daily/DailyGame'
import { RetiredScores } from '@/components/PublisherPlay'
export const metadata = { title: 'Fermi' }

/**
 * Renders the sheet for the `?d=` day, or today.
 */
export default function Page() {
  return (
    <>
      <DailyGame game="fermi" />
      <div className="mx-auto mt-6 w-full max-w-xl">
        <RetiredScores id="fermi" />
      </div>
    </>
  )
}
