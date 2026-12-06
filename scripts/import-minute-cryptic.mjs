/**
 * Fetches today's Minute Cryptic daily puzzle from minutecryptic.com
 * and writes a publisher-edition/v1 snapshot under .publisher-editions/minute-cryptic/.
 */

import fs from 'node:fs'
import path from 'node:path'

const ENDPOINT = 'https://www.minutecryptic.com/api/daily_puzzle/today?tz=America/Los_Angeles'

async function main() {
  const res = await fetch(ENDPOINT, {
    headers: { 'user-agent': 'sfjc.dev daily-capture' },
  })
  if (!res.ok) {
    throw new Error(`Minute Cryptic fetch failed: ${res.status} ${res.statusText}`)
  }
  const raw = await res.json()
  if (!raw?.date || !raw?.answer || !Array.isArray(raw?.clue)) {
    throw new Error('Minute Cryptic response missing required fields (date, answer, clue)')
  }

  const clueText = raw.clue.map((part) => part.text).join(' ')
  const edition = {
    schema: 'publisher-edition/v1',
    game: 'minute-cryptic',
    editionId: String(raw.puzzleId ?? raw.date),
    sourceDate: raw.date,
    sourceUrl: ENDPOINT,
    payload: {
      puzzleId: raw.puzzleId ?? raw.date,
      date: raw.date,
      clueText,
      setterName: raw.setterName ?? 'Minute Cryptic',
      answer: String(raw.answer).toUpperCase(),
      config: Array.isArray(raw.config) ? raw.config : [String(raw.answer).length],
      par: typeof raw.par === 'number' ? raw.par : 2,
      letterRevealOrder: Array.isArray(raw.letterRevealOrder) ? raw.letterRevealOrder : [],
      hints: Array.isArray(raw.hints) ? raw.hints : [],
      explainerVideo: raw.explainerVideo ?? null,
    },
  }

  const outDir = path.join(process.cwd(), '.publisher-editions', 'minute-cryptic')
  fs.mkdirSync(outDir, { recursive: true })
  const outPath = path.join(outDir, `${raw.date}.json`)
  if (!fs.existsSync(outPath)) {
    fs.writeFileSync(outPath, JSON.stringify(edition, null, 2) + '\n')
    console.log(`Saved ${outPath}`)
  } else {
    console.log(`Already exists: ${outPath}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
