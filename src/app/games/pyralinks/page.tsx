/** Pyralinks page: the publisher's dated pyramid puzzle in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
export const metadata = { title: 'Pyralinks' }

/**
 * Renders the pyramid puzzle for the `?d=` day, or today.
 */
export default function Page() {
  return <DailyGame game="pyralinks" />
}
