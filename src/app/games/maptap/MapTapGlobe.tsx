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
let cachedTexture: Promise<ImageData> | null = null

/** Loads and caches the low-detail Natural Earth basemap for country borders and fallback land. */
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

/** Loads and caches the public-domain NASA Blue Marble equirectangular texture as ImageData. */
function loadBlueMarble(): Promise<ImageData> {
  return (cachedTexture ??= new Promise<ImageData>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const off = document.createElement('canvas')
      off.width = img.naturalWidth
      off.height = img.naturalHeight
      const octx = off.getContext('2d')
      if (!octx) return reject(new Error('No 2d context'))
      octx.drawImage(img, 0, 0)
      resolve(octx.getImageData(0, 0, off.width, off.height))
    }
    img.onerror = () => reject(new Error('Texture unavailable'))
    // NASA Blue Marble (public domain), Wikimedia Commons "Whole world - land and oceans.jpg" scaled to 2048 x 1024.
    img.src = '/maps/blue-marble.jpg'
  })).catch((err) => {
    cachedTexture = null
    throw err
  })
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
function invertOrtho(x: number, y: number, lat0: number, lon0: number, cx: number, cy: number, r: number): Pin | null {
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

/** Draws a closed polygon ring on the orthographic globe, clamping back-hemisphere points to the rim. */
function traceRing(
  ctx: CanvasRenderingContext2D,
  coords: readonly number[][],
  lat0: number,
  lon0: number,
  cx: number,
  cy: number,
  r: number,
  isPolygon = true,
) {
  let penDown = false
  for (let i = 0; i < coords.length; i++) {
    const pt = coords[i]!
    const p = projectOrtho(pt[1]!, pt[0]!, lat0, lon0, cx, cy, r)
    if (!isPolygon) {
      if (p.cosC >= 0) {
        if (!penDown) {
          ctx.moveTo(p.x, p.y)
          penDown = true
        } else {
          ctx.lineTo(p.x, p.y)
        }
      } else {
        penDown = false
      }
      continue
    }
    let px = p.x
    let py = p.y
    if (p.cosC < 0) {
      const dx = px - cx
      const dy = py - cy
      const len = Math.hypot(dx, dy)
      if (len > 1e-4) {
        px = cx + (dx / len) * r
        py = cy + (dy / len) * r
      }
    }
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  if (isPolygon && coords.length > 0) ctx.closePath()
}

/** Renders the globe and converts pointer positions into geographic guesses. */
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
  const sphereBufRef = useRef<HTMLCanvasElement | null>(null)
  const sphereImgRef = useRef<ImageData | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [world, setWorld] = useState<Basemap | null>(null)
  const [texture, setTexture] = useState<ImageData | null>(null)
  const [failed, setFailed] = useState(false)
  // A phone opens close in on the Americas, the globe wider than the screen, as maptap.gg does. Wider screens see more.
  const [view, setView] = useState(() => ({
    lat: 28,
    lon: -88,
    zoom: typeof window !== 'undefined' && window.innerWidth < 640 ? 2.4 : 1.4,
  }))
  const touchRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ d: number; zoom: number } | null>(null)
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
    loadBlueMarble()
      .then((img) => {
        if (!dead) setTexture(img)
      })
      .catch(() => {})
    return () => {
      dead = true
    }
  }, [])

  // Keeps the backing canvas in step with the layout when the viewport changes.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  // Redraws the orthographic globe whenever size, view, basemap, pin, or target changes.
  useEffect(() => {
    const canvas = canvasRef.current
    const { width: w, height: h } = size
    if (!canvas || !w || !h) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w / 2
    const cy = h / 2
    const r = Math.min(w, h) * 0.44 * activeZoom

    ctx.fillStyle = '#000011'
    ctx.fillRect(0, 0, w, h)

    // Subtle starry space field
    ctx.fillStyle = '#ffffff'
    for (let i = 0; i < 110; i++) {
      const sx = (((i * 197 + 31) % 997) / 997) * w
      const sy = (((i * 313 + 73) % 991) / 991) * h
      const alpha = 0.15 + ((i * 53) % 10) * 0.055
      const sz = i % 11 === 0 ? 2 : 1.2
      ctx.globalAlpha = alpha
      ctx.fillRect(sx, sy, sz, sz)
    }
    ctx.globalAlpha = 1

    // Outer cyan atmosphere glow
    const halo = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, r * 1.1)
    halo.addColorStop(0, 'rgba(68, 248, 251, 0.22)')
    halo.addColorStop(1, 'rgba(68, 248, 251, 0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(cx, cy, r * 1.1, 0, Math.PI * 2)
    ctx.fill()

    // Ocean disc + subtle cyan atmosphere rim
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    const oceanGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r)
    oceanGrad.addColorStop(0, '#0c3063')
    oceanGrad.addColorStop(0.7, '#061a3b')
    oceanGrad.addColorStop(1, '#020b1f')
    ctx.fillStyle = oceanGrad
    ctx.fill()
    ctx.clip()

    if (texture) {
      const bufSize = Math.max(200, Math.min(420, Math.round(r * 2)))
      const buf = (sphereBufRef.current ??= document.createElement('canvas'))
      if (buf.width !== bufSize || buf.height !== bufSize) {
        buf.width = bufSize
        buf.height = bufSize
      }
      const bctx = buf.getContext('2d')
      if (bctx) {
        // Reuses 1 pixel buffer per size, since a drag redraws the globe on every move.
        if (sphereImgRef.current?.width !== bufSize) sphereImgRef.current = bctx.createImageData(bufSize, bufSize)
        const out = sphereImgRef.current
        const dst = out.data
        const src = texture.data
        const tw = texture.width
        const th = texture.height
        const half = bufSize / 2
        const phi0 = activeLat * DEG
        const lam0 = activeLon * DEG
        const sinPhi0 = Math.sin(phi0)
        const cosPhi0 = Math.cos(phi0)
        for (let py = 0; py < bufSize; py++) {
          const dy = (half - py) / half
          for (let px = 0; px < bufSize; px++) {
            const dx = (px - half) / half
            const rho2 = dx * dx + dy * dy
            if (rho2 > 1) continue
            const rho = Math.sqrt(rho2)
            let phi: number
            let lam: number
            if (rho < 1e-6) {
              phi = phi0
              lam = lam0
            } else {
              const c = Math.asin(rho)
              const sinC = Math.sin(c)
              const cosC = Math.cos(c)
              phi = Math.asin(cosC * sinPhi0 + (dy * sinC * cosPhi0) / rho)
              lam = lam0 + Math.atan2(dx * sinC, rho * cosPhi0 * cosC - dy * sinPhi0 * sinC)
            }
            let lonDeg = (lam * RAD) % 360
            if (lonDeg > 180) lonDeg -= 360
            if (lonDeg < -180) lonDeg += 360
            const latDeg = phi * RAD
            const tx = Math.min(tw - 1, Math.max(0, Math.floor(((lonDeg + 180) / 360) * tw)))
            const ty = Math.min(th - 1, Math.max(0, Math.floor(((90 - latDeg) / 180) * th)))
            const si = (ty * tw + tx) * 4
            const di = (py * bufSize + px) * 4
            const shade = 0.72 + 0.28 * Math.sqrt(Math.max(0, 1 - rho2))
            dst[di] = src[si]! * shade
            dst[di + 1] = src[si + 1]! * shade
            dst[di + 2] = src[si + 2]! * shade
            dst[di + 3] = 255
          }
        }
        bctx.putImageData(out, 0, 0)
        ctx.drawImage(buf, cx - r, cy - r, r * 2, r * 2)
      }
    } else if (world?.land) {
      const landGrad = ctx.createLinearGradient(cx, cy - r, cx, cy + r)
      landGrad.addColorStop(0, '#3a6e29')
      landGrad.addColorStop(0.5, '#4b7328')
      landGrad.addColorStop(1, '#6f6b36')
      ctx.fillStyle = landGrad
      ctx.strokeStyle = 'rgba(0, 0, 17, 0.75)'
      ctx.lineWidth = 0.8
      ctx.beginPath()
      for (const poly of world.land.coordinates) {
        if (poly[0]) traceRing(ctx, poly[0], activeLat, activeLon, cx, cy, r, true)
      }
      ctx.fill()
      ctx.stroke()

      if (world?.lakes) {
        ctx.fillStyle = '#072047'
        ctx.beginPath()
        for (const poly of world.lakes.coordinates) {
          if (poly[0]) traceRing(ctx, poly[0], activeLat, activeLon, cx, cy, r, true)
        }
        ctx.fill()
      }
    }

    if (world?.borders) {
      ctx.strokeStyle = texture ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 17, 0.55)'
      ctx.lineWidth = 0.6
      ctx.beginPath()
      for (const line of world.borders.coordinates) {
        traceRing(ctx, line, activeLat, activeLon, cx, cy, r, false)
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
      const d =
        2 *
        Math.asin(
          Math.sqrt(
            Math.sin((phi2 - phi1) / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin((lam2 - lam1) / 2) ** 2,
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
  }, [size, world, texture, activeLat, activeLon, activeZoom, pin, target])

  return (
    <div className="maptap-globe anthro-map relative w-full overflow-hidden bg-[#000011]">
      <canvas
        ref={canvasRef}
        role="application"
        aria-label="Interactive 3D globe. Drag to rotate, pinch or scroll to zoom, tap to place a pin."
        className="block h-full w-full cursor-crosshair touch-none select-none"
        onPointerDown={(e) => {
          touchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          e.currentTarget.setPointerCapture(e.pointerId)
          // A second finger turns the gesture into a pinch zoom, which never places a pin. A third finger is ignored.
          if (touchRef.current.size > 2) return
          if (touchRef.current.size === 2) {
            const [a, b] = [...touchRef.current.values()]
            pinchRef.current = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom: activeZoom }
            dragRef.current = null
            return
          }
          dragRef.current = {
            id: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            lastX: e.clientX,
            lastY: e.clientY,
            moved: false,
          }
        }}
        onPointerMove={(e) => {
          if (touchRef.current.has(e.pointerId)) touchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          const p = pinchRef.current
          if (p && touchRef.current.size === 2) {
            const [a, b] = [...touchRef.current.values()]
            const d = Math.hypot(a!.x - b!.x, a!.y - b!.y)
            setPannedTarget(target)
            if (p.d > 0)
              setView({
                lat: activeLat,
                lon: activeLon,
                zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, (p.zoom * d) / p.d)),
              })
            return
          }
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
        onPointerCancel={(e) => {
          touchRef.current.delete(e.pointerId)
          pinchRef.current = null
          dragRef.current = null
        }}
        onPointerUp={(e) => {
          touchRef.current.delete(e.pointerId)
          if (pinchRef.current || (touchRef.current.size && !dragRef.current)) {
            // A finger left on the globe after a pinch rotates on from where it is and never places a pin.
            pinchRef.current = null
            const [rest] = [...touchRef.current]
            dragRef.current = rest
              ? { id: rest[0], startX: rest[1].x, startY: rest[1].y, lastX: rest[1].x, lastY: rest[1].y, moved: true }
              : null
            return
          }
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
          const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z))
          setView({ lat: activeLat, lon: activeLon, zoom: clampZoom(activeZoom * factor) })
        }}
      />
      {failed && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-[#99f8fb]">
          Globe unavailable.
        </p>
      )}
    </div>
  )
}
