/**
 * Edge gate for the public Veridian demo: caps AI calls per visitor before the /veridian rewrite forwards them.
 * Counts live in Supabase (`veridian_demo_hit`), so limits hold across server instances. Allowed requests carry
 * VERIDIAN_PROXY_SECRET so the Veridian origin rejects direct calls that skip this gate.
 */

import { NextResponse, type NextRequest } from 'next/server'
import { paidCapHit } from '@/lib/api-guards'

const CAPS = {
  analyze: { burst: 3, burstMin: 5, daily: 8, noun: 'analyses' },
  chat: { burst: 8, burstMin: 5, daily: 25, noun: 'messages' },
} as const

/**
 * Returns a 429 when the visitor is over a cap, else passes the request on to the rewrite with the proxy secret.
 * Fails open when Supabase is unreachable so the demo never breaks on a counter outage.
 */
export async function proxy(req: NextRequest) {
  const route = req.nextUrl.pathname.endsWith('/analyze') ? 'analyze' : 'chat'
  const cap = CAPS[route]
  const fwd = new Headers(req.headers)
  fwd.set('x-veridian-proxy', process.env.VERIDIAN_PROXY_SECRET ?? '')
  const hit = req.method === 'POST' ? await paidCapHit(req, route, cap) : null
  if (!hit || hit === 'unavailable') return NextResponse.next({ request: { headers: fwd } })
  const label =
    hit === 'burst' ? `${cap.burst} ${cap.noun} per ${cap.burstMin} minutes` : `${cap.daily} ${cap.noun} per day`
  const wait = hit === 'burst' ? `${cap.burstMin} minutes` : 'tomorrow'
  return NextResponse.json({ error: `Public demo limit reached (${label}). Try again in ${wait}.` }, { status: 429 })
}

export const config = {
  matcher: ['/veridian/api/analyze', '/veridian/api/chat'],
}
