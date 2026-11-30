'use client'

/**
 * Interactive SVG world map for Travle: highlights the start, target, avoided and guessed countries using
 * their Travle marks, auto-fits the viewport to the active route, and supports pan and zoom.
 */

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { travleCountryName, type TravleAttempt, type TravleMark } from '@/lib/travle'

type CountryShape = {
  d: string
  b: [number, number, number, number]
}

type ViewBox = { x: number; y: number; w: number; h: number }

const WORLD_BOX: ViewBox = { x: 0, y: 20, w: 720, h: 320 }
const MIN_FIT_W = 90

const MARK_FILL: Record<TravleMark, string> = {
  perfect: '#16a34a',
  near: '#65a30d',
  good: '#f59e0b',
  poor: '#e11d48',
}

let shapesCache: Promise<Record<string, CountryShape>> | null = null

function loadShapes(): Promise<Record<string, CountryShape>> {
  return (shapesCache ??= fetch('/maps/travle-countries.json').then((res) => {
    if (!res.ok) throw new Error('Map shapes unavailable')
    return res.json() as Promise<Record<string, CountryShape>>
  })).catch((err) => {
    shapesCache = null
    throw err
  })
}

/** Clamps a 2:1 viewBox inside the 720x360 world bounds. */
function clampBox(box: ViewBox): ViewBox {
  const w = Math.max(24, Math.min(720, box.w))
  const h = w / 2
  const x = Math.max(0, Math.min(720 - w, box.x))
  const y = Math.max(0, Math.min(360 - h, box.y))
  return { x, y, w, h }
}

/** Computes a padded 2:1 viewBox covering the given country codes. */
function computeFitBox(shapes: Record<string, CountryShape>, codes: readonly string[]): ViewBox {
  let minX = 720
  let minY = 360
  let maxX = 0
  let maxY = 0
  let found = false
  for (const code of codes) {
    const shape = shapes[code]
    if (!shape) continue
    found = true
    const [x0, y0, x1, y1] = shape.b
    if (x0 < minX) minX = x0
    if (y0 < minY) minY = y0
    if (x1 > maxX) maxX = x1
    if (y1 > maxY) maxY = y1
  }
  if (!found) return WORLD_BOX
  const spanW = maxX - minX
  const spanH = maxY - minY
  // If a route spans across the antimeridian (> 360 units wide), show the full world.
  if (spanW > 360) return WORLD_BOX
  const w = Math.max(MIN_FIT_W, spanW * 1.45, spanH * 2 * 1.45)
  const h = w / 2
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return clampBox({ x: cx - w / 2, y: cy - h / 2, w, h })
}

/** Renders the interactive Travle route map. */
export default function TravleMap({
  start,
  target,
  avoid,
  attempts,
}: {
  start: string
  target: string
  avoid?: string[] | undefined
  attempts: readonly TravleAttempt[]
}) {
  const [shapes, setShapes] = useState<Record<string, CountryShape> | null>(null)
  const [failed, setFailed] = useState(false)
  const [manualBox, setManualBox] = useState<{ key: string; box: ViewBox } | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)

  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ x: number; y: number; box: ViewBox } | null>(null)

  useEffect(() => {
    let active = true
    loadShapes()
      .then((data) => {
        if (active) setShapes(data)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [])

  const attemptMap = useMemo(() => new Map(attempts.map((a) => [a.code, a])), [attempts])
  const avoidSet = useMemo(() => new Set(avoid ?? []), [avoid])

  const fitKey = `${start}|${target}|${attempts.length}`
  const fitBox = useMemo(() => {
    if (!shapes) return WORLD_BOX
    return computeFitBox(shapes, [start, target, ...(avoid ?? []), ...attempts.map((a) => a.code)])
  }, [shapes, start, target, avoid, attempts])

  const viewBox = manualBox && manualBox.key === fitKey ? manualBox.box : fitBox

  if (failed || !shapes) {
    return (
      <div className="flex aspect-[2/1] w-full items-center justify-center rounded-xl border border-[var(--ink-border)] bg-[var(--ink-bg)] text-xs text-[var(--ink-muted)]">
        {failed ? 'Map unavailable' : 'Loading map…'}
      </div>
    )
  }

  function zoomBy(factor: number) {
    const nextW = Math.max(24, Math.min(720, viewBox.w * factor))
    const nextH = nextW / 2
    const cx = viewBox.x + viewBox.w / 2
    const cy = viewBox.y + viewBox.h / 2
    setManualBox({
      key: fitKey,
      box: clampBox({ x: cx - nextW / 2, y: cy - nextH / 2, w: nextW, h: nextH }),
    })
  }

  function onPointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, box: viewBox }
  }

  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current
    const svg = svgRef.current
    if (!drag || !svg) return
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const dx = ((e.clientX - drag.x) / rect.width) * drag.box.w
    const dy = ((e.clientY - drag.y) / rect.height) * drag.box.h
    setManualBox({
      key: fitKey,
      box: clampBox({ ...drag.box, x: drag.box.x - dx, y: drag.box.y - dy }),
    })
  }

  function onPointerUp(e: PointerEvent<SVGSVGElement>) {
    if (dragRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId)
      dragRef.current = null
    }
  }

  function roleLabel(code: string): string {
    if (code === start) return 'Start'
    if (code === target) return 'Target'
    if (avoidSet.has(code)) return 'Avoid'
    const hit = attemptMap.get(code)
    if (!hit) return ''
    if (hit.mark === 'perfect') return 'Perfect'
    if (hit.mark === 'near') return 'Closer'
    if (hit.mark === 'good') return 'Close'
    return 'Off route'
  }

  const entries = Object.entries(shapes)
  const highlightedCodes = new Set([start, target, ...avoidSet, ...attemptMap.keys()])

  return (
    <div className="space-y-2">
      <div className="relative aspect-[2/1] w-full overflow-hidden rounded-xl border border-[var(--ink-border)] bg-sky-950/10 dark:bg-sky-950/30">
        <svg
          ref={svgRef}
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          className="h-full w-full touch-none select-none cursor-grab active:cursor-grabbing"
          role="img"
          aria-label={`Route map from ${travleCountryName(start)} to ${travleCountryName(target)}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {entries.map(([code, shape]) => {
            if (highlightedCodes.has(code)) return null
            return (
              <path
                key={code}
                d={shape.d}
                fill="var(--ink-paper)"
                stroke="var(--ink-border)"
                strokeWidth={Math.max(0.2, viewBox.w / 900)}
                onPointerEnter={() => setHovered(code)}
                onPointerLeave={() => setHovered((cur) => (cur === code ? null : cur))}
                onClick={() => setHovered(code)}
              />
            )
          })}
          {entries.map(([code, shape]) => {
            if (!highlightedCodes.has(code)) return null
            const attempt = attemptMap.get(code)
            const fill =
              code === start
                ? '#2563eb'
                : code === target
                  ? '#9333ea'
                  : avoidSet.has(code)
                    ? '#334155'
                    : attempt
                      ? MARK_FILL[attempt.mark]
                      : 'var(--ink-paper)'
            return (
              <path
                key={code}
                d={shape.d}
                fill={fill}
                stroke="#ffffff"
                strokeWidth={Math.max(0.35, viewBox.w / 600)}
                onPointerEnter={() => setHovered(code)}
                onPointerLeave={() => setHovered((cur) => (cur === code ? null : cur))}
                onClick={() => setHovered(code)}
              />
            )
          })}
        </svg>

        <div className="absolute top-2 right-2 flex gap-1">
          <button
            type="button"
            onClick={() => zoomBy(0.7)}
            aria-label="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/90 text-sm font-bold shadow-sm hover:bg-[var(--ink-bg)]"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1.4)}
            aria-label="Zoom out"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/90 text-sm font-bold shadow-sm hover:bg-[var(--ink-bg)]"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setManualBox(null)}
            className="h-7 rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/90 px-2 text-xs font-medium shadow-sm hover:bg-[var(--ink-bg)]"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={() => setManualBox({ key: fitKey, box: WORLD_BOX })}
            className="h-7 rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/90 px-2 text-xs font-medium shadow-sm hover:bg-[var(--ink-bg)]"
          >
            World
          </button>
        </div>

        {hovered && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/95 px-2.5 py-1 text-xs font-medium shadow-sm">
            {travleCountryName(hovered)}
            {roleLabel(hovered) ? ` · ${roleLabel(hovered)}` : ''}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-muted)]">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#2563eb]" /> Start
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#9333ea]" /> Target
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#16a34a]" /> Perfect
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#65a30d]" /> Closer
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#f59e0b]" /> Close
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#e11d48]" /> Off route
        </span>
        {avoidSet.size > 0 && (
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#334155]" /> Avoid
          </span>
        )}
      </div>
    </div>
  )
}
