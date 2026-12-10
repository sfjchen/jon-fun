'use client'

/**
 * Kabloom player: a 7 or 8 round climb up the volcano. Each round shows its prompt for the reading clock, then
 * gives the answer clock to name an accepted answer. Rejected answers can be retried while the clock runs, each
 * answer can be used once in a climb, and a close misspelling comes back as a suggestion to send again. On a metres
 * day a missed round earns 0 m, the climb goes on and faster answers climb higher. Matches
 * kabloom.io's full-bleed plum/sea stage, parchment pixel speech bubble, Jersey display type, and island volcano art.
 */

import { useEffect, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey } from '@/lib/daily/saved-run'
import { useMute } from '@/lib/clone-mute'
import { kabloomMute, kabloomSfx } from '@/lib/kabloom-sound'
import { logResult } from '@/lib/results'
import {
  judgeKabloom,
  KABLOOM_SUMMIT_METRES,
  kabloomClock,
  kabloomHeight,
  kabloomMetres,
  kabloomResult,
  kabloomZone,
  missKabloom,
  type KabloomPuzzle,
  type KabloomRun,
} from '@/lib/kabloom'
import { KabloomScene } from './KabloomScene'
import './kabloom.css'

/** The volcano's line for a missed round on a metres day, the same for an expired clock and Give up. */
const MISSED = "Time's up. You climb nothing here. On to the next one."

/**
 * Reads a stored run, or a fresh one when none is stored or it does not have the run's shape. Only a metres day
 * has missed rounds.
 */
function restore(key: string, metres: boolean): KabloomRun {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<KabloomRun> | null
    if (
      Array.isArray(v?.moves) &&
      v.moves.every((m) => (typeof m?.id === 'string' || (metres && m?.id === null)) && Number.isInteger(m.ms)) &&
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
  if (run.over) {
    const { score, stats } = kabloomResult(puzzle, run.moves)
    logResult('kabloom', score, stats.n, day, {
      ...stats,
      moves: run.moves,
      sourceDate: puzzle.date,
      puzzleId: String(puzzle.editionId),
    })
  }
  try {
    localStorage.setItem(key, JSON.stringify(run))
    return true
  } catch {
    return false
  }
}

/** Derives kabloom.io's sky mood and volcano quake level from round index and remaining time. `won` ends it golden. */
function stageMood(
  over: boolean,
  won: boolean,
  round: number,
  started: boolean,
  leftMs: number,
  totalMs: number,
): { sky: 'night' | 'sunset' | 'angry' | 'golden' | 'lava'; quake: 0 | 1 | 2 | 3 } {
  if (over) return won ? { sky: 'golden', quake: 0 } : { sky: 'lava', quake: 0 }
  if (!started) return { sky: 'night', quake: 0 }
  const ratio = leftMs / Math.max(1, totalMs)
  const timeLvl = ratio > 0.66 ? 0 : ratio > 0.33 ? 1 : leftMs > 5000 ? 2 : 3
  const stepLvl = round < 2 ? 0 : round < 4 ? 1 : 2
  const mood = Math.max(timeLvl, stepLvl)
  const quake = Math.max(0, Math.min(3, Math.max(timeLvl, stepLvl - 1))) as 0 | 1 | 2 | 3
  return { sky: mood >= 2 ? 'angry' : 'sunset', quake }
}

/**
 * Renders the climb for a day's edition, from the start screen through the end card.
 */
export default function KabloomPlay({ puzzle, dailyDay }: { puzzle: KabloomPuzzle; dailyDay: string }) {
  const key = runKey('kabloom', dailyDay, dailyDay)
  const [run, setRun] = useState(() => restore(key, !!puzzle.metres))
  const [now, setNow] = useState(() => Date.now())
  const [draft, setDraft] = useState('')
  const [note, setNote] = useState('')
  const [hint, setHint] = useState<{ text: string; label: string } | null>(null)
  const [shakeCount, setShakeCount] = useState(0)
  const [helpOpen, setHelpOpen] = useState(false)
  const muted = !useMute(kabloomMute)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [showUsed, setShowUsed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const spent = useRef(0)
  const prev = useRef({ over: run.over, n: run.moves.length, cleared: run.moves.filter((m) => m.id !== null).length })
  const round = run.moves.length
  const rounds = puzzle.rounds.length
  const clock = run.start === null ? null : kabloomClock(puzzle, run.start, now)
  const answering = !run.over && !!clock && clock.reading === 0 && clock.left > 0
  const cleared = run.moves.filter((m) => m.id !== null).length
  const metres = !!puzzle.metres
  const height = metres ? kabloomHeight(puzzle, run.moves) : null
  const zone = kabloomZone(height?.total ?? 0)
  const label = (id: string) => puzzle.answers.find((a) => a.id === id)?.label ?? id

  /** Shows and stores the run. */
  function save(next: KabloomRun) {
    setRun(next)
    if (!persist(key, next, dailyDay, puzzle)) setNote('Progress is available only in this tab.')
  }

  // The clock ticks on wall time while a round is open and ends the round when the answer clock runs out.
  useEffect(() => {
    const start = run.start
    if (start === null || run.over) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (kabloomClock(puzzle, start, t).left > 0) return
      const next = missKabloom(puzzle, run, puzzle.answerMs)
      setRun(next)
      setHint(null)
      setDraft('')
      spent.current = 0
      setNote(next.over ? 'Time ran out.' : MISSED)
      persist(key, next, dailyDay, puzzle)
    }, 100)
    return () => clearInterval(id)
  }, [run, puzzle, key, dailyDay])

  useEffect(() => {
    if (answering) input.current?.focus()
  }, [answering, round])

  // Like kabloom.io, every button press clicks, and a cleared round survives, the summit chimes, and a lost climb erupts.
  // A metres day never erupts: a missed round buzzes and any end short of the summit only survives.
  useEffect(() => {
    const click = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest('button:not(:disabled), a.btn, a.tile, .pill, [data-click]'))
        kabloomSfx('click')
    }
    document.addEventListener('pointerdown', click, { capture: true })
    return () => document.removeEventListener('pointerdown', click, { capture: true })
  }, [])
  useEffect(() => {
    const p = prev.current
    prev.current = { over: run.over, n: round, cleared }
    if (run.over && !p.over && cleared === rounds) return kabloomSfx('summit')
    if (run.over && !p.over && !metres) {
      kabloomSfx('kaboom')
      const id = setTimeout(() => kabloomSfx('laugh'), 500)
      return () => clearTimeout(id)
    }
    if (round > p.n) kabloomSfx(run.over || cleared > p.cleared ? 'survive' : 'nope')
  }, [run.over, round, cleared, rounds, metres])

  // The last 5 seconds of the answer clock tick once a second.
  const tickSec = answering && clock && clock.left <= 5000 ? Math.ceil(clock.left / 1000) : 0
  useEffect(() => {
    if (tickSec) kabloomSfx('tick')
  }, [tickSec])

  /** Judges an answer for the open round: clears it, or explains why not and leaves the clock running. */
  function send(text: string, confirm: boolean) {
    if (!answering || run.start === null || !text.trim()) return
    const v = judgeKabloom(
      puzzle,
      round,
      run.moves.flatMap((m) => m.id ?? []),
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
      if (v.kind !== 'spent') kabloomSfx('nope')
      else {
        kabloomSfx('stamp')
        if (++spent.current >= 2) kabloomSfx('laugh')
      }
      return setNote(v.kind === 'spent' ? `${label(v.id)} is already used.` : 'Not this one. Try again.')
    }
    const t = Date.now()
    const moves = [...run.moves, { id: v.id, ms: Math.min(puzzle.answerMs, t - run.start - puzzle.readingMs) }]
    const summit = moves.length === rounds
    spent.current = 0
    setDraft('')
    setNow(t)
    setNote(`${label(v.id)} clears round ${moves.length}.`)
    // As on kabloom.io, the next clock starts only when the player taps Next question.
    save({ moves, start: null, over: summit })
  }

  /** Names a round's answer in the climb list. Only giving up on the last round reads as not knowing, as on kabloom.io. */
  function said(i: number): string {
    const m = run.moves[i]
    if (!m) return '—'
    if (m.id !== null) return label(m.id)
    return i === rounds - 1 && m.ms < puzzle.answerMs ? "You didn't know" : 'Time ran out'
  }

  // kabloom.io offers Give up once 6 seconds of the answer clock have run.
  const canGiveUp = answering && !!clock && puzzle.answerMs - clock.left >= 6000

  const mood = stageMood(
    run.over,
    metres || cleared === rounds,
    round,
    run.start !== null || round > 0,
    clock?.left ?? puzzle.answerMs,
    puzzle.answerMs,
  )
  const shareGrid = height
    ? height.marks.join('')
    : '🟩'.repeat(cleared) + (cleared < rounds ? '💥' + '⬜'.repeat(rounds - cleared - 1) : '🌋')
  const crown = !!height && height.total >= KABLOOM_SUMMIT_METRES
  const share = height
    ? `Kabloom #${puzzle.editionId} 🌋 ${height.total} m${crown ? ' 👑' : ''}\n${shareGrid}\n${crown ? 'Dark Crown reached · ' : ''}sfjc.dev/games/kabloom`
    : `Kabloom · ${puzzle.date}\n${shareGrid}\n${cleared}/${rounds} · sfjc.dev/games/kabloom`
  // Between a clear and Next question the cleared question stays up, as on kabloom.io.
  const waiting = run.start === null && round > 0 && !run.over
  const missed = waiting && run.moves.at(-1)!.id === null
  const prompt = puzzle.rounds[waiting ? round - 1 : round]
  const readSec = clock?.reading ? Math.ceil(clock.reading / 1000) : 0
  const answerSec = clock ? Math.ceil(clock.left / 1000) : Math.round(puzzle.answerMs / 1000)
  const worth = metres && clock ? Math.round(kabloomMetres(puzzle, round, puzzle.answerMs - clock.left)) : 0
  const answerRatio = clock ? Math.max(0, Math.min(1, clock.left / puzzle.answerMs)) : 1

  return (
    <section className={`kb-board kb-board--${mood.sky}`} data-testid="kabloom-play">
      <div className="kb-sky-top">
        <div className="kb-topbar">
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play Kabloom"
            className="kb-sign-btn"
          >
            <svg width="20" height="16" viewBox="0 0 20 16" shapeRendering="crispEdges" aria-hidden="true">
              <rect x="2" y="2" width="16" height="3" fill="#1e1428" />
              <rect x="2" y="7" width="16" height="3" fill="#1e1428" />
              <rect x="2" y="12" width="16" height="3" fill="#1e1428" />
            </svg>
          </button>
          <h1 className="kb-logo">Kabloom</h1>
          <button
            type="button"
            onClick={() => kabloomMute.set(muted)}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            aria-pressed={muted}
            className="kb-sign-btn"
          >
            <svg width="20" height="18" viewBox="0 0 20 18" shapeRendering="crispEdges" aria-hidden="true">
              <path d="M3 6h4l5-4v14l-5-4H3z" fill="#1e1428" />
              {muted ? (
                <path d="M14 6l4 6M18 6l-4 6" stroke="#1e1428" strokeWidth="2.2" />
              ) : (
                <path d="M14 5c2 2 2 6 0 8M16.5 3c3 3.5 3 8.5 0 12" fill="none" stroke="#1e1428" strokeWidth="2" />
              )}
            </svg>
          </button>
        </div>

        {!run.over && (
          <div className="kb-col">
            <div className="kb-bubble-wrap">
              <div className="kb-bubble">
                <div className="kb-bubble__head">
                  <p className="kb-label">
                    {run.start === null && !waiting
                      ? 'THE VOLCANO · NEW GAME'
                      : waiting
                        ? `QUESTION ${round} · ${missed ? '0 M' : 'RIGHT'}${height && !missed ? ` · ${height.total} M` : ''}`
                        : `QUESTION ${round + 1} OF ${rounds}${metres ? ` · +${worth} M` : ''}`}
                  </p>
                  {(run.start !== null || waiting) && (
                    <span className="kb-flags" aria-hidden="true">
                      {puzzle.rounds.map((_, i) => {
                        const done = i < round
                        const bad = done && run.moves[i]!.id === null
                        const active = !waiting && i === round
                        return (
                          <svg
                            key={i}
                            className={`kb-flag ${bad ? 'kb-flag--bad' : done ? 'kb-flag--done' : active ? 'kb-flag--now' : ''}`}
                            viewBox="0 0 5 9"
                            shapeRendering="crispEdges"
                          >
                            <rect x="0" y="0" width="1" height="9" fill="#bfa675" className="kb-flag__pole" />
                            {(done || active) && <path d="M1 0h4v2.5h-2.5v1h-1.5z" className="kb-flag__cloth" />}
                          </svg>
                        )
                      })}
                    </span>
                  )}
                </div>
                {run.start === null && !waiting ? (
                  <p className="kb-prompt">
                    {puzzle.intro ??
                      `Zzz... ${rounds === 8 ? 'Eight' : 'Seven'} questions. Run out of time and... KABOOM.`}
                  </p>
                ) : missed ? (
                  <p className="kb-prompt">{MISSED}</p>
                ) : (
                  !waiting && prompt && <h2 className="kb-prompt">{prompt.prompt}</h2>
                )}
              </div>
            </div>
          </div>
        )}

        {run.over && (
          <div className="kb-col">
            <div className="kb-end-hero">
              <p className="kb-end-eyebrow">
                VOLCANO #{puzzle.editionId} · {puzzle.category}
              </p>
              <div className="kb-end-score">
                <span className="kb-end-score__num">{height ? height.total : cleared}</span>
                <span className="kb-end-score__den">{height ? 'm' : `/${rounds}`}</span>
              </div>
              {height ? (
                <>
                  <p className="kb-end-zone" style={{ color: zone.color }}>
                    {crown ? 'Dark Crown reached' : zone.name}
                  </p>
                  <h2 className={`kb-end-title ${crown ? 'kb-end-title--crown' : ''}`}>
                    {crown ? 'Every answer right, every one inside its 2 seconds.' : `You climbed ${height.total} m.`}
                  </h2>
                  <p className="kb-end-how" data-testid="kabloom-result">
                    {cleared} of {rounds} right
                  </p>
                </>
              ) : (
                <>
                  <h2 className="kb-end-title kabloom-erupt">{cleared === rounds ? 'Summit!' : 'Kabloom!'}</h2>
                  <p className="sr-only" data-testid="kabloom-result">
                    {cleared}/{rounds} cleared
                  </p>
                </>
              )}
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
                className={`kb-share-box ${copiedFlash ? 'kb-share-box--copied' : ''}`}
              >
                <p className="text-xl tracking-widest">{shareGrid}</p>
                <p className="mt-1 text-xs font-semibold text-[#ffc94d]">
                  {copiedFlash ? 'Copied!' : 'Tap to copy results'}
                </p>
              </button>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  className="kb-btn kb-btn-bottle kb-btn-small"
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
              <p className="text-xs text-[#e8dcea]">
                <SavedNote />
              </p>
            </div>
          </div>
        )}
      </div>

      <KabloomScene
        started={run.start !== null}
        waiting={waiting}
        over={run.over}
        cleared={cleared}
        rounds={rounds}
        metres={metres}
        mood={mood}
        readSec={readSec}
        category={puzzle.category}
      />

      <div className="kb-col">
        {run.start === null && !run.over && round === 0 && (
          <button
            className="kb-wake-btn"
            aria-label="Start the climb"
            data-hotkey="Enter Space"
            onClick={() => save({ moves: [], start: Date.now(), over: false })}
          >
            {metres ? 'START THE CLIMB' : 'WAKE THE VOLCANO'}
          </button>
        )}

        {/* The verdict sits right above the answer field in a parchment pixel card; cleared status stays sr-only. */}
        <div className="kb-dock">
          <p
            role="status"
            className={
              note ? (waiting ? 'sr-only' : run.over ? 'kb-status' : 'kb-status kb-status--toast') : 'kb-status'
            }
          >
            {note}
          </p>

          {!run.over && (waiting || answering) && (round > 0 || canGiveUp || waiting) && (
            <div className={`kb-stack-top ${answering ? 'kb-stack-top--answering' : ''}`}>
              <div>
                {round > 0 && (
                  <button
                    type="button"
                    className="kb-used-tab"
                    aria-expanded={showUsed}
                    onClick={() => setShowUsed((s) => !s)}
                  >
                    Your answers {showUsed ? '▼' : '▲'}
                  </button>
                )}
              </div>
              <div>
                {waiting && (
                  <span className="kb-pennant-green" aria-label={height ? `${height.total} metres` : 'Still standing'}>
                    {missed ? '' : '✓ '}
                    {height ? `${height.total} M` : 'STILL STANDING'}
                  </span>
                )}
                {canGiveUp && (
                  <button
                    type="button"
                    className="kb-pennant-giveup"
                    onClick={() => {
                      const next = missKabloom(puzzle, run, puzzle.answerMs - clock!.left)
                      setHint(null)
                      setDraft('')
                      spent.current = 0
                      setNote(next.over ? 'You gave up.' : MISSED)
                      save(next)
                    }}
                  >
                    Give up
                  </button>
                )}
              </div>
            </div>
          )}

          {showUsed && round > 0 && !run.over && (
            <div className="kb-used">
              {run.moves.map((m, i) => (
                <span key={i} className="kb-used__chip">
                  {m.id === null ? '—' : label(m.id)}
                </span>
              ))}
            </div>
          )}

          {waiting && (
            <button
              className="kb-next-q"
              data-hotkey="Enter Space"
              onClick={() => {
                setShowUsed(false)
                setNote('')
                save({ ...run, start: Date.now() })
              }}
            >
              <span>Next question</span>
              <svg width="17.5" height="20" viewBox="0 0 7 8" shapeRendering="crispEdges" aria-hidden="true">
                <path d="M3 0h1v1h1v1h1v1h1v1H5v4H2V4H0V3h1V2h1V1h1z" fill="currentColor" />
              </svg>
            </button>
          )}
        </div>

        {answering && clock && prompt && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              send(draft, hint?.text === draft.trim())
            }}
          >
            <div key={shakeCount} className={`kb-input-row items-center ${shakeCount > 0 ? 'kb-shake' : ''}`}>
              <div role="timer" aria-label="Seconds left to answer" className="kb-crater-timer">
                <svg width="52" height="52" viewBox="0 0 26 26" shapeRendering="crispEdges" aria-hidden="true">
                  <circle cx="13" cy="13" r="12" fill="#3a2850" stroke="#1e1428" strokeWidth="2" />
                  <circle cx="13" cy="13" r="9.5" fill="#594455" stroke="#1e1428" strokeWidth="1.5" />
                  <circle
                    cx="13"
                    cy="13"
                    r="8"
                    fill="none"
                    stroke={clock.left <= 5000 ? '#ff7a2f' : '#ffc94d'}
                    strokeWidth="2.5"
                    strokeDasharray={2 * Math.PI * 8}
                    strokeDashoffset={(1 - answerRatio) * 2 * Math.PI * 8}
                    transform="rotate(-90 13 13)"
                  />
                  <circle cx="13" cy="13" r="6" fill={clock.left <= 5000 ? '#d93a22' : '#ff7a2f'} />
                </svg>
                <span className="kb-crater-timer__sec">{answerSec}</span>
              </div>
              <input
                ref={input}
                aria-label="Your answer"
                placeholder="Type your answer"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                maxLength={80}
                className="kb-input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return
                  setDraft('')
                  setHint(null)
                }}
              />
              <button className="kb-btn kb-btn-lava" aria-label="Send">
                LOCK IN
              </button>
            </div>
            {hint && (
              <div>
                <button type="button" className="kb-btn kb-btn-sun kb-btn-small" onClick={() => send(hint.label, true)}>
                  {hint.label}?
                </button>
              </div>
            )}
          </form>
        )}

        {(run.over || round > 0) && (
          <div className="kb-card">
            <p className="kb-label">THE CLIMB</p>
            <ol className="kb-list">
              {puzzle.rounds.slice(0, run.over ? rounds : round).map((r, i) => (
                <li key={i} className="kb-list__item">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-[#5a4a5e]">
                      {i + 1}. {r.prompt}
                    </span>
                    <strong className="text-[#943513]">{said(i)}</strong>
                  </div>
                  {height && run.moves[i] && (
                    <p className="kb-list__metres">
                      +{height.each[i]} m
                      {height.each[i]! > 0 &&
                        ` · ${kabloomZone(height.each.slice(0, i + 1).reduce((t, m) => t + m, 0)).name}`}
                    </p>
                  )}
                  {run.over && (
                    <details className="mt-1 text-xs text-[#5a4a5e]">
                      <summary className="cursor-pointer py-1 font-semibold">
                        {r.accepted.length} accepted answers
                      </summary>
                      <p className="max-h-48 overflow-y-auto pt-1">{r.accepted.map(label).join(' · ')}</p>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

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
              <h2 className="kb-label" style={{ fontSize: '1.5rem' }}>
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
            <p className="text-sm font-semibold">
              {metres
                ? `${rounds} questions. Never the same answer twice. The faster you answer, the higher you climb.`
                : `Climb all ${rounds} rounds of the volcano without reusing an answer.`}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-[#5a4a5e]">
              <li>Each round gives a short reading window followed by a 25-second answer clock.</li>
              <li>You may retry rejected guesses while the clock runs.</li>
              {metres && <li>A missed question earns 0 m, and the climb goes on to the next one.</li>}
              <li>Once an answer clears a round, it cannot be used again on a later round.</li>
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
