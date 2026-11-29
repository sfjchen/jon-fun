/** Perceptle page: the publisher's date-seeded perception tests in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
export const metadata = { title: 'Perceptle' }

/**
 * Renders the tests for the `?d=` day, or today.
 */
export default function Page() {
  return <DailyGame game="perceptle" />
}
