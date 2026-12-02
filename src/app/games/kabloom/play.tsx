'use client'

/**
 * Kabloom player: a 7-round climb up the volcano. Each round shows its prompt for the edition's reading clock, then
 * gives the answer clock to name an accepted answer. Rejected answers can be retried while the clock runs, each
 * answer can be used once in a climb, and a close misspelling comes back as a suggestion to send again. Matches
 * kabloom.io's full-bleed plum/sea stage, parchment pixel speech bubble, Jersey display type, and island volcano art.
 */

import { useEffect, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey } from '@/lib/daily/saved-run'
import { logResult } from '@/lib/results'
import { judgeKabloom, kabloomClock, KABLOOM_ROUNDS, type KabloomPuzzle, type KabloomRun } from '@/lib/kabloom'
import './kabloom.css'

const LEDGES: ReadonlyArray<{ x: number; y: number; w: number }> = [
  { x: 266, y: 158, w: 28 },
  { x: 332, y: 148, w: 28 },
  { x: 286, y: 138, w: 28 },
  { x: 342, y: 128, w: 26 },
  { x: 294, y: 118, w: 26 },
  { x: 336, y: 108, w: 24 },
  { x: 308, y: 96, w: 24 },
]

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
  const climberPos = cleared > 0 ? LEDGES[cleared - 1]! : { x: 244, y: 170, w: 24 }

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
        <div className="kb-col">
          <div className="kb-bubble">
            <div className="kb-bubble__head">
              <p className="kb-label">
                {run.start === null ? 'THE VOLCANO · NEW GAME' : `QUESTION ${round + 1} OF ${KABLOOM_ROUNDS}`}
              </p>
              {run.start !== null && (
                <span className="kb-ticks" aria-hidden="true">
                  <svg width="10" height="12" viewBox="0 0 10 12" shapeRendering="crispEdges">
                    <rect x="1" y="1" width="2" height="10" fill="#2b1b3d" />
                    <rect x="3" y="1" width="6" height="5" fill="#3f9e56" />
                  </svg>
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
        </div>
      )}

      {run.over && (
        <div className="kb-col">
          <div className="kb-end-hero">
            <p className="kb-end-eyebrow">
              VOLCANO #{puzzle.editionId} · {puzzle.category}
            </p>
            <div className="kb-end-score">
              <span className="kb-end-score__num">{cleared}</span>
              <span className="kb-end-score__den">/{KABLOOM_ROUNDS}</span>
            </div>
            <h2 className="kb-end-title kabloom-erupt">{cleared === KABLOOM_ROUNDS ? 'Summit!' : 'Kabloom!'}</h2>
            <p className="sr-only" data-testid="kabloom-result">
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

      <div className={`kb-scene${mood.quake >= 2 ? ` kb-stage--quake-${mood.quake}` : ''}`}>
        <svg
          viewBox="0 0 640 220"
          preserveAspectRatio="xMidYMax slice"
          className="kb-volcano-svg"
          shapeRendering="crispEdges"
          role="img"
          aria-label={`${cleared} of ${KABLOOM_ROUNDS} rounds climbed`}
        >
          {/* Starfield */}
          <g fill="#fff4e0">
            <rect x="34" y="18" width="2" height="2" opacity="0.6" />
            <rect x="88" y="34" width="2" height="2" opacity="0.7" />
            <rect x="142" y="14" width="3" height="3" opacity="0.8" />
            <rect x="196" y="28" width="2" height="2" opacity="0.55" />
            <rect x="236" y="12" width="2" height="2" opacity="0.8" />
            <rect x="278" y="22" width="2" height="2" opacity="0.65" />
            <rect x="322" y="10" width="2" height="2" opacity="0.9" />
            <rect x="366" y="18" width="2" height="2" opacity="0.7" />
            <rect x="412" y="12" width="2" height="2" opacity="0.85" />
            <rect x="454" y="26" width="2" height="2" opacity="0.6" />
            <rect x="518" y="16" width="3" height="3" opacity="0.75" />
            <rect x="582" y="32" width="2" height="2" opacity="0.65" />
          </g>

          {/* Crescent moon on start, rising sun during climb */}
          {run.start === null && !run.over ? (
            <path d="M236 42a11 11 0 1 0 11 13 8.5 8.5 0 1 1-11-13z" fill="#ffe699" />
          ) : (
            <g>
              <circle cx="430" cy="112" r="18" fill="#ffe699" opacity="0.24" />
              <circle cx="430" cy="112" r="12" fill="#fff0b3" />
            </g>
          )}

          {/* Pixel clouds */}
          <g fill={run.start === null ? '#4a3260' : '#f4b488'} opacity={run.start === null ? 0.8 : 0.9}>
            <rect x="160" y="56" width="32" height="4" />
            <rect x="168" y="52" width="16" height="4" />
            <rect x="404" y="64" width="36" height="4" />
            <rect x="414" y="60" width="18" height="4" />
            <rect x="218" y="84" width="24" height="4" />
            <rect x="448" y="90" width="28" height="4" />
          </g>

          {/* Sleeping Zzz or smoke puffs */}
          {run.start === null && !run.over ? (
            <g fill="#fff4e0" fontFamily="monospace" fontSize="11" fontWeight="bold">
              <text x="348" y="42">Z</text>
              <text x="360" y="30" fontSize="9">
                z
              </text>
            </g>
          ) : (
            !run.over && (
              <g fill="#cbb8cf" opacity="0.8">
                <rect x="316" y="34" width="8" height="5" />
                <rect x="322" y="24" width="10" height="5" />
                <rect x="314" y="14" width="6" height="4" />
              </g>
            )
          )}

          {/* Eruption */}
          {run.over && cleared < KABLOOM_ROUNDS && (
            <g className="kabloom-erupt" fill="#ff7a2f">
              <rect x="300" y="24" width="16" height="16" />
              <rect x="314" y="14" width="16" height="16" fill="#ffc94d" />
              <rect x="326" y="26" width="14" height="14" />
              <rect x="292" y="34" width="8" height="8" fill="#ffc94d" />
              <rect x="342" y="32" width="8" height="8" fill="#ffc94d" />
            </g>
          )}

          {/* Volcano cone with stepped rocky & snowy left ridge */}
          <path d="M226 172 288 48h64l62 124Z" fill="#6b5566" stroke="#1e1428" strokeWidth="3" strokeLinejoin="round" />
          {/* Snowy/icy left slope & ski-lift */}
          <path d="M228 170 274 82l14 14-12 20 8 18-16 36Z" fill="#dce6f2" />
          <path d="M236 170 274 96l8 12-10 22 6 14-14 26Z" fill="#b7cae0" />
          <line x1="252" y1="158" x2="288" y2="90" stroke="#2b1b3d" strokeWidth="1.5" />
          <rect x="266" y="114" width="8" height="7" fill="#a53024" stroke="#1e1428" strokeWidth="1" />
          {/* Grassy lower slopes */}
          <path d="M238 172 268 126l26 10 26-8 26 12 28-14 38 46Z" fill="#4f8e56" />

          {/* Glowing lava rivers down both slopes */}
          <path d="M292 50h10l-8 24 6 20-10 34-8 42h-8l8-44 10-32-6-20Z" fill="#ff7a2f" />
          <path d="M338 50h10l6 24-8 20 10 34 8 42h-8l-8-44-10-32 8-20Z" fill="#ff7a2f" />
          <path d="M295 50h4l-6 22 4 20-9 30h-4l8-30-4-20Z" fill="#ffc94d" />
          <path d="M341 50h4l4 22-6 20 9 30h-4l-8-30 6-20Z" fill="#ffc94d" />

          {/* Volcano face */}
          <rect x="301" y="70" width="6" height="3" fill="#e58a8a" opacity="0.7" />
          <rect x="333" y="70" width="6" height="3" fill="#e58a8a" opacity="0.7" />
          {run.start === null && !run.over ? (
            <g fill="#1e1428">
              <rect x="306" y="62" width="8" height="2.5" />
              <rect x="326" y="62" width="8" height="2.5" />
              <rect x="317" y="72" width="6" height="2.5" />
            </g>
          ) : mood.sky === 'angry' ? (
            <g fill="#1e1428">
              <rect x="307" y="60" width="7" height="4.5" />
              <rect x="326" y="60" width="7" height="4.5" />
              <rect x="314" y="72" width="12" height="4.5" />
            </g>
          ) : (
            <g fill="#1e1428">
              <rect x="308" y="61" width="6" height="3.5" />
              <rect x="326" y="61" width="6" height="3.5" />
              <rect x="316" y="72" width="8" height="2.5" />
            </g>
          )}

          {/* Dotted zig-zag trail & wooden plank ledges */}
          <polyline
            points={LEDGES.map((l) => `${l.x + l.w / 2},${l.y}`).join(' ')}
            fill="none"
            stroke="#faedc1"
            strokeWidth="1.5"
            strokeDasharray="2 3"
            opacity="0.75"
          />
          {LEDGES.map((l, i) => (
            <g key={i}>
              <rect
                x={l.x}
                y={l.y}
                width={l.w}
                height="4"
                fill={i < cleared ? '#ff7a2f' : '#c88e50'}
                stroke="#1e1428"
                strokeWidth="1.2"
              />
            </g>
          ))}
          {cleared === KABLOOM_ROUNDS && (
            <path d="M320 48V28l14 5-14 5" fill="#ffc94d" stroke="#fff4e0" strokeWidth="1.5" />
          )}

          {/* Pixel climber */}
          <g
            className="kabloom-climber"
            style={{ transform: `translate(${climberPos.x + climberPos.w / 2 - 4}px, ${climberPos.y - 12}px)` }}
          >
            <rect x="1" y="0" width="6" height="5" fill="#fff4e0" stroke="#1e1428" strokeWidth="1" />
            <rect x="0" y="5" width="8" height="6" fill="#ff7a2f" stroke="#1e1428" strokeWidth="1" />
          </g>

          {/* Wide green island shore, sandy beach & deep sea */}
          <path d="M80 192 L100 168 H540 L560 192 Z" fill="#469652" />
          <path d="M97 172 L100 168 H540 L543 172 Z" fill="#63b568" />
          <path d="M72 198 L80 192 H560 L568 198 Z" fill="#e6cf98" />
          <rect x="0" y="198" width="640" height="22" fill="#233a57" />
          {/* Sea wave highlights & sun reflection */}
          <g fill="#4d79a3">
            <rect x="42" y="204" width="14" height="2" />
            <rect x="164" y="210" width="18" height="2" />
            <rect x="308" y="206" width="16" height="2" />
            <rect x="486" y="205" width="14" height="2" />
            <rect x="572" y="212" width="18" height="2" />
          </g>
          {run.start !== null && (
            <g fill="#f4b488" opacity="0.75">
              <rect x="424" y="202" width="12" height="2" />
              <rect x="426" y="207" width="8" height="2" />
              <rect x="428" y="212" width="4" height="2" />
            </g>
          )}

          {/* Left windmill */}
          <g>
            <rect x="136" y="152" width="12" height="22" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
            <path d="M135 152l7-7 7 7z" fill="#b9341a" stroke="#1e1428" strokeWidth="1.2" />
            <line x1="132" y1="145" x2="152" y2="165" stroke="#fff4e0" strokeWidth="2" />
            <line x1="152" y1="145" x2="132" y2="165" stroke="#fff4e0" strokeWidth="2" />
          </g>

          {/* Left village cottages & trees */}
          <rect x="108" y="162" width="8" height="12" fill="#2d6e3a" />
          <rect x="166" y="164" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M164 164l11-9 11 9z" fill="#c44536" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="173" y="172" width="4" height="8" fill="#6e472b" />
          <rect x="196" y="166" width="16" height="14" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M194 166l10-8 10 8z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="202" y="173" width="4" height="7" fill="#ffc94d" />
          <rect x="224" y="164" width="16" height="15" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M222 164l10-8 10 8z" fill="#d99b52" stroke="#1e1428" strokeWidth="1.5" />

          {/* Market stalls & bunting */}
          <rect x="292" y="172" width="22" height="10" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="291" y="169" width="24" height="4" fill="#b9341a" stroke="#1e1428" strokeWidth="1" />
          <rect x="330" y="172" width="20" height="10" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="329" y="169" width="22" height="4" fill="#3a86a8" stroke="#1e1428" strokeWidth="1" />

          {/* Right village cottages & trees */}
          <rect x="394" y="166" width="16" height="14" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M392 166l10-8 10 8z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="400" y="173" width="4" height="7" fill="#ffc94d" />
          <rect x="424" y="164" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M422 164l11-9 11 9z" fill="#c44536" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="431" y="172" width="4" height="8" fill="#6e472b" />
          <rect x="462" y="166" width="16" height="14" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M460 166l10-8 10 8z" fill="#d99b52" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="498" y="162" width="8" height="12" fill="#2d6e3a" />

          {/* Sailboats on the outer sea */}
          <g>
            <path d="M44 194h16l-3 5H47z" fill="#8c5a2b" />
            <path d="M52 182v12h9z" fill="#fff4e0" />
            <path d="M568 194h16l-3 5h-10z" fill="#8c5a2b" />
            <path d="M576 181v13h-9z" fill="#fff4e0" />
          </g>
        </svg>

        {run.start === null && !run.over && (
          <div className="kb-banners">
            <span className="kb-banner-red">EVERY ANSWER ONLY ONCE</span>
            <span className="kb-banner-gold">
              <svg width="14" height="14" viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
                <rect x="2" y="3" width="10" height="9" fill="#fff4e0" stroke="#2b1b3d" strokeWidth="1.5" />
                <rect x="2" y="3" width="10" height="3" fill="#943513" />
              </svg>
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

      <div className="kb-col">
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

        {/* The verdict sits right above the answer field in a parchment pixel card. */}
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
                <svg
                  width="50"
                  height="50"
                  viewBox="0 0 50 50"
                  className="absolute inset-0 -rotate-90"
                  aria-hidden="true"
                >
                  <circle cx="25" cy="25" r="20" fill="#2b1b3d" stroke="#1e1428" strokeWidth="6" />
                  <circle
                    cx="25"
                    cy="25"
                    r="20"
                    fill="none"
                    stroke={!clock.reading && clock.left <= 5000 ? '#ff7a2f' : '#ffc94d'}
                    strokeWidth="5"
                    strokeDasharray={2 * Math.PI * 20}
                    strokeDashoffset={
                      (1 - (clock.reading ? clock.reading / puzzle.readingMs : answerRatio)) * 2 * Math.PI * 20
                    }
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

        {(run.over || cleared > 0) && (
          <div className="kb-card">
            <p className="kb-label">THE CLIMB</p>
            <ol className="kb-list">
              {puzzle.rounds.slice(0, run.over ? KABLOOM_ROUNDS : cleared).map((r, i) => (
                <li key={i} className="kb-list__item">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-[#5a4a5e]">
                      {i + 1}. {r.prompt}
                    </span>
                    <strong className="text-[#943513]">{run.moves[i] ? label(run.moves[i].id) : '—'}</strong>
                  </div>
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
