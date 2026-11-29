/**
 * Scores a Chainle run's guesses on the server, where the original's word space lives. The player sends its moves
 * so far and gets the points of each, with a refused word at 0, and the reason when the newest word is refused.
 */
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { rateLimited } from '@/lib/api-guards'
import { playableDay } from '@/lib/daily'
import { chainleJudge } from '@/lib/daily/chainle'
export const maxDuration = 60
const schema = z.object({
  day: z.string().refine((d) => playableDay('chainle', d)),
  moves: z.array(z.string().trim().min(1).max(64)).min(1).max(5),
})
export async function POST(req: Request) {
  const body = schema.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Invalid guess' }, { status: 400 })
  if (rateLimited(req, 'chainle-score', 60))
    return NextResponse.json({ error: 'Please wait a minute before guessing again.' }, { status: 429 })
  try {
    const judged = await chainleJudge(body.data.day, body.data.moves)
    const last = judged.at(-1)
    return NextResponse.json({
      points: judged.map((points) => (typeof points === 'number' ? points : 0)),
      ...(typeof last === 'string' && { refused: last }),
    })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not score the guess' }, { status: 503 })
  }
}
