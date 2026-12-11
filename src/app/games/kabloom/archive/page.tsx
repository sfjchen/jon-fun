/** Kabloom archive page: past climbs in the published and local archives, in the daily-game header. */

import { readdir } from 'node:fs/promises'
import path from 'node:path'
import DayArchive from '@/components/daily/DayArchive'
import { firstDay, siteDay, validDay } from '@/lib/daily'

export const metadata = { title: 'Kabloom Archive' }
export const dynamic = 'force-dynamic'

/**
 * Lists the captured editions before today, newest first, so the archive links only dates that open and never
 * spoils today's climb.
 */
export default async function Page() {
  const [files, published] = await Promise.all([
    readdir(path.join(process.cwd(), '.publisher-editions', 'kabloom')).catch(() => []),
    fetch('https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/kabloom/dates.json', {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8000),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Kabloom archive index unavailable')
        const dates: unknown = await response.json()
        if (!Array.isArray(dates) || !dates.every(validDay)) throw new Error('Invalid Kabloom archive index')
        return dates as string[]
      })
      .catch(() => null),
  ])
  const today = siteDay()
  const days = [...new Set([...files.map((f) => f.replace(/\.json$/, '')), ...(published ?? [])])]
    .filter((d) => validDay(d) && d >= firstDay('kabloom') && d < today)
    .sort()
    .reverse()
  if (!published && !days.length) return <p role="alert">The Kabloom archive is temporarily unavailable.</p>
  return <DayArchive game="kabloom" days={days} nouns={['climb', 'climbs']} />
}
