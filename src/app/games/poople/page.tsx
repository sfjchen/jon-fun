/** Poople page: the publisher's dated word ladder in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
export const metadata = { title: 'Poople' }

/**
 * Renders the ladder for the `?d=` day, or today.
 */
export default function Page() {
  return <DailyGame game="poople" />
}
