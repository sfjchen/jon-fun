'use client'
/**
 * Native Classic Daily (Crowdict / Noillirk) Sky Climb player with 10 timed rounds,
 * 5-band rarity scoring, original pixel krill-and-balloon artwork, run resume, and automatic score sync.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import { logResult } from '@/lib/results'
import {
  NOILLIRK_BANDS,
  NOILLIRK_CLIMB_ZONES,
  NOILLIRK_MATCHER_VERSION,
  NOILLIRK_MAX_ANSWER_LENGTH,
  NOILLIRK_MAX_POINTS,
  NOILLIRK_MISS_CIRCLE,
  NOILLIRK_REVEAL_MS,
  NOILLIRK_ROUNDS,
  NOILLIRK_ROUND_MS,
  NOILLIRK_WEIGHTS,
  cleanNoillirkText,
  isValidNoillirkGuess,
  matchNoillirkAnswer,
  noillirkAltitude,
  noillirkClimbScreen,
  noillirkEditionNumber,
  noillirkFormatAltitude,
  noillirkRunKey,
  noillirkShareText,
  noillirkTitle,
  noillirkTopAnswers,
  noillirkZone,
  noillirkZoneIndex,
  replayNoillirk,
  scoreNoillirkRound,
  type NoillirkBand,
  type NoillirkMatcherVersion,
  type NoillirkRoundResult,
  type NoillirkTopAnswer,
} from '@/lib/noillirk'
import type { NoillirkPuzzle } from '@/lib/daily/noillirk'

type Phase = 'ready' | 'playing' | 'reveal' | 'done'
type RoundOutcomeReason = 'answer' | 'pass' | 'timeout'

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

const BAND_COLORS: Record<NoillirkBand, { bg: string; text: string }> = {
  0: { bg: 'var(--band-0)', text: '#1c1a17' },
  1: { bg: 'var(--band-1)', text: '#1c1a17' },
  2: { bg: 'var(--band-2)', text: '#f6f0e1' },
  3: { bg: 'var(--band-3)', text: '#1c1a17' },
  4: { bg: 'var(--band-4)', text: '#f6f0e1' },
}

const TOTAL_DAILY_SCREENS = noillirkClimbScreen(NOILLIRK_MAX_POINTS)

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
      typeof parsed.remainingMs === 'number' && parsed.remainingMs > 0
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

/** Returns Crowdict's square status attribute for the 10-round top strip. */
function squareKind(
  played: boolean,
  round: Pick<NoillirkRoundResult, 'band'> | undefined,
): 'top' | 'board' | 'miss' | undefined {
  if (!played || !round) return undefined
  if (round.band === null) return 'miss'
  return round.band === 4 ? 'top' : 'board'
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

/** Renders the parallax vertical pixel panorama from forest pond to jet-stream stars based on points. */
function SkyClimbBackdrop({ points }: { points: number }) {
  const screenProgress = noillirkClimbScreen(points)
  const ratio = Math.max(0, Math.min(1, screenProgress / Math.max(TOTAL_DAILY_SCREENS, 1)))
  const shiftPct = ratio * 58

  return (
    <div className="nl-parallax" style={{ transform: `translateY(${shiftPct.toFixed(2)}%)` }}>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 400 960"
        preserveAspectRatio="xMidYMax slice"
        shapeRendering="crispEdges"
      >
        {/* Upper jet-stream stars and sunset haze */}
        <rect x="34" y="42" width="3" height="3" fill="#f6f0e1" opacity="0.85" />
        <rect x="120" y="74" width="2" height="2" fill="#ffd34d" opacity="0.9" />
        <rect x="260" y="38" width="3" height="3" fill="#f6f0e1" opacity="0.8" />
        <rect x="340" y="96" width="2" height="2" fill="#b6e6ee" opacity="0.9" />
        <rect x="82" y="156" width="3" height="3" fill="#f6f0e1" opacity="0.7" />
        <rect x="302" y="178" width="3" height="3" fill="#ffd34d" opacity="0.75" />

        {/* Airliner contrails and high peaks */}
        <rect x="64" y="250" width="90" height="3" fill="#f6f0e1" opacity="0.4" />
        <rect x="220" y="300" width="110" height="3" fill="#f6f0e1" opacity="0.35" />
        <polygon points="0,470 75,380 155,455 245,355 335,440 400,395 400,520 0,520" fill="#2c4a86" opacity="0.55" />
        <polygon points="245,355 215,392 275,392" fill="#f6f0e1" opacity="0.75" />

        {/* Mid-altitude clouds */}
        <g fill="#f6f0e1" opacity="0.85">
          <rect x="36" y="476" width="76" height="14" />
          <rect x="50" y="464" width="44" height="12" />
          <rect x="248" y="512" width="96" height="16" />
          <rect x="268" y="498" width="54" height="14" />
        </g>

        {/* Treetop canopy clusters */}
        <g fill="#164b36">
          <rect x="0" y="612" width="112" height="348" />
          <rect x="288" y="598" width="112" height="362" />
          <rect x="18" y="592" width="74" height="24" />
          <rect x="308" y="576" width="76" height="24" />
          <rect x="44" y="576" width="36" height="18" />
          <rect x="326" y="562" width="38" height="16" />
        </g>
        <g fill="#236a4a">
          <rect x="0" y="644" width="134" height="210" />
          <rect x="266" y="628" width="134" height="226" />
          <rect x="134" y="676" width="28" height="44" />
          <rect x="238" y="662" width="28" height="58" />
          <rect x="112" y="728" width="46" height="62" />
          <rect x="242" y="718" width="46" height="72" />
        </g>
        <g fill="#388b5b">
          <rect x="12" y="662" width="48" height="28" />
          <rect x="24" y="650" width="24" height="14" />
          <rect x="336" y="646" width="48" height="28" />
          <rect x="348" y="634" width="24" height="14" />
          <rect x="58" y="732" width="42" height="26" />
          <rect x="300" y="722" width="44" height="26" />
        </g>
        <g fill="#61b574">
          <rect x="32" y="668" width="14" height="8" />
          <rect x="352" y="652" width="14" height="8" />
          <rect x="74" y="738" width="12" height="8" />
          <rect x="312" y="728" width="12" height="8" />
        </g>

        {/* Forest trunks and dappled floor */}
        <rect x="46" y="782" width="16" height="158" fill="#463325" />
        <rect x="108" y="796" width="12" height="148" fill="#3a291d" />
        <rect x="284" y="792" width="12" height="152" fill="#3a291d" />
        <rect x="336" y="778" width="18" height="162" fill="#463325" />
        <rect x="0" y="905" width="400" height="55" fill="#133d2e" />
        <rect x="120" y="920" width="160" height="24" fill="#2d7a72" />
        <rect x="148" y="926" width="54" height="4" fill="#8fd6b0" opacity="0.65" />
        <rect x="218" y="934" width="38" height="4" fill="#8fd6b0" opacity="0.55" />
      </svg>
    </div>
  )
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

/** Renders Sky Climb's 30-second countdown timer bar and remaining-seconds readout. */
function TimerBar({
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
  const pct = active ? Math.max(0, Math.min(100, fraction * 100)) : 0
  const rowClass = ['nl-timer-row', warn && 'is-warn', !active && 'is-done'].filter(Boolean).join(' ')
  return (
    <div
      className={rowClass}
      role="timer"
      aria-label={active ? `${seconds} seconds remaining` : 'Round complete'}
      data-testid="climb-timer"
    >
      <div
        className="nl-timer-track"
        role="progressbar"
        aria-valuenow={active ? seconds : 0}
        aria-valuemin={0}
        aria-valuemax={NOILLIRK_ROUND_MS / 1000}
        aria-label="Round countdown"
      >
        <div className="nl-timer-fill" style={{ width: `${pct.toFixed(1)}%` }} />
      </div>
      <span className="nl-timer-secs">{active ? `${seconds}s` : '0s'}</span>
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
    initial?.phase === 'playing' && initial.remainingMs ? initial.remainingMs : NOILLIRK_ROUND_MS,
  )
  const [revealMsLeft, setRevealMsLeft] = useState<number>(NOILLIRK_REVEAL_MS)
  const [copied, setCopied] = useState(false)
  const [showAllRounds, setShowAllRounds] = useState(false)
  const [climbedRound, setClimbedRound] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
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

  const completeRound = useCallback(
    (rawGuess: string | null, reason: RoundOutcomeReason) => {
      if (!hasResolvedVersion) return
      if (roundDoneRef.current || isRoundCompleted(roundIndex, answersRef.current, reasonsRef.current)) return
      const prompt = activePuzzle.prompts[roundIndex]
      if (!prompt) return
      roundDoneRef.current = true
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
      const clampedMs = Math.max(1000, Math.min(NOILLIRK_ROUND_MS, carryMs))
      roundDoneRef.current = false
      advancedRevealForRoundRef.current = null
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
    [hasResolvedVersion, dailyDay, activePuzzle.boardVersion, matcherVersion],
  )

  const advanceRound = useCallback(() => {
    if (!hasResolvedVersion || phase !== 'reveal') return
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
  }, [hasResolvedVersion, phase, dailyDay, activePuzzle.boardVersion, matcherVersion, roundIndex, startRound])

  const pauseToLanding = useCallback(() => {
    if (!hasResolvedVersion) return
    if (phase === 'playing') {
      const remaining = Math.max(1000, roundEndsAtRef.current - Date.now())
      pausedRemainingRef.current = remaining
      setMsLeft(remaining)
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
    } else if (phase === 'reveal') {
      revealEndsAtRef.current = 0
      pausedRevealRemainingRef.current = null
    }
    setPhase('ready')
  }, [hasResolvedVersion, phase, dailyDay, roundIndex, activePuzzle.boardVersion, matcherVersion])

  // Countdown timer during active round, paused cleanly while the browser tab is hidden.
  useEffect(() => {
    if (!hasResolvedVersion || phase !== 'playing') return
    if (isRoundCompleted(roundIndex, answersRef.current, reasonsRef.current)) return
    if (roundEndsAtRef.current <= 0) {
      const initialRemaining =
        initial?.phase === 'playing' && initial.remainingMs ? initial.remainingMs : NOILLIRK_ROUND_MS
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
    const syncVisibility = () => {
      if (document.hidden) {
        if (pausedRemainingRef.current === null) {
          const remaining = Math.max(0, roundEndsAtRef.current - Date.now())
          pausedRemainingRef.current = remaining
          setMsLeft(remaining)
          saveSnapshot(remaining)
        }
      } else if (pausedRemainingRef.current !== null) {
        const remaining = pausedRemainingRef.current
        pausedRemainingRef.current = null
        roundEndsAtRef.current = Date.now() + remaining
        setMsLeft(remaining)
      }
    }
    const onPageHide = () => {
      const remaining = pausedRemainingRef.current ?? Math.max(1000, roundEndsAtRef.current - Date.now())
      saveSnapshot(remaining)
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    window.addEventListener('pagehide', onPageHide)
    const id = setInterval(() => {
      if (document.hidden || pausedRemainingRef.current !== null) return
      const remaining = Math.max(0, roundEndsAtRef.current - Date.now())
      setMsLeft(remaining)
      if (remaining <= 0) {
        clearInterval(id)
        completeRound(null, 'timeout')
      }
    }, 100)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', syncVisibility)
      window.removeEventListener('pagehide', onPageHide)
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

  // Auto-advance countdown during reveal, paused while hidden and guarded against advancing more than once per round.
  useEffect(() => {
    if (!hasResolvedVersion || phase !== 'reveal') return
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
  }, [hasResolvedVersion, phase, roundIndex, advanceRound])

  // Focuses the answer input whenever a round starts playing.
  useEffect(() => {
    if (hasResolvedVersion && phase === 'playing') {
      inputRef.current?.focus()
    }
  }, [hasResolvedVersion, phase, roundIndex])

  // Supports Enter shortcut to start/resume or advance through reveals.
  useEffect(() => {
    if (!hasResolvedVersion) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Enter' || e.repeat) return
      const target = e.target
      if (
        target instanceof HTMLElement &&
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
  }, [hasResolvedVersion, phase, roundIndex, msLeft, startRound, advanceRound])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!hasResolvedVersion || phase !== 'playing' || !currentPrompt) return
    if (!cleanNoillirkText(input)) {
      completeRound(null, 'pass')
      return
    }
    const cleaned = isValidNoillirkGuess(input)
    if (!cleaned) {
      setError(`Enter 1-${NOILLIRK_MAX_ANSWER_LENGTH} characters (no links, phone numbers, or @handles).`)
      inputRef.current?.focus()
      return
    }
    const matched = matchNoillirkAnswer(currentPrompt, cleaned, matcherVersion)
    if (!matched) {
      setError(`"${cleaned}" isn't on the confirmed list — try another answer.`)
      inputRef.current?.focus()
      inputRef.current?.select()
      return
    }
    completeRound(cleaned, 'answer')
  }

  async function handleCopyShare() {
    if (!replay) return
    const text = noillirkShareText(activePuzzle, replay)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }

  const currentPrompt = activePuzzle.prompts[roundIndex]
  const currentWeight = NOILLIRK_WEIGHTS[roundIndex] ?? 1
  const secondsLeft = Math.ceil(msLeft / 1000)
  const revealSecondsLeft = Math.max(1, Math.ceil(revealMsLeft / 1000))
  const timerFraction = Math.max(0, Math.min(1, msLeft / NOILLIRK_ROUND_MS))
  const isTimerWarn = secondsLeft <= 10
  const roundClimbed = climbedRound || (lastRound?.points ?? 0) > 0
  const topAnswers: NoillirkTopAnswer[] = useMemo(
    () => (currentPrompt ? noillirkTopAnswers(currentPrompt) : []),
    [currentPrompt],
  )
  const hasSavedProgress = useMemo(
    () => roundIndex > 0 || reasons.some((r) => r !== null) || answers.some((a) => a !== null),
    [roundIndex, reasons, answers],
  )
  const maxBarShare = useMemo(() => {
    const shares = topAnswers.map((t) => t.sharePct ?? 0)
    return Math.max(...shares, 1)
  }, [topAnswers])

  const skyVars = {
    '--sky-top': currentZone.sky[0],
    '--sky-low': currentZone.sky[1],
  } as React.CSSProperties

  const topHitsCount = replay ? replay.bands[4] : 0
  const boardHitsCount = replay ? replay.bands[0] + replay.bands[1] + replay.bands[2] + replay.bands[3] : 0
  const missCount = replay ? NOILLIRK_ROUNDS - topHitsCount - boardHitsCount : 0

  if (!hasResolvedVersion) {
    return (
      <div className="mx-auto max-w-2xl" data-testid="noillirk-version-gate">
        <div className="nl-stage-shell">
          <div className="nl-hero-backdrop" style={{ background: 'linear-gradient(180deg, #1d5c4a, #4aa077)' }}>
            <SkyClimbBackdrop points={0} />
            <div className="relative z-10 flex items-end justify-between gap-4">
              <div className="space-y-2.5">
                <span className="nl-hero-chip">Daily #{edition.toLocaleString('en-US')}</span>
                <h1 className="nl-pixel text-4xl font-bold tracking-tight sm:text-5xl">Sky Climb</h1>
                <p className="max-w-xs text-sm font-medium text-[#f6f0e1]/90">Crowdict Classic Crowd · {dailyDay}</p>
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
          <div className="nl-hero-backdrop" style={{ background: 'linear-gradient(180deg, #1d5c4a, #4aa077)' }}>
            <SkyClimbBackdrop points={0} />
            <div className="relative z-10 flex items-end justify-between gap-4">
              <div className="space-y-2.5">
                <span className="nl-hero-chip">Daily #{edition.toLocaleString('en-US')}</span>
                <h1 className="nl-pixel text-4xl font-bold tracking-tight sm:text-5xl">Sky Climb</h1>
                <p className="max-w-xs text-sm font-medium text-[#f6f0e1]/90">Crowdict Classic Crowd · {dailyDay}</p>
              </div>
              <PixelKrill />
            </div>
          </div>

          <div className="nl-sheet space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--ui-mute)]">
              <span>10 prompts · 30s clock · 1×–4× weight</span>
              <span className="nl-pixel text-xs font-bold text-[var(--ui-solo-text)] uppercase">Peak · 14.0 km</span>
            </div>

            <p className="text-sm leading-relaxed text-[var(--ui-text)]">
              Guess what most people would say. Better answers lift you higher up the sky; passes and misses stay level.
            </p>

            <button type="button" onClick={() => startRound(roundIndex, msLeft)} className="nl-solo-btn">
              <span>
                {hasSavedProgress
                  ? `Resume Climb · Round ${roundIndex + 1}/${NOILLIRK_ROUNDS}`
                  : 'Play Solo · Start Climb'}
              </span>
              <span aria-hidden="true">→</span>
            </button>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {NOILLIRK_BANDS.map((b) => (
                <span
                  key={b.id}
                  className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold"
                  style={{ backgroundColor: BAND_COLORS[b.id].bg, color: BAND_COLORS[b.id].text }}
                >
                  {b.name} · {b.points}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Active playing & reveal stage */}
      {(phase === 'playing' || phase === 'reveal') && currentPrompt && (
        <div className="nl-stage-shell">
          <div className="nl-sky-canvas" style={skyVars}>
            <SkyClimbBackdrop points={displayPoints} />

            {/* Top HUD */}
            <header className="nl-hud">
              <button
                type="button"
                onClick={pauseToLanding}
                className="nl-hud-pill shrink-0 cursor-pointer border-0"
                title="Pause to overview"
                aria-label="Pause to overview"
              >
                <span aria-hidden="true">←</span>
                <span className="text-xs font-bold">
                  {roundIndex + 1}/{NOILLIRK_ROUNDS}
                </span>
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
                      data-kind={squareKind(played, r)}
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

            {/* Light question card */}
            <section className="nl-prompt-card" aria-label="Prompt">
              <div className="flex items-center justify-between gap-2">
                <span className="nl-prompt-kicker">
                  Question {roundIndex + 1} of {NOILLIRK_ROUNDS} · {currentWeight}×
                </span>
                <span className="text-xs font-bold text-[var(--ui-solo-text)] tabular-nums">
                  {displayPoints.toLocaleString('en-US')} pts
                </span>
              </div>
              <h2 className="nl-prompt-text">{currentPrompt.text}</h2>
              <p className="nl-prompt-hint">The more people say it, the higher you go.</p>
            </section>

            {/* Sky stage with visible krill ascent, optional desktop ruler, and reveal card */}
            <div className={['nl-sky-stage', phase === 'reveal' && 'is-reveal'].filter(Boolean).join(' ')}>
              <AltitudeRuler points={displayPoints} />

              <div className="nl-krill-stage" data-climbed={phase === 'reveal' && roundClimbed ? 'true' : undefined}>
                <PixelKrill
                  climbed={phase === 'reveal' && roundClimbed}
                  refused={phase === 'playing' && Boolean(error)}
                />
                {phase === 'reveal' && lastRound && (
                  <span className="nl-ascent-pill" data-testid="climb-ascent">
                    {lastRound.gainMeters > 0
                      ? `Climbed +${noillirkFormatAltitude(lastRound.gainMeters)} · ${currentAltText}`
                      : `Held at ${currentAltText}`}
                  </span>
                )}
              </div>

              {phase === 'reveal' && lastRound && (
                <section
                  key={`reveal-${roundIndex}`}
                  className="nl-reveal-card"
                  data-tier={lastRound.band === 4 ? 'top' : lastRound.band !== null ? 'board' : 'miss'}
                  aria-label="Round result"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="nl-pixel text-base font-bold tracking-wide">{revealHeading(lastRound)}</h3>
                    <span className="nl-pixel text-xl font-bold tabular-nums">
                      {lastRound.gainMeters > 0
                        ? `+${noillirkFormatAltitude(lastRound.gainMeters)}`
                        : `+${lastRound.points} pts`}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-2xl leading-tight font-black">
                        {lastRound.canonical ?? (lastRound.reason === 'timeout' ? "Time's up" : 'Passed')}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold opacity-85">
                        {lastRound.band !== null
                          ? `+${lastRound.points} pts (${lastRound.base} × ${lastRound.weight}×) · Now at ${currentAltText}`
                          : `0 pts · Stayed at ${currentAltText}`}
                      </div>
                    </div>
                  </div>

                  {topAnswers.length > 0 && (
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
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="min-w-0">
                      {roundClimbed && <div className="truncate text-xs font-bold opacity-85">{currentZone.name}</div>}
                      <div className="text-xs font-bold opacity-85" data-testid="reveal-countdown">
                        {roundIndex >= NOILLIRK_ROUNDS - 1
                          ? `See results in ${revealSecondsLeft}...`
                          : `Next question in ${revealSecondsLeft}...`}
                      </div>
                    </div>
                    <button type="button" onClick={advanceRound} className="nl-reveal-next">
                      {roundIndex >= NOILLIRK_ROUNDS - 1 ? 'See results' : 'Next'}
                    </button>
                  </div>
                </section>
              )}
            </div>

            {phase === 'playing' && error && (
              <p role="alert" className="nl-refused">
                {error}
              </p>
            )}

            {/* Bottom input dock with countdown timer bar */}
            <form
              onSubmit={handleSubmit}
              className={['nl-answer-dock', phase === 'reveal' && 'is-dim'].filter(Boolean).join(' ')}
            >
              <TimerBar
                active={phase === 'playing'}
                seconds={secondsLeft}
                fraction={timerFraction}
                warn={phase === 'playing' && isTimerWarn}
              />

              <div className="nl-dock-row">
                <button
                  type="button"
                  onClick={() => completeRound(null, 'pass')}
                  disabled={phase !== 'playing'}
                  className="nl-pass-btn"
                >
                  Pass
                </button>

                <div className="nl-field">
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    maxLength={NOILLIRK_MAX_ANSWER_LENGTH}
                    disabled={phase !== 'playing'}
                    onChange={(e) => {
                      setInput(e.target.value)
                      if (error) setError(null)
                    }}
                    placeholder="What would most people say?"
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
          <div className="nl-hero-backdrop" style={skyVars}>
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
                <span className="mt-1 inline-flex items-center rounded-lg border border-[#f6f0e1]/60 bg-black/25 px-2.5 py-1 text-xs font-extrabold tracking-wide text-[#f6f0e1] uppercase">
                  {noillirkTitle(replay.rounds)}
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
                    style={{
                      backgroundColor: r.band === null ? '#1c1a17' : BAND_COLORS[r.band].bg,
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
                  {showAllRounds ? 'Hide rounds ▲' : 'Show rounds ▼'}
                </span>
              </div>
            </button>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <button type="button" data-hotkey="s" onClick={handleCopyShare} className="nl-share-btn sm:flex-1">
                {copied ? 'Copied!' : 'Share'}
              </button>
              <div className="text-center text-xs font-semibold text-[var(--ui-mute)] sm:px-2">
                <SavedNote />
              </div>
            </div>

            {showAllRounds && (
              <div className="space-y-2 pt-1">
                {replay.rounds.map((r, idx) => {
                  const bandMeta = r.band !== null ? NOILLIRK_BANDS[r.band] : null
                  const bandStyle = r.band !== null ? BAND_COLORS[r.band] : null
                  const reasonLabel =
                    reasons[idx] === 'timeout' ? "Time's up" : reasons[idx] === 'pass' ? 'Passed' : 'Miss'
                  return (
                    <div
                      key={r.promptId}
                      className="nl-recap-row flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-[var(--ui-text)]">
                          {idx + 1}. {activePuzzle.prompts[idx]?.text ?? r.promptId}
                        </div>
                        <div className="truncate text-xs text-[var(--ui-mute)]">
                          {r.canonical
                            ? r.canonical.toLowerCase() === r.typed.toLowerCase()
                              ? r.canonical
                              : `${r.canonical} (${r.typed})`
                            : reasonLabel}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {bandMeta && bandStyle ? (
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                            style={{ backgroundColor: bandStyle.bg, color: bandStyle.text }}
                          >
                            {bandMeta.name}
                          </span>
                        ) : (
                          <span className="rounded-full bg-[var(--ui-surface-2)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--ui-mute)]">
                            {NOILLIRK_MISS_CIRCLE} {reasonLabel}
                          </span>
                        )}
                        <span className="nl-pixel w-12 text-right text-base font-bold text-[var(--ui-solo-text)]">
                          +{r.points}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
