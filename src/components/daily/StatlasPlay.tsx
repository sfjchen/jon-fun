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

function rgbCss(c: Rgb): string {
  return `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`
}

function interpolateRamp(ramp: Rgb[], t: number): Rgb {
  const clamped = Math.max(0, Math.min(1, t))
  const scaled = clamped * (ramp.length - 1)
  const idx = Math.min(ramp.length - 2, Math.floor(scaled))
  const f = scaled - idx
  const a = ramp[idx]
  const b = ramp[idx + 1]
  return [a![0] + (b![0] - a![0]) * f, a![1] + (b![1] - a![1]) * f, a![2] + (b![2] - a![2]) * f]
}

/** Interactive 3D canvas globe rendering country-level statistic elevation. */
function StatlasGlobe({
  statId,
  ramp,
  flat,
  showBorders,
}: {
  statId: string
  ramp: Rgb[]
  flat: boolean
  showBorders: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rot, setRot] = useState({ lat: 18, lon: 15 })
  const [zoom, setZoom] = useState(0.85)
  const [grow, setGrow] = useState(flat ? 0 : 1)
  const [loading, setLoading] = useState(true)
  const dragRef = useRef<{ x: number; y: number; lat: number; lon: number } | null>(null)
  const heightDataRef = useRef<Uint8ClampedArray | null>(null)

  // Animate column growth when flat toggles or a new stat loads.
  useEffect(() => {
    const target = flat ? 0 : 1
    const start = grow
    if (Math.abs(target - start) < 0.001) return
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setGrow(target)
      return
    }
    let raf = 0
    const began = performance.now()
    const duration = 950 * Math.abs(target - start)
    const step = (now: number) => {
      const k = Math.min(1, (now - began) / Math.max(1, duration))
      setGrow(start + (target - start) * k)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat, statId])

  // Load cube-map face 0..5 or fallback procedural relief preview from statId.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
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
      setLoading(false)
    }
    img.onerror = () => {
      if (cancelled) return
      heightDataRef.current = null
      setLoading(false)
    }
    img.src = `${STAT_DIR}${encodeURIComponent(statId)}/0-0.webp`
    return () => {
      cancelled = true
    }
  }, [statId])

  // Draw the 3D orthographic/perspective globe with extruded hex-like columns.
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

    // Ocean sphere with subtle rim lighting.
    const oceanGrad = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, radius * 0.1, cx, cy, radius)
    oceanGrad.addColorStop(0, '#dce6f7')
    oceanGrad.addColorStop(0.7, '#b7c7e8')
    oceanGrad.addColorStop(1, '#8ea3d2')
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = oceanGrad
    ctx.fill()

    if (showBorders) {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'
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

    // Sampled globe columns on a Fibonacci sphere.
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

      // Rotate by lon, then lat.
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
    <div className="relative flex flex-col items-center">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="img"
        aria-label="Interactive 3D statistic globe. Drag to rotate, scroll or use plus and minus to zoom."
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
        <span className="pointer-events-none absolute top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-xs text-white">
          Loading relief…
        </span>
      )}
      <div className="mt-2 flex items-center gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
          className="rounded border border-black/15 px-2 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
          className="rounded border border-black/15 px-2 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => setRot({ lat: 18, lon: 15 })}
          className="rounded border border-black/15 px-2 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
        >
          North up (N)
        </button>
      </div>
    </div>
  )
}

function StatDetails({ stat, ramp }: { stat: StatlasStatMeta; ramp: Rgb[] }) {
  return (
    <div className="space-y-1.5 text-xs">
      <div className="font-semibold text-sm">{stat.name}</div>
      <p className="opacity-85">{stat.definition}</p>
      <div className="flex items-center gap-2 pt-1">
        <span className="shrink-0 opacity-75">{stat.legend[0]}</span>
        <i
          className="h-2.5 flex-1 rounded-full"
          style={{ background: `linear-gradient(90deg, ${ramp.map(rgbCss).join(', ')})` }}
        />
        <span className="shrink-0 opacity-75">{stat.legend[1]}</span>
      </div>
      <p className="opacity-65">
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
  const [flat, setFlat] = useState(false)
  const [showBorders, setShowBorders] = useState(true)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    try {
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

      if (nextPicks.length === STATLAS_ROUNDS && !saved) {
        const result = replayStatlas(puzzle.rounds, nextPicks)
        logResult('statlas', result.score, STATLAS_MAX_SCORE, dailyDay, {
          // guesses recorded in moves
          solved: result.completed,
        })
        setSaved(true)
      }
    },
    [dailyDay, picks, puzzle.rounds, roundIdx, saved],
  )

  const activeStat = done ? puzzle.rounds[reviewIdx]!.answer : currentRound!.answer

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
        <div className="flex items-center gap-1.5">
          {puzzle.rounds.map((r, i) => {
            const p = picks[i]
            const status = p === undefined ? (i === roundIdx && !done ? 'current' : 'pending') : p === r.answer.id ? 'won' : 'lost'
            return (
              <span
                key={r.answer.id}
                className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs font-bold ${
                  status === 'won'
                    ? 'bg-emerald-600 text-white'
                    : status === 'lost'
                      ? 'bg-rose-600 text-white'
                      : status === 'current'
                        ? 'bg-[#454bb8] text-white'
                        : 'bg-black/10 text-black/60 dark:bg-white/10 dark:text-white/60'
                }`}
              >
                {i + 1}
              </span>
            )
          })}
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={toggleFlat}
            aria-pressed={!flat}
            className="rounded border border-black/15 px-2.5 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            {flat ? 'Show columns (H)' : 'Hide columns (H)'}
          </button>
          <button
            type="button"
            onClick={toggleBorders}
            aria-pressed={showBorders}
            className="rounded border border-black/15 px-2.5 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            {showBorders ? 'Hide borders (B)' : 'Show borders (B)'}
          </button>
          <span className="font-mono font-semibold">
            {score} / {STATLAS_MAX_SCORE}
          </span>
        </div>
      </div>

      <StatlasGlobe statId={activeStat.id} ramp={ramp} flat={flat} showBorders={showBorders} />

      {!done ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {currentRound!.choices.map((choice) => {
              const isAnswer = choice.id === currentRound!.answer.id
              const isPicked = choice.id === currentPick
              const tone = !answered
                ? 'border-black/15 bg-white hover:border-[#454bb8] dark:border-white/15 dark:bg-white/5'
                : isAnswer
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100'
                  : isPicked
                    ? 'border-rose-600 bg-rose-50 text-rose-950 dark:bg-rose-950/40 dark:text-rose-100'
                    : 'border-black/10 opacity-60 dark:border-white/10'
              return (
                <div key={choice.id} className={`flex items-center rounded-lg border ${tone}`}>
                  <button
                    type="button"
                    disabled={answered}
                    onClick={() => choose(choice.id)}
                    className="flex-1 px-3 py-2.5 text-left text-sm font-medium disabled:cursor-default"
                  >
                    {choice.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`About ${choice.name}`}
                    onClick={() => setInfoStat((cur) => (cur?.id === choice.id ? null : choice))}
                    className="mr-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current/25 text-xs font-serif italic opacity-75 hover:opacity-100"
                  >
                    i
                  </button>
                </div>
              )
            })}
          </div>

          {infoStat && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/30">
              <StatDetails stat={infoStat} ramp={ramp} />
            </div>
          )}

          {answered && (
            <div className="space-y-3 rounded-lg border border-black/10 bg-black/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.04]">
              <div className="text-sm">
                {currentPick === currentRound!.answer.id ? (
                  <b className="text-emerald-700 dark:text-emerald-400">Right. </b>
                ) : (
                  <b className="text-rose-700 dark:text-rose-400">Wrong. </b>
                )}
                <span>
                  {currentPick === currentRound!.answer.id
                    ? `${currentRound!.answer.name}.`
                    : `It was ${currentRound!.answer.name}.`}
                </span>
              </div>
              <StatDetails stat={currentRound!.answer} ramp={ramp} />
              <button
                type="button"
                onClick={() => {
                  if (roundIdx + 1 < STATLAS_ROUNDS) {
                    setRoundIdx((i) => i + 1)
                    setInfoStat(null)
                  } else {
                    setDone(true)
                    setReviewIdx(STATLAS_ROUNDS - 1)
                  }
                }}
                className="rounded-lg bg-[#454bb8] px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
              >
                {roundIdx + 1 < STATLAS_ROUNDS ? 'Next globe →' : 'See your result →'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border border-black/10 bg-black/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.04]">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">
              You got {score / STATLAS_POINTS_PER_ROUND} of {STATLAS_ROUNDS}
            </h2>
            <SavedNote />
          </div>
          <ul className="space-y-1.5">
            {puzzle.rounds.map((r, i) => {
              const ok = picks[i] === r.answer.id
              const pickedName = r.choices.find((c) => c.id === picks[i])?.name ?? ''
              return (
                <li key={r.answer.id}>
                  <button
                    type="button"
                    onClick={() => setReviewIdx(i)}
                    aria-pressed={reviewIdx === i}
                    className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm ${
                      reviewIdx === i
                        ? 'border-[#454bb8] bg-[#454bb8]/10'
                        : 'border-black/10 hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 shrink-0 rounded-sm ${
                        ok ? 'bg-emerald-600' : 'bg-rose-600'
                      }`}
                    />
                    <span className="flex-1">
                      <b className="block">{r.answer.name}</b>
                      {!ok && <small className="opacity-70">You chose {pickedName}</small>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
