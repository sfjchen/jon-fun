'use client'

/**
 * Kabloom player: a 7-round climb up the volcano. Each round shows its prompt for the edition's reading clock, then
 * gives the answer clock to name an accepted answer. Rejected answers can be retried while the clock runs, each
 * answer can be used once in a climb, and a close misspelling comes back as a suggestion to send again. Matches
 * kabloom.io's plum stage, cream/ink 3px-bordered cards, pixel display type, and volcano mood/quake states.
 */

import { useEffect, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey } from '@/lib/daily/saved-run'
import { logResult } from '@/lib/results'
import { judgeKabloom, kabloomClock, KABLOOM_ROUNDS, type KabloomPuzzle, type KabloomRun } from '@/lib/kabloom'
import './kabloom.css'

/**
 * Reads a stored run, or a fresh one when none is stored or it does not have the run's shape.
 */
function restore(key: string): KabloomRun {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<KabloomRun> | null
    if (
      Array.isArray(v?.moves) &&
      v.moves.every((m) => typeof m?.id === 'string' && Number.isInteger(m.ms)) &&
      (v.start === null || Number.isFinite(v.start)) &&
      typeof v.over === 'boolean'
    )
      return v as KabloomRun
  } catch {}
  return { moves: [], start: null, over: false }
}

/**
 * Stores a run and sends the result once the climb ends. Reports false when this browser cannot store it.
 */
function persist(key: string, run: KabloomRun, day: string, puzzle: KabloomPuzzle): boolean {
  if (run.over)
    logResult('kabloom', run.moves.length, run.moves.length, day, {
      moves: run.moves,
      solved: run.moves.length === KABLOOM_ROUNDS,
      sourceDate: puzzle.date,
      puzzleId: String(puzzle.editionId),
      max: KABLOOM_ROUNDS,
    })
  try {
    localStorage.setItem(key, JSON.stringify(run))
    return true
  } catch {
    return false
  }
}

/** Derives kabloom.io's sky mood and volcano quake level from round index and remaining time. */
function stageMood(
  over: boolean,
  cleared: number,
  started: boolean,
  leftMs: number,
  totalMs: number,
): { sky: 'night' | 'sunset' | 'angry' | 'golden' | 'lava'; quake: 0 | 1 | 2 | 3 } {
  if (over) return cleared === KABLOOM_ROUNDS ? { sky: 'golden', quake: 0 } : { sky: 'lava', quake: 0 }
  if (!started) return { sky: 'night', quake: 0 }
  const ratio = leftMs / Math.max(1, totalMs)
  const timeLvl = ratio > 0.66 ? 0 : ratio > 0.33 ? 1 : leftMs > 5000 ? 2 : 3
  const stepLvl = cleared < 2 ? 0 : cleared < 4 ? 1 : 2
  const mood = Math.max(timeLvl, stepLvl)
  const quake = Math.max(0, Math.min(3, Math.max(timeLvl, stepLvl - 1))) as 0 | 1 | 2 | 3
  return { sky: mood >= 2 ? 'angry' : 'sunset', quake }
}

/**
 * Renders the climb for a day's edition, from the start screen through the end card.
 */
export default function KabloomPlay({ puzzle, dailyDay }: { puzzle: KabloomPuzzle; dailyDay: string }) {
  const key = runKey('kabloom', dailyDay, dailyDay)
  const [run, setRun] = useState(() => restore(key))
  const [now, setNow] = useState(() => Date.now())
  const [draft, setDraft] = useState('')
  const [note, setNote] = useState('')
  const [hint, setHint] = useState<{ text: string; label: string } | null>(null)
  const [shakeCount, setShakeCount] = useState(0)
  const [helpOpen, setHelpOpen] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const round = run.moves.length
  const clock = run.start === null ? null : kabloomClock(puzzle, run.start, now)
  const answering = !run.over && !!clock && clock.reading === 0 && clock.left > 0
  const label = (id: string) => puzzle.answers.find((a) => a.id === id)?.label ?? id

  /** Shows and stores the run. */
  function save(next: KabloomRun) {
    setRun(next)
    if (!persist(key, next, dailyDay, puzzle)) setNote('Progress is available only in this tab.')
  }

  // The clock ticks on wall time while a round is open and ends the climb when the answer clock runs out.
  useEffect(() => {
    const start = run.start
    if (start === null || run.over) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (kabloomClock(puzzle, start, t).left > 0) return
      const next = { ...run, over: true }
      setRun(next)
      setHint(null)
      setNote('Time ran out.')
      persist(key, next, dailyDay, puzzle)
    }, 100)
    return () => clearInterval(id)
  }, [run, puzzle, key, dailyDay])

  useEffect(() => {
    if (answering) input.current?.focus()
  }, [answering, round])

  /** Judges an answer for the open round: clears it, or explains why not and leaves the clock running. */
  function send(text: string, confirm: boolean) {
    if (!answering || run.start === null || !text.trim()) return
    const v = judgeKabloom(
      puzzle,
      round,
      run.moves.map((m) => m.id),
      text,
      confirm,
    )
    setHint(null)
    if (v.kind === 'suggest') {
      setHint({ text: text.trim(), label: v.label })
      return setNote(`Did you mean ${v.label}? Send it again to confirm.`)
    }
    if (v.kind !== 'clear') {
      setShakeCount((c) => c + 1)
      input.current?.select()
      return setNote(v.kind === 'spent' ? `${label(v.id)} is already used.` : 'Not this one. Try again.')
    }
    const t = Date.now()
    const moves = [...run.moves, { id: v.id, ms: Math.min(puzzle.answerMs, t - run.start - puzzle.readingMs) }]
    const summit = moves.length === KABLOOM_ROUNDS
    setDraft('')
    setNow(t)
    setNote(`${label(v.id)} clears round ${moves.length}.`)
    save({ moves, start: summit ? null : t, over: summit })
  }

  const cleared = run.moves.length
  const mood = stageMood(run.over, cleared, run.start !== null, clock?.left ?? puzzle.answerMs, puzzle.answerMs)
  const shareGrid =
    '🟩'.repeat(cleared) + (cleared < KABLOOM_ROUNDS ? '💥' + '⬜'.repeat(KABLOOM_ROUNDS - cleared - 1) : '🌋')
  const share = `Kabloom · ${puzzle.date}\n${shareGrid}\n${cleared}/${KABLOOM_ROUNDS} · sfjc.dev/games/kabloom`
  const prompt = puzzle.rounds[round]

  return (
    <section className={`kb-board kb-board--${mood.sky}`} data-testid="kabloom-play">
      <div className={`kb-stage${mood.quake >= 2 ? ` kb-stage--quake-${mood.quake}` : ''}`}>
        <svg
          viewBox="0 0 120 100"
          className="kb-volcano-svg"
          role="img"
          aria-label={`${cleared} of ${KABLOOM_ROUNDS} rounds climbed`}
        >
          {run.over && cleared < KABLOOM_ROUNDS && (
            <g className="kabloom-erupt" fill="#ff7a2f">
              <circle cx="52" cy="10" r="7" />
              <circle cx="64" cy="6" r="6" />
              <circle cx="72" cy="13" r="5" />
            </g>
          )}
          <path d="M8 95 46 18h28l38 77Z" fill="#3a2850" stroke="#1e1428" strokeWidth="3" strokeLinejoin="round" />
          <path d="M47 20h26l6 10-8-3-6 5-5-5-6 4-6-3-7 3Z" fill="#ff7a2f" />
          {mood.sky === 'angry' && (
            <g fill="#1e1428">
              <rect x="52" y="38" width="5" height="3" />
              <rect x="64" y="38" width="5" height="3" />
              <rect x="55" y="45" width="10" height="3" />
            </g>
          )}
          {puzzle.rounds.map((_, i) => (
            <line
              key={i}
              x1={44 - (6 - i) * 5}
              x2={76 + (6 - i) * 5}
              y1={84 - i * 10}
              y2={84 - i * 10}
              stroke={i < cleared ? '#ff7a2f' : '#cbb8cf44'}
              strokeWidth="2.6"
            />
          ))}
          {cleared === KABLOOM_ROUNDS && <path d="M60 18V4l10 4-10 4" fill="#ffc94d" stroke="#fff4e0" strokeWidth="1.2" />}
          <circle
            className="kabloom-climber"
            cx="60"
            cy="0"
            r="4.5"
            fill="#fff4e0"
            stroke="#ff7a2f"
            strokeWidth="2"
            style={{ transform: `translateY(${cleared ? 84 - (cleared - 1) * 10 - 5 : 92}px)` }}
          />
        </svg>

        <div className="kb-stage__meta">
          <p className="kb-stage__cat">{puzzle.category}</p>
          <p className="kb-stage__round">
            {run.over
              ? cleared === KABLOOM_ROUNDS
                ? 'Summit!'
                : 'Kabloom!'
              : run.start === null
                ? 'Ready to climb'
                : `Round ${round + 1} of ${KABLOOM_ROUNDS}`}
          </p>
          <p className="kb-stage__cleared" data-testid={run.over ? 'kabloom-result' : undefined}>
            {cleared}/{KABLOOM_ROUNDS} cleared
          </p>
        </div>

        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label="How to play Kabloom"
          className="kb-help-btn"
        >
          ?
        </button>
      </div>

      {run.start === null && !run.over && (
        <div className="kb-card items-center text-center">
          <svg
            viewBox="0 0 220 112"
            className="mx-auto h-28 w-56"
            role="img"
            aria-label="Volcano illustration"
          >
            <defs>
              <linearGradient id="kb-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1b0e18" />
                <stop offset="100%" stopColor="#3b1620" />
              </linearGradient>
              <linearGradient id="kb-cone" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4c2320" />
                <stop offset="100%" stopColor="#261114" />
              </linearGradient>
            </defs>
            <rect width="220" height="112" rx="12" fill="url(#kb-sky)" />
            <circle cx="96" cy="24" r="9" fill="#ff9e44" opacity="0.22" />
            <circle cx="110" cy="18" r="12" fill="#ffb86c" opacity="0.18" />
            <circle cx="124" cy="25" r="8" fill="#ff7a2f" opacity="0.2" />
            <path d="M24 106 L86 38 L134 38 L196 106 Z" fill="url(#kb-cone)" stroke="#ff7a2f" strokeOpacity="0.35" strokeWidth="1.5" />
            <path d="M86 38 Q110 46 134 38 L128 45 Q110 52 92 45 Z" fill="#ff5a1f" />
            <path d="M104 44 L98 66 L106 78 M118 45 L124 64 L118 76" stroke="#ff9e44" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.85" />
            <circle cx="104" cy="28" r="2.5" fill="#ffd166" />
            <circle cx="117" cy="23" r="2" fill="#ff7a2f" />
          </svg>
          <p className="kb-label">Daily climb</p>
          <p className="text-base font-bold">
            {KABLOOM_ROUNDS} rounds · {Math.round(puzzle.answerMs / 1000)} seconds each · each answer once
          </p>
          <div>
            <button
              className="kb-btn kb-btn-lava"
              data-hotkey="Enter Space"
              onClick={() => save({ moves: [], start: Date.now(), over: false })}
            >
              Start the climb
            </button>
          </div>
        </div>
      )}

      {clock && prompt && !run.over && (
        <form
          className="kb-card"
          onSubmit={(e) => {
            e.preventDefault()
            send(draft, hint?.text === draft.trim())
          }}
        >
          <p className="kb-label">
            Question {round + 1} of {KABLOOM_ROUNDS}
          </p>
          <h2 className="kb-prompt">{prompt.prompt}</h2>
          <div
            role="timer"
            aria-label={clock.reading ? 'Reading time left' : 'Seconds left to answer'}
            className="kb-timer"
          >
            <span className="kb-timer__phase">{clock.reading ? 'Read' : 'Answer'}</span>
            <span className="kb-timer__track">
              <span
                className="kb-timer__fill"
                style={{
                  width:
                    (100 * (clock.reading ? clock.reading / puzzle.readingMs : clock.left / puzzle.answerMs) || 0) +
                    '%',
                  background: !clock.reading && clock.left <= 5000 ? '#ff7a2f' : '#ffc94d',
                }}
              />
            </span>
            <span className="kb-timer__sec">{Math.ceil((clock.reading || clock.left) / 1000)}</span>
          </div>
          <div key={shakeCount} className={`kb-input-row ${shakeCount > 0 ? 'kb-shake' : ''}`}>
            <input
              ref={input}
              aria-label="Your answer"
              placeholder={clock.reading ? 'Get ready…' : 'Your answer'}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
              maxLength={80}
              readOnly={!answering}
              className="kb-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return
                setDraft('')
                setHint(null)
              }}
            />
            <button className="kb-btn kb-btn-lava" disabled={!answering}>
              Send
            </button>
          </div>
          {hint && (
            <div>
              <button
                type="button"
                className="kb-btn kb-btn-sun kb-btn-small"
                onClick={() => send(hint.label, true)}
              >
                {hint.label}?
              </button>
            </div>
          )}
          {cleared > 0 && (
            <div className="kb-used">
              <span>Used:</span>
              {run.moves.map((m) => (
                <span key={m.id} className="kb-used__chip">
                  {label(m.id)}
                </span>
              ))}
            </div>
          )}
        </form>
      )}

      {run.over && (
        <div className="kb-card text-center">
          <h2 className="kb-end-title kabloom-erupt">{cleared === KABLOOM_ROUNDS ? 'Summit!' : 'Kabloom!'}</h2>
          <p className="text-lg font-bold tabular-nums">
            {cleared} of {KABLOOM_ROUNDS} rounds
          </p>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setCopiedFlash(true)
                setNote('Result copied.')
                setTimeout(() => setCopiedFlash(false), 1200)
              } catch {
                setNote(share)
              }
            }}
            className={`kb-share-box${copiedFlash ? ' kb-share-box--copied' : ''}`}
          >
            <p className="text-xl tracking-widest">{shareGrid}</p>
            <p className="mt-1 text-xs font-semibold text-[#ffc94d]">
              {copiedFlash ? 'Copied!' : 'Tap to copy results'}
            </p>
          </button>
          <p className="text-sm text-[#5a4a5e]">
            <SavedNote />
          </p>
          <div>
            <button
              className="kb-btn kb-btn-lava"
              data-hotkey="s"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(share)
                  setNote('Result copied.')
                } catch {
                  setNote(share)
                }
              }}
            >
              Copy result
            </button>
          </div>
        </div>
      )}

      {/* The verdict sits under the answer field, where a phone keeps it on screen above the keyboard. */}
      <p role="status" className="kb-status">
        {note}
      </p>

      {(run.over || cleared > 0) && (
        <div className="kb-card">
          <p className="kb-label">Your climb</p>
          <ol className="kb-list">
            {puzzle.rounds.slice(0, run.over ? KABLOOM_ROUNDS : cleared).map((r, i) => (
              <li key={i} className="kb-list__item">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-[#5a4a5e]">
                    {i + 1}. {r.prompt}
                  </span>
                  <strong className="text-[#b5441b]">{run.moves[i] ? label(run.moves[i].id) : '—'}</strong>
                </div>
                {run.over && (
                  <details className="mt-1 text-xs text-[#5a4a5e]">
                    <summary className="cursor-pointer py-1 font-semibold">{r.accepted.length} accepted answers</summary>
                    <p className="max-h-48 overflow-y-auto pt-1">{r.accepted.map(label).join(' · ')}</p>
                  </details>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play Kabloom"
            className="kb-card max-h-[85vh] w-full max-w-md overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="kb-end-title" style={{ fontSize: '1.75rem' }}>
                How to Play Kabloom
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="kb-btn kb-btn-small"
              >
                ✕
              </button>
            </div>
            <p className="text-sm font-semibold">Climb all 7 rounds of the volcano without reusing an answer.</p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-[#5a4a5e]">
              <li>Each round gives a short reading window followed by a 25-second answer clock.</li>
              <li>You may retry rejected guesses while the clock runs.</li>
              <li>Once an answer clears a round, it cannot be used again on a later round.</li>
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
