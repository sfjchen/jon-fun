'use client'

/**
 * Worldle player: six guesses to identify the daily territory from its silhouette. Each guess shows distance in km or
 * miles, an eight-point compass arrow toward the target, and proximity percentage, then logs and shares the result.
 */

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type SyntheticEvent } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { WorldlePuzzle } from '@/lib/daily/worldle'
import { storedStreak } from '@/lib/daily'
import { logResult } from '@/lib/results'
import {
  WORLDLE_ARROW,
  WORLDLE_COUNTRIES,
  WORLDLE_MAX_GUESSES,
  replayWorldle,
  replayWorldleBonus,
  resolveWorldleCountry,
  worldleCountry,
  worldleDirection,
  worldleDistance,
  worldleProximity,
  worldleRunKey,
  worldleShareText,
  worldleRotation,
  WORLDLE_RUN_PREFIX,
  worldleSquares,
  type WorldleAttempt,
  type WorldleBonusMoves,
  type WorldleCountry,
} from '@/lib/worldle'
import WorldleBonusPanel from './bonus'
import './worldle.css'

const MAX_SUGGESTIONS = 8
const PREFS_KEY = 'sfjc_worldle_prefs'

type WorldlePrefs = { unit: 'km' | 'mi'; rotate: boolean; hideImage: boolean }

/** Reads saved Worldle display preferences (distance unit, rotation mode, blind mode). */
function loadPrefs(): WorldlePrefs {
  try {
    const parsed = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<WorldlePrefs> | null
    if (parsed && typeof parsed === 'object') {
      return {
        unit: parsed.unit === 'mi' ? 'mi' : 'km',
        rotate: Boolean(parsed.rotate),
        hideImage: Boolean(parsed.hideImage),
      }
    }
  } catch {}
  return { unit: 'km', rotate: false, hideImage: false }
}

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

/** Stores whether a finished run was won, under its run key, so the share text can count the win streak. */
function markOutcome(key: string, guesses: readonly string[], targetCode: string) {
  const won = guesses.includes(targetCode)
  if (!won && guesses.length < WORLDLE_MAX_GUESSES) return
  try {
    localStorage.setItem(key + ':outcome', won ? 'won' : 'lost')
  } catch {}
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
  const [prefs, setPrefs] = useState<WorldlePrefs>({ unit: 'km', rotate: false, hideImage: false })
  const [copied, setCopied] = useState(false)
  // Replays the shake on the same form, since remounting it would drop the input's focus and close a phone keyboard.
  const formRef = useRef<HTMLFormElement>(null)
  const [highlight, setHighlight] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [failedUrl, setFailedUrl] = useState('')
  const [croppedShape, setCroppedShape] = useState<{ source: string; image: string }>()
  const [inputError, setInputError] = useState('')
  const [hintDismissed, setHintDismissed] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function syncFromStorage() {
      const restored = restoreGuesses(localStorage.getItem(key), puzzle.countryCode)
      // A run rebuilt from another device's saved result marks its outcome here too, for the streak.
      if (restored.length) markOutcome(key, restored, puzzle.countryCode)
      setGuesses(restored)
      setBonusMoves(restoreBonusMoves(localStorage.getItem(bonusKey)))
      setPrefs(loadPrefs())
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
  const fittedShape = croppedShape?.source === puzzle.shapeUrl ? croppedShape.image : undefined

  const target = worldleCountry(puzzle.countryCode)!
  const guessedSet = new Set(guesses)
  const solved = guessedSet.has(target.code)
  const finished = solved || guesses.length >= WORLDLE_MAX_GUESSES
  const rotated = prefs.rotate && !finished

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
  const share = finished
    ? worldleShareText(puzzle, guesses, {
        bonus: bonusEmojis,
        streak: storedStreak(WORLDLE_RUN_PREFIX, dailyDay, (raw) => raw === 'won'),
        hidden: prefs.hideImage,
        rotated: prefs.rotate,
      })
    : ''
  const rotation = worldleRotation(puzzle.date)

  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'worldle-btn'

  /** Updates display preferences and persists them to localStorage. */
  function updatePrefs(patch: Partial<WorldlePrefs>) {
    setPrefs((prev) => {
      const next = { ...prev, ...patch }
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  /** Shows an input validation message and triggers the input shake animation. */
  function showInputError(message: string) {
    setInputError(message)
    const form = formRef.current
    form?.classList.remove('worldle-shake')
    void form?.offsetWidth
    form?.classList.add('worldle-shake')
  }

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
    markOutcome(key, next, puzzle.countryCode)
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

  /** Submits a territory name or alias from the text input. */
  function handleFormSubmit(event: FormEvent) {
    event.preventDefault()
    if (finished) return
    const needle = normalizeQuery(draft)
    if (!needle) {
      showInputError('Type a country or territory name.')
      return
    }
    const exact = resolveWorldleCountry(draft)
    if (exact) {
      if (guessedSet.has(exact.code)) {
        showInputError(`${exact.name} was already guessed.`)
        return
      }
      submitCountry(exact)
      return
    }
    showInputError('No matching territory found.')
  }

  /** Moves through autocomplete suggestions with arrow keys and closes on Escape. */
  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const pick = menuOpen && suggestions[activeIndex]
    if (event.key === 'Enter' && pick && !resolveWorldleCountry(draft)) {
      event.preventDefault()
      setDraft(pick.name)
      setMenuOpen(false)
    } else if (event.key === 'ArrowDown' && suggestions.length > 0) {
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

  /** Crops transparent margins around the silhouette, retaining disjoint parts of the territory. */
  function fitSilhouette({ currentTarget: img }: SyntheticEvent<HTMLImageElement>) {
    const { naturalWidth: width, naturalHeight: height } = img
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx || !width || !height) return
    canvas.width = width
    canvas.height = height
    ctx.drawImage(img, 0, 0)
    const { data } = ctx.getImageData(0, 0, width, height)
    let left = width
    let right = -1
    let top = height
    let bottom = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!data[(y * width + x) * 4 + 3]) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = y
      }
    }
    if (right < left) return

    canvas.width = right - left + 1
    canvas.height = bottom - top + 1
    ctx.drawImage(img, -left, -top)
    setCroppedShape({ source: puzzle.shapeUrl, image: canvas.toDataURL() })
  }

  return (
    <section className="worldle-board mx-auto w-full max-w-xl space-y-3" data-testid="worldle-play">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ink-border)] pb-2">
        <div className="w-16" />
        <p className="worldle-heading flex items-center gap-0.5 text-xl font-black tracking-tight sm:text-2xl">
          <span>W</span>
          <svg width="22" height="22" viewBox="0 0 24 24" className="inline-block shrink-0" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#60a5fa" stroke="#0f172a" strokeWidth="1.5" />
            <path d="M7 8c2-2 5-1 6 1s3 1 4 3c1 2-1 5-3 6-2 1-4 0-5-2s-4-2-4-4 1-3 2-4Z" fill="#22c55e" />
          </svg>
          <span>R</span>
          <span className="text-[#16a34a]">L</span>
          <span>DLE</span>
        </p>
        <div className="flex w-16 items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => updatePrefs({ unit: prefs.unit === 'km' ? 'mi' : 'km' })}
            aria-label={`Distance unit: ${prefs.unit}. Switch to ${prefs.unit === 'km' ? 'miles' : 'kilometers'}`}
            className="tap-pad relative rounded-full border border-[var(--ink-border)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)] hover:border-[var(--game-color)]"
          >
            {prefs.unit}
          </button>
          <button
            type="button"
            aria-pressed={prefs.rotate}
            onClick={() => updatePrefs({ rotate: !prefs.rotate })}
            aria-label="Toggle rotated silhouette"
            title="Rotate silhouette"
            className={`tap-pad relative rounded-full border px-1.5 py-0.5 text-[11px] font-semibold ${
              prefs.rotate
                ? 'border-[var(--game-color)] text-[var(--game-color)]'
                : 'border-[var(--ink-border)] text-[var(--ink-muted)]'
            }`}
          >
            ↻
          </button>
          <button
            type="button"
            aria-pressed={prefs.hideImage}
            onClick={() => updatePrefs({ hideImage: !prefs.hideImage })}
            aria-label="Toggle blind mode (hide silhouette)"
            title="Blind mode (hide silhouette)"
            className={`tap-pad relative rounded-full border px-1.5 py-0.5 text-[11px] font-semibold ${
              prefs.hideImage
                ? 'border-[var(--game-color)] text-[var(--game-color)]'
                : 'border-[var(--ink-border)] text-[var(--ink-muted)]'
            }`}
          >
            {prefs.hideImage ? '🙈' : '👁'}
          </button>
        </div>
      </div>

      <div className="flex flex-col items-center gap-3">
        <div className="worldle-silhouette-box flex h-52 w-full items-center justify-center overflow-hidden sm:h-64">
          {prefs.hideImage && !finished ? (
            <p className="text-sm text-[var(--ink-muted)]">Silhouette hidden (Blind mode)</p>
          ) : !shapeFailed ? (
            // Publisher silhouettes are hosted on teuteuf's CDN outside Next image domain config.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={fittedShape ?? puzzle.shapeUrl}
              alt={finished ? `${puzzle.countryName} silhouette` : 'Mystery territory silhouette'}
              loading="eager"
              crossOrigin="anonymous"
              referrerPolicy="no-referrer"
              onLoad={fittedShape ? undefined : fitSilhouette}
              onError={() => setFailedUrl(puzzle.shapeUrl)}
              data-rotated={rotated}
              style={{
                transform: rotated ? `rotate(${rotation.angle}deg) scale(${0.75 * rotation.scale})` : 'rotate(0deg)',
              }}
              className="worldle-silhouette-img transition-transform duration-500 motion-reduce:transition-none"
            />
          ) : (
            <p className="text-sm text-[var(--ink-muted)]">Silhouette unavailable for this territory.</p>
          )}
        </div>

        {!finished && (
          <form ref={formRef} onSubmit={handleFormSubmit} className="relative w-full space-y-2">
            <div className="flex gap-2">
              <div className="relative flex-1">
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
                  placeholder="Country, territory..."
                  aria-label="Guess a country or territory"
                  aria-autocomplete="list"
                  aria-controls="worldle-suggestions"
                  aria-expanded={menuOpen && suggestions.length > 0}
                  autoComplete="off"
                  className="min-h-11 w-full rounded-[10px] border-2 border-[#84cc16] bg-white py-2 pr-10 pl-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#65a30d] focus:outline-none dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                />
                <button
                  type="button"
                  aria-label="Pick a random territory"
                  title="Random territory"
                  onClick={() => {
                    const pool = WORLDLE_COUNTRIES.filter((c) => !guessedSet.has(c.code))
                    const pick = pool[Math.floor(Math.random() * pool.length)]
                    if (pick) {
                      setDraft(pick.name)
                      setMenuOpen(false)
                      setInputError('')
                    }
                  }}
                  className="tap-pad absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  🎲
                </button>
              </div>
              <button
                type="submit"
                className={`${button}${draft.trim() ? ' worldle-btn--active' : ''} shrink-0`}
              >
                <span aria-hidden="true">🌐</span>
                <span>Guess</span>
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
                      onClick={() => {
                        setDraft(country.name)
                        setMenuOpen(false)
                      }}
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

      {!finished && guesses.length === 0 && !hintDismissed && (
        <div className="flex items-start justify-between gap-2 rounded-lg bg-amber-100 px-3 py-2 text-xs text-slate-800">
          <p>
            <span aria-hidden="true">💡 </span>
            Can you guess the country (or territory) from its shape? Type your answer above.
          </p>
          <button
            type="button"
            onClick={() => setHintDismissed(true)}
            aria-label="Dismiss hint"
            className="tap-pad relative shrink-0 px-1 font-bold text-slate-500 hover:text-slate-800"
          >
            ×
          </button>
        </div>
      )}

      {finished && (
        <div className={`${card} space-y-3 text-center`}>
          <h2 className="worldle-heading text-2xl font-bold">
            {puzzle.countryName}{' '}
            <span className="tabular-nums" data-testid="worldle-result">
              {solved ? `${guesses.length}/${WORLDLE_MAX_GUESSES}` : `X/${WORLDLE_MAX_GUESSES}`}
            </span>
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            {solved ? `Solved in ${guesses.length} ${guesses.length === 1 ? 'guess' : 'guesses'}.` : 'Out of guesses.'}
          </p>
          <p className="text-sm text-[var(--ink-muted)]">
            <SavedNote />
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              className={button}
              data-hotkey="s"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(share)
                  setCopied(true)
                  setNotice('Result copied.')
                  setTimeout(() => setCopied(false), 2000)
                } catch {
                  setNotice(share)
                }
              }}
            >
              {copied ? 'Copied ✓' : 'Share result'}
            </button>
            <a
              href={`https://www.google.com/maps/place/${encodeURIComponent(puzzle.countryName)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-full border border-[var(--ink-border)] px-4 py-2 text-sm font-semibold hover:border-[var(--game-color)]"
            >
              View on Google Maps
            </a>
          </div>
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

      <ol className="space-y-1.5" aria-label="Guesses">
        {Array.from({ length: WORLDLE_MAX_GUESSES }, (_, i) => {
          const attempt = attempts[i]
          if (!attempt) {
            const isCurrent = !finished && i === attempts.length
            return (
              <li
                key={i}
                className={`flex min-h-8 items-center justify-center rounded-md px-3 text-xs font-bold tracking-wider uppercase ${
                  isCurrent
                    ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    : 'border border-dashed border-slate-300 bg-slate-50 text-transparent dark:border-slate-700 dark:bg-slate-800/50'
                }`}
              >
                {isCurrent ? `GUESS ${i + 1} / ${WORLDLE_MAX_GUESSES}` : `${i + 1}.`}
              </li>
            )
          }
          const isHit = attempt.code === target.code
          return (
            <li
              key={attempt.code}
              className={`worldle-row-in grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                isHit
                  ? 'border-emerald-600 bg-emerald-600/10 font-semibold'
                  : 'border-[var(--ink-border)] bg-[var(--ink-bg)]'
              }`}
            >
              <span className="truncate font-medium">{attempt.name}</span>
              <span className="text-xs text-[var(--ink-muted)] tabular-nums sm:text-sm">
                {formatDistance(attempt.distance, prefs.unit)}
              </span>
              <span aria-label={isHit ? 'Target reached' : `Direction ${attempt.direction}`}>
                {isHit ? '🎉' : WORLDLE_ARROW[attempt.direction]}
              </span>
              <span className="text-right font-semibold tabular-nums">
                <span className="mr-1.5 hidden text-xs sm:inline" aria-hidden="true">
                  {worldleSquares(attempt.proximity)}
                </span>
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
