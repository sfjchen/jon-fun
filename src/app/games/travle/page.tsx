/** Daily Travle page: the publisher's dated edition in the shared daily shell, with the retired Border hop results. */

import DailyGame from '@/components/daily/DailyGame'
import { RetiredScores } from '@/components/PublisherPlay'
export const metadata = { title: 'Travle' }

/**
 * Renders the edition for the `?d=` day, or today.
 */
export default function Page() {
  return (
    <>
      <DailyGame game="travle" />
      <div className="mx-auto mt-6 w-full max-w-xl">
        <RetiredScores id="travle" />
      </div>
    </>
  )
}
