/**
 * Relays playdailyroll.com's public day counts (how many players named each answer), so the Daily Roll player shows
 * the same live rarity, rare picks, Rarest Flake and first finds as the publisher's own page. The publisher reads them
 * from its Supabase `day_summary` function with the publishable key its page ships in `/config.js`.
 */

import { NextResponse } from 'next/server'
import { validDay } from '@/lib/daily'
import { dailyRollForDay } from '@/lib/daily/daily-roll'

const SUPABASE = 'https://evlfeegthrkmjvqvyple.supabase.co'
const PUBLISHABLE_KEY = 'sb_publishable_uHq1ZNvFbOy9anHZfTtysQ_ClLrLi6t'

/** Answers `?d=<day>` with the publisher's `{ players, counts }` for that day's edition, cached for 1 minute. */
export async function GET(req: Request) {
  const d = new URL(req.url).searchParams.get('d') ?? ''
  if (!validDay(d)) return NextResponse.json({ error: 'Invalid date' }, { status: 400 })
  try {
    const { editionId, categoryKey } = await dailyRollForDay(d)
    const res = await fetch(SUPABASE + '/rest/v1/rpc/day_summary', {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ p_n: Number(editionId), p_cat: categoryKey }),
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error('Daily Roll counts returned HTTP ' + res.status)
    const data = await res.json()
    const players = Number(data?.players) || 0
    const counts: Record<string, number> = {}
    for (const [k, v] of Object.entries(data?.counts ?? {})) if (typeof v === 'number') counts[k] = v
    return NextResponse.json({ players, counts }, { headers: { 'Cache-Control': 'public, s-maxage=60, max-age=60' } })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Counts unavailable' }, { status: 503 })
  }
}
