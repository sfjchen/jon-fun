/**
 * Trolley problem answers for the Tahoe Christmas site at /goonies, kept in goonies_trolley: 1 row per friend and
 * problem. GET returns every answer so the page can show how much of the group agrees, and POST saves or changes 1.
 * The proxy lets only visitors with the site cookie reach it, and writes use the service role.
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
const schema = z.object({ voter: z.enum(NAMES), q: z.string().regex(/^[a-z0-9-]{1,24}$/), pull: z.boolean() })

/**
 * Returns every answer as [voter, q, pull] rows, uncached.
 */
async function answers() {
  const { data, error } = await db.from('goonies_trolley').select('voter, q, pull')
  if (error) throw error
  return { votes: (data ?? []).map((r) => [r.voter, r.q, r.pull]) }
}

/**
 * Returns all answers.
 */
export async function GET() {
  try {
    return NextResponse.json(await answers(), { headers: { 'cache-control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Answers are unavailable' }, { status: 503 })
  }
}

/**
 * Saves 1 friend's answer to 1 problem, replacing an earlier one, then returns all answers.
 */
export async function POST(req: Request) {
  const body = schema.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  if (rateLimited(req, 'goonies-trolley', 120))
    return NextResponse.json({ error: 'Slow down a little' }, { status: 429 })
  try {
    const { error } = await db.from('goonies_trolley').upsert({ ...body.data, at: new Date().toISOString() })
    if (error) throw error
    return NextResponse.json(await answers())
  } catch {
    return NextResponse.json({ error: 'Could not save' }, { status: 503 })
  }
}
