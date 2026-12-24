/**
 * Statlas player: 5 daily 3D globes where land elevation represents a mystery
 * country-level statistic, rendered with Natural Earth borders, licensed cube-map
 * relief, wave-rising columns, Share action, and verified score saving.
 */
'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey } from '@/lib/daily/saved-run'
import type { StatlasPuzzle } from '@/lib/daily/statlas'
import type { StatlasStatMeta } from '@/lib/publisher-editions/formats'
import { RESULT_QUEUED, RESULTS_CHANGED, getPlayer, isPracticeResult, logResult, pendingResults } from '@/lib/results'
import {
  STATLAS_MAX_SCORE,
  STATLAS_MAX_ZOOM,
  STATLAS_MIN_ZOOM,
  STATLAS_NIGHT_RAMP,
  STATLAS_NORTH_DURATION_MS,
  STATLAS_POINTS_PER_ROUND,
  STATLAS_ROUNDS,
  type StatlasPinchState,
  type StatlasVec3,
  latLonToVec3,
  northOfVec3,
  orbitStatlasCamera,
  pinchStatlasGlobe,
  replayStatlas,
  rotateVec3,
  statlasNorthRoll,
  statlasOrthoBasis,
  unitVec3,
  vec3ToLatLon,
} from '@/lib/statlas'

const FLAT_KEY = 'sfjc-statlas-flat'
const BORDERS_KEY = 'sfjc-statlas-borders'
const STORAGE_EVENT = 'sfjc-statlas-pref'
const DEG = Math.PI / 180
const SEA_LEVEL = 64
const MIN_ZOOM = STATLAS_MIN_ZOOM
const MAX_ZOOM = STATLAS_MAX_ZOOM

type Rgb = [number, number, number]

type Basemap = {
  land?: { type: 'MultiPolygon'; coordinates: number[][][][] }
  lakes?: { type: 'MultiPolygon'; coordinates: number[][][][] }
  borders?: { type: 'MultiLineString'; coordinates: number[][][] }
  coast?: { type: 'MultiLineString'; coordinates: number[][][] }
}

type CubeRelief = {
  size: number
  faces: Uint8Array[]
}

type SamplePoint = {
  x: number
  y: number
  z: number
  rand: number
}

const SAMPLE_POINTS: SamplePoint[] = (() => {
  const count = 20000
  const golden = Math.PI * (3 - Math.sqrt(5))
  const out: SamplePoint[] = []
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = golden * i
    const x = Math.cos(theta) * r
    const z = Math.sin(theta) * r
    const hash = Math.sin(i * 12.9898 + 78.233) * 43758.5453
    out.push({ x, y, z, rand: hash - Math.floor(hash) })
  }
  return out
})()

let cachedBasemap: Promise<Basemap> | null = null
let cachedSeaFaces: Promise<CubeRelief> | null = null
const reliefCache = new Map<string, Promise<CubeRelief>>()

/** Loads and caches the Natural Earth basemap (coastlines and country borders). */
function loadBasemap(): Promise<Basemap> {
  return (cachedBasemap ??= fetch('/maps/basemap/world-lo.json')
    .then((r) => {
      if (!r.ok) throw new Error('Basemap unavailable')
      return r.json() as Promise<Basemap>
    })
    .catch((err) => {
      cachedBasemap = null
      throw err
    }))
}

/** Decodes a single-face or 6-face stacked relief WebP blob into red-channel height arrays. */
async function decodeReliefFaces(blob: Blob, expectedFaces: number): Promise<CubeRelief> {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' })
  try {
    const size = bmp.width
    if (size <= 0 || bmp.height < size * expectedFaces) {
      throw new Error('Unexpected relief image dimensions')
    }
    const off = document.createElement('canvas')
    off.width = size
    off.height = size * expectedFaces
    const octx = off.getContext('2d', { willReadFrequently: true })
    if (!octx) throw new Error('No 2D canvas context')
    octx.drawImage(bmp, 0, 0)
    const data = octx.getImageData(0, 0, size, size * expectedFaces).data
    const faceLen = size * size
    const faces: Uint8Array[] = []
    for (let f = 0; f < expectedFaces; f++) {
      const ch = new Uint8Array(faceLen)
      const base = f * faceLen
      for (let i = 0; i < faceLen; i++) ch[i] = data[(base + i) * 4]!
      faces.push(ch)
    }
    return { size, faces }
  } finally {
    bmp.close()
  }
}

/** Loads and caches the shared 6-face stacked sea bathymetry sheet for local Statlas clues. */
function loadSeaFaces(): Promise<CubeRelief> {
  return (cachedSeaFaces ??= fetch('/api/daily/statlas/relief?stat=sea&format=local')
    .then((res) => {
      if (!res.ok) throw new Error(`Sea relief returned HTTP ${res.status}`)
      return res.blob()
    })
    .then((blob) => decodeReliefFaces(blob, 6))
    .catch((err) => {
      cachedSeaFaces = null
      throw err
    }))
}

/** Loads and caches the 6 cube-map height faces for a statistic (packed local sheet + sea, or legacy faces). */
function loadCubeRelief(statId: string, isLocal: boolean): Promise<CubeRelief> {
  const key = `${isLocal ? 'local' : 'cube'}:${statId}`
  const existing = reliefCache.get(key)
  if (existing) return existing
  const promise = (
    isLocal
      ? Promise.all([
          fetch(`/api/daily/statlas/relief?stat=${encodeURIComponent(statId)}&format=local`).then((res) => {
            if (!res.ok) throw new Error(`Local relief returned HTTP ${res.status}`)
            return res.blob().then((blob) => decodeReliefFaces(blob, 6))
          }),
          loadSeaFaces(),
        ]).then(([sheet, sea]) => {
          if (sheet.size !== sea.size) throw new Error('Sea relief size mismatch')
          const faces = sheet.faces.map((face, f) => {
            const seaFace = sea.faces[f]!
            const merged = new Uint8Array(face.length)
            for (let i = 0; i < face.length; i++) {
              merged[i] = Math.max(seaFace[i]!, face[i]!)
            }
            return merged
          })
          return { size: sheet.size, faces }
        })
      : Promise.all(
          [0, 1, 2, 3, 4, 5].map(async (face) => {
            const url = `/api/daily/statlas/relief?stat=${encodeURIComponent(statId)}&face=${face}`
            const res = await fetch(url)
            if (!res.ok) throw new Error(`Relief tile ${face} returned HTTP ${res.status}`)
            const decoded = await decodeReliefFaces(await res.blob(), 1)
            return { size: decoded.size, ch: decoded.faces[0]! }
          }),
        ).then((parts) => ({ size: parts[0]!.size, faces: parts.map((p) => p.ch) }))
  ).catch((err) => {
    reliefCache.delete(key)
    throw err
  })
  reliefCache.set(key, promise)
  return promise
}

/** Samples a cube-map height byte (0..255; <=64 is sea/flat) for a unit sphere direction. */
function sampleCubeDir(relief: CubeRelief, x: number, y: number, z: number): number {
  const ax = Math.abs(x)
  const ay = Math.abs(y)
  const az = Math.abs(z)
  let face = 0
  let sc = 0
  let tc = 0
  let ma = 1
  if (ax >= ay && ax >= az) {
    ma = ax || 1
    if (x > 0) {
      face = 0
      sc = -z
      tc = -y
    } else {
      face = 1
      sc = z
      tc = -y
    }
  } else if (ay >= az) {
    ma = ay || 1
    if (y > 0) {
      face = 2
      sc = x
      tc = z
    } else {
      face = 3
      sc = x
      tc = -z
    }
  } else {
    ma = az || 1
    if (z > 0) {
      face = 4
      sc = x
      tc = -y
    } else {
      face = 5
      sc = -x
      tc = -y
    }
  }
  const u = 0.5 * (sc / ma + 1)
  const v = 0.5 * (tc / ma + 1)
  const s = relief.size
  const px = Math.min(s - 1, Math.max(0, Math.floor(u * s)))
  const py = Math.min(s - 1, Math.max(0, Math.floor(v * s)))
  return relief.faces[face]![py * s + px]!
}

/** Reads a boolean preference from localStorage without SSR hydration mismatch. */
function useLocalPref(key: string, defaultValue: boolean): [boolean, () => void] {
  const value = useSyncExternalStore(
    (cb) => {
      const onStorage = (e: StorageEvent) => {
        if (e.key === null || e.key === key) cb()
      }
      window.addEventListener('storage', onStorage)
      window.addEventListener(STORAGE_EVENT, cb)
      return () => {
        window.removeEventListener('storage', onStorage)
        window.removeEventListener(STORAGE_EVENT, cb)
      }
    },
    () => {
      try {
        const raw = localStorage.getItem(key)
        if (raw === null) return defaultValue
        return raw === 'yes'
      } catch {
        return defaultValue
      }
    },
    () => defaultValue,
  )

  const toggle = useCallback(() => {
    try {
      const current = localStorage.getItem(key)
      const curBool = current === null ? defaultValue : current === 'yes'
      const next = !curBool
      localStorage.setItem(key, next ? 'yes' : 'no')
      window.dispatchEvent(new Event(STORAGE_EVENT))
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, [defaultValue, key])

  return [value, toggle]
}

/** Tracks whether the phone fold layout (<= 900px) collapses choices until opened. */
function useNarrowFold(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia('(max-width: 900px)')
      mql.addEventListener('change', cb)
      return () => mql.removeEventListener('change', cb)
    },
    () => window.matchMedia('(max-width: 900px)').matches,
    () => false,
  )
}

/** Tracks whether choice info uses a tap-to-open card instead of hover/focus tooltip. */
function useCompactInfo(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia('(max-width: 900px), (hover: none), (pointer: coarse)')
      mql.addEventListener('change', cb)
      return () => mql.removeEventListener('change', cb)
    },
    () => window.matchMedia('(max-width: 900px), (hover: none), (pointer: coarse)').matches,
    () => false,
  )
}

/** Tracks whether keyboard key hints should be omitted on coarse-pointer touch screens, matching PopulationGlobe.keyHint. */
function useTouchKeyLabels(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia('(hover: none) and (pointer: coarse)')
      mql.addEventListener('change', cb)
      return () => mql.removeEventListener('change', cb)
    },
    () => window.matchMedia('(hover: none) and (pointer: coarse)').matches,
    () => false,
  )
}

/** Tracks whether results remain queued locally for sync status accuracy. */
function usePendingSync(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(RESULT_QUEUED, cb)
      window.addEventListener(RESULTS_CHANGED, cb)
      window.addEventListener('storage', cb)
      return () => {
        window.removeEventListener(RESULT_QUEUED, cb)
        window.removeEventListener(RESULTS_CHANGED, cb)
        window.removeEventListener('storage', cb)
      }
    },
    () => pendingResults() > 0 && !!getPlayer(),
    () => false,
  )
}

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

/** Builds orthonormal camera basis vectors from `(front, up)` camera vectors. */
function cameraBasis(front: StatlasVec3, up: StatlasVec3) {
  return statlasOrthoBasis(front, up)
}

const INITIAL_FRONT = latLonToVec3(18, 15)
const INITIAL_CAM = { front: INITIAL_FRONT, up: northOfVec3(INITIAL_FRONT) }

/** Draws a geographic MultiLineString clipped cleanly at the sphere horizon, optionally lifted onto relief. */
function drawSphereLines(
  ctx: CanvasRenderingContext2D,
  lines: readonly number[][][],
  basis: ReturnType<typeof cameraBasis>,
  cx: number,
  cy: number,
  radius: number,
  scaleAt?: (x: number, y: number, z: number) => number,
) {
  const { front, right, up } = basis
  ctx.beginPath()
  for (const line of lines) {
    let penDown = false
    let prev: { x: number; y: number; z: number; vx: number; vy: number; vz: number } | null = null
    for (let i = 0; i < line.length; i++) {
      const [lon, lat] = line[i]!
      const phi = lat! * DEG
      const lam = lon! * DEG
      const cp = Math.cos(phi)
      const x = cp * Math.cos(lam)
      const y = Math.sin(phi)
      const z = cp * Math.sin(lam)
      const vz = x * front[0] + y * front[1] + z * front[2]
      const vx = x * right[0] + y * right[1] + z * right[2]
      const vy = x * up[0] + y * up[1] + z * up[2]
      const cur = { x, y, z, vx, vy, vz }
      if (vz >= 0) {
        const s = scaleAt ? scaleAt(x, y, z) : 1
        if (!penDown && prev && prev.vz < 0) {
          const t = prev.vz / (prev.vz - vz)
          const hx = prev.vx + (vx - prev.vx) * t
          const hy = prev.vy + (vy - prev.vy) * t
          const hLen = Math.hypot(hx, hy) || 1
          ctx.moveTo(cx + (hx / hLen) * radius, cy - (hy / hLen) * radius)
        }
        if (!penDown && (!prev || prev.vz >= 0)) {
          ctx.moveTo(cx + vx * radius * s, cy - vy * radius * s)
        } else {
          ctx.lineTo(cx + vx * radius * s, cy - vy * radius * s)
        }
        penDown = true
      } else {
        if (penDown && prev && prev.vz >= 0) {
          const t = prev.vz / (prev.vz - vz)
          const hx = prev.vx + (vx - prev.vx) * t
          const hy = prev.vy + (vy - prev.vy) * t
          const hLen = Math.hypot(hx, hy) || 1
          ctx.lineTo(cx + (hx / hLen) * radius, cy - (hy / hLen) * radius)
        }
        penDown = false
      }
      prev = cur
    }
  }
  ctx.stroke()
}

/** Draws a geographic MultiPolygon clipped cleanly to the visible hemisphere disc. */
function fillSpherePolygons(
  ctx: CanvasRenderingContext2D,
  polys: readonly number[][][][],
  basis: ReturnType<typeof cameraBasis>,
  cx: number,
  cy: number,
  radius: number,
) {
  const { front, right, up } = basis
  ctx.beginPath()
  for (const poly of polys) {
    const ring = poly[0]
    if (!ring || ring.length < 3) continue
    let anyFront = false
    for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 8))) {
      const [lon, lat] = ring[i]!
      const phi = lat! * DEG
      const lam = lon! * DEG
      const cp = Math.cos(phi)
      const vz = cp * Math.cos(lam) * front[0] + Math.sin(phi) * front[1] + cp * Math.sin(lam) * front[2]
      if (vz > -0.15) {
        anyFront = true
        break
      }
    }
    if (!anyFront) continue
    for (let i = 0; i < ring.length; i++) {
      const [lon, lat] = ring[i]!
      const phi = lat! * DEG
      const lam = lon! * DEG
      const cp = Math.cos(phi)
      const x = cp * Math.cos(lam)
      const y = Math.sin(phi)
      const z = cp * Math.sin(lam)
      const vz = x * front[0] + y * front[1] + z * front[2]
      let vx = x * right[0] + y * right[1] + z * right[2]
      let vy = x * up[0] + y * up[1] + z * up[2]
      if (vz < 0) {
        const len = Math.hypot(vx, vy) || 1
        vx /= len
        vy /= len
      }
      const sx = cx + vx * radius
      const sy = cy - vy * radius
      if (i === 0) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    }
    ctx.closePath()
  }
  ctx.fill()
}

/** Interactive 3D canvas globe rendering country-level statistic elevation and tools. */
function StatlasGlobe({
  stat,
  ramp,
  flat,
  showBorders,
  onToggleFlat,
  onToggleBorders,
  infoStat,
  onCloseInfo,
  focusCamera,
  onReadyStatChange,
}: {
  stat: StatlasStatMeta
  ramp: Rgb[]
  flat: boolean
  showBorders: boolean
  onToggleFlat: () => void
  onToggleBorders: () => void
  infoStat: StatlasStatMeta | null
  onCloseInfo: () => void
  focusCamera: boolean
  onReadyStatChange?: (readyId: string | null) => void
}) {
  const statId = stat.id
  const isLocal = Boolean((stat as { group?: unknown }).group) || statId.startsWith('local-')
  const statFocus = (stat as { focus?: { lat?: number; lon?: number } }).focus
  const hasFocus = typeof statFocus?.lat === 'number' && typeof statFocus?.lon === 'number'
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sphereBufRef = useRef<HTMLCanvasElement | null>(null)
  const sphereImgRef = useRef<ImageData | null>(null)
  const sphereKeyRef = useRef('')
  const [size, setSize] = useState(440)
  const [cam, setCam] = useState<{ front: StatlasVec3; up: StatlasVec3 }>(INITIAL_CAM)
  const camRef = useRef(cam)
  const [zoom, setZoom] = useState(1.0)
  const zoomRef = useRef(zoom)
  useEffect(() => {
    camRef.current = cam
  }, [cam])
  useEffect(() => {
    zoomRef.current = zoom
  }, [zoom])
  const [basemap, setBasemap] = useState<Basemap | null>(null)
  const [reliefState, setReliefState] = useState<
    { statId: string; status: 'ready'; relief: CubeRelief } | { statId: string; status: 'error' } | null
  >(null)
  const [retryTick, setRetryTick] = useState(0)
  const [drawTick, setDrawTick] = useState(0)

  const growRef = useRef(flat ? 0 : 1)
  const animStatRef = useRef('')
  const northAnimRef = useRef(0)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const twistRef = useRef<StatlasPinchState>({ twist: 0, twisting: false })
  const isTouchLabels = useTouchKeyLabels()

  const loading = reliefState?.statId !== statId
  const unavailable = reliefState?.statId === statId && reliefState.status === 'error'
  const relief = reliefState?.statId === statId && reliefState.status === 'ready' ? reliefState.relief : null

  useEffect(() => {
    onReadyStatChange?.(relief ? statId : null)
  }, [onReadyStatChange, relief, statId])

  const cancelNorthMotion = useCallback(() => {
    if (northAnimRef.current) {
      cancelAnimationFrame(northAnimRef.current)
      northAnimRef.current = 0
    }
  }, [])

  // Keeps the current view center and zoom fixed while restoring north up over 650 ms (immediate when reduced).
  const northUp = useCallback(() => {
    cancelNorthMotion()
    const target = camRef.current.front.slice() as StatlasVec3
    const startUp = camRef.current.up.slice() as StatlasVec3
    const endUp = northOfVec3(target)
    const roll = statlasNorthRoll(target, startUp)
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || Math.abs(roll) < 1e-4) {
      setCam({ front: target, up: endUp })
      return
    }
    const began = performance.now()
    const step = (now: number) => {
      const q = Math.min(1, (now - began) / STATLAS_NORTH_DURATION_MS)
      const s = q * q * (3 - 2 * q)
      const nextUp = unitVec3(rotateVec3(startUp, target, roll * s))
      setCam({ front: target, up: nextUp })
      if (q < 1) {
        northAnimRef.current = requestAnimationFrame(step)
      } else {
        northAnimRef.current = 0
      }
    }
    northAnimRef.current = requestAnimationFrame(step)
  }, [cancelNorthMotion])

  useEffect(() => () => cancelNorthMotion(), [cancelNorthMotion])

  // Measures globe container content box so the square canvas fits cleanly without clipping during folds.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => {
      const cs = getComputedStyle(el)
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
      const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
      const w = Math.max(120, el.clientWidth - padX)
      const h = el.clientHeight > 60 ? el.clientHeight - padY : w
      const next = Math.max(120, Math.min(640, Math.floor(Math.min(w, h))))
      setSize((cur) => (Math.abs(cur - next) > 1 ? next : cur))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Loads Natural Earth basemap once for recognizable continents and borders.
  useEffect(() => {
    let cancelled = false
    loadBasemap()
      .then((data) => {
        if (!cancelled) setBasemap(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const prevStatRef = useRef<{ id: string; hadFocus: boolean }>({ id: statId, hadFocus: hasFocus })
  useEffect(() => {
    const prev = prevStatRef.current
    if (prev.id === statId) return
    const hadFocus = prev.hadFocus
    prevStatRef.current = { id: statId, hadFocus: hasFocus }
    if (!focusCamera || (!hasFocus && !hadFocus)) return
    cancelNorthMotion()
    const target = hasFocus ? latLonToVec3(statFocus!.lat!, statFocus!.lon!) : INITIAL_FRONT
    const nextCam = { front: target, up: northOfVec3(target) }
    camRef.current = nextCam
    setCam(nextCam)
  }, [cancelNorthMotion, focusCamera, hasFocus, statFocus, statId])

  // Loads licensed 6-face cube-map or packed local relief for the active statistic without generating noise on failure.
  useEffect(() => {
    let cancelled = false
    loadCubeRelief(statId, isLocal)
      .then((data) => {
        if (!cancelled) setReliefState({ statId, status: 'ready', relief: data })
      })
      .catch(() => {
        if (!cancelled) setReliefState({ statId, status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [isLocal, statId, retryTick])

  // Native non-passive wheel and touch listeners so zoom/pinch never scroll or zoom the page.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1
      const px = Math.max(-200, Math.min(200, e.deltaY * factor))
      setZoom((z) => {
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, +(z * Math.exp(-px * 0.002)).toFixed(3)))
        zoomRef.current = next
        return next
      })
    }
    const holdTouch = (e: TouchEvent) => e.preventDefault()
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('touchstart', holdTouch, { passive: false })
    canvas.addEventListener('touchmove', holdTouch, { passive: false })
    return () => {
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('touchstart', holdTouch)
      canvas.removeEventListener('touchmove', holdTouch)
    }
  }, [])

  // Keyboard shortcuts for globe navigation and view controls (N, +, -, arrows).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (document.querySelector('[aria-modal="true"]')) return
      if (e.key === 'n' || e.key === 'N') northUp()
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(MAX_ZOOM, +(z * 1.25).toFixed(2)))
      if (e.key === '-' || e.key === '_') setZoom((z) => Math.max(MIN_ZOOM, +(z / 1.25).toFixed(2)))
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        cancelNorthMotion()
        setCam((c) => orbitStatlasCamera(c.front, c.up, -0.18 / zoom, 0))
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        cancelNorthMotion()
        setCam((c) => orbitStatlasCamera(c.front, c.up, 0.18 / zoom, 0))
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        cancelNorthMotion()
        setCam((c) => orbitStatlasCamera(c.front, c.up, 0, -0.18 / zoom))
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        cancelNorthMotion()
        setCam((c) => orbitStatlasCamera(c.front, c.up, 0, 0.18 / zoom))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cancelNorthMotion, northUp, zoom])

  // Animates the wave of rising columns over 950ms when flat toggles or new relief arrives.
  useEffect(() => {
    if (!relief) return
    const target = flat ? 0 : 1
    const isNewStat = animStatRef.current !== statId
    if (isNewStat) {
      animStatRef.current = statId
      growRef.current = 0
    }
    const start = growRef.current
    if (Math.abs(target - start) < 0.001) {
      const raf = requestAnimationFrame(() => setDrawTick((t) => t + 1))
      return () => cancelAnimationFrame(raf)
    }
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      growRef.current = target
      const raf = requestAnimationFrame(() => setDrawTick((t) => t + 1))
      return () => cancelAnimationFrame(raf)
    }
    let raf = 0
    const began = performance.now()
    const duration = reduced ? 0 : 950 * Math.abs(target - start)
    const step = (now: number) => {
      const k = Math.min(1, (now - began) / Math.max(1, duration))
      growRef.current = start + (target - start) * k
      setDrawTick((t) => t + 1)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [flat, relief, statId])

  // Draws the orthographic globe: ocean, Natural Earth land/borders, cube-map heatmap, and wave columns.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = size / 2
    const cy = size / 2
    const radius = size * 0.39 * zoom
    const columnExt = 0.21
    const grow = growRef.current
    const basis = cameraBasis(cam.front, cam.up)
    const isDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'

    ctx.clearRect(0, 0, size, size)

    // Soft cast shadow behind the globe for stronger separation off the page grid.
    const shadowGrad = ctx.createRadialGradient(
      cx + radius * 0.06,
      cy + radius * 0.08,
      radius * 0.72,
      cx + radius * 0.06,
      cy + radius * 0.08,
      radius * 1.12,
    )
    shadowGrad.addColorStop(0, isDark ? 'rgba(5, 3, 12, 0.42)' : 'rgba(29, 24, 56, 0.18)')
    shadowGrad.addColorStop(1, 'rgba(29, 24, 56, 0)')
    ctx.fillStyle = shadowGrad
    ctx.beginPath()
    ctx.arc(cx + radius * 0.06, cy + radius * 0.08, radius * 1.12, 0, Math.PI * 2)
    ctx.fill()

    // Neutral gray-blue ocean sphere with directional shading, clipped inside disc.
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.clip()

    const oceanGrad = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, radius * 0.08, cx, cy, radius)
    if (isDark) {
      oceanGrad.addColorStop(0, '#2d3448')
      oceanGrad.addColorStop(0.7, '#1d2333')
      oceanGrad.addColorStop(1, '#111521')
    } else {
      oceanGrad.addColorStop(0, '#99a2b1')
      oceanGrad.addColorStop(0.7, '#788192')
      oceanGrad.addColorStop(1, '#525a69')
    }
    ctx.fillStyle = oceanGrad
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)

    if (relief) {
      // Renders land + statistic colors with directional lighting at a stable resolution so fold transitions never stutter.
      const bufSize = zoom > 1.2 ? 560 : 448
      const buf = (sphereBufRef.current ??= document.createElement('canvas'))
      if (buf.width !== bufSize || buf.height !== bufSize) {
        buf.width = bufSize
        buf.height = bufSize
        sphereKeyRef.current = ''
      }
      const bctx = buf.getContext('2d')
      if (bctx) {
        const frontKey = basis.front.map((n) => n.toFixed(4)).join(',')
        const upKey = basis.up.map((n) => n.toFixed(4)).join(',')
        const cacheKey = `${statId}:${frontKey}:${upKey}:${flat ? 1 : 0}:${bufSize}:${isDark ? 1 : 0}`
        if (sphereKeyRef.current !== cacheKey) {
          if (sphereImgRef.current?.width !== bufSize) {
            sphereImgRef.current = bctx.createImageData(bufSize, bufSize)
          }
          const out = sphereImgRef.current
          const dst = out.data
          const half = bufSize / 2
          const { front, right, up } = basis
          const oceanBase: Rgb = isDark ? [0.14, 0.17, 0.25] : [0.47, 0.51, 0.58]
          const contrast = flat ? 1 : 0.92
          for (let py = 0; py < bufSize; py++) {
            const dy = (half - py) / half
            for (let px = 0; px < bufSize; px++) {
              const dx = (px - half) / half
              const rho2 = dx * dx + dy * dy
              const di = (py * bufSize + px) * 4
              if (rho2 > 1) {
                dst[di + 3] = 0
                continue
              }
              const dz = Math.sqrt(1 - rho2)
              const nx = dx * right[0] + dy * up[0] + dz * front[0]
              const ny = dx * right[1] + dy * up[1] + dz * front[1]
              const nz = dx * right[2] + dy * up[2] + dz * front[2]
              const val = sampleCubeDir(relief, nx, ny, nz)
              const ndotl = Math.max(0, dx * -0.48 + dy * 0.44 + dz * 0.76)
              const limb = 0.72 + 0.28 * dz
              if (val < SEA_LEVEL) {
                const oceanShade = (0.72 + 0.36 * ndotl) * limb
                dst[di] = Math.min(255, Math.round(oceanBase[0] * oceanShade * 255))
                dst[di + 1] = Math.min(255, Math.round(oceanBase[1] * oceanShade * 255))
                dst[di + 2] = Math.min(255, Math.round(oceanBase[2] * oceanShade * 255))
                dst[di + 3] = 255
              } else {
                const h = (val - SEA_LEVEL) / (255 - SEA_LEVEL)
                const col = interpolateRamp(ramp, h * contrast)
                const landShade = (0.74 + 0.32 * ndotl) * limb * (flat ? 1 : 0.85)
                dst[di] = Math.min(255, Math.round(col[0] * landShade * 255))
                dst[di + 1] = Math.min(255, Math.round(col[1] * landShade * 255))
                dst[di + 2] = Math.min(255, Math.round(col[2] * landShade * 255))
                dst[di + 3] = 255
              }
            }
          }
          bctx.putImageData(out, 0, 0)
          sphereKeyRef.current = cacheKey
        }
        ctx.drawImage(buf, cx - radius, cy - radius, radius * 2, radius * 2)
      }
    } else if (basemap?.land) {
      ctx.fillStyle = rgbCss(ramp[0]!)
      fillSpherePolygons(ctx, basemap.land.coordinates, basis, cx, cy, radius)
      if (basemap.lakes) {
        ctx.fillStyle = isDark ? '#1d2333' : '#788192'
        fillSpherePolygons(ctx, basemap.lakes.coordinates, basis, cx, cy, radius)
      }
    }

    if (showBorders && basemap) {
      ctx.lineWidth = Math.max(0.95, 1.05 * Math.sqrt(zoom))
      if (basemap.coast) {
        ctx.strokeStyle = isDark ? 'rgba(226, 222, 255, 0.44)' : 'rgba(20, 16, 50, 0.48)'
        drawSphereLines(ctx, basemap.coast.coordinates, basis, cx, cy, radius)
      }
      if (basemap.borders) {
        ctx.strokeStyle = isDark ? 'rgba(236, 232, 255, 0.62)' : 'rgba(20, 16, 50, 0.62)'
        drawSphereLines(ctx, basemap.borders.coordinates, basis, cx, cy, radius)
      }
    }

    ctx.restore()

    // Subtle globe rim stroke so 3D limb shading and columns define the silhouette.
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.strokeStyle = isDark ? 'rgba(176, 155, 255, 0.28)' : 'rgba(29, 24, 56, 0.28)'
    ctx.lineWidth = 1.25
    ctx.stroke()

    // Draws dense wave-animated faceted hex columns outside the disc clip so limb towers stand proud.
    if (relief && grow > 0.01) {
      const { front, right, up } = basis
      const cellR = Math.max(2.1, radius * 0.0165)
      const colW = cellR * 1.78
      const capR = cellR * 1.04
      const margin = cellR * 4 + radius * columnExt
      const cols: { vx: number; vy: number; vz: number; h: number; colH: number }[] = []
      for (const p of SAMPLE_POINTS) {
        const vz = p.x * front[0] + p.y * front[1] + p.z * front[2]
        if (vz < -0.05) continue
        const vx = p.x * right[0] + p.y * right[1] + p.z * right[2]
        const vy = p.x * up[0] + p.y * up[1] + p.z * up[2]
        if (zoom > 1.05) {
          const sx = cx + vx * radius
          const sy = cy - vy * radius
          if (sx < -margin || sx > size + margin || sy < -margin || sy > size + margin) continue
        }
        const val = sampleCubeDir(relief, p.x, p.y, p.z)
        if (val <= SEA_LEVEL + 1) continue
        const h = (val - SEA_LEVEL) / (255 - SEA_LEVEL)
        const waveSeed = Math.max(0, Math.min(1, 0.65 * (vx * 0.5 + 0.5) + 0.35 * p.rand))
        const f = Math.max(0, Math.min(1, grow * 2.2 - waveSeed * 1.2))
        const eased = f * f * (3 - 2 * f)
        const colH = h * eased
        if (colH > 0.004) cols.push({ vx, vy, vz, h, colH })
      }
      cols.sort((a, b) => a.vz - b.vz)
      const capOutline = isDark ? 'rgba(13, 10, 28, 0.65)' : 'rgba(20, 16, 50, 0.48)'
      const outlineW = Math.max(0.6, cellR * 0.15)
      ctx.lineCap = 'butt'
      for (const c of cols) {
        const bx = cx + c.vx * radius
        const by = cy - c.vy * radius
        const ext = 1 + c.colH * columnExt
        const tx = cx + c.vx * radius * ext
        const ty = cy - c.vy * radius * ext
        const baseRgb = interpolateRamp(ramp, c.h)
        const outLen = Math.hypot(c.vx, c.vy) || 1
        const wallLit = (-c.vx * 0.707 + c.vy * 0.707) / outLen
        const wallScale = 0.42 + 0.34 * (wallLit * 0.5 + 0.5)
        const shadeRgb: Rgb = [baseRgb[0] * wallScale, baseRgb[1] * wallScale, baseRgb[2] * wallScale]
        const ndotl = Math.max(0, c.vx * -0.48 + c.vy * 0.44 + c.vz * 0.76)
        const topScale = 0.96 + 0.16 * ndotl
        const topRgb: Rgb = [
          Math.min(1, baseRgb[0] * topScale),
          Math.min(1, baseRgb[1] * topScale),
          Math.min(1, baseRgb[2] * topScale),
        ]
        ctx.strokeStyle = rgbCss(shadeRgb)
        ctx.lineWidth = colW
        ctx.beginPath()
        ctx.moveTo(bx, by)
        ctx.lineTo(tx, ty)
        ctx.stroke()

        // Crisp hexagonal column cap so adjacent elevation levels remain distinguishable.
        ctx.beginPath()
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 + Math.PI / 6
          const hx = tx + Math.cos(a) * capR
          const hy = ty + Math.sin(a) * capR
          if (k === 0) ctx.moveTo(hx, hy)
          else ctx.lineTo(hx, hy)
        }
        ctx.closePath()
        ctx.fillStyle = rgbCss(topRgb)
        ctx.fill()
        ctx.strokeStyle = capOutline
        ctx.lineWidth = outlineW
        ctx.stroke()
      }

      // Drapes coastlines and borders atop raised columns so countries stay readable against height.
      if (showBorders && basemap) {
        const scaleAt = (x: number, y: number, z: number) => {
          const val = sampleCubeDir(relief, x, y, z)
          if (val <= SEA_LEVEL + 1) return 1
          const h = (val - SEA_LEVEL) / (255 - SEA_LEVEL)
          return 1 + h * grow * columnExt
        }
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.lineWidth = Math.max(1.05, 1.2 * Math.sqrt(zoom))
        if (basemap.coast) {
          ctx.strokeStyle = isDark ? 'rgba(232, 228, 255, 0.56)' : 'rgba(20, 16, 50, 0.54)'
          drawSphereLines(ctx, basemap.coast.coordinates, basis, cx, cy, radius, scaleAt)
        }
        if (basemap.borders) {
          ctx.strokeStyle = isDark ? 'rgba(244, 240, 255, 0.82)' : 'rgba(20, 16, 50, 0.8)'
          drawSphereLines(ctx, basemap.borders.coordinates, basis, cx, cy, radius, scaleAt)
        }
      }
    }
  }, [basemap, cam, drawTick, flat, ramp, relief, showBorders, size, statId, zoom])

  const centerCoords = vec3ToLatLon(cam.front)
  const rollDeg = (statlasNorthRoll(cam.front, cam.up) * 180) / Math.PI
  const keyHint = (k: string) => (isTouchLabels ? '' : ` (${k})`)

  return (
    <div className="sg-left">
      <div className="sg-globe-tools">
        <button type="button" className="sg-tool-btn" onClick={onToggleFlat} aria-pressed={!flat} aria-keyshortcuts="H">
          {(flat ? 'Show columns' : 'Hide columns') + keyHint('H')}
        </button>
        <button
          type="button"
          className="sg-tool-btn"
          onClick={onToggleBorders}
          aria-pressed={showBorders}
          aria-keyshortcuts="B"
        >
          {(showBorders ? 'Hide borders' : 'Show borders') + keyHint('B')}
        </button>
        <button
          type="button"
          className="sg-tool-btn sg-tool-zoom"
          onClick={() =>
            setZoom((z) => {
              const next = Math.max(MIN_ZOOM, +(z / 1.25).toFixed(2))
              zoomRef.current = next
              return next
            })
          }
          aria-label="Zoom globe out"
        >
          −
        </button>
        <button
          type="button"
          className="sg-tool-btn sg-tool-zoom"
          onClick={() =>
            setZoom((z) => {
              const next = Math.min(MAX_ZOOM, +(z * 1.25).toFixed(2))
              zoomRef.current = next
              return next
            })
          }
          aria-label="Zoom globe in"
        >
          +
        </button>
        <button
          type="button"
          className="sg-tool-btn"
          onClick={northUp}
          aria-keyshortcuts="N"
          title="Press N to keep this location in view and restore north up"
        >
          {'North up' + keyHint('N')}
        </button>
      </div>
      <div ref={wrapRef} className="sg-globe">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          role="img"
          aria-label="Interactive globe. Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom. Press N for north up."
          data-center-lat={centerCoords.lat.toFixed(2)}
          data-center-lon={centerCoords.lon.toFixed(2)}
          data-zoom={zoom.toFixed(3)}
          data-roll-deg={rollDeg.toFixed(2)}
          className="cursor-grab touch-none rounded-full active:cursor-grabbing"
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return
            cancelNorthMotion()
            e.currentTarget.setPointerCapture(e.pointerId)
            pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
            if (pointersRef.current.size > 1) {
              twistRef.current = { twist: 0, twisting: false }
            }
          }}
          onPointerMove={(e) => {
            const old = pointersRef.current.get(e.pointerId)
            if (!old) return
            const rect = e.currentTarget.getBoundingClientRect()
            if (pointersRef.current.size === 2) {
              const otherEntry = [...pointersRef.current.entries()].find(([id]) => id !== e.pointerId)
              if (otherEntry) {
                const other = otherEntry[1]
                const res = pinchStatlasGlobe({
                  front: camRef.current.front,
                  up: camRef.current.up,
                  zoom: zoomRef.current,
                  width: rect.width || size,
                  height: rect.height || size,
                  moved: { x: old.x - rect.left, y: old.y - rect.top },
                  to: { x: e.clientX - rect.left, y: e.clientY - rect.top },
                  other: { x: other.x - rect.left, y: other.y - rect.top },
                  state: twistRef.current,
                })
                const nextCam = { front: res.front, up: res.up }
                const nextZoom = +res.zoom.toFixed(3)
                camRef.current = nextCam
                zoomRef.current = nextZoom
                setCam(nextCam)
                setZoom(nextZoom)
              }
            } else if (pointersRef.current.size === 1) {
              const dx = e.clientX - old.x
              const dy = e.clientY - old.y
              const radius = Math.max(40, (rect.width || size) * 0.39 * zoomRef.current)
              const nextCam = orbitStatlasCamera(camRef.current.front, camRef.current.up, dx / radius, dy / radius)
              camRef.current = nextCam
              setCam(nextCam)
            }
            old.x = e.clientX
            old.y = e.clientY
          }}
          onPointerUp={(e) => {
            pointersRef.current.delete(e.pointerId)
            if (pointersRef.current.size < 2) twistRef.current = { twist: 0, twisting: false }
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId)
            }
          }}
          onPointerCancel={(e) => {
            pointersRef.current.delete(e.pointerId)
            if (pointersRef.current.size < 2) twistRef.current = { twist: 0, twisting: false }
          }}
          onLostPointerCapture={(e) => {
            pointersRef.current.delete(e.pointerId)
            if (pointersRef.current.size < 2) twistRef.current = { twist: 0, twisting: false }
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
        {unavailable && !loading && (
          <div className="sg-wait" role="alert" style={{ pointerEvents: 'auto' }}>
            <div className="sg-loading">
              <span>Relief data unavailable for this globe.</span>
              <button
                type="button"
                className="sg-tool-btn"
                onClick={() => {
                  setReliefState(null)
                  setRetryTick((t) => t + 1)
                }}
              >
                Retry
              </button>
            </div>
          </div>
        )}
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
            Source: {infoStat.source}
            {infoStat.licence ? ` (${infoStat.licence})` : ''}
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
        Source: {stat.source}
        {stat.licence ? ` (${stat.licence})` : ''}
      </p>
    </div>
  )
}

/** Reads previously saved Statlas picks for this day from localStorage when valid. */
function readSavedStatlasPicks(dailyDay: string, rounds: StatlasPuzzle['rounds']): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(runKey('statlas', dailyDay, dailyDay))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > STATLAS_ROUNDS) return []
    const valid = parsed.every((id, i) => typeof id === 'string' && rounds[i]?.choices.some((c) => c.id === id))
    return valid ? (parsed as string[]) : []
  } catch {
    return []
  }
}

/** Plays Statlas's 5 daily 3D globe rounds and saves the verified score. */
export default function StatlasPlay({ puzzle, dailyDay }: { puzzle: StatlasPuzzle; dailyDay: string }) {
  const [initialPicks] = useState<string[]>(() => readSavedStatlasPicks(dailyDay, puzzle.rounds))
  const [roundIdx, setRoundIdx] = useState(() =>
    initialPicks.length >= STATLAS_ROUNDS ? STATLAS_ROUNDS - 1 : initialPicks.length,
  )
  const [picks, setPicks] = useState<string[]>(initialPicks)
  const [done, setDone] = useState(() => initialPicks.length >= STATLAS_ROUNDS)
  const [scoreModalOpen, setScoreModalOpen] = useState(false)
  const [reviewIdx, setReviewIdx] = useState(STATLAS_ROUNDS - 1)
  const [infoStat, setInfoStat] = useState<StatlasStatMeta | null>(null)
  const [hoverTip, setHoverTip] = useState<{
    stat: StatlasStatMeta
    markRight: number
    choicesTop: number
  } | null>(null)
  const tipRef = useRef<HTMLDivElement | null>(null)
  const verdictRef = useRef<HTMLDivElement | null>(null)
  const nextBtnRef = useRef<HTMLButtonElement | null>(null)
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null)
  const firstChoiceBtnRef = useRef<HTMLButtonElement | null>(null)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const modalCloseBtnRef = useRef<HTMLButtonElement | null>(null)
  const scoreBtnRef = useRef<HTMLButtonElement | null>(null)
  const focusNextRef = useRef(false)
  const focusRoundRef = useRef(false)
  const [foldOpen, setFoldOpen] = useState(true)
  const [copied, setCopied] = useState(false)
  const [shareFallback, setShareFallback] = useState<string | null>(null)
  const [flat, toggleFlat] = useLocalPref(FLAT_KEY, false)
  const [showBorders, toggleBorders] = useLocalPref(BORDERS_KEY, true)
  const isNarrowFold = useNarrowFold()
  const isCompactInfo = useCompactInfo()
  const pendingSync = usePendingSync()
  const [readyStatId, setReadyStatId] = useState<string | null>(null)
  const savedRef = useRef(initialPicks.length >= STATLAS_ROUNDS)

  const openHoverTip = useCallback((mark: HTMLElement, stat: StatlasStatMeta) => {
    const rect = mark.getBoundingClientRect()
    const side = mark.closest('.sg-choices')?.getBoundingClientRect()
    setHoverTip({
      stat,
      markRight: rect.right,
      choicesTop: side ? side.top : rect.top,
    })
  }, [])

  const closeHoverTip = useCallback(() => setHoverTip(null), [])

  useLayoutEffect(() => {
    const box = tipRef.current
    if (!box || !hoverTip || isCompactInfo) return
    const rect = box.getBoundingClientRect()
    const left = Math.max(8, Math.min(window.innerWidth - rect.width - 8, hoverTip.markRight - rect.width))
    const top = Math.max(8, hoverTip.choicesTop - rect.height - 10)
    box.style.left = `${left}px`
    box.style.top = `${top}px`
  }, [hoverTip, isCompactInfo])

  const advanceRound = useCallback(() => {
    if (roundIdx + 1 < STATLAS_ROUNDS) {
      focusRoundRef.current = true
      setRoundIdx((i) => i + 1)
      setInfoStat(null)
      setHoverTip(null)
      setFoldOpen(true)
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth'
      requestAnimationFrame(() => {
        if (window.scrollY > 0) window.scrollTo({ top: 0, behavior })
      })
    } else {
      setDone(true)
      setScoreModalOpen(true)
      setHoverTip(null)
      setReviewIdx(STATLAS_ROUNDS - 1)
    }
  }, [roundIdx])

  const currentRound = puzzle.rounds[roundIdx]
  const currentPick = picks[roundIdx]
  const answered = currentPick !== undefined
  const clueReady = !done && !answered && readyStatId === currentRound?.answer.id
  const correctCount = picks.filter((id, i) => id === puzzle.rounds[i]?.answer.id).length
  const score = correctCount * STATLAS_POINTS_PER_ROUND

  const choose = useCallback(
    (choiceId: string) => {
      if (picks[roundIdx] !== undefined || !clueReady) return
      focusNextRef.current = true
      const nextPicks = [...picks]
      nextPicks[roundIdx] = choiceId
      setPicks(nextPicks)
      setInfoStat(null)
      setHoverTip(null)
      setFoldOpen(true)

      try {
        localStorage.setItem(runKey('statlas', dailyDay, dailyDay), JSON.stringify(nextPicks))
      } catch {}

      if (nextPicks.length === STATLAS_ROUNDS && nextPicks.every(Boolean) && !savedRef.current) {
        savedRef.current = true
        const result = replayStatlas(puzzle.rounds, nextPicks)
        logResult('statlas', result.score, result.correctCount, dailyDay, {
          moves: nextPicks,
          max: STATLAS_MAX_SCORE,
          solved: result.completed,
          sourceDate: puzzle.date,
          puzzleId: String(puzzle.editionId),
        })
      }
    },
    [clueReady, dailyDay, picks, puzzle.date, puzzle.editionId, puzzle.rounds, roundIdx],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInfoStat(null)
        setHoverTip(null)
        setScoreModalOpen(false)
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return
      }
      if (scoreModalOpen || document.querySelector('[aria-modal="true"]')) return
      if (!answered && !done && clueReady && !e.repeat && ['1', '2', '3', '4'].includes(e.key)) {
        const choice = currentRound?.choices[Number(e.key) - 1]
        if (choice) {
          e.preventDefault()
          choose(choice.id)
        }
        return
      }
      const isFocusedControl = !!target?.closest(
        'button, a, [href], input, textarea, select, summary, [role="button"], [contenteditable], [tabindex]:not([tabindex="-1"])',
      )
      if (answered && !done && e.key === 'Enter' && !e.repeat && !isFocusedControl) {
        e.preventDefault()
        advanceRound()
        return
      }
      if (e.key === 'h' || e.key === 'H') toggleFlat()
      if (e.key === 'b' || e.key === 'B') toggleBorders()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [advanceRound, answered, choose, clueReady, currentRound, done, scoreModalOpen, toggleFlat, toggleBorders])

  // Moves focus into the score dialog when opened, traps Tab/Shift+Tab inside it, and restores focus on close.
  useEffect(() => {
    if (!scoreModalOpen) return
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const scoreBtn = scoreBtnRef.current
    const raf = requestAnimationFrame(() => {
      modalCloseBtnRef.current?.focus({ preventScroll: true })
    })
    const onTrap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const modal = modalRef.current
      if (!modal) return
      const focusables = [
        ...modal.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.getClientRects().length > 0)
      if (focusables.length === 0) return
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onTrap)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onTrap)
      if (scoreBtn?.isConnected) {
        scoreBtn.focus({ preventScroll: true })
      } else if (prevFocus?.isConnected) {
        prevFocus.focus({ preventScroll: true })
      }
    }
  }, [scoreModalOpen])

  const ramp = useMemo<Rgb[]>(() => {
    const isDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
    return isDark ? STATLAS_NIGHT_RAMP : (puzzle.quizRamp as Rgb[])
  }, [puzzle.quizRamp])

  useEffect(() => {
    if (focusNextRef.current && answered && !done) {
      focusNextRef.current = false
      const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth'
      nextBtnRef.current?.focus({ preventScroll: true })
      verdictRef.current?.scrollIntoView({ block: 'nearest', behavior })
      if (reduced) return
      // Re-align after the 340ms fold/globe/verdict height transitions finish so the expanded verdict stays in view.
      const timer = setTimeout(() => {
        verdictRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }, 360)
      return () => clearTimeout(timer)
    }
    if (focusRoundRef.current && !answered && !done) {
      focusRoundRef.current = false
      const raf = requestAnimationFrame(() => {
        const target = isNarrowFold && !foldOpen ? toggleBtnRef.current : firstChoiceBtnRef.current
        target?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(raf)
    }
  }, [answered, done, foldOpen, isNarrowFold, roundIdx])

  const handleShare = useCallback(async () => {
    const count = score / STATLAS_POINTS_PER_ROUND
    const marks = puzzle.rounds.map((r, i) => (picks[i] === r.answer.id ? '✅' : '❌')).join('')
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://sfjc.dev'
    const link = `${origin}/games/statlas?d=${dailyDay}`
    const body = `I got ${count} / ${STATLAS_ROUNDS} globes in Statlas (${dailyDay})!\n${marks}`
    const text = `${body}\n${link}`
    const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
    if (coarse && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: body, url: link })
        return
      } catch (err) {
        if (err && typeof err === 'object' && 'name' in err && err.name === 'AbortError') return
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setShareFallback(null)
        setTimeout(() => setCopied(false), 2000)
        return
      } catch {}
    }
    setShareFallback(text)
  }, [dailyDay, picks, puzzle.rounds, score])

  const activeStat = done ? puzzle.rounds[reviewIdx]!.answer : currentRound!.answer

  return (
    <div className={`sg ${foldOpen ? 'sg-open' : ''} ${answered ? 'sg-answered' : ''} ${done ? 'sg-done' : ''}`}>
      <div className="sg-top">
        <div className="sg-progress">
          <span>
            Globe {Math.min(roundIdx + 1, STATLAS_ROUNDS)} of {STATLAS_ROUNDS}
          </span>
          <span className="sg-steps" aria-label="Round progress">
            {puzzle.rounds.map((r, i) => {
              const p = picks[i]
              const status =
                p === undefined ? (i === roundIdx && !done ? 'now' : '') : p === r.answer.id ? 'won' : 'lost'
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
          stat={activeStat}
          ramp={ramp}
          flat={flat}
          showBorders={showBorders}
          onToggleFlat={toggleFlat}
          onToggleBorders={toggleBorders}
          infoStat={isCompactInfo ? infoStat : null}
          onCloseInfo={() => setInfoStat(null)}
          focusCamera={!answered && !done}
          onReadyStatChange={setReadyStatId}
        />

        <aside className="sg-side">
          {!done ? (
            <div>
              <h2>
                {(currentRound!.answer as { group?: string }).group === 'places'
                  ? 'Which category’s share of nearby listings is shown?'
                  : 'Which statistic raised this globe?'}
              </h2>
              <button
                ref={toggleBtnRef}
                type="button"
                className="sg-btn sg-toggle"
                aria-expanded={foldOpen}
                aria-controls="sg-fold"
                onClick={() => {
                  if (foldOpen) {
                    setInfoStat(null)
                    setHoverTip(null)
                  }
                  setFoldOpen((o) => !o)
                }}
              >
                {foldOpen ? 'Hide choices' : 'Show choices'}
              </button>
              <div id="sg-fold" className="sg-fold">
                <div
                  className="sg-fold-in"
                  inert={isNarrowFold && !foldOpen}
                  aria-hidden={isNarrowFold && !foldOpen ? true : undefined}
                >
                  <div className="sg-choices">
                    {currentRound!.choices.map((choice, choiceIdx) => {
                      const isAnswer = choice.id === currentRound!.answer.id
                      const isPicked = choice.id === currentPick
                      const stateClass = !answered
                        ? clueReady
                          ? ''
                          : 'pending'
                        : isAnswer
                          ? 'answered correct'
                          : isPicked
                            ? 'answered wrong'
                            : 'answered'
                      return (
                        <div key={choice.id} className={`sg-choice ${stateClass}`}>
                          <button
                            ref={choiceIdx === 0 ? firstChoiceBtnRef : undefined}
                            type="button"
                            disabled={answered || !clueReady}
                            onClick={() => choose(choice.id)}
                            className="sg-option"
                          >
                            {choice.name}
                          </button>
                          {isCompactInfo ? (
                            <button
                              type="button"
                              aria-label={`About ${choice.name}`}
                              aria-expanded={infoStat?.id === choice.id}
                              onClick={() => setInfoStat((cur) => (cur?.id === choice.id ? null : choice))}
                              className="sg-mark"
                            >
                              i
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`About ${choice.name}`}
                              aria-expanded={hoverTip?.stat.id === choice.id}
                              onPointerEnter={(e) => openHoverTip(e.currentTarget, choice)}
                              onPointerLeave={closeHoverTip}
                              onFocus={(e) => openHoverTip(e.currentTarget, choice)}
                              onBlur={closeHoverTip}
                              className="sg-mark"
                            >
                              i
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div
                ref={verdictRef}
                className="sg-verdict"
                data-hidden={!answered}
                inert={!answered}
                aria-hidden={!answered}
              >
                <div className="sg-verdict-in">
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
                      ref={nextBtnRef}
                      type="button"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && e.repeat) e.preventDefault()
                      }}
                      onClick={advanceRound}
                      className="sg-btn"
                    >
                      {roundIdx + 1 < STATLAS_ROUNDS ? 'Next globe →' : 'See your result →'}
                    </button>
                  </div>
                  {answered && <StatDetails stat={currentRound!.answer} ramp={ramp} />}
                </div>
              </div>
            </div>
          ) : (
            <div className="sg-finish">
              <div className="sg-finish-bar">
                <div>
                  <h2>
                    You got {correctCount} of {STATLAS_ROUNDS} · {score} / {STATLAS_MAX_SCORE} pts
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    {isPracticeResult('statlas', dailyDay) ? (
                      'Future preview · not ranked'
                    ) : pendingSync ? (
                      'Saved on this device · sync pending'
                    ) : (
                      <SavedNote />
                    )}
                  </p>
                </div>
                <div className="sg-finish-actions">
                  <button
                    ref={scoreBtnRef}
                    type="button"
                    onClick={() => setScoreModalOpen(true)}
                    className="sg-btn sg-btn-ghost"
                  >
                    Score
                  </button>
                  <button
                    type="button"
                    data-hotkey={scoreModalOpen ? undefined : 's'}
                    onClick={handleShare}
                    className="sg-btn"
                  >
                    {copied ? 'Copied!' : 'Share'}
                  </button>
                </div>
              </div>
              {shareFallback && !scoreModalOpen && (
                <pre
                  className="mb-3 overflow-x-auto border p-2 text-xs"
                  style={{ borderColor: 'var(--border)', background: 'var(--panel)' }}
                >
                  {shareFallback}
                </pre>
              )}
              <p className="sg-review-label">Review globes — select a round to inspect</p>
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
              <div className="sg-review-detail">
                <h3>{activeStat.name}</h3>
                <StatDetails stat={activeStat} ramp={ramp} />
              </div>
            </div>
          )}
        </aside>
      </div>

      {scoreModalOpen && (
        <div
          className="sg-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setScoreModalOpen(false)
          }}
        >
          <div ref={modalRef} className="sg-modal" role="dialog" aria-modal="true" aria-labelledby="sg-modal-title">
            <div className="sg-modal-head">
              <span className="sg-kicker">
                Edition #{puzzle.editionId} · {dailyDay}
              </span>
              <button
                ref={modalCloseBtnRef}
                type="button"
                className="sg-modal-close"
                aria-label="Close score dialog"
                onClick={() => setScoreModalOpen(false)}
              >
                ×
              </button>
            </div>
            <h2 id="sg-modal-title">{correctCount === STATLAS_ROUNDS ? 'All correct' : 'Statlas'}</h2>
            <p className="sg-modal-headline">
              {correctCount} / {STATLAS_ROUNDS}
            </p>
            <p className="sg-modal-sub">
              Globes named · {score} / {STATLAS_MAX_SCORE} points
            </p>
            <div className="sg-modal-marks" aria-label="Round results">
              {puzzle.rounds.map((r, i) => {
                const ok = picks[i] === r.answer.id
                return (
                  <span
                    key={r.answer.id}
                    className={`sg-modal-mark ${ok ? 'won' : 'lost'}`}
                    title={`Globe ${i + 1}: ${r.answer.name}`}
                  >
                    {ok ? '✅' : '❌'}
                  </span>
                )
              })}
            </div>
            <p className="sg-modal-status">
              {isPracticeResult('statlas', dailyDay) ? (
                'Future preview · not ranked'
              ) : pendingSync ? (
                'Saved on this device · sync pending'
              ) : (
                <SavedNote />
              )}
            </p>
            {shareFallback && (
              <pre
                className="mb-3 overflow-x-auto border p-2 text-xs"
                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
              >
                {shareFallback}
              </pre>
            )}
            <div className="sg-modal-actions">
              <button type="button" onClick={() => setScoreModalOpen(false)} className="sg-btn sg-btn-ghost">
                Review globes
              </button>
              <button type="button" data-hotkey="s" onClick={handleShare} className="sg-btn">
                {copied ? 'Copied!' : 'Share'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div ref={tipRef} className="sg-tip" role="tooltip" hidden={!hoverTip || isCompactInfo}>
        {hoverTip && (
          <>
            <h3>{hoverTip.stat.name}</h3>
            <p>{hoverTip.stat.definition}</p>
            <p>
              Flat land is {hoverTip.stat.legend[0]}. The tallest columns are {hoverTip.stat.legend[1]}.
            </p>
            <p className="sg-source">
              Source: {hoverTip.stat.source}
              {hoverTip.stat.licence ? ` (${hoverTip.stat.licence})` : ''}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
