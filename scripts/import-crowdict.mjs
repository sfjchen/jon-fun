/**
 * Archives Crowdict's ten ordered prompts and boards as a publisher-edition/v1 sheet.
 * Uses /api/results/<date> for past days and 1 scripted pass-only /api/play/sessions run for today.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parse } from 'node-html-parser'
import { shiftDay, siteDay, validDay } from '../src/lib/daily.ts'
import { crowdictBoardVersion } from '../src/lib/daily/noillirk.ts'
import { validatePublisherEdition } from '../src/lib/publisher-editions/formats.ts'
import { savePublisherEdition } from '../src/lib/publisher-editions/local.ts'

const epoch = '2026-10-15'
const [first = siteDay(), last = first] = process.argv.slice(2)
if (!validDay(first) || !validDay(last) || first < epoch || last < first || last > siteDay())
  throw new Error('Choose released, ordered Crowdict dates')

const hex = (bytes) => randomBytes(bytes).toString('hex')

async function postSession(url, token, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { 'x-noillirk-play-token': token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`Crowdict session ${url} returned HTTP ${response.status}`)
  return response.json()
}

async function fetchPastResults(date, editionId) {
  const sourceUrl = `https://crowdict.com/api/results/${date}`
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000) })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Crowdict results returned HTTP ' + response.status)
  const data = await response.json()
  if (
    data.date !== date ||
    Number(data.number) !== editionId ||
    !Array.isArray(data.prompts) ||
    data.prompts.length !== 10
  )
    throw new Error('Unexpected Crowdict results payload for ' + date)
  return {
    sourceUrl: 'https://crowdict.com/archive/' + editionId,
    payload: { players: data.players, prompts: data.prompts },
  }
}

async function fetchSessionBoard(date, editionId) {
  const token = hex(32)
  const creationId = hex(16)
  const device = hex(8)
  const prep = await postSession('https://crowdict.com/api/play/sessions?prepare=1', null, {
    game: { mode: 'daily', date },
    fallback: true,
  })
  if (prep.game?.date !== date || !Array.isArray(prep.prompts) || prep.prompts.length !== 10)
    throw new Error('Unexpected Crowdict prepare payload for ' + date)

  let cur = await postSession('https://crowdict.com/api/play/sessions', token, {
    device,
    stage: 'climb',
    game: prep.game,
    creationId,
    sessionId: prep.sessionId,
  })

  const reveals = []
  for (let i = 0; i < 10; i++) {
    const st = cur.state
    if (!st || st.phase === 'done') break
    const ans = await postSession(`https://crowdict.com/api/play/sessions/${st.id}/answer`, token, {
      action: 'pass',
      requestId: hex(16),
      round: st.round,
      version: st.version,
    })
    reveals.push(ans.reveal ?? null)
    cur = ans
    if (cur.state?.phase === 'reveal') {
      cur = await postSession(`https://crowdict.com/api/play/sessions/${cur.state.id}/advance`, token, {
        requestId: hex(16),
        round: cur.state.round,
        version: cur.state.version,
      })
    }
  }
  if (reveals.length !== 10 || reveals.some((r) => !r || !Array.isArray(r.answers) || r.answers.length === 0))
    throw new Error('Incomplete Crowdict session reveals for ' + date)

  const prompts = prep.prompts.map((prompt, i) => ({
    id: prompt.id,
    text: prompt.text,
    ...(prompt.category ? { category: prompt.category } : {}),
    ...(prompt.difficulty ? { difficulty: prompt.difficulty } : {}),
    board: reveals[i].answers,
    ...(Array.isArray(reveals[i].crowd) ? { crowd: reveals[i].crowd } : {}),
    ...(typeof reveals[i].others === 'number' ? { others: reveals[i].others } : {}),
  }))
  return {
    sourceUrl: 'https://crowdict.com/archive/' + editionId,
    payload: { prompts },
  }
}

async function fetchArchiveFallback(date, editionId) {
  const sourceUrl = 'https://crowdict.com/archive/' + editionId
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error('Crowdict returned HTTP ' + response.status)
  const doc = parse(await response.text())
  const visible = doc.querySelectorAll('.ar-questions ol li').map((item) => item.text.trim())
  const state = doc
    .querySelectorAll('script')
    .map((script) => script.rawText)
    .find((text) => text.includes('$_TSR.router='))
  const day = state?.match(
    /day:\$R\[\d+\]=\{number:(\d+),date:"([\d-]+)",latest:\d+,prompts:\$R\[\d+\]=\[([\s\S]*?)\]\},seo:/,
  )
  if (!day || Number(day[1]) !== editionId || day[2] !== date)
    throw new Error('Unexpected Crowdict archive day ' + date)
  const prompts = Array.from(day[3].matchAll(/\{id:("(?:\\.|[^"\\])*"),text:("(?:\\.|[^"\\])*")\}/g), (match) => ({
    id: JSON.parse(match[1]),
    text: JSON.parse(match[2]),
  }))
  if (
    visible.length !== 10 ||
    prompts.length !== 10 ||
    new Set(prompts.map((p) => p.id)).size !== 10 ||
    prompts.some((prompt, i) => prompt.text !== visible[i])
  )
    throw new Error('Incomplete Crowdict prompts for ' + date)
  return { sourceUrl, payload: { prompts } }
}

const archiveBase = 'https://raw.githubusercontent.com/sfjchen/jon-fun/publisher-archive/crowdict/'

function boardRank(edition) {
  const prompts = edition?.payload?.prompts
  if (!Array.isArray(prompts) || prompts.length !== 10) return 0
  if (prompts.every((p) => Array.isArray(p.board) && p.board.length > 0)) return 2
  if (prompts.some((p) => (Array.isArray(p.board) && p.board.length > 0) || (Array.isArray(p.top) && p.top.length > 0)))
    return 1
  return 0
}

async function readExistingEdition(date) {
  const localPath = path.resolve(process.cwd(), '.publisher-editions', 'crowdict', `${date}.json`)
  try {
    return validatePublisherEdition('crowdict', date, JSON.parse(await readFile(localPath, 'utf8')))
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  const response = await fetch(`${archiveBase}${date}.json`, { signal: AbortSignal.timeout(8000) }).catch(() => null)
  if (!response?.ok) return null
  return validatePublisherEdition('crowdict', date, await response.json())
}

async function writeAtomicJson(destination, data) {
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })
  const temporary = path.join(path.dirname(destination), `.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
    await rename(temporary, destination)
  } finally {
    await rm(temporary, { force: true })
  }
}

for (let date = first; date <= last; date = shiftDay(date, 1)) {
  const editionId = 1 + (Date.parse(date) - Date.parse(epoch)) / 86400000
  const existing = await readExistingEdition(date)
  const oldRank = boardRank(existing)
  if (oldRank === 2) {
    console.log(date, 'already archived')
    continue
  }

  let captured = null
  if (date < siteDay()) {
    captured =
      (await fetchSessionBoard(date, editionId).catch(() => null)) ??
      (oldRank === 0 ? await fetchPastResults(date, editionId) : null) ??
      (existing ? null : await fetchArchiveFallback(date, editionId))
  } else {
    captured = await fetchSessionBoard(date, editionId)
  }

  if (!captured) {
    console.log(date, 'no upgrade available')
    continue
  }

  const boardVersion = crowdictBoardVersion(captured.payload.prompts)
  const nextEdition = validatePublisherEdition('crowdict', date, {
    format: 'publisher-edition/v1',
    game: 'crowdict',
    editionId,
    sourceDate: date,
    sourceUrl: captured.sourceUrl,
    payload: { ...captured.payload, boardVersion },
  })
  const newRank = boardRank(nextEdition)

  if (existing) {
    const oldVersion = crowdictBoardVersion(existing.payload.prompts)
    if (newRank <= oldRank || boardVersion === oldVersion) {
      console.log(date, 'no upgrade available')
      continue
    }
    const dir = path.resolve(process.cwd(), '.publisher-editions', 'crowdict')
    const archivedOld = validatePublisherEdition('crowdict', date, {
      ...existing,
      payload: { ...existing.payload, boardVersion: oldVersion },
    })
    await writeAtomicJson(path.join(dir, `${date}.${oldVersion}.json`), archivedOld)
    await writeAtomicJson(path.join(dir, `${date}.json`), nextEdition)
    console.log(date, editionId, 'upgraded', oldVersion, '->', boardVersion)
    continue
  }

  await savePublisherEdition('crowdict', date, nextEdition)
  console.log(date, editionId, captured.payload.prompts.length, boardVersion)
}
