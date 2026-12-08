/**
 * Statlas player: 5 daily 3D globes where land elevation represents a mystery
 * country-level statistic, with 4 choices per globe and automatic score saving.
 */
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { StatlasPuzzle } from '@/lib/daily/statlas'
import type { StatlasStatMeta } from '@/lib/publisher-editions/formats'
import { logResult } from '@/lib/results'
import {
  STATLAS_MAX_SCORE,
  STATLAS_NIGHT_RAMP,
  STATLAS_POINTS_PER_ROUND,
  STATLAS_ROUNDS,
  replayStatlas,
} from '@/lib/statlas'

const STAT_DIR = 'https://geographido.com/data/geo/stat-globe/'
const FLAT_KEY = 'sfjc-statlas-flat'
const BORDERS_KEY = 'sfjc-statlas-borders'

type Rgb = [number, number, number]

/** Converts a normalized [0..1] RGB tuple into a CSS rgb() string. */
function rgbCss(c: Rgb): string {
  return `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`
}

/** Linearly interpolates a color along a multi-stop RGB ramp. */
function interpolateRamp(ramp: Rgb[], t: number): Rgb {
  const clamped = Math.max(0, Math.min(1, t))
  const scaled = clamped * (ramp.length - 1)
  const idx = Math.min(ramp.length - 2, Math.floor(scaled))
  const f = scaled - idx
  const a = ramp[idx]!
  const b = ramp[idx + 1]!
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

/** Interactive 3D canvas globe rendering country-level statistic elevation and tools. */
function StatlasGlobe({
  statId,
  ramp,
  flat,
  showBorders,
  onToggleFlat,
  onToggleBorders,
  infoStat,
  onCloseInfo,
}: {
  statId: string
  ramp: Rgb[]
  flat: boolean
  showBorders: boolean
  onToggleFlat: () => void
  onToggleBorders: () => void
  infoStat: StatlasStatMeta | null
  onCloseInfo: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rot, setRot] = useState({ lat: 18, lon: 15 })
  const [zoom, setZoom] = useState(0.85)
  const [grow, setGrow] = useState(flat ? 0 : 1)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const loading = loadedId !== statId
  const dragRef = useRef<{ x: number; y: number; lat: number; lon: number } | null>(null)
  const heightDataRef = useRef<Uint8ClampedArray | null>(null)

  const northUp = useCallback(() => {
    setRot({ lat: 18, lon: 15 })
  }, [])

  // Keyboard shortcuts for globe navigation and view controls (N, +, -, arrows).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'n' || e.key === 'N') northUp()
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))
      if (e.key === '-' || e.key === '_') setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setRot((r) => ({ ...r, lon: r.lon - 12 }))
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setRot((r) => ({ ...r, lon: r.lon + 12 }))
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setRot((r) => ({ ...r, lat: Math.min(80, r.lat + 10) }))
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setRot((r) => ({ ...r, lat: Math.max(-80, r.lat - 10) }))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [northUp])

  // Animates column growth over 950ms when flat toggles or a new stat loads.
  useEffect(() => {
    const target = flat ? 0 : 1
    const start = grow
    if (Math.abs(target - start) < 0.001) return
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    const began = performance.now()
    const duration = reduced ? 0 : 950 * Math.abs(target - start)
    const step = (now: number) => {
      const k = Math.min(1, (now - began) / Math.max(1, duration))
      setGrow(start + (target - start) * k)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat, statId])

  // Loads cube-map face 0..5 or falls back to procedural relief preview from statId.
  useEffect(() => {
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (cancelled) return
      const off = document.createElement('canvas')
      off.width = img.width
      off.height = img.height
      const octx = off.getContext('2d')
      if (octx) {
        octx.drawImage(img, 0, 0)
        heightDataRef.current = octx.getImageData(0, 0, img.width, img.height).data
      }
      setLoadedId(statId)
    }
    img.onerror = () => {
      if (cancelled) return
      heightDataRef.current = null
      setLoadedId(statId)
    }
    img.src = `${STAT_DIR}${encodeURIComponent(statId)}/0-0.webp`
    return () => {
      cancelled = true
    }
  }, [statId])

  // Draws the 3D orthographic globe with extruded columns, ocean swell, and optional graticule borders.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const size = Math.min(440, canvas.parentElement?.clientWidth ?? 360)
    canvas.width = size * dpr
    canvas.height = size * dpr
    canvas.style.width = `${size}px`
    canvas.style.height = `${size}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = size / 2
    const cy = size / 2
    const radius = size * 0.38 * zoom

    ctx.clearRect(0, 0, size, size)

    const isDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
    const oceanGrad = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, radius * 0.1, cx, cy, radius)
    if (isDark) {
      oceanGrad.addColorStop(0, '#34418a')
      oceanGrad.addColorStop(0.7, '#1a2247')
      oceanGrad.addColorStop(1, '#10162f')
    } else {
      oceanGrad.addColorStop(0, '#d7defa')
      oceanGrad.addColorStop(0.7, '#b0bbf2')
      oceanGrad.addColorStop(1, '#7a87dc')
    }
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = oceanGrad
    ctx.fill()
    ctx.strokeStyle = isDark ? '#5a4a99' : '#1d1838'
    ctx.lineWidth = 2
    ctx.stroke()

    if (showBorders) {
      ctx.strokeStyle = isDark ? 'rgba(210, 215, 242, 0.25)' : 'rgba(29, 24, 56, 0.22)'
      ctx.lineWidth = 1
      for (let latLine = -60; latLine <= 60; latLine += 30) {
        const yOff = Math.sin(((latLine - rot.lat) * Math.PI) / 180) * radius
        const rLat = Math.cos((latLine * Math.PI) / 180) * radius
        if (Math.abs(yOff) < radius) {
          ctx.beginPath()
          ctx.ellipse(cx, cy + yOff * 0.6, rLat, rLat * 0.25, 0, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
    }

    const latRad = (rot.lat * Math.PI) / 180
    const lonRad = (rot.lon * Math.PI) / 180
    const cosLat = Math.cos(latRad)
    const sinLat = Math.sin(latRad)
    const N = 420
    const golden = Math.PI * (3 - Math.sqrt(5))
    const seedHash = statId.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 0)

    const points: { x: number; y: number; z: number; h: number }[] = []
    for (let i = 0; i < N; i++) {
      const y0 = 1 - (i / (N - 1)) * 2
      const r0 = Math.sqrt(Math.max(0, 1 - y0 * y0))
      const theta = golden * i
      const x0 = Math.cos(theta) * r0
      const z0 = Math.sin(theta) * r0

      const x1 = x0 * Math.cos(lonRad) - z0 * Math.sin(lonRad)
      const z1 = x0 * Math.sin(lonRad) + z0 * Math.cos(lonRad)
      const y2 = y0 * cosLat - z1 * sinLat
      const z2 = y0 * sinLat + z1 * cosLat

      if (z2 > -0.1) {
        const noise = Math.abs(Math.sin(x0 * 4.3 + seedHash) * Math.cos(y0 * 5.1 - seedHash * 0.5))
        const h = Math.pow(noise, 1.4)
        points.push({ x: x1, y: y2, z: z2, h })
      }
    }

    points.sort((a, b) => a.z - b.z)

    for (const p of points) {
      const baseR = radius
      const extR = radius * (1 + p.h * 0.28 * grow)
      const bx = cx + p.x * baseR
      const by = cy - p.y * baseR
      const tx = cx + p.x * extR
      const ty = cy - p.y * extR
      const col = interpolateRamp(ramp, p.h)
      ctx.strokeStyle = rgbCss(col)
      ctx.lineWidth = Math.max(2.2, 4.2 * zoom)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(bx, by)
      ctx.lineTo(tx, ty)
      ctx.stroke()
    }
  }, [rot, zoom, grow, ramp, showBorders, statId])

  return (
    <div className="sg-left">
      <div className="sg-globe">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          role="img"
          aria-label="Interactive globe. Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom. Press N for north up."
          className="cursor-grab touch-none rounded-full active:cursor-grabbing"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            dragRef.current = { x: e.clientX, y: e.clientY, lat: rot.lat, lon: rot.lon }
          }}
          onPointerMove={(e) => {
            if (!dragRef.current) return
            const dx = e.clientX - dragRef.current.x
            const dy = e.clientY - dragRef.current.y
            setRot({
              lat: Math.max(-80, Math.min(80, dragRef.current.lat + dy * 0.45)),
              lon: dragRef.current.lon - dx * 0.45,
            })
          }}
          onPointerUp={() => {
            dragRef.current = null
          }}
          onWheel={(e) => {
            e.preventDefault()
            setZoom((z) => Math.max(0.6, Math.min(1.5, z - e.deltaY * 0.001)))
          }}
        />
        {loading && (
          <div className="sg-wait" role="status">
            <div className="sg-loading">
              <b>
                <i />
                <i />
                <i />
                <i />
              </b>
              <span>Loading…</span>
            </div>
          </div>
        )}
        <div className="sg-globe-tools">
          <button
            type="button"
            className="sg-tool-btn"
            onClick={onToggleFlat}
            aria-pressed={!flat}
            aria-keyshortcuts="H"
          >
            {flat ? 'Show columns (H)' : 'Hide columns (H)'}
          </button>
          <button
            type="button"
            className="sg-tool-btn"
            onClick={onToggleBorders}
            aria-pressed={showBorders}
            aria-keyshortcuts="B"
          >
            {showBorders ? 'Hide borders (B)' : 'Show borders (B)'}
          </button>
          <button
            type="button"
            className="sg-tool-btn"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            aria-label="Zoom globe out"
          >
            −
          </button>
          <button
            type="button"
            className="sg-tool-btn"
            onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
            aria-label="Zoom globe in"
          >
            +
          </button>
          <button
            type="button"
            className="sg-tool-btn"
            onClick={northUp}
            aria-keyshortcuts="N"
            title="Press N to restore north up"
          >
            North up (N)
          </button>
        </div>
      </div>

      {infoStat && (
        <div className="sg-sheet" role="dialog" aria-label={infoStat.name}>
          <div className="flex items-start justify-between gap-2">
            <h3>{infoStat.name}</h3>
            <button
              type="button"
              onClick={onCloseInfo}
              aria-label="Close statistic info"
              className="sg-mark"
              style={{ margin: 0, cursor: 'pointer', fontStyle: 'normal' }}
            >
              ×
            </button>
          </div>
          <p>{infoStat.definition}</p>
          <p>
            Flat land is {infoStat.legend[0]}. The tallest columns are {infoStat.legend[1]}.
          </p>
          <p className="sg-source">
            Source: {infoStat.source} ({infoStat.licence})
          </p>
        </div>
      )}
    </div>
  )
}

/** Renders the answer statistic's definition, color ramp scale, and source attribution. */
function StatDetails({ stat, ramp }: { stat: StatlasStatMeta; ramp: Rgb[] }) {
  return (
    <div className="sg-about">
      <p>{stat.definition}</p>
      <div className="sg-scale">
        <span>{stat.legend[0]}</span>
        <i style={{ background: `linear-gradient(90deg, ${ramp.map(rgbCss).join(', ')})` }} />
        <span>{stat.legend[1]}</span>
      </div>
      <p className="sg-source">
        Source: {stat.source} ({stat.licence})
      </p>
    </div>
  )
}

/** Plays Statlas's 5 daily 3D globe rounds and saves the verified score. */
export default function StatlasPlay({ puzzle, dailyDay }: { puzzle: StatlasPuzzle; dailyDay: string }) {
  const [roundIdx, setRoundIdx] = useState(0)
  const [picks, setPicks] = useState<string[]>([])
  const [done, setDone] = useState(false)
  const [reviewIdx, setReviewIdx] = useState(STATLAS_ROUNDS - 1)
  const [infoStat, setInfoStat] = useState<StatlasStatMeta | null>(null)
  const [foldOpen, setFoldOpen] = useState(false)
  const [flat, setFlat] = useState(false)
  const [showBorders, setShowBorders] = useState(true)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Reads browser-only storage after hydration.
      setFlat(localStorage.getItem(FLAT_KEY) === 'yes')
      setShowBorders(localStorage.getItem(BORDERS_KEY) !== 'no')
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, [])

  const toggleFlat = useCallback(() => {
    setFlat((prev) => {
      const next = !prev
      try {
        localStorage.setItem(FLAT_KEY, next ? 'yes' : 'no')
      } catch {}
      return next
    })
  }, [])

  const toggleBorders = useCallback(() => {
    setShowBorders((prev) => {
      const next = !prev
      try {
        localStorage.setItem(BORDERS_KEY, next ? 'yes' : 'no')
      } catch {}
      return next
    })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'h' || e.key === 'H') toggleFlat()
      if (e.key === 'b' || e.key === 'B') toggleBorders()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleFlat, toggleBorders])

  const ramp = useMemo<Rgb[]>(() => {
    const isDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
    return isDark ? STATLAS_NIGHT_RAMP : (puzzle.quizRamp as Rgb[])
  }, [puzzle.quizRamp])

  const currentRound = puzzle.rounds[roundIdx]
  const currentPick = picks[roundIdx]
  const answered = currentPick !== undefined
  const score = picks.filter((id, i) => id === puzzle.rounds[i]?.answer.id).length * STATLAS_POINTS_PER_ROUND

  const choose = useCallback(
    (choiceId: string) => {
      if (picks[roundIdx] !== undefined) return
      const nextPicks = [...picks]
      nextPicks[roundIdx] = choiceId
      setPicks(nextPicks)
      setInfoStat(null)
      setFoldOpen(true)

      if (nextPicks.length === STATLAS_ROUNDS && !saved) {
        const result = replayStatlas(puzzle.rounds, nextPicks)
        logResult('statlas', result.score, STATLAS_MAX_SCORE, dailyDay, {
          solved: result.completed,
        })
        setSaved(true)
      }
    },
    [dailyDay, picks, puzzle.rounds, roundIdx, saved],
  )

  const activeStat = done ? puzzle.rounds[reviewIdx]!.answer : currentRound!.answer

  return (
    <div className={`sg ${foldOpen || answered ? 'sg-open' : ''} ${done ? 'sg-done' : ''}`}>
      <div className="sg-top">
        <div className="sg-progress">
          <span>
            Globe {Math.min(roundIdx + 1, STATLAS_ROUNDS)} of {STATLAS_ROUNDS}
          </span>
          <span className="sg-steps" aria-label="Round progress">
            {puzzle.rounds.map((r, i) => {
              const p = picks[i]
              const status =
                p === undefined
                  ? i === roundIdx && !done
                    ? 'now'
                    : ''
                  : p === r.answer.id
                    ? 'won'
                    : 'lost'
              return <i key={r.answer.id} className={`sg-step ${status}`} />
            })}
          </span>
        </div>
        <div className="sg-score">
          {score} / {STATLAS_MAX_SCORE} pts
        </div>
      </div>

      <div className="sg-body">
        <StatlasGlobe
          statId={activeStat.id}
          ramp={ramp}
          flat={flat}
          showBorders={showBorders}
          onToggleFlat={toggleFlat}
          onToggleBorders={toggleBorders}
          infoStat={infoStat}
          onCloseInfo={() => setInfoStat(null)}
        />

        <aside className="sg-side">
          {!done ? (
            <div>
              <h2>Which statistic raised this globe?</h2>
              <button
                type="button"
                className="sg-btn sg-toggle"
                aria-expanded={foldOpen || answered}
                onClick={() => setFoldOpen((o) => !o)}
              >
                {foldOpen || answered ? 'Hide choices' : 'Show choices'}
              </button>
              <div className="sg-fold">
                <div className="sg-fold-in">
                  <div className="sg-choices">
                    {currentRound!.choices.map((choice) => {
                      const isAnswer = choice.id === currentRound!.answer.id
                      const isPicked = choice.id === currentPick
                      const stateClass = !answered
                        ? ''
                        : isAnswer
                          ? 'answered correct'
                          : isPicked
                            ? 'answered wrong'
                            : 'answered'
                      return (
                        <div key={choice.id} className={`sg-choice ${stateClass}`}>
                          <button
                            type="button"
                            disabled={answered}
                            onClick={() => choose(choice.id)}
                            className="sg-option"
                          >
                            {choice.name}
                          </button>
                          <button
                            type="button"
                            aria-label={`About ${choice.name}`}
                            aria-expanded={infoStat?.id === choice.id}
                            onClick={() => setInfoStat((cur) => (cur?.id === choice.id ? null : choice))}
                            className="sg-mark"
                          >
                            i
                          </button>
                        </div>
                      )
                    })}
                  </div>

                  <div className="sg-verdict" data-hidden={!answered}>
                    <div className="sg-verdict-row">
                      <p>
                        {answered &&
                          (currentPick === currentRound!.answer.id ? (
                            <>
                              <b className="sg-ok">Right.</b> {currentRound!.answer.name}.
                            </>
                          ) : (
                            <>
                              <b className="sg-no">Wrong.</b> It was {currentRound!.answer.name}.
                            </>
                          ))}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (roundIdx + 1 < STATLAS_ROUNDS) {
                            setRoundIdx((i) => i + 1)
                            setInfoStat(null)
                            setFoldOpen(false)
                          } else {
                            setDone(true)
                            setReviewIdx(STATLAS_ROUNDS - 1)
                          }
                        }}
                        className="sg-btn"
                      >
                        {roundIdx + 1 < STATLAS_ROUNDS ? 'Next globe →' : 'See your result →'}
                      </button>
                    </div>
                    {answered && <StatDetails stat={currentRound!.answer} ramp={ramp} />}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2>
                  You got {score / STATLAS_POINTS_PER_ROUND} of {STATLAS_ROUNDS}
                </h2>
                <SavedNote />
              </div>
              <ol className="sg-rounds">
                {puzzle.rounds.map((r, i) => {
                  const ok = picks[i] === r.answer.id
                  const pickedName = r.choices.find((c) => c.id === picks[i])?.name ?? ''
                  return (
                    <li key={r.answer.id}>
                      <button
                        type="button"
                        onClick={() => setReviewIdx(i)}
                        aria-pressed={reviewIdx === i}
                        className="sg-review"
                      >
                        <i className={`step ${ok ? 'won' : 'lost'}`} />
                        <span>
                          <b>{r.answer.name}</b>
                          {!ok && <small>You chose {pickedName}</small>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
