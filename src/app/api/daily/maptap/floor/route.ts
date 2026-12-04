/**
 * Returns the score floor 1 MapTap tap earns in a round, so the player can show the round's real score without
 * downloading the country outlines. The results check works the floors out again by itself.
 */

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { playableDay } from '@/lib/daily'
import { maptapForDay, maptapWithFloors } from '@/lib/daily/maptap'
import { MAPTAP_ROUNDS } from '@/lib/maptap'

const query = z.object({
  d: z.string(),
  r: z.coerce
    .number()
    .int()
    .min(0)
    .max(MAPTAP_ROUNDS - 1),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
})

/** Answers `?d=<day>&r=<round, from 0>&lat=&lng=` with the edition's floor for that tap. */
export async function GET(req: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams))
  if (!parsed.success || !playableDay('maptap', parsed.data.d)) {
    return NextResponse.json({ error: 'Invalid round or tap' }, { status: 400 })
  }
  const { d, r, lat, lng } = parsed.data
  try {
    const { cities, scoring } = await maptapForDay(d)
    const [tap] = await maptapWithFloors({ cities: [cities[r]!], scoring }, [{ lat, lng }])
    return NextResponse.json({ floor: tap!.floor }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Floor unavailable' }, { status: 503 })
  }
}
