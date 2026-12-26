'use client'

/*
 * Shows iPhone Safari visitors on any page a small card with the 3 taps that add sfjc.dev to the Home Screen,
 * each with a marked screenshot, from their 2nd visit on (a visit is a browser session). "Not now" brings it back
 * after a few days, and 2 skips stop it, as does opening the site from the Home Screen.
 */

import Image from 'next/image'
import { useEffect, useState } from 'react'

const KEY = 'sfjc_home_screen'
const VISIT = 'sfjc_home_screen_visit'
const MAX_SKIPS = 2
const SKIP_GAP_MS = 3 * 86_400_000
/** Lets the page settle before the card slides in. */
const SHOW_DELAY_MS = 1500

type TipState = { done?: boolean; skips: number; next: number; visits?: number }

const STEPS = [
  { label: 'Tap the menu', src: '/home-screen/step1.webp', w: 660, h: 124, cls: 'w-full' },
  { label: 'Tap Share', src: '/home-screen/step2.webp', w: 355, h: 132, cls: 'w-[70%]' },
  { label: 'Tap Add to Home Screen', src: '/home-screen/step3.webp', w: 600, h: 154, cls: 'w-full' },
]

/** Returns the stored tip state. Storage errors (private browsing) read as done, so the card stays away. */
function readTip(): TipState {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{"skips":0,"next":0}') as TipState
  } catch {
    return { done: true, skips: 0, next: 0 }
  }
}

/** Saves the tip state, ignoring storage errors. */
function saveTip(s: TipState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {}
}

/** Renders the Home Screen card when it is due on an iPhone outside the Home Screen app. */
export function HomeScreenTip() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    /* Marks it done inside the Home Screen app, else opens it after a beat when due on an iPhone. */
    if (window.top !== window.self) return // a game framed in another page is not worth a Home Screen icon
    const nav = navigator as Navigator & { standalone?: boolean }
    if (nav.standalone || window.matchMedia('(display-mode: standalone)').matches) {
      saveTip({ ...readTip(), done: true })
      return
    }
    // Counts each browser session once, so a first-time visitor never sees the card.
    const s = readTip()
    try {
      if (!sessionStorage.getItem(VISIT)) {
        sessionStorage.setItem(VISIT, '1')
        s.visits = (s.visits ?? 0) + 1
        saveTip(s)
      }
    } catch {}
    if (
      !/iPhone|iPod/.test(navigator.userAgent) ||
      (s.visits ?? 0) < 2 ||
      s.done ||
      s.skips >= MAX_SKIPS ||
      Date.now() < s.next
    )
      return
    const t = window.setTimeout(() => setOpen(true), SHOW_DELAY_MS)
    return () => window.clearTimeout(t)
  }, [])

  if (!open) return null

  /** Closes the card until the next gap. */
  const close = () => {
    const s = readTip()
    saveTip({ ...s, skips: s.skips + 1, next: Date.now() + SKIP_GAP_MS })
    setOpen(false)
  }

  return (
    <div
      role="dialog"
      aria-label="Add sfjc.dev to your Home Screen"
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto max-w-sm rounded-2xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-3 text-sm text-[var(--ink-text)] shadow-[0_6px_20px_rgba(0,0,0,0.15)]"
    >
      <p className="mb-2 font-semibold">Add sfjc.dev to your Home Screen</p>
      <ol className="space-y-2">
        {STEPS.map((st, i) => (
          <li key={st.src} className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-xs leading-tight">
              <b>{i + 1}.</b> {st.label}
            </span>
            <span className="flex min-w-0 flex-1">
              <Image
                src={st.src}
                alt=""
                width={st.w}
                height={st.h}
                unoptimized
                className={`${st.cls} h-auto rounded-lg`}
              />
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          className="min-h-9 rounded border border-[var(--ink-border)] px-3 font-semibold"
          onClick={close}
        >
          Not now
        </button>
      </div>
    </div>
  )
}
