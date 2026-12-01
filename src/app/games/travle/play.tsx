'use client'

/**
 * Travle player: connects a start country to a target country by guessing intermediate countries within the
 * publisher's guess limit. Matches travle.earth's layout, Gruvbox palette, 3D Map/Results flip card, clickable
 * past-guess toggles, 3-step progressive hints, Help modal, win confetti, and shareable emoji grid.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import TravleMap from './TravleMap'
import { travleConnectedToStart, travleShortestPath } from './route-helpers'
import './travle.css'
import type { TravlePuzzle } from '@/lib/daily/travle'
import { logResult } from '@/lib/results'
import {
  matchingTravleCountries,
  normalizeTravleName,
  replayTravle,
  resolveTravleCountry,
  travleCountryName,
  travleProgress,
  travleRunKey,
  travleShareText,
  type TravleMark,
} from '@/lib/travle'

type CountryOption = TravlePuzzle['countries'][number]
type HintState = { count: number; hintCode: string | null }

const MAX_SUGGESTIONS = 8
const HELP_SEEN_KEY = 'travle:help-seen:v1'

const MARK_BADGE: Record<TravleMark, { icon: string; title: string }> = {
  perfect: { icon: '✅', title: 'Perfect guess. This country is on the shortest route.' },
  near: {
    icon: '🟩',
    title: "Great guess. This country is on the shortest route, but it's not the next to go through.",
  },
  good: { icon: '🟧', title: "Good guess. Not the shortest route, but it's not far off." },
  poor: { icon: '🟥', title: 'Bit of a detour from the target country.' },
}

/** Validates a persisted Travle guess list against the current puzzle. */
function restoreGuesses(raw: string | null, puzzle: TravlePuzzle): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || !parsed.every((item): item is string => typeof item === 'string')) return []
    const checked = travleProgress(puzzle, parsed)
    return typeof checked === 'string' ? [] : checked.attempts.map((attempt) => attempt.code)
  } catch {
    return []
  }
}

/** Restores persisted hint progress for the active day. */
function restoreHints(raw: string | null): HintState {
  if (!raw) return { count: 0, hintCode: null }
  try {
    const parsed = JSON.parse(raw) as { count?: unknown; hintCode?: unknown }
    const count = typeof parsed.count === 'number' ? Math.max(0, Math.min(3, parsed.count)) : 0
    const hintCode = typeof parsed.hintCode === 'string' ? parsed.hintCode : null
    return { count, hintCode }
  } catch {
    return { count: 0, hintCode: null }
  }
}

/** Runs a brief celebratory confetti burst on the overlay canvas when the player wins. */
function launchConfetti(canvas: HTMLCanvasElement | null) {
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
  const colors = ['#d3869b', '#7daea3', '#ddc7a1', '#a9b665', '#ea6962', '#e78a4e']
  const particles = Array.from({ length: 72 }, () => ({
    x: canvas.width * (0.2 + Math.random() * 0.6),
    y: canvas.height * 0.35,
    vx: (Math.random() - 0.5) * 10,
    vy: -4 - Math.random() * 8,
    size: 5 + Math.random() * 5,
    color: colors[Math.floor(Math.random() * colors.length)]!,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.25,
  }))
  let frame = 0
  function step() {
    if (!ctx || !canvas) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (const p of particles) {
      p.x += p.vx
      p.y += p.vy
      p.vy += 0.28
      p.rot += p.vrot
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = p.color
      ctx.globalAlpha = Math.max(0, 1 - frame / 95)
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6)
      ctx.restore()
    }
    frame++
    if (frame < 95) requestAnimationFrame(step)
    else ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
  requestAnimationFrame(step)
}

/** Plays a dated Travle route and syncs the finished score. */
export default function TravlePlay({ puzzle, dailyDay }: { puzzle: TravlePuzzle; dailyDay: string }) {
  const key = travleRunKey(dailyDay)
  const hintKey = `${key}:hints`
  const [guesses, setGuesses] = useState<string[] | null>(null)
  const [hints, setHints] = useState<HintState>({ count: 0, hintCode: null })
  const [hiddenCodes, setHiddenCodes] = useState<Set<string>>(() => new Set())
  const [showResults, setShowResults] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [helpSeen, setHelpSeen] = useState(true)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [draft, setDraft] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [inputError, setInputError] = useState('')
  const [notice, setNotice] = useState('')
  const confettiRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    function syncFromStorage() {
      const restored = restoreGuesses(localStorage.getItem(key), puzzle)
      setGuesses(restored)
      setHints(restoreHints(localStorage.getItem(hintKey)))
      setHiddenCodes(new Set())
      const checked = travleProgress(puzzle, restored)
      const isDone = typeof checked !== 'string' && (checked.solved || restored.length >= puzzle.maxGuesses)
      setShowResults(isDone)
      setHelpSeen(Boolean(localStorage.getItem(HELP_SEEN_KEY)))
      setDraft('')
      setHighlight(0)
      setMenuOpen(false)
      setInputError('')
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === hintKey) syncFromStorage()
    }
    syncFromStorage()
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key, hintKey, puzzle])

  const connectedCodes = useMemo(
    () => (guesses ? travleConnectedToStart(puzzle, guesses) : new Set<string>()),
    [puzzle, guesses],
  )

  const optimalPath = useMemo(() => travleShortestPath(puzzle, []).path, [puzzle])

  const missingCountries = useMemo(() => {
    if (!guesses) return []
    return travleShortestPath(puzzle, guesses).needed
  }, [puzzle, guesses])

  if (!guesses) return <p>Loading sheet…</p>

  const progress = travleProgress(puzzle, guesses)
  if (typeof progress === 'string') return <p role="alert">{progress}</p>

  const guessedSet = new Set(guesses)
  const finished = progress.solved || guesses.length >= puzzle.maxGuesses
  const suggestions = finished ? [] : matchingTravleCountries(puzzle.countries, draft, guessedSet, MAX_SUGGESTIONS)
  const activeIndex = Math.min(highlight, Math.max(0, suggestions.length - 1))
  const share = finished ? travleShareText(puzzle, guesses, hints.count) : ''
  const emojiRow = progress.attempts.map((a) => MARK_BADGE[a.mark].icon).join('')

  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'

  /** Records one intermediate country guess, persists progress, and logs the final score on completion. */
  function submitCountry(country: CountryOption) {
    if (!guesses || finished || guessedSet.has(country.code)) return
    const next = [...guesses, country.code]
    const replayed = replayTravle(puzzle, next)
    if (typeof replayed !== 'string') {
      logResult('travle', replayed.score, next.length, dailyDay, {
        moves: next,
        solved: replayed.solved,
        sourceDate: puzzle.date,
        puzzleId: String(puzzle.editionId),
        max: puzzle.maxGuesses,
      })
      setShowResults(true)
      if (replayed.solved) launchConfetti(confettiRef.current)
    }
    setGuesses(next)
    setDraft('')
    setHighlight(0)
    setMenuOpen(false)
    setInputError('')
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  /** Submits an exact country match or the currently highlighted suggestion. */
  function handleFormSubmit(event: FormEvent) {
    event.preventDefault()
    if (finished) return
    const needle = normalizeTravleName(draft)
    if (!needle) {
      setInputError('Type a country name.')
      return
    }
    const valid = new Set(puzzle.countries.map((c) => c.code))
    const exactCode = resolveTravleCountry(draft, valid)
    const exact = exactCode ? puzzle.countries.find((c) => c.code === exactCode) : undefined
    if (exact) {
      if (guessedSet.has(exact.code)) {
        setInputError(`${exact.name} was already guessed.`)
        return
      }
      submitCountry(exact)
      return
    }
    const pick = suggestions[activeIndex]
    if (pick) {
      submitCountry(pick)
      return
    }
    setInputError('No matching country in this route graph.')
  }

  /** Moves through autocomplete suggestions with arrow keys and closes on Escape. */
  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault()
      setMenuOpen(true)
      setHighlight((i) => (i + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault()
      setMenuOpen(true)
      setHighlight((i) => (i - 1 + suggestions.length) % suggestions.length)
    } else if (event.key === 'Escape') {
      setMenuOpen(false)
    }
  }

  /** Reveals the next progressive hint (1: next outline, 2: all outlines, 3: country initials). */
  function revealHint(step: number) {
    if (finished || !guesses || step !== hints.count) return
    let nextState: HintState = { count: step + 1, hintCode: hints.hintCode }
    if (step === 0) {
      const { needed } = travleShortestPath(puzzle, guesses)
      nextState = { count: 1, hintCode: needed[0] ?? null }
    }
    setHints(nextState)
    try {
      localStorage.setItem(hintKey, JSON.stringify(nextState))
    } catch {
      // Ignore storage errors for hints.
    }
  }

  /** Toggles whether a past guess is hidden on the map so players can inspect smaller neighbors. */
  function toggleHiddenCountry(code: string) {
    setHiddenCodes((prev) => {
      const next = new Set(prev)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })
  }

  /** Copies the shareable result string and flashes visual confirmation. */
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

  /** Opens the How to Play dialog and marks it seen in localStorage. */
  function openHelp() {
    setHelpOpen(true)
    setHelpSeen(true)
    try {
      localStorage.setItem(HELP_SEEN_KEY, '1')
    } catch {
      // Ignore storage errors.
    }
  }

  const hintLabels = ['Show next country outline', 'Show all country outlines', 'Show country initials']

  return (
    <section className="travle-board mx-auto w-full max-w-xl space-y-3" data-testid="travle-play">
      <canvas ref={confettiRef} className="pointer-events-none fixed inset-0 z-50 h-full w-full" />

      <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
        <p>{finished ? 'Finished' : `Guess ${guesses.length + 1}/${puzzle.maxGuesses}`}</p>
        <p className="text-sm text-[var(--ink-muted)]">#{puzzle.editionId}</p>
        <p className="tabular-nums" data-testid={finished ? 'travle-result' : undefined}>
          {finished
            ? progress.solved
              ? `+${progress.extra}`
              : `X/${puzzle.maxGuesses}`
            : `${puzzle.maxGuesses - guesses.length} left`}
        </p>
      </div>

      <div className={`${card} space-y-3`}>
        <div className="space-y-1 text-center">
          <p className="text-sm text-[var(--ink-muted)]">Today I’d like to travle from</p>
          <p className="text-lg font-bold sm:text-xl">
            <span className="text-[#d3869b]">{puzzle.startName}</span>
            <span className="mx-2 text-[var(--ink-muted)]" aria-hidden="true">
              →
            </span>
            <span className="text-[#7daea3]">{puzzle.targetName}</span>
          </p>
          {(puzzle.avoid?.length ?? 0) > 0 && (
            <p className="text-sm text-[var(--ink-muted)]">
              … without going through{' '}
              <b className="text-[#ea6962]">{puzzle.avoid!.map(travleCountryName).join(' or ')}</b>
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-xs text-[var(--ink-muted)]">
            {finished
              ? progress.solved
                ? `Shortest route: ${puzzle.minGuesses} ${puzzle.minGuesses === 1 ? 'country' : 'countries'}`
                : `Needed ${progress.remaining} more ${progress.remaining === 1 ? 'country' : 'countries'}`
              : `${puzzle.maxGuesses - guesses.length} guesses remaining`}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openHelp}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                helpSeen ? 'text-[#7daea3] hover:underline' : 'bg-[#7daea3] text-white hover:bg-[#719d93]'
              }`}
            >
              <span aria-hidden="true">?</span> Help
            </button>

            {finished && (
              <button
                type="button"
                onClick={() => setShowResults((v) => !v)}
                className="rounded-full border border-[#7daea3] px-3 py-0.5 text-xs font-semibold text-[#7daea3] transition-colors hover:bg-[#7daea3] hover:text-white"
              >
                {showResults ? 'See map' : 'See results'}
              </button>
            )}
          </div>
        </div>

        <div id="map-results-flip" className="travle-flip-card">
          <div className={`travle-flip-inner ${finished && showResults ? 'is-flipped' : ''}`}>
            <div
              className={`travle-flip-face travle-flip-front ${finished && showResults ? 'is-away' : ''}`}
              aria-hidden={finished && showResults}
            >
              <TravleMap
                start={puzzle.start}
                target={puzzle.target}
                avoid={puzzle.avoid}
                attempts={progress.attempts}
                connectedCodes={connectedCodes}
                hiddenCodes={hiddenCodes}
                hintCode={hints.hintCode}
                hintsUsed={hints.count}
                finished={finished}
              />
            </div>

            {finished && (
              <div
                className={`travle-flip-face travle-flip-back flex flex-col justify-between rounded-md border border-[var(--ink-border)] bg-[var(--ink-bg)] p-4 text-center ${
                  showResults ? '' : 'is-away'
                }`}
                aria-hidden={!showResults}
              >
                <div className="space-y-2">
                  <h2 className="text-xl font-bold sm:text-2xl">
                    {progress.solved ? 'Success! 🎉' : 'Better luck next time 😢'}
                  </h2>
                  <p className="text-sm leading-relaxed">
                    {progress.solved ? (
                      <>
                        You got from <b>{puzzle.startName}</b> to <b>{puzzle.targetName}</b> in{' '}
                        <b>
                          {guesses.length} {guesses.length === 1 ? 'guess' : 'guesses'}
                        </b>
                        . The shortest solution was <b>{puzzle.minGuesses}</b>.
                      </>
                    ) : (
                      <>
                        So close — you were <b>{progress.remaining}</b> away from <b>{puzzle.targetName}</b>. Missing
                        countries 🔎: <b>{missingCountries.map(travleCountryName).join(', ') || 'none'}</b>.
                      </>
                    )}
                  </p>

                  {optimalPath.length > 0 && (
                    <p className="text-xs text-[var(--ink-muted)]">
                      Shortest route: {optimalPath.map(travleCountryName).join(' → ')}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={copyShare}
                  title="Click to copy results"
                  className={`mx-auto my-3 w-full max-w-xs rounded-lg border border-[var(--ink-border)] px-3 py-2.5 transition-colors ${
                    copiedFlash ? 'bg-[#7daea3]/25' : 'bg-[var(--ink-paper)] hover:bg-[var(--ink-paper)]/80'
                  }`}
                >
                  <p className="text-xs font-semibold text-[var(--ink-muted)]">
                    #travle #{puzzle.editionId}{' '}
                    {progress.solved
                      ? `+${progress.extra}${progress.perfect && progress.extra === 0 ? ' (Perfect)' : ''}`
                      : `(${progress.remaining} away)`}
                  </p>
                  <p className="mt-1 text-xl tracking-wide break-all">{emojiRow}</p>
                  <p className="mt-1 text-[11px] font-medium text-[#7daea3]">
                    {copiedFlash ? 'Copied!' : 'Tap to copy results'}
                  </p>
                </button>

                <div className="space-y-2">
                  <p className="text-xs text-[var(--ink-muted)]">
                    <SavedNote />
                  </p>
                  <button type="button" className={button} data-hotkey="s" onClick={copyShare}>
                    Share Results
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {!finished && (
          <form onSubmit={handleFormSubmit} className="relative w-full space-y-2">
            <div className="flex">
              <input
                type="text"
                role="combobox"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value)
                  setHighlight(0)
                  setMenuOpen(true)
                  setInputError('')
                }}
                onFocus={() => setMenuOpen(true)}
                onKeyDown={handleInputKeyDown}
                placeholder="Enter a country, territory…"
                aria-label="Guess an intermediate country"
                aria-autocomplete="list"
                aria-controls="travle-suggestions"
                aria-expanded={menuOpen && suggestions.length > 0}
                autoComplete="off"
                className="h-11 w-full rounded-l-lg rounded-r-none border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3.5 text-base focus:border-[#a9b665] focus:outline-none"
              />
              <button
                type="submit"
                className="h-11 shrink-0 rounded-l-none rounded-r-lg border border-l-0 border-[#a9b665] px-4 font-semibold text-[#a9b665] transition-colors hover:bg-[#a9b665] hover:text-white"
              >
                Guess ({guesses.length + 1}/{puzzle.maxGuesses})
              </button>
            </div>

            {menuOpen && suggestions.length > 0 && (
              <ul
                id="travle-suggestions"
                role="listbox"
                aria-label="Matching countries"
                className="absolute z-20 max-h-60 w-full overflow-y-auto rounded-lg border border-[var(--ink-border)] bg-[var(--ink-paper)] py-1 shadow-lg"
              >
                {suggestions.map((country, idx) => (
                  <li key={country.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={idx === activeIndex}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => submitCountry(country)}
                      className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-sm ${
                        idx === activeIndex ? 'bg-[#a9b665] text-white' : 'hover:bg-[var(--ink-bg)]'
                      }`}
                    >
                      <span>{country.name}</span>
                      <span className="text-xs opacity-70">{country.code}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {inputError && (
              <p role="alert" className="text-sm text-[#ea6962]">
                {inputError}
              </p>
            )}
          </form>
        )}
      </div>

      {progress.attempts.length > 0 && (
        <div className={`${card} space-y-2`}>
          <h3 className="text-sm font-semibold">Past guesses (click to show/hide):</h3>
          <ol className="flex flex-wrap gap-2" aria-label="Guesses">
            {progress.attempts.map((attempt) => {
              const badge = MARK_BADGE[attempt.mark]
              const isHidden = hiddenCodes.has(attempt.code)
              return (
                <li key={attempt.code}>
                  <button
                    type="button"
                    onClick={() => toggleHiddenCountry(attempt.code)}
                    title={badge.title}
                    aria-pressed={!isHidden}
                    className={`inline-flex items-center gap-1.5 rounded-md border border-[var(--ink-border)] px-2.5 py-1 text-sm font-medium transition-opacity ${
                      isHidden
                        ? 'bg-[var(--ink-bg)] line-through opacity-50'
                        : 'bg-[var(--ink-bg)] hover:border-[#a9b665]'
                    }`}
                  >
                    <span aria-hidden="true">{badge.icon}</span>
                    <span>{attempt.name}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      )}

      {!finished && (
        <div className={`${card} space-y-2`}>
          <h3 className="text-sm font-semibold">Get a hint ({hints.count}/3):</h3>
          <div className="space-y-1.5">
            {hintLabels.map((label, idx) => {
              const enabled = hints.count === idx
              const used = hints.count > idx
              return (
                <button
                  key={label}
                  type="button"
                  disabled={!enabled}
                  onClick={() => revealHint(idx)}
                  className={`w-full rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                    enabled
                      ? 'border-[#a9b665] text-[#a9b665] hover:bg-[#a9b665] hover:text-white'
                      : used
                        ? 'border-[var(--ink-border)] bg-[var(--ink-bg)] text-[var(--ink-muted)] opacity-60'
                        : 'border-[var(--ink-border)] text-[var(--ink-muted)] opacity-45'
                  }`}
                >
                  {used ? `✓ ${label}` : label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>

      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="How to Play Travle"
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">How to Play</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="rounded-md px-2 py-1 text-sm font-semibold text-[var(--ink-muted)] hover:bg-[var(--ink-bg)]"
              >
                ✕
              </button>
            </div>
            <p className="text-sm">
              Name countries to travel from the <b className="text-[#d3869b]">Start Country</b> to the{' '}
              <b className="text-[#7daea3]">End Country</b> in as few guesses as possible.
            </p>
            <div className="space-y-1.5 text-sm">
              <p className="font-semibold">Scoring</p>
              <p>✅ Optimal — next step on the shortest path from the start.</p>
              <p>🟩 Good — on the shortest path, but not yet joined to the start.</p>
              <p>🟧 Close — near the route, keeps you within 1 step.</p>
              <p>🟥 Off route — a detour or different landmass.</p>
              <p className="text-xs text-[var(--ink-muted)]">
                Countries connected to the start appear in warm sand on the map; disconnected guesses appear dark gray.
              </p>
            </div>
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Borders &amp; Connections</p>
              <p className="text-xs text-[var(--ink-muted)]">
                Bridges and tunnels count (Ireland ↔ United Kingdom, Indonesia ↔ Malaysia), while exclaves and remote
                territories do not (Russia doesn’t connect to Poland via Kaliningrad; Spain doesn’t connect to Morocco
                via Ceuta or Melilla).
              </p>
            </div>
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Hints</p>
              <p className="text-xs text-[var(--ink-muted)]">
                Use up to 3 progressive hints: reveal the next country outline, reveal all country outlines, then reveal
                country initials on hover/tap.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
