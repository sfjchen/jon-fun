'use client'

/**
 * Plays a Headcount party: five rooms of crowd questions, each guess saved on the device and the total logged as the
 * day's result. Matches headcountgame.com's night-party CRT scanline palette (#15122b, #ffb547, #ff4f8b, #8b7cff),
 * Silkscreen + Space Mono typography, sharp 1px borders, stacked pie bar, crowd-reveal bars, and moon-phase strip.
 */

import { useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { rooms, roomPoints, type Party, type Question, type Guess } from '@/lib/headcount'
import { runKey } from '@/lib/daily/saved-run'
import { logResult } from '@/lib/results'
import './headcount.css'

const SLICE_COLORS = ['#ffb547', '#ff4f8b', '#8b7cff', '#f4ede4', '#34d399'] as const

/** Returns the moon-phase emoji for a 0–20 room score. */
function roomMoon(pts: number): string {
  if (pts === 20) return '🌕'
  if (pts >= 15) return '🌔'
  if (pts >= 10) return '🌓'
  if (pts > 0) return '🌒'
  return '🌑'
}

/** Renders headcountgame.com's horizontal stacked percentage bar for the `pie` room. */
function PiePreview({ values }: { values: readonly number[] }) {
  const total = Math.max(
    1,
    values.reduce((a, b) => a + Math.max(0, b), 0),
  )
  return (
    <div className="hc-pie" aria-hidden="true">
      {values.map((val, i) => {
        const pct = (Math.max(0, val) / total) * 100
        if (pct <= 0) return null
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
    </div>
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
      <h2 className="hc-question">{q.text}</h2>
      {q.type === 'split' && (
        <label className="block space-y-2 select-none">
          <div className="flex justify-between text-xs font-bold">
            <span className="text-[#ffb547]">
              {q.options[0]} · {values[0]}%
            </span>
            <span className="text-[#8b7cff]">
              {q.options[1]} · {100 - values[0]!}%
            </span>
          </div>
          <div className="hc-pie" style={{ height: 22 }}>
            <div className="hc-pie-seg" style={{ width: `${values[0]}%`, backgroundColor: '#ffb547' }} />
            <div className="hc-pie-seg" style={{ width: `${100 - values[0]!}%`, backgroundColor: '#8b7cff' }} />
          </div>
          <input
            className="hc-slider block h-9 w-full"
            style={{
              background: `linear-gradient(to right, #ffb547 0%, #ffb547 ${values[0]}%, rgba(244, 237, 228, 0.25) ${values[0]}%, rgba(244, 237, 228, 0.25) 100%)`,
            }}
            type="range"
            min="0"
            max="100"
            value={values[0]}
            onChange={(e) => update(0, +e.target.value)}
          />
        </label>
      )}
      {q.type === 'typical' && (
        <label className="block space-y-1.5 text-xs">
          <span className="block text-[#f4ede4]/75">Guess the median ({q.unit ?? 'number'})</span>
          <input
            required
            min="0"
            step="any"
            type="number"
            className="hc-field w-28"
            value={values[0] ?? ''}
            onChange={(e) => setValues(e.target.value === '' ? [] : [+e.target.value])}
          />
        </label>
      )}
      {q.type === 'underdog' && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs text-[#f4ede4]/75">Which answer got {Math.min(...q.crowd)}%?</legend>
          {q.options.map((option, i) => (
            <label className={`hc-option${values[0] === i ? ' hc-option--picked' : ''}`} key={option}>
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
          <legend className="mb-1 text-xs text-[#f4ede4]/75">Rank the answers from most picked to least picked.</legend>
          {values.map((option, i) => (
            <div key={option} className="flex items-center gap-3 border-b border-[#f4ede4]/20 py-2">
              <span className="flex-1">
                <span className="font-bold text-[#ffb547]">{i + 1}.</span> {q.options[option]}
              </span>
              {[-1, 1].map((step) => (
                <button
                  key={step}
                  type="button"
                  disabled={i + step < 0 || i + step >= values.length}
                  aria-label={q.options[option] + ' ' + (step < 0 ? 'up' : 'down')}
                  className="hc-field px-2.5 py-1 text-xs disabled:opacity-30"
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
          <legend className="text-xs text-[#f4ede4]/75">Split 100% among the answers.</legend>
          <PiePreview values={values} />
          <div className="space-y-1.5">
            {q.options.map((option, i) => (
              <label key={option} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 truncate">
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0"
                    style={{ backgroundColor: SLICE_COLORS[i % SLICE_COLORS.length] }}
                  />
                  <span className="truncate">{option}</span>
                </span>
                <input
                  className="hc-field w-20"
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
              className={`text-xs font-bold ${
                values.reduce((a, b) => a + b, 0) === 100 ? 'text-[#34d399]' : 'text-[#ff4f8b]'
              }`}
            >
              Total {values.reduce((a, b) => a + b, 0)}%
            </p>
          </div>
        </fieldset>
      )}
      <button disabled={roomPoints(q, values) === null} className="hc-btn hc-btn--cta">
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
  const [entered, setEntered] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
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

  if (moves.length === 0 && !reveal && !entered) {
    return (
      <div className="hc-board" data-testid="headcount-party">
        <div className="hc-door-hero">
          <div className="hc-title-top">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="How to play Headcount"
              className="hc-top-pill"
            >
              ?
            </button>
            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              aria-pressed={soundOn}
              className="hc-top-pill"
            >
              SOUND: {soundOn ? 'ON' : 'OFF'}
            </button>
          </div>

          <svg
            viewBox="0 -26 240 246"
            className="hc-door-svg"
            shapeRendering="crispEdges"
            role="img"
            aria-label="Headcount party door"
          >
            {/* Awning extension above marquee */}
            <rect x="0" y="-26" width="240" height="26" fill="#8b8378" />
            {/* Brick walls left and right */}
            <rect x="0" y="0" width="240" height="164" fill="#d9d2c5" />
            <g fill="#c4bcad">
              <rect x="0" y="16" width="44" height="3" />
              <rect x="0" y="32" width="44" height="3" />
              <rect x="0" y="48" width="44" height="3" />
              <rect x="196" y="16" width="44" height="3" />
              <rect x="196" y="32" width="44" height="3" />
              <rect x="196" y="48" width="44" height="3" />
            </g>
            {/* Glowing side windows */}
            <rect x="0" y="44" width="16" height="58" fill="#15122b" />
            <rect x="0" y="48" width="12" height="50" fill="#ffb547" />
            <rect x="224" y="44" width="16" height="58" fill="#15122b" />
            <rect x="228" y="48" width="12" height="50" fill="#ff4f8b" />
            {/* Awning top */}
            <rect x="0" y="0" width="240" height="12" fill="#8b8378" />
            {/* Wood door surround */}
            <rect x="44" y="12" width="152" height="152" fill="#6b4428" />
            <rect x="50" y="12" width="140" height="152" fill="#4f311b" />
            {/* Warm sidelight panes */}
            <g fill="#f0c878">
              <rect x="54" y="28" width="14" height="24" />
              <rect x="54" y="56" width="14" height="24" />
              <rect x="54" y="84" width="14" height="24" />
              <rect x="54" y="112" width="14" height="24" />
              <rect x="172" y="28" width="14" height="24" />
              <rect x="172" y="56" width="14" height="24" />
              <rect x="172" y="84" width="14" height="24" />
              <rect x="172" y="112" width="14" height="24" />
            </g>
            {/* Double doors */}
            <rect x="74" y="28" width="44" height="134" fill="#15122b" stroke="#0c0a1a" strokeWidth="2" />
            <rect x="122" y="28" width="44" height="134" fill="#15122b" stroke="#0c0a1a" strokeWidth="2" />
            {/* Door panels & peepholes */}
            <rect x="82" y="36" width="28" height="44" fill="#1e193d" />
            <rect x="130" y="36" width="28" height="44" fill="#1e193d" />
            <rect x="93" y="52" width="6" height="6" fill="#ffb547" />
            <rect x="141" y="52" width="6" height="6" fill="#ffb547" />
            {/* Brass handles */}
            <rect x="111" y="88" width="4" height="18" fill="#ffb547" />
            <rect x="125" y="88" width="4" height="18" fill="#ffb547" />
            {/* Threshold */}
            <rect x="70" y="160" width="100" height="4" fill="#ffb547" />
            {/* Overhead marquee */}
            <rect x="64" y="10" width="112" height="18" fill="#15122b" stroke="#ffb547" strokeWidth="2" />
            <text
              className="hc-door-title"
              x="120"
              y="22.5"
              textAnchor="middle"
              fill="#ffb547"
              fontSize="10"
              fontWeight="bold"
              letterSpacing="2"
            >
              HEADCOUNT
            </text>
            {/* Hanging lanterns */}
            <polygon points="34,42 48,58 34,74 20,58" fill="#ffb547" opacity="0.28" />
            <rect x="30" y="48" width="8" height="14" fill="#1e193d" />
            <rect x="32" y="51" width="4" height="8" fill="#ffe699" />
            <polygon points="206,42 220,58 206,74 192,58" fill="#ffb547" opacity="0.28" />
            <rect x="202" y="48" width="8" height="14" fill="#1e193d" />
            <rect x="204" y="51" width="4" height="8" fill="#ffe699" />
            {/* Potted plants + red Solo cups */}
            <rect x="8" y="136" width="22" height="28" fill="#2c2648" />
            <rect x="17" y="114" width="4" height="22" fill="#5c3a21" />
            <rect x="10" y="98" width="18" height="16" fill="#2f9e59" />
            <polygon points="10,124 18,124 16,136 12,136" fill="#e03131" />
            <rect x="210" y="136" width="22" height="28" fill="#2c2648" />
            <rect x="219" y="114" width="4" height="22" fill="#5c3a21" />
            <rect x="212" y="98" width="18" height="16" fill="#2f9e59" />
            <polygon points="222,124 230,124 228,136 224,136" fill="#e03131" />
            {/* Delivery box */}
            <rect x="164" y="152" width="14" height="12" fill="#8c5a2b" />
            <line x1="171" y1="152" x2="171" y2="164" stroke="#5c3a21" strokeWidth="1.5" />
            {/* Stone porch */}
            <rect x="0" y="164" width="240" height="56" fill="#5b546b" />
            <g stroke="#443e52" strokeWidth="1.5">
              <line x1="0" y1="182" x2="240" y2="182" />
              <line x1="0" y1="200" x2="240" y2="200" />
              <line x1="60" y1="164" x2="40" y2="220" />
              <line x1="120" y1="164" x2="120" y2="220" />
              <line x1="180" y1="164" x2="200" y2="220" />
            </g>
          </svg>

          <div className="hc-door-box">
            <p className="hc-door-meta">PARTY #{puzzle.number} · {puzzle.date}</p>
            <button type="button" className="hc-come-in" onClick={() => setEntered(true)}>
              <span className="hc-come-in__title">COME IN.</span>
              <span className="hc-come-in__sub">
                A nightly game. Walk through the party&apos;s five rooms and guess how the crowd answered.
              </span>
            </button>
          </div>
        </div>

        <section className="hc-what" aria-labelledby="hc-what-title">
          <h2 id="hc-what-title" className="hc-what__title">
            WHAT IS HEADCOUNT?
          </h2>
          <p>
            Headcount is a free party game you play once a night. Tonight you walk through the party&apos;s five rooms,
            the Kitchen, the Living Room, the Backyard, the Basement and the Rooftop, and guess how the crowd answered.
          </p>
          <p>
            Nothing is right or wrong. The closer your guess, the more points: each room is worth 20, and a perfect
            night is 100.
          </p>
        </section>

        {helpOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setHelpOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="How to Play Headcount"
              className="hc-card max-h-[85vh] w-full max-w-md overflow-y-auto"
              style={{ background: '#15122b', borderColor: '#f4ede4' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="hc-logo">How to Play</h2>
                <button type="button" onClick={() => setHelpOpen(false)} aria-label="Close help" className="hc-btn-help">
                  ✕
                </button>
              </div>
              <p className="text-xs text-[#f4ede4]/85">
                Walk through all 5 rooms and predict how the crowd voted. Each room scores up to 20 points (100 max).
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-[#f4ede4]/75">
                <li>Kitchen (Split): slide the percentage split between two options.</li>
                <li>Living Room (Ranking): order options from most picked to least picked.</li>
                <li>Backyard (Underdog): pick the least-chosen option.</li>
                <li>Basement (Typical): estimate the crowd median.</li>
                <li>Rooftop (Pie): split 100% across all options.</li>
              </ul>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="hc-board" data-testid="headcount-party">
      <div className="hc-topbar">
        <span className="hc-logo">Party #{puzzle.number}</span>
        <span className="hc-moons" aria-hidden="true">
          {rooms.map((_, i) => (i < points.length ? roomMoon(points[i]!) : '·')).join(' ')}
        </span>
        <div className="flex items-center gap-2">
          <span className="hc-total" data-testid="headcount-total">
            {total}/100
          </span>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play Headcount"
            className="hc-btn-help"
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
            className={`hc-card${active ? ' hc-card--active' : locked ? ' hc-card--locked' : ' hc-card--dim'}`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="hc-label">{room}</p>
              {locked && (
                <strong className="text-[#ffb547] tabular-nums">
                  {roomMoon(points[i]!)} {points[i]}/20
                </strong>
              )}
            </div>
            {active && !reveal ? (
              <div className="mt-1">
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
              <div className="space-y-2">
                <h2 className="font-bold text-[#f4ede4]">{question.text}</h2>
                <p className="text-xs text-[#f4ede4]/75">{crowd(question)}</p>
                {question.type !== 'typical' && (
                  <div className="space-y-1.5">
                    {question.options.map((opt, idx) => (
                      <div key={opt} className="flex items-center gap-2 text-xs">
                        <span className="w-28 truncate text-[#f4ede4]/85">{opt}</span>
                        <div className="hc-bar flex-1">
                          <div
                            className="hc-bar-fill"
                            style={{
                              width: `${question.crowd[idx] ?? 0}%`,
                              backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length],
                            }}
                          />
                        </div>
                        <span className="w-9 text-right text-[#f4ede4]/80 tabular-nums">{question.crowd[idx]}%</span>
                      </div>
                    ))}
                  </div>
                )}
                {active && reveal && (
                  <button type="button" className="hc-btn hc-btn--cta mt-2" onClick={() => setReveal(false)}>
                    {index === 4 ? 'See result' : 'Next room'}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#f4ede4]/60">Opens after the room before it.</p>
            )}
          </section>
        )
      })}

      {!q && (
        <div className="hc-card hc-card--locked text-center">
          <p className="hc-label">Party #{puzzle.number}</p>
          <p className="hc-total text-3xl text-[#ffb547]">{total}/100</p>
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
            className={`hc-share-box${copiedFlash ? ' hc-share-box--copied' : ''}`}
          >
            <p className="text-2xl">{moonLine}</p>
            <p className="mt-1 text-[11px] font-bold text-[#ffb547]">
              {copiedFlash ? 'Copied!' : 'Tap to copy results'}
            </p>
          </button>
          <p className="text-xs text-[#f4ede4]/70">
            <SavedNote />
          </p>
          <div>
            <button
              type="button"
              className="hc-btn hc-btn--cta"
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
        </div>
      )}

      <p role="status" className="text-xs text-[#ffb547]">
        {notice}
      </p>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play Headcount"
            className="hc-card hc-card--locked max-h-[85vh] w-full max-w-md overflow-y-auto bg-[#15122b]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="hc-logo" style={{ fontSize: '0.95rem' }}>
                How to Play Headcount
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="hc-btn-help"
              >
                ✕
              </button>
            </div>
            <p className="text-xs">Move through 5 party rooms and predict how the crowd answered each question.</p>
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
