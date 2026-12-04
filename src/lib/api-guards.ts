/**
 * Request guards shared by API routes: the bearer check for Vercel cron jobs, a small per-address rate limit kept in
 * 1 server instance, and a durable per-visitor cap kept in Supabase for routes that spend on paid AI calls.
 */

import { NextResponse } from 'next/server'

/**
 * Tells whether a request carries the secret as a bearer token. Fails closed: an unset secret matches no request.
 */
export function hasBearer(req: Request, secret: string | undefined): boolean {
  return Boolean(secret) && req.headers.get('authorization') === `Bearer ${secret}`
}

/**
 * Returns a 401 response unless the request is a Vercel cron call, which carries CRON_SECRET as its bearer token.
 */
export function cronDenied(req: Request): NextResponse | null {
  return hasBearer(req, process.env.CRON_SECRET) ? null : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

const windows = new Map<string, { start: number; count: number }>()

/**
 * Counts a request against its address and tells whether it went over max per minute for the named limit. The
 * counts live in 1 server instance, so this slows a burst from 1 client without being a hard global limit.
 */
export function rateLimited(req: Request, name: string, max: number): boolean {
  const key = `${name}:${req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local'}`
  const now = Date.now(),
    prev = windows.get(key)
  const rate = prev && now - prev.start < 60000 ? prev : { start: now, count: 0 }
  rate.count++
  windows.set(key, rate)
  if (windows.size > 10000) for (const [k, v] of windows) if (now - v.start > 60000) windows.delete(k)
  return rate.count > max
}

/** Per-visitor caps for routes that call paid AI models: a burst window and a daily total. */
export type PaidCap = { burst: number; burstMin: number; daily: number }

/**
 * Counts a request against the visitor's caps for route in Supabase (`veridian_demo_hit`, which takes any route
 * name), so the caps hold across server instances. Returns 'burst' or 'daily' when a cap is reached,
 * 'unavailable' when Supabase is unset or unreachable (each caller picks fail open or closed), else null. The visitor
 * is a hash of the client IP: cf-connecting-ip is trusted only behind sfjc.dev's Cloudflare.
 */
export async function paidCapHit(
  req: Request,
  route: string,
  cap: PaidCap,
): Promise<'burst' | 'daily' | 'unavailable' | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const svc = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !svc) return 'unavailable'
  const h = req.headers
  const ip =
    (h.get('x-forwarded-host') === 'sfjc.dev' && h.get('cf-connecting-ip')) ||
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  const prefix = route === 'analyze' || route === 'chat' ? 'veridian' : route
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${prefix}:${ip}`))
  const key = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  try {
    const res = await fetch(`${url}/rest/v1/rpc/veridian_demo_hit`, {
      method: 'POST',
      headers: { apikey: svc, Authorization: `Bearer ${svc}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_key: key,
        p_route: route,
        p_burst: cap.burst,
        p_burst_min: cap.burstMin,
        p_daily: cap.daily,
      }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return 'unavailable'
    const hit = (await res.json()) as string | null
    return hit === 'burst' || hit === 'daily' ? hit : null
  } catch {
    return 'unavailable'
  }
}
