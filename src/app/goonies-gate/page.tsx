'use client'

/**
 * The password screen shown in place of /goonies until the browser has the Goonies cookie. The proxy rewrites here,
 * so the address bar keeps the /goonies address and a reload after the right password opens the site.
 */

import { useState } from 'react'

/**
 * Renders the password form and reloads the page once the password is accepted.
 */
export default function GooniesGate() {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  /** Sends the guess and reloads on success. */
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const r = await fetch('/api/goonies/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: pw }),
    }).catch(() => null)
    setBusy(false)
    if (r?.ok) location.replace(location.pathname.startsWith('/goonies') ? location.href : '/goonies/index.html')
    else setErr(r?.status == 429 ? 'Too many tries. Wait a minute.' : 'Not quite. Try again.')
  }

  return (
    <main
      className="flex min-h-[80vh] items-center justify-center p-6"
      style={{ background: '#141213', color: '#f7f5f1' }}
    >
      <form onSubmit={submit} className="grid w-full max-w-sm gap-4">
        <h1 className="text-4xl font-black">
          Goonies <span style={{ color: '#e0463c' }}>Christmas</span>
        </h1>
        <label className="grid gap-2 text-base">
          What&apos;s Jon saved as in your phone?
          <input
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoFocus
            autoComplete="off"
            className="min-h-12 rounded-lg border px-3 text-base"
            style={{ background: '#1e1b1c', borderColor: '#a39b9d', color: '#f7f5f1' }}
          />
        </label>
        <button
          disabled={busy || !pw.trim()}
          className="min-h-12 rounded-lg font-bold text-white disabled:opacity-50"
          style={{ background: '#e0463c' }}
        >
          Let me in
        </button>
        <p className="min-h-6" style={{ color: '#f3cfd3' }} aria-live="polite">
          {err}
        </p>
      </form>
    </main>
  )
}
