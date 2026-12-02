/**
 * Saves the original Krillion's player curve through the last hours before its Eastern day ends, since the curve
 * is gone after the reset. Hobby crons fire at an unknown minute of their hour, so every run saves and the last one
 * before the reset wins. /api/cron/daily saves it too. Each run also stores the open day's answer review when it is
 * missing, since the original serves it only until the reset.
 */

import { NextResponse } from 'next/server'
import { cronDenied } from '@/lib/api-guards'
import { captureKrillionDist, krillionReview } from '@/lib/daily/krillion'

export const maxDuration = 60

export async function GET(req: Request) {
  const denied = cronDenied(req)
  if (denied) return denied
  try {
    const distDate = await captureKrillionDist()
    const review = await krillionReview(distDate).then(
      () => 'ok',
      (e) => String(e),
    )
    return NextResponse.json({ ok: true, distDate, review })
  } catch {
    return NextResponse.json({ error: 'Krillion curve capture failed' }, { status: 503 })
  }
}
