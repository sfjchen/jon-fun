'use client'

/**
 * Interactive 3D orthographic globe for MapTap rendered on an HTML5 canvas using the shared
 * Natural Earth world-lo.json basemap. Supports drag-to-rotate, wheel/button zoom, click-to-pin,
 * great-circle reveal arc, and a separate control bar that never covers the globe.
 */

import { useEffect, useRef, useState } from 'react'
import type { Pin } from '@/lib/artifact-scoring'

type Basemap = {
  land?: { type: 'MultiPolygon'; coordinates: number[][][][] }
  lakes?: { type: 'MultiPolygon'; coordinates: number[][][][] }
  borders?: { type: 'MultiLineString'; coordinates: number[][][] }
}

const DEG = Math.PI / 180
const RAD = 180 / Math.PI
const MIN_ZOOM = 1
const MAX_ZOOM = 8

let cachedWorld: Promise<Basemap> | null = null

/** Loads and caches the low-detail Natural Earth basemap for the globe. */
function loadWorld(): Promise<Basemap> {
  return (cachedWorld ??= fetch('/maps/basemap/world-lo.json')
    .then((r) => {
      if (!r.ok) throw new Error('Map unavailable')
      return r.json() as Promise<Basemap>
    })
    .catch((err) => {
      cachedWorld = null
      throw err
    }))
}

/** Projects geographic (lat, lon) onto an orthographic sphere centered at (lat0, lon0). */
function projectOrtho(
  lat: number,
  lon: number,
  lat0: number,
  lon0: number,
  cx: number,
  cy: number,
  r: number,
): { x: number; y: number; visible: boolean; cosC: number } {
  const phi = lat * DEG
  const phi0 = lat0 * DEG
  const dLam = (lon - lon0) * DEG
  const sinPhi = Math.sin(phi)
  const cosPhi = Math.cos(phi)
  const sinPhi0 = Math.sin(phi0)
  const cosPhi0 = Math.cos(phi0)
  const cosC = sinPhi0 * sinPhi + cosPhi0 * cosPhi * Math.cos(dLam)
  const x = cx + r * cosPhi * Math.sin(dLam)
  const y = cy - r * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * Math.cos(dLam))
  return { x, y, visible: cosC >= 0, cosC }
}

/** Inverse-projects a canvas (x, y) point back to geographic (lat, lon) on the orthographic sphere. */
function invertOrtho(
  x: number,
  y: number,
  lat0: number,
  lon0: number,
  cx: number,
  cy: number,
  r: number,
): Pin | null {
  const dx = (x - cx) / r
  const dy = (cy - y) / r
  const rho = Math.hypot(dx, dy)
  if (rho > 1) return null
  if (rho < 1e-6) return { lat: lat0, lon: lon0 }
  const c = Math.asin(Math.min(1, rho))
  const sinC = Math.sin(c)
  const cosC = Math.cos(c)
  const phi0 = lat0 * DEG
  const sinPhi0 = Math.sin(phi0)
  const cosPhi0 = Math.cos(phi0)
  const phi = Math.asin(cosC * sinPhi0 + (dy * sinC * cosPhi0) / rho)
  const lam = lon0 * DEG + Math.atan2(dx * sinC, rho * cosPhi0 * cosC - dy * sinPhi0 * sinC)
  let lon = lam * RAD
  while (lon > 180) lon -= 360
  while (lon < -180) lon += 360
  return { lat: Math.max(-90, Math.min(90, phi * RAD)), lon }
}

/** Draws a single ring or polyline on the orthographic globe, clipping segments on the far side. */
function traceRing(
  ctx: CanvasRenderingContext2D,
  coords: readonly number[][],
  lat0: number,
  lon0: number,
  cx: number,
  cy: number,
  r: number,
) {
  let penDown = false
  for (let i = 0; i < coords.length; i++) {
    const pt = coords[i]!
    const p = projectOrtho(pt[1]!, pt[0]!, lat0, lon0, cx, cy, r)
    if (p.cosC >= -0.05) {
      if (!penDown) {
        ctx.moveTo(p.x, p.y)
        penDown = true
      } else {
        ctx.lineTo(p.x, p.y)
      }
    } else {
      penDown = false
    }
  }
}

export default function MapTapGlobe({
  pin,
  onChange,
  target,
}: {
  pin: Pin | null
  onChange: (p: Pin) => void
  target?: Pin | undefined
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [world, setWorld] = useState<Basemap | null>(null)
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState({ lat: 20, lon: 0, zoom: 1 })
  const [pannedTarget, setPannedTarget] = useState<Pin | undefined>(undefined)
  const dragRef = useRef<{
    id: number
    startX: number
    startY: number
    lastX: number
    lastY: number
    moved: boolean
  } | null>(null)

  const autoCenter = Boolean(target && pannedTarget !== target)
  const activeLat = autoCenter && target ? target.lat : view.lat
  const activeLon = autoCenter && target ? target.lon : view.lon
  const activeZoom = autoCenter ? Math.max(view.zoom, 1.8) : view.zoom

  useEffect(() => {
    let dead = false
    loadWorld()
      .then((data) => {
        if (!dead) setWorld(data)
      })
      .catch(() => {
        if (!dead) setFailed(true)
      })
    return () => {
      dead = true
    }
  }, [])

  // Redraws the orthographic globe whenever view, basemap, pin, or target changes.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(240, Math.round(rect.width))
    const h = Math.max(240, Math.round(rect.height))
    canvas.width = w * dpr
    canvas.height = h * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w / 2
    const cy = h / 2
    const r = Math.min(w, h) * 0.44 * activeZoom

    ctx.fillStyle = '#000011'
    ctx.fillRect(0, 0, w, h)

    // Ocean disc + subtle cyan atmosphere rim
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = '#0a1f36'
    ctx.fill()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = 'rgba(68, 248, 251, 0.35)'
    ctx.stroke()
    ctx.clip()

    // Graticule every 30 degrees
    ctx.strokeStyle = 'rgba(68, 248, 251, 0.08)'
    ctx.lineWidth = 0.75
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath()
      const pts: number[][] = []
      for (let lon = -180; lon <= 180; lon += 6) pts.push([lon, lat])
      traceRing(ctx, pts, activeLat, activeLon, cx, cy, r)
      ctx.stroke()
    }
    for (let lon = -180; lon < 180; lon += 30) {
      ctx.beginPath()
      const pts: number[][] = []
      for (let lat = -90; lat <= 90; lat += 6) pts.push([lon, lat])
      traceRing(ctx, pts, activeLat, activeLon, cx, cy, r)
      ctx.stroke()
    }

    if (world?.land) {
      ctx.fillStyle = '#1b3b55'
      ctx.strokeStyle = 'rgba(68, 248, 251, 0.38)'
      ctx.lineWidth = 0.75
      ctx.beginPath()
      for (const poly of world.land.coordinates) {
        if (poly[0]) traceRing(ctx, poly[0], activeLat, activeLon, cx, cy, r)
      }
      ctx.fill()
      ctx.stroke()
    }

    if (world?.lakes) {
      ctx.fillStyle = '#0a1f36'
      ctx.beginPath()
      for (const poly of world.lakes.coordinates) {
        if (poly[0]) traceRing(ctx, poly[0], activeLat, activeLon, cx, cy, r)
      }
      ctx.fill()
    }

    if (world?.borders) {
      ctx.strokeStyle = 'rgba(153, 248, 251, 0.22)'
      ctx.lineWidth = 0.6
      ctx.beginPath()
      for (const line of world.borders.coordinates) {
        traceRing(ctx, line, activeLat, activeLon, cx, cy, r)
      }
      ctx.stroke()
    }

    // Great-circle arc between guess and target on reveal
    if (pin && target) {
      const steps = 40
      const phi1 = pin.lat * DEG
      const lam1 = pin.lon * DEG
      const phi2 = target.lat * DEG
      const lam2 = target.lon * DEG
      const d = 2 * Math.asin(
        Math.sqrt(
          Math.sin((phi2 - phi1) / 2) ** 2 +
            Math.cos(phi1) * Math.cos(phi2) * Math.sin((lam2 - lam1) / 2) ** 2,
        ),
      )
      if (d > 1e-4) {
        ctx.save()
        ctx.strokeStyle = '#ffb86c'
        ctx.lineWidth = 2
        ctx.setLineDash([5, 5])
        ctx.beginPath()
        let started = false
        for (let i = 0; i <= steps; i++) {
          const f = i / steps
          const a = Math.sin((1 - f) * d) / Math.sin(d)
          const b = Math.sin(f * d) / Math.sin(d)
          const x = a * Math.cos(phi1) * Math.cos(lam1) + b * Math.cos(phi2) * Math.cos(lam2)
          const y = a * Math.cos(phi1) * Math.sin(lam1) + b * Math.cos(phi2) * Math.sin(lam2)
          const z = a * Math.sin(phi1) + b * Math.sin(phi2)
          const lat = Math.atan2(z, Math.hypot(x, y)) * RAD
          const lon = Math.atan2(y, x) * RAD
          const pt = projectOrtho(lat, lon, activeLat, activeLon, cx, cy, r)
          if (pt.visible) {
            if (!started) {
              ctx.moveTo(pt.x, pt.y)
              started = true
            } else {
              ctx.lineTo(pt.x, pt.y)
            }
          } else {
            started = false
          }
        }
        ctx.stroke()
        ctx.restore()
      }
    }

    const drawMarker = (loc: Pin, fill: string) => {
      const pt = projectOrtho(loc.lat, loc.lon, activeLat, activeLon, cx, cy, r)
      if (!pt.visible) return
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2)
      ctx.fillStyle = fill
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
    }

    if (pin) drawMarker(pin, '#ff6b35')
    if (target) drawMarker(target, '#4bd88a')

    ctx.restore()
  }, [world, activeLat, activeLon, activeZoom, pin, target])

  const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z))

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#44f8fb]/25 bg-[#0a1622] px-2.5 py-1.5 text-xs text-[#99f8fb]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Zoom in globe"
            onClick={() => {
              setPannedTarget(target)
              setView({ lat: activeLat, lon: activeLon, zoom: clampZoom(activeZoom * 1.35) })
            }}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#44f8fb]/35 font-bold hover:bg-[#44f8fb]/15"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out globe"
            onClick={() => {
              setPannedTarget(target)
              setView({ lat: activeLat, lon: activeLon, zoom: clampZoom(activeZoom / 1.35) })
            }}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#44f8fb]/35 font-bold hover:bg-[#44f8fb]/15"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => {
              setPannedTarget(target)
              setView({ lat: 20, lon: 0, zoom: 1 })
            }}
            className="cursor-pointer rounded border border-[#44f8fb]/35 px-2 py-1 font-medium hover:bg-[#44f8fb]/15"
          >
            Reset
          </button>
        </div>
        <span className="font-mono text-[11px] text-[#99f8fb]/80">
          {activeZoom.toFixed(1)}× · drag to spin · tap to pin
        </span>
      </div>

      <div className="anthro-map relative h-[300px] overflow-hidden rounded-lg border border-[#44f8fb]/40 bg-[#000011] sm:h-[400px]">
        <canvas
          ref={canvasRef}
          role="application"
          aria-label="Interactive 3D globe. Drag to rotate, scroll to zoom, click to place a pin."
          className="block h-full w-full cursor-crosshair touch-none select-none"
          onPointerDown={(e) => {
            dragRef.current = {
              id: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              lastX: e.clientX,
              lastY: e.clientY,
              moved: false,
            }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const d = dragRef.current
            if (!d || d.id !== e.pointerId) return
            const dx = e.clientX - d.lastX
            const dy = e.clientY - d.lastY
            if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 5) d.moved = true
            d.lastX = e.clientX
            d.lastY = e.clientY
            if (!d.moved) return
            setPannedTarget(target)
            const sens = 0.35 / activeZoom
            setView((v) => {
              const baseLat = target && pannedTarget !== target ? target.lat : v.lat
              const baseLon = target && pannedTarget !== target ? target.lon : v.lon
              const baseZoom = target && pannedTarget !== target ? Math.max(v.zoom, 1.8) : v.zoom
              let lon = baseLon - dx * sens
              while (lon > 180) lon -= 360
              while (lon < -180) lon += 360
              return { lat: Math.max(-85, Math.min(85, baseLat + dy * sens)), lon, zoom: baseZoom }
            })
          }}
          onPointerUp={(e) => {
            const d = dragRef.current
            dragRef.current = null
            if (!d || d.id !== e.pointerId || d.moved || target) return
            const rect = e.currentTarget.getBoundingClientRect()
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top
            const r = Math.min(rect.width, rect.height) * 0.44 * activeZoom
            const hit = invertOrtho(x, y, activeLat, activeLon, rect.width / 2, rect.height / 2, r)
            if (hit) onChange(hit)
          }}
          onWheel={(e) => {
            e.preventDefault()
            setPannedTarget(target)
            const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
            setView({ lat: activeLat, lon: activeLon, zoom: clampZoom(activeZoom * factor) })
          }}
        />
        {failed && (
          <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-[#99f8fb]">
            Globe unavailable.
          </p>
        )}
      </div>
    </div>
  )
}
