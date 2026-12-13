/**
 * Live votes for the Tahoe Christmas site at /goonies (a static site in its own Vercel project, rewritten in by
 * next.config.mjs). GET returns the card on the TV and the current round's votes. POST takes a phone's vote (a name or
 * 'Skip'), or a host step: a new card, revealing the votes, or a new game (clears the card). Writes use the service role, since the tables only allow
 * anon reads.
 */

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin as db } from '@/lib/supabase'
import { rateLimited } from '@/lib/api-guards'

const NAMES = [
  'Amber',
  'Benjy',
  'Caleb',
  'David',
  'Danny',
  'Harry',
  'Heloise',
  'Jay',
  'Jessica',
  'Lara',
  'Miki',
  'Natalia',
  'Sean',
  'Shizhe',
  'Simon',
  'Jon',
] as const

const name = z.enum(NAMES)
const schema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('vote'), round: z.number().int(), voter: name, choice: z.enum([...NAMES, 'Skip']) }),
  z.object({ op: z.literal('card'), card: z.string().regex(/^(?:[la]\d{1,3}|c:[^<>\n]{1,160})$/) }),
  z.object({ op: z.literal('reveal'), reveal: z.boolean() }),
  z.object({ op: z.literal('reset') }),
])

/**
 * Reads the room row and its current round's votes as {card, round, reveal, votes: {voter: choice}}.
 */
async function state() {
  const { data: room, error } = await db.from('goonies_room').select('card, round, reveal').eq('id', 'main').single()
  if (error || !room) throw new Error('Room not found')
  const { data: vs } = await db.from('goonies_votes').select('voter, choice').eq('round', room.round)
  return { ...room, votes: Object.fromEntries((vs ?? []).map((v) => [v.voter, v.choice])) }
}

/**
 * Returns the live state, uncached.
 */
export async function GET() {
  try {
    return NextResponse.json(await state(), { headers: { 'cache-control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Votes are unavailable' }, { status: 503 })
  }
}

/**
 * Applies a vote or a host step, then returns the new state. A vote counts only for the round on screen and only
 * before the reveal, and a new card starts a new round.
 */
export async function POST(req: Request) {
  const body = schema.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  if (rateLimited(req, 'goonies', 120)) return NextResponse.json({ error: 'Slow down a little' }, { status: 429 })
  const b = body.data
  try {
    const cur = await state()
    if (b.op == 'vote') {
      if (b.round != cur.round || cur.reveal) return NextResponse.json(cur, { status: 409 })
      const { error } = await db.from('goonies_votes').upsert({ round: cur.round, voter: b.voter, choice: b.choice })
      if (error) throw error
    } else {
      const patch =
        b.op == 'card'
          ? { card: b.card, round: cur.round + 1, reveal: false }
          : b.op == 'reset'
            ? { card: '', round: cur.round + 1, reveal: false }
            : { reveal: b.reveal }
      const { error } = await db
        .from('goonies_room')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', 'main')
      if (error) throw error
    }
    return NextResponse.json(await state())
  } catch {
    return NextResponse.json({ error: 'Could not save' }, { status: 503 })
  }
}
