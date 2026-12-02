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
  const [muted, setMuted] = useState(false)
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
          onClick={() => setMuted((m) => !m)}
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
          viewBox="0 0 280 165"
          className="kb-volcano-svg"
          style={{ width: '100%', height: 'auto', maxWidth: '34rem' }}
          shapeRendering="crispEdges"
          role="img"
          aria-label={`${cleared} of ${KABLOOM_ROUNDS} rounds climbed`}
        >
          {/* Night sky stars */}
          <g fill="#fff4e0">
            <rect x="18" y="14" width="2" height="2" opacity="0.8" />
            <rect x="44" y="26" width="2" height="2" opacity="0.55" />
            <rect x="76" y="10" width="2" height="2" opacity="0.65" />
            <rect x="122" y="8" width="2" height="2" opacity="0.9" />
            <rect x="168" y="16" width="2" height="2" opacity="0.7" />
            <rect x="208" y="10" width="2" height="2" opacity="0.85" />
            <rect x="242" y="24" width="2" height="2" opacity="0.6" />
            <rect x="262" y="42" width="2" height="2" opacity="0.75" />
            <rect x="14" y="54" width="2" height="2" opacity="0.5" />
            <rect x="220" y="48" width="2" height="2" opacity="0.7" />
          </g>
          {/* Crescent moon on start, rising sun during climb */}
          {run.start === null && !run.over ? (
            <path d="M52 44a10 10 0 1 0 10 12 8 8 0 1 1-10-12z" fill="#ffe699" />
          ) : (
            <g>
              <circle cx="222" cy="84" r="14" fill="#ffe699" opacity="0.28" />
              <circle cx="222" cy="84" r="10" fill="#fff0b3" />
            </g>
          )}
          {/* Pixel clouds */}
          <g fill={run.start === null ? '#3a2850' : '#f4b488'} opacity={run.start === null ? 0.75 : 0.85}>
            <rect x="34" y="38" width="24" height="4" />
            <rect x="40" y="35" width="12" height="3" />
            <rect x="192" y="46" width="26" height="4" />
            <rect x="198" y="43" width="14" height="3" />
          </g>
          {/* Sleeping Zzz or smoke puffs */}
          {run.start === null && !run.over ? (
            <g fill="#fff4e0" fontFamily="monospace" fontSize="9" fontWeight="bold">
              <text x="162" y="34">Z</text>
              <text x="172" y="24" fontSize="7">z</text>
            </g>
          ) : !run.over && (
            <g fill="#cbb8cf" opacity="0.75">
              <rect x="137" y="28" width="6" height="4" />
              <rect x="141" y="20" width="8" height="4" />
              <rect x="135" y="13" width="5" height="3" />
            </g>
          )}
          {/* Eruption */}
          {run.over && cleared < KABLOOM_ROUNDS && (
            <g className="kabloom-erupt" fill="#ff7a2f">
              <rect x="128" y="22" width="14" height="14" />
              <rect x="138" y="14" width="14" height="14" fill="#ffc94d" />
              <rect x="148" y="24" width="12" height="12" />
            </g>
          )}
          {/* Volcano cone with rocky & grassy slopes */}
          <path d="M74 134 114 44h52l40 90Z" fill="#6b5566" stroke="#1e1428" strokeWidth="3" strokeLinejoin="round" />
          <path d="M76 134 94 94l16 6 24-4 24 8 18-10 28 40Z" fill="#4f8e56" />
          {/* Glowing lava streams down slopes */}
          <path d="M116 46h8l-6 18 4 16-8 24-6 28h-6l6-30 8-22-4-16Z" fill="#ff7a2f" />
          <path d="M156 46h8l4 18-6 16 8 24 6 28h-6l-6-30-8-22 6-16Z" fill="#ff7a2f" />
          <path d="M118 46h4l-5 16 3 16-7 22h-3l6-22-3-16Z" fill="#ffc94d" />
          <path d="M158 46h4l3 16-5 16 7 22h-3l-6-22 5-16Z" fill="#ffc94d" />
          {/* Volcano face: sleeping vs awake/angry with blush */}
          <rect x="122" y="72" width="5" height="3" fill="#e58a8a" opacity="0.7" />
          <rect x="153" y="72" width="5" height="3" fill="#e58a8a" opacity="0.7" />
          {run.start === null && !run.over ? (
            <g fill="#1e1428">
              <rect x="127" y="66" width="7" height="2" />
              <rect x="146" y="66" width="7" height="2" />
              <rect x="137" y="74" width="6" height="2" />
            </g>
          ) : mood.sky === 'angry' ? (
            <g fill="#1e1428">
              <rect x="128" y="64" width="6" height="4" />
              <rect x="146" y="64" width="6" height="4" />
              <rect x="134" y="74" width="12" height="4" />
            </g>
          ) : (
            <g fill="#1e1428">
              <rect x="129" y="65" width="5" height="3" />
              <rect x="146" y="65" width="5" height="3" />
              <rect x="136" y="74" width="8" height="2" />
            </g>
          )}
          {/* Climb ledges */}
          {puzzle.rounds.map((_, i) => (
            <line
              key={i}
              x1={116 - (6 - i) * 5}
              x2={164 + (6 - i) * 5}
              y1={124 - i * 11}
              y2={124 - i * 11}
              stroke={i < cleared ? '#ff7a2f' : '#cbb8cf66'}
              strokeWidth="2.5"
              strokeDasharray={i < cleared ? undefined : '2 3'}
            />
          ))}
          {cleared === KABLOOM_ROUNDS && <path d="M140 44V28l12 4-12 4" fill="#ffc94d" stroke="#fff4e0" strokeWidth="1.2" />}
          <circle
            className="kabloom-climber"
            cx="140"
            cy="0"
            r="4.5"
            fill="#fff4e0"
            stroke="#ff7a2f"
            strokeWidth="2"
            style={{ transform: `translateY(${cleared ? 124 - (cleared - 1) * 11 - 5 : 131}px)` }}
          />
          {/* Green island shore & ocean strip */}
          <rect x="0" y="132" width="280" height="19" fill="#469652" />
          <rect x="0" y="132" width="280" height="3" fill="#63b568" />
          <rect x="0" y="151" width="280" height="3" fill="#e6cf98" />
          <rect x="0" y="154" width="280" height="11" fill="#284b70" />
          <rect x="34" y="158" width="10" height="2" fill="#4d79a3" />
          <rect x="142" y="160" width="14" height="2" fill="#4d79a3" />
          <rect x="228" y="157" width="12" height="2" fill="#4d79a3" />
          {/* Left cottages & trees */}
          <rect x="12" y="130" width="6" height="8" fill="#2d6e3a" />
          <rect x="28" y="128" width="16" height="14" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M26 128l10-8 10 8z" fill="#c44536" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="34" y="135" width="4" height="7" fill="#6e472b" />
          <rect x="58" y="131" width="14" height="12" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M56 131l9-7 9 7z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="63" y="137" width="4" height="6" fill="#ffc94d" />
          {/* Right cottages & trees */}
          <rect x="206" y="130" width="14" height="12" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M204 130l9-7 9 7z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="211" y="136" width="4" height="6" fill="#ffc94d" />
          <rect x="234" y="128" width="18" height="14" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M232 128l11-8 11 8z" fill="#c44536" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="241" y="135" width="4" height="7" fill="#6e472b" />
          <rect x="262" y="130" width="6" height="8" fill="#2d6e3a" />
        </svg>
        {run.start === null && !run.over && (
          <div className="kb-banners">
            <span className="kb-banner-red">EVERY ANSWER ONLY ONCE</span>
            <span className="kb-banner-gold">
              <span className="kb-banner-gold__eyebrow">TODAY&apos;S THEME</span> {puzzle.category}
            </span>
          </div>
        )}
        {clock && readSec > 0 && !run.over && (
          <div className="kb-reading-pill" role="timer">
            Getting to a safe distance... {readSec}
          </div>
        )}
      </div>

      {run.start === null && !run.over && (
        <button
          className="kb-wake-btn"
          aria-label="Start the climb"
          data-hotkey="Enter Space"
          onClick={() => save({ moves: [], start: Date.now(), over: false })}
        >
          WAKE THE VOLCANO
        </button>
      )}

      {/* The verdict sits right above the answer field in a cream pixel card. */}
      <p role="status" className={note ? 'kb-status kb-status--toast' : 'kb-status'}>
        {note}
      </p>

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
          <p className="text-lg font-bold tabular-nums" data-testid="kabloom-result">
            {cleared}/{KABLOOM_ROUNDS} cleared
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
