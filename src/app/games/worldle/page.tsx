/** Daily Worldle page: the publisher's dated edition in the shared daily shell, with the retired Outline results. */

import DailyGame from '@/components/daily/DailyGame'
import { RetiredScores } from '@/components/PublisherPlay'
export const metadata = { title: 'Worldle' }

/**
 * Renders the edition for the `?d=` day, or today.
 */
export default function Page() {
  return (
    <>
      <DailyGame game="worldle" />
      <div className="mx-auto mt-6 w-full max-w-xl">
        <RetiredScores id="worldle" />
      </div>
    </>
  )
}
