/**
 * Route handlers for the review drafts of Jeopardy boards, shared by the gated sites. GET returns a board's draft, POST
 * saves an edited draft and rewrites the board's clues from its picks. The proxy already requires the site's password
 * cookie, and each site opens only its own boards. A Tahoe draft opens for a sync account that has the board in its
 * recent boards, the same access the board list gives. A Sibbos draft holds the answers and its players know the site
 * password, so it opens only for the owner's sync account.
 */

import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin as db } from '@/lib/supabase'
import { isOwnerKey, resolveSyncUser } from '@/lib/syncAccess'
import { boardFromDoc, siteOf } from '@/lib/jeopardy-review'
import type { Site } from '@/lib/gated-sites'

const SLUG_RE = /^[a-z0-9-]{3,80}$/
const txt = (n: number) => z.string().max(n)
const docSchema = z.object({
  people: z
    .array(
      z.object({
        name: txt(40).min(1),
        off: z.boolean().optional(),
        cards: z
          .array(
            z.object({
              id: txt(40).min(1),
              q: txt(400),
              a: txt(200),
              src: txt(400),
              price: z.number().int().min(0).max(5000),
              st: z.enum(['', 'ok', 'cut']),
            }),
          )
          .max(60),
      }),
    )
    .max(30),
})
const postSchema = z.object({
  slug: z.string().regex(SLUG_RE),
  userId: txt(200),
  version: z.number().int(),
  doc: docSchema,
})

/**
 * Reports whether the sync account behind userId may open a site's draft: the owner always for that site's boards, and
 * for Tahoe anyone with the board in their recent boards.
 */
async function allowed(site: Site, userId: string, slug: string) {
  if (siteOf(slug) != site) return false
  if (site == 'sibbos') return isOwnerKey(userId)
  const who = resolveSyncUser(userId)
  if ('error' in who) return false
  const { data } = await db
    .from('jeopardy_recents')
    .select('slug')
    .eq('user_id', who.uid)
    .eq('slug', slug)
    .eq('removed', false)
    .maybeSingle()
  return !!data
}

/**
 * Returns the GET and POST handlers of a site's review drafts.
 */
export function reviewRoute(site: Site) {
  /**
   * Returns {doc, version, title} for ?slug=&userId=, or 404 when the draft is missing or not this account's.
   */
  async function GET(req: NextRequest) {
    const sp = req.nextUrl.searchParams
    const slug = sp.get('slug') ?? ''
    if (!SLUG_RE.test(slug) || !(await allowed(site, sp.get('userId') ?? '', slug)))
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const { data } = await db.from('jeopardy_review').select('doc, version').eq('slug', slug).maybeSingle()
    const { data: b } = await db.from('jeopardy_boards').select('title').eq('slug', slug).maybeSingle()
    if (!data || !b) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ ...data, title: b.title }, { headers: { 'cache-control': 'private, no-store' } })
  }

  /**
   * Saves the draft when its version is still current (409 with the live draft otherwise), then rewrites the board.
   */
  async function POST(req: NextRequest) {
    const body = postSchema.safeParse(await req.json().catch(() => null))
    if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    const { slug, userId, version, doc } = body.data
    if (!(await allowed(site, userId, slug))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const now = new Date().toISOString()
    const { data: saved, error } = await db
      .from('jeopardy_review')
      .update({ doc, version: version + 1, updated_at: now })
      .eq('slug', slug)
      .eq('version', version)
      .select('version')
      .maybeSingle()
    if (error) return NextResponse.json({ error: 'Could not save' }, { status: 503 })
    if (!saved) {
      const { data: cur } = await db.from('jeopardy_review').select('doc, version').eq('slug', slug).single()
      return NextResponse.json(cur, { status: 409 })
    }
    const { data: row } = await db.from('jeopardy_boards').select('id, title, version').eq('slug', slug).single()
    if (row) {
      await db
        .from('jeopardy_boards')
        .update({ board: boardFromDoc(doc, row.id, row.title), version: row.version + 1, updated_at: now })
        .eq('slug', slug)
    }
    return NextResponse.json({ version: saved.version })
  }

  return { GET, POST }
}
