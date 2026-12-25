/** Contexto archive page: every past edition from the first day, in the daily-game header. */

import DayArchive from '@/components/daily/DayArchive'
import { firstDay, shiftDay, siteDay } from '@/lib/daily'

export const metadata = { title: 'Contexto Archive' }
export const dynamic = 'force-dynamic'

/**
 * Lists every edition before today, newest first, so the archive never spoils today's secret word.
 */
export default function Page() {
  const days: string[] = []
  for (let day = shiftDay(siteDay(), -1); day >= firstDay('contexto'); day = shiftDay(day, -1)) days.push(day)
  return <DayArchive game="contexto" days={days} nouns={['edition', 'editions']} />
}
