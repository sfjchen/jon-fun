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
  const readSec = clock?.reading ? Math.ceil(clock.reading / 1000) : 0
  const answerSec = clock ? Math.ceil(clock.left / 1000) : Math.round(puzzle.answerMs / 1000)
  const answerRatio = clock ? Math.max(0, Math.min(1, clock.left / puzzle.answerMs)) : 1

  return (
    <section className={`kb-board kb-board--${mood.sky}`} data-testid="kabloom-play">
      <div className="kb-topbar">
        <span className="kb-stage__cat">{puzzle.category}</span>
        <span className="kb-stage__cleared" data-testid={run.over ? 'kabloom-result' : undefined}>
          {cleared}/{KABLOOM_ROUNDS} cleared
        </span>
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label="How to play Kabloom"
          className="kb-help-btn"
        >
          ?
        </button>
      </div>

      {!run.over && (
        <div className="kb-bubble">
          <div className="kb-bubble__head">
            <p className="kb-label">
              {run.start === null ? 'THE VOLCANO · NEW GAME' : `QUESTION ${round + 1} OF ${KABLOOM_ROUNDS}`}
            </p>
            {run.start !== null && (
              <span className="kb-ticks" aria-hidden="true">
                <span className="text-xs">⚑</span>
                {puzzle.rounds.map((_, i) => (
                  <span key={i} className={`kb-tick${i < cleared ? ' kb-tick--done' : ''}`} />
                ))}
              </span>
            )}
          </div>
          {run.start === null ? (
            <p className="kb-prompt">Zzz... Seven questions. Run out of time and... KABOOM.</p>
          ) : (
            prompt && <h2 className="kb-prompt">{prompt.prompt}</h2>
          )}
        </div>
      )}

      <div className={`kb-scene${mood.quake >= 2 ? ` kb-stage--quake-${mood.quake}` : ''}`}>
        <svg
          viewBox="0 0 160 110"
          className="kb-volcano-svg"
          style={{ width: '11rem', height: '7.5rem' }}
          role="img"
          aria-label={`${cleared} of ${KABLOOM_ROUNDS} rounds climbed`}
        >
          {/* Island base */}
          <path d="M6 98 Q80 88 154 98 L154 106 L6 106 Z" fill="#3a8c4a" stroke="#1e1428" strokeWidth="2.5" />
          {run.start === null && !run.over && (
            <g fill="#fff4e0" fontFamily="monospace" fontSize="9" fontWeight="bold">
              <text x="96" y="18">Z</text>
              <text x="104" y="11" fontSize="7">z</text>
            </g>
          )}
          {run.over && cleared < KABLOOM_ROUNDS && (
            <g className="kabloom-erupt" fill="#ff7a2f">
              <circle cx="72" cy="12" r="8" />
              <circle cx="84" cy="8" r="7" />
              <circle cx="92" cy="15" r="6" />
            </g>
          )}
          <path d="M24 96 64 20h32l40 76Z" fill="#5e4959" stroke="#1e1428" strokeWidth="3" strokeLinejoin="round" />
          <path d="M65 22h30l7 11-9-3-6 5-6-5-7 4-6-3-8 3Z" fill="#ff7a2f" />
          {mood.sky === 'angry' && (
            <g fill="#1e1428">
              <rect x="72" y="40" width="5" height="3" />
              <rect x="84" y="40" width="5" height="3" />
              <rect x="75" y="47" width="10" height="3" />
            </g>
          )}
          {puzzle.rounds.map((_, i) => (
            <line
              key={i}
              x1={62 - (6 - i) * 5}
              x2={98 + (6 - i) * 5}
              y1={86 - i * 10}
              y2={86 - i * 10}
              stroke={i < cleared ? '#ff7a2f' : '#cbb8cf44'}
              strokeWidth="2.6"
            />
          ))}
          {cleared === KABLOOM_ROUNDS && <path d="M80 20V5l11 4-11 4" fill="#ffc94d" stroke="#fff4e0" strokeWidth="1.2" />}
          <circle
            className="kabloom-climber"
            cx="80"
            cy="0"
            r="4.5"
            fill="#fff4e0"
            stroke="#ff7a2f"
            strokeWidth="2"
            style={{ transform: `translateY(${cleared ? 86 - (cleared - 1) * 10 - 5 : 94}px)` }}
          />
        </svg>
        {run.start === null && !run.over && (
          <div className="kb-banners">
            <span className="kb-banner-red">EVERY ANSWER ONLY ONCE</span>
            <span className="kb-banner-gold">TODAY&apos;S THEME {puzzle.category}</span>
          </div>
        )}
        {clock && readSec > 0 && !run.over && (
          <div className="kb-reading-pill" role="status">
            Getting to a safe distance... {readSec}
          </div>
        )}
      </div>

      {run.start === null && !run.over && (
        <button
          className="kb-btn kb-btn-lava w-full"
          aria-label="Start the climb"
          data-hotkey="Enter Space"
          onClick={() => save({ moves: [], start: Date.now(), over: false })}
        >
          WAKE THE VOLCANO
        </button>
      )}

      {clock && prompt && !run.over && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            send(draft, hint?.text === draft.trim())
          }}
        >
          <div key={shakeCount} className={`kb-input-row items-center ${shakeCount > 0 ? 'kb-shake' : ''}`}>
            <div
              role="timer"
              aria-label={clock.reading ? 'Reading time left' : 'Seconds left to answer'}
              className="kb-ring-timer"
            >
              <svg width="50" height="50" viewBox="0 0 50 50" className="absolute inset-0 -rotate-90" aria-hidden="true">
                <circle cx="25" cy="25" r="20" fill="#2b1b3d" stroke="#1e1428" strokeWidth="6" />
                <circle
                  cx="25"
                  cy="25"
                  r="20"
                  fill="none"
                  stroke={!clock.reading && clock.left <= 5000 ? '#ff7a2f' : '#ffc94d'}
                  strokeWidth="5"
                  strokeDasharray={2 * Math.PI * 20}
                  strokeDashoffset={(1 - (clock.reading ? clock.reading / puzzle.readingMs : answerRatio)) * 2 * Math.PI * 20}
                  strokeLinecap="round"
                />
              </svg>
              <span className="kb-ring-timer__sec">{clock.reading ? readSec : answerSec}</span>
            </div>
            <input
              ref={input}
              aria-label="Your answer"
              placeholder={clock.reading ? 'Get ready…' : 'Type your answer'}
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
            <button className="kb-btn kb-btn-lava" aria-label="Send" disabled={!answering}>
              LOCK IN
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
            <div className="kb-used text-[#fff4e0]">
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
