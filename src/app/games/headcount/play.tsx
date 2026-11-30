'use client'

/**
 * Plays a Headcount party: five rooms of crowd questions, each guess saved on the device and the total logged as the
 * day's result. Matches headcountgame.com's night-party palette (#15122b, #ffb547, #ff4f8b, #8b7cff), live SVG pie
 * and split previews, crowd-reveal bars, moon-phase score strip, and How to Play dialog.
 */

import { useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { rooms, roomPoints, type Party, type Question, type Guess } from '@/lib/headcount'
import { runKey } from '@/lib/daily/saved-run'
import { logResult } from '@/lib/results'

const SLICE_COLORS = ['#ffb547', '#ff4f8b', '#8b7cff', '#44f8fb', '#34d399'] as const
const field = 'rounded-md border border-[#8b7cff]/40 bg-[#15122b] p-1.5 text-[#f4ede4]'
const card = 'rounded-xl border border-[#8b7cff]/30 bg-[#1e193d] p-4 text-[#f4ede4] shadow-lg'
const cta =
  'min-h-11 rounded-full bg-[#ff4f8b] px-5 py-2 font-semibold text-white transition hover:bg-[#ffb547] hover:text-[#15122b] disabled:opacity-40'

/** Returns the moon-phase emoji for a 0–20 room score. */
function roomMoon(pts: number): string {
  if (pts === 20) return '🌕'
  if (pts >= 15) return '🌔'
  if (pts >= 10) return '🌓'
  if (pts > 0) return '🌒'
  return '🌑'
}

/** Renders a live SVG pie chart for the `pie` room's current percentage split. */
function PiePreview({ values }: { values: readonly number[] }) {
  const total = Math.max(
    1,
    values.reduce((a, b) => a + Math.max(0, b), 0),
  )
  const slices: { i: number; frac: number; start: number; end: number }[] = []
  let acc = 0
  for (let i = 0; i < values.length; i++) {
    const val = Math.max(0, values[i]!)
    if (val <= 0) continue
    const frac = val / total
    slices.push({ i, frac, start: acc * Math.PI * 2, end: (acc + frac) * Math.PI * 2 })
    acc += frac
  }
  return (
    <svg viewBox="-1.1 -1.1 2.2 2.2" className="h-28 w-28 shrink-0 -rotate-90" aria-hidden="true">
      {slices.map(({ i, frac, start, end }) => {
        if (frac >= 0.999) {
          return <circle key={i} cx="0" cy="0" r="1" fill={SLICE_COLORS[i % SLICE_COLORS.length]} />
        }
        const x0 = Math.cos(start)
        const y0 = Math.sin(start)
        const x1 = Math.cos(end)
        const y1 = Math.sin(end)
        const large = frac > 0.5 ? 1 : 0
        return (
          <path
            key={i}
            d={`M 0 0 L ${x0} ${y0} A 1 1 0 ${large} 1 ${x1} ${y1} Z`}
            fill={SLICE_COLORS[i % SLICE_COLORS.length]}
          />
        )
      })}
      <circle cx="0" cy="0" r="0.38" fill="#1e193d" />
    </svg>
  )
}

/** Collects 1 guess for a room's question in the form its type asks for. */
function Room({ q, onGuess }: { q: Question; onGuess: (g: Guess) => void }) {
  const [values, setValues] = useState<number[]>(
    q.type === 'ranking'
      ? q.options.map((_, i) => i)
      : q.type === 'pie'
        ? q.options.map((_, i) => (i === 0 ? 100 : 0))
        : q.type === 'split'
          ? [50]
          : [],
  )
  const update = (i: number, x: number) =>
    setValues((prev) => {
      const next = [...prev]
      next[i] = x
      return next
    })
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (roomPoints(q, values) !== null) onGuess(values)
      }}
    >
      <h2 className="text-lg font-bold text-[#ffb547]">{q.text}</h2>
      {q.type === 'split' && (
        <label className="block space-y-2 select-none">
          <div className="flex justify-between text-sm font-semibold">
            <span className="text-[#ffb547]">
              {q.options[0]} · {values[0]}%
            </span>
            <span className="text-[#8b7cff]">
              {q.options[1]} · {100 - values[0]!}%
            </span>
          </div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-[#15122b]">
            <div className="bg-[#ffb547] transition-[width] duration-75" style={{ width: `${values[0]}%` }} />
            <div className="bg-[#8b7cff] transition-[width] duration-75" style={{ width: `${100 - values[0]!}%` }} />
          </div>
          <input
            className="block h-9 w-full accent-[#ff4f8b]"
            type="range"
            min="0"
            max="100"
            value={values[0]}
            onChange={(e) => update(0, +e.target.value)}
          />
        </label>
      )}
      {q.type === 'typical' && (
        <label className="block space-y-1 text-sm">
          <span>Guess the median ({q.unit ?? 'number'}) </span>
          <input
            required
            min="0"
            step="any"
            type="number"
            className={`w-28 ${field}`}
            value={values[0] ?? ''}
            onChange={(e) => setValues(e.target.value === '' ? [] : [+e.target.value])}
          />
        </label>
      )}
      {q.type === 'underdog' && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm text-[#f4ede4]/80">Which answer got {Math.min(...q.crowd)}%?</legend>
          {q.options.map((option, i) => (
            <label
              className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 transition-colors ${
                values[0] === i
                  ? 'border-[#ff4f8b] bg-[#ff4f8b]/15'
                  : 'border-[#8b7cff]/25 bg-[#15122b]/60 hover:border-[#8b7cff]'
              }`}
              key={option}
            >
              <input
                type="radio"
                name="underdog"
                className="accent-[#ff4f8b]"
                checked={values[0] === i}
                onChange={() => update(0, i)}
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
      )}
      {q.type === 'ranking' && (
        <fieldset>
          <legend className="mb-1 text-sm text-[#f4ede4]/80">Rank the answers from most picked to least picked.</legend>
          {values.map((option, i) => (
            <div key={option} className="flex items-center gap-3 border-b border-[#8b7cff]/25 py-2">
              <span className="flex-1">
                <span className="font-bold text-[#ffb547]">{i + 1}.</span> {q.options[option]}
              </span>
              {[-1, 1].map((step) => (
                <button
                  key={step}
                  type="button"
                  disabled={i + step < 0 || i + step >= values.length}
                  aria-label={q.options[option] + ' ' + (step < 0 ? 'up' : 'down')}
                  className="rounded-md border border-[#8b7cff]/40 bg-[#15122b] px-2.5 py-1 text-sm disabled:opacity-30"
                  onClick={() => {
                    const next = [...values]
                    next[i] = next[i + step]!
                    next[i + step] = option
                    setValues(next)
                  }}
                >
                  {step < 0 ? '↑' : '↓'}
                </button>
              ))}
            </div>
          ))}
        </fieldset>
      )}
      {q.type === 'pie' && (
        <fieldset className="space-y-3">
          <legend className="text-sm text-[#f4ede4]/80">Split 100% among the answers.</legend>
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <PiePreview values={values} />
            <div className="w-full flex-1 space-y-1.5">
              {q.options.map((option, i) => (
                <label key={option} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: SLICE_COLORS[i % SLICE_COLORS.length] }}
                    />
                    <span className="truncate">{option}</span>
                  </span>
                  <input
                    className={`w-20 ${field}`}
                    aria-label={option + ' percent'}
                    type="number"
                    min="0"
                    max="100"
                    value={values[i]}
                    onChange={(e) => update(i, +e.target.value)}
                  />
                </label>
              ))}
              <p
                className={`text-xs font-semibold ${
                  values.reduce((a, b) => a + b, 0) === 100 ? 'text-[#34d399]' : 'text-[#ff4f8b]'
                }`}
              >
                Total {values.reduce((a, b) => a + b, 0)}%
              </p>
            </div>
          </div>
        </fieldset>
      )}
      <button disabled={roomPoints(q, values) === null} className={cta}>
        Lock in
      </button>
    </form>
  )
}

/** Shows the 5 rooms as cards: finished ones with the crowd answer and points, the open one with its question. */
export default function HeadcountPlay({ puzzle }: { puzzle: Party }) {
  const key = runKey('headcount', puzzle.date, puzzle.date)
  const [moves, setMoves] = useState<Guess[]>(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(v) &&
        v.length <= 5 &&
        v.every((g, i) => Array.isArray(g) && roomPoints(puzzle.questions[i]!, g) !== null)
        ? (v as Guess[])
        : []
    } catch {
      return []
    }
  })
  const [reveal, setReveal] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [notice, setNotice] = useState('')
  const points = moves.map((g, i) => roomPoints(puzzle.questions[i]!, g)!)
  const total = points.reduce((a, b) => a + b, 0)
  const index = moves.length - (reveal ? 1 : 0)
  const q = puzzle.questions[index]
  const moonLine = points.map(roomMoon).join('')
  const share = `Headcount #${puzzle.number} · ${total}/100\n${moonLine}`

  /** Describes what the crowd answered, shown once a room is locked in. */
  const crowd = (question: Question) =>
    question.type === 'typical'
      ? 'Median: ' + question.median + ' ' + (question.unit ?? '')
      : question.options.map((o, i) => o + ' ' + question.crowd[i] + '%').join(' · ')

  return (
    <div className="mx-auto max-w-3xl space-y-3" data-testid="headcount-party">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#8b7cff]/30 bg-[#15122b] px-4 py-3 text-[#f4ede4] shadow-lg">
        <span className="font-semibold text-[#ffb547]">Party #{puzzle.number}</span>
        <span className="text-base tracking-wider" aria-hidden="true">
          {rooms.map((_, i) => (i < points.length ? roomMoon(points[i]!) : '·')).join(' ')}
        </span>
        <div className="flex items-center gap-2">
          <span className="font-bold tabular-nums" data-testid="headcount-total">
            {total}/100
          </span>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play Headcount"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-[#8b7cff]/50 text-xs font-bold text-[#ffb547] hover:bg-[#8b7cff]/20"
          >
            ?
          </button>
        </div>
      </div>

      {rooms.map((room, i) => {
        const question = puzzle.questions[i]!
        const active = i === index && !!q
        const locked = i < moves.length
        return (
          <section
            key={room}
            aria-label={room}
            className={card}
            style={{ borderColor: active ? '#ff4f8b' : 'rgba(139, 124, 255, 0.3)' }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-semibold tracking-wide text-[#8b7cff] uppercase">{room}</p>
              {locked && (
                <strong className="text-[#ffb547] tabular-nums">
                  {roomMoon(points[i]!)} {points[i]}/20
                </strong>
              )}
            </div>
            {active && !reveal ? (
              <div className="mt-2">
                <Room
                  key={index}
                  q={question}
                  onGuess={(guess) => {
                    const next = [...moves, guess]
                    try {
                      localStorage.setItem(key, JSON.stringify(next))
                    } catch {
                      setNotice('Progress could not be saved on this device.')
                    }
                    setMoves(next)
                    setReveal(true)
                    if (next.length === 5)
                      logResult('headcount', total + roomPoints(question, guess)!, 5, puzzle.date, {
                        moves: next,
                        sourceDate: puzzle.date,
                      })
                  }}
                />
              </div>
            ) : locked ? (
              <div className="mt-1 space-y-2">
                <h2 className="font-semibold text-[#f4ede4]">{question.text}</h2>
                <p className="text-sm text-[#f4ede4]/75">{crowd(question)}</p>
                {question.type !== 'typical' && (
                  <div className="space-y-1">
                    {question.options.map((opt, idx) => (
                      <div key={opt} className="flex items-center gap-2 text-xs">
                        <span className="w-28 truncate text-[#f4ede4]/80">{opt}</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#15122b]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${question.crowd[idx] ?? 0}%`,
                              backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length],
                            }}
                          />
                        </div>
                        <span className="w-9 text-right text-[#f4ede4]/75 tabular-nums">{question.crowd[idx]}%</span>
                      </div>
                    ))}
                  </div>
                )}
                {active && reveal && (
                  <button type="button" className={`mt-2 ${cta}`} onClick={() => setReveal(false)}>
                    {index === 4 ? 'See result' : 'Next room'}
                  </button>
                )}
              </div>
            ) : (
              <p className="mt-1 text-sm text-[#f4ede4]/55">Opens after the room before it.</p>
            )}
          </section>
        )
      })}

      {!q && (
        <div className={`${card} space-y-3 text-center`}>
          <p className="text-xs font-semibold tracking-wide text-[#8b7cff] uppercase">Party #{puzzle.number}</p>
          <p className="text-2xl font-bold text-[#ffb547] tabular-nums">{total}/100</p>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setCopiedFlash(true)
                setNotice('Result copied.')
                setTimeout(() => setCopiedFlash(false), 1200)
              } catch {
                setNotice(share)
              }
            }}
            className={`mx-auto block w-full max-w-xs rounded-lg border border-[#8b7cff]/35 px-3 py-2 transition-colors ${
              copiedFlash ? 'bg-[#ff4f8b]/20' : 'bg-[#15122b] hover:bg-[#15122b]/80'
            }`}
          >
            <p className="text-2xl">{moonLine}</p>
            <p className="mt-1 text-[11px] font-medium text-[#ffb547]">
              {copiedFlash ? 'Copied!' : 'Tap to copy results'}
            </p>
          </button>
          <p className="text-xs text-[#f4ede4]/70">
            <SavedNote />
          </p>
          <button
            type="button"
            className={cta}
            data-hotkey="s"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setNotice('Result copied.')
              } catch {
                setNotice(share)
              }
            }}
          >
            Copy result
          </button>
        </div>
      )}

      <p role="status" className="text-sm text-[var(--ink-muted)]">
        {notice}
      </p>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play Headcount"
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-[#8b7cff]/40 bg-[#15122b] p-5 text-[#f4ede4] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#ffb547]">How to Play Headcount</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="rounded-md px-2 py-1 text-sm font-semibold text-[#f4ede4]/70 hover:bg-[#1e193d]"
              >
                ✕
              </button>
            </div>
            <p className="text-sm">Move through 5 party rooms and predict how the crowd answered each question.</p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-[#f4ede4]/80">
              <li>Each room is worth up to 20 points (100 points total).</li>
              <li>Lock in your estimate to reveal the real crowd breakdown and moon rating (🌑 to 🌕).</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
