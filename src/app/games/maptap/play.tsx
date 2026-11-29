'use client'

/**
 * MapTap player: five ordered city-location rounds on a world map. Each round lets the player place a pin, reveals
 * the target coordinates with distance in kilometers and a 0–100 score, and logs the weighted 0–1000 total when complete.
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

  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'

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

  const triviaPicture = typeof city?.showTriviaPicture === 'string' ? city.showTriviaPicture : ''
  const triviaCredit = extraField(city, 'credit')
  const triviaNote = extraField(city, 'orangeText')
  const triviaTitle = extraField(city, 'title')

  return (
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="maptap-play">
      <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
        <p>{playing ? `${activeIndex + 1}/${MAPTAP_ROUNDS}` : 'Finished'}</p>
        <p className="text-sm text-[var(--ink-muted)]">#{puzzle.editionId}</p>
        <p className="tabular-nums" data-testid={playing ? undefined : 'maptap-result'}>
          {totalScore}/{MAPTAP_MAX}
        </p>
      </div>

      {playing && city && (
        <div className={`${card} space-y-3`}>
          <div className="space-y-0.5 text-center">
            <p className="text-xs font-medium tracking-wide text-[var(--ink-muted)] uppercase">
              {revealed ? 'Location revealed' : 'Tap on the map'}
              {MAPTAP_WEIGHTS[activeIndex]! > 1 && ` · counts ${MAPTAP_WEIGHTS[activeIndex]}×`}
            </p>
            <h2 className="text-lg font-bold sm:text-xl">{city.name}</h2>
            {revealed && revealedResult && (
              <p className="text-sm font-semibold text-[var(--game-color)] tabular-nums">
                {roundMark(revealedResult.score)} {revealedResult.distanceKm.toLocaleString('en-US')} km away · +
                {revealedResult.score * MAPTAP_WEIGHTS[revealRound]!} pts
                {MAPTAP_WEIGHTS[revealRound]! > 1 && ` (${revealedResult.score} × ${MAPTAP_WEIGHTS[revealRound]})`}
                {revealedResult.floor > 0 && ` · right ${revealedResult.floor >= 25 ? 'country' : 'continent'}`}
              </p>
            )}
          </div>

          {/* The shared map fills its frame, so the frame sets the height. */}
          <div className="anthro-map h-[310px] overflow-hidden rounded-lg border border-[var(--ink-border)] sm:h-[420px]">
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
                className={`${button} disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {busy ? 'Scoring…' : draftPin ? 'Confirm tap' : 'Tap map to place pin'}
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {(triviaTitle || triviaNote || (triviaPicture && failedImage !== triviaPicture)) && (
                <div className="space-y-2 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] p-3 text-sm">
                  {triviaTitle && <p className="font-semibold">{triviaTitle}</p>}
                  {triviaNote && <p className="text-[var(--ink-muted)]">{triviaNote}</p>}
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
                        className="max-h-48 w-full rounded-md object-cover"
                      />
                      {triviaCredit && (
                        <figcaption className="text-[11px] text-[var(--ink-muted)]">{triviaCredit}</figcaption>
                      )}
                    </figure>
                  )}
                </div>
              )}

              <div className="flex justify-center">
                <button type="button" className={button} data-hotkey="Enter Space" onClick={() => setRevealRound(null)}>
                  {activeIndex + 1 < MAPTAP_ROUNDS ? 'Next location' : 'See result'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!playing && (
        <div className={`${card} space-y-3 text-center`}>
          <h2 className="text-2xl font-bold tabular-nums">
            {totalScore} / {MAPTAP_MAX}
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            <SavedNote />
          </p>
          <button
            type="button"
            className={button}
            data-hotkey="s"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share)
                setNotice('Result copied.')
              } catch {
                setNotice(share)
              }
            }}
          >
            Share result
          </button>
        </div>
      )}

      {roundResults.length > 0 && (
        <ol className={`${card} space-y-2 text-sm`} aria-label="Round scores">
          {roundResults.map((round, i) => (
            <li key={round.id} className="flex items-baseline justify-between gap-3">
              <span className="truncate">
                <span aria-hidden="true">{roundMark(round.score)}</span>{' '}
                <strong>
                  {i + 1}. {round.name}
                </strong>
              </span>
              <span className="shrink-0 text-[var(--ink-muted)] tabular-nums">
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
    </section>
  )
}
