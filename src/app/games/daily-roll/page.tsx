/** Daily Roll page: the publisher's dated category in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
export const metadata = { title: 'Daily Roll' }

/**
 * Renders the category for the `?d=` day, or today.
 */
export default function Page() {
  return <DailyGame game="daily-roll" />
}
