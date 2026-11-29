/** Daily Who’s More Famous? page: the publisher's dated sheet in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
export const metadata = { title: 'Who’s More Famous?' }

/**
 * Renders the sheet for the `?d=` day, or today.
 */
export default function Page() {
  return <DailyGame game="famous" />
}
