'use client'

/**
 * Interactive World Warp daily player: renders the cartogram-warped world map,
 * continent-colored country paths, hover/tap country inspector, 4-choice statistic
 * picker, round explanations, and automatic sfjc.dev score saving.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { WORLD_WARP_ROUNDS, type WorldWarpPuzzle } from '@/lib/world-warp'

const CONTINENT_COLORS: Record<string, string> = {
  'North America': '#6ba8b4',
  'South America': '#7da878',
  Europe: '#9b89b5',
  Africa: '#d49a70',
  Asia: '#d4bb61',
  Oceania: '#bc859d',
}

type Props = {
  puzzle: WorldWarpPuzzle
  backHref?: string
  backLabel?: string
}

export default function WorldWarpPlay({
  puzzle,
  backHref = '/games/daily-collection',
  backLabel = 'Back to Daily',
}: Props) {
  const [roundIdx, setRoundIdx] = useState(0)
  const [picks, setPicks] = useState<number[]>([])
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(false)
  const startRef = useRef<number>(Date.now())

  const finished = picks.length >= WORLD_WARP_ROUNDS
  const round = puzzle.rounds[Math.min(roundIdx, puzzle.rounds.length - 1)]
  const currentPick = picks[roundIdx]
  const answered = currentPick !== undefined

  const correctCount = useMemo(
    () => picks.reduce((acc, p, i) => acc + (p === puzzle.rounds[i]?.correctIndex ? 1 : 0), 0),
    [picks, puzzle.rounds],
  )

  useEffect(() => {
    if (!finished || saved) return
    setSaved(true)
    const seconds = Math.max(1, Math.round((Date.now() - startRef.current) / 1000))
    fetch('/api/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game: 'world-warp',
        day: puzzle.day,
        moves: picks,
        stats: {
          n: correctCount,
          max: WORLD_WARP_ROUNDS,
          solved: correctCount > 0,
          seconds,
        },
      }),
    }).catch(() => {})
  }, [finished, saved, puzzle.day, picks, correctCount])

  function handlePick(choiceIdx: number) {
    if (answered || finished) return
    setPicks((prev) => [...prev, choiceIdx])
  }

  function handleNext() {
    if (roundIdx + 1 < WORLD_WARP_ROUNDS) {
      setRoundIdx((r) => r + 1)
      setHoveredCountry(null)
    }
  }

  function handleShare() {
    const grid = picks
      .map((p, i) => (p === puzzle.rounds[i]?.correctIndex ? '🟩' : '🟥'))
      .join('')
    const text = `World Warp ${puzzle.day}\n${correctCount}/${WORLD_WARP_ROUNDS} ${grid}`
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const hoveredMeta = hoveredCountry ? puzzle.countryMeta[hoveredCountry] : null
  const hoveredData = hoveredCountry ? round?.countries[hoveredCountry] : null

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href={backHref}
          className="text-sm font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
        >
          ← {backLabel}
        </Link>
        <div className="flex items-center gap-4 font-mono text-sm">
          <span>
            Round {Math.min(roundIdx + 1, WORLD_WARP_ROUNDS)} / {WORLD_WARP_ROUNDS}
          </span>
          <span className="rounded bg-neutral-100 px-2.5 py-1 font-semibold dark:bg-neutral-800">
            {correctCount} / {WORLD_WARP_ROUNDS}
          </span>
        </div>
      </div>

      <h1 className="mb-1 text-2xl font-bold tracking-tight">World Warp</h1>
      <p className="mb-4 text-sm text-neutral-600 dark:text-neutral-400">
        {finished
          ? `Finished ${puzzle.day} — ${correctCount} of ${WORLD_WARP_ROUNDS} correct.`
          : 'Which statistic resized the world map?'}
      </p>

      {!finished && round && (
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-xl border border-neutral-200 bg-[#d9edf7] dark:border-neutral-800 dark:bg-[#1a2247]">
            <svg
              key={round.number}
              viewBox={`0 0 ${round.width} ${round.height}`}
              className="block h-auto w-full select-none animate-[fadeIn_0.25s_ease-out]"
              role="img"
              aria-label={`Warped world map for round ${round.number}`}
            >
              {Object.entries(round.countries).map(([id, c]) => {
                const meta = puzzle.countryMeta[id]
                const fill = (meta && CONTINENT_COLORS[meta.continent]) || '#b9bbb7'
                const active = hoveredCountry === id
                return (
                  <path
                    key={id}
                    d={c.d}
                    fill={fill}
                    stroke={active ? '#5b3ff0' : '#2a2550'}
                    strokeWidth={active ? 2 : 0.75}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    className="cursor-help transition-opacity hover:opacity-90"
                    onMouseEnter={() => setHoveredCountry(id)}
                    onMouseLeave={() => setHoveredCountry((cur) => (cur === id ? null : cur))}
                    onClick={() => setHoveredCountry(id)}
                  />
                )
              })}
            </svg>
            {hoveredMeta && (
              <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/75 px-2.5 py-1 text-xs text-white backdrop-blur-sm">
                <span className="font-semibold">{hoveredMeta.name}</span>
                <span className="ml-1.5 text-neutral-300">({hoveredMeta.continent})</span>
                {hoveredData?.enlarged !== undefined && (
                  <span className="ml-1.5 text-neutral-300">
                    · {hoveredData.enlarged ? 'Enlarged' : 'Shrunk'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {round.choices.map((choice, idx) => {
              const isPicked = currentPick === idx
              const isCorrect = idx === round.correctIndex
              let style =
                'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-600'
              if (answered) {
                if (isCorrect) {
                  style =
                    'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-[#16311f] dark:text-[#9fe0b5]'
                } else if (isPicked) {
                  style =
                    'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-700 dark:bg-[#3b2220] dark:text-[#f0aaa2]'
                } else {
                  style = 'border-neutral-200 bg-white/60 opacity-60 dark:border-neutral-800 dark:bg-neutral-900/60'
                }
              }
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={answered}
                  onClick={() => handlePick(idx)}
                  className={`rounded-lg border px-4 py-3 text-left transition ${style}`}
                >
                  <div className="font-medium">{choice.title}</div>
                  {choice.year && (
                    <div className="mt-0.5 text-xs opacity-70">
                      {choice.organization ? `${choice.organization} · ` : ''}
                      {choice.year}
                      {choice.unit ? ` (${choice.unit})` : ''}
                    </div>
                  )}
                </button>
              )
            })}
          </div>

          {answered && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="mb-1 text-sm font-semibold">
                {currentPick === round.correctIndex ? 'Correct!' : 'Not quite.'}{' '}
                {round.choices[round.correctIndex]?.title}
              </div>
              {round.choices[round.correctIndex]?.explanation && (
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  {round.choices[round.correctIndex]?.explanation}
                </p>
              )}
              {roundIdx + 1 < WORLD_WARP_ROUNDS && (
                <button
                  type="button"
                  onClick={handleNext}
                  className="mt-3 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  Next round →
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {finished && (
        <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-2xl font-bold">
                {correctCount} / {WORLD_WARP_ROUNDS}
              </div>
              <div className="text-sm text-neutral-500">Daily score saved</div>
            </div>
            <button
              type="button"
              onClick={handleShare}
              className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
            >
              {copied ? 'Copied!' : 'Share result'}
            </button>
          </div>
          <div className="space-y-2">
            {puzzle.rounds.map((r, i) => {
              const ok = picks[i] === r.correctIndex
              return (
                <div
                  key={r.number}
                  className="flex items-center justify-between rounded-lg border border-neutral-100 px-3 py-2 text-sm dark:border-neutral-800"
                >
                  <span>
                    <span className="mr-2">{ok ? '🟩' : '🟥'}</span>
                    {r.choices[r.correctIndex]?.title}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
