'use client'

/**
 * Interactive SVG world map for Travle: projects equirectangular country paths into a route-centered
 * Lambert azimuthal equal-area projection with a curved lat/lon graticule, full-world pan/zoom bounds
 * computed from the projected shapes, progressive hint outlines, hidden-guess toggles, and hover tooltips.
 */

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { travleCountryName, type TravleAttempt } from '@/lib/travle'
import { travleCountryInitials } from './route-helpers'

type CountryShape = {
  d: string
  b: [number, number, number, number]
}

type ViewBox = { x: number; y: number; w: number; h: number }

const MAP_ASPECT = 1.45
const PROJ_R = 200
const MIN_FIT_W = 55
const ANTIPODE_JUMP = PROJ_R * 1.35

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

/** Projects (lon, lat) in degrees to Lambert azimuthal equal-area coordinates around (lon0, lat0). */
function projectPoint(lon: number, lat: number, lon0: number, lat0: number): [number, number] {
  const rad = Math.PI / 180
  const lam = lon * rad
  const phi = lat * rad
  const lam0 = lon0 * rad
  const phi0 = lat0 * rad
  const dLam = lam - lam0
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const cosPhi0 = Math.cos(phi0)
  const sinPhi0 = Math.sin(phi0)
  const denom = Math.max(0.02, 1 + sinPhi0 * sinPhi + cosPhi0 * cosPhi * Math.cos(dLam))
  const k = Math.sqrt(2 / denom)
  const x = PROJ_R * k * cosPhi * Math.sin(dLam)
  const y = -PROJ_R * k * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * Math.cos(dLam))
  return [x, y]
}

/** Re-projects an equirectangular 720x360 SVG path into the route-centered curved projection. */
function projectPath(d: string, lon0: number, lat0: number): CountryShape {
  const tokens = d.match(/[MLZ]|-?\d+(?:\.\d+)?/g)
  if (!tokens) return { d: '', b: [0, 0, 0, 0] }
  const out: string[] = []
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let prevX = 0
  let prevY = 0
  let cmd = 'M'
  let i = 0
  while (i < tokens.length) {
    const tok = tokens[i]!
    if (tok === 'M' || tok === 'L') {
      cmd = tok
      i += 1
      continue
    }
    if (tok === 'Z') {
      out.push('Z')
      i += 1
      continue
    }
    const ex = Number(tok)
    const ey = Number(tokens[i + 1])
    i += 2
    if (!Number.isFinite(ex) || !Number.isFinite(ey)) continue
    const lon = ex / 2 - 180
    const lat = 90 - ey / 2
    const [px, py] = projectPoint(lon, lat, lon0, lat0)
    if (px < minX) minX = px
    if (py < minY) minY = py
    if (px > maxX) maxX = px
    if (py > maxY) maxY = py
    const jump = cmd === 'L' && Math.hypot(px - prevX, py - prevY) > ANTIPODE_JUMP
    out.push(`${jump ? 'M' : cmd}${px.toFixed(1)},${py.toFixed(1)}`)
    prevX = px
    prevY = py
    cmd = 'L'
  }
  if (!Number.isFinite(minX)) return { d: '', b: [0, 0, 0, 0] }
  return { d: out.join(''), b: [minX, minY, maxX, maxY] }
}

/** Builds a curved lat/lon graticule path in the same projection. */
function buildGraticule(lon0: number, lat0: number): string {
  const parts: string[] = []
  const addLine = (pts: ReadonlyArray<[number, number]>) => {
    let prevX = 0
    let prevY = 0
    pts.forEach(([lon, lat], idx) => {
      const [px, py] = projectPoint(lon, lat, lon0, lat0)
      const jump = idx > 0 && Math.hypot(px - prevX, py - prevY) > ANTIPODE_JUMP
      parts.push(`${idx === 0 || jump ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`)
      prevX = px
      prevY = py
    })
  }
  for (let lon = -180; lon < 180; lon += 15) {
    const pts: [number, number][] = []
    for (let lat = -75; lat <= 75; lat += 5) pts.push([lon, lat])
    addLine(pts)
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const pts: [number, number][] = []
    for (let lon = -180; lon <= 180; lon += 5) pts.push([lon, lat])
    addLine(pts)
  }
  return parts.join('')
}

/** Clamps a 1.45:1 viewBox inside the full projected world bounds. */
function clampBox(box: ViewBox, world: ViewBox): ViewBox {
  const w = Math.max(20, Math.min(world.w, box.w))
  const h = w / MAP_ASPECT
  const x = Math.max(world.x, Math.min(world.x + world.w - w, box.x))
  const y = Math.max(world.y, Math.min(world.y + world.h - h, box.y))
  return { x, y, w, h }
}

/** Computes a padded 1.45:1 viewBox covering the given country codes. */
function computeFitBox(shapes: Record<string, CountryShape>, codes: readonly string[], world: ViewBox): ViewBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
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
  if (!found) return world
  const spanW = maxX - minX
  const spanH = maxY - minY
  const w = Math.max(MIN_FIT_W, spanW * 1.55, spanH * MAP_ASPECT * 1.55)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return clampBox({ x: cx - w / 2, y: cy - w / (2 * MAP_ASPECT), w, h: w / MAP_ASPECT }, world)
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
  const touchRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ d: number; box: ViewBox } | null>(null)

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

  const { shapes, worldBox, graticule } = useMemo(() => {
    if (!rawShapes) return { shapes: null, worldBox: { x: -400, y: -276, w: 800, h: 552 }, graticule: '' }
    const sBox = rawShapes[start]?.b
    const tBox = rawShapes[target]?.b
    const refBoxes = [sBox, tBox].filter((b): b is [number, number, number, number] => Boolean(b))
    const cx = refBoxes.length ? refBoxes.reduce((sum, b) => sum + (b[0] + b[2]) / 2, 0) / refBoxes.length : 360
    const cy = refBoxes.length ? refBoxes.reduce((sum, b) => sum + (b[1] + b[3]) / 2, 0) / refBoxes.length : 180
    const lon0 = cx / 2 - 180
    const lat0 = Math.max(-70, Math.min(70, 90 - cy / 2))

    const projected: Record<string, CountryShape> = {}
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const [code, raw] of Object.entries(rawShapes)) {
      const p = projectPath(raw.d, lon0, lat0)
      projected[code] = p
      if (p.b[0] < minX) minX = p.b[0]
      if (p.b[1] < minY) minY = p.b[1]
      if (p.b[2] > maxX) maxX = p.b[2]
      if (p.b[3] > maxY) maxY = p.b[3]
    }
    const pad = 24
    const spanW = maxX - minX + pad * 2
    const spanH = maxY - minY + pad * 2
    const w = Math.max(spanW, spanH * MAP_ASPECT)
    const h = w / MAP_ASPECT
    const wcx = (minX + maxX) / 2
    const wcy = (minY + maxY) / 2
    return {
      shapes: projected,
      worldBox: { x: wcx - w / 2, y: wcy - h / 2, w, h },
      graticule: buildGraticule(lon0, lat0),
    }
  }, [rawShapes, start, target])

  const attemptMap = useMemo(() => new Map(attempts.map((a) => [a.code, a])), [attempts])
  const avoidSet = useMemo(() => new Set(avoid ?? []), [avoid])

  const fitKey = `${start}|${target}|${attempts.length}|${hintCode ?? ''}`
  const fitBox = useMemo(() => {
    if (!shapes) return worldBox
    const codes = [start, target, ...(avoid ?? []), ...attempts.map((a) => a.code)]
    if (hintCode) codes.push(hintCode)
    return computeFitBox(shapes, codes, worldBox)
  }, [shapes, worldBox, start, target, avoid, attempts, hintCode])

  const viewBox = manualBox && manualBox.key === fitKey ? manualBox.box : fitBox

  if (failed || !shapes) {
    return (
      <div className="flex aspect-[1.45] w-full items-center justify-center rounded-md border border-[var(--ink-border)] bg-[var(--ink-bg)] text-xs text-[var(--ink-muted)]">
        {failed ? 'Map unavailable' : 'Loading map…'}
      </div>
    )
  }

  /** Zooms the SVG viewBox (or the box a pinch started from) around its center. */
  function zoomBy(factor: number, from = viewBox) {
    const nextW = Math.max(20, Math.min(worldBox.w, from.w * factor))
    const nextH = nextW / MAP_ASPECT
    const cx = from.x + from.w / 2
    const cy = from.y + from.h / 2
    setManualBox({
      key: fitKey,
      box: clampBox({ x: cx - nextW / 2, y: cy - nextH / 2, w: nextW, h: nextH }, worldBox),
    })
  }

  /** Measures the distance between the first 2 fingers on the map. */
  const spread = () => {
    const [a, b] = [...touchRef.current.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  /** Starts a pan with 1 pointer, or a pinch zoom once a second finger lands. */
  function onPointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    touchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touchRef.current.size === 2) {
      dragRef.current = null
      pinchRef.current = { d: spread(), box: viewBox }
    } else dragRef.current = { x: e.clientX, y: e.clientY, box: viewBox }
  }

  /** Pans with 1 pointer, or zooms by how far 2 fingers spread from where the pinch began. */
  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    if (touchRef.current.has(e.pointerId)) touchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pinch = pinchRef.current
    if (pinch && touchRef.current.size === 2) {
      const d = spread()
      if (d > 0 && pinch.d > 0) zoomBy(pinch.d / d, pinch.box)
      return
    }
    const drag = dragRef.current
    const svg = svgRef.current
    if (!drag || !svg) return
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const dx = ((e.clientX - drag.x) / rect.width) * drag.box.w
    const dy = ((e.clientY - drag.y) / rect.height) * drag.box.h
    setManualBox({
      key: fitKey,
      box: clampBox({ ...drag.box, x: drag.box.x - dx, y: drag.box.y - dy }, worldBox),
    })
  }

  /** Ends a pan or pinch. A finger left on the map after a pinch pans on from where it is, without a jump. */
  function onPointerUp(e: PointerEvent<SVGSVGElement>) {
    touchRef.current.delete(e.pointerId)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    pinchRef.current = null
    const [rest] = [...touchRef.current.values()]
    dragRef.current = rest ? { x: rest.x, y: rest.y, box: viewBox } : null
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
      <div className="relative aspect-[1.45] w-full overflow-hidden rounded-md border border-[var(--ink-border)] bg-[#2c2b25]">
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
          {/* Curved lat/lon graticule */}
          <path
            d={graticule}
            fill="none"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth={Math.max(0.4, viewBox.w / 700)}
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
              className="flex h-10 w-10 items-center justify-center rounded-t-lg border-2 border-[#857761] bg-[var(--ink-paper)]/90 text-xl font-bold text-[#857761] transition-colors hover:bg-[#857761] hover:text-white"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1.4)}
              aria-label="Zoom out"
              className="-mt-[2px] flex h-10 w-10 items-center justify-center rounded-b-lg border-2 border-[#857761] bg-[var(--ink-paper)]/90 text-xl font-bold text-[#857761] transition-colors hover:bg-[#857761] hover:text-white"
            >
              −
            </button>
          </div>
        </div>

        <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-2 select-none">
          <span className="text-lg font-bold tracking-tight opacity-25">travle</span>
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
