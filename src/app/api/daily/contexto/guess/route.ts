/**
 * Looks up a single Contexto guess's lemma and distance for a dated edition,
 * serving top-500 words from the archived sheet and caching words past rank 500 per day.
 */

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { normalizeContextoGuess } from '@/lib/contexto'
import { validDay } from '@/lib/daily'
import { UnknownContextoWord, lookupContextoWord } from '@/lib/daily/contexto'

const query = z.object({
  d: z.string(),
  w: z.string().min(1).max(60),
})

/** Answers `?d=<day>&w=<word>` with `{ lemma, distance }`. */
export async function GET(req: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams))
  if (!parsed.success || !validDay(parsed.data.d) || !normalizeContextoGuess(parsed.data.w)) {
    return NextResponse.json({ error: 'Invalid date or word' }, { status: 400 })
  }
  try {
    const result = await lookupContextoWord(parsed.data.d, parsed.data.w)
    return NextResponse.json(
      { lemma: result.lemma, distance: result.distance },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    if (e instanceof UnknownContextoWord) return NextResponse.json({ error: e.message }, { status: 404 })
    return NextResponse.json({ error: 'Contexto is not answering right now. Try again.' }, { status: 503 })
  }
}
