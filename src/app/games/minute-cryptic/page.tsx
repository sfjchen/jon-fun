/** Minute Cryptic page: the publisher's daily cryptic clue in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
export const metadata = { title: 'Minute Cryptic' }

/**
 * Renders the daily cryptic clue for the `?d=` day, or today.
 */
export default function Page() {
  return <DailyGame game="minute-cryptic" />
}
