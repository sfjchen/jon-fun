'use client'

/**
 * Interactive Wonderhops daily player: 4 directional modes (Sky, Abyss, Past, Future),
 * 7 open-ended prompts per run, 40s Abyss / 30s other-mode hop timers, retry on rejected
 * answers, per-hop reveal with other answers before advancing, local persistence, and score saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { runKey, type SavedWonderhopsStorage } from '@/lib/daily/saved-run'
import {
  WONDERHOPS_DAY_MAX_SCORE,
  WONDERHOPS_MAX_SCORE,
  WONDERHOPS_MODES,
  WONDERHOPS_ROUNDS,
  formatWonderhopsDayShare,
  formatWonderhopsPercent,
  formatWonderhopsShare,
  formatWonderhopsYear,
  replayWonderhops,
  scoreWonderhopsAnswer,
  wonderhopsModeMeta,
  wonderhopsSecondsForMode,
  type WonderhopsHopResult,
  type WonderhopsMode,
  type WonderhopsRejectionReason,
  type WonderhopsTier,
} from '@/lib/wonderhops'
import type { WonderhopsPuzzle } from '@/lib/daily/wonderhops'
import '@/app/games/wonderhops/wonderhops.css'

type Props = {
  puzzle: WonderhopsPuzzle
  dailyDay?: string
  onFinish: (result: {
    score: number
    stats: { solved: number; seconds: number }
    moves: { mode: WonderhopsMode; answers: string[] }
  }) => void
  onReplay?: () => void
  savedScore?: number | null
}

type HopTierMeta = {
  cls: 'note-parfait' | 'note-excellent' | 'note-bien' | 'note-bof' | 'note-rate' | 'note-temps'
  label: string
}

type CompletedDirectionRun = {
  mode: WonderhopsMode
  answers: string[]
  results: WonderhopsHopResult[]
  score: number
  seconds: number
}

type ActiveWonderhopsRun = {
  mode: WonderhopsMode
  answers: string[]
  revealing: boolean
  secondsLeft: number
  totalSeconds: number
  hopEndsAt?: number
}

type WonderhopsStoragePayload = SavedWonderhopsStorage & {
  active?: ActiveWonderhopsRun
}

type RestoredActiveRun = {
  mode: WonderhopsMode
  hopIndex: number
  answers: string[]
  results: WonderhopsHopResult[]
  secondsLeft: number
  totalSeconds: number
  hopEndsAt: number
}

type RejectionNotice = {
  message: string
  reason: WonderhopsRejectionReason | 'empty'
}

const TIER_META: Record<WonderhopsTier, HopTierMeta> = {
  parfait: { cls: 'note-parfait', label: 'PERFECT' },
  excellent: { cls: 'note-excellent', label: 'EXCELLENT' },
  bien: { cls: 'note-bien', label: 'GREAT' },
  bof: { cls: 'note-bof', label: 'OK' },
  rate: { cls: 'note-rate', label: 'WEAK' },
  temps: { cls: 'note-temps', label: 'TIME' },
}

const ARROW_GRID: Record<WonderhopsMode, readonly string[]> = {
  sky: ['0001000', '0011100', '0111110', '1111111', '0011100', '0011100', '0011100'],
  abyss: ['0011100', '0011100', '0011100', '1111111', '0111110', '0011100', '0001000'],
  past: ['0001000', '0011000', '0111000', '1111111', '0111000', '0011000', '0001000'],
  future: ['0001000', '0001100', '0001110', '1111111', '0001110', '0001100', '0001000'],
}

/** Renders a filled 7x7 pixel-art directional arrow for Sky, Abyss, Past, or Future. */
function DirectionArrow({ mode, size = 24 }: { mode: WonderhopsMode; size?: number }) {
  const rows = ARROW_GRID[mode]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      {rows.map((row, y) =>
        [...row].map((cell, x) => (cell === '1' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} /> : null)),
      )}
    </svg>
  )
}

/** Renders a crisp pixel-art share icon. */
function PixelShareIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x={3} y={0} width={1} height={4} />
      <rect x={2} y={1} width={1} height={1} />
      <rect x={4} y={1} width={1} height={1} />
      <rect x={0} y={4} width={1} height={3} />
      <rect x={6} y={4} width={1} height={3} />
      <rect x={0} y={6} width={7} height={1} />
    </svg>
  )
}

/** Renders our own animated winter sunset and water pixel-art backdrop behind the Wonderhop menu. */
function WonderhopMenuScene() {
  return (
    <svg
      viewBox="0 0 240 160"
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {/* Winter twilight and sunset gradient bands */}
      <rect x={0} y={0} width={240} height={15} fill="#131726" />
      <rect x={0} y={15} width={240} height={13} fill="#1d2333" />
      <rect x={0} y={28} width={240} height={12} fill="#26304a" />
      <rect x={0} y={40} width={240} height={10} fill="#33405a" />
      <rect x={0} y={50} width={240} height={9} fill="#6f7dab" />
      <rect x={0} y={59} width={240} height={8} fill="#8a90bb" />
      <rect x={0} y={67} width={240} height={7} fill="#9a98c2" />
      <rect x={0} y={74} width={240} height={6} fill="#dcaabf" />
      <rect x={0} y={80} width={240} height={5} fill="#f2bfb0" />
      <rect x={0} y={85} width={240} height={3} fill="#fbd7ad" />
      <rect x={0} y={88} width={240} height={3} fill="#fde4b8" />

      {/* Twinkling evening stars */}
      <g className="wh-scene-twinkle-a" fill="#ece6da">
        <rect x={18} y={9} width={2} height={2} />
        <rect x={64} y={7} width={1} height={1} />
        <rect x={92} y={14} width={1} height={1} />
        <rect x={136} y={10} width={1} height={1} />
        <rect x={164} y={8} width={1} height={1} />
        <rect x={218} y={13} width={2} height={2} />
        <rect x={36} y={28} width={1} height={1} />
        <rect x={202} y={26} width={1} height={1} />
      </g>
      <g className="wh-scene-twinkle-b" fill="#fde4b8">
        <rect x={44} y={16} width={2} height={2} />
        <rect x={82} y={24} width={1} height={1} />
        <rect x={152} y={18} width={2} height={2} />
        <rect x={196} y={22} width={1} height={1} />
        <rect x={112} y={29} width={1} height={1} />
      </g>

      {/* Crescent moon tucked in the upper-right twilight sky */}
      <rect x={176} y={11} width={11} height={12} fill="#fde4b8" opacity={0.16} />
      <rect x={178} y={12} width={7} height={10} fill="#f1e6cc" />
      <rect x={177} y={14} width={2} height={6} fill="#f1e6cc" />
      <rect x={182} y={13} width={5} height={8} fill="#131726" />

      {/* Warm sunset-lit winter clouds */}
      <g className="wh-scene-cloud-a" fill="#cdbcbd" opacity={0.78}>
        <rect x={10} y={56} width={32} height={3} />
        <rect x={16} y={53} width={16} height={3} fill="#edd8cf" />
        <rect x={134} y={62} width={30} height={3} />
        <rect x={142} y={59} width={14} height={3} fill="#edd8cf" />
        <rect x={190} y={55} width={28} height={3} />
        <rect x={196} y={52} width={14} height={3} fill="#edd8cf" />
      </g>
      <g className="wh-scene-cloud-b" fill="#f2bfb0" opacity={0.62}>
        <rect x={54} y={71} width={26} height={3} />
        <rect x={60} y={68} width={14} height={3} />
        <rect x={164} y={73} width={24} height={3} />
        <rect x={170} y={70} width={12} height={3} />
      </g>

      {/* Snow-capped winter mountain ridges on the sunset horizon */}
      <g fill="#565b69">
        <polygon points="0,91 18,79 38,91" />
        <polygon points="24,91 52,74 82,91" fill="#3f4352" />
        <polygon points="104,91 130,78 158,91" />
        <polygon points="146,91 178,73 212,91" fill="#3f4352" />
        <polygon points="196,91 222,79 240,91" />
      </g>
      <g fill="#e8dbcc">
        <polygon points="18,79 12,83 24,83" />
        <polygon points="52,74 42,80 62,80" />
        <polygon points="130,78 122,83 138,83" />
        <polygon points="178,73 168,79 188,79" />
        <polygon points="222,79 215,83 229,83" />
      </g>
      {/* Warm village window lights along the winter shore */}
      <g fill="#ffd27a">
        <rect x={16} y={88} width={1} height={1} />
        <rect x={19} y={88} width={1} height={1} fill="#fff0bf" />
        <rect x={48} y={88} width={1} height={1} />
        <rect x={51} y={87} width={1} height={1} fill="#fff0bf" />
        <rect x={174} y={88} width={1} height={1} />
        <rect x={178} y={88} width={1} height={1} fill="#fff0bf" />
        <rect x={214} y={88} width={1} height={1} />
      </g>

      {/* Winter water surface and deep abyss */}
      <rect x={0} y={91} width={240} height={8} fill="#6791a8" />
      <rect x={0} y={99} width={240} height={9} fill="#58809a" />
      <rect x={0} y={108} width={240} height={10} fill="#4a7088" />
      <rect x={0} y={118} width={240} height={11} fill="#3e6276" />
      <rect x={0} y={129} width={240} height={12} fill="#2e4655" />
      <rect x={0} y={141} width={240} height={10} fill="#182837" />
      <rect x={0} y={151} width={240} height={9} fill="#0c141d" />

      {/* Sunset reflections and animated water ripples */}
      <g className="wh-scene-wave-a" fill="#fbd7ad" opacity={0.48}>
        <rect x={16} y={94} width={20} height={1} />
        <rect x={92} y={93} width={26} height={1} fill="#fde4b8" />
        <rect x={150} y={95} width={22} height={1} />
        <rect x={202} y={94} width={18} height={1} />
      </g>
      <g className="wh-scene-wave-b" fill="#f2bfb0" opacity={0.34}>
        <rect x={44} y={102} width={18} height={1} />
        <rect x={108} y={101} width={24} height={1} />
        <rect x={178} y={104} width={20} height={1} />
      </g>

      {/* Deep sea explorer fish and rising pixel bubbles */}
      <g className="wh-scene-fish" fill="#2f6f6a">
        <rect x={164} y={122} width={8} height={4} />
        <rect x={172} y={121} width={2} height={6} />
        <rect x={165} y={123} width={1} height={1} fill="#f4c84a" />
      </g>
      <g className="wh-scene-bubble-a" fill="#6ea8e0" opacity={0.45}>
        <rect x={46} y={128} width={2} height={2} />
        <rect x={132} y={118} width={2} height={2} />
        <rect x={198} y={130} width={2} height={2} />
      </g>
      <g className="wh-scene-bubble-b" fill="#aeb4bb" opacity={0.35}>
        <rect x={76} y={136} width={1} height={1} />
        <rect x={172} y={138} width={2} height={2} />
      </g>

      {/* Soft bottom gradient so controls stay crisp over deep water */}
      <rect x={0} y={136} width={240} height={24} fill="#090e15" opacity={0.55} />
    </svg>
  )
}

/** Renders the animated pixel hot-air balloon centered in its own open sky lane below the title. */
function WonderhopMenuBalloon() {
  return (
    <svg
      data-testid="wonderhops-menu-balloon"
      viewBox="0 0 24 28"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="wh-scene-balloon wh-menu-balloon pointer-events-none select-none"
    >
      {/* Envelope outline & warm winter panels */}
      <rect x={6} y={1} width={12} height={2} fill="#1c2530" />
      <rect x={4} y={3} width={16} height={3} fill="#1c2530" />
      <rect x={3} y={6} width={18} height={7} fill="#1c2530" />
      <rect x={4} y={13} width={16} height={3} fill="#1c2530" />
      <rect x={6} y={16} width={12} height={2} fill="#1c2530" />
      <rect x={7} y={2} width={10} height={2} fill="#b4645a" />
      <rect x={5} y={4} width={14} height={9} fill="#b4645a" />
      <rect x={8} y={4} width={8} height={9} fill="#efd9b0" />
      <rect x={10} y={4} width={4} height={9} fill="#f4c84a" />
      <rect x={5} y={13} width={14} height={2} fill="#7a3a33" />
      <rect x={7} y={15} width={10} height={2} fill="#7a3a33" />
      {/* Burner & rigging */}
      <rect x={11} y={18} width={2} height={2} fill="#f4c84a" />
      <rect x={9} y={17} width={1} height={5} fill="#aeb4bb" />
      <rect x={14} y={17} width={1} height={5} fill="#aeb4bb" />
      {/* Wicker basket */}
      <rect x={8} y={22} width={8} height={5} fill="#1c2530" />
      <rect x={9} y={23} width={6} height={3} fill="#9e8f74" />
      <rect x={11} y={21} width={2} height={2} fill="#ece6da" />
    </svg>
  )
}

/** Maps a hop result to Wonderhop's 6 visual rating tiers. */
function hopTier(result: WonderhopsHopResult): HopTierMeta {
  return TIER_META[result.tier]
}

const MODE_STAGE_BACKDROP: Record<WonderhopsMode, { top: string; mid: string; low: string; accent: string }> = {
  sky: { top: '#090e15', mid: '#15293e', low: '#2c536a', accent: '#efd9b0' },
  abyss: { top: '#1d4259', mid: '#132c3d', low: '#0a1824', accent: '#6ea8e0' },
  past: { top: '#1d1012', mid: '#3b1d1c', low: '#66342e', accent: '#d68c80' },
  future: { top: '#0a191b', mid: '#153937', low: '#215953', accent: '#6aaba4' },
}

/** Renders the pixel-art player sprite (hot-air balloon or deep-sea capsule) for the journey stage. */
function JourneyPlayerSprite({ mode }: { mode: WonderhopsMode }) {
  if (mode === 'abyss') {
    return (
      <svg width={26} height={26} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
        <rect x={4} y={1} width={4} height={2} fill="#6ea8e0" />
        <rect x={2} y={3} width={8} height={5} fill="#24506a" />
        <rect x={3} y={4} width={6} height={3} fill="#ece6da" />
        <rect x={4} y={5} width={4} height={1} fill="#f4c84a" />
        <rect x={3} y={8} width={6} height={2} fill="#142430" />
        <rect x={4} y={10} width={4} height={1} fill="#5f93ad" />
      </svg>
    )
  }
  return (
    <svg width={26} height={26} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      <rect x={3} y={1} width={6} height={1} fill="#b4645a" />
      <rect x={2} y={2} width={8} height={4} fill="#b4645a" />
      <rect x={4} y={2} width={4} height={4} fill="#efd9b0" />
      <rect x={5} y={2} width={2} height={4} fill="#f4c84a" />
      <rect x={3} y={6} width={6} height={1} fill="#7a3a33" />
      <rect x={4} y={7} width={1} height={2} fill="#aeb4bb" />
      <rect x={7} y={7} width={1} height={2} fill="#aeb4bb" />
      <rect x={4} y={9} width={4} height={2} fill="#9e8f74" />
    </svg>
  )
}

/** Renders a directional progress stage that visibly moves the player sprite on every accepted answer. */
function WonderhopJourneyStage({
  mode,
  totalScore,
  revealingHop,
}: {
  mode: WonderhopsMode
  totalScore: number
  revealingHop: WonderhopsHopResult | null
}) {
  const palette = MODE_STAGE_BACKDROP[mode]
  const ratio = Math.max(0, Math.min(1, totalScore / WONDERHOPS_MAX_SCORE))
  const isVertical = mode === 'sky' || mode === 'abyss'
  const leftPct = mode === 'past' ? 88 - ratio * 76 : mode === 'future' ? 12 + ratio * 76 : 50
  const topPct = mode === 'sky' ? 80 - ratio * 60 : mode === 'abyss' ? 20 + ratio * 60 : 52
  const boostLabel =
    revealingHop && revealingHop.score > 0
      ? `+${revealingHop.score} ${wonderhopsModeMeta(mode).symbol}`
      : revealingHop
        ? `${wonderhopsModeMeta(mode).symbol} 0`
        : null

  return (
    <div
      data-testid="wonderhops-journey-stage"
      data-direction={mode}
      data-progress={ratio.toFixed(3)}
      className="wh-journey-stage relative h-20 w-full overflow-hidden rounded-xs border border-[var(--bord)] sm:h-24"
    >
      <svg
        viewBox="0 0 240 60"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <rect x={0} y={0} width={240} height={20} fill={palette.top} />
        <rect x={0} y={20} width={240} height={20} fill={palette.mid} />
        <rect x={0} y={40} width={240} height={20} fill={palette.low} />
        <rect x={18} y={8} width={2} height={2} fill="#ece6da" opacity={0.45} />
        <rect x={74} y={14} width={2} height={2} fill="#f4c84a" opacity={0.5} />
        <rect x={148} y={10} width={2} height={2} fill="#ece6da" opacity={0.4} />
        <rect x={212} y={16} width={2} height={2} fill="#f4c84a" opacity={0.45} />
        {isVertical ? (
          <line x1={120} y1={8} x2={120} y2={52} stroke={palette.accent} strokeOpacity={0.35} strokeDasharray="2 2" />
        ) : (
          <line x1={18} y1={31} x2={222} y2={31} stroke={palette.accent} strokeOpacity={0.35} strokeDasharray="2 2" />
        )}
      </svg>

      <div className="pointer-events-none relative z-10 flex items-center justify-between px-2.5 pt-1.5 text-[10px]">
        <span className="wh-etiquette" style={{ color: 'var(--encre-douce)' }}>
          {mode === 'sky'
            ? 'Horizon ▲ Space'
            : mode === 'abyss'
              ? 'Surface ▼ Trench'
              : mode === 'past'
                ? '◀ Deep Past · Present'
                : 'Present · Far Future ▶'}
        </span>
        {boostLabel && (
          <span
            key={`${totalScore}-${revealingHop?.promptId ?? ''}`}
            data-testid="wonderhops-journey-boost"
            className="wh-journey-boost wh-pixel rounded-xs border border-[#090e15] px-1.5 py-0.5 text-[11px] font-bold"
            style={{
              backgroundColor: revealingHop?.score ? `var(--${revealingHop.tier})` : 'var(--temps)',
              color: '#10161d',
            }}
          >
            {boostLabel}
          </span>
        )}
      </div>

      <div
        data-testid="wonderhops-journey-player"
        data-x-pct={leftPct.toFixed(1)}
        data-y-pct={topPct.toFixed(1)}
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          transform: 'translate(-50%, -50%)',
        }}
        className="wh-journey-player pointer-events-none absolute z-10"
      >
        <JourneyPlayerSprite mode={mode} />
      </div>
    </div>
  )
}

/** Persists completed Wonderhops runs and any active in-progress direction to localStorage. */
function writeWonderhopsStorage(
  storageKey: string,
  data: {
    firstMode: WonderhopsMode | null
    completedRuns: Partial<Record<WonderhopsMode, CompletedDirectionRun>>
    active?: ActiveWonderhopsRun
  },
) {
  try {
    const storedRuns: Partial<Record<WonderhopsMode, { answers: string[]; seconds: number }>> = {}
    for (const m of WONDERHOPS_MODES) {
      const r = data.completedRuns[m]
      if (r) storedRuns[m] = { answers: r.answers, seconds: r.seconds }
    }
    const rankedMode = data.firstMode && data.completedRuns[data.firstMode] ? data.firstMode : null
    const rankedRun = rankedMode ? data.completedRuns[rankedMode] : undefined
    const payload: WonderhopsStoragePayload = {
      ...(rankedMode ? { firstMode: rankedMode, mode: rankedMode } : {}),
      ...(rankedRun ? { answers: rankedRun.answers, seconds: rankedRun.seconds } : {}),
      runs: storedRuns,
      ...(data.active ? { active: data.active } : {}),
    }
    localStorage.setItem(storageKey, JSON.stringify(payload))
  } catch {
    // Storage unavailable
  }
}

/** Restores completed directions and any active in-progress hop/timer for the day from localStorage. */
function restoreWonderhopsState(puzzle: WonderhopsPuzzle, storageKey: string, now = Date.now()) {
  const empty = {
    runs: {} as Partial<Record<WonderhopsMode, CompletedDirectionRun>>,
    firstMode: null as WonderhopsMode | null,
    active: null as RestoredActiveRun | null,
  }
  if (typeof window === 'undefined') return empty
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return empty
    const parsed = JSON.parse(raw) as WonderhopsStoragePayload | null
    if (!parsed || typeof parsed !== 'object') return empty

    const rawRuns: Partial<Record<WonderhopsMode, { answers: string[]; seconds: number }>> = {}
    if (
      parsed.mode &&
      WONDERHOPS_MODES.includes(parsed.mode) &&
      Array.isArray(parsed.answers) &&
      parsed.answers.length === WONDERHOPS_ROUNDS
    ) {
      rawRuns[parsed.mode] = {
        answers: parsed.answers,
        seconds: typeof parsed.seconds === 'number' ? parsed.seconds : 0,
      }
    }
    if (parsed.runs && typeof parsed.runs === 'object') {
      for (const m of WONDERHOPS_MODES) {
        const entry = parsed.runs[m]
        if (entry && Array.isArray(entry.answers) && entry.answers.length === WONDERHOPS_ROUNDS) {
          rawRuns[m] = {
            answers: entry.answers,
            seconds: typeof entry.seconds === 'number' ? entry.seconds : 0,
          }
        }
      }
    }

    const runs: Partial<Record<WonderhopsMode, CompletedDirectionRun>> = {}
    for (const m of WONDERHOPS_MODES) {
      const entry = rawRuns[m]
      if (!entry) continue
      const replayed = replayWonderhops(m, entry.answers, puzzle.prompts[m])
      runs[m] = {
        mode: m,
        answers: entry.answers,
        results: replayed.hops,
        score: replayed.score,
        seconds: entry.seconds,
      }
    }

    const firstMode =
      parsed.firstMode && runs[parsed.firstMode]
        ? parsed.firstMode
        : parsed.mode && runs[parsed.mode]
          ? parsed.mode
          : (WONDERHOPS_MODES.find((m) => Boolean(runs[m])) ?? null)

    let active: RestoredActiveRun | null = null
    const rawActive = parsed.active
    if (
      rawActive &&
      typeof rawActive === 'object' &&
      WONDERHOPS_MODES.includes(rawActive.mode) &&
      !runs[rawActive.mode] &&
      Array.isArray(rawActive.answers) &&
      rawActive.answers.length <= WONDERHOPS_ROUNDS &&
      rawActive.answers.every((a) => typeof a === 'string')
    ) {
      const revealing = Boolean(rawActive.revealing) && rawActive.answers.length > 0
      if (revealing || rawActive.answers.length < WONDERHOPS_ROUNDS) {
        const duration = wonderhopsSecondsForMode(rawActive.mode)
        const savedSecondsLeft =
          typeof rawActive.secondsLeft === 'number' && Number.isFinite(rawActive.secondsLeft)
            ? Math.max(0, Math.min(duration, Math.round(rawActive.secondsLeft)))
            : duration
        const savedTotalSeconds =
          typeof rawActive.totalSeconds === 'number' && Number.isFinite(rawActive.totalSeconds)
            ? Math.max(0, Math.round(rawActive.totalSeconds))
            : 0
        let secondsLeft = savedSecondsLeft
        let totalSeconds = savedTotalSeconds
        let hopEndsAt = now + savedSecondsLeft * 1000
        if (!revealing && typeof rawActive.hopEndsAt === 'number' && Number.isFinite(rawActive.hopEndsAt)) {
          const wallLeft = Math.max(0, Math.ceil((rawActive.hopEndsAt - now) / 1000))
          secondsLeft = Math.min(savedSecondsLeft, wallLeft)
          totalSeconds = savedTotalSeconds + Math.max(0, savedSecondsLeft - secondsLeft)
          hopEndsAt = Math.min(rawActive.hopEndsAt, now + secondsLeft * 1000)
        }
        const prompts = puzzle.prompts[rawActive.mode]
        active = {
          mode: rawActive.mode,
          hopIndex: revealing ? rawActive.answers.length - 1 : rawActive.answers.length,
          answers: rawActive.answers,
          results: rawActive.answers.map((ans, idx) => scoreWonderhopsAnswer(prompts[idx]!, rawActive.mode, ans)),
          secondsLeft,
          totalSeconds,
          hopEndsAt,
        }
      }
    }

    return { runs, firstMode, active }
  } catch {
    return empty
  }
}

export default function WonderhopsPlay({ puzzle, dailyDay, onFinish, onReplay, savedScore }: Props) {
  const playDay = dailyDay ?? puzzle.date
  const storageKey = runKey('wonderhops', playDay, playDay)
  const restored = useMemo(() => restoreWonderhopsState(puzzle, storageKey), [puzzle, storageKey])

  const [completedRuns, setCompletedRuns] = useState<Partial<Record<WonderhopsMode, CompletedDirectionRun>>>(
    () => restored.runs,
  )
  const [firstMode, setFirstMode] = useState<WonderhopsMode | null>(() => restored.firstMode)

  const [mode, setMode] = useState<WonderhopsMode>(() => restored.active?.mode ?? 'sky')
  const [started, setStarted] = useState<boolean>(() => Boolean(restored.active))
  const [hopIndex, setHopIndex] = useState<number>(() => restored.active?.hopIndex ?? 0)
  const [input, setInput] = useState('')
  const [answers, setAnswers] = useState<string[]>(() => restored.active?.answers ?? [])
  const [results, setResults] = useState<WonderhopsHopResult[]>(() => restored.active?.results ?? [])
  const [secondsLeft, setSecondsLeft] = useState<number>(
    () => restored.active?.secondsLeft ?? wonderhopsSecondsForMode('sky'),
  )
  const [totalSeconds, setTotalSeconds] = useState<number>(() => restored.active?.totalSeconds ?? 0)
  const [finished, setFinished] = useState<boolean>(false)
  const [rejection, setRejection] = useState<RejectionNotice | null>(null)
  const [rejectionCount, setRejectionCount] = useState<number>(0)
  const [copiedTarget, setCopiedTarget] = useState<WonderhopsMode | 'day' | null>(null)
  const [copyFailedTarget, setCopyFailedTarget] = useState<WonderhopsMode | 'day' | null>(null)
  const [shareFallbackText, setShareFallbackText] = useState<string | null>(null)
  const [expandedRow, setExpandedRow] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const nextBtnRef = useRef<HTMLButtonElement>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copyFailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const timeoutHandledForHop = useRef<number>(
    restored.active && restored.active.answers.length > restored.active.hopIndex ? restored.active.hopIndex : -1,
  )
  const recordedHopRef = useRef<number>(
    restored.active && restored.active.answers.length > restored.active.hopIndex ? restored.active.hopIndex : -1,
  )
  const advancedHopRef = useRef<number>(-1)
  const finishSentRef = useRef<boolean>(false)
  const hopEndsAtRef = useRef<number | null>(restored.active?.hopEndsAt ?? null)
  const hopBaseSecondsRef = useRef<number>(
    restored.active
      ? restored.active.answers.length > restored.active.hopIndex
        ? restored.active.totalSeconds
        : Math.max(
            0,
            restored.active.totalSeconds -
              (wonderhopsSecondsForMode(restored.active.mode) - restored.active.secondsLeft),
          )
      : 0,
  )

  const modeDuration = wonderhopsSecondsForMode(mode)
  const prompts = puzzle.prompts[mode]
  const currentPrompt = prompts[hopIndex]
  const meta = wonderhopsModeMeta(mode)
  const totalScore = results.reduce((sum, r) => sum + r.score, 0)
  const revealingHop = !finished && results.length === hopIndex + 1 ? results[hopIndex]! : null

  const playedCount = WONDERHOPS_MODES.filter((m) => Boolean(completedRuns[m])).length
  const dayTotalScore = WONDERHOPS_MODES.reduce((sum, m) => sum + (completedRuns[m]?.score ?? 0), 0)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      if (copyFailTimerRef.current) clearTimeout(copyFailTimerRef.current)
    }
  }, [])

  const markCopied = useCallback((target: WonderhopsMode | 'day') => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    if (copyFailTimerRef.current) clearTimeout(copyFailTimerRef.current)
    setCopyFailedTarget(null)
    setShareFallbackText(null)
    setCopiedTarget(target)
    copyTimerRef.current = setTimeout(() => setCopiedTarget(null), 2000)
  }, [])

  const markCopyFailed = useCallback((target: WonderhopsMode | 'day', text: string) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    if (copyFailTimerRef.current) clearTimeout(copyFailTimerRef.current)
    setCopiedTarget(null)
    setCopyFailedTarget(target)
    setShareFallbackText(text)
    copyFailTimerRef.current = setTimeout(() => setCopyFailedTarget(null), 3000)
  }, [])

  /** Writes share text to the system clipboard or reveals a manual-copy fallback when unavailable. */
  const copyShareText = useCallback(
    async (target: WonderhopsMode | 'day', text: string) => {
      try {
        if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function') {
          throw new Error('Clipboard unavailable')
        }
        await navigator.clipboard.writeText(text)
        markCopied(target)
      } catch {
        markCopyFailed(target, text)
      }
    },
    [markCopied, markCopyFailed],
  )

  const copyModeShare = useCallback(
    async (targetMode: WonderhopsMode, overrideResults?: readonly WonderhopsHopResult[]) => {
      const hopResults = overrideResults ?? completedRuns[targetMode]?.results
      if (!hopResults) return
      const text = formatWonderhopsShare({
        editionId: puzzle.editionId,
        day: playDay,
        mode: targetMode,
        results: hopResults,
      })
      await copyShareText(targetMode, text)
    },
    [completedRuns, copyShareText, playDay, puzzle.editionId],
  )

  const copyDayShare = useCallback(async () => {
    if (playedCount === 0) return
    const runMap: Partial<Record<WonderhopsMode, readonly WonderhopsHopResult[]>> = {}
    for (const m of WONDERHOPS_MODES) {
      if (completedRuns[m]) runMap[m] = completedRuns[m]!.results
    }
    const text = formatWonderhopsDayShare({
      editionId: puzzle.editionId,
      day: playDay,
      runs: runMap,
    })
    await copyShareText('day', text)
  }, [completedRuns, copyShareText, playDay, playedCount, puzzle.editionId])

  const recordHopResult = useCallback(
    (cleanAnswer: string, hopResult: WonderhopsHopResult, overrideLeft?: number, overrideTotal?: number) => {
      if (recordedHopRef.current === hopIndex) return
      recordedHopRef.current = hopIndex
      hopEndsAtRef.current = null
      const nextLeft = overrideLeft ?? secondsLeft
      const nextTotal = overrideTotal ?? totalSeconds
      if (overrideLeft !== undefined) setSecondsLeft(overrideLeft)
      if (overrideTotal !== undefined) setTotalSeconds(overrideTotal)
      const nextAnswers = [...answers, cleanAnswer]
      setAnswers(nextAnswers)
      setResults((prev) => [...prev, hopResult])
      setInput('')
      setRejection(null)
      writeWonderhopsStorage(storageKey, {
        firstMode,
        completedRuns,
        active: {
          mode,
          answers: nextAnswers,
          revealing: true,
          secondsLeft: nextLeft,
          totalSeconds: nextTotal,
        },
      })
    },
    [answers, completedRuns, firstMode, hopIndex, mode, secondsLeft, storageKey, totalSeconds],
  )

  const triggerHopTimeout = useCallback(
    (overrideTotal?: number) => {
      if (!currentPrompt || finished || revealingHop) return
      if (timeoutHandledForHop.current === hopIndex || recordedHopRef.current === hopIndex) return
      timeoutHandledForHop.current = hopIndex
      const timeoutResult = scoreWonderhopsAnswer(currentPrompt, mode, '')
      recordHopResult('', timeoutResult, 0, overrideTotal ?? hopBaseSecondsRef.current + modeDuration)
    },
    [currentPrompt, finished, hopIndex, mode, modeDuration, recordHopResult, revealingHop],
  )

  const advanceFromReveal = useCallback(() => {
    if (!revealingHop || finished || advancedHopRef.current === hopIndex) return
    if (hopIndex + 1 >= WONDERHOPS_ROUNDS) {
      if (finishSentRef.current) return
      advancedHopRef.current = hopIndex
      finishSentRef.current = true
      hopEndsAtRef.current = null
      setFinished(true)
      const finalReplay = replayWonderhops(mode, answers, prompts)
      const solved = finalReplay.hops.filter((h) => h.score > 0).length
      const completedRun: CompletedDirectionRun = {
        mode,
        answers,
        results: finalReplay.hops,
        score: finalReplay.score,
        seconds: totalSeconds,
      }
      const nextRuns: Partial<Record<WonderhopsMode, CompletedDirectionRun>> = {
        ...completedRuns,
        [mode]: completedRun,
      }
      const nextFirstMode = firstMode ?? mode
      setCompletedRuns(nextRuns)
      setFirstMode(nextFirstMode)
      writeWonderhopsStorage(storageKey, {
        firstMode: nextFirstMode,
        completedRuns: nextRuns,
      })
      if (!firstMode) {
        onFinish({
          score: finalReplay.score,
          stats: { solved, seconds: totalSeconds },
          moves: { mode, answers },
        })
      }
    } else {
      advancedHopRef.current = hopIndex
      const duration = wonderhopsSecondsForMode(mode)
      const nextEndsAt = Date.now() + duration * 1000
      hopEndsAtRef.current = nextEndsAt
      hopBaseSecondsRef.current = totalSeconds
      setHopIndex((i) => i + 1)
      setSecondsLeft(duration)
      setInput('')
      setRejection(null)
      writeWonderhopsStorage(storageKey, {
        firstMode,
        completedRuns,
        active: {
          mode,
          answers,
          revealing: false,
          secondsLeft: duration,
          totalSeconds,
          hopEndsAt: nextEndsAt,
        },
      })
    }
  }, [
    answers,
    completedRuns,
    finished,
    firstMode,
    hopIndex,
    mode,
    onFinish,
    prompts,
    revealingHop,
    storageKey,
    totalSeconds,
  ])

  // Persist active hop, reveal state, and countdown timer across reloads
  useEffect(() => {
    if (!started || finished) return
    if (!revealingHop && hopEndsAtRef.current === null) {
      hopEndsAtRef.current = Date.now() + secondsLeft * 1000
    }
    writeWonderhopsStorage(storageKey, {
      firstMode,
      completedRuns,
      active: {
        mode,
        answers,
        revealing: Boolean(revealingHop),
        secondsLeft,
        totalSeconds,
        ...(revealingHop || hopEndsAtRef.current === null ? {} : { hopEndsAt: hopEndsAtRef.current }),
      },
    })
  }, [answers, completedRuns, finished, firstMode, mode, revealingHop, secondsLeft, started, storageKey, totalSeconds])

  // Drive live countdown from the stored deadline so tab suspension cannot extend the hop clock
  useEffect(() => {
    if (!started || finished || revealingHop) return
    if (hopEndsAtRef.current === null) {
      hopEndsAtRef.current = Date.now() + modeDuration * 1000
    }
    const syncClock = () => {
      const endsAt = hopEndsAtRef.current
      if (endsAt === null) return
      const remainingMs = Math.max(0, endsAt - Date.now())
      const nextLeft = Math.ceil(remainingMs / 1000)
      const nextTotal = hopBaseSecondsRef.current + (modeDuration - nextLeft)
      setSecondsLeft((prev) => (prev === nextLeft ? prev : nextLeft))
      setTotalSeconds((prev) => (prev === nextTotal ? prev : nextTotal))
    }
    syncClock()
    const timer = window.setInterval(syncClock, 250)
    const remainingMs = Math.max(0, hopEndsAtRef.current - Date.now())
    const expiryTimer = window.setTimeout(syncClock, remainingMs)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', syncClock)
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(expiryTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', syncClock)
    }
  }, [started, finished, revealingHop, hopIndex, mode, modeDuration])

  // Handle hop timeout exactly once when secondsLeft reaches 0
  useEffect(() => {
    if (!started || finished || revealingHop || secondsLeft > 0) return
    triggerHopTimeout()
  }, [finished, revealingHop, secondsLeft, started, triggerHopTimeout])

  useEffect(() => {
    if (!started || finished) return
    if (revealingHop) nextBtnRef.current?.focus()
    else inputRef.current?.focus()
  }, [started, finished, revealingHop, hopIndex])

  const reviewRun = useCallback(
    (targetMode: WonderhopsMode) => {
      const saved = completedRuns[targetMode]
      if (!saved) return
      hopEndsAtRef.current = null
      hopBaseSecondsRef.current = saved.seconds
      timeoutHandledForHop.current = -1
      recordedHopRef.current = -1
      advancedHopRef.current = -1
      finishSentRef.current = true
      setMode(targetMode)
      setStarted(true)
      setHopIndex(WONDERHOPS_ROUNDS - 1)
      setInput('')
      setAnswers(saved.answers)
      setResults(saved.results)
      setSecondsLeft(0)
      setTotalSeconds(saved.seconds)
      setFinished(true)
      setRejection(null)
      setCopiedTarget(null)
      setCopyFailedTarget(null)
      setShareFallbackText(null)
      setExpandedRow(null)
    },
    [completedRuns],
  )

  const startRun = useCallback(
    (nextMode: WonderhopsMode) => {
      const existing = completedRuns[nextMode]
      if (existing) {
        reviewRun(nextMode)
        return
      }
      const duration = wonderhopsSecondsForMode(nextMode)
      const nextEndsAt = Date.now() + duration * 1000
      hopEndsAtRef.current = nextEndsAt
      hopBaseSecondsRef.current = 0
      timeoutHandledForHop.current = -1
      recordedHopRef.current = -1
      advancedHopRef.current = -1
      finishSentRef.current = false
      setMode(nextMode)
      setStarted(true)
      setHopIndex(0)
      setInput('')
      setAnswers([])
      setResults([])
      setSecondsLeft(duration)
      setTotalSeconds(0)
      setFinished(false)
      setRejection(null)
      setCopiedTarget(null)
      setCopyFailedTarget(null)
      setShareFallbackText(null)
      setExpandedRow(null)
      writeWonderhopsStorage(storageKey, {
        firstMode,
        completedRuns,
        active: {
          mode: nextMode,
          answers: [],
          revealing: false,
          secondsLeft: duration,
          totalSeconds: 0,
          hopEndsAt: nextEndsAt,
        },
      })
    },
    [completedRuns, firstMode, reviewRun, storageKey],
  )

  function submitHop() {
    if (!currentPrompt || finished || revealingHop || recordedHopRef.current === hopIndex) return
    const now = Date.now()
    const endsAt = hopEndsAtRef.current
    if (secondsLeft <= 0 || (endsAt !== null && now >= endsAt)) {
      const expiredTotal = hopBaseSecondsRef.current + modeDuration
      setSecondsLeft(0)
      setTotalSeconds(expiredTotal)
      triggerHopTimeout(expiredTotal)
      return
    }
    const trimmed = input.trim()
    if (!trimmed) {
      setRejection({ message: 'Type an answer before submitting.', reason: 'empty' })
      inputRef.current?.focus()
      return
    }
    const hopResult = scoreWonderhopsAnswer(currentPrompt, mode, trimmed)
    if (!hopResult.accepted) {
      const reason = hopResult.rejectionReason ?? 'not-in-archive'
      setRejection({
        message:
          reason === 'not-in-archive'
            ? `"${trimmed}" isn't in the dated archive — try another answer while the timer runs.`
            : `${hopResult.detail} ("${trimmed}") — try another answer while the timer runs.`,
        reason,
      })
      setRejectionCount((c) => c + 1)
      setInput('')
      // Restarts the shake in place, so the input keeps focus and the phone keyboard stays up.
      const form = formRef.current
      if (form?.classList.contains('wh-shake')) {
        form.classList.remove('wh-shake')
        void form.offsetWidth
        form.classList.add('wh-shake')
      }
      inputRef.current?.focus()
      return
    }
    const remainingMs = endsAt !== null ? Math.max(0, endsAt - now) : secondsLeft * 1000
    const exactLeft = Math.ceil(remainingMs / 1000)
    const exactTotal = endsAt !== null ? hopBaseSecondsRef.current + (modeDuration - exactLeft) : totalSeconds
    recordHopResult(trimmed, hopResult, exactLeft, exactTotal)
  }

  if (!started) {
    const rankedRun = firstMode ? completedRuns[firstMode] : null
    return (
      <div className="wh-menu-stage flex flex-1 flex-col justify-between px-4 pt-2.5 pb-3 sm:px-6 sm:pt-4 sm:pb-5">
        <WonderhopMenuScene />

        <div className="relative z-10 mx-auto flex w-full max-w-[420px] flex-col gap-2 sm:max-w-[580px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="wh-etiquette" style={{ color: 'var(--encre)', textShadow: '0 1px 2px #000' }}>
              Edition #{puzzle.editionId}
            </span>
            {rankedRun ? (
              <span
                className="wh-pixel rounded-xs border border-[#f4c84a66] bg-[#090d13b3] px-2.5 py-0.5 text-xs"
                style={{ color: 'var(--parfait)' }}
              >
                Ranked ({wonderhopsModeMeta(rankedRun.mode).label}): {rankedRun.score}/{WONDERHOPS_MAX_SCORE}
              </span>
            ) : (
              savedScore != null && (
                <span
                  className="wh-pixel rounded-xs border border-[#f4c84a66] bg-[#090d13b3] px-2.5 py-0.5 text-xs"
                  style={{ color: 'var(--parfait)' }}
                >
                  Best today: {savedScore}/{WONDERHOPS_MAX_SCORE}
                </span>
              )
            )}
          </div>

          <div className="flex flex-col items-center pt-1 text-center sm:pt-3">
            <div aria-hidden="true" data-testid="wonderhops-hero-title" className="wh-hero-title">
              Wonderhop
            </div>
            <p
              data-testid="wonderhops-hero-subtitle"
              className="mt-1.5 text-[11px] drop-shadow-[0_1px_2px_#000] sm:text-xs"
              style={{ color: 'var(--encre)' }}
            >
              4 directions · 7 hops each
            </p>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="relative z-10 flex min-h-[44px] flex-1 items-center justify-center py-1 sm:min-h-[68px] sm:py-2"
        >
          <WonderhopMenuBalloon />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[420px] flex-col gap-1.5 sm:max-w-[580px] sm:gap-2">
          <div className="flex items-baseline justify-between gap-2 px-0.5">
            <h2 className="wh-pixel wh-menu-title font-semibold tracking-wider whitespace-nowrap text-[#f1e6cc] uppercase">
              Today&apos;s games
            </h2>
            <span
              className="text-[11px] whitespace-nowrap drop-shadow-[0_1px_2px_#000] sm:text-xs"
              style={{ color: 'var(--creme)' }}
            >
              30s (40s Abyss)
            </span>
          </div>
          <p
            data-testid="wonderhops-coverage-note"
            className="px-0.5 text-[11px] leading-snug drop-shadow-[0_1px_2px_#000] sm:text-xs"
            style={{ color: 'var(--encre-douce)' }}
          >
            Scores archived answers and aliases plus variants — unlisted answers need the live judge.
          </p>

          <ul className="grid grid-cols-2 gap-2 sm:gap-2.5" data-arrows="grab" aria-label="Choose your direction">
            {WONDERHOPS_MODES.map((m) => {
              const info = wonderhopsModeMeta(m)
              const done = completedRuns[m]
              if (done) {
                return (
                  <li key={m} className={`wh-mode-done mode-${m}`} data-testid={`wonderhops-done-${m}`}>
                    <span
                      className="wh-pixel inline-flex items-center gap-1.5 text-xs tracking-wider uppercase"
                      style={{ color: 'var(--encre-douce)' }}
                    >
                      <DirectionArrow mode={m} size={13} />
                      <span>{info.label}</span>
                    </span>
                    <div className="wh-pixel text-xl leading-none font-bold" style={{ color: 'var(--parfait)' }}>
                      {done.score}
                      <small className="ml-1 text-[11px] font-normal" style={{ color: 'var(--encre-douce)' }}>
                        /{WONDERHOPS_MAX_SCORE}
                      </small>
                    </div>
                    <div className="mt-0.5 flex items-center justify-center gap-4">
                      <button
                        type="button"
                        onClick={() => reviewRun(m)}
                        className="wh-btn wh-btn-discret wh-mode-review tap-pad relative"
                        aria-label={`Review ${info.label}`}
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyModeShare(m)}
                        data-copy-status={copiedTarget === m ? 'copied' : copyFailedTarget === m ? 'failed' : ''}
                        className="wh-btn wh-btn-plein wh-mode-share tap-pad relative inline-flex items-center justify-center gap-1"
                        aria-label={`Share ${info.label}`}
                        title={`Share ${info.label}`}
                      >
                        <PixelShareIcon size={13} />
                        {copiedTarget === m && <span>✓</span>}
                        {copyFailedTarget === m && <span>!</span>}
                      </button>
                    </div>
                  </li>
                )
              }
              return (
                <li key={m} className="grid min-w-0">
                  <button
                    type="button"
                    onClick={() => startRun(m)}
                    className={`wh-mode-btn mode-${m}`}
                    data-testid={`wonderhops-start-${m}`}
                  >
                    <span className="wh-mode-glyph">
                      <DirectionArrow mode={m} size={20} />
                    </span>
                    <span className="wh-mode-title">{info.label}</span>
                    <span className="wh-mode-hint">{info.shortHint}</span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-[rgba(236,230,218,0.16)] bg-[#090d139e] px-3 py-2 backdrop-blur-xs">
            <div className="flex items-center gap-3 text-xs">
              <span className="wh-etiquette" style={{ color: 'var(--encre-douce)' }}>
                {playedCount}/{WONDERHOPS_MODES.length} played
              </span>
              <span className="wh-pixel text-sm font-semibold" style={{ color: 'var(--parfait)' }}>
                {dayTotalScore}/{WONDERHOPS_DAY_MAX_SCORE} pts
              </span>
            </div>
            <button
              type="button"
              data-testid="wonderhops-share-day-btn"
              data-hotkey={playedCount > 0 ? 's' : undefined}
              data-copy-status={copiedTarget === 'day' ? 'copied' : copyFailedTarget === 'day' ? 'failed' : ''}
              disabled={playedCount === 0}
              onClick={() => void copyDayShare()}
              className={
                playedCount > 0
                  ? 'wh-btn wh-btn-or wh-day-share-btn inline-flex min-h-9 flex-1 items-center justify-center gap-2 whitespace-nowrap sm:flex-initial'
                  : 'wh-btn wh-btn-discret wh-day-share-btn inline-flex min-h-9 flex-1 items-center justify-center gap-2 whitespace-nowrap sm:flex-initial'
              }
            >
              <PixelShareIcon size={14} />
              <span>
                {copiedTarget === 'day' ? (
                  'Copied my day!'
                ) : copyFailedTarget === 'day' ? (
                  'Copy failed — see below'
                ) : playedCount > 0 ? (
                  'Share my day (S)'
                ) : (
                  <>
                    <span className="sm:hidden">Play to share</span>
                    <span className="hidden sm:inline">Play a direction to share</span>
                  </>
                )}
              </span>
            </button>
          </div>

          {shareFallbackText && (
            <div className="space-y-1.5 rounded-xs border border-[rgba(236,230,218,0.2)] bg-[#090d13d9] p-3 text-left">
              <p role="status" className="text-xs font-medium" style={{ color: 'var(--rate)' }}>
                Clipboard access was blocked — copy your share text below.
              </p>
              <pre
                data-testid="wonderhops-share-fallback"
                className="overflow-x-auto rounded-xs border border-[rgba(236,230,218,0.16)] bg-[#10161d] p-2.5 font-mono text-xs whitespace-pre select-all"
                style={{ color: 'var(--encre)' }}
              >
                {shareFallbackText}
              </pre>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="wh-panel wh-verdict mx-auto max-w-xl p-6 shadow-2xl">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <span className="wh-etiquette inline-flex items-center gap-1.5">
            <DirectionArrow mode={mode} size={13} />
            <span>
              {meta.label} · Edition #{puzzle.editionId}
            </span>
          </span>
          <span className="wh-pixel text-3xl font-bold" style={{ color: 'var(--parfait)' }}>
            {totalScore}{' '}
            <small className="text-sm font-normal" style={{ color: 'var(--encre-douce)' }}>
              / {WONDERHOPS_MAX_SCORE}
            </small>
          </span>
        </div>

        <ul className="wh-progression mb-5" aria-label="Hop ratings">
          {results.map((r, i) => {
            const tier = hopTier(r)
            return (
              <li key={r.promptId} className={tier.cls} title={`Hop ${i + 1}: ${tier.label} (+${r.score})`}>
                {i + 1}
              </li>
            )
          })}
        </ul>

        <ul className="wh-coups mb-6">
          {results.map((r, idx) => {
            const tier = hopTier(r)
            const isOpen = expandedRow === idx
            return (
              <li key={r.promptId} className={tier.cls}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  data-testid={`wonderhops-result-row-${idx}`}
                  onClick={() => setExpandedRow(isOpen ? null : idx)}
                  title={isOpen ? 'Collapse prompt' : 'Expand prompt'}
                  className="wh-coup-toggle"
                >
                  <span className="min-w-0">
                    <span
                      className={isOpen ? 'block text-xs' : 'block truncate text-xs'}
                      style={{ color: isOpen ? 'var(--encre)' : 'var(--encre-douce)' }}
                    >
                      {idx + 1}. {r.prompt}
                    </span>
                    <span
                      className={isOpen ? 'block font-medium' : 'block truncate font-medium'}
                      style={{ color: 'var(--encre)' }}
                    >
                      {r.matchedLabel || r.answer || '—'}{' '}
                      <span className="text-xs font-normal" style={{ color: 'var(--encre-douce)' }}>
                        ({r.detail})
                      </span>
                    </span>
                  </span>
                  <span className="wh-coup-note">{tier.label}</span>
                  <span className="wh-pixel text-right text-base font-semibold" style={{ color: 'var(--encre)' }}>
                    +{r.score}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        <p className="mb-4 text-xs" style={{ color: 'var(--encre-douce)' }}>
          {firstMode === mode ? (
            <SavedNote />
          ) : (
            <span>Saved locally ({wonderhopsModeMeta(firstMode ?? mode).label} ranks first on the board).</span>
          )}
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            data-testid="wonderhops-share-result-btn"
            data-hotkey="s"
            data-copy-status={copiedTarget === mode ? 'copied' : copyFailedTarget === mode ? 'failed' : ''}
            onClick={() => void copyModeShare(mode, results)}
            className="wh-btn wh-btn-or inline-flex min-h-10 items-center gap-2"
          >
            <PixelShareIcon size={14} />
            <span>
              {copiedTarget === mode
                ? 'Copied!'
                : copyFailedTarget === mode
                  ? 'Copy failed — see below'
                  : 'Share result (S)'}
            </span>
          </button>
          {playedCount > 1 && (
            <button
              type="button"
              data-copy-status={copiedTarget === 'day' ? 'copied' : copyFailedTarget === 'day' ? 'failed' : ''}
              onClick={() => void copyDayShare()}
              className="wh-btn wh-btn-plein inline-flex min-h-10 items-center gap-2"
            >
              <PixelShareIcon size={14} />
              <span>
                {copiedTarget === 'day'
                  ? 'Copied day!'
                  : copyFailedTarget === 'day'
                    ? 'Copy failed — see below'
                    : 'Share my day'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setCopiedTarget(null)
              setCopyFailedTarget(null)
              setShareFallbackText(null)
              setStarted(false)
              onReplay?.()
            }}
            className="wh-btn wh-btn-discret min-h-10"
          >
            All directions
          </button>
        </div>

        {shareFallbackText && (
          <div className="mt-3 space-y-1.5">
            <p role="status" className="text-xs font-medium" style={{ color: 'var(--rate)' }}>
              Clipboard access was blocked — copy your share text below.
            </p>
            <pre
              data-testid="wonderhops-share-fallback"
              className="overflow-x-auto rounded-xs border border-[rgba(236,230,218,0.16)] bg-[#10161d] p-3 font-mono text-xs whitespace-pre select-all"
              style={{ color: 'var(--encre)' }}
            >
              {shareFallbackText}
            </pre>
          </div>
        )}
      </div>
    )
  }

  const revealTier = revealingHop ? hopTier(revealingHop) : null
  const chronoRatio = Math.max(0, Math.min(1, secondsLeft / modeDuration))
  const chronoCls = secondsLeft <= 3 ? 'wh-chrono urgent critique' : secondsLeft <= 7 ? 'wh-chrono urgent' : 'wh-chrono'
  const isTimeMode = mode === 'past' || mode === 'future'
  const maxBarP =
    revealingHop && revealingHop.otherAnswers.length > 0
      ? Math.max(0.01, ...revealingHop.otherAnswers.map((o) => o.popularity))
      : 100

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <WonderhopJourneyStage mode={mode} totalScore={totalScore} revealingHop={revealingHop} />

      <div key={hopIndex} className="wh-panel wh-question-card p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="wh-etiquette inline-flex items-center gap-1.5">
            <DirectionArrow mode={mode} size={13} />
            <span>
              {meta.label} · Hop {hopIndex + 1}/{WONDERHOPS_ROUNDS}
            </span>
          </span>
          <span
            className="wh-pixel text-base font-semibold tabular-nums"
            style={{ color: secondsLeft <= 7 ? 'var(--rate)' : 'var(--encre)' }}
          >
            {secondsLeft}s
          </span>
        </div>

        <div className="mb-4 flex items-center justify-between gap-3">
          <ul className="wh-progression" aria-label="Hop progress">
            {Array.from({ length: WONDERHOPS_ROUNDS }).map((_, i) => {
              const r = results[i]
              const cls = r ? hopTier(r).cls : i === hopIndex ? 'courante' : ''
              return (
                <li key={i} className={cls}>
                  {r ? '·' : ''}
                </li>
              )
            })}
          </ul>
          <span className="wh-pixel text-sm" style={{ color: 'var(--parfait)' }}>
            {totalScore} pts
          </span>
        </div>

        <div className={`${chronoCls} mb-5`} role="timer" aria-label={`${secondsLeft} seconds left`}>
          <span style={{ transform: `scaleX(${chronoRatio})` }} />
        </div>

        <h3 className="wh-question-title mb-2">{currentPrompt?.prompt}</h3>
        <p className="mb-5 text-xs" style={{ color: 'var(--encre-douce)' }}>
          {meta.hint}
        </p>

        {!revealingHop ? (
          <>
            <form
              key={`form-${hopIndex}`}
              ref={formRef}
              onSubmit={(e) => {
                e.preventDefault()
                submitHop()
              }}
              className={rejectionCount > 0 && rejection ? 'wh-shake flex gap-2' : 'flex gap-2'}
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type your answer..."
                maxLength={80}
                autoComplete="off"
                enterKeyHint="send"
                aria-invalid={rejection ? true : undefined}
                aria-describedby={rejection ? 'wonderhops-rejection' : undefined}
                className="wh-champ min-w-0 flex-1"
              />
              <button type="submit" onMouseDown={(e) => e.preventDefault()} className="wh-btn wh-btn-plein">
                Hop
              </button>
            </form>

            {rejection && (
              <div
                id="wonderhops-rejection"
                role="status"
                data-testid="wonderhops-rejection"
                className="mt-2.5 space-y-1 text-xs"
              >
                <p className="font-medium" style={{ color: 'var(--rate)' }}>
                  {rejection.message}
                </p>
                {rejection.reason === 'not-in-archive' && (
                  <p data-testid="wonderhops-rejection-coverage" style={{ color: 'var(--encre-douce)' }}>
                    Local play scores archived answers, aliases, and variants. Wonderhop&apos;s live judge validates
                    real off-list answers.
                  </p>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            {revealTier && (
              <div className={`wh-verdict-trainee ${revealTier.cls}`} role="status">
                <div className="min-w-0">
                  <div className="wh-pixel text-lg leading-none font-semibold tracking-wider uppercase">
                    {revealTier.label}
                  </div>
                  <div className="truncate text-xs opacity-90">
                    {revealingHop.matchedLabel || revealingHop.answer || 'No answer'} · {revealingHop.detail}
                  </div>
                </div>
                <div className="wh-pixel shrink-0 text-xl font-bold">+{revealingHop.score}</div>
              </div>
            )}

            {revealingHop.otherAnswers.length > 0 && (
              <div className="space-y-2 border-t border-[rgba(236,230,218,0.14)] pt-3">
                <div className="wh-etiquette" style={{ color: 'var(--encre-douce)' }}>
                  Other answers
                </div>
                <ol className="space-y-1.5 text-xs">
                  {revealingHop.otherAnswers.map((item) => {
                    const itemTier = item.tier ? TIER_META[item.tier] : null
                    const barScale = Math.max(0.03, Math.min(1, item.popularity / maxBarP))
                    return (
                      <li
                        key={`${item.label}-${item.popularity}-${item.year ?? ''}`}
                        className="flex items-center gap-2 rounded-xs px-2 py-1.5"
                        style={{
                          background: item.isMine ? 'rgba(244, 200, 74, 0.12)' : 'rgba(16, 22, 29, 0.65)',
                          borderLeft: item.isMine ? '3px solid var(--parfait)' : '3px solid transparent',
                        }}
                      >
                        {itemTier && (
                          <span
                            className="wh-pixel shrink-0 text-[10px] tracking-wider uppercase"
                            style={{ color: `var(--${item.tier})` }}
                          >
                            {itemTier.label}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate font-medium" style={{ color: 'var(--encre)' }}>
                          {item.label}
                          {item.isMine && (
                            <em className="ml-1 not-italic" style={{ color: 'var(--parfait)' }}>
                              (you)
                            </em>
                          )}
                        </span>
                        {!isTimeMode && (
                          <span className="hidden h-1.5 w-16 shrink-0 overflow-hidden bg-[rgba(236,230,218,0.12)] sm:block">
                            <span
                              className="block h-full"
                              style={{
                                width: `${Math.round(barScale * 100)}%`,
                                background: item.isMine ? 'var(--parfait)' : 'var(--encre-douce)',
                              }}
                            />
                          </span>
                        )}
                        <span className="wh-pixel shrink-0 tabular-nums" style={{ color: 'var(--encre-douce)' }}>
                          {isTimeMode
                            ? item.year !== null
                              ? formatWonderhopsYear(item.year)
                              : '?'
                            : formatWonderhopsPercent(item.popularity)}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )}

            <button
              ref={nextBtnRef}
              type="button"
              onClick={advanceFromReveal}
              className="wh-btn wh-btn-plein w-full justify-center"
            >
              {hopIndex + 1 >= WONDERHOPS_ROUNDS ? 'See score' : 'Next question'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
