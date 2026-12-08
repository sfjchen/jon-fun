'use client'

/**
 * Lists every daily game in 2 groups: the ones with a page on this site, and the ones played on their publisher's site,
 * whose shared result can be pasted in to keep a personal history on this device and its synced devices.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { playSound } from '@/lib/sound'
import { DailyHeader } from '@/components/daily/DailyDrawer'
import { siteDay, validDay } from '@/lib/daily'
import { NOILLIRK_FIRST_DAY, NOILLIRK_MAX_POINTS, noillirkSharedScore } from '@/lib/noillirk'
import { FRAMED_IDS, playUrl } from '@/lib/publisher-play'
import { STATE_PULLED } from '@/lib/stateSync'

import { COLLECTION_PLAYERS, TOP_LEVEL_PLAY } from '@/lib/publisher-collection'

const titles = [
  ['Krillion', '/games/krillion'],
  ['Noillirk', '/games/noillirk'],
  ['Wordle', '/games/wordle'],
  ['Connections', '/games/connections/daily'],
  ['Chainle', '/games/chainle'],
  ['Daily Orbs', '/games/orbs'],
  ['Kabloom', '/games/kabloom'],
  ['Headcount', '/games/headcount'],
  ['Mini', '/games/mini'],
  ['Crossword', '/games/crossword'],
  ['Spelling Bee', '/games/spelling-bee'],
  ['Anthropeum', '/games/anthropeum'],
  ['Fermi', '/games/fermi'],
  ['Travle', '/games/travle'],
  ['Worldle', '/games/worldle'],
  ['MapTap', '/games/maptap'],
  ['Daily Roll', '/games/daily-roll'],
  ['Perceptle', '/games/perceptle'],
  ['Statlas', '/games/statlas'],
  ['Pyralinks', '/games/pyralinks'],
  ...COLLECTION_PLAYERS.map((game) => [game.title, '/games/' + game.id] as const),
  ['Statlas (Beta)', 'https://geographido.com/statlas'],
  ['World Warp', '/games/world-warp'],
  ['Pyralinks (Beta)', 'https://www.pyralinks.com'],
  ['Wonderhop: Past / Future (Beta)', 'https://wonderhop.io/en/oldest-or-newest-game'],
] as const

/** Whether a game is played on its publisher's site, either straight from this list or from its page here. */
const elsewhere = (url: string) => TOP_LEVEL_PLAY.has(url)

/** The list in its 2 groups, each with a heading and a line on how its results are kept. */
const groups = [
  ['On sfjc.dev', 'Each opens its own page on this site.', titles.filter(([, url]) => !elsewhere(url))],
  [
    'On the publisher’s site',
    'Paste the shared result to keep it in your personal history.',
    titles.filter(([, url]) => elsewhere(url)),
  ],
] as const

const prefix = 'daily-collection:v1:'
type Saved = { title: string; day: string; result: string; score?: number }

/**
 * Renders the game list, the result form of the game being logged, and the saved history with its export.
 */
export default function Page() {
  const [records, setRecords] = useState<Saved[]>([])
  const [editing, setEditing] = useState('')
  const [day, setDay] = useState('')
  const [result, setResult] = useState('')
  const [notice, setNotice] = useState('')
  const today = siteDay()
  const noillirkDone = records.find((r) => r.title === 'Noillirk' && r.day === today && r.score !== undefined)

  /** Reads personal results and scores any Classic Crowd shares that match their saved date. */
  function read() {
    const rows: Saved[] = []
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      try {
        const row = JSON.parse(localStorage.getItem(key) ?? 'null') as Saved
        if (
          row &&
          typeof row.result === 'string' &&
          typeof row.day === 'string' &&
          titles.some(([t]) => t === row.title)
        ) {
          const score = row.title === 'Noillirk' && validDay(row.day) ? noillirkSharedScore(row.result, row.day) : null
          rows.push({ title: row.title, day: row.day, result: row.result, ...(score !== null && { score }) })
        }
      } catch {
        continue
      }
    }
    setRecords(rows.sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title)))
  }
  useEffect(() => {
    const initialRead = window.setTimeout(read, 0)
    window.addEventListener('storage', read)
    window.addEventListener('focus', read)
    window.addEventListener(STATE_PULLED, read)
    return () => {
      window.clearTimeout(initialRead)
      window.removeEventListener('storage', read)
      window.removeEventListener('focus', read)
      window.removeEventListener(STATE_PULLED, read)
    }
  }, [])
  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-5">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-3xl font-bold">Daily games</h1>
        <DailyHeader />
      </header>
      {groups.map(([heading, note, list]) => (
        <section key={heading} className="space-y-2" aria-label={heading}>
          <h2 className="text-xl font-semibold">{heading}</h2>
          <p className="text-[var(--ink-muted)]">{note}</p>
          <div className="grid grid-cols-2 gap-2">
            {list.map(([title, url]) => (
              <section
                key={title}
                id={title === 'Noillirk' ? 'noillirk' : undefined}
                className={
                  'flex flex-col justify-center rounded-xl border px-3 py-1.5' +
                  (editing === title ? ' col-span-2' : '') +
                  (title === 'Noillirk' && noillirkDone ? ' bg-green-500/15' : '')
                }
              >
                {url.startsWith('/') ? (
                  <Link className="block py-1.5 font-semibold hover:underline" href={url}>
                    {title === 'Noillirk' ? 'Noillirk (Crowdict)' : title}
                  </Link>
                ) : (
                  <a className="block py-1.5 font-semibold hover:underline" href={url} target="_blank" rel="noreferrer">
                    {title} ↗
                  </a>
                )}
                {title === 'Noillirk' && noillirkDone && (
                  <p className="pb-1.5 text-sm">
                    Done · {noillirkDone.score}/{NOILLIRK_MAX_POINTS} · Unverified
                  </p>
                )}
                {(title === 'Noillirk' ||
                  FRAMED_IDS.some((id) => playUrl(id) === url) ||
                  COLLECTION_PLAYERS.some((game) => game.title === title)) && (
                  <button
                    className="self-start pb-1.5 text-sm text-[var(--ink-muted)] underline"
                    onClick={() => {
                      setEditing(title)
                      setDay(today)
                      setResult(records.find((r) => r.title === title && r.day === today)?.result ?? '')
                      setNotice('')
                    }}
                  >
                    Log result
                  </button>
                )}
                {editing === title && (
                  <form
                    className="w-full space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const share = result.trim()
                      if (!share) return
                      if (
                        title === 'Noillirk' &&
                        (!validDay(day) || day > siteDay() || noillirkSharedScore(share, day) === null)
                      ) {
                        setNotice('Paste the Classic Crowd share text for the selected edition.')
                        return
                      }
                      try {
                        localStorage.setItem(prefix + title + ':' + day, JSON.stringify({ title, day, result: share }))
                        read()
                        playSound('correct')
                        setEditing('')
                        setNotice(
                          title === 'Noillirk' ? 'Unverified score saved to personal history.' : 'Result saved.',
                        )
                      } catch {
                        playSound('wrong')
                        setNotice('Could not save this result on this device.')
                      }
                    }}
                  >
                    <label>
                      Edition{' '}
                      <input
                        required
                        type="date"
                        min={title === 'Noillirk' ? NOILLIRK_FIRST_DAY : undefined}
                        max={today}
                        value={day}
                        onChange={(e) => {
                          setDay(e.target.value)
                          setResult(records.find((r) => r.title === title && r.day === e.target.value)?.result ?? '')
                        }}
                      />
                    </label>
                    {title === 'Noillirk' && (
                      <p className="text-sm text-[var(--ink-muted)]">
                        Paste the text from Crowdict’s Share &amp; challenge → Copy text. Scores are unverified.
                      </p>
                    )}
                    <textarea
                      className="w-full rounded border p-2"
                      aria-label="Shared result"
                      required
                      maxLength={5000}
                      value={result}
                      onChange={(e) => setResult(e.target.value)}
                    />
                    <button className="underline">Save result</button>{' '}
                    <button type="button" onClick={() => setEditing('')}>
                      Cancel
                    </button>
                  </form>
                )}
              </section>
            ))}
          </div>
        </section>
      ))}
      <p role="status">{notice}</p>
      <h2 className="text-xl font-semibold">Personal history ({records.length})</h2>
      {!!records.length && (
        <button
          className="underline"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }))
            const link = document.createElement('a')
            link.href = url
            link.download = 'daily-game-results.json'
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
          }}
        >
          Export results
        </button>
      )}
      {records.map((r) => (
        <details key={r.title + r.day}>
          <summary>
            {r.day} · {r.title}
            {r.score !== undefined && ` · ${r.score}/${NOILLIRK_MAX_POINTS} · Unverified`}
          </summary>
          <p className="whitespace-pre-wrap">{r.result}</p>
        </details>
      ))}
    </div>
  )
}
