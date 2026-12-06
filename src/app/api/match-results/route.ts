/**
 * The Games leaderboard API. GET returns per-player totals for every main-page game board (solo boards for the
 * viewer's group, group boards for everyone) over the last N days or all time. POST saves 1 solo run after checking
 * it: a 24 answer must use its 4 numbers and make 24, and a SET clear must replay from its deck order.
 */

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { rateLimited } from '@/lib/api-guards'
import { check24 } from '@/lib/game24'
import { GUEST, PUBLIC_GROUP } from '@/lib/results'
import { supabaseAdmin } from '@/lib/supabase'
import { replayClear } from '@/lib/triples'
import { tidyName } from '@/lib/syncIdentity'

export const dynamic = 'force-dynamic'

export type MatchRow = {
  mode: 'solo' | 'group'
  game: '24' | 'set' | 'poker'
  name: string
  played: number
  wins: number
  total: number
  sets: number
  bestMs: number | null
  avgMs: number | null
}

const group = z.string().regex(/^[a-z0-9-]{3,32}$/)

/**
 * Loads the aggregated rows from match_board for the requested window and group.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams
  const days = Number(q.get('days'))
  const g = group.safeParse(q.get('group'))
  const since = new Date(days > 0 ? Date.now() - days * 86400000 : 0).toISOString()
  const { data, error } = await supabaseAdmin.rpc('match_board', {
    p_since: since,
    p_group: g.success ? g.data : PUBLIC_GROUP,
  })
  if (error) return NextResponse.json({ error: 'Could not load results' }, { status: 503 })
  const rows: MatchRow[] = (data ?? []).map((r: Record<string, unknown>) => ({
    mode: r.mode,
    game: r.game,
    name: r.name,
    played: Number(r.played),
    wins: Number(r.wins),
    total: Number(r.total),
    sets: Number(r.sets),
    bestMs: r.best_ms == null ? null : Number(r.best_ms),
    avgMs: r.avg_ms == null ? null : Number(r.avg_ms),
  }))
  return NextResponse.json({ rows }, { headers: { 'Cache-Control': 'no-store' } })
}

const base = {
  group,
  name: z.string().trim().min(1).max(24),
  deviceId: z.string().uuid(),
  startedAt: z.string().datetime(),
}
const card = z.number().int().min(0).max(80)
const schema = z.discriminatedUnion('game', [
  z.object({
    ...base,
    game: z.literal('24'),
    numbers: z.array(z.number().int().min(1).max(13)).length(4),
    expression: z.string().max(200),
    ms: z.number().int().min(300).max(86400000),
  }),
  z.object({
    ...base,
    game: z.literal('set'),
    order: z.array(card).length(81),
    claims: z.array(z.array(card).length(3)).min(20).max(27),
    hints: z.number().int().min(0).max(999),
    ms: z.number().int().min(10000).max(86400000),
  }),
])

/**
 * Checks and saves a solo run. A run resent by a retry keeps its first row.
 */
export async function POST(req: Request) {
  if (rateLimited(req, 'match-results', 60)) return NextResponse.json({ error: 'Too many runs' }, { status: 429 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid run' }, { status: 400 })
  const b = parsed.data
  const name = tidyName(b.name)
  if (name === GUEST) return NextResponse.json({ error: 'Add a name to save this run' }, { status: 400 })
  // A run posts as it ends, so its start plus its time must land close to now.
  if (Math.abs(Date.parse(b.startedAt) + b.ms - Date.now()) > 120000)
    return NextResponse.json({ error: 'Run time out of range' }, { status: 400 })
  const wrong =
    b.game === '24' ? check24(b.expression, b.numbers) : replayClear(b.order, b.claims) ? null : 'Not a full clear'
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400 })
  const { error } = await supabaseAdmin.from('match_results').upsert(
    {
      game: b.game,
      mode: 'solo',
      group_code: b.group,
      room_pin: 'solo',
      room_started_at: b.startedAt,
      player_id: b.deviceId,
      player_name: name,
      won: false,
      rank: 1,
      score: b.game === 'set' ? b.claims.length : 1,
      solve_ms_best: b.ms,
      sets_found: b.game === 'set' ? b.claims.length : null,
      hints: b.game === 'set' ? b.hints : null,
    },
    { onConflict: 'game,room_pin,room_started_at,player_id', ignoreDuplicates: true },
  )
  if (error) return NextResponse.json({ error: 'Could not save this run' }, { status: 503 })
  return NextResponse.json({ ok: true })
}
