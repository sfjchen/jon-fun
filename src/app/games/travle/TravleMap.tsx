'use client'

/**
 * Interactive SVG world map for Travle: renders start, target, avoided, connected/disconnected guessed countries,
 * progressive hint outlines, hidden-guess toggles, pan/zoom controls, and hover tooltips matching travle.earth.
 */

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { travleCountryName, type TravleAttempt } from '@/lib/travle'
import { travleCountryInitials } from './route-helpers'

type CountryShape = {
  d: string
  b: [number, number, number, number]
}

type ViewBox = { x: number; y: number; w: number; h: number }

const WORLD_BOX: ViewBox = { x: 0, y: 20, w: 720, h: 320 }
const MIN_FIT_W = 90

const COLOR_START = '#d3869b'
const COLOR_TARGET = '#7daea3'
const COLOR_CONNECTED = '#ddc7a1'
const COLOR_DISCONNECTED = '#504945'
const COLOR_AVOID = '#ea6962'
const COLOR_HINT_STROKE = '#a9b665'

let shapesCache: Promise<Record<string, CountryShape>> | null = null

/** Fetches and caches the simplified world country SVG paths. */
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
  connectedCodes,
  hiddenCodes,
  hintCode,
  hintsUsed,
  finished,
}: {
  start: string
  target: string
  avoid?: string[] | undefined
  attempts: readonly TravleAttempt[]
  connectedCodes: ReadonlySet<string>
  hiddenCodes: ReadonlySet<string>
  hintCode: string | null
  hintsUsed: number
  finished: boolean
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

  const fitKey = `${start}|${target}|${attempts.length}|${hintCode ?? ''}`
  const fitBox = useMemo(() => {
    if (!shapes) return WORLD_BOX
    const codes = [start, target, ...(avoid ?? []), ...attempts.map((a) => a.code)]
    if (hintCode) codes.push(hintCode)
    return computeFitBox(shapes, codes)
  }, [shapes, start, target, avoid, attempts, hintCode])

  const viewBox = manualBox && manualBox.key === fitKey ? manualBox.box : fitBox

  if (failed || !shapes) {
    return (
      <div className="flex aspect-[1.45] w-full items-center justify-center rounded-md border border-[var(--ink-border)] bg-[var(--ink-bg)] text-xs text-[var(--ink-muted)]">
        {failed ? 'Map unavailable' : 'Loading map…'}
      </div>
    )
  }

  /** Zooms the SVG viewBox around its current center. */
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

  /** Starts a pan gesture on pointer down. */
  function onPointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, box: viewBox }
  }

  /** Updates the panned viewBox as the pointer moves. */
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

  /** Ends a pan gesture. */
  function onPointerUp(e: PointerEvent<SVGSVGElement>) {
    if (dragRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId)
      dragRef.current = null
    }
  }

  /** Formats the hover/tap tooltip text for a country code, masking unguessed outlines until hint 3. */
  function tooltipFor(code: string): string {
    const name = travleCountryName(code)
    if (code === start) return `${name} · Start`
    if (code === target) return `${name} · Target`
    if (avoidSet.has(code)) return `${name} · Avoid`
    if (attemptMap.has(code)) {
      return `${name} · ${connectedCodes.has(code) ? 'Connected' : 'Disconnected'}`
    }
    if (finished) return name
    return hintsUsed >= 3 ? travleCountryInitials(name) : '?'
  }

  const showAllOutlines = hintsUsed >= 2 || finished
  const entries = Object.entries(shapes)
  const activeCodes = new Set([start, target, ...avoidSet, ...attemptMap.keys()])
  const outlineCodes = new Set<string>()
  if (showAllOutlines) {
    for (const [code] of entries) {
      if (!activeCodes.has(code)) outlineCodes.add(code)
    }
  } else if (hintsUsed >= 1 && hintCode && !activeCodes.has(hintCode)) {
    outlineCodes.add(hintCode)
  }

  return (
    <div className="space-y-2">
      <div className="relative aspect-[1.45] w-full overflow-hidden rounded-md border border-[var(--ink-border)] bg-[#282828]/5 dark:bg-[#282828]">
        <svg
          ref={svgRef}
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          className="h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
          role="img"
          aria-label={`Route map from ${travleCountryName(start)} to ${travleCountryName(target)}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {entries.map(([code, shape]) => {
            if (!outlineCodes.has(code)) return null
            const isHintTarget = code === hintCode
            return (
              <path
                key={code}
                d={shape.d}
                fill="#504945"
                fillOpacity={isHintTarget ? 0.25 : 0.15}
                stroke={isHintTarget ? COLOR_HINT_STROKE : 'var(--ink-border)'}
                strokeWidth={isHintTarget ? Math.max(0.8, viewBox.w / 320) : Math.max(0.25, viewBox.w / 850)}
                vectorEffect="non-scaling-stroke"
                onPointerEnter={() => setHovered(code)}
                onPointerLeave={() => setHovered((cur) => (cur === code ? null : cur))}
                onClick={() => setHovered(code)}
              />
            )
          })}

          {entries.map(([code, shape]) => {
            if (!activeCodes.has(code)) return null
            const isConnected = connectedCodes.has(code)
            const isHidden = hiddenCodes.has(code)
            const fill =
              code === start
                ? COLOR_START
                : code === target
                  ? COLOR_TARGET
                  : avoidSet.has(code)
                    ? COLOR_AVOID
                    : isConnected
                      ? COLOR_CONNECTED
                      : COLOR_DISCONNECTED
            return (
              <path
                key={code}
                d={shape.d}
                fill={fill}
                fillOpacity={isHidden ? 0.2 : 1}
                stroke="#45403d"
                strokeWidth={Math.max(0.4, viewBox.w / 600)}
                vectorEffect="non-scaling-stroke"
                className={isConnected && !isHidden ? 'travle-country-connected' : undefined}
                onPointerEnter={() => setHovered(code)}
                onPointerLeave={() => setHovered((cur) => (cur === code ? null : cur))}
                onClick={() => setHovered(code)}
              />
            )
          })}
        </svg>

        <div className="absolute top-2 right-2 flex flex-col gap-1.5">
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => zoomBy(0.7)}
              aria-label="Zoom in"
              className="flex h-7 w-7 items-center justify-center rounded-t-lg border-2 border-[#857761] bg-[var(--ink-paper)]/90 text-sm font-bold text-[#857761] transition-colors hover:bg-[#857761] hover:text-white"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1.4)}
              aria-label="Zoom out"
              className="-mt-[2px] flex h-7 w-7 items-center justify-center rounded-b-lg border-2 border-[#857761] bg-[var(--ink-paper)]/90 text-sm font-bold text-[#857761] transition-colors hover:bg-[#857761] hover:text-white"
            >
              −
            </button>
          </div>
          <button
            type="button"
            onClick={() => setManualBox(null)}
            className="h-6 rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/90 px-1.5 text-[11px] font-medium hover:bg-[var(--ink-bg)]"
          >
            Fit
          </button>
        </div>

        <span className="pointer-events-none absolute bottom-1.5 left-2 text-lg font-bold tracking-tight opacity-15 select-none">
          travle
        </span>

        {hovered && (
          <div className="pointer-events-none absolute right-2 bottom-2 rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/95 px-2.5 py-1 text-xs font-medium shadow-sm">
            {tooltipFor(hovered)}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-muted)]">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR_START }} /> Start
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR_TARGET }} /> Target
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR_CONNECTED }} />{' '}
          Connected
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR_DISCONNECTED }} />{' '}
          Disconnected
        </span>
        {avoidSet.size > 0 && (
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR_AVOID }} /> Avoid
          </span>
        )}
      </div>
    </div>
  )
}
