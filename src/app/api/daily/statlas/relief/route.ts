/**
 * Relays Statlas height maps from geographido.com/data/geo/stat-globe (both legacy
 * 6-face cube tiles and packed local/<id>.webp + local/sea.webp sheets) without
 * cross-origin canvas restrictions.
 */

import { NextResponse } from 'next/server'
import { resolveStatlasReliefUrl } from '@/lib/statlas'

/** Serves cube-map faces (`?stat=<id>&face=<0..5>`) or packed local sheets (`?stat=<id|sea>&format=local`). */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const url = resolveStatlasReliefUrl(searchParams)
  if (!url) {
    return NextResponse.json({ error: 'Invalid relief tile parameters' }, { status: 400 })
  }
  try {
    const res = await fetch(url, {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 404) {
      return NextResponse.json({ error: 'Relief data not found for this statistic' }, { status: 404 })
    }
    if (!res.ok) {
      return NextResponse.json({ error: 'Relief tile unavailable' }, { status: 503 })
    }
    const buf = await res.arrayBuffer()
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': res.headers.get('content-type') || 'image/webp',
        'Cache-Control': 'public, s-maxage=86400, max-age=86400',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Could not reach relief dataset' }, { status: 503 })
  }
}
