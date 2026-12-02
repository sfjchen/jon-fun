'use client'

/**
 * Interactive SVG world map for Travle: re-projects world country paths into a Lambert Azimuthal Equal-Area
 * projection centered on the route so high-latitude countries keep their proportions and graticule lines curve
 * like travle.earth, while keeping the full world reachable by pan and zoom.
 */

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { travleCountryName, type TravleAttempt } from '@/lib/travle'
import { travleCountryInitials } from './route-helpers'

type CountryShape = {
  d: string
  b: [number, number, number, number]
}

type ProjectedShape = {
  d: string
  b: [number, number, number, number]
}

type ViewBox = { x: number; y: number; w: number; h: number }

const ASPECT = 1.45
const PROJ_R = 100
const WORLD_BOX: ViewBox = { x: -205, y: -205 / ASPECT, w: 410, h: 410 / ASPECT }
const MIN_FIT_W = 28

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

/** Projects (lon, lat) in degrees into Lambert Azimuthal Equal-Area coordinates around (lon0, lat0) in radians. */
function projectPoint(lonDeg: number, latDeg: number, lon0: number, lat0: number): [number, number] {
  const lon = (lonDeg * Math.PI) / 180
  const lat = (latDeg * Math.PI) / 180
  const dLon = lon - lon0
  const sinLat0 = Math.sin(lat0)
  const cosLat0 = Math.cos(lat0)
  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const cosC = Math.max(-0.96, sinLat0 * sinLat + cosLat0 * cosLat * Math.cos(dLon))
  const k = Math.sqrt(2 / (1 + cosC))
  const x = PROJ_R * k * cosLat * Math.sin(dLon)
  const y = -PROJ_R * k * (cosLat0 * sinLat - sinLat0 * cosLat * Math.cos(dLon))
  return [x, y]
}

/** Re-projects an equirectangular 720x360 SVG path string (M/L/Z) into Lambert Azimuthal Equal-Area. */
function projectPath(d: string, lon0: number, lat0: number): ProjectedShape {
  let out = ''
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const tokens = d.match(/[MLZ]|-?\d+(?:\.\d+)?/g)
  if (!tokens) return { d: '', b: [0, 0, 0, 0] }
  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]!
    if (t === 'Z') {
      out += 'Z'
      i++
    } else if (t === 'M' || t === 'L') {
      const ex = Number(tokens[i + 1])
      const ey = Number(tokens[i + 2])
      const [px, py] = projectPoint(ex / 2 - 180, 90 - ey / 2, lon0, lat0)
      if (px < minX) minX = px
      if (py < minY) minY = py
      if (px > maxX) maxX = px
      if (py > maxY) maxY = py
      out += `${t}${px.toFixed(1)},${py.toFixed(1)}`
      i += 3
    } else {
      i++
    }
  }
  return {
    d: out,
    b: Number.isFinite(minX) ? [minX, minY, maxX, maxY] : [0, 0, 0, 0],
  }
}

/** Builds curved graticule meridian and parallel SVG paths for the active projection center. */
function buildGraticule(lon0: number, lat0: number): string {
  const parts: string[] = []
  const appendLine = (pts: [number, number][]) => {
    let prev: [number, number] | null = null
    for (const pt of pts) {
      if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 75) prev = null
      parts.push(`${prev ? 'L' : 'M'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`)
      prev = pt
    }
  }
  for (let lon = -180; lon < 180; lon += 20) {
    const pts: [number, number][] = []
    for (let lat = -80; lat <= 80; lat += 5) pts.push(projectPoint(lon, lat, lon0, lat0))
    appendLine(pts)
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const pts: [number, number][] = []
    for (let lon = -180; lon <= 180; lon += 5) pts.push(projectPoint(lon, lat, lon0, lat0))
    appendLine(pts)
  }
  return parts.join('')
}

/** Clamps a 1.45:1 viewBox inside the projected world bounds. */
function clampBox(box: ViewBox): ViewBox {
  const w = Math.max(8, Math.min(WORLD_BOX.w, box.w))
  const h = w / ASPECT
  const x = Math.max(WORLD_BOX.x, Math.min(WORLD_BOX.x + WORLD_BOX.w - w, box.x))
  const y = Math.max(WORLD_BOX.y, Math.min(WORLD_BOX.y + WORLD_BOX.h - h, box.y))
  return { x, y, w, h }
}

/** Computes a padded 1.45:1 viewBox covering the given projected country codes. */
function computeFitBox(shapes: Record<string, ProjectedShape>, codes: readonly string[]): ViewBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const code of codes) {
    const shape = shapes[code]
    if (!shape) continue
    const [x0, y0, x1, y1] = shape.b
    if (x0 < minX) minX = x0
    if (y0 < minY) minY = y0
    if (x1 > maxX) maxX = x1
    if (y1 > maxY) maxY = y1
  }
  if (!Number.isFinite(minX)) return WORLD_BOX
  const spanW = maxX - minX
  const spanH = maxY - minY
  if (spanW > 220) return WORLD_BOX
  const w = Math.max(MIN_FIT_W, spanW * 1.42, spanH * ASPECT * 1.42)
  const h = w / ASPECT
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
  const [rawShapes, setRawShapes] = useState<Record<string, CountryShape> | null>(null)
  const [failed, setFailed] = useState(false)
  const [manualBox, setManualBox] = useState<{ key: string; box: ViewBox } | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)

  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ x: number; y: number; box: ViewBox } | null>(null)

  useEffect(() => {
    let active = true
    loadShapes()
      .then((data) => {
        if (active) setRawShapes(data)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [])

  const { shapes, graticule } = useMemo(() => {
    if (!rawShapes) return { shapes: null, graticule: '' }
    const sBox = rawShapes[start]?.b ?? rawShapes[target]?.b
    const lonDeg = sBox ? (sBox[0] + sBox[2]) / 4 - 180 : 0
    const latDeg = sBox ? 90 - (sBox[1] + sBox[3]) / 4 : 20
    const lon0 = (lonDeg * Math.PI) / 180
    const lat0 = (latDeg * Math.PI) / 180
    const projected: Record<string, ProjectedShape> = {}
    for (const [code, shape] of Object.entries(rawShapes)) {
      projected[code] = projectPath(shape.d, lon0, lat0)
    }
    return { shapes: projected, graticule: buildGraticule(lon0, lat0) }
  }, [rawShapes, start, target])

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
      <div className="flex aspect-[1.45] w-full items-center justify-center rounded-md border border-[var(--ink-border)] bg-[#35342f] text-xs text-[var(--ink-muted)]">
        {failed ? 'Map unavailable' : 'Loading map…'}
      </div>
    )
  }

  /** Zooms the SVG viewBox around its current center. */
  function zoomBy(factor: number) {
    const nextW = Math.max(8, Math.min(WORLD_BOX.w, viewBox.w * factor))
    const nextH = nextW / ASPECT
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
    <div>
      <div className="relative aspect-[1.45] w-full overflow-hidden rounded-md border border-[var(--ink-border)] bg-[#35342f]">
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
          {/* Curved graticule lines */}
          <path
            d={graticule}
            fill="none"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth={0.75}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />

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
                strokeWidth={isHintTarget ? 1.5 : 0.6}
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
                strokeWidth={0.85}
                vectorEffect="non-scaling-stroke"
                className={isConnected && !isHidden ? 'travle-country-connected' : undefined}
                onPointerEnter={() => setHovered(code)}
                onPointerLeave={() => setHovered((cur) => (cur === code ? null : cur))}
                onClick={() => setHovered(code)}
              />
            )
          })}
        </svg>

        <div className="absolute top-2.5 right-2.5 flex flex-col">
          <button
            type="button"
            onClick={() => zoomBy(0.7)}
            aria-label="Zoom in"
            className="flex h-8 w-8 items-center justify-center rounded-t-lg border-2 border-[#857761] bg-[#2c2b25]/90 text-base font-bold text-[#857761] transition-colors hover:bg-[#857761] hover:text-white"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1.4)}
            aria-label="Zoom out"
            className="-mt-[2px] flex h-8 w-8 items-center justify-center rounded-b-lg border-2 border-[#857761] bg-[#2c2b25]/90 text-base font-bold text-[#857761] transition-colors hover:bg-[#857761] hover:text-white"
          >
            −
          </button>
        </div>

        <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-2 select-none">
          <span className="text-lg font-bold tracking-tight opacity-20">travle</span>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#7daea3] text-xs text-[#7daea3]">
            ⚡
          </span>
        </div>

        {hovered && (
          <div className="pointer-events-none absolute right-2 bottom-2 rounded-md border border-[var(--ink-border)] bg-[var(--ink-paper)]/95 px-2.5 py-1 text-xs font-medium shadow-sm">
            {tooltipFor(hovered)}
          </div>
        )}
      </div>
    </div>
  )
}
