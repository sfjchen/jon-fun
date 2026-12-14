/**
 * Secret Santa reveal for /sibbos. Each person has a private code; POST {code} answers with only that person's name
 * and who they give to. The codes and the loop live in the SIBBOS_SANTA env var as {"<code>": ["giver", "giftee"]},
 * so the static site never holds the assignments. The proxy already requires the Sibbos password cookie.
 */

import { NextResponse } from 'next/server'
import { paidCapHit } from '@/lib/api-guards'

/**
 * Returns {giver, giftee} for a known code, else 404. Codes ignore case, spaces and dashes. Tries are capped per IP in
 * Supabase (15 per 5 minutes for a house on 1 wifi, 60 a day), failing closed, so nobody can walk the ~1,600 codes.
 */
export async function POST(req: Request) {
  if (await paidCapHit(req, 'sibbos-santa', { burst: 15, burstMin: 5, daily: 60 }))
    return NextResponse.json({ error: 'Too many tries' }, { status: 429 })
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null
  const code =
    typeof body?.code == 'string'
      ? body.code
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 40)
      : ''
  let map: Record<string, [string, string]> = {}
  try {
    map = JSON.parse(process.env.SIBBOS_SANTA ?? '{}')
  } catch {}
  const hit = code && Object.hasOwn(map, code) ? map[code] : null
  if (!hit) return NextResponse.json({ error: 'No match' }, { status: 404 })
  return NextResponse.json({ giver: hit[0], giftee: hit[1] }, { headers: { 'cache-control': 'no-store' } })
}
