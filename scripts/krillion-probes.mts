/**
 * Tracks how closely `judgeWith` follows the original Krillion checker, whose rules change without notice.
 *
 * Usage:
 *   npx tsx scripts/krillion-probes.mts probe            records today's verdicts on a fixed mix of test answers
 *   npx tsx scripts/krillion-probes.mts score [-v] [judge.ts]   scores a judge on every recorded day
 *
 * Data stays outside the repo, in $KRILLION_PROBES or ~/dev/logs/krillion-probes/<day>/ (`reveal.json` is the
 * original's answer list, `verdicts.json` holds rows { set, kind, pi, text, theirs }). The score weights each day
 * by 0.5 per 7 days of age, so a new rule of the original outweighs old behavior within about a week. `score` exits
 * with 2 when the newest day's mix agrees under 97%, which is the sign that the original changed.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import type { AnswerLookup, KrillionAnswer, KrillionReview } from '../src/lib/krillion'

type Verdict = { set: string; kind: string; pi: number; text: string; theirs: string | null; base?: string }
const DIR = process.env.KRILLION_PROBES ?? path.join(homedir(), 'dev/logs/krillion-probes')
const [mode, ...args] = process.argv.slice(2)
const K: typeof import('../src/lib/krillion') = await import(
  path.resolve(args.find((a) => a.endsWith('.ts')) ?? path.join(import.meta.dirname, '../src/lib/krillion.ts'))
)

/**
 * Returns what a judge makes of a text: the answer it corrects to or accepts, or null.
 */
function ours(lookup: AnswerLookup, text: string) {
  const o = K.judgeWith(lookup, text, true)
  return o.correction?.to ?? (o.accepted ? o.matchedAnswer! : null)
}

/**
 * Builds a day's test answers for 1 prompt: typos of answers with no near neighbor, by tier, length and word
 * count, plus shortened names and texts equally close to 2 answers. The date seeds the choice.
 */
function plan(prompt: KrillionReview['prompts'][number], lookup: AnswerLookup, seed: number) {
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const probes: Omit<Verdict, 'pi' | 'theirs'>[] = []
  const free = (t: string) => !lookup.exact.has(t) && !lookup.plural.has(t)
  // Counts the answers that have a spelling within 3 edits of a text.
  const near = (t: string) => {
    const hit = new Set<KrillionAnswer>()
    for (const [len, list] of lookup.sized)
      if (Math.abs(len - t.length) <= 3) for (const c of list) if (K.editDistance(t, c.key, 3) <= 3) hit.add(c.entry)
    return hit.size
  }
  const pool = prompt.answers
    .map((entry) => ({ entry, key: K.answerKey(entry.answer), order: rnd() }))
    .filter((a) => /^[a-z ]+$/.test(a.key))
    .sort((a, b) => a.order - b.order)
  const classes: [string, (w: string[], k: string) => boolean][] = [
    ['1w 5-7', (w, k) => w.length === 1 && k.length >= 5 && k.length <= 7],
    ['1w 8-10', (w, k) => w.length === 1 && k.length >= 8 && k.length <= 10],
    ['1w 11+', (w, k) => w.length === 1 && k.length >= 11],
    ['2w', (w) => w.length === 2 && w[0]!.length >= 6],
  ]
  for (const deep of [true, false])
    for (const [cls, fits] of classes) {
      let tried = 0
      for (const { entry, key } of pool) {
        if ((entry.tier === 'deepcut') !== deep || !fits(key.split(' '), key) || tried++ > 40) continue
        const i = 2 + Math.floor(rnd() * 3),
          letter = [...'qxzjvk'].find((c) => c !== key[i] && c !== key[i + 2])!
        const forms: [string, string][] = [
          ['sub1', key.slice(0, i) + letter + key.slice(i + 1)],
          ['del1', key.slice(0, i) + key.slice(i + 1)],
          ['swap', key.slice(0, i) + key[i + 1] + key[i] + key.slice(i + 2)],
          ['sub2', key.slice(0, i) + letter + key[i + 1] + letter + key.slice(i + 3)],
        ]
        if (forms.some(([, t]) => t === key || t.includes('  ') || !free(t) || near(t) !== 1)) continue
        if (key.includes(' ')) forms.push(['joined', key.replace(' ', '')])
        else if (/[^sxzyh]$/.test(key)) forms.push(['plural', `${key}s`])
        for (const [form, text] of forms)
          if (free(text))
            probes.push({ set: 'daily', kind: `${deep ? 'deep' : 'open'} ${cls} ${form}`, text, base: entry.answer })
        break
      }
    }
  for (const [kind, cut] of [
    ['short first', (w: string[]) => w[0]!],
    ['short last', (w: string[]) => w.at(-1)!],
  ] as const) {
    const pick = pool.find(
      (a) =>
        a.key.split(' ').length >= 2 &&
        cut(a.key.split(' ')).length >= 5 &&
        ours(lookup, cut(a.key.split(' '))) === null,
    )
    if (pick) probes.push({ set: 'daily', kind, text: cut(pick.key.split(' ')), base: pick.entry.answer })
  }
  // 2 answers outside the deep cuts that differ in 1 letter: a third letter there is 1 edit from both.
  const masks = new Map<string, Set<KrillionAnswer>>()
  for (const entry of prompt.answers)
    if (entry.tier !== 'deepcut')
      for (const key of [entry.answer, ...(entry.aliases ?? [])].map(K.answerKey))
        if (/^[a-z]{6,}$/.test(key))
          for (let i = 2; i < key.length; i++) {
            const m = `${key.slice(0, i)}_${key.slice(i + 1)}`
            masks.set(m, (masks.get(m) ?? new Set()).add(entry))
          }
  const ties = [...masks].filter(([, v]) => v.size === 2).sort(() => rnd() - 0.5)
  for (const [m, v] of ties.slice(0, 2)) {
    const text = [...'qxzjvwk'].map((c) => m.replace('_', c)).find(free)
    if (text) probes.push({ set: 'daily', kind: 'tie', text, base: [...v].map((e) => e.answer).join(' | ') })
  }
  return probes
}

/**
 * Records the original's verdicts on today's test answers, once per day, 300 ms apart.
 */
async function probe() {
  const date = ((await (await fetch('https://krillion.io/api/today')).json()) as { date: string }).date
  const dir = path.join(DIR, date),
    file = path.join(dir, 'verdicts.json')
  const rows: Verdict[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  if (rows.some((r) => r.set === 'daily')) return console.log(`${date} is already recorded`)
  const reveal = await fetch(`https://krillion.io/api/reveal?date=${date}`)
  if (!reveal.ok) throw Error(`reveal ${reveal.status}`)
  const text = await reveal.text(),
    review = JSON.parse(text) as KrillionReview,
    playerId = crypto.randomUUID()
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'reveal.json'), text)
  for (const [pi, prompt] of review.prompts.entries())
    for (const p of plan(prompt, K.answerLookup(prompt.answers), +date.replaceAll('-', '') + pi)) {
      const r = await fetch('https://krillion.io/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
        body: JSON.stringify({ date, promptId: prompt.id, answer: p.text, previewCorrection: true, playerId }),
      })
      if (!r.ok) throw Error(`submit ${r.status} after ${rows.length} rows: ${await r.text()}`)
      const d = (await r.json()) as { accepted?: boolean; correction?: string; displayAnswer?: string; answer?: string }
      rows.push({ ...p, pi, theirs: d.correction ?? (d.accepted ? (d.displayAnswer ?? d.answer ?? null) : null) })
      writeFileSync(file, JSON.stringify(rows))
      await new Promise((done) => setTimeout(done, 300))
    }
  console.log(`${date}: recorded ${rows.filter((r) => r.set === 'daily').length} verdicts`)
}

/**
 * Prints agreement per day and set, pooled, and weighted by recency, and flags a change in the original.
 */
function score() {
  const loud = args.includes('-v'),
    days = readdirSync(DIR)
      .filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && existsSync(path.join(DIR, d, 'verdicts.json')))
      .sort()
  const tab = new Map<string, number[]>(),
    misses: string[] = []
  // Adds 1 probe to a row of the table: [probes, agree, ours looser, ours stricter, other answer].
  const add = (k: string, col: number) => {
    const r = tab.get(k) ?? [0, 0, 0, 0, 0]
    r[0]!++
    r[col]!++
    tab.set(k, r)
  }
  for (const day of days) {
    const review = JSON.parse(readFileSync(path.join(DIR, day, 'reveal.json'), 'utf8')) as KrillionReview,
      lookups = new Map<number, AnswerLookup>()
    for (const r of JSON.parse(readFileSync(path.join(DIR, day, 'verdicts.json'), 'utf8')) as Verdict[]) {
      if (!lookups.has(r.pi)) lookups.set(r.pi, K.answerLookup(review.prompts[r.pi]!.answers))
      const mine = ours(lookups.get(r.pi)!, r.text),
        col = mine === r.theirs ? 1 : mine && !r.theirs ? 2 : !mine ? 3 : 4
      for (const k of [day, `${day} ${r.set}`]) add(k, col)
      if (col > 1 && (loud || (day === days.at(-1) && r.set === 'daily')))
        misses.push(`${day} ${r.kind.padEnd(18)} ${JSON.stringify(r.text)} theirs: ${r.theirs} | ours: ${mine}`)
    }
  }
  const age = (day: string) => (Date.parse(days.at(-1)!) - Date.parse(day)) / 864e5,
    rate = (k: string) => tab.get(k)![1]! / tab.get(k)![0]!
  let sum = 0,
    weights = 0,
    all = 0,
    agree = 0
  console.log('set'.padEnd(22), 'probes  agree       looser stricter other weight')
  for (const [k, [n, a, l, s, o]] of [...tab].sort()) {
    const w = days.includes(k) ? 0.5 ** (age(k) / 7) : undefined
    if (w !== undefined) [sum, weights, all, agree] = [sum + w * rate(k), weights + w, all + n!, agree + a!]
    console.log(
      k.padEnd(22),
      String(n).padStart(6),
      String(a).padStart(6),
      `${(rate(k) * 100).toFixed(1)}%`.padStart(6),
      String(l).padStart(6),
      String(s).padStart(8),
      String(o).padStart(5),
      w === undefined ? '' : w.toFixed(2).padStart(6),
    )
  }
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`
  console.log(`\nall probes ${pct(agree / all)} | days weighted by recency ${pct(sum / weights)}`)
  const last = `${days.at(-1)} daily`,
    drift = tab.has(last) && rate(last) < 0.97
  if (misses.length) console.log(`\n${misses.join('\n')}`)
  if (drift) console.log(`\nCHANGED: the newest day's mix agrees ${(rate(last) * 100).toFixed(1)}%, under 97%`)
  process.exitCode = drift ? 2 : 0
}

if (mode === 'probe') await probe()
else if (mode === 'score') score()
else console.log('usage: krillion-probes.mts probe | score [-v] [judge.ts]')
