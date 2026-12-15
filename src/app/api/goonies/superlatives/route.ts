/**
 * Async superlative votes for the Tahoe Christmas site at /goonies, kept in goonies_supers: 1 row per friend and card,
 * so everyone votes on their own time. GET returns every vote so the page can show how the group voted, and POST
 * saves or changes 1. The proxy lets only visitors with the site cookie reach it, and writes use the service role.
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
  'Shizhe',
  'Simon',
  'Jon',
] as const
const schema = z.object({
  voter: z.enum(NAMES),
  card: z.string().regex(/^(?:[la]\d{1,3}|c:[^<>\n]{1,160})$/),
  choice: z.enum([...NAMES, 'Skip']),
})

/**
 * Returns every vote as [voter, card, choice] rows, uncached, read in pages since the API caps rows per request.
 */
async function votes() {
  const out: string[][] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db
      .from('goonies_supers')
      .select('voter, card, choice')
      .order('voter')
      .order('card')
      .range(i, i + 999)
    if (error) throw error
    out.push(...(data ?? []).map((r) => [r.voter, r.card, r.choice]))
    if (!data || data.length < 1000) return { votes: out }
  }
}

/**
 * Returns all votes.
 */
export async function GET() {
  try {
    return NextResponse.json(await votes(), { headers: { 'cache-control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Votes are unavailable' }, { status: 503 })
  }
}

/**
 * Saves 1 friend's vote on 1 card, replacing an earlier one, then returns all votes.
 */
export async function POST(req: Request) {
  const body = schema.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  if (rateLimited(req, 'goonies-supers', 120))
    return NextResponse.json({ error: 'Slow down a little' }, { status: 429 })
  try {
    const { error } = await db.from('goonies_supers').upsert({ ...body.data, at: new Date().toISOString() })
    if (error) throw error
    return NextResponse.json(await votes())
  } catch {
    return NextResponse.json({ error: 'Could not save' }, { status: 503 })
  }
}
