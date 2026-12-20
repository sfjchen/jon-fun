/** Wonderhop page: the publisher's dated 4-direction trivia game in the shared daily shell. */

import DailyGame from '@/components/daily/DailyGame'
import './wonderhops.css'

export const metadata = { title: 'Wonderhop' }

/** Renders the Wonderhop edition for the `?d=` day, or today. */
export default function Page() {
  return <DailyGame game="wonderhops" />
}
