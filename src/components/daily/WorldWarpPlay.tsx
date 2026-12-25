'use client'

/**
 * Interactive World Warp daily player: renders the Geographido-styled cartogram-warped
 * world map with zoom/pan controls, optional Natural Earth Equal Earth reference-map toggle,
 * continent-colored country paths, clamped pointer/tap tooltip, 250ms map fade, 4-choice
 * cards with info popovers, keyboard shortcuts, and verified sfjc.dev score saving.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey } from '@/lib/daily/saved-run'
import { RESULT_QUEUED, RESULTS_CHANGED, getPlayer, isPracticeResult, logResult, pendingResults } from '@/lib/results'
import {
  WORLD_WARP_MAX_POINTS,
  WORLD_WARP_MORPH_MS,
  WORLD_WARP_POINTS_PER_ROUND,
  WORLD_WARP_ROUNDS,
  buildWorldWarpDisplayCountries,
  formatWorldWarpLabel,
  formatWorldWarpPeriod,
  formatWorldWarpValue,
  interpolateWorldWarpMorph,
  prepareWorldWarpMorph,
  readableWorldWarpUnit,
  replayWorldWarp,
  topWorldWarpValues,
  worldWarpCleanOrg,
  worldWarpGist,
  worldWarpInfoSources,
  worldWarpSpansYears,
  type WorldWarpMorphItem,
  type WorldWarpPuzzle,
} from '@/lib/world-warp'

const LEGEND_ITEMS: Array<{ label: string; colorVar: string }> = [
  { label: 'North America', colorVar: 'var(--wc-north-america)' },
  { label: 'South America', colorVar: 'var(--wc-south-america)' },
  { label: 'Europe', colorVar: 'var(--wc-europe)' },
  { label: 'Africa', colorVar: 'var(--wc-africa)' },
  { label: 'Asia', colorVar: 'var(--wc-asia)' },
  { label: 'Oceania', colorVar: 'var(--wc-oceania)' },
  { label: 'No data', colorVar: 'var(--wc-none)' },
]

const CONTINENT_VAR: Record<string, string> = {
  'North America': 'var(--wc-north-america)',
  'South America': 'var(--wc-south-america)',
  Europe: 'var(--wc-europe)',
  Africa: 'var(--wc-africa)',
  Asia: 'var(--wc-asia)',
  Oceania: 'var(--wc-oceania)',
}

const MAX_ZOOM = 50
const DRAG_SLOP = 4
const RUN_EVENT = 'sfjc-ww-run'
const EMPTY_PICKS: number[] = []
const parsedPicksCache = new Map<string, number[]>()

function readStoredPicks(storageKey: string): number[] {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return EMPTY_PICKS
    const cached = parsedPicksCache.get(raw)
    if (cached) return cached
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > WORLD_WARP_ROUNDS) return EMPTY_PICKS
    const valid = parsed.every((p) => typeof p === 'number' && Number.isInteger(p) && p >= 0 && p < 4)
    if (!valid) return EMPTY_PICKS
    const out = parsed as number[]
    parsedPicksCache.set(raw, out)
    return out
  } catch {
    return EMPTY_PICKS
  }
}

function useStoredWorldWarpPicks(storageKey: string): number[] {
  return useSyncExternalStore(
    (cb) => {
      const onStorage = (e: StorageEvent) => {
        if (e.key === null || e.key === storageKey) cb()
      }
      window.addEventListener('storage', onStorage)
      window.addEventListener(RUN_EVENT, cb)
      return () => {
        window.removeEventListener('storage', onStorage)
        window.removeEventListener(RUN_EVENT, cb)
      }
    },
    () => readStoredPicks(storageKey),
    () => EMPTY_PICKS,
  )
}

type Props = {
  puzzle: WorldWarpPuzzle
}

type TipPosition = {
  x: number
  y: number
  above: boolean
  alignRight: boolean
}

type ViewBox = {
  x: number
  y: number
  w: number
  h: number
}

/** Grows the base world extent along its short axis to match the SVG container aspect ratio. */
function fittedExtent(baseW: number, baseH: number, boxW: number, boxH: number): ViewBox {
  if (boxW <= 0 || boxH <= 0) return { x: 0, y: 0, w: baseW, h: baseH }
  const aspect = boxW / boxH
  let w = baseW
  let h = baseH
  if (baseW / baseH < aspect) w = baseH * aspect
  else h = baseW / aspect
  return { x: baseW / 2 - w / 2, y: baseH / 2 - h / 2, w, h }
}

/** Computes a clamped viewBox centered at `(cx, cy)` with `zoom` inside the fitted `home` extent. */
function viewBoxForCamera(home: ViewBox, cx: number, cy: number, zoom: number): ViewBox {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom))
  const w = home.w / z
  const h = home.h / z
  const x = Math.min(home.x + home.w - w, Math.max(home.x, cx - w / 2))
  const y = Math.min(home.y + home.h - h, Math.max(home.y, cy - h / 2))
  return { x, y, w, h }
}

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

export default function WorldWarpPlay({ puzzle }: Props) {
  const storageKey = runKey('world-warp', puzzle.day, puzzle.day)
  const storedPicks = useStoredWorldWarpPicks(storageKey)
  const [fallbackPicks, setFallbackPicks] = useState<number[]>(EMPTY_PICKS)
  const picks = storedPicks.length >= fallbackPicks.length ? storedPicks : fallbackPicks
  const [manualRoundIdx, setManualRoundIdx] = useState<number | null>(null)
  const [manualSummary, setManualSummary] = useState<boolean | null>(null)
  const [comparing, setComparing] = useState(false)
  const [settledComparing, setSettledComparing] = useState(false)
  const [panelBox, setPanelBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [viewState, setViewState] = useState<{ roundNum: number; cx: number; cy: number; zoom: number } | null>(null)
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null)
  const [tipPos, setTipPos] = useState<TipPosition | null>(null)
  const [openInfoIdx, setOpenInfoIdx] = useState<number | null>(null)
  const [scoreModalOpen, setScoreModalOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [shareFallback, setShareFallback] = useState<string | null>(null)

  const pendingSync = usePendingSync()
  const startRef = useRef<number | null>(null)
  const savedRef = useRef(false)
  const mapPanelRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null)
  const suppressHoverRef = useRef(false)
  const isMorphingRef = useRef(false)
  const morphRef = useRef<{
    roundNum: number
    progress: number
    rafId: number
    prepared: WorldWarpMorphItem[] | null
  }>({ roundNum: -1, progress: 0, rafId: 0, prepared: null })
  const resultRef = useRef<HTMLDivElement | null>(null)
  const nextBtnRef = useRef<HTMLButtonElement | null>(null)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const modalCloseBtnRef = useRef<HTMLButtonElement | null>(null)
  const scoreBtnRef = useRef<HTMLButtonElement | null>(null)
  const focusNextRef = useRef(false)
  const dragRef = useRef<{
    id: number
    startX: number
    startY: number
    cx: number
    cy: number
    zoom: number
    moved: boolean
  } | null>(null)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ d: number; zoom: number; mx: number; my: number } | null>(null)

  useEffect(() => {
    if (startRef.current === null) startRef.current = Date.now()
  }, [])

  const allAnswered = picks.length >= WORLD_WARP_ROUNDS
  const showSummary = manualSummary ?? allAnswered
  const roundIdx = manualRoundIdx ?? Math.min(picks.length, WORLD_WARP_ROUNDS - 1)
  const round = puzzle.rounds[Math.min(roundIdx, puzzle.rounds.length - 1)]
  const currentPick = picks[roundIdx]
  const answered = currentPick !== undefined
  const hasReference = !!puzzle.referenceCountries && Object.keys(puzzle.referenceCountries).length > 0

  const toggleCompare = useCallback(() => {
    if (!hasReference) return
    suppressHoverRef.current = true
    setHoveredCountry(null)
    setTipPos(null)
    setComparing((c) => !c)
  }, [hasReference])

  // Measures the map panel content box so the SVG viewBox adapts its framing to the viewport aspect ratio.
  useEffect(() => {
    const el = mapPanelRef.current
    if (!el || showSummary) return
    const measure = () => {
      const cs = getComputedStyle(el)
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
      const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
      const w = Math.max(0, Math.round(el.clientWidth - padX))
      const h = Math.max(0, Math.round(el.clientHeight - padY))
      setPanelBox((cur) => (Math.abs(cur.w - w) > 1 || Math.abs(cur.h - h) > 1 ? { w, h } : cur))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [showSummary])

  const roundW = comparing ? 1000 : (round?.width ?? 1000)
  const roundH = comparing ? 500 : (round?.height ?? 500)
  const home = useMemo(
    () => fittedExtent(roundW, roundH, panelBox.w, panelBox.h),
    [panelBox.h, panelBox.w, roundH, roundW],
  )
  const currentZoom = round && viewState && viewState.roundNum === round.number ? viewState.zoom : 1
  const view = useMemo<ViewBox>(() => {
    if (round && viewState && viewState.roundNum === round.number && viewState.zoom > 1.001) {
      return viewBoxForCamera(home, viewState.cx, viewState.cy, viewState.zoom)
    }
    return home
  }, [home, round, viewState])
  const isZoomed = currentZoom > 1.001

  const correctCount = useMemo(
    () => picks.reduce((acc, p, i) => acc + (p === puzzle.rounds[i]?.correctIndex ? 1 : 0), 0),
    [picks, puzzle.rounds],
  )
  const displayPoints = correctCount * WORLD_WARP_POINTS_PER_ROUND

  const hasTargetShares = useMemo(
    () => (round ? Object.values(round.countries).some((c) => c.targetShare !== undefined) : false),
    [round],
  )

  const resetZoom = useCallback(() => {
    setViewState(null)
  }, [])

  const zoomAtFraction = useCallback(
    (factor: number, fx: number, fy: number) => {
      if (!round) return
      setViewState((prev) => {
        const curZoom = prev && prev.roundNum === round.number ? prev.zoom : 1
        const cur = prev && prev.roundNum === round.number ? viewBoxForCamera(home, prev.cx, prev.cy, curZoom) : home
        const nextZoom = Math.min(MAX_ZOOM, Math.max(1, curZoom / factor))
        if (nextZoom <= 1.001) return null
        const anchorX = cur.x + fx * cur.w
        const anchorY = cur.y + fy * cur.h
        const nextW = home.w / nextZoom
        const nextH = home.h / nextZoom
        const nextBox = viewBoxForCamera(
          home,
          anchorX - fx * nextW + nextW / 2,
          anchorY - fy * nextH + nextH / 2,
          nextZoom,
        )
        return {
          roundNum: round.number,
          cx: nextBox.x + nextBox.w / 2,
          cy: nextBox.y + nextBox.h / 2,
          zoom: nextZoom,
        }
      })
    },
    [home, round],
  )

  const zoomAt = useCallback(
    (factor: number) => {
      zoomAtFraction(factor, 0.5, 0.5)
    },
    [zoomAtFraction],
  )

  const clientToSvg = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const svg = svgRef.current
      if (!svg) return [view.x + view.w / 2, view.y + view.h / 2]
      const ctm = svg.getScreenCTM()
      if (ctm && typeof svg.createSVGPoint === 'function') {
        const pt = svg.createSVGPoint()
        pt.x = clientX
        pt.y = clientY
        const mapped = pt.matrixTransform(ctm.inverse())
        return [mapped.x, mapped.y]
      }
      const rect = svg.getBoundingClientRect()
      if (!rect.width || !rect.height) return [view.x + view.w / 2, view.y + view.h / 2]
      return [
        view.x + ((clientX - rect.left) / rect.width) * view.w,
        view.y + ((clientY - rect.top) / rect.height) * view.h,
      ]
    },
    [view],
  )

  // Attaches a native non-passive wheel listener so zooming never scrolls the page or emits passive warnings.
  useEffect(() => {
    const panel = mapPanelRef.current
    if (!panel || showSummary) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
      const step = Math.max(-100, Math.min(100, px)) / 400
      const rect = svgRef.current?.getBoundingClientRect()
      const fx = rect && rect.width > 0 ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0.5
      const fy = rect && rect.height > 0 ? Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)) : 0.5
      zoomAtFraction(Math.exp(step), fx, fy)
    }
    panel.addEventListener('wheel', onWheel, { passive: false })
    return () => panel.removeEventListener('wheel', onWheel)
  }, [showSummary, zoomAtFraction])

  const handlePick = useCallback(
    (choiceIdx: number) => {
      if (answered || allAnswered || showSummary) return
      setOpenInfoIdx(null)
      focusNextRef.current = true
      const nextPicks = [...picks, choiceIdx]
      setManualRoundIdx(roundIdx)
      setManualSummary(false)
      setFallbackPicks(nextPicks)

      try {
        localStorage.setItem(storageKey, JSON.stringify(nextPicks))
        window.dispatchEvent(new Event(RUN_EVENT))
      } catch {}

      if (nextPicks.length === WORLD_WARP_ROUNDS && !savedRef.current) {
        savedRef.current = true
        const replayed = replayWorldWarp(puzzle.rounds, nextPicks)
        if (typeof replayed !== 'string') {
          const seconds = Math.max(1, Math.round((Date.now() - (startRef.current ?? Date.now())) / 1000))
          logResult('world-warp', replayed.score, replayed.correctCount, puzzle.day, {
            moves: nextPicks,
            max: WORLD_WARP_ROUNDS,
            solved: replayed.correctCount > 0,
            seconds,
            sourceDate: puzzle.day,
            puzzleId: puzzle.day,
          })
        }
      }
    },
    [allAnswered, answered, picks, puzzle.day, puzzle.rounds, roundIdx, showSummary, storageKey],
  )

  const scrollToTop = useCallback(() => {
    if (typeof window === 'undefined') return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth'
    requestAnimationFrame(() => {
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior })
      const main = mapPanelRef.current?.closest('main')
      if (main && main.scrollTop > 0) main.scrollTo({ top: 0, behavior })
      const shell = main?.parentElement
      if (shell && shell.scrollTop > 0) shell.scrollTo({ top: 0, behavior })
    })
  }, [])

  const handleNext = useCallback(() => {
    if (!answered) return
    setOpenInfoIdx(null)
    if (roundIdx + 1 < WORLD_WARP_ROUNDS) {
      setManualRoundIdx(roundIdx + 1)
      setComparing(false)
      setSettledComparing(false)
      setHoveredCountry(null)
      setTipPos(null)
    } else {
      setManualSummary(true)
      setScoreModalOpen(true)
    }
    scrollToTop()
  }, [answered, roundIdx, scrollToTop])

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

  // Moves focus to Next right after a pick and brings the verdict and full Next button into view.
  useEffect(() => {
    if (!focusNextRef.current || !answered || showSummary) return
    focusNextRef.current = false
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const revealVerdict = (behavior: ScrollBehavior) => {
      resultRef.current?.scrollIntoView({ block: 'nearest', behavior })
      nextBtnRef.current?.scrollIntoView({ block: 'nearest', behavior })
    }
    nextBtnRef.current?.focus({ preventScroll: true })
    const raf = requestAnimationFrame(() => revealVerdict(reduced ? 'auto' : 'smooth'))
    if (reduced) return () => cancelAnimationFrame(raf)
    // Re-align after ww-verdict-in / height transitions settle so the full Next button stays visible on phones.
    const timer = setTimeout(() => revealVerdict('smooth'), 240)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
    }
  }, [answered, roundIdx, showSummary])

  useEffect(() => {
    if (openInfoIdx === null) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (!target?.closest('.ww-choice')) setOpenInfoIdx(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [openInfoIdx])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return
      }
      if (e.key === 'Escape') {
        setOpenInfoIdx(null)
        setScoreModalOpen(false)
        return
      }
      if (scoreModalOpen || document.querySelector('[aria-modal="true"]')) return
      if (showSummary) return
      if (!answered && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1
        if (round && idx < round.choices.length) {
          e.preventDefault()
          handlePick(idx)
        }
        return
      }
      const isFocusedControl = !!target?.closest(
        'button, a, [href], input, textarea, select, summary, [role="button"], [contenteditable], [tabindex]:not([tabindex="-1"])',
      )
      if (answered && e.key === 'Enter' && !e.repeat && !isFocusedControl) {
        e.preventDefault()
        handleNext()
        return
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        zoomAt(1 / 1.5)
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        zoomAt(1.5)
      } else if (e.key === '0') {
        e.preventDefault()
        resetZoom()
      } else if ((e.key === 'c' || e.key === 'C') && hasReference) {
        e.preventDefault()
        toggleCompare()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    answered,
    handleNext,
    handlePick,
    hasReference,
    resetZoom,
    round,
    scoreModalOpen,
    showSummary,
    toggleCompare,
    zoomAt,
  ])

  function updateTipPosition(clientX: number, clientY: number) {
    const panel = mapPanelRef.current
    if (!panel) return
    const rect = panel.getBoundingClientRect()
    const x = Math.max(12, Math.min(rect.width - 12, clientX - rect.left))
    const y = Math.max(12, Math.min(rect.height - 12, clientY - rect.top))
    setTipPos({
      x,
      y,
      above: y > rect.height * 0.65,
      alignRight: x > rect.width * 0.68,
    })
  }

  async function handleShare() {
    const grid = picks.map((p, i) => (p === puzzle.rounds[i]?.correctIndex ? '✅' : '❌')).join('')
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://sfjc.dev'
    const link = `${origin}/games/world-warp?d=${puzzle.day}`
    const body = `I got ${correctCount} / ${WORLD_WARP_ROUNDS} maps (${displayPoints} / ${WORLD_WARP_MAX_POINTS}) in World Warp (${puzzle.day})!\n${grid}`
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
  }

  function jumpToRound(idx: number) {
    if (idx > picks.length && !allAnswered) return
    setManualSummary(false)
    setManualRoundIdx(idx)
    setComparing(false)
    setSettledComparing(false)
    setHoveredCountry(null)
    setTipPos(null)
    setOpenInfoIdx(null)
    scrollToTop()
  }

  const distortedPaths = useMemo(() => {
    if (!round) return []
    return buildWorldWarpDisplayCountries(round.countries, puzzle.referenceCountries, false)
  }, [puzzle.referenceCountries, round])

  const referencePaths = useMemo(() => {
    if (!round || !hasReference) return distortedPaths
    return buildWorldWarpDisplayCountries(round.countries, puzzle.referenceCountries, true)
  }, [distortedPaths, hasReference, puzzle.referenceCountries, round])

  const displayedPaths = settledComparing ? referencePaths : distortedPaths

  const displayedIds = useMemo(() => new Set(displayedPaths.map((p) => p.id)), [displayedPaths])

  // Animates smoothly and reversibly between distorted and reference geography on Compare toggle.
  useEffect(() => {
    const morph = morphRef.current
    if (morph.rafId) {
      cancelAnimationFrame(morph.rafId)
      morph.rafId = 0
    }
    if (!round || showSummary || !hasReference) {
      isMorphingRef.current = false
      return
    }
    if (morph.roundNum !== round.number) {
      morph.roundNum = round.number
      morph.progress = 0
      morph.prepared = null
    }
    const goal = comparing ? 1 : 0
    const targetPaths = comparing ? referencePaths : distortedPaths
    const applyExactEndpoints = () => {
      const svg = svgRef.current
      if (!svg) return
      const byId = new Map(targetPaths.map((item) => [item.id, item.d]))
      for (const el of svg.querySelectorAll<SVGPathElement>('.ww-country')) {
        const id = el.dataset.country
        if (!id) continue
        const d = byId.get(id)
        if (d !== undefined) el.setAttribute('d', d)
      }
    }
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || Math.abs(morph.progress - goal) < 1e-4) {
      morph.progress = goal
      isMorphingRef.current = false
      applyExactEndpoints()
      const raf = requestAnimationFrame(() => setSettledComparing(comparing))
      return () => cancelAnimationFrame(raf)
    }

    const svg = svgRef.current
    if (!svg) return
    isMorphingRef.current = true
    const prepared = (morph.prepared ??= prepareWorldWarpMorph(distortedPaths, referencePaths))
    const pathEls = new Map<string, SVGPathElement>()
    for (const el of svg.querySelectorAll<SVGPathElement>('.ww-country')) {
      const id = el.dataset.country
      if (id) pathEls.set(id, el)
    }
    const from = morph.progress
    const start = performance.now()
    const step = (now: number) => {
      if (!svg.isConnected || morphRef.current.roundNum !== round.number) {
        isMorphingRef.current = false
        morph.rafId = 0
        return
      }
      const elapsed = Math.max(0, now - start) / WORLD_WARP_MORPH_MS
      if (elapsed >= Math.abs(goal - from)) {
        morph.progress = goal
        morph.rafId = 0
        isMorphingRef.current = false
        applyExactEndpoints()
        setSettledComparing(comparing)
        return
      }
      const nextProgress = from + (goal > from ? elapsed : -elapsed)
      morph.progress = nextProgress
      const t = nextProgress * nextProgress * (3 - 2 * nextProgress)
      for (const item of prepared) {
        const el = pathEls.get(item.id)
        if (el) el.setAttribute('d', interpolateWorldWarpMorph(item.rings, t))
      }
      morph.rafId = requestAnimationFrame(step)
    }
    morph.rafId = requestAnimationFrame(step)
    return () => {
      if (morph.rafId) {
        cancelAnimationFrame(morph.rafId)
        morph.rafId = 0
      }
    }
  }, [comparing, distortedPaths, hasReference, referencePaths, round, showSummary])

  const prevViewStateRef = useRef<{ comparing: boolean; view: ViewBox }>({ comparing, view })

  // Keeps the active country selection and tooltip synced when switching Compare geography or zooming/panning.
  useLayoutEffect(() => {
    const prev = prevViewStateRef.current
    const viewChanged =
      prev.comparing !== comparing ||
      prev.view.x !== view.x ||
      prev.view.y !== view.y ||
      prev.view.w !== view.w ||
      prev.view.h !== view.h
    prevViewStateRef.current = { comparing, view }
    if (!hoveredCountry || showSummary) return
    if (!displayedIds.has(hoveredCountry)) {
      const raf = requestAnimationFrame(() => {
        setHoveredCountry(null)
        setTipPos(null)
      })
      return () => cancelAnimationFrame(raf)
    }
    if (!viewChanged) return
    const panel = mapPanelRef.current
    const svg = svgRef.current
    if (!panel || !svg) return
    const pathEl = svg.querySelector<SVGPathElement>(`.ww-country[data-country="${CSS.escape(hoveredCountry)}"]`)
    if (!pathEl) return
    const panelRect = panel.getBoundingClientRect()
    const pathRect = pathEl.getBoundingClientRect()
    if (pathRect.width === 0 && pathRect.height === 0) return
    const cx = pathRect.left + pathRect.width / 2
    const cy = pathRect.top + pathRect.height / 2
    const x = Math.max(12, Math.min(panelRect.width - 12, cx - panelRect.left))
    const y = Math.max(12, Math.min(panelRect.height - 12, cy - panelRect.top))
    const raf = requestAnimationFrame(() => {
      setTipPos({
        x,
        y,
        above: y > panelRect.height * 0.65,
        alignRight: x > panelRect.width * 0.68,
      })
    })
    return () => cancelAnimationFrame(raf)
  }, [comparing, displayedIds, hoveredCountry, showSummary, view])

  const hoveredMeta = hoveredCountry ? puzzle.countryMeta[hoveredCountry] : null
  const hoveredData = hoveredCountry ? round?.countries[hoveredCountry] : null
  const hoveredDisplayed = hoveredCountry ? displayedPaths.find((p) => p.id === hoveredCountry) : null
  const correctChoice = round?.choices[round.correctIndex]
  const correctLabel = correctChoice ? formatWorldWarpLabel(correctChoice) : ''
  const correctUnit = correctChoice ? readableWorldWarpUnit(correctChoice.unit) : ''
  const correctPeriod = correctChoice ? formatWorldWarpPeriod(correctChoice) : ''
  const topValues = useMemo(() => topWorldWarpValues(correctChoice?.values, 3), [correctChoice?.values])
  const totalCountries = Object.keys(puzzle.countryMeta).length
  const coverageCount =
    correctChoice?.coverage ?? (correctChoice?.values ? Object.keys(correctChoice.values).length : null)
  const correctDefinition = correctChoice
    ? correctChoice.about
      ? worldWarpGist(correctChoice.about)
      : correctChoice.explanation
    : null
  const correctSources = useMemo(() => {
    if (!correctChoice) return []
    const direct = (correctChoice.sources ?? []).filter(
      (s) => s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url),
    )
    return direct.length > 0 ? direct : worldWarpInfoSources(correctChoice)
  }, [correctChoice])
  const correctCleanOrg = correctChoice ? worldWarpCleanOrg(correctChoice.organization) : null
  const hoveredValue =
    hoveredCountry && correctChoice?.values && typeof correctChoice.values[hoveredCountry] === 'number'
      ? correctChoice.values[hoveredCountry]
      : null
  const hoveredObsYear = hoveredCountry ? correctChoice?.observationYears?.[hoveredCountry] : undefined

  return (
    <div className={`ww-stage${showSummary ? ' ww-summary' : answered ? ' ww-answered' : ' ww-playing'}`}>
      <div className="ww-topbar" inert={scoreModalOpen} aria-hidden={scoreModalOpen ? true : undefined}>
        <div className="ww-rounds-track" aria-label="Rounds">
          {puzzle.rounds.map((r, i) => {
            const p = picks[i]
            const done = p !== undefined
            const ok = done && p === r.correctIndex
            const isNow = !showSummary && i === roundIdx
            const reachable = i <= picks.length || allAnswered
            const cls = ['ww-round-pip', isNow ? 'now' : '', done ? (ok ? 'won' : 'lost') : '']
              .filter(Boolean)
              .join(' ')
            return (
              <button
                key={r.number}
                type="button"
                disabled={!reachable}
                onClick={() => jumpToRound(i)}
                className={cls}
                aria-label={`Map ${i + 1}`}
                aria-current={isNow ? 'step' : undefined}
              >
                {i + 1}
              </button>
            )
          })}
          {allAnswered && !showSummary && (
            <button type="button" onClick={() => setManualSummary(true)} className="ww-btn ghost ww-results-btn">
              Results
            </button>
          )}
        </div>
        <div className="ww-score" aria-live="polite">
          {displayPoints} / {WORLD_WARP_MAX_POINTS}
        </div>
      </div>

      <div className="ww-header" inert={scoreModalOpen} aria-hidden={scoreModalOpen ? true : undefined}>
        <div className="ww-prompt">
          <span className="ww-kicker">
            {showSummary
              ? `Edition ${puzzle.day} · ${WORLD_WARP_ROUNDS} maps`
              : `Map ${Math.min(roundIdx + 1, WORLD_WARP_ROUNDS)} of ${WORLD_WARP_ROUNDS} · four choices`}
          </span>
          <h1>{showSummary ? 'World Warp' : 'Which statistic made this map?'}</h1>
        </div>
        {!showSummary && hasReference && (
          <div className="ww-header-actions">
            <button
              type="button"
              className="ww-btn ghost ww-compare-btn"
              aria-pressed={comparing}
              onClick={toggleCompare}
            >
              {comparing ? 'Back to the distorted map' : 'Compare geography'}
            </button>
          </div>
        )}
      </div>

      {!showSummary && round && (
        <>
          <div
            ref={mapPanelRef}
            className="ww-map-panel"
            inert={scoreModalOpen}
            aria-hidden={scoreModalOpen ? true : undefined}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'touch' && !dragRef.current) {
                setHoveredCountry(null)
                setTipPos(null)
              }
            }}
            onPointerDown={(e) => {
              const target = e.target as HTMLElement | null
              const onButtons = !!target?.closest('.ww-map-btns')
              if (onButtons && e.pointerType !== 'touch') return
              if (e.pointerType === 'touch') {
                if (!onButtons && !target?.closest('.ww-country')) {
                  setHoveredCountry(null)
                  setTipPos(null)
                }
                pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
                if (pointersRef.current.size === 2) {
                  const [a, b] = [...pointersRef.current.values()]
                  const mxClient = (a!.x + b!.x) / 2
                  const myClient = (a!.y + b!.y) / 2
                  const [mx, my] = clientToSvg(mxClient, myClient)
                  pinchRef.current = {
                    d: Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y)),
                    zoom: currentZoom,
                    mx,
                    my,
                  }
                  dragRef.current = null
                  for (const id of pointersRef.current.keys()) {
                    try {
                      e.currentTarget.setPointerCapture(id)
                    } catch {}
                  }
                  return
                }
                if (pointersRef.current.size > 2 || onButtons) return
              }
              if (pinchRef.current) return
              if (e.button !== 0 || !e.isPrimary) return
              dragRef.current = {
                id: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                cx: view.x + view.w / 2,
                cy: view.y + view.h / 2,
                zoom: currentZoom,
                moved: false,
              }
            }}
            onPointerMove={(e) => {
              if (pointersRef.current.has(e.pointerId)) {
                pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
              }
              if (pinchRef.current && pointersRef.current.size === 2) {
                const [a, b] = [...pointersRef.current.values()]
                const d = Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y))
                const nextZoom = Math.min(MAX_ZOOM, Math.max(1, (pinchRef.current.zoom * d) / pinchRef.current.d))
                const { mx, my } = pinchRef.current
                const rect = svgRef.current?.getBoundingClientRect()
                const mxClient = (a!.x + b!.x) / 2
                const myClient = (a!.y + b!.y) / 2
                const fx = rect && rect.width > 0 ? (mxClient - rect.left) / rect.width : 0.5
                const fy = rect && rect.height > 0 ? (myClient - rect.top) / rect.height : 0.5
                setViewState(() => {
                  if (nextZoom <= 1.001) return null
                  const nextW = home.w / nextZoom
                  const nextH = home.h / nextZoom
                  const nextBox = viewBoxForCamera(
                    home,
                    mx - fx * nextW + nextW / 2,
                    my - fy * nextH + nextH / 2,
                    nextZoom,
                  )
                  return {
                    roundNum: round.number,
                    cx: nextBox.x + nextBox.w / 2,
                    cy: nextBox.y + nextBox.h / 2,
                    zoom: nextZoom,
                  }
                })
                return
              }
              const drag = dragRef.current
              if (!drag || drag.id !== e.pointerId) return
              const dx = e.clientX - drag.startX
              const dy = e.clientY - drag.startY
              if (!drag.moved && Math.hypot(dx, dy) >= DRAG_SLOP && isZoomed) {
                drag.moved = true
                try {
                  e.currentTarget.setPointerCapture(e.pointerId)
                } catch {}
              }
              if (drag.moved && svgRef.current) {
                const ctm = svgRef.current.getScreenCTM()
                const rect = svgRef.current.getBoundingClientRect()
                const uniform = ctm?.a || Math.min(rect.width / Math.max(1, view.w), rect.height / Math.max(1, view.h))
                const inv = 1 / Math.max(0.001, uniform)
                const nextBox = viewBoxForCamera(home, drag.cx - dx * inv, drag.cy - dy * inv, drag.zoom)
                setViewState({
                  roundNum: round.number,
                  cx: nextBox.x + nextBox.w / 2,
                  cy: nextBox.y + nextBox.h / 2,
                  zoom: drag.zoom,
                })
              }
            }}
            onPointerUp={(e) => {
              pointersRef.current.delete(e.pointerId)
              if (pointersRef.current.size < 2) pinchRef.current = null
              if (dragRef.current?.id === e.pointerId) dragRef.current = null
              if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId)
              }
            }}
            onPointerCancel={(e) => {
              pointersRef.current.delete(e.pointerId)
              pinchRef.current = null
              if (dragRef.current?.id === e.pointerId) dragRef.current = null
              if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId)
              }
            }}
            onLostPointerCapture={(e) => {
              if (e.target !== e.currentTarget) return
              pointersRef.current.delete(e.pointerId)
              if (pointersRef.current.size < 2) pinchRef.current = null
              if (dragRef.current?.id === e.pointerId) dragRef.current = null
            }}
          >
            <div className="ww-map-btns" aria-label="Map zoom controls">
              <button type="button" aria-label="Zoom in" onClick={() => zoomAt(1 / 1.5)}>
                +
              </button>
              <button type="button" aria-label="Zoom out" disabled={!isZoomed} onClick={() => zoomAt(1.5)}>
                −
              </button>
              <button type="button" aria-label="Reset map zoom" disabled={!isZoomed} onClick={resetZoom}>
                □
              </button>
            </div>

            <svg
              ref={svgRef}
              key={round.number}
              viewBox={`${view.x.toFixed(2)} ${view.y.toFixed(2)} ${view.w.toFixed(2)} ${view.h.toFixed(2)}`}
              className="ww-warp-layer block h-full w-full"
              role="img"
              aria-label={
                comparing
                  ? `Reference world map for round ${round.number}`
                  : `Warped world map for round ${round.number}`
              }
            >
              {displayedPaths.map((item) => {
                const meta = puzzle.countryMeta[item.id]
                const noData =
                  answered && correctChoice?.values
                    ? correctChoice.values[item.id] == null
                    : hasTargetShares && item.targetShare == null
                const fill = noData ? 'var(--wc-none)' : (meta && CONTINENT_VAR[meta.continent]) || 'var(--wc-none)'
                return (
                  <path
                    key={item.id}
                    data-country={item.id}
                    d={item.d}
                    fillRule="evenodd"
                    fill={fill}
                    className="ww-country"
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'touch' || suppressHoverRef.current || isMorphingRef.current) return
                      const last = lastPointerRef.current
                      if (last && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 1) return
                      lastPointerRef.current = { x: e.clientX, y: e.clientY }
                      setHoveredCountry(item.id)
                      updateTipPosition(e.clientX, e.clientY)
                    }}
                    onPointerMove={(e) => {
                      if (e.pointerType !== 'touch') {
                        const last = lastPointerRef.current
                        if (last && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 1) return
                        if (isMorphingRef.current) return
                        suppressHoverRef.current = false
                        lastPointerRef.current = { x: e.clientX, y: e.clientY }
                        if (hoveredCountry !== item.id) setHoveredCountry(item.id)
                        updateTipPosition(e.clientX, e.clientY)
                      }
                    }}
                    onClick={(e) => {
                      suppressHoverRef.current = false
                      lastPointerRef.current = { x: e.clientX, y: e.clientY }
                      setHoveredCountry(item.id)
                      updateTipPosition(e.clientX, e.clientY)
                    }}
                  />
                )
              })}
              {hoveredDisplayed?.d && <path d={hoveredDisplayed.d} fillRule="evenodd" className="ww-hover-outline" />}
            </svg>

            {hoveredCountry && hoveredMeta && (
              <div
                className="ww-map-tip"
                style={
                  tipPos
                    ? {
                        left: `${tipPos.x}px`,
                        top: `${tipPos.y}px`,
                        transform: `translate(${tipPos.alignRight ? '-100%' : '10px'}, ${
                          tipPos.above ? 'calc(-100% - 10px)' : '14px'
                        })`,
                      }
                    : { left: '12px', bottom: '12px' }
                }
              >
                <strong>{hoveredMeta.name}</strong>
                {answered && correctChoice ? (
                  <>
                    <span className="ww-tip-stat">{correctLabel}</span>
                    {correctChoice.values ? (
                      hoveredValue !== null && Number.isFinite(hoveredValue) ? (
                        <>
                          <span className="ww-tip-val">
                            {formatWorldWarpValue(hoveredValue)}
                            {correctUnit ? ` ${correctUnit}` : ''}
                          </span>
                          {correctPeriod && <span className="ww-tip-sub">{correctPeriod}</span>}
                          {hoveredObsYear != null && (
                            <span className="ww-tip-sub">Reported period: {String(hoveredObsYear)}</span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="ww-tip-sub">No observation available · not zero</span>
                          {correctPeriod && <span className="ww-tip-sub">{correctPeriod}</span>}
                        </>
                      )
                    ) : (
                      <>
                        <span className="ww-tip-sub">{hoveredMeta.continent}</span>
                        {hasTargetShares && hoveredData?.targetShare == null && (
                          <span className="ww-tip-sub">No observation available · not zero</span>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <span className="ww-tip-sub">{hoveredMeta.continent}</span>
                    {hasTargetShares && hoveredData?.targetShare == null && (
                      <span className="ww-tip-sub">No observation available</span>
                    )}
                  </>
                )}
                {!comparing && hoveredData?.enlarged && <span className="ww-tip-sub">Enlarged for visibility</span>}
              </div>
            )}
          </div>

          <div
            className="ww-legend"
            aria-label="Map color legend"
            inert={scoreModalOpen}
            aria-hidden={scoreModalOpen ? true : undefined}
          >
            {LEGEND_ITEMS.map((item) => (
              <span key={item.label}>
                <i style={{ background: item.colorVar }} />
                {item.label}
              </span>
            ))}
          </div>

          <div
            className="ww-options"
            role="group"
            aria-label="Choose the fact behind this map"
            inert={scoreModalOpen}
            aria-hidden={scoreModalOpen ? true : undefined}
          >
            {round.choices.map((choice, idx) => {
              const isPicked = currentPick === idx
              const isCorrect = idx === round.correctIndex
              const stateCls = answered ? (isCorrect ? 'correct' : isPicked ? 'wrong' : '') : ''
              const choiceTitle = formatWorldWarpLabel(choice)
              const buttonSubline = worldWarpSpansYears(choice) ? formatWorldWarpPeriod(choice) : ''
              const cleanOrg = worldWarpCleanOrg(choice.organization)
              const infoSources = worldWarpInfoSources(choice)
              const infoPeriod = [formatWorldWarpPeriod(choice), choice.topic, cleanOrg].filter(Boolean).join(' · ')
              const infoOpen = openInfoIdx === idx

              return (
                <div key={choice.id} className="ww-choice">
                  <button
                    type="button"
                    disabled={answered}
                    onClick={() => handlePick(idx)}
                    className={`ww-option ${stateCls}`.trim()}
                    title={infoPeriod ? `${choiceTitle} · ${infoPeriod}` : choiceTitle}
                  >
                    <span>{choiceTitle}</span>
                    {buttonSubline && <span className="ww-period">{buttonSubline}</span>}
                  </button>
                  {!answered && <span className="ww-choice-key">{idx + 1}</span>}
                  {(choice.explanation || choice.topic || infoPeriod || infoSources.length > 0) && (
                    <>
                      <button
                        type="button"
                        className="ww-info-mark"
                        aria-label={`About ${choiceTitle}`}
                        aria-expanded={infoOpen}
                        onClick={() => setOpenInfoIdx((cur) => (cur === idx ? null : idx))}
                      >
                        i
                      </button>
                      {infoOpen && (
                        <div className="ww-info-popover" role="dialog" aria-label={choiceTitle}>
                          <h4>{choiceTitle}</h4>
                          {infoPeriod && <p className="ww-info-period">{infoPeriod}</p>}
                          {choice.explanation && <p>{choice.explanation}</p>}
                          {infoSources.length > 0 && (
                            <p className="ww-info-sources">
                              {infoSources.map((src, sIdx) => (
                                <span key={`${src.url}-${sIdx}`}>
                                  {sIdx > 0 ? ' · ' : ''}
                                  <a href={src.url} target="_blank" rel="noopener noreferrer">
                                    {src.title || `Source ${sIdx + 1}`}
                                  </a>
                                </span>
                              ))}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>

          <div
            ref={resultRef}
            className="ww-result"
            data-hidden={!answered || !correctChoice}
            inert={!answered || !correctChoice || scoreModalOpen}
            aria-hidden={!answered || !correctChoice || scoreModalOpen}
            aria-live="polite"
          >
            <div>
              {answered && correctChoice && (
                <>
                  <h3 title={correctChoice.title}>
                    {currentPick === round.correctIndex ? 'Correct!' : 'The answer was'} {correctLabel}
                    {correctPeriod ? ` · ${correctPeriod}` : ''}
                  </h3>
                  {correctDefinition && <p className="ww-definition">{correctDefinition}</p>}
                  {topValues.length > 0 && (
                    <p className="ww-highest">
                      Highest values:{' '}
                      {topValues
                        .map(
                          ([id, val]) =>
                            `${puzzle.countryMeta[id]?.name ?? id.toUpperCase()} ${formatWorldWarpValue(val)}`,
                        )
                        .join(' · ')}
                      {correctUnit ? ` (${correctUnit})` : ''}
                    </p>
                  )}
                  {coverageCount !== null || correctSources.length > 0 ? (
                    <p className="ww-source">
                      {coverageCount !== null ? `${coverageCount}/${totalCountries} countries covered` : ''}
                      {coverageCount !== null && correctSources.length > 0 ? ' · ' : ''}
                      {correctSources.map((src, sIdx) => (
                        <span key={`${src.url}-${sIdx}`}>
                          {sIdx > 0 ? ' + ' : ''}
                          <a
                            href={src.url}
                            title={src.title || correctChoice.title}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {correctSources.length > 1 ? `Source ${sIdx + 1}` : 'Full definition & source'}
                          </a>
                        </span>
                      ))}
                    </p>
                  ) : (
                    (correctCleanOrg || correctChoice.topic || correctChoice.unit) && (
                      <p className="ww-source">
                        {[correctCleanOrg, correctChoice.topic, correctChoice.unit].filter(Boolean).join(' · ')}
                      </p>
                    )
                  )}
                </>
              )}
            </div>
            <button
              ref={nextBtnRef}
              type="button"
              disabled={!answered}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.repeat) e.preventDefault()
              }}
              onClick={handleNext}
              className="ww-btn"
            >
              {roundIdx + 1 < WORLD_WARP_ROUNDS ? 'Next map →' : 'See results →'}
            </button>
          </div>
        </>
      )}

      {showSummary && (
        <div className="ww-summary-card" inert={scoreModalOpen} aria-hidden={scoreModalOpen ? true : undefined}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="ww-kicker">{correctCount === WORLD_WARP_ROUNDS ? 'All correct' : 'Daily summary'}</div>
              <div className="ww-summary-headline">
                {displayPoints} / {WORLD_WARP_MAX_POINTS}
              </div>
              <p className="text-sm" style={{ color: 'var(--muted)' }}>
                {correctCount} of {WORLD_WARP_ROUNDS} maps identified · {puzzle.day} ·{' '}
                {isPracticeResult('world-warp', puzzle.day) ? (
                  'Future preview · not ranked'
                ) : pendingSync ? (
                  'Saved on this device · sync pending'
                ) : (
                  <SavedNote />
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => jumpToRound(0)} className="ww-btn ghost">
                Explore the maps
              </button>
              <button ref={scoreBtnRef} type="button" onClick={() => setScoreModalOpen(true)} className="ww-btn ghost">
                Score
              </button>
              <button
                type="button"
                data-hotkey={scoreModalOpen ? undefined : 's'}
                onClick={() => void handleShare()}
                className="ww-btn"
              >
                {copied ? 'Copied!' : 'Share result'}
              </button>
            </div>
          </div>

          {shareFallback && !scoreModalOpen && (
            <pre
              className="mt-4 overflow-x-auto border p-2 text-xs"
              style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
            >
              {shareFallback}
            </pre>
          )}

          <div className="mt-5 space-y-2">
            {puzzle.rounds.map((r, i) => {
              const ok = picks[i] === r.correctIndex
              const answer = r.choices[r.correctIndex]
              return (
                <button
                  key={r.number}
                  type="button"
                  onClick={() => jumpToRound(i)}
                  className="ww-summary-row w-full cursor-pointer text-left hover:opacity-90"
                >
                  <span>
                    <span className={ok ? 'ww-mark-right mr-2' : 'ww-mark-wrong mr-2'}>{ok ? '✓' : '✕'}</span>
                    <span className="font-semibold">{answer ? formatWorldWarpLabel(answer) : ''}</span>
                    {answer && formatWorldWarpPeriod(answer) ? (
                      <span className="ml-1.5 text-xs" style={{ color: 'var(--muted)' }}>
                        · {formatWorldWarpPeriod(answer)}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-xs" style={{ fontFamily: 'var(--mono)', color: 'var(--muted)' }}>
                    Map {i + 1} →
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {scoreModalOpen && (
        <div
          className="ww-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setScoreModalOpen(false)
          }}
        >
          <div ref={modalRef} className="ww-modal" role="dialog" aria-modal="true" aria-labelledby="ww-modal-title">
            <div className="ww-modal-head">
              <span className="ww-kicker">
                Edition {puzzle.day} · {WORLD_WARP_ROUNDS} maps
              </span>
              <button
                ref={modalCloseBtnRef}
                type="button"
                className="ww-modal-close"
                aria-label="Close score dialog"
                onClick={() => setScoreModalOpen(false)}
              >
                ×
              </button>
            </div>
            <h2 id="ww-modal-title">{correctCount === WORLD_WARP_ROUNDS ? 'All correct' : 'World Warp'}</h2>
            <p className="ww-modal-headline">
              {correctCount} / {WORLD_WARP_ROUNDS}
            </p>
            <p className="ww-modal-sub">
              Maps identified · {displayPoints} / {WORLD_WARP_MAX_POINTS} points
            </p>
            <div className="ww-modal-marks" aria-label="Round results">
              {puzzle.rounds.map((r, i) => {
                const ok = picks[i] === r.correctIndex
                const answer = r.choices[r.correctIndex]
                return (
                  <span
                    key={r.number}
                    className={`ww-modal-mark ${ok ? 'won' : 'lost'}`}
                    title={`Map ${i + 1}: ${answer ? formatWorldWarpLabel(answer) : ''}`}
                  >
                    {ok ? '✅' : '❌'}
                  </span>
                )
              })}
            </div>
            <p className="ww-modal-status">
              {isPracticeResult('world-warp', puzzle.day) ? (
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
            <div className="ww-modal-actions">
              <button type="button" onClick={() => setScoreModalOpen(false)} className="ww-btn ghost">
                Review maps
              </button>
              <button type="button" data-hotkey="s" onClick={() => void handleShare()} className="ww-btn">
                {copied ? 'Copied!' : 'Share'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
