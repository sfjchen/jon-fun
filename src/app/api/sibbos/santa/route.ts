/**
 * Secret Santa reveal for /sibbos. Each person has a private code; POST {code} answers with only that person's name
 * and who they give to. The codes and the loop live in the SIBBOS_SANTA env var as {"<code>": ["giver", "giftee"]},
 * so the static site never holds the assignments. The proxy already requires the Sibbos password cookie.
 */

import { NextResponse } from 'next/server'
import { rateLimited } from '@/lib/api-guards'

/**
 * Returns {giver, giftee} for a known code, else 404. Codes ignore case, spaces and dashes.
 */
export async function POST(req: Request) {
  if (rateLimited(req, 'sibbos-santa', 15)) return NextResponse.json({ error: 'Too many tries' }, { status: 429 })
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null
  const code = typeof body?.code == 'string' ? body.code.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40) : ''
  let map: Record<string, [string, string]> = {}
  try {
    map = JSON.parse(process.env.SIBBOS_SANTA ?? '{}')
  } catch {}
  const hit = code && map[code]
  if (!hit) return NextResponse.json({ error: 'No match' }, { status: 404 })
  return NextResponse.json({ giver: hit[0], giftee: hit[1] }, { headers: { 'cache-control': 'no-store' } })
}
