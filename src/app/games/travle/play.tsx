'use client'

/**
 * Travle player: connects a start country to a target country by guessing intermediate countries within the
 * publisher's guess limit. Marks each guess like travle.earth (✅ shortens the route and joins the start, 🟩 shortens
 * it, 🟧 keeps it within 1, 🟥 otherwise), then logs and shares the completed result.
 */

import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import TravleMap from './TravleMap'
import type { TravlePuzzle } from '@/lib/daily/travle'
import { logResult } from '@/lib/results'
import {
  replayTravle,
  travleCountryName,
  travleProgress,
  travleRunKey,
  travleShareText,
  type TravleMark,
} from '@/lib/travle'

type CountryOption = TravlePuzzle['countries'][number]

const MAX_SUGGESTIONS = 8

const MARK_BADGE: Record<TravleMark, { icon: string; label: string; style: string }> = {
  perfect: { icon: '✅', label: 'Perfect', style: 'border-emerald-600 bg-emerald-600/10' },
  near: { icon: '🟩', label: 'Closer', style: 'border-lime-600 bg-lime-600/10' },
  good: { icon: '🟧', label: 'Close', style: 'border-amber-500 bg-amber-500/10' },
  poor: { icon: '🟥', label: 'Off route', style: 'border-rose-600 bg-rose-600/10' },
}

/** Normalizes a country query for case- and accent-insensitive matching. */
function normalizeQuery(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/** Filters unguessed route countries matching the query, prioritizing prefix matches. */
function matchingCountries(
  countries: readonly CountryOption[],
  query: string,
  guessedCodes: ReadonlySet<string>,
): CountryOption[] {
  const needle = normalizeQuery(query)
  if (!needle) return []
  const starts: CountryOption[] = []
  const contains: CountryOption[] = []
  for (const country of countries) {
    if (guessedCodes.has(country.code)) continue
    const hay = normalizeQuery(country.name)
    if (hay.startsWith(needle)) starts.push(country)
    else if (hay.includes(needle)) contains.push(country)
  }
  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS)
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

/** Plays a dated Travle route and syncs the finished score. */
export default function TravlePlay({ puzzle, dailyDay }: { puzzle: TravlePuzzle; dailyDay: string }) {
  const key = travleRunKey(dailyDay)
  const [guesses, setGuesses] = useState<string[] | null>(null)
  const [draft, setDraft] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [inputError, setInputError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function syncFromStorage() {
      setGuesses(restoreGuesses(localStorage.getItem(key), puzzle))
      setDraft('')
      setHighlight(0)
      setMenuOpen(false)
      setInputError('')
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) syncFromStorage()
    }
    syncFromStorage()
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key, puzzle])

  if (!guesses) return <p>Loading sheet…</p>

  const progress = travleProgress(puzzle, guesses)
  if (typeof progress === 'string') return <p role="alert">{progress}</p>

  const guessedSet = new Set(guesses)
  const finished = progress.solved || guesses.length >= puzzle.maxGuesses
  const suggestions = finished ? [] : matchingCountries(puzzle.countries, draft, guessedSet)
  const activeIndex = Math.min(highlight, Math.max(0, suggestions.length - 1))
  const share = finished ? travleShareText(puzzle, guesses) : ''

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
    const needle = normalizeQuery(draft)
    if (!needle) {
      setInputError('Type a country name.')
      return
    }
    const exact = puzzle.countries.find((c) => normalizeQuery(c.name) === needle)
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

  return (
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="travle-play">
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
          <p className="text-sm text-[var(--ink-muted)]">Today I’d like to go from</p>
          <p className="text-lg font-bold sm:text-xl">
            <span>{puzzle.startName}</span>
            <span className="mx-2 text-[var(--game-color)]" aria-hidden="true">
              →
            </span>
            <span>{puzzle.targetName}</span>
          </p>
          {(puzzle.avoid?.length ?? 0) > 0 && (
            <p className="text-sm text-[var(--ink-muted)]">
              … without going through <b>{puzzle.avoid!.map(travleCountryName).join(' or ')}</b>
            </p>
          )}
          <p className="text-xs text-[var(--ink-muted)]">
            {finished
              ? progress.solved
                ? `Connected in ${guesses.length} ${guesses.length === 1 ? 'country' : 'countries'}.`
                : `Needed ${progress.remaining} more ${progress.remaining === 1 ? 'country' : 'countries'}.`
              : `${puzzle.maxGuesses - guesses.length} guesses remaining`}
          </p>
        </div>

        <TravleMap start={puzzle.start} target={puzzle.target} avoid={puzzle.avoid} attempts={progress.attempts} />

        {!finished && (
          <form onSubmit={handleFormSubmit} className="relative w-full space-y-2">
            <div className="flex gap-2">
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
                placeholder="Enter a country…"
                aria-label="Guess an intermediate country"
                aria-autocomplete="list"
                aria-controls="travle-suggestions"
                aria-expanded={menuOpen && suggestions.length > 0}
                autoComplete="off"
                className="min-h-11 w-full rounded-xl border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3.5 py-2 text-base focus:border-[var(--game-color)] focus:outline-none"
              />
              <button type="submit" className={`${button} shrink-0`}>
                Guess
              </button>
            </div>

            {menuOpen && suggestions.length > 0 && (
              <ul
                id="travle-suggestions"
                role="listbox"
                aria-label="Matching countries"
                className="absolute z-20 max-h-60 w-full overflow-y-auto rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] py-1 shadow-lg"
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
                        idx === activeIndex ? 'bg-[var(--game-color)] text-white' : 'hover:bg-[var(--ink-bg)]'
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
              <p role="alert" className="text-sm text-rose-600">
                {inputError}
              </p>
            )}
          </form>
        )}
      </div>

      {finished && (
        <div className={`${card} space-y-3 text-center`}>
          <h2 className="text-2xl font-bold tabular-nums">
            {progress.solved ? `Solved (+${progress.extra})` : 'Out of guesses'}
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

      {progress.attempts.length > 0 && (
        <ol className={`${card} space-y-2`} aria-label="Guesses">
          {progress.attempts.map((attempt, i) => {
            const badge = MARK_BADGE[attempt.mark]
            return (
              <li
                key={attempt.code}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${badge.style}`}
              >
                <span className="flex min-w-0 items-center gap-2 font-medium">
                  <span aria-hidden="true">{badge.icon}</span>
                  <span className="truncate">
                    {i + 1}. {attempt.name}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-[var(--ink-muted)]">{badge.label}</span>
              </li>
            )
          })}
        </ol>
      )}

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>
    </section>
  )
}
