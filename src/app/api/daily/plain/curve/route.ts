/**
 * Relays playplain.app's public altitude histogram for a day, so the Plain player can rank a finished flight among
 * the day's players for its share text, as the publisher's own share does. playplain.app sends no CORS headers.
 */

import { NextResponse } from 'next/server'
import { validDay } from '@/lib/daily'

/** Answers `?d=<day>` with the publisher's `{ status, binSize, histogram }`, cached for 5 minutes. */
export async function GET(req: Request) {
  const d = new URL(req.url).searchParams.get('d') ?? ''
  if (!validDay(d)) return NextResponse.json({ error: 'Invalid date' }, { status: 400 })
  try {
    const res = await fetch('https://playplain.app/api/curve/' + d, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error('Plain curve returned HTTP ' + res.status)
    const { status, binSize, histogram } = await res.json()
    if (typeof status !== 'string' || typeof binSize !== 'number' || !Array.isArray(histogram))
      throw new Error('Unexpected Plain curve')
    return NextResponse.json({ status, binSize, histogram }, { headers: { 'Cache-Control': 'public, max-age=300' } })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Curve unavailable' }, { status: 503 })
  }
}
