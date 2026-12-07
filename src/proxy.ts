/**
 * Edge gates for the rewritten sites. Veridian: caps AI calls per visitor before the /veridian rewrite forwards
 * them, with counts in Supabase (`veridian_demo_hit`) so limits hold across server instances, and allowed requests
 * carry VERIDIAN_PROXY_SECRET so the Veridian origin rejects direct calls. Goonies: /goonies and its votes API need
 * the password cookie, pages without it show the password screen, and allowed requests carry GOONIES_KEY, which the
 * static origin requires.
 */

import { NextResponse, type NextRequest } from 'next/server'
import { paidCapHit } from '@/lib/api-guards'
import { GOONIES_COOKIE, gooniesToken } from '@/lib/goonies'

const CAPS = {
  analyze: { burst: 3, burstMin: 5, daily: 8, noun: 'analyses' },
  chat: { burst: 8, burstMin: 5, daily: 25, noun: 'messages' },
} as const

/**
 * Lets a Goonies request through with the origin key when it has the password cookie. Without it, the login API
 * passes, a page shows the password screen in place, and anything else gets a 401.
 */
async function goonies(req: NextRequest) {
  const p = req.nextUrl.pathname
  if (p == '/api/goonies/login') return NextResponse.next()
  if (req.cookies.get(GOONIES_COOKIE)?.value == (await gooniesToken())) {
    const fwd = new Headers(req.headers)
    fwd.set('x-goonies-key', process.env.GOONIES_KEY ?? '')
    return NextResponse.next({ request: { headers: fwd } })
  }
  if (/^\/goonies(\/|\/index\.html)?$/.test(p)) return NextResponse.rewrite(new URL('/goonies-gate', req.url))
  return NextResponse.json({ error: 'Password needed' }, { status: 401 })
}

/**
 * Sends Goonies requests to their gate. For Veridian, returns a 429 when the visitor is over a cap, else passes the
 * request on to the rewrite with the proxy secret, failing open when Supabase is unreachable.
 */
export async function proxy(req: NextRequest) {
  if (/^\/(api\/)?goonies/.test(req.nextUrl.pathname)) return goonies(req)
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
  matcher: ['/veridian/api/analyze', '/veridian/api/chat', '/goonies/:path*', '/api/goonies/:path*', '/api/goonies'],
}
