'use client'

/**
 * Worldle player: six guesses to identify the daily territory from its silhouette. Each guess shows distance in km or
 * miles, an eight-point compass arrow toward the target, and proximity percentage, then logs and shares the result.
 */

import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { WorldlePuzzle } from '@/lib/daily/worldle'
import { logResult } from '@/lib/results'
import {
  WORLDLE_ARROW,
  WORLDLE_COUNTRIES,
  WORLDLE_MAX_GUESSES,
  replayWorldle,
  replayWorldleBonus,
  worldleCountry,
  worldleDirection,
  worldleDistance,
  worldleProximity,
  worldleRunKey,
  worldleShareText,
  worldleSquares,
  type WorldleAttempt,
  type WorldleBonusMoves,
  type WorldleCountry,
} from '@/lib/worldle'
import WorldleBonusPanel from './bonus'

const MAX_SUGGESTIONS = 8

/** Normalizes a territory query for case-insensitive matching. */
function normalizeQuery(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/** Filters unguessed territories matching the query, prioritizing prefix matches. */
function matchingCountries(query: string, guessedCodes: ReadonlySet<string>): WorldleCountry[] {
  const needle = normalizeQuery(query)
  if (!needle) return []
  const starts: WorldleCountry[] = []
  const contains: WorldleCountry[] = []
  for (const country of WORLDLE_COUNTRIES) {
    if (guessedCodes.has(country.code)) continue
    const hay = normalizeQuery(country.name)
    if (hay.startsWith(needle)) starts.push(country)
    else if (hay.includes(needle)) contains.push(country)
  }
  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS)
}

/** Formats a meter distance like the publisher: rounded km, or km times 0.621371 for miles, with no space. */
function formatDistance(meters: number, unit: 'km' | 'mi'): string {
  const value = unit === 'km' ? Math.round(meters / 1000) : Math.round(0.621371 * (meters / 1000))
  return `${value.toLocaleString('en-US')}${unit}`
}

/** Validates a persisted guess list against the target territory and country catalog. */
function restoreGuesses(raw: string | null, targetCode: string): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length > WORLDLE_MAX_GUESSES) return []
    const seen = new Set<string>()
    const valid: string[] = []
    for (const item of parsed) {
      if (typeof item !== 'string') return []
      const country = worldleCountry(item)
      if (!country || seen.has(country.code)) return []
      seen.add(country.code)
      valid.push(country.code)
      if (country.code === targetCode) break
    }
    return valid.length === parsed.length ? valid : []
  } catch {
    return []
  }
}

/** Restores persisted Worldle bonus-round moves from storage, returning an empty object on missing or invalid JSON. */
function restoreBonusMoves(raw: string | null): WorldleBonusMoves {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as WorldleBonusMoves) : {}
  } catch {
    return {}
  }
}

/** Plays a six-guess Worldle edition and syncs the finished score. */
export default function WorldlePlay({ puzzle, dailyDay }: { puzzle: WorldlePuzzle; dailyDay: string }) {
  const key = worldleRunKey(dailyDay)
  const bonusKey = `${key}:bonus`
  const [guesses, setGuesses] = useState<string[] | null>(null)
  const [bonusMoves, setBonusMoves] = useState<WorldleBonusMoves>({})
  const [draft, setDraft] = useState('')
  const [unit, setUnit] = useState<'km' | 'mi'>('km')
  const [highlight, setHighlight] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [failedUrl, setFailedUrl] = useState('')
  const [inputError, setInputError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function syncFromStorage() {
      setGuesses(restoreGuesses(localStorage.getItem(key), puzzle.countryCode))
      setBonusMoves(restoreBonusMoves(localStorage.getItem(bonusKey)))
      setDraft('')
      setHighlight(0)
      setMenuOpen(false)
      setInputError('')
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === bonusKey) syncFromStorage()
    }
    syncFromStorage()
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key, bonusKey, puzzle.countryCode])

  if (!guesses) return <p>Loading sheet…</p>

  const shapeFailed = failedUrl === puzzle.shapeUrl

  const target = worldleCountry(puzzle.countryCode)!
  const guessedSet = new Set(guesses)
  const solved = guessedSet.has(target.code)
  const finished = solved || guesses.length >= WORLDLE_MAX_GUESSES
  const score = solved ? WORLDLE_MAX_GUESSES + 1 - guesses.length : 0

  const attempts: WorldleAttempt[] = guesses.map((code) => {
    const guess = worldleCountry(code)!
    const distance = worldleDistance(guess, target)
    return {
      code: guess.code,
      name: guess.name,
      distance,
      direction: worldleDirection(guess, target),
      proximity: worldleProximity(distance),
    }
  })

  const suggestions = finished ? [] : matchingCountries(draft, guessedSet)
  const activeIndex = Math.min(highlight, Math.max(0, suggestions.length - 1))
  const bonusReplay = finished && puzzle.bonus ? replayWorldleBonus(puzzle.bonus, puzzle.countryCode, bonusMoves) : null
  const bonusEmojis = bonusReplay && typeof bonusReplay !== 'string' ? bonusReplay.emojis : ''
  const share = finished ? worldleShareText(puzzle, guesses, bonusEmojis) : ''

  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'

  /**
   * Persists updated bonus-round moves on this device. They feed the share text only: the main game's result is
   * already saved, and the first result sent for a day is the one that ranks.
   */
  function handleBonusChange(next: WorldleBonusMoves) {
    setBonusMoves(next)
    try {
      localStorage.setItem(bonusKey, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }
  }

  /** Records one territory guess, updates local storage, and logs the final score when complete. */
  function submitCountry(country: WorldleCountry) {
    if (!guesses || finished || guessedSet.has(country.code)) return
    const next = [...guesses, country.code]
    const replayed = replayWorldle(puzzle.countryCode, next)
    if (typeof replayed !== 'string') {
      logResult('worldle', replayed.score, next.length, dailyDay, {
        moves: next,
        solved: replayed.solved,
        sourceDate: puzzle.date,
        puzzleId: String(puzzle.editionId),
        max: WORLDLE_MAX_GUESSES,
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

  /** Submits the highlighted suggestion or an exact name match from the text input. */
  function handleFormSubmit(event: FormEvent) {
    event.preventDefault()
    if (finished) return
    const needle = normalizeQuery(draft)
    if (!needle) {
      setInputError('Type a country or territory name.')
      return
    }
    const exact = WORLDLE_COUNTRIES.find((c) => normalizeQuery(c.name) === needle)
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
    setInputError('No matching territory found.')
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
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="worldle-play">
      <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
        <p>{finished ? 'Finished' : `Guess ${guesses.length + 1}/${WORLDLE_MAX_GUESSES}`}</p>
        <p className="text-sm text-[var(--ink-muted)]">#{puzzle.editionId}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUnit((u) => (u === 'km' ? 'mi' : 'km'))}
            aria-label={`Distance unit: ${unit}. Switch to ${unit === 'km' ? 'miles' : 'kilometers'}`}
            className="rounded-full border border-[var(--ink-border)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink-muted)] hover:border-[var(--game-color)]"
          >
            {unit}
          </button>
          <p className="tabular-nums" data-testid={finished ? 'worldle-result' : undefined}>
            {finished
              ? solved
                ? `${guesses.length}/${WORLDLE_MAX_GUESSES}`
                : `X/${WORLDLE_MAX_GUESSES}`
              : `${score}/6`}
          </p>
        </div>
      </div>

      <div className={`${card} flex flex-col items-center gap-3`}>
        <div className="flex h-48 w-full items-center justify-center rounded-lg border border-[var(--ink-border)] bg-white p-4 sm:h-56">
          {!shapeFailed ? (
            // Publisher silhouettes are hosted on teuteuf's CDN outside Next image domain config.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={puzzle.shapeUrl}
              alt={finished ? `${puzzle.countryName} silhouette` : 'Mystery territory silhouette'}
              loading="eager"
              referrerPolicy="no-referrer"
              onError={() => setFailedUrl(puzzle.shapeUrl)}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <p className="text-sm text-neutral-600">Silhouette unavailable for this territory.</p>
          )}
        </div>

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
                placeholder="Country, territory…"
                aria-label="Guess a country or territory"
                aria-autocomplete="list"
                aria-controls="worldle-suggestions"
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
                id="worldle-suggestions"
                role="listbox"
                aria-label="Matching territories"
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
          <h2 className="text-2xl font-bold">
            {solved ? `${puzzle.countryName} · ${guesses.length}/${WORLDLE_MAX_GUESSES}` : puzzle.countryName}
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            {solved ? `Solved in ${guesses.length} ${guesses.length === 1 ? 'guess' : 'guesses'}.` : 'Out of guesses.'}
          </p>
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

      {finished && puzzle.bonus && (
        <WorldleBonusPanel
          bonus={puzzle.bonus}
          countryCode={puzzle.countryCode}
          countryName={puzzle.countryName}
          date={puzzle.date}
          moves={bonusMoves}
          onChange={handleBonusChange}
        />
      )}

      <ol className={`${card} space-y-2`} aria-label="Guesses">
        {Array.from({ length: WORLDLE_MAX_GUESSES }, (_, i) => {
          const attempt = attempts[i]
          if (!attempt) {
            return (
              <li
                key={i}
                className="flex min-h-10 items-center rounded-lg border border-dashed border-[var(--ink-border)] px-3 text-sm text-[var(--ink-muted)]"
              >
                {i + 1}.
              </li>
            )
          }
          const isHit = attempt.code === target.code
          return (
            <li
              key={attempt.code}
              className={`grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                isHit
                  ? 'border-emerald-600 bg-emerald-600/10 font-semibold'
                  : 'border-[var(--ink-border)] bg-[var(--ink-bg)]'
              }`}
            >
              <span className="truncate font-medium">{attempt.name}</span>
              <span className="text-xs text-[var(--ink-muted)] tabular-nums sm:text-sm">
                {formatDistance(attempt.distance, unit)}
              </span>
              <span aria-label={isHit ? 'Target reached' : `Direction ${attempt.direction}`}>
                {isHit ? '🎉' : WORLDLE_ARROW[attempt.direction]}
              </span>
              <span className="text-right font-semibold tabular-nums" title={worldleSquares(attempt.proximity)}>
                {attempt.proximity}%
              </span>
            </li>
          )
        })}
      </ol>

      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>
    </section>
  )
}
