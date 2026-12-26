/**
 * Route handlers shared by the gated party sites (/goonies, /sibbos): the password login that sets the site cookie,
 * and the live votes. Each site keeps its votes in its own <site>_room and <site>_votes tables; GET returns the card on
 * the TV and the current round's votes, and POST takes a phone's vote (a name or 'Skip') or a host step: a new card,
 * revealing the votes, or a new game (clears the card). Writes use the service role, since the tables only allow
 * anon reads.
 */

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin as db } from '@/lib/supabase'
import { rateLimited } from '@/lib/api-guards'
import { passOk, siteToken, type Site } from '@/lib/gated-sites'

/**
 * Returns a POST handler that takes {password} and answers 200 with the site cookie set for a year, or 401.
 */
export function loginRoute(site: Site) {
  return async function POST(req: Request) {
    if (rateLimited(req, `${site}-login`, 20)) return NextResponse.json({ error: 'Too many tries' }, { status: 429 })
    const body = (await req.json().catch(() => null)) as { password?: unknown } | null
    if (typeof body?.password != 'string' || !passOk(site, body.password.slice(0, 80)))
      return NextResponse.json({ error: 'Not quite' }, { status: 401 })
    const res = NextResponse.json({ ok: true })
    res.cookies.set(site, await siteToken(site), {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
    return res
  }
}

const LETTERS = ['A', 'B', 'C', 'D'] as const

/**
 * Returns the GET and POST handlers of a site's live votes, for the voters in names. With seat on, the room also takes
 * hot seat cards (h<question>:<name>), which everyone answers with a letter: the named person for themselves, the rest
 * guessing.
 */
export function votesRoute(site: Site, names: readonly [string, ...string[]], seat = false) {
  const room = `${site}_room`,
    votes = `${site}_votes`
  const name = z.enum(names)
  const schema = z.discriminatedUnion('op', [
    z.object({
      op: z.literal('vote'),
      round: z.number().int(),
      voter: name,
      choice: z.enum([...names, 'Skip', ...(seat ? LETTERS : [])]),
    }),
    z.object({
      op: z.literal('card'),
      card: z
        .string()
        .regex(/^(?:[la]\d{1,3}|c:[^<>\n]{1,160}|h\d{1,3}:\w{1,20})$/)
        .refine((c) => c[0] != 'h' || (seat && names.includes(c.split(':')[1]!))),
    }),
    z.object({ op: z.literal('reveal'), reveal: z.boolean() }),
    z.object({ op: z.literal('reset') }),
  ])

  /**
   * Reads the room row and its current round's votes as {card, round, reveal, votes: {voter: choice}}.
   */
  async function state() {
    const { data: r, error } = await db.from(room).select('card, round, reveal').eq('id', 'main').single()
    if (error || !r) throw new Error('Room not found')
    const { data: vs } = await db.from(votes).select('voter, choice').eq('round', r.round)
    return { ...r, votes: Object.fromEntries((vs ?? []).map((v) => [v.voter, v.choice])) }
  }

  /**
   * Returns the live state, uncached.
   */
  async function GET() {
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
  async function POST(req: Request) {
    const body = schema.safeParse(await req.json().catch(() => null))
    if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    if (rateLimited(req, site, 120)) return NextResponse.json({ error: 'Slow down a little' }, { status: 429 })
    const b = body.data
    try {
      const cur = await state()
      if (b.op == 'vote') {
        if (b.round != cur.round || cur.reveal) return NextResponse.json(cur, { status: 409 })
        const { error } = await db.from(votes).upsert({ round: cur.round, voter: b.voter, choice: b.choice })
        if (error) throw error
      } else {
        const patch =
          b.op == 'card'
            ? { card: b.card, round: cur.round + 1, reveal: false }
            : b.op == 'reset'
              ? { card: '', round: cur.round + 1, reveal: false }
              : { reveal: b.reveal }
        const { error } = await db
          .from(room)
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq('id', 'main')
        if (error) throw error
      }
      return NextResponse.json(await state())
    } catch {
      return NextResponse.json({ error: 'Could not save' }, { status: 503 })
    }
  }
  return { GET, POST }
}
