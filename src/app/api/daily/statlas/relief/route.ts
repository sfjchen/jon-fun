/**
 * Relays the open-licensed (CC BY / CC0 / public domain) Statlas cube-map height tiles
 * from geographido.com/data/geo/stat-globe so the Statlas 3D globe renders real geographic
 * relief without cross-origin canvas restrictions.
 */

import { NextResponse } from 'next/server'

const STAT_ID_RE = /^[a-z0-9-]+$/
const FACE_RE = /^[0-5]$/

/** Serves `?stat=<id>&face=<0..5>` as an image/webp cube-map face, cached for 24 hours. */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const stat = searchParams.get('stat') ?? ''
  const face = searchParams.get('face') ?? ''
  if (!STAT_ID_RE.test(stat) || !FACE_RE.test(face)) {
    return NextResponse.json({ error: 'Invalid relief tile parameters' }, { status: 400 })
  }
  const url = `https://geographido.com/data/geo/stat-globe/${encodeURIComponent(stat)}/height-256-${face}.webp`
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
