'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  artifactRunDone,
  artifactScore,
  restoreArtifactRun,
  snapYear,
  type Artifact,
  type Pin,
} from '@/lib/artifact-scoring'
import { logResult, markPracticeIfFuture, isPracticeResult } from '@/lib/results'
import { runKey } from '@/lib/daily/saved-run'
import ArtifactTimeline from './ArtifactTimeline'
import AnthropeumResults from './AnthropeumResults'
import { artifactHintText, hintsRemaining, revealArtifactHint, type ArtifactHints } from '@/lib/artifact-hints'
import MapPicker from '@/components/daily/MapPicker'
import { playSynth, soundOn } from '@/lib/sound'
export type ArtifactDay = { date: string; artifacts: Artifact[] }
const SOUND_KEY = 'anthropeum:sound:v1'
const RUN_NOTES = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98, 1760]

/**
 * Plays the original's score sound: a rising D-major pentatonic run that slows for low scores,
 * then a cadence by score tier (chord with sparkle, A to D, single F#, or a sad descent).
 */
function scoreSound(score: number) {
  playSynth(
    'anthropeum-score',
    (k, t) => {
      const o = Math.min(1, Math.max(0, score / 1e4)),
        s = 3 + Math.round(o * 4),
        c = 2 + Math.round(o * 6)
      const l =
        score >= 6000 ? 1 : score >= 3000 ? 1 + (0.55 * (6000 - score)) / 3000 : 1.8 + (0.8 * (3000 - score)) / 3000
      const u = (e: number) => t + 0.85 * l * (e / 7) ** 1.15
      const n = (at: number, f: number, dur: number, peak: number, to = f) =>
        k.tone(at, f, dur, peak, 'triangle', to / f)
      for (let i = 0; i < s; i++) n(u(i), RUN_NOTES[Math.round((i / (s - 1)) * c)]!, 0.14, 0.05 + 0.04 * (i / s))
      const d = u(s) + (score >= 3000 && score < 6000 ? 0.09 : 0)
      if (score >= 9000) {
        ;[587.33, 739.99, 880, 1174.66].forEach((f, i) => n(d + i * 0.055, f, 0.75, 0.13))
        ;[1760, 2349.32, 2959.96].forEach((f, i) => n(d + 0.2 + i * 0.07, f, 0.45, 0.05))
      } else if (score >= 6000) {
        n(d, 880, 0.3, 0.13)
        n(d + 0.09, 1174.66, 0.6, 0.13)
      } else if (score >= 3000) n(d, 739.99, 0.5, 0.12)
      else {
        n(d, 349.23, 0.22, 0.13)
        n(d + 0.14, 293.66, 0.6, 0.14, 246.94)
      }
    },
    { gain: 0.8 },
  )
}

export default function AnthropeumPlay({ puzzle, dailyDay }: { puzzle: ArtifactDay; dailyDay: string }) {
  const storageKey = runKey('anthropeum', dailyDay, puzzle.date)
  const [run, setRun] = useState(() => {
    try {
      return restoreArtifactRun(JSON.parse(localStorage.getItem(storageKey) ?? 'null'), puzzle.artifacts.length)
    } catch {
      return { guesses: [], round: 0 }
    }
  })
  const { guesses, round } = run
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off'
    } catch {
      return true
    }
  })
  const [started, setStarted] = useState(() => {
    try {
      return localStorage.getItem(`${storageKey}:started`) === '1' || guesses.length > 0
    } catch {
      return false
    }
  })
  const [pin, setPin] = useState<Pin | null>(null),
    [year, setYear] = useState<number | null>(null)
  const [image, setImage] = useState(0),
    [failedImage, setFailedImage] = useState(false),
    [expanded, setExpanded] = useState(false),
    [imageLoaded, setImageLoaded] = useState(false)
  const [hintOpen, setHintOpen] = useState(false),
    [imageZoom, setImageZoom] = useState(1),
    [copied, setCopied] = useState(false)
  const viewer = useRef<HTMLDivElement>(null),
    imageCount = puzzle.artifacts[Math.min(round, puzzle.artifacts.length - 1)]!.images.length
  /*
   * Moves to the next or previous photograph of the current artifact, wrapping around, and resets its load state and zoom.
   */
  const stepImage = useCallback(
    (d: number) => {
      setImage((i) => (i + d + imageCount) % imageCount)
      setFailedImage(false)
      setImageLoaded(false)
      setImageZoom(1)
    },
    [imageCount],
  )
  const hintsKey = `anthropeum:hints:v1:${dailyDay}`
  const [hints, setHints] = useState<ArtifactHints>(() => {
    try {
      return JSON.parse(localStorage.getItem(hintsKey) ?? '{}')
    } catch {
      return {}
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(hintsKey, JSON.stringify(hints))
    } catch {}
  }, [hints, hintsKey])
  useEffect(() => {
    if (!expanded && !hintOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false)
        setHintOpen(false)
      }
      if (expanded && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault()
        stepImage(e.key === 'ArrowRight' ? 1 : -1)
      }
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [expanded, hintOpen, stepImage])
  // Shows the photograph viewer in true fullscreen where the browser allows it, closing the viewer when fullscreen ends.
  // Focus goes to the viewer itself rather than its close button, so no focus ring appears on opening.
  useEffect(() => {
    const el = viewer.current
    if (expanded) el?.focus({ preventScroll: true })
    if (!expanded || !el?.requestFullscreen) return
    const onChange = () => {
      if (!document.fullscreenElement) setExpanded(false)
    }
    el.requestFullscreen()
      .then(() => document.addEventListener('fullscreenchange', onChange))
      .catch(() => {})
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [expanded])
  const done = artifactRunDone(run, puzzle.artifacts.length)
  const artifact = puzzle.artifacts[Math.min(round, puzzle.artifacts.length - 1)]!
  const guess = guesses[round],
    detail = guess && artifactScore(artifact, guess.pin, guess.year)
  const total = guesses.reduce((sum, g) => sum + g.total, 0)
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(run))
    } catch {}
    if (done)
      logResult('anthropeum', total, guesses.length, dailyDay, {
        moves: guesses.map((g) => ({ ...g.pin, year: g.year })),
        solved: true,
        sourceDate: puzzle.date,
        max: 100000,
        scoringVersion: 2,
      })
  }, [run, guesses, done, total, dailyDay, puzzle.date, storageKey])
  /**
   * Shares the score band row through the phone share sheet, or copies it on desktop.
   */
  async function share(placement?: number) {
    // Same bands and order as the original's share text.
    const band = (n: number) => (n >= 9000 ? '🟦' : n >= 6000 ? '🟩' : n >= 3000 ? '🟨' : '🟥')
    const text = [
      `Anthropeum · ${puzzle.date}`,
      guesses.map((g) => band(g.total)).join(''),
      `${total.toLocaleString()}${placement ? ` · Top ${placement}% of original players (est.)` : ''}`,
      'sfjc.dev/games/anthropeum?d=' + dailyDay,
    ].join('\n')
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ text }).catch(() => {})
    await navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => {},
    )
  }
  function begin() {
    markPracticeIfFuture('anthropeum', dailyDay)
    setStarted(true)
    try {
      localStorage.setItem(`${storageKey}:started`, '1')
    } catch {}
  }
  const photo = (
    <>
      {failedImage ? (
        <p className="p-8 text-center text-white">
          Image unavailable. Try another photo.
        </p> /* Museum photographs are served from their original open collection. */
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={artifact.images[image]}
          onLoad={() => setImageLoaded(true)}
          alt={guess ? artifact.title : `Mystery artifact ${round + 1}`}
          onError={() => setFailedImage(true)}
        />
      )}
    </>
  )
  if (!started)
    return (
      <section className="anthro-landing" data-testid="anthropeum-landing">
        <p className="anthro-eyebrow">Ten artifacts · one daily journey</p>
        <h2>Anthropeum</h2>
        <p className="anthro-question">Where in the world, and when, does this human artifact belong?</p>
        <p className="mx-auto max-w-md text-lg">
          Each day, ten objects. Place them in history by guessing where and when they were made.
        </p>
        <p className="anthro-eyebrow mt-10 mb-4">
          {new Date(`${dailyDay}T12:00:00Z`).toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            timeZone: 'UTC',
          })}
        </p>
        <button className="anthro-button" data-hotkey="Enter Space" onClick={begin}>
          Play today’s game
        </button>
        <p className="mt-10 text-sm">Your progress and score save here on sfjc.dev.</p>
        <details className="mt-8 border-t pt-5 text-left">
          <summary className="anthro-eyebrow cursor-pointer py-2">How to play</summary>
          <p className="mt-4">
            Examine the museum object, drop a pin on the map and select a 250-year period. You can zoom, pan, change
            photographs and adjust your guess before submitting. Each round awards up to 5,000 points for location and
            5,000 for time.
          </p>
        </details>
      </section>
    )
  if (done && round >= puzzle.artifacts.length) {
    const practice = isPracticeResult('anthropeum', dailyDay)
    return (
      <section className="anthro-results space-y-6" data-testid="anthropeum-result">
        <h2 className="font-lora text-4xl">Your Anthropeum results</h2>
        <AnthropeumResults
          day={dailyDay}
          sourceDate={puzzle.date}
          score={total}
          artifacts={puzzle.artifacts}
          guesses={guesses}
          practice={practice}
          share={share}
          copied={copied}
        />
        {practice && <p>Future preview · practice only.</p>}
      </section>
    )
  }
  return (
    <section data-testid="anthropeum-play">
      <div className="anthro-topline">
        <p className="anthro-eyebrow">
          Round {round + 1} of {puzzle.artifacts.length}
        </p>
        <p className="text-right">
          <button
            type="button"
            aria-pressed={sound}
            aria-label="Score sound"
            title={sound ? 'Mute the score sound' : 'Unmute the score sound'}
            className="mr-3 align-middle"
            onClick={() => {
              setSound(!sound)
              try {
                localStorage.setItem(SOUND_KEY, sound ? 'off' : 'on')
              } catch {}
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 5 6 9H3v6h3l5 4V5z" />
              {sound ? (
                <>
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  <path d="M18.5 5.5a9 9 0 0 1 0 13" />
                </>
              ) : (
                <path d="M17 9.5l4 5m0-5l-4 5" />
              )}
            </svg>
          </button>
          <span className="anthro-eyebrow">Score</span>
          <strong className="ml-3 text-xl">{total.toLocaleString()}</strong>
        </p>
      </div>
      <ArtifactTimeline
        value={guess?.year ?? year}
        truth={guess ? { beginYear: artifact.beginYear, endYear: artifact.endYear } : undefined}
        onChange={setYear}
      />
      <div className="anthro-arena">
        <div className="anthro-map">
          <MapPicker
            key={`${round}:${!!guess}`}
            pin={guess?.pin ?? pin}
            onChange={setPin}
            {...(guess ? { target: artifact.target, region: artifact.polygons } : {})}
          />
        </div>
        <aside className="anthro-artifact">
          <div
            className="anthro-artifact-image"
            onClick={() => {
              if (!failedImage) {
                setImageZoom(1)
                setExpanded(true)
              }
            }}
          >
            {!imageLoaded && !failedImage && <p className="absolute text-sm text-white/70">Loading artifact…</p>}
            {photo}
            <button
              data-hotkey="f"
              aria-label="Expand artifact photograph"
              title="Expand photograph"
              className="absolute top-2 right-2 bg-black/70 px-2 py-1 text-white"
            >
              ⛶
            </button>
          </div>
          <div className="anthro-artifact-copy">
            <p className="anthro-eyebrow">Museum open collection</p>
            {artifact.images.length > 1 && (
              <div className="mt-2 flex gap-2 overflow-x-auto">
                {artifact.images.map((src, i) => (
                  <button
                    key={src}
                    aria-label={`Photograph ${i + 1}`}
                    className={`h-12 w-12 shrink-0 border-2 ${i === image ? 'border-[#7a1f1a]' : 'border-transparent'}`}
                    onClick={() => {
                      setImage(i)
                      setFailedImage(false)
                      setImageLoaded(false)
                    }}
                  >
                    {/* Original museum photograph thumbnail. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            {artifact.images.length > 1 && (
              <button data-hotkey="n" className="mt-1 text-sm underline" onClick={() => stepImage(1)}>
                Another photo ({image + 1}/{artifact.images.length})
              </button>
            )}
          </div>
          <div className="anthro-artifact-copy">
            <p className="anthro-eyebrow">Medium</p>
            <p>{artifact.mediumClean || 'Mixed materials'}</p>
          </div>
          {!guess && (
            <div className="anthro-artifact-copy">
              <div className="flex items-center justify-between">
                <div>
                  <p className="anthro-eyebrow">Hints</p>
                  <p className="text-sm">{hintsRemaining(hints)} of 3 left today</p>
                </div>
                <button
                  data-hotkey="h ?"
                  className="rounded border border-[#7a1f1a] px-3 py-2 text-xs uppercase"
                  onClick={() => setHintOpen(true)}
                >
                  Use a hint
                </button>
              </div>
              {hints[round]?.map((kind) => (
                <p key={kind} className="mt-2 text-sm">
                  <strong>{kind === 'time' ? 'Time' : 'Place'}:</strong> {artifactHintText(artifact, kind)}
                </p>
              ))}
            </div>
          )}
          {guess && detail ? (
            <div className="anthro-artifact-copy space-y-2" role="status">
              <h3 className="font-lora text-2xl">{artifact.title}</h3>
              <p>
                {artifact.culture} · {artifact.objectDate}
              </p>
              <p>
                <strong className="anthro-score-deposit">{detail.total.toLocaleString()} / 10,000</strong>
              </p>
              <div>
                <p>
                  Location: {detail.location.toLocaleString()}/5,000 ·{' '}
                  {detail.km === 0
                    ? 'inside the historical region'
                    : `${detail.km.toLocaleString()} km from the region`}
                </p>
                <div className="anthro-score-bar-track" aria-hidden="true">
                  <div className="anthro-score-bar-fill" style={{ width: `${(detail.location / 5000) * 100}%` }} />
                </div>
              </div>
              <div>
                <p>
                  Date: {detail.time.toLocaleString()}/5,000 · {detail.years} years outside the range
                </p>
                <div className="anthro-score-bar-track" aria-hidden="true">
                  <div className="anthro-score-bar-fill" style={{ width: `${(detail.time / 5000) * 100}%` }} />
                </div>
              </div>
              <details>
                <summary className="cursor-pointer underline">About this artifact</summary>
                <p className="mt-2">{artifact.description}</p>
                <a className="underline" href={artifact.metUrl} target="_blank" rel="noreferrer">
                  Museum record ↗
                </a>
              </details>
            </div>
          ) : (
            <div className="anthro-artifact-copy">
              <p className="anthro-eyebrow">How to play</p>
              <p className="mt-1">
                Guess where this object was made and when. Drop a pin, choose a period, then submit your guess.
              </p>
            </div>
          )}
        </aside>
        {guess ? (
          <button
            className="anthro-button anthro-submit"
            data-hotkey="Enter Space"
            onClick={() => {
              setRun((r) => (r.round < r.guesses.length ? { ...r, round: r.round + 1 } : r))
              setPin(null)
              setYear(null)
              setImage(0)
              setFailedImage(false)
              setImageLoaded(false)
            }}
          >
            {round === puzzle.artifacts.length - 1 ? 'See final score' : 'Next artifact →'}
          </button>
        ) : (
          <button
            className="anthro-button anthro-submit"
            data-hotkey="Enter Space"
            aria-label="Lock in guess"
            disabled={!pin || year === null}
            onClick={() => {
              if (pin && year !== null) {
                markPracticeIfFuture('anthropeum', dailyDay)
                const total = artifactScore(artifact, pin, year).total
                if (sound && soundOn()) scoreSound(total)
                setRun((r) =>
                  r.round === round && r.guesses.length === round
                    ? { ...r, guesses: [...r.guesses, { pin, year, total }] }
                    : r,
                )
              }
            }}
          >
            {pin && year !== null ? 'Submit guess' : 'Drop a pin and pick a time'}
          </button>
        )}
      </div>
      {!guess && (
        <details className="border-t px-6 py-3 text-sm">
          <summary className="cursor-pointer text-[var(--ink-muted)]">Precise coordinates and date</summary>
          <div className="anthro-coordinates">
            <label>
              Latitude
              <input
                aria-label="Latitude"
                type="number"
                min={-85}
                max={85}
                step="0.1"
                value={pin?.lat ?? ''}
                onChange={(e) =>
                  setPin((p) => ({ lat: Math.max(-85, Math.min(85, Number(e.target.value))), lon: p?.lon ?? 0 }))
                }
              />
            </label>
            <label>
              Longitude
              <input
                aria-label="Longitude"
                type="number"
                min={-180}
                max={180}
                step="0.1"
                value={pin?.lon ?? ''}
                onChange={(e) =>
                  setPin((p) => ({ lon: Math.max(-180, Math.min(180, Number(e.target.value))), lat: p?.lat ?? 0 }))
                }
              />
            </label>
            <label>
              Period start
              <input
                aria-label="Period start"
                type="number"
                min={-3000}
                max={1750}
                step={125}
                value={year ?? ''}
                onChange={(e) => setYear(snapYear(Number(e.target.value)))}
              />
            </label>
          </div>
        </details>
      )}
      {expanded && (
        <div
          ref={viewer}
          role="dialog"
          aria-modal="true"
          aria-label="Artifact photograph"
          tabIndex={-1}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/95 outline-none"
          onClick={(e) => {
            if (e.currentTarget === e.target) setExpanded(false)
          }}
        >
          <div
            style={{ transform: `scale(${imageZoom})`, transformOrigin: 'center' }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[calc(100svh-5rem)] w-[calc(100vw-1rem)] items-center justify-center [&_img]:h-full [&_img]:w-full [&_img]:object-contain"
          >
            {photo}
          </div>
          <button
            aria-label="Close photograph"
            className="absolute top-3 right-4 px-2 text-3xl text-white"
            onClick={() => setExpanded(false)}
          >
            ×
          </button>
          {imageCount > 1 && (
            <>
              <button
                aria-label="Previous photograph"
                className="absolute top-1/2 left-2 -translate-y-1/2 bg-black/60 px-3 py-4 text-3xl text-white"
                onClick={() => stepImage(-1)}
              >
                ‹
              </button>
              <button
                aria-label="Next photograph"
                className="absolute top-1/2 right-2 -translate-y-1/2 bg-black/60 px-3 py-4 text-3xl text-white"
                onClick={() => stepImage(1)}
              >
                ›
              </button>
            </>
          )}
          <div className="absolute bottom-4 flex items-center gap-3 text-white">
            {imageCount > 1 && (
              <span aria-live="polite" className="mr-2 text-sm">
                {image + 1} / {imageCount}
              </span>
            )}
            <button
              className="bg-white px-4 py-2 text-black"
              data-hotkey="- _"
              aria-label="Zoom out photograph"
              onClick={() => setImageZoom((z) => Math.max(1, z - 0.5))}
            >
              −
            </button>
            <button
              className="bg-white px-4 py-2 text-black"
              data-hotkey="+ ="
              aria-label="Zoom in photograph"
              onClick={() => setImageZoom((z) => Math.min(4, z + 0.5))}
            >
              +
            </button>
            <button
              tabIndex={-1}
              className="sr-only"
              data-hotkey="z"
              aria-label="Toggle photograph zoom"
              onClick={() => setImageZoom((z) => (z > 1 ? 1 : 2))}
            />
          </div>
        </div>
      )}
      {hintOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHintOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Artifact hints"
            className="anthro-hint-sheet w-full max-w-sm border border-[#dcd2bc] bg-[#f7f3ea] p-6"
          >
            <div className="flex justify-between">
              <h3 className="anthro-eyebrow">Hints</h3>
              <button autoFocus aria-label="Close hints" onClick={() => setHintOpen(false)}>
                ×
              </button>
            </div>
            <p className="my-4">
              Three hints across all ten rounds. Hints never cost points. {hintsRemaining(hints)} left today.
            </p>
            {(['time', 'place'] as const).map((kind) => (
              <div key={kind} className="flex items-center justify-between gap-4 border-t border-[#dcd2bc] py-4">
                <div>
                  <strong>{kind === 'time' ? 'Time' : 'Place'}</strong>
                  <p className="text-sm">
                    {hints[round]?.includes(kind)
                      ? artifactHintText(artifact, kind)
                      : kind === 'time'
                        ? 'A 1,000-year span'
                        : 'The world region it comes from'}
                  </p>
                </div>
                <button
                  disabled={hintsRemaining(hints) === 0 || hints[round]?.includes(kind)}
                  onClick={() => setHints((h) => revealArtifactHint(h, round, kind))}
                  className="rounded border border-[#7a1f1a] px-3 py-2 text-xs uppercase disabled:opacity-40"
                >
                  {hints[round]?.includes(kind) ? 'Revealed' : 'Reveal'}
                </button>
              </div>
            ))}
          </section>
        </div>
      )}
    </section>
  )
}
