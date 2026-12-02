/**
 * Game starts. POST records that a player started a game on a day, once, so the shelf drawers of everyone on the board
 * show the game as started before a result exists. The results read (GET /api/results) returns them as `starts`.
 */
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { rateLimited } from '@/lib/api-guards'
import { firstDay, siteDay, validDay } from '@/lib/daily'
import { GAME_IDS, GUEST, likeName, type GameId } from '@/lib/results'
import { supabaseAdmin } from '@/lib/supabase'
import { tidyName } from '@/lib/syncIdentity'

const body = z.object({
  group: z.string().regex(/^[a-z0-9-]{3,32}$/),
  name: z.string().trim().min(1).max(24),
  game: z.enum(GAME_IDS as [GameId, ...GameId[]]),
  day: z.string().refine(validDay),
})

/**
 * Stores the start under the board's existing spelling of the name, so it lines up with that player's results.
 */
export async function POST(req: Request) {
  if (rateLimited(req, 'starts', 60)) return NextResponse.json({ error: 'Too many starts' }, { status: 429 })
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: 'Invalid start' }, { status: 400 })
  const { group, game, day } = p.data,
    clean = tidyName(p.data.name)
  if (clean === GUEST || day < firstDay(game) || day > siteDay())
    return NextResponse.json({ error: 'Start not recorded' }, { status: 400 })
  const same = await supabaseAdmin
    .from('game_results')
    .select('name')
    .eq('group_code', group)
    .ilike('name', likeName(clean))
    .order('created_at')
    .limit(1)
  const name = same.data?.[0]?.name ?? clean
  const r = await supabaseAdmin
    .from('game_starts')
    .upsert({ group_code: group, name, game, day }, { onConflict: 'group_code,name,game,day', ignoreDuplicates: true })
  if (r.error) return NextResponse.json({ error: 'Could not record start' }, { status: 503 })
  return NextResponse.json({ ok: true })
}
