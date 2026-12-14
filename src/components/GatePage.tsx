'use client'

/**
 * The password screen of a gated party site (/goonies, /sibbos), shown in place of the site until the browser has its
 * cookie. The proxy rewrites here, so the address bar keeps the site's address and a reload after the right password
 * opens it. It wears the home page's Christmas doodles: a Santa hat on the title and, on wide screens, baubles that
 * swing when batted and margin toys.
 */

import { useState } from 'react'
import { LogoHat, MarginDoodles } from '@/components/season/doodles'
import type { Site } from '@/lib/gated-sites'

/** Traces the bumpy snow cap along the card's top edge, like the snow on the home page's tiles in winter. */
const CAP =
  'M0 16' +
  Array.from(
    { length: 6 },
    (_, i) =>
      ` Q${i * 64 + 16} ${i % 2 ? 3 : -2} ${i * 64 + 32} 16 Q${i * 64 + 48} ${i % 2 ? -2 : 4} ${i * 64 + 64} 16`,
  ).join('')

/**
 * Renders the password form for site, titled "<first> <accent>" with hint over the box, and reloads the page once the
 * password is accepted.
 */
export default function GatePage({
  site,
  first,
  accent,
  hint,
}: {
  site: Site
  first: string
  accent: string
  hint: string
}) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  /** Sends the guess and reloads on success. */
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const r = await fetch(`/api/${site}/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: pw }),
    }).catch(() => null)
    setBusy(false)
    if (r?.ok) location.replace(location.pathname.startsWith(`/${site}`) ? location.href : `/${site}/index.html`)
    else setErr(r?.status == 429 ? 'Too many tries. Wait a minute.' : 'Not quite. Try again.')
  }

  return (
    <main className="notebook-line-paper relative flex min-h-[100svh] items-center justify-center p-6 font-['Patrick_Hand',cursive] text-[#1a1a1a]">
      <div className="pointer-events-none absolute inset-x-0 top-[120px] h-[900px] overflow-visible">
        <MarginDoodles phase="xmas" />
      </div>
      <form
        onSubmit={submit}
        className="relative grid w-full max-w-sm gap-4 rounded-[10px] border border-[#eee9e2] bg-[#faf6f0] px-6 pt-8 pb-6 shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
      >
        <svg
          viewBox="0 0 384 22"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute -top-[15px] right-[3px] left-[3px] h-[22px] w-[calc(100%-6px)]"
        >
          <path d={CAP + ' V22 H0 Z'} fill="#fff" />
          <path d={CAP} fill="none" stroke="#1a1a1a" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        </svg>
        <h1 className="text-center text-5xl leading-none">
          <span className="relative">
            <LogoHat phase="xmas" />
            {first}
          </span>{' '}
          <span className="text-[#8c3838]">{accent}</span>
        </h1>
        <label className="grid gap-2 text-xl">
          {hint}
          <input
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoFocus
            autoComplete="off"
            className="min-h-12 rounded-xl border-[1.5px] border-[#1a1a1a] bg-white px-3 text-xl"
          />
        </label>
        <button
          disabled={busy || !pw.trim()}
          className="min-h-12 rounded-full bg-[#1a1a1a] text-xl text-white disabled:opacity-50"
        >
          Let me in
        </button>
        <p className="min-h-6 text-center text-lg text-[#8c3838]" aria-live="polite">
          {err}
        </p>
      </form>
    </main>
  )
}
