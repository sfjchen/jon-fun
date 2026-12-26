'use client'

/**
 * Review page for a Jeopardy board's draft: every person's candidate questions by price, with approve, cut, move
 * to another price, inline edits and added questions. Edits save by themselves and rewrite the board's clues, so
 * the board always plays the approved card per price (else the first one not cut). "Next to pick" jumps to the first
 * price with nothing approved, and "Approve the rest" takes a person's current cards for every price still open.
 */

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ensureSyncIdentity, getEffectiveUserId } from '@/lib/syncIdentity'
import { PRICES, pickFor, siteOf, type ReviewCard, type ReviewDoc, type ReviewPerson } from '@/lib/jeopardy-review'

type Status = 'loading' | 'locked' | 'missing' | 'ready'

/** Reports whether a person has an approved card at a price. */
const has = (p: ReviewPerson, pr: number) => p.cards.some((c) => c.price == pr && c.st == 'ok')

/** Returns a draft as text that stays the same when the database reorders its keys. */
const stable = (d: ReviewDoc) =>
  JSON.stringify(d.people.map((p) => [p.name, !!p.off, p.cards.map((c) => [c.id, c.q, c.a, c.price, c.st])]))

const btn =
  'inline-flex min-h-10 items-center rounded-full border px-3 py-1 text-sm border-ink-border bg-ink-bg text-ink-text'
const field =
  'mt-0.5 block w-full rounded-lg border border-ink-border bg-white px-2 py-1.5 text-base text-ink-text outline-none focus:border-ink-accent'

/**
 * Renders the review page and keeps the draft in sync with the server.
 */
export default function JeopardyReviewPage() {
  const slug = useParams<{ slug: string }>()?.slug || ''
  const site = siteOf(slug)
  const [status, setStatus] = useState<Status>('loading')
  const [doc, setDoc] = useState<ReviewDoc | null>(null)
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState('')
  const [showCuts, setShowCuts] = useState(false)
  const ver = useRef(0)
  const uid = useRef('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const docRef = useRef<ReviewDoc | null>(null)
  const busy = useRef(false)
  const lost = useRef<string[]>([])

  useEffect(() => {
    let dead = false
    ;(async () => {
      await ensureSyncIdentity().catch(() => {})
      uid.current = getEffectiveUserId()
      const r = await fetch(`/api/${site}/jeopardy?slug=${slug}&userId=${encodeURIComponent(uid.current)}`)
      if (dead) return
      if (r.status == 401) return setStatus('locked')
      if (!r.ok) return setStatus('missing')
      const j = await r.json()
      ver.current = j.version
      setTitle(j.title)
      docRef.current = j.doc
      setDoc(j.doc)
      setStatus('ready')
    })()
    return () => {
      dead = true
    }
  }, [slug, site])

  // Posts the draft 1 save at a time, again if it changed meanwhile, and on a version clash takes the server's copy.
  const push = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    let sent: ReviewDoc | null = null
    while (sent != docRef.current) {
      sent = docRef.current
      setSaving('Saving…')
      const r: Response | null = await fetch(`/api/${site}/jeopardy`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug, userId: uid.current, version: ver.current, doc: sent }),
      }).catch(() => null)
      const j: { version: number; doc?: ReviewDoc } | null =
        r?.ok || r?.status == 409 ? await r.json().catch(() => null) : null
      if (r?.status == 409 && j?.doc) {
        ver.current = j.version
        // an earlier save that landed without its answer arriving is still mine, so the newer edits go on top of it
        if (lost.current.includes(stable(j.doc))) {
          sent = null
          continue
        }
        docRef.current = sent = j.doc
        setDoc(j.doc)
        setSaving('Changed on another device, reloaded')
      } else if (!j || !r?.ok) {
        if (sent) lost.current.push(stable(sent))
        setSaving('Not saved, retrying on next edit')
        break
      } else {
        ver.current = j.version
        lost.current = []
        setSaving('Saved')
      }
    }
    busy.current = false
  }, [slug, site])

  // Applies a change to 1 person and saves shortly after the last edit.
  const edit = useCallback(
    (pi: number, fn: (p: ReviewPerson) => ReviewPerson) => {
      const d = docRef.current
      if (!d) return
      const next = { people: d.people.map((p, i) => (i == pi ? fn(p) : p)) }
      docRef.current = next
      setDoc(next)
      setSaving('Editing…')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(push, 700)
    },
    [push],
  )

  if (status == 'loading') return <p className="p-8 text-center text-ink-muted">Loading…</p>
  if (status == 'locked')
    return (
      <p className="p-8 text-center text-ink-text">
        Enter the {site == 'sibbos' ? 'Sibbos' : 'Tahoe'} password at{' '}
        <a className="underline" href={`/${site}`}>
          sfjc.dev/{site}
        </a>{' '}
        first, then reload.
      </p>
    )
  if (status == 'missing' || !doc)
    return <p className="p-8 text-center text-ink-text">This draft isn&apos;t on this device&apos;s sync account.</p>

  const on = doc.people.filter((p) => !p.off)
  const total = on.length * PRICES.length
  const left = on.flatMap((p) => PRICES.filter((pr) => !has(p, pr)).map((pr) => `p-${p.name}-${pr}`))

  return (
    <div className="sticky-page mx-auto max-w-3xl bg-ink-bg pb-24 text-ink-text sm:px-3">
      <header className="sticky top-0 z-10 border-b border-ink-border bg-ink-bg py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-bold">Review: {title}</h1>
          <span className="text-sm text-ink-muted">{saving}</span>
          {left[0] && (
            <button
              className={`${btn} border-ink-accent font-semibold`}
              onClick={() => document.getElementById(left[0]!)?.scrollIntoView({ behavior: 'smooth' })}
            >
              Next to pick
            </button>
          )}
          <Link className={btn} href={`/games/jeopardy/play/${slug}`} prefetch={false}>
            Play board
          </Link>
        </div>
        <p className="mt-1 text-sm leading-tight text-ink-muted">
          {total - left.length}/{total} approved. Tap any question or answer to edit it. Unapproved prices play the
          first card not cut.
          <label className="ml-3 whitespace-nowrap">
            <input type="checkbox" checked={showCuts} onChange={(e) => setShowCuts(e.target.checked)} /> Show cuts
          </label>
        </p>
        <nav className="mt-2 flex gap-1 overflow-x-auto pb-1">
          {doc.people.map((p) => {
            const n = PRICES.filter((pr) => has(p, pr)).length
            return (
              <a
                key={p.name}
                href={`#p-${p.name}`}
                className={`${btn} whitespace-nowrap ${p.off ? 'opacity-40' : ''} ${n == PRICES.length ? 'border-ink-accent' : ''}`}
              >
                {p.name} {n}/{PRICES.length}
              </a>
            )
          })}
        </nav>
      </header>
      {doc.people.map((p, pi) => (
        <section key={p.name} id={`p-${p.name}`} className="scroll-mt-40 pt-6">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold">{p.name}</h2>
            <label className="text-sm text-ink-muted">
              <input type="checkbox" checked={!p.off} onChange={() => edit(pi, (x) => ({ ...x, off: !x.off }))} /> On
              the board
            </label>
            {!p.off && PRICES.some((pr) => !has(p, pr)) && (
              <button
                className={`${btn} ml-auto`}
                onClick={() =>
                  edit(pi, (x) => {
                    const ids = PRICES.filter((pr) => !has(x, pr)).map((pr) => pickFor(x, pr)?.id)
                    return {
                      ...x,
                      cards: x.cards.map((c) => (ids.includes(c.id) && c.q && c.a ? { ...c, st: 'ok' as const } : c)),
                    }
                  })
                }
              >
                Approve the rest
              </button>
            )}
          </div>
          {PRICES.map((pr) => (
            <Price key={pr} p={p} pr={pr} showCuts={showCuts} edit={(fn) => edit(pi, fn)} />
          ))}
        </section>
      ))}
    </div>
  )
}

/**
 * Renders 1 price of a person: its cards, approved first, and a button that adds a blank card.
 */
function Price(props: {
  p: ReviewPerson
  pr: number
  showCuts: boolean
  edit: (fn: (p: ReviewPerson) => ReviewPerson) => void
}) {
  const { p, pr, showCuts, edit } = props
  const live = pickFor(p, pr)
  const rank = (c: ReviewCard) => (c.st == 'ok' ? 0 : c.st == 'cut' ? 2 : 1)
  const cards = p.cards.filter((c) => c.price == pr && (showCuts || c.st != 'cut')).sort((a, b) => rank(a) - rank(b))
  const cuts = p.cards.filter((c) => c.price == pr && c.st == 'cut').length
  // Updates 1 card; approving it un-approves the other card approved at its price.
  const set = (id: string, patch: Partial<ReviewCard>) =>
    edit((x) => {
      const me = { ...x.cards.find((k) => k.id == id)!, ...patch }
      const clash = (c: ReviewCard) => me.st == 'ok' && c.st == 'ok' && c.price == me.price
      return { ...x, cards: x.cards.map((c) => (c.id == id ? me : clash(c) ? { ...c, st: '' as const } : c)) }
    })
  return (
    <div id={`p-${p.name}-${pr}`} className="scroll-mt-40 pt-4">
      <div className="flex items-baseline gap-2">
        <h3 className="text-lg font-bold text-ink-accent">${pr}</h3>
        {!showCuts && cuts > 0 && <span className="text-xs text-ink-muted">{cuts} cut</span>}
        <button
          className="ml-auto text-sm text-ink-muted underline"
          onClick={() =>
            edit((x) => ({
              ...x,
              cards: [
                ...x.cards,
                { id: `u${Date.now().toString(36)}`, q: '', a: '', src: 'Added by Jon', price: pr, st: '' },
              ],
            }))
          }
        >
          + Add a question
        </button>
      </div>
      {cards.map((c) => (
        <div
          key={c.id}
          className={`mt-2 rounded-xl border p-3 ${c.st == 'ok' ? 'border-2 border-ink-accent bg-ink-paper' : 'border-ink-border'} ${c.st == 'cut' ? 'opacity-40' : ''}`}
        >
          <label className="block text-xs text-ink-muted">
            Question
            <textarea
              className={`${field} field-sizing-content resize-none`}
              rows={2}
              value={c.q}
              placeholder="Type the question"
              onChange={(e) => set(c.id, { q: e.target.value })}
            />
          </label>
          <label className="mt-2 block text-xs text-ink-muted">
            Answer
            <input
              className={`${field} font-semibold`}
              value={c.a}
              placeholder="Type the answer"
              onChange={(e) => set(c.id, { a: e.target.value })}
            />
          </label>
          {c.src && <p className="mt-1 text-xs text-ink-muted">{c.src}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button className={btn} onClick={() => set(c.id, { st: c.st == 'ok' ? '' : 'ok' })}>
              {c.st == 'ok' ? '✓ Approved' : 'Approve'}
            </button>
            <button className={btn} onClick={() => set(c.id, { st: c.st == 'cut' ? '' : 'cut' })}>
              {c.st == 'cut' ? 'Restore' : 'Cut'}
            </button>
            <select
              className={btn}
              value={c.price}
              onChange={(e) => set(c.id, { price: Number(e.target.value), st: c.st == 'ok' ? '' : c.st })}
            >
              {PRICES.map((v) => (
                <option key={v} value={v}>
                  ${v}
                </option>
              ))}
            </select>
            {live?.id == c.id && <span className="text-xs text-ink-muted">On the board</span>}
          </div>
        </div>
      ))}
    </div>
  )
}
