/**
 * Reads the original Krillion's answer review (each prompt's accepted answers, aliases and rarity tiers) for the
 * day the original has open. The original renders a round's answer sheet through a Next.js server action, whose id
 * changes with each of its deploys, so the id is read from its page scripts. Past days come from the original's paid
 * archive with the unlock token in KRILLION_UNLOCK, whose answer sheets have no aliases, so each open day is stored
 * before the reset. Every request goes out 1 at a time.
 */
import { krillionDiveNumber, type KrillionAnswer, type KrillionReview } from './krillion'

const ORIGIN = 'https://krillion.io'
let actionId: string | undefined

/**
 * Fetches a page of the original as text and throws on any error status.
 */
async function get(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20000), cache: 'no-store' })
  if (!r.ok) throw Error(`krillion.io ${r.status}`)
  return r.text()
}

/**
 * Finds the id of the original's `renderDailyAnswerRound` server action in the scripts of its home page.
 */
async function findActionId() {
  const html = await get(`${ORIGIN}/`)
  for (const src of new Set(html.match(/\/_next\/static\/chunks\/[\w.-]+\.js/g))) {
    const id = /createServerReference\)\("([0-9a-f]+)"[^)]*"renderDailyAnswerRound"\)/.exec(
      await get(ORIGIN + src),
    )?.[1]
    if (id) return id
  }
  throw Error('The original answer sheet was not found')
}

/**
 * Decodes a string of React's server payload: "$$" starts a literal "$", and any other "$" value
 * ("$undefined" or a reference) has no text.
 */
function rscText(v: unknown) {
  if (typeof v !== 'string') return undefined
  return v.startsWith('$$') ? v.slice(1) : v.startsWith('$') ? undefined : v
}

/**
 * Reads 1 round's answer sheet through the server action, or null when the original has closed that date.
 */
async function answerSheet(id: string, date: string, promptId: string): Promise<KrillionAnswer[] | null> {
  const body = await get(`${ORIGIN}/`, {
    method: 'POST',
    headers: { 'Next-Action': id, Accept: 'text/x-component', 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify([date, promptId, null, 'web']),
  })
  for (const row of body.split('\n')) {
    const props = /^[0-9a-f]+:\[/.test(row) ? JSON.parse(row.slice(row.indexOf(':') + 1))?.[3] : undefined
    if (props?.promptId !== promptId || !Array.isArray(props.answers)) continue
    return props.answers.map((a: Record<string, unknown>) => {
      const aliases = Array.isArray(a.aliases) ? a.aliases.map(rscText).filter((s) => s !== undefined) : undefined,
        quip = rscText(a.quip)
      return {
        answer: rscText(a.answer),
        ...(aliases ? { aliases } : {}),
        tier: a.tier,
        score: a.score,
        ...(quip ? { quip } : {}),
      } as KrillionAnswer
    })
  }
  return null
}

/**
 * Downloads a day's review in the stored `krillion-review-v1` shape: the open day's, or with a past date, that day's
 * from the paid archive. A stale action id is looked up again once.
 */
export async function downloadKrillionReview(date?: string): Promise<KrillionReview> {
  const today = JSON.parse(await get(`${ORIGIN}/api/today`)) as {
    date: string
    prompts: { id: string; text: string }[]
  }
  const closed = 'The original answer review is not available for this date. Choose a published day.'
  if (date && today.date !== date) {
    const unlock = process.env.KRILLION_UNLOCK
    if (!unlock) throw Error(closed)
    const sheet = JSON.parse(
      await get(`${ORIGIN}/api/archive/${krillionDiveNumber(date)}/reveal`, {
        headers: { 'x-krillion-unlock': unlock },
      }),
    ) as { rounds?: { round: string; text: string; answers: KrillionAnswer[] }[] }
    return { date, prompts: (sheet.rounds ?? []).map(({ round, text, answers }) => ({ id: round, text, answers })) }
  }
  if (today.prompts?.length !== 7) throw Error(closed)
  // Reads the 7 answer sheets with 1 action id.
  const read = async (id: string) => {
    const prompts = []
    for (const { id: promptId, text } of today.prompts) {
      const answers = await answerSheet(id, today.date, promptId)
      if (!answers) throw Error(closed)
      prompts.push({ id: promptId, text, answers })
    }
    return { date: today.date, prompts }
  }
  if (actionId)
    try {
      return await read(actionId)
    } catch {}
  actionId = await findActionId()
  return read(actionId)
}
