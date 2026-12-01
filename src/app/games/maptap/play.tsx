'use client'

/**
 * MapTap player: five ordered city-location rounds on a world map. Matches maptap.gg's navy/cyan/orange aesthetic,
 * 1×/1×/2×/3×/3× round weighting, score color ramp, country/continent floor callouts, trivia cards, Help dialog,
 * and 0–1000 end screen while keeping MapPicker and shared site score sync.
 */

import { useEffect, useState } from 'react'
import MapPicker from '@/components/daily/MapPicker'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { MapTapPuzzle } from '@/lib/daily/maptap'
import {
  MAPTAP_MAX,
  MAPTAP_ROUNDS,
  MAPTAP_WEIGHTS,
  maptapDistanceKm,
  maptapRoundScore,
  maptapRunKey,
  maptapShareText,
  replayMapTap,
  type MapTapGuess,
} from '@/lib/maptap'
import { logResult } from '@/lib/results'
import './maptap.css'

/** Checks whether an unknown value is a valid latitude/longitude tap. */
function isValidTap(value: unknown): value is MapTapGuess {
  if (!value || typeof value !== 'object') return false
  const tap = value as Record<string, unknown>
  return (
    typeof tap.lat === 'number' &&
    typeof tap.lng === 'number' &&
    Number.isFinite(tap.lat) &&
    Number.isFinite(tap.lng) &&
    tap.lat >= -90 &&
    tap.lat <= 90 &&
    tap.lng >= -180 &&
    tap.lng <= 180 &&
    (tap.floor === undefined || typeof tap.floor === 'number')
  )
}

/** Returns an optional string field from a loose publisher city object. */
function extraField(city: Record<string, unknown> | null, key: string): string {
  const value = city?.[key]
  return typeof value === 'string' ? value : ''
}

/** Formats an optional population number to 2 significant digits, matching maptap.gg's `formatPopulation`. */
function formatPopulation(city: Record<string, unknown> | null): string | null {
  const pop = city?.population
  if (typeof pop !== 'number' || !Number.isFinite(pop) || pop <= 0) return null
  const mag = Math.max(1, Math.pow(10, Math.floor(Math.log10(pop)) - 1))
  const rounded = Math.round(pop / mag) * mag
  if (rounded >= 1_000_000) return `${Number((rounded / 1_000_000).toFixed(1))}M`
  if (rounded >= 1_000) return `${Math.round(rounded / 1_000)}k`
  return rounded.toLocaleString('en-US')
}

/** Interpolates maptap.gg's score color ramp: red (0) -> yellow (70) -> lime green (100). */
function scoreColor(score: number): string {
  const clamped = Math.max(0, Math.min(100, score))
  if (clamped < 70) {
    const g = Math.round((clamped / 70) * 255)
    return `rgb(255, ${g}, 0)`
  }
  const r = Math.round((1 - (clamped - 70) / 30) * 255)
  return `rgb(${r}, 255, 0)`
}

/** Returns the MapTap emoji badge for a 0–100 round score. */
function roundMark(score: number): string {
  if (score === 100) return '🎯'
  if (score >= 80) return '🟩'
  if (score >= 50) return '🟨'
  return '🟥'
}

/** Plays a five-round MapTap sheet and syncs the finished score. */
export default function MapTapPlay({ puzzle, dailyDay }: { puzzle: MapTapPuzzle; dailyDay: string }) {
  const key = maptapRunKey(dailyDay)
  const [moves, setMoves] = useState<MapTapGuess[] | null>(null)
  const [draftPin, setDraftPin] = useState<MapTapGuess | null>(null)
  const [revealRound, setRevealRound] = useState<number | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [failedImage, setFailedImage] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    function syncFromStorage() {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
        const valid = Array.isArray(value) && value.length <= MAPTAP_ROUNDS && value.every(isValidTap)
        setMoves(valid ? value : [])
      } catch {
        setMoves([])
      }
      setDraftPin(null)
      setRevealRound(null)
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) syncFromStorage()
    }
    syncFromStorage()
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key])

  if (!moves) return <p>Loading sheet…</p>

  const activeIndex = revealRound !== null ? revealRound : moves.length
  const playing = activeIndex < MAPTAP_ROUNDS
  const city = playing ? puzzle.cities[activeIndex]! : null
  const revealed = revealRound !== null && city !== null

  const roundResults = moves.map((tap, i) => {
    const target = puzzle.cities[i]!
    const distanceKm = maptapDistanceKm(tap.lat, tap.lng, target.lat, target.lng)
    const { score } = maptapRoundScore(distanceKm, tap.floor)
    return { id: target.id, name: target.name, distanceKm, score, floor: tap.floor ?? 0 }
  })
  const totalScore = roundResults.reduce((sum, r, i) => sum + r.score * MAPTAP_WEIGHTS[i]!, 0)
  const revealedTap = revealed ? moves[revealRound] : undefined
  const revealedResult = revealed ? roundResults[revealRound] : undefined
  const activePin = revealed ? revealedTap : draftPin
  const share = moves.length === MAPTAP_ROUNDS ? maptapShareText(puzzle, moves) : ''
  const marksLine = roundResults.map((r) => roundMark(r.score)).join('')

  const panel =
    'rounded-xl border border-[#44f8fb]/40 bg-gradient-to-br from-[#1a2b3d] to-[#0f1923] p-4 text-[#cfe8ff] shadow-lg sm:p-5'
  const cta =
    'min-h-11 rounded-full bg-gradient-to-r from-[#44f8fb] to-[#00bfff] px-5 py-2 font-bold text-[#0f1923] transition-transform hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100'

  /**
   * Locks in the current map pin, asks the server for its country or continent floor, reveals the target location,
   * and logs the final score on round 5. A floor that cannot be fetched counts as none here: the results check
   * works every floor out again, so the saved score is right either way.
   */
  async function confirmTap() {
    if (!moves || !draftPin || revealed || busy || moves.length >= MAPTAP_ROUNDS) return
    const round = moves.length
    setBusy(true)
    const at = new URLSearchParams({
      d: dailyDay,
      r: String(round),
      lat: String(draftPin.lat),
      lng: String(draftPin.lng),
    })
    const floor = await fetch(`/api/daily/maptap/floor?${at}`, { signal: AbortSignal.timeout(6000) })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { floor?: unknown } | null) => (typeof body?.floor === 'number' ? body.floor : 0))
      .catch(() => 0)
    setBusy(false)
    const next = [...moves, { ...draftPin, floor }]
    if (next.length === MAPTAP_ROUNDS) {
      const replayed = replayMapTap(puzzle, next)
      if (typeof replayed !== 'string') {
        logResult('maptap', replayed.score, MAPTAP_ROUNDS, dailyDay, {
          moves: next.map(({ lat, lng }) => ({ lat, lng })),
          solved: replayed.rounds.every((r) => r.distanceKm === 0),
          sourceDate: puzzle.date,
          puzzleId: String(puzzle.editionId),
          max: MAPTAP_MAX,
        })
      }
    }
    setMoves(next)
    setDraftPin(null)
    setRevealRound(round)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  /** Copies the shareable MapTap summary and briefly flashes confirmation. */
  async function copyShare() {
    try {
      await navigator.clipboard.writeText(share)
      setCopiedFlash(true)
      setNotice('Result copied.')
      setTimeout(() => setCopiedFlash(false), 1200)
    } catch {
      setNotice(share)
    }
  }

  const triviaPicture = typeof city?.showTriviaPicture === 'string' ? city.showTriviaPicture : ''
  const triviaCredit = extraField(city, 'credit')
  const triviaNote = extraField(city, 'orangeText')
  const triviaTitle = extraField(city, 'title')
  const countryFlag = extraField(city, 'countryFlag')
  const population = formatPopulation(city)

  return (
    <section className="maptap-board mx-auto w-full max-w-xl space-y-3" data-testid="maptap-play">
      <div className={`${panel} flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-3 font-semibold`}>
        <div className="flex items-center gap-2">
          <p className="whitespace-nowrap text-[#44f8fb]">{playing ? `Round ${activeIndex + 1}/${MAPTAP_ROUNDS}` : 'Finished'}</p>
          <span className="text-xs text-[#99f8fb]/70">#{puzzle.editionId}</span>
        </div>

        <div className="flex items-center gap-1" aria-hidden="true">
          {MAPTAP_WEIGHTS.map((w, i) => {
            const done = roundResults[i]
            const active = playing && i === activeIndex
            return (
              <span
                key={i}
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded px-1 text-[11px] font-bold ${
                  done
                    ? 'bg-[#44f8fb]/15 text-[#44f8fb]'
                    : active
                      ? 'border border-[#44f8fb] text-[#44f8fb]'
                      : 'bg-white/5 text-[#99f8fb]/50'
                }`}
              >
                {done ? roundMark(done.score) : `${w}×`}
              </span>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          <p
            className={`maptap-score tabular-nums ${!playing && totalScore >= 900 ? 'text-amber-300' : 'text-[#44f8fb]'}`}
            data-testid={playing ? undefined : 'maptap-result'}
          >
            {totalScore}/{MAPTAP_MAX}
          </p>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play MapTap"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-[#44f8fb]/50 text-xs font-bold text-[#44f8fb] hover:bg-[#44f8fb]/15"
          >
            ?
          </button>
        </div>
      </div>

      {playing && city && (
        <div className={`${panel} space-y-3`}>
          <div className="space-y-1 text-center">
            <div className="flex items-center justify-center gap-2 text-xs font-semibold tracking-wide text-[#99f8fb] uppercase">
              <span>{revealed ? 'Location revealed' : 'Tap on the map'}</span>
              {MAPTAP_WEIGHTS[activeIndex]! > 1 && (
                <span className="rounded-full bg-[#ff8c00]/20 px-2 py-0.5 text-[11px] font-bold text-[#ffb86c]">
                  {MAPTAP_WEIGHTS[activeIndex]}× points
                </span>
              )}
            </div>

            <h2 className="text-lg font-bold text-white sm:text-xl">
              {countryFlag ? `${countryFlag} ` : ''}
              {city.name}
            </h2>

            {revealed && revealedResult && (
              <div className="space-y-0.5 font-mono text-sm">
                <p className="font-bold tabular-nums" style={{ color: scoreColor(revealedResult.score) }}>
                  {roundMark(revealedResult.score)} {revealedResult.distanceKm.toLocaleString('en-US')} km away · +
                  {revealedResult.score * MAPTAP_WEIGHTS[revealRound]!} pts
                  {MAPTAP_WEIGHTS[revealRound]! > 1 && ` (${revealedResult.score} × ${MAPTAP_WEIGHTS[revealRound]})`}
                </p>
                {revealedResult.floor > 0 && (
                  <p className="text-xs font-bold text-[#7CFC00]">
                    {revealedResult.floor >= 25
                      ? `Right country! (min floor ${revealedResult.floor})`
                      : `Right continent! (min floor ${revealedResult.floor})`}
                  </p>
                )}
                {population && <p className="text-xs text-[#99f8fb]/80">Pop. ~{population}</p>}
              </div>
            )}
          </div>

          {/* The shared map fills its frame, so the frame sets the height. */}
          <div className="anthro-map h-[310px] overflow-hidden rounded-lg border border-[#44f8fb]/40 sm:h-[420px]">
            <MapPicker
              pin={activePin ? { lat: activePin.lat, lon: activePin.lng } : null}
              onChange={(pin) => {
                if (!revealed) setDraftPin({ lat: pin.lat, lng: pin.lon })
              }}
              target={revealed ? { lat: city.lat, lon: city.lng } : undefined}
              hidePlaces
            />
          </div>

          {!revealed ? (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={!draftPin || busy}
                onClick={confirmTap}
                data-hotkey="Enter"
                className={cta}
              >
                {busy ? 'Scoring…' : draftPin ? 'Confirm tap' : 'Tap map to place pin'}
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {(triviaTitle || triviaNote || (triviaPicture && failedImage !== triviaPicture)) && (
                <div className="space-y-2 rounded-lg border border-[#44f8fb]/30 bg-[#0f1923]/80 p-3 text-sm">
                  {triviaTitle && <p className="font-semibold text-[#44f8fb]">{triviaTitle}</p>}
                  {triviaNote && <p className="font-medium text-[#ffb86c]">{triviaNote}</p>}
                  {triviaPicture && failedImage !== triviaPicture && (
                    <figure className="space-y-1">
                      {/* Publisher trivia photos are hosted on maptap.gg outside Next image domain config. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={triviaPicture}
                        alt={triviaTitle || city.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImage(triviaPicture)}
                        className="mx-auto max-h-48 w-full rounded-md object-cover"
                      />
                      {triviaCredit && (
                        <figcaption className="text-[11px] text-[#99f8fb]/70">{triviaCredit}</figcaption>
                      )}
                    </figure>
                  )}
                </div>
              )}

              <div className="flex justify-center">
                <button type="button" className={cta} data-hotkey="Enter Space" onClick={() => setRevealRound(null)}>
                  {activeIndex + 1 < MAPTAP_ROUNDS ? 'Next location' : 'See result'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!playing && (
        <div className={`${panel} space-y-3 text-center`}>
          <p className="text-xs font-semibold tracking-wide text-[#99f8fb] uppercase">
            MapTap #{puzzle.editionId} · {puzzle.date}
          </p>
          <h2 className={`text-3xl font-bold tabular-nums ${totalScore >= 900 ? 'text-amber-300' : 'text-[#44f8fb]'}`}>
            {totalScore} / {MAPTAP_MAX}
          </h2>
          <button
            type="button"
            onClick={copyShare}
            className={`mx-auto block w-full max-w-xs rounded-lg border border-[#44f8fb]/30 px-3 py-2 transition-colors ${
              copiedFlash ? 'bg-[#44f8fb]/20' : 'bg-[#0f1923]/70 hover:bg-[#0f1923]'
            }`}
          >
            <p className="text-2xl tracking-widest">{marksLine}</p>
            <p className="mt-1 text-[11px] font-medium text-[#44f8fb]">
              {copiedFlash ? 'Copied!' : 'Tap to copy results'}
            </p>
          </button>
          <p className="text-sm text-[#99f8fb]/80">
            <SavedNote />
          </p>
          <button type="button" className={cta} data-hotkey="s" onClick={copyShare}>
            Share result
          </button>
        </div>
      )}

      {roundResults.length > 0 && (
        <ol className={`${panel} space-y-2 text-sm`} aria-label="Round scores">
          {roundResults.map((round, i) => (
            <li key={round.id} className="flex items-baseline justify-between gap-3">
              <span className="truncate">
                <span aria-hidden="true">{roundMark(round.score)}</span>{' '}
                <strong className="text-white">
                  {i + 1}. {round.name}
                </strong>
              </span>
              <span className="shrink-0 font-mono text-xs tabular-nums" style={{ color: scoreColor(round.score) }}>
                {round.distanceKm.toLocaleString('en-US')} km · {round.score}
                {MAPTAP_WEIGHTS[i]! > 1 && ` × ${MAPTAP_WEIGHTS[i]}`}
              </span>
            </li>
          ))}
        </ol>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play MapTap"
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-[#44f8fb] bg-gradient-to-br from-[#1a2b3d] to-[#0f1923] p-5 text-[#cfe8ff] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#44f8fb]">How to Play MapTap</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="rounded-md px-2 py-1 text-sm font-semibold text-[#99f8fb] hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            <p className="text-sm">
              Tap the map to locate 5 places around the world. Closer taps earn up to <b>100</b> points per round.
            </p>
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-[#44f8fb]">Round Weights (1,000 max)</p>
              <p className="text-xs text-[#99f8fb]/90">
                Rounds 1 &amp; 2 count <b>1×</b>, round 3 counts <b>2×</b>, and rounds 4 &amp; 5 count <b>3×</b>.
              </p>
            </div>
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-[#44f8fb]">Country &amp; Continent Floors</p>
              <p className="text-xs text-[#99f8fb]/90">
                Tapping in the right country lifts your round score from a floor of <b className="text-[#7CFC00]">25</b>{' '}
                (capped at 80); tapping on land in the right continent lifts it from{' '}
                <b className="text-[#7CFC00]">10</b>.
              </p>
            </div>
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-[#44f8fb]">Marks</p>
              <p className="text-xs text-[#99f8fb]/90">🎯 100 · 🟩 80–99 · 🟨 50–79 · 🟥 0–49</p>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
