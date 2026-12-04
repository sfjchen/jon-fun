/** Embeds the selected Classic Daily from Crowdict and links to personal score logging. */

import Link from 'next/link'
import { siteDay, validDay } from '@/lib/daily'
import { NOILLIRK_FIRST_DAY, noillirkEditionNumber } from '@/lib/noillirk'

export const metadata = { title: 'Noillirk' }

const publisher = 'https://crowdict.com'

/** Renders today's Crowdict iframe or the archive iframe for a selected date. */
export default async function Page({ searchParams }: { searchParams: Promise<{ d?: string | string[] }> }) {
  const { d } = await searchParams
  const today = siteDay()
  const day = validDay(d) && d >= NOILLIRK_FIRST_DAY && d <= today ? d : undefined
  const source = day ? publisher + '/archive/' + noillirkEditionNumber(day) : publisher
  const invalid = d !== undefined && day === undefined

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-lora text-2xl font-bold">
          Noillirk <span className="text-sm font-normal text-[var(--ink-muted)]">now Crowdict</span>
        </h1>
        <Link className="py-2.5 text-sm underline" href="/games/daily-collection">
          Daily games
        </Link>
      </div>
      <form action="/games/noillirk" method="get" className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="crowdict-date" className="sr-only sm:not-sr-only">
          Puzzle date
        </label>
        <input
          id="crowdict-date"
          name="d"
          type="date"
          required
          defaultValue={day ?? today}
          min={NOILLIRK_FIRST_DAY}
          max={today}
          className="rounded border border-[var(--ink-border)] bg-[var(--ink-paper)] p-2"
        />
        <button className="rounded border border-[var(--ink-border)] px-3 py-2">Open edition</button>
        <Link className="px-2 py-2.5 underline" href="/games/noillirk">
          Today
        </Link>
      </form>
      {invalid ? (
        <p role="alert">Choose a published date from October 15, 2026 through today.</p>
      ) : (
        <>
          <p className="text-sm text-[var(--ink-muted)]">
            To sign in or access progress saved on the publisher’s site,{' '}
            <a className="underline" href={source} target="_blank" rel="noreferrer">
              open this edition on Crowdict
            </a>
            .
          </p>
          <p className="text-sm text-[var(--ink-muted)]">
            After Classic Crowd, choose Share &amp; challenge → Copy text, then{' '}
            <Link className="underline" href="/games/daily-collection#noillirk">
              log your result
            </Link>
            .
          </p>
          <iframe
            title={day ? 'Crowdict puzzle for ' + day : 'Crowdict daily puzzle'}
            src={source}
            sandbox="allow-same-origin allow-scripts allow-forms"
            allow="clipboard-write"
            className="min-h-[42rem] w-full rounded-xl border border-[var(--ink-border)] bg-white"
          />
        </>
      )}
    </div>
  )
}
