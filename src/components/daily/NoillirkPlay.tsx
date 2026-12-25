'use client'
/**
 * Native Classic Daily (Crowdict / Noillirk) Sky Climb player with 10 timed rounds,
 * 5-band rarity scoring, original pixel krill-and-balloon artwork, run resume, and automatic score sync.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { SavedNote } from '@/components/daily/ScoreSync'
import { logResult } from '@/lib/results'
import {
  NOILLIRK_BANDS,
  NOILLIRK_CLIMB_ZONES,
  NOILLIRK_MATCHER_VERSION,
  NOILLIRK_MAX_ANSWER_LENGTH,
  NOILLIRK_MAX_POINTS,
  NOILLIRK_REVEAL_MS,
  NOILLIRK_ROUNDS,
  NOILLIRK_ROUND_MS,
  NOILLIRK_WEIGHTS,
  computeNoillirkRemainingMs,
  formatNoillirkCoverageSummary,
  formatNoillirkEditionCoverageNotice,
  formatNoillirkUnverifiedGuessError,
  noillirkAltitude,
  noillirkClimbScreen,
  noillirkEditionBandStatus,
  noillirkEditionCoverage,
  noillirkEditionNumber,
  noillirkFormatAltitude,
  noillirkPromptCoverage,
  noillirkRunKey,
  noillirkShareText,
  noillirkTitle,
  noillirkTopAnswers,
  noillirkZone,
  noillirkZoneIndex,
  replayNoillirk,
  resolveNoillirkRoundAction,
  scoreNoillirkRound,
  type NoillirkBand,
  type NoillirkMatcherVersion,
  type NoillirkRoundResult,
  type NoillirkTopAnswer,
} from '@/lib/noillirk'
import type { NoillirkPuzzle } from '@/lib/daily/noillirk'

type Phase = 'ready' | 'playing' | 'reveal' | 'done'
type RoundOutcomeReason = 'answer' | 'pass' | 'timeout'

const NOILLIRK_RISE_MS = 900

interface RevealState extends NoillirkRoundResult {
  reason: RoundOutcomeReason
  gainMeters: number
}

interface SavedRun {
  answers: (string | null)[]
  reasons?: (RoundOutcomeReason | null)[]
  matcherVersion?: NoillirkMatcherVersion
  phase: Phase
  roundIndex: number
  remainingMs?: number
  savedScore?: boolean
  boardVersion?: string
}

const BAND_COLORS: Record<NoillirkBand, { bg: string; hex: string; text: string }> = {
  0: { bg: 'var(--band-0)', hex: '#7D86A8', text: '#1c1a17' },
  1: { bg: 'var(--band-1)', hex: '#3FB6E0', text: '#1c1a17' },
  2: { bg: 'var(--band-2)', hex: '#9C7BFF', text: '#f6f0e1' },
  3: { bg: 'var(--band-3)', hex: '#FF7A59', text: '#1c1a17' },
  4: { bg: 'var(--band-4)', hex: '#FFC83D', text: '#1c1a17' },
}

const MISS_HEX = '#05081a'
const TOTAL_DAILY_SCREENS = noillirkClimbScreen(NOILLIRK_MAX_POINTS)

/** Tells whether the user enabled reduced motion via OS accessibility preferences. */
function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/** Formats an optional Crowdict category slug into a concise uppercase card label. */
function formatCategoryLabel(category?: string): string | null {
  if (!category) return null
  const clean = category.replace(/[-_]+/g, ' ').trim()
  return clean ? clean.toUpperCase() : null
}

/** Extracts an answer array from either a raw array or a `{ answers }` moves envelope. */
function extractAnswers(raw: unknown): (string | null)[] | null {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { answers?: unknown }).answers)
      ? (raw as { answers: unknown[] }).answers
      : null
  if (!list || list.length !== NOILLIRK_ROUNDS) return null
  return list.map((a) => (typeof a === 'string' ? a : null))
}

/** Extracts an optional saved boardVersion string from a run payload or nested moves envelope. */
function extractBoardVersion(parsed: Record<string, unknown>): string | undefined {
  if (typeof parsed.boardVersion === 'string') return parsed.boardVersion
  const nested = parsed.answers
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const v = (nested as { boardVersion?: unknown }).boardVersion
    if (typeof v === 'string') return v
  }
  return undefined
}

/** Extracts an optional array of round outcome reasons aligned to the 10 daily prompts. */
function extractReasons(raw: unknown): (RoundOutcomeReason | null)[] | undefined {
  if (!Array.isArray(raw) || raw.length !== NOILLIRK_ROUNDS) return undefined
  return raw.map((r) => (r === 'answer' || r === 'pass' || r === 'timeout' ? r : null))
}

/** Tells whether a round already has a finalized answer or outcome reason and must remain locked. */
function isRoundCompleted(
  roundIndex: number,
  answers: readonly (string | null)[],
  reasons?: readonly (RoundOutcomeReason | null)[],
): boolean {
  return reasons?.[roundIndex] != null || answers[roundIndex] !== null
}

/** Loads a saved Noillirk run from localStorage for the given day (with legacy key fallback). */
function loadSavedRun(day: string): SavedRun | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(noillirkRunKey(day)) ?? localStorage.getItem(`noillirk:v1:${day}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const answers = extractAnswers(parsed.answers ?? parsed.moves)
    if (!answers) return null
    const rawPhase = parsed.phase
    let phase: Phase = rawPhase === 'done' || rawPhase === 'playing' || rawPhase === 'reveal' ? rawPhase : 'ready'
    const rawIndex = typeof parsed.roundIndex === 'number' ? parsed.roundIndex : 0
    const roundIndex = Math.max(0, Math.min(NOILLIRK_ROUNDS - 1, Math.floor(rawIndex)))
    const remainingMs =
      typeof parsed.remainingMs === 'number' && parsed.remainingMs >= 0
        ? Math.min(NOILLIRK_ROUND_MS, parsed.remainingMs)
        : undefined
    const boardVersion = extractBoardVersion(parsed)
    const reasons = extractReasons(parsed.reasons)
    const matcherVersion: NoillirkMatcherVersion | undefined =
      parsed.matcherVersion === 1 || parsed.matcherVersion === 2 ? parsed.matcherVersion : undefined
    if (phase === 'playing' && isRoundCompleted(roundIndex, answers, reasons)) {
      phase = 'reveal'
    }
    return {
      answers,
      ...(reasons ? { reasons } : {}),
      ...(matcherVersion ? { matcherVersion } : {}),
      phase,
      roundIndex,
      ...(remainingMs !== undefined ? { remainingMs } : {}),
      savedScore: Boolean(parsed.savedScore),
      ...(boardVersion ? { boardVersion } : {}),
    }
  } catch {
    return null
  }
}

/** Persists the current Noillirk run (finished or in-progress) to localStorage. */
function persistRun(day: string, run: SavedRun) {
  try {
    localStorage.setItem(noillirkRunKey(day), JSON.stringify(run))
  } catch {
    // Ignore storage quota errors
  }
}

/** Sums scored points cleanly up through the specified exclusive round index. */
function pointsBeforeRound(rounds: readonly Pick<NoillirkRoundResult, 'points'>[], endExclusive: number): number {
  let sum = 0
  for (let i = 0; i < endExclusive && i < rounds.length; i++) sum += rounds[i]!.points
  return sum
}

/** Returns Crowdict's Sky Climb reveal heading string for a round result and outcome reason. */
function revealHeading(result: Pick<RevealState, 'band' | 'reason'>): string {
  if (result.band === null) return result.reason === 'timeout' ? "Time's up" : 'Passed'
  if (result.band === 4) return '#1 ON THE BOARD'
  return NOILLIRK_BANDS[result.band]!.name.toUpperCase()
}

/** Returns the score band attribute for the 10-round top progress strip. */
function squareBand(played: boolean, round: Pick<NoillirkRoundResult, 'band'> | undefined): string | undefined {
  if (!played || !round) return undefined
  return round.band === null ? 'miss' : String(round.band)
}

/** Renders original crisp pixel art of Crowdict's swimming krill suspended by three balloons. */
function PixelKrill({ climbed, refused }: { climbed?: boolean; refused?: boolean }) {
  const motionClass = refused ? 'is-refused' : climbed ? 'is-climbing' : ''
  return (
    <div className={`nl-krill-wrap ${motionClass}`} aria-hidden="true">
      <svg width="78" height="92" viewBox="0 0 26 30" shapeRendering="crispEdges">
        {/* Cyan, coral, and violet balloons */}
        <rect x="4" y="2" width="4" height="5" fill="#4dd0e1" />
        <rect x="3" y="3" width="6" height="3" fill="#4dd0e1" />
        <rect x="4" y="3" width="1" height="1" fill="#e0fbff" />
        <rect x="5" y="7" width="1" height="1" fill="#1c1a17" />

        <rect x="11" y="1" width="4" height="5" fill="#ff6f59" />
        <rect x="10" y="2" width="6" height="3" fill="#ff6f59" />
        <rect x="11" y="2" width="1" height="1" fill="#ffd9d2" />
        <rect x="12" y="6" width="1" height="1" fill="#1c1a17" />

        <rect x="18" y="2" width="4" height="5" fill="#9c7bff" />
        <rect x="17" y="3" width="6" height="3" fill="#9c7bff" />
        <rect x="18" y="3" width="1" height="1" fill="#ede7ff" />
        <rect x="19" y="7" width="1" height="1" fill="#1c1a17" />

        {/* Balloon strings */}
        <rect x="6" y="8" width="1" height="2" fill="#1c1a17" />
        <rect x="7" y="10" width="1" height="2" fill="#1c1a17" />
        <rect x="8" y="12" width="1" height="2" fill="#1c1a17" />
        <rect x="12" y="7" width="1" height="8" fill="#1c1a17" />
        <rect x="19" y="8" width="1" height="2" fill="#1c1a17" />
        <rect x="18" y="10" width="1" height="2" fill="#1c1a17" />
        <rect x="17" y="12" width="1" height="2" fill="#1c1a17" />
        <rect x="13" y="14" width="4" height="1" fill="#1c1a17" />

        {/* Krill outline and golden carapace */}
        <rect x="11" y="15" width="7" height="1" fill="#1c1a17" />
        <rect x="9" y="16" width="2" height="1" fill="#1c1a17" />
        <rect x="18" y="16" width="2" height="1" fill="#1c1a17" />
        <rect x="8" y="17" width="1" height="3" fill="#1c1a17" />
        <rect x="20" y="17" width="1" height="2" fill="#1c1a17" />

        <rect x="11" y="16" width="7" height="3" fill="#ffbe2e" />
        <rect x="9" y="17" width="2" height="3" fill="#ffa21f" />
        <rect x="18" y="17" width="2" height="2" fill="#ffd863" />

        {/* Eye and antennae */}
        <rect x="17" y="17" width="1" height="1" fill="#1c1a17" />
        <rect x="21" y="16" width="3" height="1" fill="#1c1a17" />
        <rect x="21" y="18" width="2" height="1" fill="#d9483b" />

        {/* Segmented tail and swimmerets */}
        <rect x="8" y="20" width="3" height="2" fill="#ff7a2f" />
        <rect x="9" y="22" width="3" height="1" fill="#d9483b" />
        <rect x="12" y="19" width="1" height="2" fill="#ff7a2f" />
        <rect x="14" y="19" width="1" height="2" fill="#ff7a2f" />
        <rect x="16" y="19" width="1" height="2" fill="#ff7a2f" />
        <rect x="12" y="21" width="1" height="1" fill="#3fb6e0" />
        <rect x="14" y="21" width="1" height="1" fill="#3fb6e0" />
        <rect x="16" y="21" width="1" height="1" fill="#3fb6e0" />
      </svg>
    </div>
  )
}

const CANOPY_LEAF_SHADES = ['#0f321c', '#184a29', '#236435', '#348343', '#52a654', '#82cf68'] as const

/** Builds dense stepped pixel-art foliage clusters framing the sky clearing without large flat blocks. */
const CANOPY_LEAF_CLUSTERS: readonly [number, number, number, number, string][] = (() => {
  const rects: [number, number, number, number, string][] = []
  // Deterministic 4px-grid pixel-cluster canopy along left & right edges and lower forest understory
  for (let row = 0; row < 52; row++) {
    const y = 320 + row * 10
    const progress = row / 51
    const edgeSpan = Math.round(54 + progress * 98 + ((row * 17) % 24))
    // Left canopy clusters
    for (let x = 0; x < edgeSpan; x += 10) {
      const jitter = ((row * 7 + x * 3) % 5) - 2
      const shadeIdx = Math.min(5, Math.max(0, Math.floor(((x / Math.max(edgeSpan, 1)) * 3.8 + (row % 3)) % 5)))
      const w = x + 14 <= edgeSpan ? 12 : 8
      const h = 10 + (Math.abs(jitter) % 2) * 2
      rects.push([x, y + jitter, w, h, CANOPY_LEAF_SHADES[shadeIdx]!])
      if ((row + x) % 3 === 0 && x > 10) {
        rects.push([x + 2, y + jitter - 3, 6, 4, CANOPY_LEAF_SHADES[Math.min(5, shadeIdx + 2)]!])
      }
      if ((row * 3 + x) % 5 === 0 && x > edgeSpan - 26) {
        rects.push([x + w - 2, y + jitter + 2, 4, 4, CANOPY_LEAF_SHADES[Math.min(5, shadeIdx + 1)]!])
      }
    }
    // Right canopy clusters
    for (let x = 400 - edgeSpan; x < 400; x += 10) {
      const jitter = ((row * 11 + x * 5) % 5) - 2
      const distIn = (400 - x) / Math.max(edgeSpan, 1)
      const shadeIdx = Math.min(5, Math.max(0, Math.floor((distIn * 3.8 + ((row + 1) % 3)) % 5)))
      const w = x - 4 >= 400 - edgeSpan ? 12 : 8
      const h = 10 + (Math.abs(jitter) % 2) * 2
      rects.push([x, y + jitter, w, h, CANOPY_LEAF_SHADES[shadeIdx]!])
      if ((row + x) % 3 === 1 && x < 382) {
        rects.push([x + 3, y + jitter - 3, 6, 4, CANOPY_LEAF_SHADES[Math.min(5, shadeIdx + 2)]!])
      }
      if ((row * 5 + x) % 5 === 1 && x < 400 - edgeSpan + 26) {
        rects.push([x - 2, y + jitter + 2, 4, 4, CANOPY_LEAF_SHADES[Math.min(5, shadeIdx + 1)]!])
      }
    }
  }
  // Sunlit bright pixel leaf highlights along canopy ridges
  const highlights: readonly [number, number][] = [
    [42, 392],
    [68, 444],
    [94, 498],
    [118, 554],
    [138, 612],
    [348, 384],
    [322, 438],
    [296, 492],
    [274, 548],
    [252, 606],
    [64, 666],
    [328, 660],
  ]
  for (const [hx, hy] of highlights) {
    rects.push([hx, hy, 8, 4, '#52a654'])
    rects.push([hx + 2, hy - 3, 4, 3, '#82cf68'])
  }
  // Lower understory fern clusters near the trunks without bridging the central clearing
  for (let i = 0; i < 6; i++) {
    const lx = 18 + i * 16
    const rx = 368 - i * 16
    const shade = CANOPY_LEAF_SHADES[(i % 3) + 1]!
    const hi = CANOPY_LEAF_SHADES[(i % 2) + 3]!
    rects.push([lx, 752 + (i % 3) * 6, 14, 10, shade])
    rects.push([lx + 2, 748 + (i % 3) * 6, 8, 4, hi])
    rects.push([rx, 748 + (i % 3) * 6, 14, 10, shade])
    rects.push([rx + 2, 744 + (i % 3) * 6, 8, 4, hi])
  }
  return rects
})()

const CANOPY_TRUNKS: readonly [number, number, number, number, string, string][] = [
  [36, 732, 14, 196, '#3b2b20', '#543f2f'],
  [78, 744, 10, 184, '#2f2219', '#463325'],
  [128, 756, 10, 172, '#2a1e16', '#3d2c20'],
  [262, 752, 10, 176, '#2a1e16', '#3d2c20'],
  [312, 740, 10, 188, '#2f2219', '#463325'],
  [350, 728, 14, 200, '#3b2b20', '#543f2f'],
]

/** Renders three independent parallax pixel layers with a finely textured canopy from forest pond to jet-stream stars. */
function SkyClimbBackdrop({ points }: { points: number }) {
  const screenProgress = noillirkClimbScreen(points)
  const ratio = Math.max(0, Math.min(1, screenProgress / Math.max(TOTAL_DAILY_SCREENS, 1)))
  const farShift = (ratio * 28).toFixed(2)
  const midShift = (ratio * 58).toFixed(2)
  const nearShift = (ratio * 92).toFixed(2)

  return (
    <div className="nl-backdrop-layers" aria-hidden="true">
      {/* Far layer: stars, contrails, distant alpine peaks, and misty woodland silhouettes */}
      <div className="nl-parallax nl-layer-far" style={{ transform: `translateY(${farShift}%)` }}>
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 400 960"
          preserveAspectRatio="xMidYMax slice"
          shapeRendering="crispEdges"
        >
          <rect x="34" y="42" width="3" height="3" fill="#f6f0e1" opacity="0.85" />
          <rect x="120" y="74" width="2" height="2" fill="#ffd34d" opacity="0.9" />
          <rect x="260" y="38" width="3" height="3" fill="#f6f0e1" opacity="0.8" />
          <rect x="340" y="96" width="2" height="2" fill="#b6e6ee" opacity="0.9" />
          <rect x="82" y="156" width="3" height="3" fill="#f6f0e1" opacity="0.7" />
          <rect x="302" y="178" width="3" height="3" fill="#ffd34d" opacity="0.75" />
          <rect x="188" y="112" width="2" height="2" fill="#f6f0e1" opacity="0.65" />

          <rect x="64" y="250" width="90" height="3" fill="#f6f0e1" opacity="0.4" />
          <rect x="220" y="300" width="110" height="3" fill="#f6f0e1" opacity="0.35" />
          <polygon points="0,470 75,380 155,455 245,355 335,440 400,395 400,540 0,540" fill="#2c4a86" opacity="0.52" />
          <polygon points="245,355 215,392 275,392" fill="#f6f0e1" opacity="0.72" />

          {/* Distant pixel woodland ridge and misty trunk verticals */}
          <g fill="#1c5633" opacity="0.62">
            <rect x="0" y="576" width="400" height="384" />
            <rect x="16" y="556" width="28" height="20" />
            <rect x="64" y="544" width="40" height="32" />
            <rect x="128" y="560" width="24" height="16" />
            <rect x="172" y="538" width="56" height="38" />
            <rect x="188" y="524" width="24" height="14" />
            <rect x="252" y="552" width="36" height="24" />
            <rect x="312" y="546" width="48" height="30" />
          </g>
          <g fill="#2e7b68" opacity="0.46">
            <rect x="148" y="580" width="6" height="330" />
            <rect x="176" y="570" width="8" height="340" />
            <rect x="208" y="574" width="6" height="336" />
            <rect x="238" y="584" width="8" height="326" />
            <rect x="162" y="618" width="4" height="292" />
            <rect x="224" y="612" width="4" height="298" />
          </g>
          {/* Dithered teal mist haze across the lower clearing */}
          <g fill="#8fd6b0" opacity="0.22">
            <rect x="128" y="716" width="144" height="18" />
            <rect x="112" y="748" width="176" height="22" />
            <rect x="144" y="698" width="8" height="4" />
            <rect x="184" y="694" width="12" height="4" />
            <rect x="228" y="702" width="8" height="4" />
          </g>
        </svg>
      </div>

      {/* Mid layer: dithered clouds, soft sunbeams, and mid-ground pixel boughs */}
      <div className="nl-parallax nl-layer-mid" style={{ transform: `translateY(${midShift}%)` }}>
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 400 960"
          preserveAspectRatio="xMidYMax slice"
          shapeRendering="crispEdges"
        >
          <g fill="#f6f0e1" opacity="0.78">
            <rect x="36" y="452" width="76" height="10" />
            <rect x="48" y="444" width="48" height="8" />
            <rect x="60" y="440" width="24" height="4" />
            <rect x="252" y="492" width="92" height="10" />
            <rect x="268" y="484" width="56" height="8" />
            <rect x="134" y="348" width="60" height="8" opacity="0.6" />
            <rect x="146" y="342" width="32" height="6" opacity="0.6" />
          </g>
          <g fill="#9be49a" opacity="0.14">
            <polygon points="116,544 162,544 128,910 78,910" />
            <polygon points="228,536 276,536 242,910 192,910" />
          </g>
          {/* Mid-ground staggered leaf shadows */}
          <g fill="#0e2f1b">
            <rect x="0" y="582" width="118" height="378" />
            <rect x="282" y="574" width="118" height="386" />
            <rect x="14" y="560" width="84" height="22" />
            <rect x="298" y="552" width="84" height="22" />
            <rect x="32" y="546" width="44" height="14" />
            <rect x="318" y="538" width="44" height="14" />
            <rect x="114" y="616" width="34" height="54" />
            <rect x="252" y="610" width="34" height="60" />
          </g>
          {/* Fine dithered leaf flecks and songbird accents */}
          <g fill="#64b85e" opacity="0.72">
            <rect x="132" y="586" width="4" height="4" />
            <rect x="140" y="594" width="4" height="4" />
            <rect x="260" y="582" width="4" height="4" />
            <rect x="252" y="590" width="4" height="4" />
            <rect x="160" y="628" width="4" height="4" />
            <rect x="234" y="624" width="4" height="4" />
          </g>
          <g>
            <rect x="242" y="458" width="8" height="4" fill="#3b82c4" />
            <rect x="246" y="456" width="4" height="2" fill="#ffd34d" />
            <rect x="138" y="676" width="8" height="4" fill="#ffd34d" />
            <rect x="142" y="674" width="4" height="2" fill="#ff7a59" />
          </g>
        </svg>
      </div>

      {/* Near layer: finely textured stepped pixel canopy, bark-ribbed trunks, ferns, and pond path */}
      <div className="nl-parallax nl-layer-near" style={{ transform: `translateY(${nearShift}%)` }}>
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 400 960"
          preserveAspectRatio="xMidYMax slice"
          shapeRendering="crispEdges"
        >
          {CANOPY_LEAF_CLUSTERS.map(([x, y, w, h, fill], idx) => (
            <rect key={idx} x={x} y={y} width={w} height={h} fill={fill} />
          ))}

          {CANOPY_TRUNKS.map(([x, y, w, h, fill, hi], idx) => (
            <g key={idx}>
              <rect x={x} y={y} width={w} height={h} fill={fill} />
              <rect x={x + 2} y={y} width={3} height={h} fill={hi} />
              <rect x={x + w - 4} y={y + 18} width={2} height={24} fill={hi} opacity="0.55" />
              <rect x={x + 4} y={y + 64} width={2} height={20} fill="#211812" opacity="0.6" />
            </g>
          ))}

          {/* Forest floor ferns, mossy banks, and pond path */}
          <rect x="0" y="902" width="400" height="58" fill="#133d24" />
          <g fill="#286e3b">
            <rect x="12" y="892" width="38" height="12" />
            <rect x="20" y="886" width="20" height="6" />
            <rect x="72" y="896" width="28" height="8" />
            <rect x="296" y="894" width="32" height="10" />
            <rect x="346" y="890" width="38" height="14" />
            <rect x="354" y="884" width="20" height="6" />
          </g>
          <g fill="#55ad5a">
            <rect x="24" y="888" width="8" height="4" />
            <rect x="358" y="886" width="8" height="4" />
          </g>
          <rect x="116" y="918" width="168" height="26" fill="#2d7a72" />
          <rect x="146" y="925" width="56" height="4" fill="#8fd6b0" opacity="0.65" />
          <rect x="216" y="934" width="40" height="4" fill="#8fd6b0" opacity="0.55" />
        </svg>
      </div>
    </div>
  )
}

/** Draws a crisp Sky Climb PNG share card onto an offscreen canvas without revealing answers. */
function renderNoillirkShareCardDataUrl(opts: {
  edition: number | string
  date: string
  altitude: string
  zoneName: string
  sky: readonly [string, string]
  score: number
  topHits: number
  title: string
  rounds: readonly Pick<NoillirkRoundResult, 'band'>[]
}): string | null {
  if (typeof document === 'undefined') return null
  const W = 900
  const H = 1125
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Sky gradient background
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72)
  grad.addColorStop(0, opts.sky[0])
  grad.addColorStop(1, opts.sky[1])
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // Pixel stars & distant mountain silhouettes
  ctx.fillStyle = 'rgba(246, 240, 225, 0.7)'
  const stars: readonly [number, number, number][] = [
    [90, 96, 6],
    [260, 148, 5],
    [680, 108, 6],
    [790, 184, 5],
    [520, 82, 4],
  ]
  for (const [sx, sy, sz] of stars) {
    ctx.fillRect(sx, sy, sz, sz)
  }
  ctx.fillStyle = 'rgba(20, 44, 34, 0.35)'
  ctx.beginPath()
  ctx.moveTo(0, 620)
  ctx.lineTo(180, 510)
  ctx.lineTo(360, 590)
  ctx.lineTo(590, 470)
  ctx.lineTo(790, 565)
  ctx.lineTo(900, 515)
  ctx.lineTo(900, 740)
  ctx.lineTo(0, 740)
  ctx.closePath()
  ctx.fill()

  // Pixel krill with 3 balloons on right side of hero
  const px = 8
  const ox = 612
  const oy = 160
  const drawPixel = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(ox + x * px, oy + y * px, w * px, h * px)
  }
  drawPixel(4, 2, 4, 5, '#4dd0e1')
  drawPixel(3, 3, 6, 3, '#4dd0e1')
  drawPixel(11, 1, 4, 5, '#ff6f59')
  drawPixel(10, 2, 6, 3, '#ff6f59')
  drawPixel(18, 2, 4, 5, '#9c7bff')
  drawPixel(17, 3, 6, 3, '#9c7bff')
  drawPixel(6, 8, 1, 6, '#1c1a17')
  drawPixel(12, 7, 1, 8, '#1c1a17')
  drawPixel(18, 8, 1, 6, '#1c1a17')
  drawPixel(11, 16, 7, 3, '#ffbe2e')
  drawPixel(9, 17, 2, 3, '#ffa21f')
  drawPixel(18, 17, 2, 2, '#ffd863')
  drawPixel(17, 17, 1, 1, '#1c1a17')
  drawPixel(8, 20, 4, 2, '#ff7a2f')

  // Edition chip
  ctx.fillStyle = '#e2a414'
  ctx.beginPath()
  ctx.roundRect(64, 72, 290, 46, 10)
  ctx.fill()
  ctx.fillStyle = '#1c1a17'
  ctx.font = '800 22px system-ui, -apple-system, sans-serif'
  const editionLabel = typeof opts.edition === 'number' ? opts.edition.toLocaleString('en-US') : opts.edition
  ctx.fillText(`CROWDICT #${editionLabel}`, 86, 103)

  ctx.fillStyle = 'rgba(246, 240, 225, 0.88)'
  ctx.font = '700 22px system-ui, -apple-system, sans-serif'
  ctx.fillText(opts.date, 64, 158)

  // Altitude + zone
  ctx.fillStyle = '#f6f0e1'
  ctx.font = '700 28px system-ui, -apple-system, sans-serif'
  ctx.fillText('You climbed', 64, 250)

  ctx.fillStyle = '#ffd34d'
  ctx.font = '800 108px ui-monospace, Menlo, monospace'
  ctx.fillText(opts.altitude, 64, 356)

  ctx.fillStyle = '#f6f0e1'
  ctx.font = '800 38px system-ui, -apple-system, sans-serif'
  ctx.fillText(opts.zoneName, 64, 418)

  ctx.fillStyle = 'rgba(246, 240, 225, 0.92)'
  ctx.font = '600 26px system-ui, -apple-system, sans-serif'
  ctx.fillText(
    `${opts.score.toLocaleString('en-US')} points · ${opts.topHits} #1 ${opts.topHits === 1 ? 'answer' : 'answers'}`,
    64,
    466,
  )

  // Title badge
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)'
  ctx.strokeStyle = 'rgba(246, 240, 225, 0.7)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(64, 496, 280, 50, 12)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#f6f0e1'
  ctx.font = '800 22px system-ui, -apple-system, sans-serif'
  ctx.fillText(opts.title.toUpperCase(), 86, 529)

  // Warm cream bottom sheet
  ctx.fillStyle = '#f6f0e1'
  ctx.beginPath()
  ctx.roundRect(0, 620, W, H - 620, [36, 36, 0, 0])
  ctx.fill()

  ctx.fillStyle = '#5e5848'
  ctx.font = '800 22px system-ui, -apple-system, sans-serif'
  ctx.fillText('CLASSIC CROWD · 10 ROUNDS', 64, 700)

  // 10 colored band tiles (no answers)
  const tileGap = 12
  const tileW = (W - 128 - tileGap * 9) / 10
  for (let i = 0; i < 10; i++) {
    const r = opts.rounds[i]
    ctx.fillStyle = r && r.band !== null ? BAND_COLORS[r.band].hex : MISS_HEX
    ctx.beginPath()
    ctx.roundRect(64 + i * (tileW + tileGap), 736, tileW, 74, 12)
    ctx.fill()
  }

  // Band legend row
  const legendItems = [
    { label: '#1', color: BAND_COLORS[4].hex },
    { label: 'Runner-up', color: BAND_COLORS[3].hex },
    { label: 'Top 5', color: BAND_COLORS[2].hex },
    { label: 'Top 10', color: BAND_COLORS[1].hex },
    { label: 'Off board', color: BAND_COLORS[0].hex },
    { label: 'Miss', color: MISS_HEX },
  ]
  let lx = 64
  ctx.font = '700 20px system-ui, -apple-system, sans-serif'
  for (const item of legendItems) {
    ctx.fillStyle = item.color
    ctx.beginPath()
    ctx.roundRect(lx, 846, 18, 18, 5)
    ctx.fill()
    ctx.fillStyle = '#1c1a17'
    ctx.fillText(item.label, lx + 26, 862)
    lx += ctx.measureText(item.label).width + 48
  }

  // Footer link
  ctx.fillStyle = '#ebe2cc'
  ctx.beginPath()
  ctx.roundRect(64, 938, W - 128, 108, 22)
  ctx.fill()
  ctx.fillStyle = '#1c1a17'
  ctx.font = '800 28px system-ui, -apple-system, sans-serif'
  ctx.fillText('Play this edition', 96, 984)
  ctx.fillStyle = '#7a4f00'
  ctx.font = '700 24px ui-monospace, Menlo, monospace'
  ctx.fillText(`sfjc.dev/games/noillirk?d=${opts.date}`, 96, 1022)

  return canvas.toDataURL('image/png')
}

/** Renders the desktop right-side altitude progress rail with upcoming landmark callout. */
function AltitudeRuler({ points }: { points: number }) {
  const pct = Math.max(0, Math.min(100, (points / NOILLIRK_MAX_POINTS) * 100))
  const zoneIdx = noillirkZoneIndex(points)
  const nextMarker =
    NOILLIRK_CLIMB_ZONES.slice(zoneIdx)
      .flatMap((z) => z.markers)
      .find((m) => m.alt > noillirkAltitude(points)) ?? NOILLIRK_CLIMB_ZONES[9]?.markers[1]

  return (
    <aside className="nl-ruler" aria-label="Altitude ruler">
      <span className="nl-pixel text-[11px] text-[var(--ui-party)]">14 km</span>
      <div className="nl-ruler-track">
        <div className="nl-ruler-fill" style={{ height: `${pct.toFixed(1)}%` }} />
        <span className="nl-ruler-pin" style={{ bottom: `${pct.toFixed(1)}%` }} />
      </div>
      <span className="text-center text-[10px] leading-tight text-[var(--ui-mute)]">
        {nextMarker ? nextMarker.text.split('·')[0]?.trim() : '0m'}
      </span>
    </aside>
  )
}

const CLOCK_RADIUS = 18
const CLOCK_CIRCUMFERENCE = 2 * Math.PI * CLOCK_RADIUS

/** Renders Sky Climb's circular 30-second countdown clock inside the answer dock. */
function CircularTimer({
  active,
  seconds,
  fraction,
  warn,
}: {
  active: boolean
  seconds: number
  fraction: number
  warn: boolean
}) {
  const clamped = active ? Math.max(0, Math.min(1, fraction)) : 0
  const dashOffset = CLOCK_CIRCUMFERENCE * (1 - clamped)
  const clockClass = ['nl-clock', warn && 'is-warn', !active && 'is-done'].filter(Boolean).join(' ')
  return (
    <div
      className={clockClass}
      role="timer"
      aria-label={active ? `${seconds} seconds remaining` : 'Round complete'}
      data-testid="climb-timer"
    >
      <svg viewBox="0 0 44 44" className="nl-clock-ring" aria-hidden="true" focusable="false">
        <circle className="nl-clock-track" cx="22" cy="22" r={CLOCK_RADIUS} fill="none" />
        <circle
          className="nl-clock-arc"
          cx="22"
          cy="22"
          r={CLOCK_RADIUS}
          fill="none"
          transform="rotate(-90 22 22)"
          strokeDasharray={CLOCK_CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <span className="nl-clock-secs">{active ? seconds : NOILLIRK_ROUND_MS / 1000}</span>
    </div>
  )
}

/** Renders the native Noillirk Classic Daily game in Crowdict Sky Climb style. */
export default function NoillirkPlay({ puzzle, dailyDay }: { puzzle: NoillirkPuzzle; dailyDay: string }) {
  const initial = useMemo(() => loadSavedRun(dailyDay), [dailyDay])
  const [versionedPuzzle, setVersionedPuzzle] = useState<{
    day: string
    version: string
    puzzle: NoillirkPuzzle
  } | null>(null)
  const [versionRetry, setVersionRetry] = useState(0)
  const [versionLoadError, setVersionLoadError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>(() => initial?.phase ?? 'ready')
  const [roundIndex, setRoundIndex] = useState<number>(() => initial?.roundIndex ?? 0)
  const [answers, setAnswers] = useState<(string | null)[]>(
    () => initial?.answers ?? Array.from({ length: NOILLIRK_ROUNDS }, () => null),
  )
  const [reasons, setReasons] = useState<(RoundOutcomeReason | null)[]>(
    () => initial?.reasons ?? Array.from({ length: NOILLIRK_ROUNDS }, () => null),
  )
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msLeft, setMsLeft] = useState<number>(() =>
    (initial?.phase === 'playing' || initial?.phase === 'ready') && typeof initial.remainingMs === 'number'
      ? initial.remainingMs
      : NOILLIRK_ROUND_MS,
  )
  const [isRising, setIsRising] = useState(false)
  const [revealMsLeft, setRevealMsLeft] = useState<number>(NOILLIRK_REVEAL_MS)
  const [copiedMode, setCopiedMode] = useState<'share' | 'edition' | 'card' | null>(null)
  const [shareCardUrl, setShareCardUrl] = useState<string | null>(null)
  const [showAllRounds, setShowAllRounds] = useState(false)
  const [climbedRound, setClimbedRound] = useState(false)
  const [viewportFit, setViewportFit] = useState<{
    keyboardOpen: boolean
    stageH: number | null
    compact: boolean
    tight: boolean
  }>({ keyboardOpen: false, stageH: null, compact: false, tight: false })

  const inputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLFormElement>(null)
  const roundEndsAtRef = useRef<number>(0)
  const pausedRemainingRef = useRef<number | null>(null)
  const revealEndsAtRef = useRef<number>(0)
  const pausedRevealRemainingRef = useRef<number | null>(null)
  const roundDoneRef = useRef<boolean>(initial?.phase === 'reveal' || initial?.phase === 'done')
  const advancedRevealForRoundRef = useRef<number | null>(null)
  const answersRef = useRef<(string | null)[]>(answers)
  const reasonsRef = useRef<(RoundOutcomeReason | null)[]>(reasons)
  const savedScoreRef = useRef<boolean>(initial?.savedScore ?? false)
  const matcherVersion: NoillirkMatcherVersion =
    initial &&
    initial.matcherVersion !== 2 &&
    (initial.matcherVersion === 1 ||
      initial.phase === 'done' ||
      initial.roundIndex > 0 ||
      Boolean(initial.reasons?.some((r) => r !== null)) ||
      initial.answers.some((a) => a !== null))
      ? 1
      : NOILLIRK_MATCHER_VERSION
  const savedBoardVersion = initial?.boardVersion
  const needsVersionResolve = Boolean(savedBoardVersion && savedBoardVersion !== puzzle.boardVersion)
  const hasResolvedVersion =
    !needsVersionResolve ||
    (versionedPuzzle !== null &&
      versionedPuzzle.day === dailyDay &&
      versionedPuzzle.version === savedBoardVersion &&
      versionedPuzzle.puzzle.boardVersion === savedBoardVersion)

  const activePuzzle =
    savedBoardVersion &&
    versionedPuzzle &&
    versionedPuzzle.day === dailyDay &&
    versionedPuzzle.version === savedBoardVersion
      ? versionedPuzzle.puzzle
      : puzzle

  // Restores the exact historical boardVersion before enabling play, writing snapshots, or posting results.
  useEffect(() => {
    if (!savedBoardVersion || savedBoardVersion === puzzle.boardVersion) return
    let cancelled = false
    fetch(`/api/daily/noillirk?d=${encodeURIComponent(dailyDay)}&v=${encodeURIComponent(savedBoardVersion)}`)
      .then(async (res) => {
        const payload = (await res.json().catch(() => null)) as { puzzle?: NoillirkPuzzle; error?: string } | null
        if (!res.ok || !payload?.puzzle || payload.puzzle.boardVersion !== savedBoardVersion) {
          throw new Error(payload?.error || 'Could not load the original scoring board for this saved run.')
        }
        return payload.puzzle
      })
      .then((resolved) => {
        if (!cancelled) {
          setVersionedPuzzle({ day: dailyDay, version: savedBoardVersion, puzzle: resolved })
          setVersionLoadError(null)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setVersionLoadError(
            err instanceof Error && err.message
              ? err.message
              : 'Could not load the original scoring board for this saved run.',
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [dailyDay, savedBoardVersion, puzzle.boardVersion, versionRetry])

  const edition = useMemo(
    () => activePuzzle.editionId ?? noillirkEditionNumber(dailyDay),
    [activePuzzle.editionId, dailyDay],
  )
  const replay = useMemo(() => {
    if (!hasResolvedVersion) return null
    const res = replayNoillirk(activePuzzle, answers, matcherVersion)
    return typeof res === 'string' ? null : res
  }, [hasResolvedVersion, activePuzzle, answers, matcherVersion])

  const lastRound: RevealState | null = useMemo(() => {
    if (phase !== 'reveal' || !replay) return null
    const rr = replay.rounds[roundIndex]
    if (!rr) return null
    const reason: RoundOutcomeReason = reasons[roundIndex] ?? (rr.band !== null ? 'answer' : 'pass')
    const prevPoints = pointsBeforeRound(replay.rounds, roundIndex)
    const nextPoints = prevPoints + rr.points
    const gainMeters =
      rr.points > 0 ? Math.max(0, Math.round(noillirkAltitude(nextPoints) - noillirkAltitude(prevPoints))) : 0
    return { ...rr, reason, gainMeters }
  }, [phase, replay, roundIndex, reasons])

  const displayPoints = useMemo(() => {
    if (!replay) return 0
    if (phase === 'done') return replay.score
    if (phase === 'reveal') return pointsBeforeRound(replay.rounds, roundIndex + 1)
    if (phase === 'playing') return pointsBeforeRound(replay.rounds, roundIndex)
    return 0
  }, [phase, replay, roundIndex])

  const currentZone = useMemo(() => noillirkZone(displayPoints), [displayPoints])
  const currentAltMeters = useMemo(() => noillirkAltitude(displayPoints), [displayPoints])
  const currentAltText = useMemo(() => noillirkFormatAltitude(currentAltMeters), [currentAltMeters])

  const getRemainingRoundMs = useCallback(() => {
    return computeNoillirkRemainingMs({
      endsAtMs: roundEndsAtRef.current,
      pausedRemainingMs: pausedRemainingRef.current,
      initialRemainingMs: initial?.phase === 'playing' ? initial.remainingMs : undefined,
      nowMs: Date.now(),
    })
  }, [initial])

  const completeRound = useCallback(
    (rawGuess: string | null, reason: RoundOutcomeReason) => {
      if (!hasResolvedVersion) return
      if (roundDoneRef.current || isRoundCompleted(roundIndex, answersRef.current, reasonsRef.current)) return
      const prompt = activePuzzle.prompts[roundIndex]
      if (!prompt) return
      roundDoneRef.current = true
      roundEndsAtRef.current = 0
      pausedRemainingRef.current = null

      const roundResult = scoreNoillirkRound(prompt, roundIndex, rawGuess, matcherVersion)
      const nextAnswers = [...answersRef.current]
      nextAnswers[roundIndex] = roundResult.band !== null ? roundResult.typed : null
      answersRef.current = nextAnswers
      setAnswers(nextAnswers)

      const nextReasons = [...reasonsRef.current]
      nextReasons[roundIndex] = reason
      reasonsRef.current = nextReasons
      setReasons(nextReasons)

      setClimbedRound(roundResult.points > 0)

      const isLast = roundIndex >= NOILLIRK_ROUNDS - 1
      if (isLast) {
        const finalReplay = replayNoillirk(activePuzzle, nextAnswers, matcherVersion)
        if (typeof finalReplay !== 'string' && !savedScoreRef.current) {
          savedScoreRef.current = true
          logResult('noillirk', finalReplay.score, NOILLIRK_ROUNDS, dailyDay, {
            moves: {
              answers: nextAnswers,
              boardVersion: activePuzzle.boardVersion,
              ...(matcherVersion === 2 ? { matcherVersion: 2 } : {}),
            },
            sourceDate: activePuzzle.date,
            max: NOILLIRK_MAX_POINTS,
            solved: finalReplay.rounds.some((r) => r.band !== null),
          })
        }
      }

      persistRun(dailyDay, {
        answers: nextAnswers,
        reasons: nextReasons,
        matcherVersion,
        phase: 'reveal',
        roundIndex,
        remainingMs: 0,
        savedScore: isLast || savedScoreRef.current,
        boardVersion: activePuzzle.boardVersion,
      })

      advancedRevealForRoundRef.current = null
      revealEndsAtRef.current = 0
      pausedRevealRemainingRef.current = null
      setRevealMsLeft(NOILLIRK_REVEAL_MS)
      const shouldRise = roundResult.points > 0 && !prefersReducedMotion()
      setIsRising(shouldRise)
      inputRef.current?.blur()
      setError(null)
      setInput('')
      setPhase('reveal')
    },
    [hasResolvedVersion, dailyDay, activePuzzle, roundIndex, matcherVersion],
  )

  const startRound = useCallback(
    (idx: number, carryMs = NOILLIRK_ROUND_MS) => {
      if (!hasResolvedVersion) return
      if (isRoundCompleted(idx, answersRef.current, reasonsRef.current)) {
        roundDoneRef.current = true
        pausedRemainingRef.current = null
        advancedRevealForRoundRef.current = null
        revealEndsAtRef.current = 0
        pausedRevealRemainingRef.current = null
        setRevealMsLeft(NOILLIRK_REVEAL_MS)
        setIsRising(false)
        setRoundIndex(idx)
        setInput('')
        setError(null)
        setClimbedRound(false)
        persistRun(dailyDay, {
          answers: answersRef.current,
          reasons: reasonsRef.current,
          matcherVersion,
          phase: 'reveal',
          roundIndex: idx,
          remainingMs: 0,
          savedScore: savedScoreRef.current,
          boardVersion: activePuzzle.boardVersion,
        })
        setPhase('reveal')
        return
      }
      if (carryMs <= 0 && idx === roundIndex) {
        setMsLeft(0)
        completeRound(null, 'timeout')
        return
      }
      const clampedMs = Math.max(0, Math.min(NOILLIRK_ROUND_MS, carryMs))
      roundDoneRef.current = false
      advancedRevealForRoundRef.current = null
      setIsRising(false)
      setClimbedRound(false)
      setRoundIndex(idx)
      setInput('')
      setError(null)
      setMsLeft(clampedMs)
      roundEndsAtRef.current = Date.now() + clampedMs
      pausedRemainingRef.current = typeof document !== 'undefined' && document.hidden ? clampedMs : null
      persistRun(dailyDay, {
        answers: answersRef.current,
        reasons: reasonsRef.current,
        matcherVersion,
        phase: 'playing',
        roundIndex: idx,
        remainingMs: clampedMs,
        savedScore: savedScoreRef.current,
        boardVersion: activePuzzle.boardVersion,
      })
      setPhase('playing')
    },
    [hasResolvedVersion, dailyDay, activePuzzle.boardVersion, matcherVersion, roundIndex, completeRound],
  )

  const skipRise = useCallback(() => {
    setIsRising(false)
  }, [])

  const advanceRound = useCallback(() => {
    if (!hasResolvedVersion || phase !== 'reveal' || isRising) return
    if (advancedRevealForRoundRef.current === roundIndex) return
    advancedRevealForRoundRef.current = roundIndex
    if (roundIndex >= NOILLIRK_ROUNDS - 1) {
      persistRun(dailyDay, {
        answers: answersRef.current,
        reasons: reasonsRef.current,
        matcherVersion,
        phase: 'done',
        roundIndex: NOILLIRK_ROUNDS - 1,
        remainingMs: 0,
        savedScore: true,
        boardVersion: activePuzzle.boardVersion,
      })
      setPhase('done')
    } else {
      startRound(roundIndex + 1)
    }
  }, [hasResolvedVersion, phase, isRising, dailyDay, activePuzzle.boardVersion, matcherVersion, roundIndex, startRound])

  const pauseToLanding = useCallback(() => {
    if (!hasResolvedVersion) return
    if (phase === 'playing') {
      const remaining = getRemainingRoundMs()
      if (remaining <= 0) {
        setMsLeft(0)
        completeRound(null, 'timeout')
        return
      }
      roundEndsAtRef.current = 0
      pausedRemainingRef.current = remaining
      setMsLeft(remaining)
      persistRun(dailyDay, {
        answers: answersRef.current,
        reasons: reasonsRef.current,
        matcherVersion,
        phase: 'ready',
        roundIndex,
        remainingMs: remaining,
        savedScore: savedScoreRef.current,
        boardVersion: activePuzzle.boardVersion,
      })
    } else if (phase === 'reveal') {
      setIsRising(false)
      revealEndsAtRef.current = 0
      pausedRevealRemainingRef.current = null
      persistRun(dailyDay, {
        answers: answersRef.current,
        reasons: reasonsRef.current,
        matcherVersion,
        phase: 'ready',
        roundIndex,
        remainingMs: 0,
        savedScore: savedScoreRef.current,
        boardVersion: activePuzzle.boardVersion,
      })
    }
    setPhase('ready')
  }, [
    hasResolvedVersion,
    phase,
    dailyDay,
    roundIndex,
    activePuzzle.boardVersion,
    matcherVersion,
    getRemainingRoundMs,
    completeRound,
  ])

  // Countdown timer during active round, paused cleanly while the browser tab is hidden.
  useEffect(() => {
    if (!hasResolvedVersion || phase !== 'playing') return
    if (isRoundCompleted(roundIndex, answersRef.current, reasonsRef.current)) return
    if (roundEndsAtRef.current <= 0) {
      const initialRemaining =
        initial?.phase === 'playing' && typeof initial.remainingMs === 'number'
          ? initial.remainingMs
          : NOILLIRK_ROUND_MS
      roundEndsAtRef.current = Date.now() + initialRemaining
    }
    const saveSnapshot = (remaining: number) => {
      persistRun(dailyDay, {
        answers: answersRef.current,
        reasons: reasonsRef.current,
        matcherVersion,
        phase: 'playing',
        roundIndex,
        remainingMs: remaining,
        savedScore: savedScoreRef.current,
        boardVersion: activePuzzle.boardVersion,
      })
    }
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    const clearExpiry = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
        timeoutId = null
      }
    }
    const armExpiry = (remaining: number) => {
      clearExpiry()
      if (remaining <= 0) {
        setMsLeft(0)
        completeRound(null, 'timeout')
        return
      }
      timeoutId = setTimeout(() => {
        if (roundDoneRef.current || document.hidden || pausedRemainingRef.current !== null) return
        setMsLeft(0)
        completeRound(null, 'timeout')
      }, remaining)
    }
    const syncVisibility = () => {
      if (roundDoneRef.current || isRoundCompleted(roundIndex, answersRef.current, reasonsRef.current)) return
      if (pausedRemainingRef.current === null) {
        const remaining = Math.max(0, roundEndsAtRef.current - Date.now())
        if (remaining <= 0) {
          clearExpiry()
          setMsLeft(0)
          completeRound(null, 'timeout')
          return
        }
        if (document.hidden) {
          clearExpiry()
          pausedRemainingRef.current = remaining
          setMsLeft(remaining)
          saveSnapshot(remaining)
        } else {
          armExpiry(remaining)
        }
      } else if (!document.hidden) {
        const remaining = pausedRemainingRef.current
        pausedRemainingRef.current = null
        if (remaining <= 0) {
          setMsLeft(0)
          completeRound(null, 'timeout')
          return
        }
        roundEndsAtRef.current = Date.now() + remaining
        setMsLeft(remaining)
        armExpiry(remaining)
      } else if (pausedRemainingRef.current <= 0) {
        clearExpiry()
        pausedRemainingRef.current = null
        setMsLeft(0)
        completeRound(null, 'timeout')
      }
    }
    const onPageHide = () => {
      if (roundDoneRef.current || isRoundCompleted(roundIndex, answersRef.current, reasonsRef.current)) return
      const remaining = pausedRemainingRef.current ?? Math.max(0, roundEndsAtRef.current - Date.now())
      saveSnapshot(remaining)
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('beforeunload', onPageHide)
    const id = setInterval(() => {
      if (roundDoneRef.current) {
        clearInterval(id)
        clearExpiry()
        return
      }
      if (document.hidden || pausedRemainingRef.current !== null) return
      const remaining = Math.max(0, roundEndsAtRef.current - Date.now())
      setMsLeft(remaining)
      if (remaining <= 0) {
        clearInterval(id)
        clearExpiry()
        completeRound(null, 'timeout')
      }
    }, 100)
    return () => {
      clearInterval(id)
      clearExpiry()
      document.removeEventListener('visibilitychange', syncVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('beforeunload', onPageHide)
    }
  }, [
    hasResolvedVersion,
    phase,
    dailyDay,
    roundIndex,
    activePuzzle.boardVersion,
    matcherVersion,
    initial,
    completeRound,
  ])

  // Short ascent window before opening the reveal card; tappable to skip straight to reveal.
  useEffect(() => {
    if (!hasResolvedVersion || phase !== 'reveal' || !isRising) return
    const id = setTimeout(() => setIsRising(false), NOILLIRK_RISE_MS)
    return () => clearTimeout(id)
  }, [hasResolvedVersion, phase, isRising])

  // Auto-advance countdown during reveal, paused while hidden and guarded against advancing more than once per round.
  useEffect(() => {
    if (!hasResolvedVersion || phase !== 'reveal' || isRising) return
    if (revealEndsAtRef.current <= 0) {
      revealEndsAtRef.current = Date.now() + NOILLIRK_REVEAL_MS
      pausedRevealRemainingRef.current = typeof document !== 'undefined' && document.hidden ? NOILLIRK_REVEAL_MS : null
    }
    const syncVisibility = () => {
      if (document.hidden) {
        if (pausedRevealRemainingRef.current === null) {
          const remaining = Math.max(0, revealEndsAtRef.current - Date.now())
          pausedRevealRemainingRef.current = remaining
          setRevealMsLeft(remaining)
        }
      } else if (pausedRevealRemainingRef.current !== null) {
        const remaining = pausedRevealRemainingRef.current
        pausedRevealRemainingRef.current = null
        revealEndsAtRef.current = Date.now() + remaining
        setRevealMsLeft(remaining)
      }
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    const id = setInterval(() => {
      if (document.hidden || pausedRevealRemainingRef.current !== null) return
      const remaining = Math.max(0, revealEndsAtRef.current - Date.now())
      setRevealMsLeft(remaining)
      if (remaining <= 0) {
        clearInterval(id)
        advanceRound()
      }
    }, 100)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [hasResolvedVersion, phase, isRising, roundIndex, advanceRound])

  // Keeps the sky canvas, prompt, and bottom answer dock fitted inside the visible viewport on short/mobile screens.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const vv = window.visualViewport
    let raf = 0
    const syncViewport = () => {
      const vvHeight = vv?.height ?? window.innerHeight
      const vvOffsetTop = vv?.offsetTop ?? 0
      const keyboardOpen = window.innerHeight - vvHeight > 80
      const rectTop = canvasRef.current?.getBoundingClientRect().top
      const topOffset = rectTop !== undefined ? Math.max(0, rectTop - vvOffsetTop) : 148
      const bottomPad = vvHeight < 420 ? 6 : 14
      const available = Math.max(120, Math.min(760, Math.floor(vvHeight - topOffset - bottomPad)))
      const compact = keyboardOpen || available < 480
      const tight = available < 280
      if (canvasRef.current) {
        canvasRef.current.style.setProperty('--nl-stage-h', `${available}px`)
      }
      setViewportFit((prev) =>
        prev.keyboardOpen === keyboardOpen &&
        prev.stageH === available &&
        prev.compact === compact &&
        prev.tight === tight
          ? prev
          : { keyboardOpen, stageH: available, compact, tight },
      )
    }
    raf = requestAnimationFrame(syncViewport)
    window.addEventListener('resize', syncViewport)
    vv?.addEventListener('resize', syncViewport)
    vv?.addEventListener('scroll', syncViewport)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', syncViewport)
      vv?.removeEventListener('resize', syncViewport)
      vv?.removeEventListener('scroll', syncViewport)
    }
  }, [hasResolvedVersion, phase, roundIndex])

  // Scrolls the bottom answer dock into view after the resized stage height commits to the DOM.
  useEffect(() => {
    if (viewportFit.keyboardOpen || viewportFit.tight) {
      dockRef.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [viewportFit.keyboardOpen, viewportFit.tight, viewportFit.stageH, phase, roundIndex])

  // Focuses the answer input whenever a round starts playing.
  useEffect(() => {
    if (hasResolvedVersion && phase === 'playing') {
      inputRef.current?.focus({ preventScroll: true })
    }
  }, [hasResolvedVersion, phase, roundIndex])

  // Supports Enter shortcut to start/resume, skip the rise into reveal, or advance; Escape closes the share card.
  useEffect(() => {
    if (!hasResolvedVersion) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && shareCardUrl) {
        e.preventDefault()
        setShareCardUrl(null)
        return
      }
      if (phase === 'reveal' && isRising && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          skipRise()
        }
        return
      }
      if (e.key !== 'Enter' || e.repeat) return
      const target = e.target
      if (
        target instanceof HTMLElement &&
        !target.closest('.nl-answer-dock') &&
        target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
      ) {
        return
      }
      if (phase === 'ready') {
        e.preventDefault()
        startRound(roundIndex, msLeft)
      } else if (phase === 'reveal') {
        e.preventDefault()
        advanceRound()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hasResolvedVersion, phase, isRising, shareCardUrl, roundIndex, msLeft, startRound, skipRise, advanceRound])

  const currentPrompt = activePuzzle.prompts[roundIndex]
  const editionCoverage = useMemo(() => noillirkEditionCoverage(activePuzzle.prompts), [activePuzzle.prompts])
  const promptCoverage = currentPrompt ? noillirkPromptCoverage(currentPrompt) : null

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!hasResolvedVersion || phase !== 'playing' || !currentPrompt || roundDoneRef.current) return
    const outcome = resolveNoillirkRoundAction({
      action: 'submit',
      remainingMs: getRemainingRoundMs(),
      prompt: currentPrompt,
      rawGuess: input,
      matcherVersion,
    })
    if (outcome.kind === 'complete') {
      if (outcome.reason === 'timeout') setMsLeft(0)
      completeRound(outcome.guess, outcome.reason)
      return
    }
    if (outcome.kind === 'invalid') {
      setError(`Enter 1-${NOILLIRK_MAX_ANSWER_LENGTH} characters (no links, phone numbers, or @handles).`)
      inputRef.current?.focus()
      return
    }
    setError(
      !outcome.verified
        ? formatNoillirkUnverifiedGuessError(outcome.guess, outcome.knownCount, promptCoverage)
        : `"${outcome.guess}" isn't on the confirmed accepted list — try another answer.`,
    )
    inputRef.current?.focus()
    inputRef.current?.select()
  }

  function handlePass() {
    if (!hasResolvedVersion || phase !== 'playing' || !currentPrompt || roundDoneRef.current) return
    const outcome = resolveNoillirkRoundAction({
      action: 'pass',
      remainingMs: getRemainingRoundMs(),
      prompt: currentPrompt,
      rawGuess: '',
      matcherVersion,
    })
    if (outcome.kind === 'complete') {
      if (outcome.reason === 'timeout') setMsLeft(0)
      completeRound(outcome.guess, outcome.reason)
    }
  }

  async function handleCopyShare(mode: 'share' | 'edition' = 'share') {
    if (!replay) return
    const editionDate = activePuzzle.date || dailyDay
    const shareText = noillirkShareText({ editionId: edition, date: editionDate }, replay)
    const text =
      mode === 'edition'
        ? `Play Crowdict #${edition.toLocaleString('en-US')} (${editionDate}):\n${shareText}`
        : shareText
    try {
      await navigator.clipboard.writeText(text)
      setCopiedMode(mode)
      setTimeout(() => setCopiedMode((prev) => (prev === mode ? null : prev)), 2000)
    } catch {
      // Clipboard unavailable
    }
  }

  function handleOpenShareCard() {
    if (!replay) return
    const editionDate = activePuzzle.date || dailyDay
    const url = renderNoillirkShareCardDataUrl({
      edition,
      date: editionDate,
      altitude: currentAltText,
      zoneName: currentZone.name,
      sky: currentZone.sky,
      score: replay.score,
      topHits: replay.bands[4],
      title: noillirkTitle(replay.rounds),
      rounds: replay.rounds,
    })
    if (url) setShareCardUrl(url)
  }

  async function handleCopyCardImage() {
    if (!shareCardUrl) return
    try {
      const res = await fetch(shareCardUrl)
      const blob = await res.blob()
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        setCopiedMode('card')
        setTimeout(() => setCopiedMode((prev) => (prev === 'card' ? null : prev)), 2000)
        return
      }
    } catch {
      // Fallback to text share when image clipboard write is unsupported
    }
    await handleCopyShare('share')
  }

  const currentCategory = formatCategoryLabel(currentPrompt?.category)
  const currentWeight = NOILLIRK_WEIGHTS[roundIndex] ?? 1
  const secondsLeft = Math.ceil(msLeft / 1000)
  const revealSecondsLeft = Math.max(1, Math.ceil(revealMsLeft / 1000))
  const timerFraction = Math.max(0, Math.min(1, msLeft / NOILLIRK_ROUND_MS))
  const isTimerWarn = secondsLeft <= 10
  const roundClimbed = climbedRound || (lastRound?.points ?? 0) > 0
  const showCorrection = Boolean(
    lastRound?.canonical &&
    lastRound.typed &&
    lastRound.canonical.toLowerCase() !== lastRound.typed.trim().toLowerCase(),
  )
  const topAnswers: NoillirkTopAnswer[] = useMemo(
    () => (currentPrompt ? noillirkTopAnswers(currentPrompt, 3) : []),
    [currentPrompt],
  )
  const roundCompleted = isRoundCompleted(roundIndex, answers, reasons)
  const hasSavedProgress = useMemo(
    () =>
      roundIndex > 0 ||
      msLeft < NOILLIRK_ROUND_MS ||
      reasons.some((r) => r !== null) ||
      answers.some((a) => a !== null),
    [roundIndex, msLeft, reasons, answers],
  )
  const maxBarShare = useMemo(() => {
    const shares = topAnswers.map((t) => t.sharePct ?? 0)
    return Math.max(...shares, 1)
  }, [topAnswers])

  const skyVars = {
    '--sky-top': currentZone.sky[0],
    '--sky-low': currentZone.sky[1],
    ...(viewportFit.stageH !== null ? { '--nl-stage-h': `${viewportFit.stageH}px` } : {}),
  } as React.CSSProperties

  const topHitsCount = replay ? replay.bands[4] : 0
  const boardHitsCount = replay ? replay.bands[0] + replay.bands[1] + replay.bands[2] + replay.bands[3] : 0
  const missCount = replay ? NOILLIRK_ROUNDS - topHitsCount - boardHitsCount : 0

  if (!hasResolvedVersion) {
    return (
      <div className="mx-auto max-w-2xl" data-testid="noillirk-version-gate">
        <div className="nl-stage-shell">
          <div className="nl-hero-backdrop" style={{ background: 'linear-gradient(180deg, #1b4d2b, #5da863)' }}>
            <SkyClimbBackdrop points={0} />
            <div className="relative z-10 flex items-end justify-between gap-4">
              <div className="space-y-2.5">
                <span className="nl-hero-chip">Daily #{edition.toLocaleString('en-US')}</span>
                <h1 className="nl-pixel text-4xl font-bold tracking-tight sm:text-5xl">Crowdict</h1>
                <p className="max-w-xs text-sm font-medium text-[#f6f0e1]/90">Classic Crowd · {dailyDay}</p>
              </div>
              <PixelKrill />
            </div>
          </div>

          <div className="nl-sheet space-y-4">
            {versionLoadError ? (
              <>
                <p role="alert" className="text-sm font-semibold text-[var(--ui-text)]">
                  {versionLoadError}
                </p>
                <p className="text-xs text-[var(--ui-mute)]">
                  This saved climb stays locked to its original scoring board so your answers are not re-scored on a
                  newer list.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setVersionLoadError(null)
                    setVersionRetry((n) => n + 1)
                  }}
                  className="nl-solo-btn"
                >
                  Retry
                </button>
              </>
            ) : (
              <p role="status" className="text-sm font-semibold text-[var(--ui-text)]">
                Restoring your original scoring board…
              </p>
            )}
          </div>
        </div>
      </div>
    )
  }

  const hidePlayingKrill = phase === 'playing' && viewportFit.stageH !== null && viewportFit.stageH < 200

  return (
    <div
      className="mx-auto max-w-2xl"
      data-altitude={currentAltText}
      data-points={displayPoints}
      data-zone={currentZone.id}
    >
      {/* Ready / landing screen */}
      {phase === 'ready' && (
        <div className="nl-stage-shell">
          <div className="nl-hero-backdrop" style={{ background: 'linear-gradient(180deg, #1b4d2b, #5da863)' }}>
            <SkyClimbBackdrop points={0} />
            <div className="relative z-10 flex items-end justify-between gap-4">
              <div className="space-y-1.5">
                <span className="nl-hero-chip">Daily #{edition.toLocaleString('en-US')}</span>
                <h1 className="nl-serif text-4xl font-bold tracking-tight sm:text-5xl">Crowdict</h1>
                <p className="max-w-xs text-sm font-semibold text-[#f6f0e1]/95">Classic Crowd · {dailyDay}</p>
              </div>
              <PixelKrill />
            </div>
          </div>

          <div className="nl-sheet space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--ui-mute)]">
              <span>10 prompts · 30s clock · 1×–4× weight</span>
              <span className="nl-pixel text-xs font-bold text-[var(--ui-solo-text)] uppercase">Peak · 14.0 km</span>
            </div>

            <button type="button" onClick={() => startRound(roundIndex, msLeft)} className="nl-solo-btn">
              <span>
                {hasSavedProgress
                  ? !roundCompleted && msLeft < NOILLIRK_ROUND_MS
                    ? `Resume Climb · Round ${roundIndex + 1}/${NOILLIRK_ROUNDS} · ${Math.ceil(msLeft / 1000)}s left`
                    : `Resume Climb · Round ${roundIndex + 1}/${NOILLIRK_ROUNDS}`
                  : 'Play Solo · Start Climb'}
              </span>
              <span aria-hidden="true">→</span>
            </button>

            <p className="text-sm leading-snug text-[var(--ui-text)]">
              Guess what most people say. Better answers lift you higher; passes and misses stay level.
            </p>

            <details className="nl-scoring-details" data-testid="scoring-disclosure">
              <summary className="nl-scoring-summary">
                <span className="min-w-0 flex-1" data-testid="coverage-summary">
                  Scoring &amp; coverage · {formatNoillirkCoverageSummary(editionCoverage)}
                </span>
                <span className="nl-scoring-toggle shrink-0">Bands &amp; limits ▾</span>
              </summary>

              <div className="space-y-3 pt-2.5">
                {!editionCoverage.complete && (
                  <p
                    className="text-xs leading-relaxed text-[var(--ui-mute)]"
                    data-testid="coverage-notice"
                    data-top10={editionCoverage.hasTop10 ? 'true' : 'false'}
                    data-top5-status={editionCoverage.top5Status}
                    data-top10-status={editionCoverage.top10Status}
                  >
                    {formatNoillirkEditionCoverageNotice(editionCoverage)}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5" aria-label="Scoring bands">
                  {NOILLIRK_BANDS.map((b) => {
                    const bandCov = noillirkEditionBandStatus(b.id, editionCoverage)
                    const pillStyle =
                      bandCov.status === 'verified'
                        ? { backgroundColor: BAND_COLORS[b.id].bg, color: BAND_COLORS[b.id].text }
                        : bandCov.status === 'partial'
                          ? {
                              backgroundColor: 'var(--ui-surface)',
                              color: 'var(--ui-text)',
                              border: `1.5px dashed ${BAND_COLORS[b.id].hex}`,
                            }
                          : {
                              backgroundColor: 'var(--ui-surface)',
                              color: 'var(--ui-mute)',
                              border: '1.5px dashed var(--ui-edge)',
                            }
                    return (
                      <span
                        key={b.id}
                        data-testid={`band-pill-${b.id}`}
                        data-band-coverage={bandCov.status}
                        className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold"
                        style={pillStyle}
                      >
                        {b.name} · {b.points}
                        {bandCov.suffix ? ` (${bandCov.suffix})` : ''}
                      </span>
                    )
                  })}
                </div>
              </div>
            </details>
          </div>
        </div>
      )}

      {/* Active playing & reveal stage */}
      {(phase === 'playing' || phase === 'reveal') && currentPrompt && (
        <div className="nl-stage-shell">
          <div
            ref={canvasRef}
            className="nl-sky-canvas"
            style={skyVars}
            data-phase={phase}
            data-keyboard={viewportFit.keyboardOpen ? 'open' : undefined}
            data-compact={viewportFit.compact ? 'true' : undefined}
            data-tight={viewportFit.tight ? 'true' : undefined}
            data-rising={phase === 'reveal' && isRising ? 'true' : undefined}
          >
            <SkyClimbBackdrop points={displayPoints} />

            {/* Top HUD */}
            <header className="nl-hud">
              <button
                type="button"
                onClick={pauseToLanding}
                className="nl-hud-pill nl-hud-back shrink-0 cursor-pointer border-0"
                title="Pause to overview"
                aria-label="Pause to overview"
              >
                <span aria-hidden="true">←</span>
              </button>

              <div className="nl-squares" aria-label="Round progress">
                {Array.from({ length: NOILLIRK_ROUNDS }, (_, i) => {
                  const r = replay?.rounds[i]
                  const played = i < roundIndex || (i === roundIndex && phase === 'reveal')
                  const isCurrent = phase === 'playing' && i === roundIndex
                  return (
                    <span
                      key={i}
                      title={`Round ${i + 1} (${NOILLIRK_WEIGHTS[i]}x)`}
                      className="nl-square"
                      data-band={squareBand(played, r)}
                      aria-current={isCurrent ? 'step' : undefined}
                    />
                  )
                })}
              </div>

              <div className="nl-hud-pill shrink-0">
                <span className="nl-hud-alt" data-testid="climb-altitude">
                  {currentAltText}
                </span>
              </div>
            </header>

            <div className="nl-sky-body">
              {/* Compact question card */}
              <section className="nl-prompt-card" aria-label="Prompt">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  {currentCategory && (
                    <span className="nl-prompt-category" data-testid="prompt-category">
                      {currentCategory}
                    </span>
                  )}
                  <span className="nl-prompt-kicker">
                    Question {roundIndex + 1} of {NOILLIRK_ROUNDS} · {currentWeight}×
                  </span>
                </div>
                <h2 className="nl-prompt-text">{currentPrompt.text}</h2>
                <p className="nl-prompt-hint">The more people say it, the higher you go.</p>
              </section>

              {/* Sky stage with visible krill ascent, optional desktop ruler, stage-tap rise skip, and reveal card */}
              <div
                className={[
                  'nl-sky-stage',
                  phase === 'reveal' && !isRising && 'is-reveal',
                  phase === 'reveal' && isRising && 'is-rising',
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-testid="sky-stage"
                onClick={() => {
                  if (phase === 'reveal' && isRising) skipRise()
                }}
              >
                <AltitudeRuler points={displayPoints} />

                {((phase === 'playing' && !hidePlayingKrill) || (phase === 'reveal' && isRising)) && (
                  <div
                    className="nl-krill-stage"
                    data-climbed={phase === 'reveal' && roundClimbed ? 'true' : undefined}
                  >
                    <PixelKrill
                      climbed={phase === 'reveal' && roundClimbed}
                      refused={phase === 'playing' && Boolean(error)}
                    />
                    {phase === 'reveal' && isRising && lastRound && (
                      <>
                        <span className="nl-ascent-pill" data-testid="climb-ascent">
                          {lastRound.gainMeters > 0
                            ? `Climbed +${noillirkFormatAltitude(lastRound.gainMeters)} · ${currentAltText}`
                            : `Held at ${currentAltText}`}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            skipRise()
                          }}
                          className="nl-skip-cue"
                          data-testid="skip-rise-cue"
                          aria-label="Skip climb rise"
                        >
                          Tap stage to continue
                        </button>
                      </>
                    )}
                  </div>
                )}

                {phase === 'reveal' && !isRising && lastRound && (
                  <section
                    key={`reveal-${roundIndex}`}
                    className="nl-reveal-card"
                    data-tier={lastRound.band === 4 ? 'top' : lastRound.band !== null ? 'board' : 'miss'}
                    aria-label="Round result"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="nl-pixel text-base font-bold tracking-wide">{revealHeading(lastRound)}</h3>
                      <span className="nl-pixel text-xl font-bold tabular-nums" data-testid="reveal-gain">
                        {lastRound.gainMeters > 0 ? `+${noillirkFormatAltitude(lastRound.gainMeters)}` : '+0m'}
                      </span>
                    </div>

                    <ol className="nl-bandbar" aria-label="Score band">
                      {NOILLIRK_BANDS.map((b) => (
                        <li
                          key={b.id}
                          className={lastRound.band === b.id ? 'is-on' : undefined}
                          style={{ backgroundColor: BAND_COLORS[b.id].hex }}
                          title={`${b.name} (${b.points} pts)`}
                        />
                      ))}
                    </ol>

                    <div className="min-w-0">
                      <div className="nl-reveal-answer truncate">
                        {lastRound.canonical ?? (lastRound.reason === 'timeout' ? "Time's up" : 'Passed')}
                      </div>
                      {showCorrection && lastRound.canonical && (
                        <p className="nl-reveal-read" data-testid="reveal-correction">
                          We read <strong>{lastRound.typed}</strong> as <strong>{lastRound.canonical}</strong>.
                        </p>
                      )}
                      <div className="mt-0.5 text-xs font-semibold opacity-85">
                        {lastRound.band !== null
                          ? `+${lastRound.points} pts (${lastRound.base} × ${lastRound.weight}×) · Now at ${currentAltText}`
                          : `0 pts · Stayed at ${currentAltText}`}
                      </div>
                    </div>

                    {topAnswers.length > 0 && (
                      <div className="space-y-1">
                        <div className="nl-board-est" data-testid="board-estimate">
                          Top crowd answers · prepared estimate
                        </div>
                        <ol className="nl-bars" aria-label="Top crowd answers">
                          {topAnswers.map((item, idx) => {
                            const isYou = lastRound.canonical === item.canonical
                            const widthPct =
                              item.sharePct !== undefined
                                ? Math.max(12, Math.round((item.sharePct / maxBarShare) * 100))
                                : Math.max(18, 100 - idx * 18)
                            return (
                              <li key={item.canonical} className="nl-bar" data-you={isYou ? 'true' : undefined}>
                                <span className="w-4 tabular-nums opacity-80">{idx + 1}</span>
                                <div className="nl-bar-track">
                                  <span style={{ width: `${widthPct}%` }} />
                                </div>
                                <span className="nl-bar-name">
                                  {item.canonical}
                                  {isYou ? ' ←' : ''}
                                </span>
                              </li>
                            )
                          })}
                        </ol>
                      </div>
                    )}

                    <div className="nl-reveal-footer">
                      <div className="min-w-0">
                        {roundClimbed && <div className="nl-reveal-zone truncate">{currentZone.name}</div>}
                        <div className="nl-reveal-countdown" data-testid="reveal-countdown">
                          {roundIndex >= NOILLIRK_ROUNDS - 1
                            ? `See results in ${revealSecondsLeft}...`
                            : `Next question in ${revealSecondsLeft}...`}
                        </div>
                      </div>
                      <button type="button" onClick={advanceRound} className="nl-reveal-next">
                        <span>{roundIndex >= NOILLIRK_ROUNDS - 1 ? 'See results' : 'Next'}</span>
                        <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </section>
                )}
              </div>

              {phase === 'playing' && error && (
                <p
                  role="alert"
                  className="nl-refused"
                  data-coverage={promptCoverage?.complete ? 'confirmed' : 'partial'}
                  data-top10={promptCoverage?.hasTop10 ? 'true' : 'false'}
                  data-top5-status={promptCoverage?.top5Status}
                  data-top10-status={promptCoverage?.top10Status}
                >
                  {error}
                </p>
              )}
            </div>

            {/* Answer dock stays anchored at the bottom during both question and reveal */}
            <form ref={dockRef} onSubmit={handleSubmit} className="nl-answer-dock" data-phase={phase}>
              <div className="nl-dock-row">
                <button type="button" onClick={handlePass} disabled={phase !== 'playing'} className="nl-pass-btn">
                  Pass
                </button>

                <CircularTimer
                  active={phase === 'playing'}
                  seconds={secondsLeft}
                  fraction={timerFraction}
                  warn={phase === 'playing' && isTimerWarn}
                />

                <div className="nl-field">
                  <input
                    ref={inputRef}
                    type="text"
                    name="answer"
                    value={input}
                    disabled={phase !== 'playing'}
                    maxLength={NOILLIRK_MAX_ANSWER_LENGTH}
                    onFocus={() => {
                      requestAnimationFrame(() => dockRef.current?.scrollIntoView({ block: 'nearest' }))
                    }}
                    onChange={(e) => {
                      setInput(e.target.value)
                      if (error) setError(null)
                    }}
                    placeholder="What would most people say?"
                    enterKeyHint="go"
                    autoCapitalize="off"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>

                <button type="submit" disabled={phase !== 'playing'} className="nl-go-btn" aria-label="Submit answer">
                  →
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Compact Sky Climb result sheet */}
      {phase === 'done' && replay && (
        <div className="nl-stage-shell">
          <div className="nl-hero-backdrop nl-end-hero" style={skyVars}>
            <div
              className="absolute inset-0"
              style={{ background: `linear-gradient(180deg, ${currentZone.sky[0]}, ${currentZone.sky[1]})` }}
            />
            <SkyClimbBackdrop points={replay.score} />
            <div className="relative z-10 flex items-end justify-between gap-4">
              <div className="space-y-1.5">
                <span className="nl-hero-chip">Daily #{edition.toLocaleString('en-US')} · Run Complete</span>
                <p className="pt-2 text-sm font-bold text-[#f6f0e1]">You climbed</p>
                <div className="nl-end-alt" data-testid="climb-final-altitude">
                  {currentAltText}
                </div>
                <p className="text-lg font-extrabold text-[#f6f0e1]">{currentZone.name}</p>
                <p className="text-sm font-medium text-[#f6f0e1]/90">
                  {replay.score.toLocaleString('en-US')} points · {topHitsCount} #1{' '}
                  {topHitsCount === 1 ? 'answer' : 'answers'}
                </p>
                <span className="nl-end-title-pill">
                  <span aria-hidden="true">✦</span>
                  <span>{noillirkTitle(replay.rounds)}</span>
                </span>
              </div>
              <PixelKrill />
            </div>
          </div>

          <div className="nl-sheet space-y-4">
            <button
              type="button"
              onClick={() => setShowAllRounds((prev) => !prev)}
              className="w-full cursor-pointer rounded-2xl border-0 bg-[var(--ui-surface)] p-3.5 text-left"
              aria-expanded={showAllRounds}
            >
              <div className="nl-end-strip" aria-label="Round summary dots">
                {replay.rounds.map((r, idx) => (
                  <span
                    key={idx}
                    data-band={r.band === null ? 'miss' : String(r.band)}
                    style={{
                      backgroundColor: r.band === null ? MISS_HEX : BAND_COLORS[r.band].hex,
                    }}
                  />
                ))}
              </div>
              <div className="mt-2.5 flex items-center justify-between text-sm font-bold text-[var(--ui-text)]">
                <span>
                  {topHitsCount} top {topHitsCount === 1 ? 'answer' : 'answers'} · {missCount}{' '}
                  {missCount === 1 ? 'miss' : 'misses'}
                </span>
                <span className="text-xs font-extrabold text-[var(--ui-mute)]">
                  {showAllRounds ? 'Hide answers ▲' : 'See all answers ›'}
                </span>
              </div>
            </button>

            <div className="nl-end-share-row">
              <button type="button" data-hotkey="s" onClick={() => handleCopyShare('share')} className="nl-share-btn">
                {copiedMode === 'share' ? 'Copied!' : 'Share'}
              </button>
              <button type="button" onClick={handleOpenShareCard} className="nl-card-btn">
                Share card
              </button>
              <button type="button" onClick={() => handleCopyShare('edition')} className="nl-challenge-btn">
                {copiedMode === 'edition' ? 'Edition copied!' : 'Share dated edition'}
              </button>
            </div>
            <div className="text-center text-xs font-semibold text-[var(--ui-mute)]">
              <SavedNote />
            </div>

            {showAllRounds && (
              <div className="space-y-2.5 pt-1" data-testid="recap-list">
                <p className="text-[11px] font-extrabold tracking-wide text-[var(--ui-mute)] uppercase">
                  Your run &amp; captured top answers (est.)
                </p>
                <ol className="space-y-2.5" aria-label="Round recap">
                  {replay.rounds.map((r, idx) => {
                    const prompt = activePuzzle.prompts[idx]
                    const weight = NOILLIRK_WEIGHTS[idx] ?? 1
                    const roundTop = prompt ? noillirkTopAnswers(prompt, 5) : []
                    const bandMeta = r.band !== null ? NOILLIRK_BANDS[r.band] : null
                    const bandStyle = r.band !== null ? BAND_COLORS[r.band] : null
                    const reasonLabel =
                      reasons[idx] === 'timeout' ? "Time's up" : reasons[idx] === 'pass' ? 'Passed' : 'Miss'
                    return (
                      <li
                        key={r.promptId}
                        className="nl-recap-row px-3.5 py-3 text-sm"
                        data-testid={`recap-row-${idx}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold tracking-wider text-[var(--ui-mute)] uppercase">
                            Q{idx + 1}
                            {weight > 1 ? ` · ${weight}×` : ''}
                          </span>
                          <span className="nl-pixel text-base font-bold text-[var(--ui-solo-text)] tabular-nums">
                            +{r.points}
                          </span>
                        </div>
                        <div className="mt-0.5 text-sm leading-snug font-bold text-[var(--ui-text)]">
                          {prompt?.text ?? r.promptId}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {bandMeta && bandStyle ? (
                            <span
                              className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                              style={{ backgroundColor: bandStyle.hex, color: bandStyle.text }}
                            >
                              {bandMeta.name}
                            </span>
                          ) : (
                            <span
                              className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                              style={{ backgroundColor: MISS_HEX, color: '#f6f0e1' }}
                            >
                              {reasonLabel}
                            </span>
                          )}
                          <span className="min-w-0 text-sm font-bold break-words text-[var(--ui-text)]">
                            {r.canonical
                              ? r.canonical.toLowerCase() === r.typed.toLowerCase()
                                ? r.canonical
                                : `${r.canonical} (${r.typed})`
                              : '—'}
                          </span>
                        </div>
                        {roundTop.length > 0 && (
                          <p className="nl-recap-board" data-testid={`recap-board-${idx}`}>
                            <span>Top answers (est.): </span>
                            {roundTop.map((item, topIdx) => {
                              const isYou = r.canonical === item.canonical
                              return (
                                <span key={item.canonical}>
                                  {topIdx > 0 ? ', ' : ''}
                                  <strong className={isYou ? 'nl-recap-hit' : 'font-semibold text-[var(--ui-text)]'}>
                                    {item.canonical}
                                  </strong>
                                </span>
                              )
                            })}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {shareCardUrl && (
        <div
          className="nl-card-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Share card"
          data-testid="share-card-dialog"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShareCardUrl(null)
          }}
        >
          <div className="nl-card-dialog">
            <div className="flex items-center justify-between gap-3">
              <h3 className="nl-pixel text-lg font-bold text-[var(--ui-text)]">Crowdict Share Card</h3>
              <button
                type="button"
                onClick={() => setShareCardUrl(null)}
                className="nl-card-close"
                aria-label="Close share card"
              >
                ✕
              </button>
            </div>
            <Image
              src={shareCardUrl}
              alt={`Crowdict #${edition.toLocaleString('en-US')} share card`}
              width={900}
              height={1125}
              unoptimized
              className="nl-card-img"
            />
            <div className="nl-card-actions">
              <a href={shareCardUrl} download={`crowdict-${edition}.png`} className="nl-share-btn no-underline">
                Download card
              </a>
              <button type="button" onClick={handleCopyCardImage} className="nl-challenge-btn">
                {copiedMode === 'card' ? 'Copied image!' : 'Copy image'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
