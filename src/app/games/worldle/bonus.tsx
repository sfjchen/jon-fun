'use client'

/**
 * Renders and manages Worldle's post-game bonus rounds, persisting raw bonus moves locally and reporting
 * completed bonus emojis and move payloads back to the main Worldle player.
 */

import { useState, type FormEvent } from 'react'
import type { WorldleBonus } from '@/lib/publisher-editions/formats'
import {
  WORLDLE_CAPITAL_EXCLUDED,
  WORLDLE_CAPITAL_NAME_MAX_GUESSES,
  WORLDLE_COUNTRIES,
  WORLDLE_EMBLEM_MAX_GUESSES,
  WORLDLE_FLAG_MAX_GUESSES,
  WORLDLE_GDP_BRACKETS,
  WORLDLE_GDP_NUMBER_MAX_GUESSES,
  WORLDLE_LANDMARK_MAX_GUESSES,
  WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES,
  replayWorldleBonus,
  resolveWorldleCountry,
  worldleAngularDiff,
  worldleCapitalPinpointMaxGuesses,
  worldleCityIndex,
  worldleCountry,
  worldleNeighboursMaxGuesses,
  worldleOrientationDistanceToleranceKm,
  worldleOrientationMaxDistanceKm,
  type WorldleBonusMoves,
} from '@/lib/worldle'

type RoundId =
  | 'neighbours'
  | 'capital'
  | 'orientation'
  | 'flag'
  | 'trivia'
  | 'landmark'
  | 'emblem'
  | 'spokenLanguages'
  | 'gdp'
  | 'populationCurrency'
  | 'populousCities'
  | 'area'

const ROUND_META: readonly { id: RoundId; label: string; emoji: string }[] = [
  { id: 'neighbours', label: 'Neighbours', emoji: '🧭' },
  { id: 'capital', label: 'Capital', emoji: '⭐' },
  { id: 'orientation', label: 'Orientation', emoji: '🗺️' },
  { id: 'flag', label: 'Flag', emoji: '🚩' },
  { id: 'trivia', label: 'Trivia', emoji: '🧠' },
  { id: 'landmark', label: 'Landmark', emoji: '🗿' },
  { id: 'emblem', label: 'Emblem', emoji: '🛡️' },
  { id: 'spokenLanguages', label: 'Languages', emoji: '🔤' },
  { id: 'gdp', label: 'GDP', emoji: '💰' },
  { id: 'populationCurrency', label: 'Pop. & Currency', emoji: '👫' },
  { id: 'populousCities', label: 'Cities', emoji: '🏙' },
  { id: 'area', label: 'Area', emoji: '📐' },
]

/** Formats camelCase trivia keys into readable labels. */
function humanizeKey(key: string): string {
  const spaced = key.replace(/([A-Z])/g, ' $1').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase()
}

/** Deterministically orders an array by a string seed so choices never leak the answer position. */
function seededOrder<T>(items: readonly T[], seed: string, keyFn: (item: T) => string): T[] {
  return [...items].sort((a, b) => {
    const ha = hashStr(seed + ':' + keyFn(a))
    const hb = hashStr(seed + ':' + keyFn(b))
    return ha - hb
  })
}

/** Computes a simple 32-bit FNV-1a hash for deterministic UI ordering. */
function hashStr(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Renders a publisher CDN image with an automatic fallback URL or text badge on error. */
function CdnImage({
  src,
  fallbackSrc,
  alt,
  className,
}: {
  src: string
  fallbackSrc?: string | undefined
  alt: string
  className?: string | undefined
}) {
  const [step, setStep] = useState<0 | 1 | 2>(0)
  if (step === 2) {
    return (
      <div className="flex h-full w-full items-center justify-center text-xs text-[var(--ink-muted)]">
        Image unavailable
      </div>
    )
  }
  const activeSrc = step === 1 && fallbackSrc ? fallbackSrc : src
  return (
    // Publisher bonus assets live on teuteuf's CDN outside Next image domain config.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setStep((s) => (s === 0 && fallbackSrc ? 1 : 2))}
      className={className}
    />
  )
}

/** Renders the Neighbours bonus round where players name all bordering territories. */
function NeighboursRound({
  targets,
  targetCode,
  guesses,
  onChange,
}: {
  targets: readonly string[]
  targetCode: string
  guesses: readonly string[]
  onChange: (next: string[]) => void
}) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const targetSet = new Set(targets.map((c) => c.toUpperCase()))
  const maxTries = worldleNeighboursMaxGuesses(targetSet.size)
  const guessedSet = new Set(guesses)
  const hits = guesses.filter((c) => targetSet.has(c)).length
  const done = hits === targetSet.size || guesses.length >= maxTries

  const needle = draft.trim().toLowerCase()
  const suggestions =
    !done && needle
      ? WORLDLE_COUNTRIES.filter(
          (c) => c.code !== targetCode && !guessedSet.has(c.code) && c.name.toLowerCase().includes(needle),
        ).slice(0, 6)
      : []

  function pick(code: string) {
    if (done || guessedSet.has(code) || code === targetCode) return
    onChange([...guesses, code])
    setDraft('')
    setError('')
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (done) return
    const chosen = resolveWorldleCountry(draft)
    if (!chosen) {
      setError('No matching territory found.')
      return
    }
    if (guessedSet.has(chosen.code)) {
      setError(`${chosen.name} was already guessed.`)
      return
    }
    if (chosen.code === targetCode) {
      setError('Guess a neighbouring territory.')
      return
    }
    pick(chosen.code)
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--ink-muted)]">
        Find all {targetSet.size} neighbouring {targetSet.size === 1 ? 'territory' : 'territories'} ({guesses.length}/
        {maxTries} tries).
      </p>
      {!done && (
        <form onSubmit={submit} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                setError('')
              }}
              placeholder="Neighbouring territory…"
              aria-label="Guess a neighbouring territory"
              className="min-h-10 w-full rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3 text-sm"
            />
            <button
              type="submit"
              className="min-h-10 shrink-0 rounded-lg bg-[var(--game-color)] px-4 text-sm font-semibold text-white"
            >
              Guess
            </button>
          </div>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setDraft(c.name)}
                  className="rounded-md border border-[var(--ink-border)] bg-[var(--ink-bg)] px-2.5 py-1 text-xs hover:border-[var(--game-color)]"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
          {error && <p className="text-xs text-rose-600">{error}</p>}
        </form>
      )}
      <div className="flex flex-wrap gap-1.5">
        {guesses.map((code) => {
          const hit = targetSet.has(code)
          const name = worldleCountry(code)?.name ?? code
          return (
            <span
              key={code}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                hit
                  ? 'border-emerald-600 bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              {name}
            </span>
          )
        })}
      </div>
      {done && hits < targetSet.size && (
        <p className="text-xs text-[var(--ink-muted)]">
          Missed:{' '}
          {[...targetSet]
            .filter((c) => !guessedSet.has(c))
            .map((c) => worldleCountry(c)?.name ?? c)
            .join(', ')}
        </p>
      )}
    </div>
  )
}

/** Renders the Capital bonus round (name input and optional pinpoint selection). */
function CapitalRound({
  capital,
  countryName,
  seed,
  moves,
  onChange,
}: {
  capital: NonNullable<WorldleBonus['capital']>
  countryName: string
  seed: string
  moves: NonNullable<WorldleBonusMoves['capital']>
  onChange: (next: NonNullable<WorldleBonusMoves['capital']>) => void
}) {
  const [draft, setDraft] = useState('')
  const names = moves.names ?? []
  const accepted = new Set(capital.capitals.map((c) => c.index))
  const nameSolved = names.some((n) => accepted.has(worldleCityIndex(n) ?? -1))
  const nameDone = nameSolved || names.length >= WORLDLE_CAPITAL_NAME_MAX_GUESSES

  const pinpoint = capital.pinpoint
  const pins = moves.pins ?? []
  const rightSet = new Set(pinpoint?.rightIds ?? [])
  const maxPins = worldleCapitalPinpointMaxGuesses(capital.capitals.length)
  const pinHits = pins.filter((id) => rightSet.has(id)).length
  const pinDone = !pinpoint || pinHits === rightSet.size || pins.length >= maxPins
  const orderedPins = pinpoint
    ? seededOrder([...pinpoint.rightIds, ...pinpoint.wrongIds], seed + ':pins', (id) => id)
    : []

  function submitName(e: FormEvent) {
    e.preventDefault()
    const index = worldleCityIndex(draft)
    if (nameDone || index === undefined || names.some((name) => worldleCityIndex(name) === index)) return
    onChange({ ...moves, names: [...names, draft.trim()] })
    setDraft('')
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-medium">
          1. Name a capital of {countryName} ({names.length}/{WORLDLE_CAPITAL_NAME_MAX_GUESSES} tries)
        </p>
        {!nameDone && (
          <form onSubmit={submitName} className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Capital city…"
              aria-label="Guess the capital city"
              className="min-h-10 w-full rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3 text-sm"
            />
            <button
              type="submit"
              className="min-h-10 shrink-0 rounded-lg bg-[var(--game-color)] px-4 text-sm font-semibold text-white"
            >
              Guess
            </button>
          </form>
        )}
        {names.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {names.map((n, i) => {
              const hit = accepted.has(worldleCityIndex(n) ?? -1)
              return (
                <span
                  key={i}
                  className={`rounded-full border px-2.5 py-1 text-xs ${
                    hit ? 'border-emerald-600 bg-emerald-600/15' : 'border-[var(--ink-border)] bg-[var(--ink-bg)]'
                  }`}
                >
                  {n}
                </span>
              )
            })}
          </div>
        )}
        {nameDone && (
          <p className="text-xs text-[var(--ink-muted)]">
            Capital{capital.capitals.length > 1 ? 's' : ''}: {capital.capitals.map((c) => c.name).join(', ')}
          </p>
        )}
      </div>

      {pinpoint && (
        <div className="space-y-2 border-t border-[var(--ink-border)] pt-3">
          <p className="text-sm font-medium">
            2. Pinpoint {rightSet.size === 1 ? 'the capital pin' : `all ${rightSet.size} capital pins`} ({pins.length}/
            {maxPins} tries)
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {orderedPins.map((id, idx) => {
              const picked = pins.includes(id)
              const isRight = rightSet.has(id)
              return (
                <button
                  key={id}
                  type="button"
                  disabled={!nameDone || pinDone || picked}
                  onClick={() => onChange({ ...moves, pins: [...pins, id] })}
                  className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    picked
                      ? isRight
                        ? 'border-emerald-600 bg-emerald-600/15'
                        : 'border-rose-500/40 bg-rose-500/10'
                      : pinDone && isRight
                        ? 'border-dashed border-emerald-600/60'
                        : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                  }`}
                >
                  Pin {idx + 1}
                  {picked ? (isRight ? ' ✓' : ' ✕') : ''}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/** Renders the Orientation bonus round for capital-to-capital bearing and distance. */
function OrientationRound({
  orientation,
  moves,
  onChange,
}: {
  orientation: NonNullable<WorldleBonus['orientation']>
  moves: NonNullable<WorldleBonusMoves['orientation']>
  onChange: (next: NonNullable<WorldleBonusMoves['orientation']>) => void
}) {
  const [angleDraft, setAngleDraft] = useState(moves.directionAngle !== undefined ? String(moves.directionAngle) : '0')
  const [kmDraft, setKmDraft] = useState(moves.distanceKm !== undefined ? String(moves.distanceKm) : '')

  const dirSubmitted = moves.directionAngle !== undefined
  const dirOk = dirSubmitted && worldleAngularDiff(moves.directionAngle!, orientation.targetBearingDeg) <= 36
  const distSubmitted = moves.distanceKm !== undefined
  const tol = worldleOrientationDistanceToleranceKm(orientation.targetDistanceKm)
  const maxKm = worldleOrientationMaxDistanceKm(orientation.targetDistanceKm)
  const distOk = distSubmitted && Math.abs(moves.distanceKm! - orientation.targetDistanceKm) <= tol

  function submitAngle(e: FormEvent) {
    e.preventDefault()
    if (dirSubmitted) return
    const val = Number(angleDraft)
    if (!Number.isFinite(val)) return
    const clamped = Math.max(0, Math.min(360, Math.round(val)))
    onChange({ ...moves, directionAngle: clamped })
  }

  function submitDistance(e: FormEvent) {
    e.preventDefault()
    if (!dirSubmitted || distSubmitted || !kmDraft.trim()) return
    const val = Number(kmDraft)
    if (!Number.isFinite(val) || val < 0 || val > maxKm) return
    onChange({ ...moves, distanceKm: Math.round(val) })
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-muted)]">
        From <strong>{orientation.fromCapitalName}</strong> to <strong>{orientation.toCapitalName}</strong> (
        {orientation.toCountryName}).
      </p>

      <form onSubmit={submitAngle} className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span>1. Bearing (0° N · 90° E · 180° S · 270° W)</span>
          <span className="font-semibold tabular-nums">{angleDraft}°</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={359}
            disabled={dirSubmitted}
            value={Number(angleDraft) || 0}
            onChange={(e) => setAngleDraft(e.target.value)}
            aria-label="Direction angle in degrees"
            className="w-full"
          />
          {!dirSubmitted && (
            <button
              type="submit"
              className="min-h-9 shrink-0 rounded-lg bg-[var(--game-color)] px-3 text-xs font-semibold text-white"
            >
              Lock
            </button>
          )}
        </div>
        {dirSubmitted && (
          <p className={`text-xs ${dirOk ? 'text-emerald-600' : 'text-rose-600'}`}>
            {dirOk ? 'Within 36°!' : 'Outside 36°.'} Target bearing: {orientation.targetBearingDeg}°.
          </p>
        )}
      </form>

      <form onSubmit={submitDistance} className="space-y-2 border-t border-[var(--ink-border)] pt-3">
        <label className="block text-sm">2. Distance (km, ±{tol} km tolerance)</label>
        <div className="flex gap-2">
          <input
            type="number"
            min={0}
            max={maxKm}
            disabled={!dirSubmitted || distSubmitted}
            value={kmDraft}
            onChange={(e) => setKmDraft(e.target.value)}
            placeholder="Distance in km…"
            aria-label="Distance in kilometers"
            className="min-h-10 w-full rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3 text-sm"
          />
          {!distSubmitted && (
            <button
              type="submit"
              disabled={!dirSubmitted}
              className="min-h-10 shrink-0 rounded-lg bg-[var(--game-color)] px-4 text-sm font-semibold text-white"
            >
              Lock
            </button>
          )}
        </div>
        {distSubmitted && (
          <p className={`text-xs ${distOk ? 'text-emerald-600' : 'text-rose-600'}`}>
            {distOk ? 'Within tolerance!' : 'Missed.'} Actual distance:{' '}
            {orientation.targetDistanceKm.toLocaleString('en-US')} km.
          </p>
        )}
      </form>
    </div>
  )
}

/** Renders the Flag or Emblem 8-choice image grid round. */
function VisualChoiceRound({
  kind,
  choices,
  targetCode,
  maxTries,
  guesses,
  onChange,
}: {
  kind: 'flag' | 'emblem'
  choices: readonly string[]
  targetCode: string
  maxTries: number
  guesses: readonly string[]
  onChange: (next: string[]) => void
}) {
  const solved = guesses.includes(targetCode)
  const done = solved || guesses.length >= maxTries
  const folder = kind === 'flag' ? 'flags' : 'shields'

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--ink-muted)]">
        Pick the {kind === 'flag' ? 'flag' : 'coat of arms / emblem'} ({guesses.length}/{maxTries} tries).
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {choices.map((code) => {
          const picked = guesses.includes(code)
          const isHit = code === targetCode
          return (
            <button
              key={code}
              type="button"
              disabled={done || picked}
              onClick={() => onChange([...guesses, code])}
              aria-label={`${kind} option ${code}`}
              className={`flex h-20 items-center justify-center rounded-lg border p-2 transition ${
                picked
                  ? isHit
                    ? 'border-emerald-600 bg-emerald-600/15'
                    : 'border-rose-500/40 bg-rose-500/10 opacity-60'
                  : done && isHit
                    ? 'border-dashed border-emerald-600 bg-emerald-600/10'
                    : 'border-[var(--ink-border)] bg-white hover:border-[var(--game-color)]'
              }`}
            >
              <CdnImage
                src={`https://cdn-assets.teuteuf.fr/data/common/${folder}/${code.toLowerCase()}.svg`}
                alt={`${kind} ${code}`}
                className="max-h-full max-w-full object-contain"
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Renders the Trivia round (facts, general, history; 2 of 3 passes). */
function TriviaRound({
  trivia,
  countryName,
  moves,
  onChange,
}: {
  trivia: NonNullable<WorldleBonus['trivia']>
  countryName: string
  moves: NonNullable<WorldleBonusMoves['trivia']>
  onChange: (next: NonNullable<WorldleBonusMoves['trivia']>) => void
}) {
  const keys = (['facts', 'general', 'history'] as const).filter((k) => Boolean(trivia[k]))
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-muted)]">Answer at least 2 questions correctly to pass.</p>
      {keys.map((key) => {
        const q = trivia[key]!
        const picked = moves[key]
        const locked = keys.slice(0, keys.indexOf(key)).some((previous) => moves[previous] === undefined)
        const prompt = q.question ?? `Which statement is ${q.mode === 'false' ? 'FALSE' : 'TRUE'} about ${countryName}?`
        return (
          <div key={key} className="space-y-2 border-t border-[var(--ink-border)] pt-3 first:border-t-0 first:pt-0">
            <p className="text-sm font-medium">{prompt}</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {q.choices.map((choice) => {
                const isPicked = picked === choice
                const isAnswer = choice === q.answer
                const label = key === 'facts' && !q.question ? humanizeKey(choice) : choice
                return (
                  <button
                    key={choice}
                    type="button"
                    disabled={locked || picked !== undefined}
                    onClick={() => onChange({ ...moves, [key]: choice })}
                    className={`min-h-10 rounded-lg border px-3 py-2 text-left text-xs font-medium ${
                      picked !== undefined
                        ? isAnswer
                          ? 'border-emerald-600 bg-emerald-600/15'
                          : isPicked
                            ? 'border-rose-500/40 bg-rose-500/10'
                            : 'border-[var(--ink-border)] opacity-60'
                        : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Renders the Landmark bonus round (4-photo pick and 8-name pick). */
function LandmarkRound({
  landmark,
  moves,
  onChange,
}: {
  landmark: NonNullable<WorldleBonus['landmark']>
  moves: NonNullable<WorldleBonusMoves['landmark']>
  onChange: (next: NonNullable<WorldleBonusMoves['landmark']>) => void
}) {
  const imgGuesses = moves.imageCodes ?? []
  const imgSolved = imgGuesses.includes(landmark.landmarkCode)
  const imgDone = imgSolved || imgGuesses.length >= WORLDLE_LANDMARK_MAX_GUESSES

  const nameGuesses = moves.names ?? []
  const ansNorm = landmark.name.trim().toLowerCase()
  const nameSolved = nameGuesses.some((n) => n.trim().toLowerCase() === ansNorm)
  const nameDone = nameSolved || nameGuesses.length >= WORLDLE_LANDMARK_MAX_GUESSES

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-medium">
          1. Pick the landmark photo ({imgGuesses.length}/{WORLDLE_LANDMARK_MAX_GUESSES} tries)
        </p>
        <div className="grid grid-cols-2 gap-2">
          {landmark.imageChoices.map((c) => {
            const picked = imgGuesses.includes(c.landmarkCode)
            const isHit = c.landmarkCode === landmark.landmarkCode
            return (
              <button
                key={c.landmarkCode}
                type="button"
                disabled={imgDone || picked}
                onClick={() => onChange({ ...moves, imageCodes: [...imgGuesses, c.landmarkCode] })}
                className={`relative h-28 overflow-hidden rounded-lg border ${
                  picked
                    ? isHit
                      ? 'border-emerald-600 ring-2 ring-emerald-600'
                      : 'border-rose-500/50 opacity-50'
                    : imgDone && isHit
                      ? 'border-emerald-600 ring-2 ring-emerald-600/60'
                      : 'border-[var(--ink-border)] hover:border-[var(--game-color)]'
                }`}
              >
                <CdnImage
                  src={`https://cdn-assets.teuteuf.fr/data/common/landmarks/${c.landmarkCode}/${c.imageCode}.webp`}
                  fallbackSrc={`https://cdn-assets.teuteuf.fr/data/common/landmarks/${c.landmarkCode}/${c.imageCode}.jpg`}
                  alt={`Landmark option ${c.landmarkCode}`}
                  className="h-full w-full object-cover"
                />
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-2 border-t border-[var(--ink-border)] pt-3">
        <p className="text-sm font-medium">
          2. Name the landmark ({nameGuesses.length}/{WORLDLE_LANDMARK_MAX_GUESSES} tries)
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {landmark.nameChoices.map((c) => {
            const picked = nameGuesses.includes(c.name)
            const isHit = c.name.trim().toLowerCase() === ansNorm
            return (
              <button
                key={c.landmarkCode}
                type="button"
                disabled={!imgDone || nameDone || picked}
                onClick={() => onChange({ ...moves, names: [...nameGuesses, c.name] })}
                className={`min-h-10 rounded-lg border px-3 py-2 text-left text-xs font-medium ${
                  picked
                    ? isHit
                      ? 'border-emerald-600 bg-emerald-600/15'
                      : 'border-rose-500/40 bg-rose-500/10 opacity-60'
                    : nameDone && isHit
                      ? 'border-dashed border-emerald-600 bg-emerald-600/10'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                }`}
              >
                {c.name}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Renders the Spoken Languages round (2 language picks + phrase matching). */
function SpokenLanguagesRound({
  data,
  seed,
  moves,
  onChange,
}: {
  data: NonNullable<WorldleBonus['spokenLanguages']>
  seed: string
  moves: NonNullable<WorldleBonusMoves['spokenLanguages']>
  onChange: (next: NonNullable<WorldleBonusMoves['spokenLanguages']>) => void
}) {
  const [selectedPhrases, setSelectedPhrases] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const p of moves.phrases ?? []) init[p.languageCode] = p.phrase
    return init
  })

  const targetCodes = new Set(data.languages.map((l) => l.code))
  const spoken = moves.spoken ?? []
  const hits = spoken.filter((c) => targetCodes.has(c)).length
  const spokenDone = hits === targetCodes.size || spoken.length >= WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES
  const hasPhrases = data.languages.every((l) => Boolean(l.phrase))
  const phraseList = hasPhrases
    ? seededOrder(
        data.languages.map((l) => l.phrase!),
        seed + ':phrases',
        (p) => p,
      )
    : []
  const phrasesLocked = (moves.phrases?.length ?? 0) === 2

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-medium">
          1. Pick the 2 spoken languages ({spoken.length}/{WORLDLE_LANGUAGE_SPOKEN_MAX_GUESSES} tries)
        </p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {data.choices.map((c) => {
            const picked = spoken.includes(c.code)
            const isHit = targetCodes.has(c.code)
            return (
              <button
                key={c.code}
                type="button"
                disabled={spokenDone || picked}
                onClick={() => onChange({ ...moves, spoken: [...spoken, c.code] })}
                className={`min-h-10 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  picked
                    ? isHit
                      ? 'border-emerald-600 bg-emerald-600/15'
                      : 'border-rose-500/40 bg-rose-500/10 opacity-60'
                    : spokenDone && isHit
                      ? 'border-dashed border-emerald-600 bg-emerald-600/10'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                }`}
              >
                {c.name}
              </button>
            )
          })}
        </div>
      </div>

      {/* The phrase stage names both languages, so it opens once the pick stage is over. */}
      {hasPhrases && spokenDone && (
        <div className="space-y-2 border-t border-[var(--ink-border)] pt-3">
          <p className="text-sm font-medium">2. Match each language to its &ldquo;My name is&rdquo; phrase</p>
          <div className="space-y-2">
            {data.languages.map((lang) => (
              <div key={lang.code} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">{lang.name}</span>
                <div className="flex gap-1.5">
                  {phraseList.map((phrase) => {
                    const active = selectedPhrases[lang.code] === phrase
                    const isRight = phrasesLocked && lang.phrase === phrase
                    return (
                      <button
                        key={phrase}
                        type="button"
                        disabled={phrasesLocked}
                        onClick={() => setSelectedPhrases((prev) => ({ ...prev, [lang.code]: phrase }))}
                        className={`rounded-lg border px-2.5 py-1 text-xs ${
                          phrasesLocked
                            ? isRight
                              ? 'border-emerald-600 bg-emerald-600/15'
                              : active
                                ? 'border-rose-500/40 bg-rose-500/10'
                                : 'border-[var(--ink-border)] opacity-60'
                            : active
                              ? 'border-[var(--game-color)] bg-[var(--game-color)] text-white'
                              : 'border-[var(--ink-border)] bg-[var(--ink-bg)]'
                        }`}
                      >
                        {phrase}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          {!phrasesLocked && (
            <button
              type="button"
              disabled={data.languages.some((l) => !selectedPhrases[l.code])}
              onClick={() =>
                onChange({
                  ...moves,
                  phrases: data.languages.map((l) => ({
                    languageCode: l.code,
                    phrase: selectedPhrases[l.code]!,
                  })),
                })
              }
              className="min-h-9 rounded-lg bg-[var(--game-color)] px-4 text-xs font-semibold text-white disabled:opacity-40"
            >
              Submit phrases
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Renders the GDP per capita bracket and highest-GDP neighbour comparison round. */
function GdpRound({
  gdp,
  moves,
  onChange,
}: {
  gdp: NonNullable<WorldleBonus['gdp']>
  moves: NonNullable<WorldleBonusMoves['gdp']>
  onChange: (next: NonNullable<WorldleBonusMoves['gdp']>) => void
}) {
  const brackets = moves.brackets ?? []
  const bracketSolved = brackets.includes(gdp.bracket)
  const bracketDone = bracketSolved || brackets.length >= WORLDLE_GDP_NUMBER_MAX_GUESSES

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-medium">
          1. GDP per capita bracket ({brackets.length}/{WORLDLE_GDP_NUMBER_MAX_GUESSES} tries)
        </p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {WORLDLE_GDP_BRACKETS.map((b) => {
            const picked = brackets.includes(b)
            const isHit = b === gdp.bracket
            return (
              <button
                key={b}
                type="button"
                disabled={bracketDone || picked}
                onClick={() => onChange({ ...moves, brackets: [...brackets, b] })}
                className={`min-h-10 rounded-lg border px-2 py-1.5 text-xs font-medium ${
                  picked
                    ? isHit
                      ? 'border-emerald-600 bg-emerald-600/15'
                      : 'border-rose-500/40 bg-rose-500/10 opacity-60'
                    : bracketDone && isHit
                      ? 'border-dashed border-emerald-600 bg-emerald-600/10'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                }`}
              >
                {b}
              </button>
            )
          })}
        </div>
        {bracketDone && (
          <p className="text-xs text-[var(--ink-muted)]">
            Actual GDP per capita: ${gdp.perCapita.toLocaleString('en-US')}
          </p>
        )}
      </div>

      {gdp.comparisonCountries && gdp.highestCode && (
        <div className="space-y-2 border-t border-[var(--ink-border)] pt-3">
          <p className="text-sm font-medium">2. Which country has the highest GDP per capita?</p>
          <div className="grid grid-cols-2 gap-1.5">
            {gdp.comparisonCountries.map((c) => {
              const locked = moves.comparisonCode !== undefined
              const isPicked = moves.comparisonCode === c.code
              const isHit = c.code === gdp.highestCode
              return (
                <button
                  key={c.code}
                  type="button"
                  disabled={!bracketDone || locked}
                  onClick={() => onChange({ ...moves, comparisonCode: c.code })}
                  className={`min-h-10 rounded-lg border px-3 py-2 text-left text-xs font-medium ${
                    locked
                      ? isHit
                        ? 'border-emerald-600 bg-emerald-600/15'
                        : isPicked
                          ? 'border-rose-500/40 bg-rose-500/10'
                          : 'border-[var(--ink-border)] opacity-60'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                  }`}
                >
                  <div>{c.name}</div>
                  {locked && (
                    <div className="text-[11px] text-[var(--ink-muted)]">${c.gdpPerCapita.toLocaleString('en-US')}</div>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/** Renders the Population bracket & Currency choice round. */
function PopulationCurrencyRound({
  data,
  moves,
  onChange,
}: {
  data: NonNullable<WorldleBonus['populationCurrency']>
  moves: NonNullable<WorldleBonusMoves['populationCurrency']>
  onChange: (next: NonNullable<WorldleBonusMoves['populationCurrency']>) => void
}) {
  return (
    <div className="space-y-4">
      {data.population && (
        <div className="space-y-2">
          <p className="text-sm font-medium">1. Population</p>
          <div className="grid grid-cols-2 gap-1.5">
            {data.population.choices.map((c) => {
              const locked = moves.populationBracket !== undefined
              const isPicked = moves.populationBracket === c
              const isHit = c === data.population!.bracket
              return (
                <button
                  key={c}
                  type="button"
                  disabled={locked}
                  onClick={() => onChange({ ...moves, populationBracket: c })}
                  className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-medium ${
                    locked
                      ? isHit
                        ? 'border-emerald-600 bg-emerald-600/15'
                        : isPicked
                          ? 'border-rose-500/40 bg-rose-500/10'
                          : 'border-[var(--ink-border)] opacity-60'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                  }`}
                >
                  {c}
                </button>
              )
            })}
          </div>
          {moves.populationBracket !== undefined && (
            <p className="text-xs text-[var(--ink-muted)]">
              Population: {data.population.value.toLocaleString('en-US')}
            </p>
          )}
        </div>
      )}

      {data.currency && (
        <div className="space-y-2 border-t border-[var(--ink-border)] pt-3 first:border-t-0 first:pt-0">
          <p className="text-sm font-medium">2. Official currency</p>
          <div className="grid grid-cols-2 gap-1.5">
            {data.currency.choices.map((c) => {
              const locked = moves.currencyName !== undefined
              const isPicked = moves.currencyName === c
              const isHit = c.trim().toLowerCase() === data.currency!.name.trim().toLowerCase()
              return (
                <button
                  key={c}
                  type="button"
                  disabled={locked || (data.population !== undefined && moves.populationBracket === undefined)}
                  onClick={() => onChange({ ...moves, currencyName: c })}
                  className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-medium ${
                    locked
                      ? isHit
                        ? 'border-emerald-600 bg-emerald-600/15'
                        : isPicked
                          ? 'border-rose-500/40 bg-rose-500/10'
                          : 'border-[var(--ink-border)] opacity-60'
                      : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
                  }`}
                >
                  {c}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/** Renders the Populous Cities ranking round (order 4 cities from largest to smallest). */
function PopulousCitiesRound({
  cities,
  seed,
  submitted,
  onSubmit,
}: {
  cities: NonNullable<WorldleBonus['populousCities']>
  seed: string
  submitted?: readonly number[] | undefined
  onSubmit: (order: number[]) => void
}) {
  const initial = seededOrder(cities, seed + ':cities', (c) => String(c.index)).map((c) => c.index)
  const [order, setOrder] = useState<number[]>(() => (submitted ? [...submitted] : initial))
  const byIndex = new Map(cities.map((c) => [c.index, c]))
  const locked = Boolean(submitted)

  function move(pos: number, delta: -1 | 1) {
    if (locked) return
    const nextPos = pos + delta
    if (nextPos < 0 || nextPos >= order.length) return
    const next = [...order]
    ;[next[pos], next[nextPos]] = [next[nextPos]!, next[pos]!]
    setOrder(next)
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--ink-muted)]">Order these 4 cities from most populous (1) to least (4).</p>
      <ol className="space-y-1.5">
        {order.map((idx, pos) => {
          const city = byIndex.get(idx)!
          const isRight = locked && city.population === cities[pos]!.population
          return (
            <li
              key={idx}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                locked
                  ? isRight
                    ? 'border-emerald-600 bg-emerald-600/15'
                    : 'border-rose-500/40 bg-rose-500/10'
                  : 'border-[var(--ink-border)] bg-[var(--ink-bg)]'
              }`}
            >
              <span className="font-medium">
                {pos + 1}. {city.name}
                {locked && (
                  <span className="ml-2 text-[var(--ink-muted)]">({city.population.toLocaleString('en-US')})</span>
                )}
              </span>
              {!locked && (
                <span className="flex gap-1">
                  <button
                    type="button"
                    disabled={pos === 0}
                    onClick={() => move(pos, -1)}
                    aria-label={`Move ${city.name} up`}
                    className="rounded border border-[var(--ink-border)] px-2 py-0.5 disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={pos === order.length - 1}
                    onClick={() => move(pos, 1)}
                    aria-label={`Move ${city.name} down`}
                    className="rounded border border-[var(--ink-border)] px-2 py-0.5 disabled:opacity-30"
                  >
                    ↓
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {!locked && (
        <button
          type="button"
          onClick={() => onSubmit(order)}
          className="min-h-9 rounded-lg bg-[var(--game-color)] px-4 text-xs font-semibold text-white"
        >
          Lock order
        </button>
      )}
    </div>
  )
}

/** Renders the Area comparison round (pick the larger territory). */
function AreaRound({
  area,
  picked,
  onPick,
}: {
  area: NonNullable<WorldleBonus['area']>
  picked?: string | undefined
  onPick: (code: string) => void
}) {
  const locked = picked !== undefined
  return (
    <div className="space-y-2">
      <p className="text-sm text-[var(--ink-muted)]">Which territory has the larger total area?</p>
      <div className="grid grid-cols-2 gap-2">
        {area.choices.map((c) => {
          const isPicked = picked === c.code
          const isHit = c.code === area.largestCode
          return (
            <button
              key={c.code}
              type="button"
              disabled={locked}
              onClick={() => onPick(c.code)}
              className={`min-h-12 rounded-lg border px-3 py-2 text-left text-xs font-medium ${
                locked
                  ? isHit
                    ? 'border-emerald-600 bg-emerald-600/15'
                    : isPicked
                      ? 'border-rose-500/40 bg-rose-500/10'
                      : 'border-[var(--ink-border)] opacity-60'
                  : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
              }`}
            >
              <div className="font-semibold">{c.name}</div>
              {locked && (
                <div className="text-[11px] text-[var(--ink-muted)]">{c.size.toLocaleString('en-US')} km²</div>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Renders the tabbed Worldle bonus-round panel for all eligible rounds in an edition.
 */
export default function WorldleBonusPanel({
  bonus,
  countryCode,
  countryName,
  date,
  moves,
  onChange,
}: {
  bonus: WorldleBonus
  countryCode: string
  countryName: string
  date: string
  moves: WorldleBonusMoves
  onChange: (next: WorldleBonusMoves) => void
}) {
  const isCapitalExcluded = (WORLDLE_CAPITAL_EXCLUDED as readonly string[]).includes(countryCode)
  const available = ROUND_META.filter((r) => {
    if (r.id === 'neighbours') return Boolean(bonus.neighbours?.length)
    if (r.id === 'capital') return Boolean(bonus.capital && !isCapitalExcluded)
    if (r.id === 'orientation') return Boolean(bonus.orientation && !isCapitalExcluded)
    return Boolean(bonus[r.id])
  })

  const [active, setActive] = useState<RoundId | null>(null)
  if (available.length === 0) return null

  const current = active && available.some((r) => r.id === active) ? active : available[0]!.id
  const replayed = replayWorldleBonus(bonus, countryCode, moves)
  const summary = typeof replayed === 'string' ? null : replayed

  return (
    <div
      className="space-y-3 rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5"
      data-testid="worldle-bonus"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">Bonus rounds</h3>
        {summary && (
          <p className="text-xs text-[var(--ink-muted)]">
            {summary.passed} passed {summary.emojis && <span className="ml-1">{summary.emojis}</span>}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Worldle bonus rounds">
        {available.map((r) => {
          const isActive = r.id === current
          const hasMove = moves[r.id] !== undefined
          return (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActive(r.id)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                isActive
                  ? 'border-[var(--game-color)] bg-[var(--game-color)] text-white'
                  : hasMove
                    ? 'border-emerald-600/50 bg-emerald-600/10'
                    : 'border-[var(--ink-border)] bg-[var(--ink-bg)] hover:border-[var(--game-color)]'
              }`}
            >
              {r.emoji} {r.label}
            </button>
          )
        })}
      </div>

      <div className="pt-1">
        {current === 'neighbours' && bonus.neighbours && (
          <NeighboursRound
            targets={bonus.neighbours}
            targetCode={countryCode}
            guesses={moves.neighbours ?? []}
            onChange={(next) => onChange({ ...moves, neighbours: next })}
          />
        )}
        {current === 'capital' && bonus.capital && (
          <CapitalRound
            capital={bonus.capital}
            countryName={countryName}
            seed={date}
            moves={moves.capital ?? {}}
            onChange={(next) => onChange({ ...moves, capital: next })}
          />
        )}
        {current === 'orientation' && bonus.orientation && (
          <OrientationRound
            orientation={bonus.orientation}
            moves={moves.orientation ?? {}}
            onChange={(next) => onChange({ ...moves, orientation: next })}
          />
        )}
        {current === 'flag' && bonus.flag && (
          <VisualChoiceRound
            kind="flag"
            choices={bonus.flag.choices}
            targetCode={countryCode}
            maxTries={WORLDLE_FLAG_MAX_GUESSES}
            guesses={moves.flag ?? []}
            onChange={(next) => onChange({ ...moves, flag: next })}
          />
        )}
        {current === 'trivia' && bonus.trivia && (
          <TriviaRound
            trivia={bonus.trivia}
            countryName={countryName}
            moves={moves.trivia ?? {}}
            onChange={(next) => onChange({ ...moves, trivia: next })}
          />
        )}
        {current === 'landmark' && bonus.landmark && (
          <LandmarkRound
            landmark={bonus.landmark}
            moves={moves.landmark ?? {}}
            onChange={(next) => onChange({ ...moves, landmark: next })}
          />
        )}
        {current === 'emblem' && bonus.emblem && (
          <VisualChoiceRound
            kind="emblem"
            choices={bonus.emblem.choices}
            targetCode={countryCode}
            maxTries={WORLDLE_EMBLEM_MAX_GUESSES}
            guesses={moves.emblem ?? []}
            onChange={(next) => onChange({ ...moves, emblem: next })}
          />
        )}
        {current === 'spokenLanguages' && bonus.spokenLanguages && (
          <SpokenLanguagesRound
            data={bonus.spokenLanguages}
            seed={date}
            moves={moves.spokenLanguages ?? {}}
            onChange={(next) => onChange({ ...moves, spokenLanguages: next })}
          />
        )}
        {current === 'gdp' && bonus.gdp && (
          <GdpRound gdp={bonus.gdp} moves={moves.gdp ?? {}} onChange={(next) => onChange({ ...moves, gdp: next })} />
        )}
        {current === 'populationCurrency' && bonus.populationCurrency && (
          <PopulationCurrencyRound
            data={bonus.populationCurrency}
            moves={moves.populationCurrency ?? {}}
            onChange={(next) => onChange({ ...moves, populationCurrency: next })}
          />
        )}
        {current === 'populousCities' && bonus.populousCities && (
          <PopulousCitiesRound
            cities={bonus.populousCities}
            seed={date}
            submitted={moves.populousCities}
            onSubmit={(order) => onChange({ ...moves, populousCities: order })}
          />
        )}
        {current === 'area' && bonus.area && (
          <AreaRound area={bonus.area} picked={moves.area} onPick={(code) => onChange({ ...moves, area: code })} />
        )}
      </div>
    </div>
  )
}
