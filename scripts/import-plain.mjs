/**
 * Captures the published Plain archive after the publisher reveals a finished day's seven rounds,
 * or captures today's live sheet via one scripted play through the publisher's round API.
 * Preserves reveal labels, values and image references in publisher order.
 * Use --answers with one archive date to capture complete candidate tables for private replay.
 */
import { parse } from 'node-html-parser'
import { siteDay, validDay } from '../src/lib/daily.ts'
import { plainAnswerTable } from '../src/lib/publisher-editions/formats.ts'
import { readPublisherEdition, savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const [requested = 'archive', option] = process.argv.slice(2)
const includeAnswers = option === '--answers' && validDay(requested)
if ((requested !== 'archive' && requested !== 'today' && !validDay(requested)) || (option && !includeAnswers))
  throw new Error('Expected archive, today, or YYYY-MM-DD [--answers]')
const base = 'https://playplain.app'

/** Updates a simple name=value cookie map from Set-Cookie response headers. */
function updateCookies(jar, response) {
  const headers = response.headers.getSetCookie ? response.headers.getSetCookie() : []
  for (const header of headers) {
    const [pair] = header.split(';')
    const eq = pair?.indexOf('=') ?? -1
    if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
  }
}

/** Formats the cookie map as a Cookie request header value. */
function cookieHeader(jar) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

/** Formats a single live-play round into Plain's reveal text and optional answerTable. */
function buildTodayRound(round, sub, answerTable) {
  const i = round.index
  const flags = [
    `Round ${i + 1}`,
    round.category?.name,
    sub.isGolden ? 'Golden Round' : null,
    round.isFinale ? 'Finale' : null,
  ].filter(Boolean)
  if (round.kind === 'target' || !sub.estimate) {
    const targetVal = sub.unit === 'percent' ? `${sub.target}%` : String(sub.target)
    const lines = [flags.join(' · '), round.prompt, `Target ${targetVal}`]
    if (sub.best?.name) {
      lines.push('Best answer', String(sub.best.name), 'Dialed', String(sub.best.value ?? sub.target))
    }
    return {
      prompt: round.prompt,
      reveal: lines.join('\n'),
      ...(answerTable ? { answerTable } : {}),
    }
  }
  const ansText =
    sub.unit === 'percent' && !String(sub.best?.name ?? '').endsWith('%')
      ? `${sub.target}%`
      : String(sub.best?.name ?? sub.target)
  const lines = [flags.join(' · '), round.prompt, 'The answer', ansText]
  if (sub.estimate.funFact) lines.push(sub.estimate.funFact)
  return {
    prompt: round.prompt,
    reveal: lines.join('\n'),
  }
}

if (requested === 'today') {
  const todayRes = await fetch(base + '/api/puzzle/today', { signal: AbortSignal.timeout(15000) })
  if (!todayRes.ok) throw new Error('Plain today returned HTTP ' + todayRes.status)
  const today = await todayRes.json()
  const puzzleId = today.id
  if (!validDay(puzzleId) || !Array.isArray(today.rounds) || today.rounds.length !== 7)
    throw new Error(
      `Unexpected Plain today payload: id ${puzzleId}, ${today.rounds?.length ?? 'no'} rounds, expected 7`,
    )

  const existing = await readPublisherEdition('plain', puzzleId).catch(() => null)
  if (existing) {
    console.log('Already archived Plain', puzzleId)
    process.exit(0)
  }
  // Plain's day does not always match the site's Pacific day, and its 1 daily play is kept for the site's own day.
  if (puzzleId !== siteDay()) {
    console.log('Plain today is', puzzleId, 'but the site day is', siteDay() + ', not played')
    process.exit(0)
  }

  const jar = new Map()
  const rounds = []
  for (const r of today.rounds) {
    const startRes = await fetch(base + '/api/round/start', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(jar.size ? { cookie: cookieHeader(jar) } : {}),
      },
      body: JSON.stringify({ puzzleId, roundIndex: r.index, offsetMinutes: 0 }),
      signal: AbortSignal.timeout(15000),
    })
    updateCookies(jar, startRes)
    if (!startRes.ok) throw new Error(`Plain start round ${r.index + 1} returned HTTP ${startRes.status}`)

    const subRes = await fetch(base + '/api/round/submit', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(jar.size ? { cookie: cookieHeader(jar) } : {}),
      },
      body: JSON.stringify({
        puzzleId,
        roundIndex: r.index,
        ...(r.questionId ? { itemId: r.questionId } : {}),
        text: '',
        msToAnswer: 30000,
        timedOut: true,
        offsetMinutes: 0,
        units: 'metric',
      }),
      signal: AbortSignal.timeout(15000),
    })
    updateCookies(jar, subRes)
    if (!subRes.ok) throw new Error(`Plain submit round ${r.index + 1} returned HTTP ${subRes.status}`)
    const sub = await subRes.json()
    if (sub.rejected) throw new Error(`Plain rejected round ${r.index + 1}: ${sub.rejected.message ?? 'unknown'}`)

    let answerTable
    if (r.kind === 'target' || !sub.estimate) {
      const ansUrl = new URL('/api/round/answers', base)
      ansUrl.search = new URLSearchParams({ puzzleId, roundIndex: String(r.index) }).toString()
      const ansRes = await fetch(ansUrl, {
        headers: jar.size ? { cookie: cookieHeader(jar) } : {},
        signal: AbortSignal.timeout(15000),
      })
      if (!ansRes.ok) throw new Error(`Plain answers round ${r.index + 1} returned HTTP ${ansRes.status}`)
      answerTable = plainAnswerTable.parse(await ansRes.json())
    }

    rounds.push(buildTodayRound(r, sub, answerTable))
  }

  await savePublisherEdition('plain', puzzleId, {
    format: 'publisher-edition/v1',
    game: 'plain',
    sourceDate: puzzleId,
    editionId: today.number,
    sourceUrl: `${base}/archive/${today.number}`,
    payload: { rounds },
  })
  console.log('Archived Plain today', puzzleId, `#${today.number}`)
  process.exit(0)
}

/** Reads a successful publisher HTML page with a bounded wait. */
async function documentAt(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Plain returned HTTP ' + response.status)
  return parse(await response.text())
}
const index = await documentAt(base + '/archive')
const paths = [
  ...new Set(
    index
      .querySelectorAll('a')
      .map((a) => a.getAttribute('href'))
      .filter((p) => /^\/archive\/\d+$/.test(p)),
  ),
]
let count = 0
for (const path of paths) {
  const editionId = Number(path.split('/').pop())
  const date = new Date(Date.parse('2026-10-18') + (editionId - 1) * 86400000).toISOString().slice(0, 10)
  if (date > siteDay() || (requested !== 'archive' && requested !== date)) continue
  const sourceUrl = base + path
  const doc = await documentAt(sourceUrl)
  const title = doc.querySelector('title')?.text
  const label = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))
  if (!title?.includes('Plain #' + editionId + ' answers (' + label + ')'))
    throw new Error('Unexpected Plain edition ' + date)
  const rounds = doc.querySelectorAll('article').map((el, i) => {
    const prompt = el.querySelector('h2')?.text.trim()
    if (!prompt || !el.text.includes('Round ' + (i + 1))) throw new Error('Unexpected Plain round')
    return {
      prompt,
      reveal: el.structuredText,
      images: el.querySelectorAll('img').map((img) => ({
        src: img.getAttribute('src'),
        alt: img.getAttribute('alt'),
      })),
    }
  })
  if (rounds.length !== 7) throw new Error('Incomplete Plain edition ' + date)
  if (includeAnswers) {
    for (const [i, round] of rounds.entries()) {
      if (!round.reveal.split('\n').some((line) => /^Target/i.test(line))) continue
      const url = new URL('/api/round/answers', base)
      url.search = new URLSearchParams({ puzzleId: date, roundIndex: String(i) }).toString()
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!response.ok)
        throw new Error(`Plain answer table for ${date} round ${i + 1} returned HTTP ${response.status}`)
      round.answerTable = plainAnswerTable.parse(await response.json())
    }
  }
  await savePublisherEdition('plain', date, {
    format: 'publisher-edition/v1',
    game: 'plain',
    sourceDate: date,
    editionId,
    sourceUrl,
    payload: { rounds },
  })
  count++
}
if (!count) throw new Error('No published Plain archive edition for ' + requested)
console.log('Archived', count, 'Plain editions')
