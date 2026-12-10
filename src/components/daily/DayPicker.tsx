'use client'

/*
 * Day stepper shared by the game header and the Daily drawer: ‹ and › step 1 day, the date field jumps anywhere in
 * range, and Today returns to today. Shift+← → step days from anywhere, the plain arrows while the picker is in use,
 * and T returns to today.
 */

import { useEffect, useRef } from 'react'
import { shiftDay, validDay } from '@/lib/daily'
import { isTypingTarget } from '@/lib/keyboard'
import { playSound } from '@/lib/sound'

/** Whether the player last used a day picker, which keeps the arrow keys on it until they click or type elsewhere. */
let armed = false

export const action =
  'press rounded-full px-1.5 py-2 text-xs hover:bg-[var(--ink-border)]/40 disabled:opacity-30 sm:px-2.5 sm:py-1.5 sm:text-sm'

type DayPickerProps = {
  day: string
  /** Today's site day, or '' before hydration, which hides Today. */
  today: string
  minDay: string
  /** The last day allowed, or undefined to allow future days. */
  maxDay?: string | undefined
  go: (day: string) => void
  className?: string
  /** Makes the arrow keys step days whenever the picker is on screen, for pages where nothing else uses them. */
  keys?: boolean
  /**
   * Stretches the picker across the room its row leaves, showing a short centered date ("Dec 8", the year only off
   * today's year) so it fits beside other controls on a narrow phone.
   */
  fill?: boolean
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')

/** Shared box for the joined arrows and date field, so each arrow is a full-height button, not just its glyph. */
const arrow =
  'flex items-center justify-center text-lg leading-none hover:bg-[var(--ink-border)]/40 disabled:pointer-events-none ' +
  'disabled:opacity-30'

/**
 * Renders the arrows and date field as 1 joined box, plus a Today button off today, calling `go` with any valid day
 * the player picks.
 */
export default function DayPicker({
  day,
  today,
  minDay,
  maxDay,
  go: pick,
  className = '',
  keys = false,
  fill = false,
}: DayPickerProps) {
  const go = (d: string) => (playSound('tick'), pick(d))
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = nav.current,
        t = e.target as HTMLElement | null,
        inside = !!el?.contains(t)
      if (!el || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || (inside && t?.tagName === 'INPUT')) return
      const modal = document.querySelector('[aria-modal="true"]')
      if (modal && !modal.contains(el)) return
      const typing = isTypingTarget(t)
      // Shift+← → step days from anywhere outside a text field, so the plain arrows stay with the game.
      const shifted = e.shiftKey && !typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      if (!(inside || armed || shifted || (keys && !typing))) return
      const to =
        e.key === 'ArrowLeft'
          ? shiftDay(day, -1)
          : e.key === 'ArrowRight'
            ? shiftDay(day, 1)
            : e.key.toLowerCase() === 't' && !typing
              ? today
              : ''
      if (!to) {
        if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace' || e.key.startsWith('Arrow')) armed = false
        return
      }
      e.preventDefault()
      e.stopPropagation()
      if (to !== day && to >= minDay && (maxDay === undefined || to <= maxDay)) go(to)
    }
    const onPointer = (e: PointerEvent) => {
      armed = !!nav.current?.contains(e.target as Node)
    }
    // Runs before the game's own key handlers, so the arrows keep stepping days while the picker is in use.
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  })
  return (
    <nav
      ref={nav}
      aria-label="Puzzle date"
      className={`flex items-center text-sm ${fill ? 'min-w-0 flex-1 gap-1' : 'shrink-0 gap-1 sm:gap-1.5'} ${className}`}
    >
      <div
        className={
          'flex h-9 items-stretch divide-x divide-[var(--ink-border)] overflow-hidden rounded-lg border ' +
          `border-[var(--ink-border)] ${fill ? 'min-w-0 flex-1' : ''}`
        }
      >
        <button
          type="button"
          className={`${arrow} w-7 shrink-0 sm:w-9`}
          aria-label="Previous day"
          title="Shift+←"
          data-keys={keys ? 'ArrowLeft' : undefined}
          disabled={day <= minDay}
          onClick={() => go(shiftDay(day, -1))}
        >
          ‹
        </button>
        <div className={`relative flex ${fill ? 'min-w-0 flex-1' : ''}`}>
          {fill && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 flex items-center justify-center truncate"
            >
              {MONTHS[+day.slice(5, 7) - 1]} {+day.slice(8)}
              {day.slice(0, 4) !== (today || day).slice(0, 4) && `, ${day.slice(0, 4)}`}
            </span>
          )}
          <input
            type="date"
            aria-label="Puzzle date"
            title="Pick a day"
            className={
              'bg-transparent px-1 sm:px-2 max-sm:[&::-webkit-calendar-picker-indicator]:hidden ' +
              (fill
                ? 'w-full min-w-0 text-transparent [&::-webkit-calendar-picker-indicator]:hidden ' +
                  '[&::-webkit-datetime-edit]:opacity-0'
                : 'w-[5.25rem] text-xs sm:w-[8.25rem] sm:text-sm')
            }
            // The calendar icon is hidden on a phone to save width, so a tap on the date opens the picker.
            onClick={(e) => {
              try {
                e.currentTarget.showPicker()
              } catch {}
            }}
            max={maxDay}
            min={minDay}
            value={day}
            onChange={(e) =>
              validDay(e.target.value) &&
              e.target.value >= minDay &&
              (maxDay === undefined || e.target.value <= maxDay) &&
              go(e.target.value)
            }
          />
        </div>
        <button
          type="button"
          className={`${arrow} w-7 shrink-0 sm:w-9`}
          aria-label="Next day"
          title="Shift+→"
          data-keys={keys ? 'ArrowRight' : undefined}
          disabled={maxDay !== undefined && day >= maxDay}
          onClick={() => go(shiftDay(day, 1))}
        >
          ›
        </button>
      </div>
      {today && day !== today && (
        <button
          type="button"
          data-keys={keys ? 't' : undefined}
          className={
            'press h-9 rounded-lg border border-[var(--ink-border)] font-medium hover:bg-[var(--ink-border)]/40 ' +
            (fill ? 'shrink-0 px-1.5 text-xs sm:px-3 sm:text-sm' : 'px-2 text-xs sm:px-2.5')
          }
          onClick={() => go(today)}
        >
          Today
        </button>
      )}
    </nav>
  )
}
