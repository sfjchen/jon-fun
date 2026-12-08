'use client'

/*
 * A picked day's riddle and pun line for the Daily drawer. The riddle's title and setup link to that day's riddle
 * (today and earlier), and the pun line shows the line the home page shows that day, a tap stepping through a big
 * holiday's few. The drawer loads this file on its own, so the riddle bank stays out of every page's bundle.
 */

import Image from 'next/image'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { quipsOn } from '@/data/season-quips'
import { riddleFor } from '@/lib/riddle'
import { playSound } from '@/lib/sound'

/**
 * Renders the day's riddle link (up to `today`) and its pun line, with a counter when the day has more than 1 line.
 * `onOpen` closes the drawer as the riddle opens.
 */
export default function DayQuips({ day, today, onOpen }: { day: string; today: string; onOpen: () => void }) {
  const quips = useMemo(() => {
    const [y, m, d] = day.split('-').map(Number)
    return quipsOn(new Date(y!, m! - 1, d!))
  }, [day])
  const [at, setAt] = useState({ day: '', i: 0 })
  const i = at.day === day ? at.i : 0
  const quip = quips[i]
  const riddle = day <= today ? riddleFor(day) : null
  return (
    <section
      aria-label="Riddle and pun of the day"
      className="mb-4 space-y-2.5 rounded-xl bg-[var(--ink-paper)] p-3 text-sm"
    >
      {riddle && (
        <Link href={`/games/riddle?d=${day}`} prefetch={false} onClick={onOpen} className="group flex items-start gap-2">
          <Image src="/doodles/notebook/riddle.svg" alt="" width={24} height={24} className="h-6 w-6 shrink-0" />
          <span className="min-w-0">
            <span className="font-semibold group-hover:underline">Riddle · {riddle.title}</span>
            <span className="line-clamp-2 text-[var(--ink-muted)]">{riddle.setup}</span>
          </span>
        </Link>
      )}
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
