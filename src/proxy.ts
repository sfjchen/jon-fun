/**
 * Edge gates for the rewritten sites. Veridian: caps AI calls per visitor before the /veridian rewrite forwards
 * them, with counts in Supabase (`veridian_demo_hit`) so limits hold across server instances, and allowed requests
 * carry VERIDIAN_PROXY_SECRET so the Veridian origin rejects direct calls. Gated sites (/goonies, /sibbos): each site
 * and its API need that site's password cookie, pages without it show the password screen, and allowed requests carry
 * the site's key, which its static origin requires.
 */

import { NextResponse, type NextRequest } from 'next/server'
import { paidCapHit } from '@/lib/api-guards'
import { env, letIn, type Site } from '@/lib/gated-sites'

const CAPS = {
  analyze: { burst: 3, burstMin: 5, daily: 8, noun: 'analyses' },
  chat: { burst: 8, burstMin: 5, daily: 25, noun: 'messages' },
} as const

/** Returns a path with its %-escapes read, so an escaped file name cannot slip past a check. */
const decoded = (p: string) => {
  try {
    return decodeURIComponent(p)
  } catch {
    return p
  }
}

/**
 * Lets a gated site's request through with the origin key when it has the site's password cookie. Without it, the
 * login API passes, the page shows the password screen in place, and anything else gets a 401.
 */
async function gate(req: NextRequest, site: Site) {
  const p = req.nextUrl.pathname
  if (p == `/api/${site}/login`) return NextResponse.next()
  if (await letIn(req, site)) {
    // the family's Orb Night set holds its answers, and only the server reads it, straight from the origin
    if (/orbs\.json/i.test(decoded(p))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const fwd = new Headers(req.headers)
    fwd.set(`x-${site}-key`, env(site, 'KEY'))
    return NextResponse.next({ request: { headers: fwd } })
  }
  if (new RegExp(`^/${site}(/|/index\\.html)?$`).test(p)) return NextResponse.rewrite(new URL(`/${site}-gate`, req.url))
  return NextResponse.json({ error: 'Password needed' }, { status: 401 })
}

/**
 * Sends gated-site requests to their gate. For Veridian, returns a 429 when the visitor is over a cap, else passes the
 * request on to the rewrite with the proxy secret, failing open when Supabase is unreachable.
 */
export async function proxy(req: NextRequest) {
  const g = /^\/(?:api\/)?(goonies|sibbos)(?:\/|$)/.exec(req.nextUrl.pathname)
  if (g) return gate(req, g[1] as Site)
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
  matcher: [
    '/veridian/api/analyze',
    '/veridian/api/chat',
    '/goonies/:path*',
    '/api/goonies/:path*',
    '/api/goonies',
    '/sibbos/:path*',
    '/api/sibbos/:path*',
    '/api/sibbos',
  ],
}
