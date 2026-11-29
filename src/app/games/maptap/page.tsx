/** Daily MapTap page: the publisher's dated edition in the shared daily shell, with the retired Pin drop results. */

import DailyGame from '@/components/daily/DailyGame'
import { RetiredScores } from '@/components/PublisherPlay'
export const metadata = { title: 'MapTap' }

/**
 * Renders the edition for the `?d=` day, or today.
 */
export default function Page() {
  return (
    <>
      <DailyGame game="maptap" />
      <div className="mx-auto mt-6 w-full max-w-xl">
        <RetiredScores id="maptap" />
      </div>
    </>
  )
}
