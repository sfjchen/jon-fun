'use client'

/**
 * Plays a Headcount party: front-door start screen with neon marquee and board standings, 3-step foyer walkthrough
 * with interactive practice slider, five rooms over full-bleed pixel-art scenes, Web Audio feedback, and a ruled
 * torn-edge scorecard notepad.
 */

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { headcountOutcome, initialPie, rooms, roomPoints, type Party, type Question, type Guess } from '@/lib/headcount'
import { runKey } from '@/lib/daily/saved-run'
import { boardUrl, getPlayer, logResult, type BoardRow } from '@/lib/results'
import { DoorScene, ExteriorScene, FoyerScene, RoomScene } from './scenes'
import './headcount.css'

const SLICE_COLORS = ['#ffb547', '#ff4f8b', '#8b7cff', '#f4ede4', '#34d399'] as const

const ROOM_RULES: Record<Question['type'], string> = {
  split: 'The closer your % is to the real one, the more points.',
  ranking: '5 points for each answer in the right spot. 3 if it is one spot off.',
  typical: 'The closer your number is to the real median, the more points.',
  underdog: 'Spot the answer with the smallest share of the crowd.',
  pie: 'The closer each of your slices is to the real one, the more points.',
}

type BoardSummary = {
  guests: number
  winner: { name: string; score: number } | null
}

/** Shifts an ISO YYYY-MM-DD date string by delta days in UTC. */
function shiftIsoDay(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

/** Computes yesterday's guest count and last week's Monday–Sunday winner from board rows. */
function summarizeBoard(rows: BoardRow[], today: string): BoardSummary {
  const yesterday = shiftIsoDay(today, -1)
  const guests = rows.filter((r) => r.day === yesterday).length

  // Find the Monday of today's week, then take the prior Mon–Sun window.
  const now = new Date(`${today}T12:00:00Z`)
  const dow = (now.getUTCDay() + 6) % 7
  const thisMonday = shiftIsoDay(today, -dow)
  const prevMonday = shiftIsoDay(thisMonday, -7)

  const totals = new Map<string, number>()
  for (const r of rows) {
    if (r.day >= prevMonday && r.day < thisMonday) {
      totals.set(r.name, (totals.get(r.name) ?? 0) + r.score)
    }
  }
  let winner: { name: string; score: number } | null = null
  for (const [name, score] of totals) {
    if (!winner || score > winner.score) winner = { name, score }
  }
  return { guests, winner }
}

/** Returns the moon-phase emoji for a 0–20 room score. */
function roomMoon(pts: number): string {
  if (pts >= 20) return '🌕'
  if (pts >= 15) return '🌔'
  if (pts >= 8) return '🌓'
  if (pts > 0) return '🌒'
  return '🌑'
}

/** Returns the window progress state class for a 0–20 room score. */
function windowBand(pts: number): string {
  if (pts >= 20) return 'perfect'
  if (pts >= 15) return 'great'
  if (pts >= 8) return 'okay'
  return 'missed'
}

/** Returns a deterministic short verdict label for a 0–20 room score. */
function roomVerdict(pts: number, seed: number): string {
  const great = ['Close.', 'Almost.', 'Warm.', 'Not bad at all.', 'Very close.', 'Good eye.', 'So close.']
  const okay = ['Not far off.', 'In the ballpark.', 'Fair enough.', 'Close-ish.', 'Middle of the pack.']
  const missed = ['Tough crowd.', 'Wrong room.', 'Way off.', 'Missed it.', 'Not your crowd.']
  if (pts >= 20) return 'Dead on!'
  if (pts >= 15) return great[Math.abs(seed) % great.length]!
  if (pts >= 8) return okay[Math.abs(seed) % okay.length]!
  return missed[Math.abs(seed) % missed.length]!
}

/** Plays a brief Web Audio tone or chord when sound is enabled. */
function playTone(enabled: boolean, notes: number[], duration = 0.08, type: OscillatorType = 'triangle') {
  if (!enabled || typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const start = ctx.currentTime + idx * 0.065
      osc.type = type
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.06, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + duration)
      if (idx === notes.length - 1) osc.onended = () => ctx.close().catch(() => {})
    })
  } catch {
    // Audio context blocked or unavailable
  }
}

/** Renders headcountgame.com's pixel-square tactile slider for split and practice rounds. */
function TactileSlider({
  value,
  label,
  practiceTarget,
  disabled,
  onChange,
}: {
  value: number
  label: string
  practiceTarget?: number | null
  disabled?: boolean
  onChange: (next: number) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)

  const valueAt = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return value
    return Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 100)))
  }

  const startDrag = (startX: number) => {
    setDragging(true)
    onChange(valueAt(startX))
    const onMove = (e: PointerEvent) => onChange(valueAt(e.clientX))
    const onUp = () => {
      setDragging(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const hasTarget = practiceTarget !== undefined && practiceTarget !== null
  const gapLeft = hasTarget ? Math.min(value, practiceTarget) : 0
  const gapWidth = hasTarget ? Math.abs(value - practiceTarget) : 0

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-disabled={disabled || undefined}
      className={`hc-tslider${dragging ? ' hc-tslider--active' : ''}${disabled ? ' pointer-events-none opacity-85' : ''}`}
      onPointerDown={(e) => {
        if (disabled) return
        e.preventDefault()
        startDrag(e.clientX)
      }}
      onKeyDown={(e) => {
        if (disabled) return
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          onChange(Math.max(0, value - 1))
        } else if (e.key === 'ArrowRight') {
          e.preventDefault()
          onChange(Math.min(100, value + 1))
        }
      }}
    >
      <div ref={trackRef} className="hc-tslider-track">
        <div className="hc-tslider-fill" style={{ width: `${value}%` }} />
        {hasTarget && (
          <>
            <div className="hc-walk-gap" style={{ left: `${gapLeft}%`, width: `${gapWidth}%` }} />
            <div className="hc-walk-target" style={{ left: `${practiceTarget}%` }}>
              <span className="hc-walk-target-label">they said {practiceTarget}%</span>
            </div>
          </>
        )}
        <div className="hc-tslider-knob" style={{ left: `${value}%` }} />
      </div>
    </div>
  )
}

/** Renders an interactive stacked percentage bar with draggable dividers for the `pie` room. */
function PieEditor({
  values,
  onChange,
}: {
  values: number[]
  onChange: (next: number[]) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const total = Math.max(
    1,
    values.reduce((a, b) => a + Math.max(0, b), 0),
  )

  const startDrag = (dividerIndex: number, startX: number) => {
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    const snapshot = [...values]
    const pairSum = (snapshot[dividerIndex] ?? 0) + (snapshot[dividerIndex + 1] ?? 0)

    const onMove = (clientX: number) => {
      const deltaPct = Math.round(((clientX - startX) / Math.max(1, rect.width)) * 100)
      const left = Math.max(0, Math.min(pairSum, (snapshot[dividerIndex] ?? 0) + deltaPct))
      const next = [...snapshot]
      next[dividerIndex] = left
      next[dividerIndex + 1] = pairSum - left
      onChange(next)
    }

    const handleMove = (e: PointerEvent) => onMove(e.clientX)
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }

  return (
    <div ref={trackRef} className="hc-pie">
      {values.map((val, i) => {
        const pct = (Math.max(0, val) / total) * 100
        return (
          <div
            key={i}
            className="hc-pie-seg"
            style={{ width: `${pct}%`, backgroundColor: SLICE_COLORS[i % SLICE_COLORS.length] }}
          >
            {pct >= 12 ? `${Math.round(val)}%` : ''}
          </div>
        )
      })}
      {values.slice(0, -1).map((_, i) => {
        const pos = values.slice(0, i + 1).reduce((a, b) => a + Math.max(0, b), 0)
        return (
          <div
            key={i}
            role="slider"
            tabIndex={0}
            aria-label={`Divider ${i + 1}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pos}
            className="hc-pie-handle"
            style={{ left: `${(pos / total) * 100}%` }}
            onPointerDown={(e) => {
              e.preventDefault()
              startDrag(i, e.clientX)
            }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              const step = e.key === 'ArrowRight' ? 2 : -2
              const next = [...values]
              const a = next[i] ?? 0
              const b = next[i + 1] ?? 0
              const clamped = Math.max(0, Math.min(a + b, a + step))
              next[i] = clamped
              next[i + 1] = a + b - clamped
              onChange(next)
            }}
          />
        )
      })}
    </div>
  )
}

/** Renders the 3-step How It Works foyer walkthrough with an interactive practice round. */
function WalkthroughScreen({
  soundOn,
  onToggleSound,
  onClose,
}: {
  soundOn: boolean
  onToggleSound: () => void
  onClose: () => void
}) {
  const [step, setStep] = useState(0)
  const [practiceVal, setPracticeVal] = useState(50)
  const [practiceLocked, setPracticeLocked] = useState(false)
  const target = 31
  const practicePts = Math.max(0, Math.min(20, Math.round(20 - Math.max(0, Math.abs(practiceVal - target) - 3) / 2.4)))

  return (
    <div className="hc-stage">
      <FoyerScene className="hc-scene-bg" />
      <div className="hc-inner">
        <div className="hc-topbar">
          <div className="hc-over">HOW IT WORKS · {step + 1} / 3</div>
          <div className="hc-top-actions">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close how it works"
              className="hc-top-btn hc-top-btn--help"
            >
              ✕
            </button>
            <button type="button" onClick={onToggleSound} aria-pressed={soundOn} className="hc-top-btn">
              SOUND: {soundOn ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div className="hc-art-gap" />

        <div className="hc-panel">
          <div className="hc-walk-dots" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`hc-walk-dot${i === step ? ' hc-walk-dot--on' : ''}`} />
            ))}
          </div>

          {step === 0 && (
            <>
              <h2 className="hc-walk-title">Last night, people around the world answered some questions.</h2>
              <p className="m-0 text-sm text-[#f4ede4]">Tonight you guess how they answered.</p>
              <p className="m-0 text-sm text-[#f4ede4]">Compare your score with friends on your board at the end.</p>
              <button
                type="button"
                className="hc-btn hc-btn--primary"
                onClick={() => {
                  playTone(soundOn, [880], 0.05)
                  setStep(1)
                }}
              >
                Next
              </button>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="hc-walk-title">Try a practice one. It doesn&apos;t count.</h2>
              <div className="hc-walk-example">
                <span className="hc-steplabel hc-steplabel--practice">Practice</span>
                <p className="m-0 text-[15px] text-[#f4ede4]">Do you sleep with socks on?</p>
                <p className="m-0 text-base font-bold text-[#ffb547]">What % said yes?</p>
                <div className="pt-4">
                  <TactileSlider
                    value={practiceVal}
                    label="Do you sleep with socks on?"
                    practiceTarget={practiceLocked ? target : null}
                    onChange={(next) => {
                      setPracticeVal(next)
                      setPracticeLocked(false)
                    }}
                  />
                </div>
                <p className="m-0 text-xs font-bold tracking-wider uppercase text-[#f4ede4]">You: {practiceVal}%</p>
                {practiceLocked && (
                  <div className="grid gap-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <p className="m-0 text-[15px] font-bold text-[#f4ede4]">
                        {practiceVal === target ? 'Spot on.' : `You were ${Math.abs(practiceVal - target)} off.`}
                      </p>
                      <span className="font-[family-name:var(--font-logo)] text-[22px] text-[#ffb547]">
                        +{practicePts}
                      </span>
                    </div>
                    <p className="m-0 text-xs text-[#f4ede4]/60">
                      Closer = more points. Spot on = 20. Drag it and see.
                    </p>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="hc-btn hc-btn--primary"
                onClick={() => {
                  if (!practiceLocked) {
                    playTone(soundOn, [523, 659, 784], 0.14)
                    setPracticeLocked(true)
                  } else {
                    playTone(soundOn, [880], 0.05)
                    setStep(2)
                  }
                }}
              >
                {practiceLocked ? 'Next' : 'Lock it in'}
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="hc-walk-title">5 rooms, 5 ways to guess.</h2>
              <ul className="m-0 grid list-none gap-1.5 p-0 text-xs text-[#f4ede4]/85">
                <li>
                  <strong className="text-[#ffb547]">Kitchen:</strong> slide the % split between two picks.
                </li>
                <li>
                  <strong className="text-[#ffb547]">Living Room:</strong> rank four answers from most to least.
                </li>
                <li>
                  <strong className="text-[#ffb547]">Backyard / Basement:</strong> estimate the median or spot the
                  underdog.
                </li>
                <li>
                  <strong className="text-[#ffb547]">Rooftop:</strong> drag the dividers to split 100%.
                </li>
              </ul>
              <button
                type="button"
                className="hc-btn hc-btn--primary"
                onClick={() => {
                  playTone(soundOn, [880], 0.05)
                  onClose()
                }}
              >
                Got it.
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** Collects 1 guess for the active room in headcountgame.com's control style. */
function Room({
  q,
  roomIndex,
  partyNumber,
  soundOn,
  onGuess,
  loadDraft,
  onDraft,
}: {
  q: Question
  roomIndex: number
  partyNumber: number
  soundOn: boolean
  onGuess: (g: Guess) => void
  // Restore and keep the room's unsent answer across help opening and closing, which unmounts the room.
  loadDraft: () => number[] | undefined
  onDraft: (values: number[]) => void
}) {
  const [values, setValues] = useState<number[]>(
    () =>
      loadDraft() ??
    (q.type === 'ranking'
      ? []
      : q.type === 'pie'
        ? initialPie(q.options.length)
        : q.type === 'split'
          ? [50]
          : []),
  )
  useEffect(() => onDraft(values), [onDraft, values])

  const update = (i: number, x: number) =>
    setValues((prev) => {
      const next = [...prev]
      next[i] = x
      return next
    })

  const ready =
    q.type === 'ranking'
      ? values.length === q.options.length && roomPoints(q, values, partyNumber) !== null
      : roomPoints(q, values, partyNumber) !== null

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onGuess(values)
      }}
    >
      <span className="hc-steplabel">
        Party #{partyNumber} · {rooms[roomIndex]}
      </span>
      <h2 className="hc-question">“{q.text}”</h2>

      {q.type === 'split' && (
        <div className="grid gap-2 select-none">
          <p className="hc-task">What % picked “{q.options[0]}”?</p>
          <p className="hc-readout">{values[0]}%</p>
          <p className="m-0 text-center text-xs text-[#f4ede4]/65">
            {values[0]}% {q.options[0]} · {100 - values[0]!}% {q.options[1]}
          </p>
          <TactileSlider
            value={values[0]!}
            label={`Percentage for ${q.options[0]}`}
            onChange={(next) => update(0, next)}
          />
          <div className="flex justify-between px-3 text-[11px] text-[#f4ede4]/55">
            <span>0%</span>
            <span>Slide the box.</span>
            <span>100%</span>
          </div>
        </div>
      )}

      {q.type === 'ranking' && (
        <div className="grid gap-2">
          <p className="hc-task">Tap them from most picked to least.</p>
          <div className="hc-slots">
            {q.options.map((_, slot) => {
              const optIdx = values[slot]
              const filled = optIdx !== undefined
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={!filled}
                  onClick={() => {
                    if (!filled) return
                    playTone(soundOn, [600], 0.04, 'square')
                    setValues((prev) => prev.filter((_, idx) => idx !== slot))
                  }}
                  className={`hc-slot${filled ? ' hc-slot--filled' : ''}`}
                >
                  <span className="hc-slot-num">{slot + 1}</span>
                  <span className="flex-1 truncate">{filled ? q.options[optIdx] : ''}</span>
                </button>
              )
            })}
          </div>
          <div className="hc-option-list pt-1">
            {q.options.map((opt, idx) => {
              if (values.includes(idx)) return null
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    playTone(soundOn, [880], 0.04)
                    setValues((prev) => [...prev, idx])
                  }}
                  className="hc-btn"
                >
                  {opt}
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-[auto_1fr] gap-2 pt-1">
            <button
              type="button"
              disabled={values.length === 0}
              onClick={() => {
                playTone(soundOn, [600], 0.04, 'square')
                setValues((prev) => prev.slice(0, -1))
              }}
              className="hc-btn"
            >
              Undo
            </button>
            <button type="submit" disabled={!ready} className="hc-btn hc-btn--primary">
              Lock in
            </button>
          </div>
        </div>
      )}

      {q.type === 'underdog' && (
        <div className="grid gap-2">
          <p className="hc-task">
            Which answer only got <span className="underline underline-offset-4">{Math.min(...q.crowd)}%</span>?
          </p>
          <div className="hc-option-list">
            {q.options.map((option, i) => (
              <button
                key={option}
                type="button"
                onClick={() => onGuess([i])}
                className="hc-btn"
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}

      {q.type === 'typical' && (
        <div className="grid gap-2">
          <p className="hc-task">What was the median answer?</p>
          <input
            required
            min="0"
            step="any"
            type="number"
            aria-label={`Median (${q.unit ?? 'number'})`}
            className="hc-typical-input"
            value={values[0] ?? ''}
            onChange={(e) => setValues(e.target.value === '' ? [] : [+e.target.value])}
          />
          <p className="m-0 text-center text-[11px] tracking-[0.16em] text-[#f4ede4]/55 uppercase">
            {q.unit ?? 'number'}
          </p>
        </div>
      )}

      {q.type === 'pie' && (
        <div className="grid gap-2.5">
          <p className="hc-task">How did the picks split?</p>
          <PieEditor values={values} onChange={setValues} />
          <p className="m-0 text-center text-[11px] text-[#f4ede4]/55">Drag the lines.</p>
          <div className="grid gap-1.5">
            {q.options.map((option, i) => (
              <label key={option} className="grid grid-cols-[1fr_4em] items-center gap-2 text-[13px]">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="inline-block h-3 w-3 shrink-0 border border-[#15122b]"
                    style={{ backgroundColor: SLICE_COLORS[i % SLICE_COLORS.length] }}
                  />
                  <span className="truncate">{option}</span>
                </span>
                <span className="inline-flex items-center justify-end gap-0.5">
                  <input
                    className="hc-field w-[3.2em] text-right tabular-nums"
                    aria-label={option + ' percent'}
                    type="number"
                    min="0"
                    max="100"
                    value={values[i]}
                    onChange={(e) => update(i, +e.target.value)}
                  />
                  <span className="text-[var(--light)]">%</span>
                </span>
              </label>
            ))}
            {values.reduce((a, b) => a + b, 0) !== 100 && (
              <p className="m-0 text-right text-xs font-bold text-[#ff4f8b]">
                Total {values.reduce((a, b) => a + b, 0)}% (must be 100%)
              </p>
            )}
          </div>
        </div>
      )}

      {q.type !== 'ranking' && q.type !== 'underdog' && (
        <button type="submit" disabled={!ready} className="hc-btn hc-btn--primary">
          Lock in
        </button>
      )}
    </form>
  )
}

/** Renders the post-guess reveal inside the active room panel with tap-to-skip timing. */
function RoomReveal({
  q,
  guess,
  pts,
  seed,
  isLast,
  onNext,
}: {
  q: Question
  guess: Guess
  pts: number
  seed: number
  isLast: boolean
  onNext: () => void
}) {
  const [landed, setLanded] = useState(false)

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setLanded(true), reduced ? 0 : 750)
    return () => clearTimeout(timer)
  }, [])

  const crowdLine =
    q.type === 'typical'
      ? `Median: ${q.median} ${q.unit ?? ''}`.trim()
      : q.options.map((o, i) => `${o} ${q.crowd[i]}%`).join(' · ')

  return (
    <div className="grid gap-3" onClick={() => setLanded(true)}>
      <h2 className="hc-question">{q.text}</h2>

      <div className="text-center">
        <p className="m-0 text-[10px] font-bold tracking-[0.2em] text-[#f4ede4]/55 uppercase">Your points</p>
        <div className="mt-1 flex items-baseline justify-center gap-2">
          <span className={`hc-points${pts >= 15 ? ' hc-points--great' : pts === 0 ? ' hc-points--missed' : ''}`}>
            +{pts}
            <small className="text-lg text-[#f4ede4]/55"> /20</small>
          </span>
        </div>
      </div>

      {q.type === 'split' && (
        <div className="grid gap-2">
          <div className="flex items-baseline justify-between text-xs">
            <span className="tracking-wider text-[#f4ede4]/70 uppercase">{q.options[0]}</span>
            <span className="font-bold text-[#ff4f8b]">{q.crowd[0]}%</span>
          </div>
          <div className="hc-race-track">
            <div className="hc-race-fill" style={{ width: `${q.crowd[0]}%` }} />
            <div aria-hidden="true" className="hc-race-ghost" style={{ left: `${guess[0] ?? 50}%` }} />
          </div>
          <p className="m-0 text-[10px] font-bold tracking-[0.16em] text-[#f4ede4]/55 uppercase">You</p>
          <TactileSlider value={guess[0] ?? 50} label="Your guess" disabled onChange={() => {}} />
          <div className="flex justify-between px-3 text-[11px] text-[#f4ede4]/55">
            <span>0%</span>
            <span>100%</span>
          </div>
          <p className="m-0 text-xs text-[#f4ede4]/75">{crowdLine}</p>
        </div>
      )}

      {q.type === 'ranking' && (
        <div className="hc-rank-table">
          <div className="hc-rank-row hc-rank-head">
            <span />
            <span>The party</span>
            <span>You</span>
            <span />
          </div>
          {q.crowd
            .map((pct, i) => ({ opt: q.options[i]!, pct, idx: i }))
            .sort((a, b) => b.pct - a.pct)
            .map((row, pos) => {
              const userIdx = guess[pos]!
              const userPct = q.crowd[userIdx] ?? 0
              const dist = Math.abs(userPct - row.pct) <= 2 ? 0 : null
              const tied = q.crowd.filter((c) => Math.abs(c - row.pct) <= 2 && c !== row.pct).length > 0
              const exact = userIdx === row.idx || dist === 0
              const spotPts = exact ? 5 : Math.abs((guess.indexOf(row.idx) ?? 9) - pos) === 1 ? 3 : 0
              return (
                <div key={row.idx} className="hc-rank-row">
                  <span className="font-[family-name:var(--font-logo)] text-[#ffb547]">{pos + 1}</span>
                  <span className="flex min-w-0 justify-between gap-2">
                    <span>{row.opt}</span>
                    <span className="shrink-0 text-right text-[#ffb547]">
                      {row.pct}%{tied ? <span className="hc-rank-tie">Tie</span> : null}
                    </span>
                  </span>
                  <span className={`hc-rank-mine${exact ? ' font-bold text-[#ffb547]' : ' text-[#f4ede4]/75'}`}>
                    {q.options[userIdx] ?? ''}
                    {exact ? ' ✓' : ''}
                  </span>
                  <span className={`text-right text-xs${spotPts > 0 ? ' font-bold text-[#ffb547]' : ' text-[#f4ede4]/45'}`}>
                    {spotPts > 0 ? `+${spotPts}` : ''}
                  </span>
                </div>
              )
            })}
        </div>
      )}

      {q.type === 'underdog' && (
        <div className="grid gap-2 text-xs">
          {q.options.map((opt, idx) => {
            const picked = guess[0] === idx
            const isMin = q.crowd[idx] === Math.min(...q.crowd)
            const missed = picked && !isMin
            return (
              <div key={opt} className={`grid gap-1${missed ? ' opacity-45' : ''}`}>
                <div className="flex justify-between">
                  <span className={missed ? 'line-through text-[#f4ede4]/70' : isMin ? 'font-bold text-[#ff4f8b]' : ''}>
                    {opt}
                    {picked ? ' · your pick' : ''}
                  </span>
                  <span className={isMin ? 'font-bold text-[#ffb547]' : 'text-[#f4ede4]/70'}>{q.crowd[idx]}%</span>
                </div>
                <div className="hc-bar" style={{ height: 18 }}>
                  <div
                    className="hc-bar-fill"
                    style={{
                      width: `${q.crowd[idx] ?? 0}%`,
                      backgroundColor: isMin ? '#ffb547' : '#8b7cff',
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {q.type === 'typical' && (
        <div className="grid gap-2">
          <p className="m-0 text-center text-[10px] font-bold tracking-[0.2em] text-[#f4ede4]/55 uppercase">
            Median answer
          </p>
          <p className="hc-giant-num m-0">{q.median}</p>
          <div className="hc-guess-line">
            <span className="text-[10px] font-bold tracking-[0.16em] text-[#f4ede4]/55 uppercase">Your guess</span>
            <span className="font-[family-name:var(--font-logo)] text-lg text-[#ffb547] uppercase">
              {guess[0]} {q.unit ?? ''}
            </span>
          </div>
        </div>
      )}

      {q.type === 'pie' && (
        <div className="grid gap-2 text-xs">
          <p className="m-0 text-[10px] font-bold tracking-[0.16em] text-[#f4ede4]/55 uppercase">The party</p>
          <div className="hc-pie hc-pie--still">
            {q.crowd.map((pct, i) => (
              <div
                key={i}
                className="hc-pie-seg"
                style={{ width: `${pct}%`, backgroundColor: SLICE_COLORS[i % SLICE_COLORS.length] }}
              >
                {pct >= 12 ? `${pct}%` : ''}
              </div>
            ))}
          </div>
          <p className="m-0 text-[10px] font-bold tracking-[0.16em] text-[#f4ede4]/55 uppercase">You</p>
          <div className="hc-pie hc-pie--still">
            {guess.map((pct, i) => (
              <div
                key={i}
                className="hc-pie-seg"
                style={{ width: `${pct}%`, backgroundColor: SLICE_COLORS[i % SLICE_COLORS.length] }}
              >
                {pct >= 12 ? `${pct}%` : ''}
              </div>
            ))}
          </div>
          <div className="grid gap-1 pt-1">
            <div className="grid grid-cols-[1fr_auto_auto] gap-4 text-[10px] font-bold tracking-[0.14em] whitespace-nowrap text-[#f4ede4]/55 uppercase">
              <span />
              <span className="text-right">They said</span>
              <span className="w-[3.2em] text-right">You</span>
            </div>
            {q.options.map((opt, idx) => (
              <div key={opt} className="grid grid-cols-[1fr_auto_auto] items-center gap-4 text-xs">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0"
                    style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                  />
                  <span className="truncate">{opt}</span>
                </span>
                <span className="text-right text-[#ffb547] tabular-nums">{q.crowd[idx]}%</span>
                <span className="w-[3.2em] text-right tabular-nums">{guess[idx]}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <span className="text-2xl">{roomMoon(pts)}</span>
        {pts >= 20 ? (
          <span className="hc-disco" aria-label="Dead on">
            🪩
          </span>
        ) : (
          <span className="text-base text-[#f4ede4]">{roomVerdict(pts, seed)}</span>
        )}
      </div>

      {!landed && (
        <p className="m-0 text-center text-[10px] tracking-[0.18em] text-[#f4ede4]/55 uppercase">Tap to skip</p>
      )}

      <button type="button" className="hc-btn hc-btn--primary" onClick={onNext}>
        {isLast ? 'See result' : 'Next room'}
      </button>
    </div>
  )
}

/** Shows the full-bleed Headcount party flow: front door, walkthrough, 5 rooms, and ruled scorecard notepad. */
export default function HeadcountPlay({ puzzle }: { puzzle: Party }) {
  const drafts = useRef<Record<number, number[]>>({})
  const key = runKey('headcount', puzzle.date, puzzle.date)
  const pendingKey = 'pending-result:' + key
  const pending = useRef(false)
  const [moves, setMoves] = useState<Guess[]>(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(v) &&
        v.length <= 5 &&
        v.every((g, i) => Array.isArray(g) && roomPoints(puzzle.questions[i]!, g, puzzle.number) !== null)
        ? (v as Guess[])
        : []
    } catch {
      return []
    }
  })
  const [reveal, setReveal] = useState(false)
  const [entered, setEntered] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
  const [helpOpen, setHelpOpen] = useState(false)
  const [showGuesses, setShowGuesses] = useState(false)
  const [showPointsHow, setShowPointsHow] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [notice, setNotice] = useState('')
  const [boardStats, setBoardStats] = useState<BoardSummary | null>(null)

  useEffect(() => {
    const player = getPlayer()
    if (!player?.group) return
    let active = true
    fetch(boardUrl({ group: player.group, game: 'headcount', days: 14 }))
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { rows?: BoardRow[] } | null) => {
        if (!active || !body?.rows) return
        setBoardStats(summarizeBoard(body.rows, puzzle.date))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [puzzle.date])

  const points = moves.map((g, i) => roomPoints(puzzle.questions[i]!, g, puzzle.number)!)
  const outcome = headcountOutcome(points, reveal)
  const finishedScore = outcome?.score
  useEffect(() => {
    if (finishedScore === undefined) return
    // A reload skips the reveal. Only a party this device has yet to submit needs to be sent.
    try {
      if (!pending.current && localStorage.getItem(pendingKey) !== '1') return
    } catch {
      if (!pending.current) return
    }
    logResult('headcount', finishedScore, rooms.length, puzzle.date, { moves, sourceDate: puzzle.date })
    pending.current = false
    try {
      localStorage.removeItem(pendingKey)
    } catch {}
  }, [finishedScore, moves, pendingKey, puzzle.date])
  const total = points.reduce((a, b) => a + b, 0)
  const index = moves.length - (reveal ? 1 : 0)
  const q = puzzle.questions[index]
  const moonLine = points.map(roomMoon).join('')
  const share = `Headcount 🏠 #${puzzle.number} · ${total}/100\n${moonLine}`

  const copyShare = async () => {
    try {
      await navigator.clipboard.writeText(share)
      setCopiedFlash(true)
      setNotice('Result copied.')
      setTimeout(() => setCopiedFlash(false), 1800)
    } catch {
      setNotice(share)
    }
  }

  if (helpOpen) {
    return (
      <div className="hc-board" data-testid="headcount-party">
        <WalkthroughScreen
          soundOn={soundOn}
          onToggleSound={() => setSoundOn((s) => !s)}
          onClose={() => setHelpOpen(false)}
        />
      </div>
    )
  }

  // Start Door screen
  if (moves.length === 0 && !reveal && !entered) {
    const guestLabel =
      boardStats && boardStats.guests > 0
        ? `${boardStats.guests.toLocaleString('en-US')} ${boardStats.guests === 1 ? 'guest' : 'guests'} last night`
        : puzzle.date

    return (
      <div className="hc-board" data-testid="headcount-party">
        <div className="hc-stage">
          <DoorScene className="hc-scene-bg" />
          <div className="hc-inner">
            <div className="hc-topbar">
              <div className="hc-top-actions">
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  aria-label="How to play Headcount"
                  className="hc-top-btn hc-top-btn--help"
                >
                  ?
                </button>
                <button
                  type="button"
                  onClick={() => setSoundOn((s) => !s)}
                  aria-pressed={soundOn}
                  className="hc-top-btn"
                >
                  SOUND: {soundOn ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className="hc-logo-stack">
              <h1 className="hc-logo-sign">Headcount</h1>
              <div className="hc-splash" aria-hidden="true">
                <span className="hc-splash-text">Share for a hint!</span>
              </div>
            </div>

            <div className="hc-art-gap" />

            <div className="hc-panel">
              <p className="hc-label">
                Party #{puzzle.number} · {guestLabel}
              </p>
              {boardStats?.winner && (
                <p className="hc-winner-line">
                  ♛ Last week&apos;s winner: {boardStats.winner.name} · headcount{' '}
                  {boardStats.winner.score.toLocaleString('en-US')}
                </p>
              )}
              <button
                type="button"
                className="hc-btn hc-btn--primary hc-btn--two"
                onClick={() => {
                  playTone(soundOn, [440, 554, 659], 0.09)
                  setEntered(true)
                }}
              >
                <span>COME IN.</span>
                <span className="hc-btn-sub">
                  {boardStats && boardStats.guests > 0
                    ? `A nightly game. Guess how ${boardStats.guests.toLocaleString('en-US')} people around the world answered.`
                    : 'A nightly game. Guess how people around the world answered.'}
                </span>
              </button>
            </div>

            <footer className="hc-footer">
              <button type="button" className="hc-link-btn" onClick={() => setHelpOpen(true)}>
                How to play
              </button>
              <span aria-hidden="true">·</span>
              <Link href="/games/headcount/archive" className="hc-link-btn">
                Archive
              </Link>
            </footer>
          </div>
        </div>

        <section className="hc-what" aria-labelledby="hc-what-title">
          <h2 id="hc-what-title" className="hc-what__title">
            What is Headcount?
          </h2>
          <p>
            Headcount is a free nightly party game. Tonight you walk through the party&apos;s five rooms, the Kitchen,
            the Living Room, the Backyard, the Basement and the Rooftop, and guess how the crowd answered.
          </p>
          <p>
            Nothing is right or wrong. The closer your guess, the more points: each room is worth 20, and a perfect
            night is 100.
          </p>
          <ul className="hc-what-links">
            <li>
              <button type="button" onClick={() => setHelpOpen(true)}>
                How to play
              </button>
              <span>each room&apos;s rules, with a practice example</span>
            </li>
            <li>
              <Link href="/games/headcount/archive">Archive</Link>
              <span>every past night on your shelf</span>
            </li>
          </ul>
        </section>
      </div>
    )
  }

  // Active Room screen
  if (q) {
    const activePts = points[index]
    return (
      <div className="hc-board" data-testid="headcount-party">
        <div className="hc-stage">
          <RoomScene room={index} className="hc-scene-bg" />
          <div className="hc-inner">
            <div className="hc-topbar">
              <div className="hc-over">
                <span>
                  {index + 1}/5 · {rooms[index]}
                </span>
                <span className="hc-windows" aria-hidden="true">
                  {rooms.map((_, i) => {
                    const cls =
                      i < moves.length && points[i] !== undefined
                        ? ` hc-window--${windowBand(points[i]!)}`
                        : i === index
                          ? ' hc-window--here'
                          : ''
                    return <span key={i} className={`hc-window${cls}`} />
                  })}
                </span>
                <span data-testid="headcount-total" className="sr-only">
                  {total}/100
                </span>
              </div>
              <div className="hc-top-actions">
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  aria-label="How to play Headcount"
                  className="hc-top-btn hc-top-btn--help"
                >
                  ?
                </button>
                <button
                  type="button"
                  onClick={() => setSoundOn((s) => !s)}
                  aria-pressed={soundOn}
                  className="hc-top-btn"
                >
                  SOUND: {soundOn ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className="hc-art-gap hc-art-gap--small" />

            <section
              aria-label={rooms[index]}
              className={`hc-panel${reveal ? ' hc-panel--reveal' : ''}${reveal && activePts === 20 ? ' hc-panel--perfect' : ''}`}
            >
              {!reveal ? (
                <Room
                  key={index}
                  q={q}
                  roomIndex={index}
                  partyNumber={puzzle.number}
                  soundOn={soundOn}
                  loadDraft={() => drafts.current[index]}
                  onDraft={(values) => {
                    drafts.current[index] = values
                  }}
                  onGuess={(guess) => {
                    const next = [...moves, guess]
                    const pts = roomPoints(q, guess, puzzle.number)!
                    if (pts >= 20) playTone(soundOn, [523, 659, 784, 1047, 1319], 0.14)
                    else if (pts >= 15) playTone(soundOn, [523, 659, 784, 1047], 0.11)
                    else if (pts >= 8) playTone(soundOn, [523, 659, 784], 0.09)
                    else playTone(soundOn, [440, 220], 0.15)
                    pending.current = next.length === rooms.length
                    try {
                      if (pending.current) localStorage.setItem(pendingKey, '1')
                      localStorage.setItem(key, JSON.stringify(next))
                    } catch {
                      setNotice('Progress could not be saved on this device.')
                    }
                    setMoves(next)
                    setReveal(true)
                  }}
                />
              ) : (
                <RoomReveal
                  q={q}
                  guess={moves[index]!}
                  pts={activePts!}
                  seed={puzzle.number * 5 + index}
                  isLast={index === 4}
                  onNext={() => {
                    playTone(soundOn, [880], 0.05)
                    setReveal(false)
                  }}
                />
              )}
            </section>

            {rooms.map((room, i) =>
              i > index ? (
                <section key={room} aria-label={room} className="sr-only">
                  Opens after the room before it.
                </section>
              ) : null,
            )}

            {notice && (
              <p role="status" className="m-0 text-center text-xs text-[#ffb547]">
                {notice}
              </p>
            )}

            <footer className="hc-footer">
              <button type="button" className="hc-link-btn" onClick={() => setHelpOpen(true)}>
                How to play
              </button>
              <span aria-hidden="true">·</span>
              <Link href="/games/headcount/archive" className="hc-link-btn">
                Archive
              </Link>
            </footer>
          </div>
        </div>
      </div>
    )
  }

  // Final Scorecard screen
  return (
    <div className="hc-board" data-testid="headcount-party">
      <div className="hc-stage">
        <ExteriorScene className="hc-scene-bg" />
        <div className="hc-inner">
          <div className="hc-topbar">
            <div className="hc-over">
              <span>
                PARTY #{puzzle.number} · {puzzle.date}
              </span>
              <span data-testid="headcount-total" className="sr-only">
                {total}/100
              </span>
            </div>
            <div className="hc-top-actions">
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                aria-label="How to play Headcount"
                className="hc-top-btn hc-top-btn--help"
              >
                ?
              </button>
              <button
                type="button"
                onClick={() => setSoundOn((s) => !s)}
                aria-pressed={soundOn}
                className="hc-top-btn"
              >
                SOUND: {soundOn ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="hc-panel">
            <div className="hc-paper-sheet">
              <span className="hc-paper-tape" aria-hidden="true" />
              <div className="hc-paper-list">
                <div className="hc-doors-stamp">PARTY #{puzzle.number}</div>
                <div className="hc-paper-title">Your night</div>
                <div className="hc-score-big">
                  {total}
                  <small>/100</small>
                </div>

                <div className="hc-result-rows">
                  {rooms.map((room, i) => (
                    <div key={room} className="hc-result-row">
                      <div className="hc-result-topic">
                        <strong className="uppercase">{room}</strong>{' '}
                        <span className="text-[11px] text-[#1e1a2e]/65">· {puzzle.questions[i]!.text}</span>
                      </div>
                      <span className="text-base leading-none">{roomMoon(points[i]!)}</span>
                      <span className="hc-result-pts">{points[i]}</span>
                    </div>
                  ))}
                </div>

                <div className="hc-sheet-links">
                  <button
                    type="button"
                    className="hc-points-link"
                    aria-expanded={showGuesses}
                    onClick={() => setShowGuesses((b) => !b)}
                  >
                    {showGuesses ? 'Hide guesses ⌄' : 'My guesses ›'}
                  </button>
                  <button
                    type="button"
                    className="hc-points-link"
                    aria-expanded={showPointsHow}
                    onClick={() => setShowPointsHow((b) => !b)}
                  >
                    {showPointsHow ? 'Hide rules ⌄' : 'How points work ›'}
                  </button>
                </div>

                {showGuesses && (
                  <div className="mt-3 grid gap-2 border-t border-[#1e1a2e]/20 pt-2 text-xs">
                    {rooms.map((room, i) => {
                      const question = puzzle.questions[i]!
                      const summary =
                        question.type === 'typical'
                          ? `Median ${question.median} ${question.unit ?? ''} · You ${moves[i]![0]}`
                          : question.options.map((o, idx) => `${o} ${question.crowd[idx]}%`).join(' · ')
                      return (
                        <div key={room}>
                          <p className="m-0 text-[11px] font-bold tracking-wider text-[#c2185b] uppercase">{room}</p>
                          <p className="m-0 text-[#1e1a2e]/80">{summary}</p>
                        </div>
                      )
                    })}
                  </div>
                )}

                {showPointsHow && (
                  <div className="mt-3 grid gap-2 border-t border-[#1e1a2e]/20 pt-2 text-xs">
                    <p className="m-0 text-[#1e1a2e]/85">
                      Every room is worth up to 20 points. The closer you are to the crowd, the more you get.
                    </p>
                    {rooms.map((room, i) => (
                      <div key={room}>
                        <p className="m-0 text-[11px] font-bold tracking-wider text-[#c2185b] uppercase">{room}</p>
                        <p className="m-0 text-[#1e1a2e]/80">{ROOM_RULES[puzzle.questions[i]!.type]}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={copyShare}
              data-hotkey="s"
              className="hc-btn hc-btn--primary hc-btn--two"
            >
              <span>{copiedFlash ? 'Copied. Paste it in a chat.' : 'Copy results'}</span>
              <span className="hc-btn-sub text-base">{moonLine}</span>
            </button>

            <p className="m-0 text-center text-xs text-[#f4ede4]/65">
              <SavedNote />
            </p>
            {notice && (
              <p role="status" className="m-0 text-center text-xs text-[#ffb547]">
                {notice}
              </p>
            )}
          </div>

          <footer className="hc-footer">
            <button type="button" className="hc-link-btn" onClick={() => setHelpOpen(true)}>
              How to play
            </button>
            <span aria-hidden="true">·</span>
            <Link href="/games/headcount/archive" className="hc-link-btn">
              Archive
            </Link>
          </footer>
        </div>
      </div>
    </div>
  )
}
