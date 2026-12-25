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

type HexCell = {
  center: StatlasVec3
  verts: StatlasVec3[]
  edgeNormals: StatlasVec3[]
  rand: number
}

const BAYER_4X4 = [
  -0.46875, 0.03125, -0.34375, 0.15625, 0.28125, -0.21875, 0.40625, -0.09375, -0.28125, 0.21875, -0.40625, 0.09375,
  0.46875, -0.03125, 0.34375, -0.15625,
]

/** Builds a seamlessly tiling geodesic hex/pentagon grid over the unit sphere by taking the dual of a subdivided icosahedron. */
function buildGeodesicHexGrid(freq: number): HexCell[] {
  const phi = (1 + Math.sqrt(5)) / 2
  const rawVerts: StatlasVec3[] = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ].map((v) => unitVec3(v as StatlasVec3))
  const icoFaces: [number, number, number][] = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ]

  const verts: StatlasVec3[] = []
  const vertMap = new Map<string, number>()
  const addVert = (p: StatlasVec3): number => {
    const u = unitVec3(p)
    const key = `${Math.round(u[0] * 1e5)},${Math.round(u[1] * 1e5)},${Math.round(u[2] * 1e5)}`
    const hit = vertMap.get(key)
    if (hit !== undefined) return hit
    const idx = verts.length
    verts.push(u)
    vertMap.set(key, idx)
    return idx
  }

  const tris: [number, number, number][] = []
  for (const [ia, ib, ic] of icoFaces) {
    const a = rawVerts[ia]!
    const b = rawVerts[ib]!
    const c = rawVerts[ic]!
    const grid: number[][] = []
    for (let i = 0; i <= freq; i++) {
      const row: number[] = []
      for (let j = 0; j <= freq - i; j++) {
        const k = freq - i - j
        row.push(
          addVert([
            (a[0] * i + b[0] * j + c[0] * k) / freq,
            (a[1] * i + b[1] * j + c[1] * k) / freq,
            (a[2] * i + b[2] * j + c[2] * k) / freq,
          ]),
        )
      }
      grid.push(row)
    }
    for (let i = 0; i < freq; i++) {
      for (let j = 0; j < freq - i; j++) {
        const v0 = grid[i]![j]!
        const v1 = grid[i + 1]![j]!
        const v2 = grid[i]![j + 1]!
        tris.push([v0, v1, v2])
        if (i + j + 1 < freq) {
          const v3 = grid[i + 1]![j + 1]!
          tris.push([v1, v3, v2])
        }
      }
    }
  }

  const triCenters: StatlasVec3[] = tris.map(([i0, i1, i2]) => {
    const p0 = verts[i0]!
    const p1 = verts[i1]!
    const p2 = verts[i2]!
    return unitVec3([p0[0] + p1[0] + p2[0], p0[1] + p1[1] + p2[1], p0[2] + p1[2] + p2[2]])
  })

  const adj: number[][] = Array.from({ length: verts.length }, () => [])
  for (let t = 0; t < tris.length; t++) {
    const [i0, i1, i2] = tris[t]!
    adj[i0]!.push(t)
    adj[i1]!.push(t)
    adj[i2]!.push(t)
  }

  return verts.map((center, idx) => {
    const ref: StatlasVec3 = Math.abs(center[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const t1 = unitVec3([
      ref[1] * center[2] - ref[2] * center[1],
      ref[2] * center[0] - ref[0] * center[2],
      ref[0] * center[1] - ref[1] * center[0],
    ])
    const t2: StatlasVec3 = [
      center[1] * t1[2] - center[2] * t1[1],
      center[2] * t1[0] - center[0] * t1[2],
      center[0] * t1[1] - center[1] * t1[0],
    ]
    const ordered = adj[idx]!.map((ti) => {
      const p = triCenters[ti]!
      const dx = p[0] - center[0]
      const dy = p[1] - center[1]
      const dz = p[2] - center[2]
      const ang = Math.atan2(dx * t2[0] + dy * t2[1] + dz * t2[2], dx * t1[0] + dy * t1[1] + dz * t1[2])
      return { p, ang }
    })
      .sort((a, b) => a.ang - b.ang)
      .map((item) => item.p)

    const edgeNormals = ordered.map((p, k) => {
      const q = ordered[(k + 1) % ordered.length]!
      const ex = q[0] - p[0]
      const ey = q[1] - p[1]
      const ez = q[2] - p[2]
      const nx = ey * center[2] - ez * center[1]
      const ny = ez * center[0] - ex * center[2]
      const nz = ex * center[1] - ey * center[0]
      const n = unitVec3([nx, ny, nz])
      const mx = (p[0] + q[0]) * 0.5 - center[0]
      const my = (p[1] + q[1]) * 0.5 - center[1]
      const mz = (p[2] + q[2]) * 0.5 - center[2]
      return n[0] * mx + n[1] * my + n[2] * mz >= 0 ? n : ([-n[0], -n[1], -n[2]] as StatlasVec3)
    })

    const hash = Math.sin(idx * 12.9898 + 78.233) * 43758.5453
    return { center, verts: ordered, edgeNormals, rand: hash - Math.floor(hash) }
  })
}

const HEX_CELLS: HexCell[] = buildGeodesicHexGrid(18)
const cellHeightsCache = new WeakMap<CubeRelief, Float32Array>()

/** Computes and caches the normalized elevation [0..1] for each geodesic hex cell of a relief cube map. */
function getCellHeights(relief: CubeRelief): Float32Array {
  const hit = cellHeightsCache.get(relief)
  if (hit) return hit
  const out = new Float32Array(HEX_CELLS.length)
  for (let i = 0; i < HEX_CELLS.length; i++) {
    const cell = HEX_CELLS[i]!
    const c = cell.center
    const centerVal = sampleCubeDir(relief, c[0], c[1], c[2])
    let val = centerVal
    if (centerVal <= SEA_LEVEL) {
      // Recovers narrow coastal peninsulas and islands whose cell center falls just offshore.
      let sum = 0
      let landCount = 0
      const stride = Math.max(1, Math.floor(cell.verts.length / 3))
      for (let k = 0; k < cell.verts.length; k += stride) {
        const v = cell.verts[k]!
        const sv = sampleCubeDir(relief, (c[0] + v[0]) * 0.5, (c[1] + v[1]) * 0.5, (c[2] + v[2]) * 0.5)
        if (sv > SEA_LEVEL) {
          sum += sv
          landCount++
        }
      }
      if (landCount >= 2) val = sum / landCount
    }
    if (val > SEA_LEVEL) {
      out[i] = (val - SEA_LEVEL) / (255 - SEA_LEVEL)
    }
  }
  cellHeightsCache.set(relief, out)
  return out
}

/** Applies Statlas's non-linear column lift curve with continuous relief separation across low and high values. */
function liftStatlasHeight(h: number): number {
  if (h <= 0.015) return 0
  const s = h * h
  const edge0 = 0.2
  const edge1 = 0.62
  const t = Math.max(0, Math.min(1, (s - edge0) / (edge1 - edge0)))
  const smooth = t * t * (3 - 2 * t)
  const curved = (s * (1 + 0.3 * smooth)) / 1.3
  return Math.min(1, 0.03 + 0.14 * h + 0.83 * curved)
}

/** Applies 5-tone violet-shadow / warm-highlight shading matching TerrainGlobe.toned(). */
function toneStatlasColor(c: Rgb, t: number, isDark: boolean): Rgb {
  const band = Math.min(4, Math.max(0, Math.floor(t * 5)))
  if (band === 0) {
    const shadow: Rgb = isDark ? [0.11, 0.08, 0.25] : [0.2, 0.15, 0.42]
    return [
      c[0] * 0.54 * 0.7 + shadow[0] * 0.3,
      c[1] * 0.54 * 0.7 + shadow[1] * 0.3,
      c[2] * 0.54 * 0.7 + shadow[2] * 0.3,
    ]
  }
  if (band === 1) {
    const shadow: Rgb = isDark ? [0.16, 0.12, 0.34] : [0.24, 0.2, 0.48]
    return [
      c[0] * 0.76 * 0.84 + shadow[0] * 0.16,
      c[1] * 0.76 * 0.84 + shadow[1] * 0.16,
      c[2] * 0.76 * 0.84 + shadow[2] * 0.16,
    ]
  }
  if (band === 2) return c
  if (band === 3) {
    return [
      Math.min(1, c[0] * 1.07 * 0.9 + 0.1),
      Math.min(1, c[1] * 1.07 * 0.9 + 0.096),
      Math.min(1, c[2] * 1.07 * 0.9 + 0.072),
    ]
  }
  return [
    Math.min(1, c[0] * 1.14 * 0.78 + 0.22),
    Math.min(1, c[1] * 1.14 * 0.78 + 0.213),
    Math.min(1, c[2] * 1.14 * 0.78 + 0.172),
  ]
}

/** Computes a deterministic sphere-space wave highlight in [0, 1] for textured ocean cells. */
function sampleOceanWave(x: number, y: number, z: number): number {
  const ax = Math.abs(x)
  const ay = Math.abs(y)
  const az = Math.abs(z)
  let face = 0
  let sc = 0
  let tc = 0
  let ma = 1
  if (ax >= ay && ax >= az) {
    ma = ax || 1
    face = x > 0 ? 0 : 1
    sc = x > 0 ? -z : z
    tc = -y
  } else if (ay >= az) {
    ma = ay || 1
    face = y > 0 ? 2 : 3
    sc = x
    tc = y > 0 ? z : -z
  } else {
    ma = az || 1
    face = z > 0 ? 4 : 5
    sc = z > 0 ? x : -x
    tc = -y
  }
  const u = 0.5 * (sc / ma + 1) * 34
  const v = 0.5 * (tc / ma + 1) * 34
  const cu = Math.floor(u)
  const cv = Math.floor(v)
  const fu = u - cu
  const fv = v - cv
  let h = (cu * 374761393 + cv * 668265263 + face * 1442695041) | 0
  h = ((h ^ (h >>> 13)) * 1274126177) | 0
  const r = ((h ^ (h >>> 16)) >>> 0) / 4294967296
  if (r > 0.2) return 0
  const cx = 0.26 + ((r * 7.3) % 0.48)
  const cy = 0.28 + ((r * 13.7) % 0.44)
  if (Math.abs(fv - cy) < 0.08 && Math.abs(fu - cx) < 0.18) return 1
  return Math.abs(fv - (cy - 0.1)) < 0.06 && Math.abs(fu - (cx + 0.11)) < 0.08 ? 0.65 : 0
}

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

/** Returns the index of the geodesic hex cell closest to a geographic `(lat, lon)` coordinate. */
function findClosestHexCellIndex(lat: number, lon: number): number {
  const p = latLonToVec3(lat, lon)
  let bestIdx = 0
  let bestDot = -Infinity
  for (let i = 0; i < HEX_CELLS.length; i++) {
    const c = HEX_CELLS[i]!.center
    const d = c[0] * p[0] + c[1] * p[1] + c[2] * p[2]
    if (d > bestDot) {
      bestDot = d
      bestIdx = i
    }
  }
  return bestIdx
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
  const rawPoint = (stat as { point?: { lat?: unknown; lon?: unknown } }).point
  const pointLat = typeof rawPoint?.lat === 'number' && Number.isFinite(rawPoint.lat) ? rawPoint.lat : null
  const pointLon = typeof rawPoint?.lon === 'number' && Number.isFinite(rawPoint.lon) ? rawPoint.lon : null
  const pointCellIdx = useMemo(
    () => (pointLat !== null && pointLon !== null ? findClosestHexCellIndex(pointLat, pointLon) : null),
    [pointLat, pointLon],
  )
  const isPointStat = pointCellIdx !== null
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sphereBufRef = useRef<HTMLCanvasElement | null>(null)
  const sphereImgRef = useRef<ImageData | null>(null)
  const sphereKeyRef = useRef('')
  const [canvasBox, setCanvasBox] = useState<{ w: number; h: number }>({ w: 600, h: 440 })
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
  const [basemapError, setBasemapError] = useState(false)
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

  const loading = isPointStat ? !basemap && !basemapError : reliefState?.statId !== statId
  const unavailable = isPointStat ? basemapError : reliefState?.statId === statId && reliefState.status === 'error'
  const relief =
    !isPointStat && reliefState?.statId === statId && reliefState.status === 'ready' ? reliefState.relief : null
  const statVisualReady = isPointStat ? Boolean(basemap) : Boolean(relief)

  useEffect(() => {
    onReadyStatChange?.(statVisualReady ? statId : null)
  }, [onReadyStatChange, statId, statVisualReady])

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

  // Measures globe container content box so the canvas fills the available play area on resize.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => {
      const cs = getComputedStyle(el)
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
      const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
      const w = Math.max(120, Math.floor(el.clientWidth - padX))
      const h = Math.max(120, Math.floor(el.clientHeight > 60 ? el.clientHeight - padY : w))
      setCanvasBox((cur) => (Math.abs(cur.w - w) > 1 || Math.abs(cur.h - h) > 1 ? { w, h } : cur))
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
        if (!cancelled) {
          setBasemap(data)
          setBasemapError(false)
        }
      })
      .catch(() => {
        if (!cancelled) setBasemapError(true)
      })
    return () => {
      cancelled = true
    }
  }, [retryTick])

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
    if (isPointStat) return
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
  }, [isLocal, isPointStat, statId, retryTick])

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
    if (!statVisualReady) return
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
  }, [flat, statId, statVisualReady])

  // Draws the orthographic globe: ocean, Natural Earth land/borders, cube-map heatmap, and wave columns.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = canvasBox.w
    const h = canvasBox.h
    const minDim = Math.min(w, h)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cx = w / 2
    const cy = h / 2
    const radius = minDim * 0.4 * zoom
    const columnExt = 0.24
    const grow = growRef.current
    const basis = cameraBasis(cam.front, cam.up)
    const isDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'

    ctx.clearRect(0, 0, w, h)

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

    // Neutral grey ocean sphere with directional shading, clipped inside disc.
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.clip()

    const oceanGrad = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, radius * 0.08, cx, cy, radius)
    if (isDark) {
      oceanGrad.addColorStop(0, '#293042')
      oceanGrad.addColorStop(0.7, '#1b2030')
      oceanGrad.addColorStop(1, '#101420')
    } else {
      oceanGrad.addColorStop(0, '#969ca8')
      oceanGrad.addColorStop(0.7, '#757b88')
      oceanGrad.addColorStop(1, '#545966')
    }
    ctx.fillStyle = oceanGrad
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)

    if (relief) {
      // Matches the sphere buffer to the rendered disc pixel grid so dithered bathymetry and muted waves stay crisp.
      const bufSize = Math.max(180, Math.min(560, Math.round(radius * 2)))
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
          const oceanBands: Rgb[] = isDark
            ? [
                [0.24, 0.28, 0.38],
                [0.19, 0.23, 0.33],
                [0.15, 0.19, 0.28],
                [0.12, 0.15, 0.23],
                [0.1, 0.12, 0.19],
              ]
            : [
                [0.57, 0.59, 0.65],
                [0.5, 0.52, 0.59],
                [0.43, 0.45, 0.52],
                [0.37, 0.39, 0.46],
                [0.32, 0.34, 0.41],
              ]
          const waveTint: Rgb = isDark ? [0.42, 0.48, 0.64] : [0.68, 0.7, 0.76]
          const waveMix = isDark ? 0.26 : 0.28
          for (let py = 0; py < bufSize; py++) {
            const dy = (half - py) / half
            const bayerRow = (py & 3) * 4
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
              const limb = 0.9 + 0.1 * dz
              const dither = BAYER_4X4[bayerRow + (px & 3)]!
              if (val < SEA_LEVEL) {
                const deep = (val - SEA_LEVEL) / SEA_LEVEL + dither * 0.05
                const band = deep > -0.14 ? 0 : deep > -0.38 ? 1 : deep > -0.62 ? 2 : deep > -0.8 ? 3 : 4
                const oceanCol = oceanBands[band]!
                const wave = sampleOceanWave(nx, ny, nz)
                const shade = (0.8 + 0.24 * ndotl) * limb
                let r = oceanCol[0] * shade
                let g = oceanCol[1] * shade
                let b = oceanCol[2] * shade
                if (wave > 0) {
                  const m = wave * waveMix
                  r = r * (1 - m) + waveTint[0] * m
                  g = g * (1 - m) + waveTint[1] * m
                  b = b * (1 - m) + waveTint[2] * m
                }
                dst[di] = Math.min(255, Math.round(r * 255))
                dst[di + 1] = Math.min(255, Math.round(g * 255))
                dst[di + 2] = Math.min(255, Math.round(b * 255))
                dst[di + 3] = 255
              } else {
                const h = (val - SEA_LEVEL) / (255 - SEA_LEVEL)
                const rawCol = interpolateRamp(ramp, h)
                const col: Rgb = [
                  Math.round(rawCol[0] * 11) / 11,
                  Math.round(rawCol[1] * 11) / 11,
                  Math.round(rawCol[2] * 11) / 11,
                ]
                const ao = flat || h <= 0.015 ? 1 : 0.84
                const landShade = (0.86 + 0.2 * ndotl) * limb * ao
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
        const prevSmooth = ctx.imageSmoothingEnabled
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(buf, cx - radius, cy - radius, radius * 2, radius * 2)
        ctx.imageSmoothingEnabled = prevSmooth
      }
    } else if (basemap?.land) {
      ctx.fillStyle = rgbCss(ramp[0]!)
      fillSpherePolygons(ctx, basemap.land.coordinates, basis, cx, cy, radius)
      if (basemap.lakes) {
        ctx.fillStyle = isDark ? '#1d2333' : '#757b88'
        fillSpherePolygons(ctx, basemap.lakes.coordinates, basis, cx, cy, radius)
      }
      if (pointCellIdx !== null) {
        const cell = HEX_CELLS[pointCellIdx]!
        const { front, right, up } = basis
        const cvz = cell.center[0] * front[0] + cell.center[1] * front[1] + cell.center[2] * front[2]
        if (cvz > -0.15) {
          const peakRaw = ramp[ramp.length - 1]!
          const peakQuant: Rgb = [
            Math.round(peakRaw[0] * 9) / 9,
            Math.round(peakRaw[1] * 9) / 9,
            Math.round(peakRaw[2] * 9) / 9,
          ]
          ctx.beginPath()
          cell.verts.forEach((v, k) => {
            const vv = v[0] * front[0] + v[1] * front[1] + v[2] * front[2]
            let vx = v[0] * right[0] + v[1] * right[1] + v[2] * right[2]
            let vy = v[0] * up[0] + v[1] * up[1] + v[2] * up[2]
            if (vv < 0) {
              const len = Math.hypot(vx, vy) || 1
              vx /= len
              vy /= len
            }
            const sx = cx + vx * radius
            const sy = cy - vy * radius
            if (k === 0) ctx.moveTo(sx, sy)
            else ctx.lineTo(sx, sy)
          })
          ctx.closePath()
          ctx.fillStyle = rgbCss(toneStatlasColor(peakQuant, 0.5, isDark))
          ctx.fill()
        }
      }
    }

    const haloStroke = isDark ? 'rgba(12, 9, 28, 0.72)' : 'rgba(255, 255, 255, 0.76)'
    const borderStroke = isDark ? 'rgba(255, 197, 61, 0.88)' : 'rgba(18, 14, 42, 0.9)'
    const haloWidth = Math.max(1.8, 2.0 * Math.sqrt(zoom))
    const borderWidth = Math.max(0.95, 1.15 * Math.sqrt(zoom))
    const drawCrispBorders = (lines: readonly number[][][], scaleAt?: (x: number, y: number, z: number) => number) => {
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.lineWidth = haloWidth
      ctx.strokeStyle = haloStroke
      drawSphereLines(ctx, lines, basis, cx, cy, radius, scaleAt)
      ctx.lineWidth = borderWidth
      ctx.strokeStyle = borderStroke
      drawSphereLines(ctx, lines, basis, cx, cy, radius, scaleAt)
    }

    if (showBorders && basemap && (!relief || grow <= 0.01)) {
      if (!relief && basemap.coast) {
        drawCrispBorders(basemap.coast.coordinates)
      }
      if (basemap.borders) {
        drawCrispBorders(basemap.borders.coordinates)
      }
    }

    ctx.restore()

    // Subtle globe rim stroke so 3D limb shading and columns define the silhouette.
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.strokeStyle = isDark ? 'rgba(176, 155, 255, 0.34)' : 'rgba(29, 24, 56, 0.36)'
    ctx.lineWidth = 1.25
    ctx.stroke()

    // Draws geodesic 3D extruded hexagonal prisms with distinct shaded side walls and flat caps.
    if ((relief || pointCellIdx !== null) && grow > 0.01) {
      const { front, right, up } = basis
      const cellHeights = relief ? getCellHeights(relief) : null
      const cols: { cell: HexCell; vz: number; h: number; colH: number }[] = []
      const margin = radius * (columnExt + 0.08)
      const startIdx = cellHeights ? 0 : pointCellIdx!
      const endIdx = cellHeights ? HEX_CELLS.length : pointCellIdx! + 1
      for (let i = startIdx; i < endIdx; i++) {
        const h = cellHeights ? cellHeights[i]! : 1
        if (h <= 0.015) continue
        const cell = HEX_CELLS[i]!
        const c = cell.center
        const vz = c[0] * front[0] + c[1] * front[1] + c[2] * front[2]
        if (vz < 0.025) continue
        const vx = c[0] * right[0] + c[1] * right[1] + c[2] * right[2]
        const vy = c[0] * up[0] + c[1] * up[1] + c[2] * up[2]
        if (zoom > 1.05) {
          const sx = cx + vx * radius
          const sy = cy - vy * radius
          if (sx < -margin || sx > w + margin || sy < -margin || sy > h + margin) continue
        }
        const waveSeed = Math.max(0, Math.min(1, 0.65 * (vx * 0.5 + 0.5) + 0.35 * cell.rand))
        const f = Math.max(0, Math.min(1, grow * 2.2 - waveSeed * 1.2))
        const eased = f * f * (3 - 2 * f)
        const colH = liftStatlasHeight(h) * eased
        if (colH > 0.003) cols.push({ cell, vz, h, colH })
      }
      cols.sort((a, b) => a.vz - b.vz)
      const capOutline = isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(18, 14, 42, 0.44)'
      const wallOutline = isDark ? 'rgba(8, 6, 20, 0.55)' : 'rgba(14, 10, 34, 0.56)'
      const outlineW = Math.max(0.7, Math.min(1.1, radius * 0.0055))
      const baseX: number[] = []
      const baseY: number[] = []
      const topX: number[] = []
      const topY: number[] = []
      ctx.lineJoin = 'round'
      for (const item of cols) {
        const { cell, h, colH } = item
        const ext = 1 + colH * columnExt
        const m = cell.verts.length
        for (let k = 0; k < m; k++) {
          const v = cell.verts[k]!
          const vv = v[0] * front[0] + v[1] * front[1] + v[2] * front[2]
          let vx = v[0] * right[0] + v[1] * right[1] + v[2] * right[2]
          let vy = v[0] * up[0] + v[1] * up[1] + v[2] * up[2]
          if (vv < 0) {
            const len = Math.hypot(vx, vy) || 1
            vx /= len
            vy /= len
          }
          baseX[k] = cx + vx * radius
          baseY[k] = cy - vy * radius
          topX[k] = cx + vx * radius * ext
          topY[k] = cy - vy * radius * ext
        }

        const rawRgb = interpolateRamp(ramp, h)
        const quantRgb: Rgb = [
          Math.round(rawRgb[0] * 9) / 9,
          Math.round(rawRgb[1] * 9) / 9,
          Math.round(rawRgb[2] * 9) / 9,
        ]
        const wallBase: Rgb = [quantRgb[0] * 0.8, quantRgb[1] * 0.78, quantRgb[2] * 0.85]

        // Draws only camera-facing side walls using 2D screen-space quad orientation.
        ctx.lineWidth = outlineW
        ctx.strokeStyle = wallOutline
        for (let k = 0; k < m; k++) {
          const k2 = (k + 1) % m
          const ax = baseX[k2]! - baseX[k]!
          const ay = baseY[k2]! - baseY[k]!
          const bx = topX[k]! - baseX[k]!
          const by = topY[k]! - baseY[k]!
          if (ax * by - ay * bx >= -0.25) continue
          const wn = cell.edgeNormals[k]!
          const wvx = wn[0] * right[0] + wn[1] * right[1] + wn[2] * right[2]
          const wvy = wn[0] * up[0] + wn[1] * up[1] + wn[2] * up[2]
          const wvz = wn[0] * front[0] + wn[1] * front[1] + wn[2] * front[2]
          const lit = wvx * -0.62 + wvy * 0.62 + wvz * 0.48
          const wallRgb: Rgb =
            lit > 0.1
              ? toneStatlasColor(wallBase, 0.3, isDark)
              : lit > -0.22
                ? toneStatlasColor(wallBase, 0.08, isDark)
                : [
                    wallBase[0] * 0.28 + (isDark ? 0.03 : 0.05),
                    wallBase[1] * 0.24 + (isDark ? 0.02 : 0.04),
                    wallBase[2] * 0.38 + (isDark ? 0.08 : 0.12),
                  ]
          ctx.beginPath()
          ctx.moveTo(baseX[k]!, baseY[k]!)
          ctx.lineTo(baseX[k2]!, baseY[k2]!)
          ctx.lineTo(topX[k2]!, topY[k2]!)
          ctx.lineTo(topX[k]!, topY[k]!)
          ctx.closePath()
          ctx.fillStyle = rgbCss(wallRgb)
          ctx.fill()
          ctx.stroke()
        }

        // Crisp flat hexagonal/pentagonal top cap preserving full ramp saturation against shaded sidewalls.
        const capRgb = toneStatlasColor(quantRgb, 0.5, isDark)
        ctx.beginPath()
        ctx.moveTo(topX[0]!, topY[0]!)
        for (let k = 1; k < m; k++) ctx.lineTo(topX[k]!, topY[k]!)
        ctx.closePath()
        ctx.fillStyle = rgbCss(capRgb)
        ctx.fill()
        ctx.strokeStyle = capOutline
        ctx.lineWidth = outlineW
        ctx.stroke()
      }

      // Drapes crisp country borders atop raised columns with a bright/dark halo for contrast over deep peaks.
      if (relief && showBorders && basemap?.borders) {
        const scaleAt = (x: number, y: number, z: number) => {
          const val = sampleCubeDir(relief, x, y, z)
          if (val <= SEA_LEVEL) return 1
          const h = (val - SEA_LEVEL) / (255 - SEA_LEVEL)
          return 1 + liftStatlasHeight(h) * grow * columnExt
        }
        drawCrispBorders(basemap.borders.coordinates, scaleAt)
      }
    }
  }, [basemap, cam, canvasBox, drawTick, flat, pointCellIdx, ramp, relief, showBorders, statId, zoom])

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
          className="cursor-grab touch-none active:cursor-grabbing"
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
                  width: rect.width || canvasBox.w,
                  height: rect.height || canvasBox.h,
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
              const radius = Math.max(
                40,
                Math.min(rect.width || canvasBox.w, rect.height || canvasBox.h) * 0.4 * zoomRef.current,
              )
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
                  if (isPointStat) setBasemapError(false)
                  else setReliefState(null)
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
    modalCloseBtnRef.current?.focus({ preventScroll: true })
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
    if (answered || done) {
      focusRoundRef.current = false
    }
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
      const collapsedToggle = isNarrowFold && !foldOpen
      if (!collapsedToggle && !clueReady) return
      focusRoundRef.current = false
      const active = document.activeElement
      const stillWaiting =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        Boolean(verdictRef.current?.contains(active))
      if (!stillWaiting) return
      const target = collapsedToggle ? toggleBtnRef.current : firstChoiceBtnRef.current
      target?.focus({ preventScroll: true })
    }
  }, [answered, clueReady, done, foldOpen, isNarrowFold, roundIdx])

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
      <div className="sg-top" inert={scoreModalOpen} aria-hidden={scoreModalOpen ? true : undefined}>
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

      <div className="sg-body" inert={scoreModalOpen} aria-hidden={scoreModalOpen ? true : undefined}>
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

      <div ref={tipRef} className="sg-tip" role="tooltip" hidden={!hoverTip || isCompactInfo || scoreModalOpen}>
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
