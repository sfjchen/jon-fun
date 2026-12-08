'use client'

/*
 * A picked day's pun line for the Daily drawer: the line the home page shows that day, a tap stepping through a big
 * holiday's few. The drawer loads this file on its own, so the pun banks stay out of every page's bundle.
 */

import { useMemo, useState } from 'react'
import { quipsOn } from '@/data/season-quips'
import { playSound } from '@/lib/sound'

/**
 * Renders the day's pun line, with a counter when the day has more than 1 line.
 */
export default function DayQuips({ day }: { day: string }) {
  const quips = useMemo(() => {
    const [y, m, d] = day.split('-').map(Number)
    return quipsOn(new Date(y!, m! - 1, d!))
  }, [day])
  const [at, setAt] = useState({ day: '', i: 0 })
  const i = at.day === day ? at.i : 0
  const quip = quips[i]
  return (
    <section aria-label="Pun of the day" className="mb-4 rounded-xl bg-[var(--ink-paper)] p-3 text-sm">
      {quip && (
        <button
          type="button"
          disabled={quips.length < 2}
          onClick={() => {
            playSound('flip')
            setAt({ day, i: (i + 1) % quips.length })
          }}
          aria-label={quips.length > 1 ? `Pun ${i + 1} of ${quips.length}, tap for the next` : undefined}
          className="flex w-full items-start gap-2 text-left disabled:cursor-default"
          style={{ color: 'var(--ink-accent)' }}
        >
          <span aria-hidden className="w-6 shrink-0 text-center text-base leading-5">
            ✎
          </span>
          <span className="min-w-0 flex-1 text-balance">
            {typeof quip === 'string' ? (
              quip
            ) : (
              <>
                {quip.q} <span className="font-semibold">{quip.a}</span>
              </>
            )}
          </span>
          {quips.length > 1 && (
            <span className="shrink-0 text-xs text-[var(--ink-muted)] tabular-nums">
              {i + 1}/{quips.length} ›
            </span>
          )}
        </button>
      )}
    </section>
  )
}
