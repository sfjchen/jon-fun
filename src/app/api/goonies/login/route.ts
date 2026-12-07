/**
 * Checks the Goonies Christmas password and, when it matches, sets the cookie that opens /goonies for a year.
 */

import { NextResponse } from 'next/server'
import { rateLimited } from '@/lib/api-guards'
import { GOONIES_COOKIE, gooniesToken, passOk } from '@/lib/goonies'

/**
 * Takes {password} and answers 200 with the cookie set, or 401.
 */
export async function POST(req: Request) {
  if (rateLimited(req, 'goonies-login', 20)) return NextResponse.json({ error: 'Too many tries' }, { status: 429 })
  const body = (await req.json().catch(() => null)) as { password?: unknown } | null
  if (typeof body?.password != 'string' || !passOk(body.password.slice(0, 80)))
    return NextResponse.json({ error: 'Not quite' }, { status: 401 })
  const res = NextResponse.json({ ok: true })
  res.cookies.set(GOONIES_COOKIE, await gooniesToken(), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
  return res
}
