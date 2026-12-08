'use client'

/**
 * Interactive World Warp daily player: renders the Geographido-styled cartogram-warped
 * world map, continent-colored country paths, clamped pointer/tap tooltip, continent
 * legend, 4-choice cards with info popovers, verdict reveal transitions, keyboard
 * shortcuts (1-4, Enter), and automatic sfjc.dev score saving.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { WORLD_WARP_ROUNDS, type WorldWarpChoice, type WorldWarpPuzzle } from '@/lib/world-warp'

const LEGEND_ITEMS: Array<{ label: string; colorVar: string }> = [
  { label: 'North America', colorVar: 'var(--wc-north-america)' },
  { label: 'South America', colorVar: 'var(--wc-south-america)' },
  { label: 'Europe', colorVar: 'var(--wc-europe)' },
  { label: 'Africa', colorVar: 'var(--wc-africa)' },
  { label: 'Asia', colorVar: 'var(--wc-asia)' },
  { label: 'Oceania', colorVar: 'var(--wc-oceania)' },
  { label: 'No data', colorVar: 'var(--wc-none)' },
]

const CONTINENT_VAR: Record<string, string> = {
  'North America': 'var(--wc-north-america)',
  'South America': 'var(--wc-south-america)',
  Europe: 'var(--wc-europe)',
  Africa: 'var(--wc-africa)',
  Asia: 'var(--wc-asia)',
  Oceania: 'var(--wc-oceania)',
}

type Props = {
  puzzle: WorldWarpPuzzle
  backHref?: string
  backLabel?: string
}

type TipPosition = {
  x: number
  y: number
  above: boolean
  alignRight: boolean
}

function formatChoiceMeta(choice: WorldWarpChoice): string {
  const parts: string[] = []
  if (choice.organization) parts.push(choice.organization)
  if (choice.year !== null && choice.year !== undefined) parts.push(String(choice.year))
  const base = parts.join(' · ')
  if (choice.unit) return base ? `${base} (${choice.unit})` : choice.unit
  return base
}

export default function WorldWarpPlay({
  puzzle,
  backHref = '/games/daily-collection',
  backLabel = 'Back to Daily',
}: Props) {
  const [roundIdx, setRoundIdx] = useState(0)
  const [picks, setPicks] = useState<number[]>([])
  const [showSummary, setShowSummary] = useState(false)
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null)
  const [tipPos, setTipPos] = useState<TipPosition | null>(null)
  const [openInfoIdx, setOpenInfoIdx] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const savedRef = useRef(false)
  const [startMs] = useState(() => Date.now())
  const mapPanelRef = useRef<HTMLDivElement | null>(null)

  const allAnswered = picks.length >= WORLD_WARP_ROUNDS
  const round = puzzle.rounds[Math.min(roundIdx, puzzle.rounds.length - 1)]
  const currentPick = picks[roundIdx]
  const answered = currentPick !== undefined

  const correctCount = useMemo(
    () => picks.reduce((acc, p, i) => acc + (p === puzzle.rounds[i]?.correctIndex ? 1 : 0), 0),
    [picks, puzzle.rounds],
  )

  const hasTargetShares = useMemo(
    () => (round ? Object.values(round.countries).some((c) => c.targetShare !== undefined) : false),
    [round],
  )

  useEffect(() => {
    if (!allAnswered || savedRef.current) return
    savedRef.current = true
    const seconds = Math.max(1, Math.round((Date.now() - startMs) / 1000))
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
  }, [allAnswered, startMs, puzzle.day, picks, correctCount])

  const handlePick = useCallback(
    (choiceIdx: number) => {
      if (answered || allAnswered || showSummary) return
      setOpenInfoIdx(null)
      setPicks((prev) => [...prev, choiceIdx])
    },
    [answered, allAnswered, showSummary],
  )

  const handleNext = useCallback(() => {
    if (!answered) return
    setOpenInfoIdx(null)
    if (roundIdx + 1 < WORLD_WARP_ROUNDS) {
      setRoundIdx((r) => r + 1)
      setHoveredCountry(null)
      setTipPos(null)
    } else {
      setShowSummary(true)
    }
  }, [answered, roundIdx])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return
      }
      if (e.key === 'Escape') {
        setOpenInfoIdx(null)
        return
      }
      if (showSummary) return
      if (!answered && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1
        if (round && idx < round.choices.length) {
          e.preventDefault()
          handlePick(idx)
        }
        return
      }
      if (answered && e.key === 'Enter') {
        e.preventDefault()
        handleNext()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [answered, showSummary, round, handlePick, handleNext])

  function updateTipPosition(clientX: number, clientY: number) {
    const panel = mapPanelRef.current
    if (!panel) return
    const rect = panel.getBoundingClientRect()
    const x = Math.max(12, Math.min(rect.width - 12, clientX - rect.left))
    const y = Math.max(12, Math.min(rect.height - 12, clientY - rect.top))
    setTipPos({
      x,
      y,
      above: y > rect.height * 0.65,
      alignRight: x > rect.width * 0.68,
    })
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

  function jumpToRound(idx: number) {
    if (idx > picks.length && !allAnswered) return
    setShowSummary(false)
    setRoundIdx(idx)
    setHoveredCountry(null)
    setTipPos(null)
    setOpenInfoIdx(null)
  }

  const hoveredMeta = hoveredCountry ? puzzle.countryMeta[hoveredCountry] : null
  const hoveredData = hoveredCountry ? round?.countries[hoveredCountry] : null
  const correctChoice = round?.choices[round.correctIndex]

  return (
    <div className="ww-stage">
      <div className="ww-topbar">
        <Link href={backHref} className="ww-btn quiet">
          ← {backLabel}
        </Link>
        <div className="ww-rounds-track" aria-label="Rounds">
          {puzzle.rounds.map((r, i) => {
            const p = picks[i]
            const done = p !== undefined
            const ok = done && p === r.correctIndex
            const isNow = !showSummary && i === roundIdx
            const reachable = i <= picks.length || allAnswered
            const cls = [
              'ww-round-pip',
              isNow ? 'now' : '',
              done ? (ok ? 'won' : 'lost') : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <button
                key={r.number}
                type="button"
                disabled={!reachable}
                onClick={() => jumpToRound(i)}
                className={cls}
                aria-label={`Map ${i + 1}`}
                aria-current={isNow ? 'step' : undefined}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
      </div>

      <div className="ww-header">
        <div className="ww-prompt">
          <span className="ww-kicker">
            {showSummary
              ? `Edition ${puzzle.day} · ${WORLD_WARP_ROUNDS} maps`
              : `Map ${Math.min(roundIdx + 1, WORLD_WARP_ROUNDS)} of ${WORLD_WARP_ROUNDS} · four choices`}
          </span>
          <h1>{showSummary ? 'World Warp' : 'Which statistic made this map?'}</h1>
        </div>
        <div className="ww-score" aria-live="polite">
          {correctCount} / {WORLD_WARP_ROUNDS}
        </div>
      </div>

      {!showSummary && round && (
        <>
          <div
            ref={mapPanelRef}
            className="ww-map-panel"
            onPointerLeave={() => {
              setHoveredCountry(null)
              setTipPos(null)
            }}
          >
            <svg
              key={round.number}
              viewBox={`0 0 ${round.width} ${round.height}`}
              className="ww-warp-layer block h-auto w-full"
              role="img"
              aria-label={`Warped world map for round ${round.number}`}
            >
              {Object.entries(round.countries).map(([id, c]) => {
                const meta = puzzle.countryMeta[id]
                const noData = hasTargetShares && c.targetShare == null
                const fill = noData
                  ? 'var(--wc-none)'
                  : (meta && CONTINENT_VAR[meta.continent]) || 'var(--wc-none)'
                return (
                  <path
                    key={id}
                    d={c.d}
                    fillRule="evenodd"
                    fill={fill}
                    className="ww-country"
                    onPointerEnter={(e) => {
                      setHoveredCountry(id)
                      updateTipPosition(e.clientX, e.clientY)
                    }}
                    onPointerMove={(e) => {
                      if (e.pointerType !== 'touch') {
                        if (hoveredCountry !== id) setHoveredCountry(id)
                        updateTipPosition(e.clientX, e.clientY)
                      }
                    }}
                    onClick={(e) => {
                      setHoveredCountry(id)
                      updateTipPosition(e.clientX, e.clientY)
                    }}
                  />
                )
              })}
              {hoveredData?.d && <path d={hoveredData.d} fillRule="evenodd" className="ww-hover-outline" />}
            </svg>

            {hoveredCountry && hoveredMeta && (
              <div
                className="ww-map-tip"
                style={
                  tipPos
                    ? {
                        left: `${tipPos.x}px`,
                        top: `${tipPos.y}px`,
                        transform: `translate(${tipPos.alignRight ? '-100%' : '10px'}, ${
                          tipPos.above ? 'calc(-100% - 10px)' : '14px'
                        })`,
                      }
                    : { left: '12px', bottom: '12px' }
                }
              >
                <strong>{hoveredMeta.name}</strong>
                {answered && correctChoice && <span className="ww-tip-stat">{correctChoice.title}</span>}
                <span className="ww-tip-sub">{hoveredMeta.continent}</span>
                {hasTargetShares && hoveredData?.targetShare == null && (
                  <span className="ww-tip-sub">No observation available</span>
                )}
                {hoveredData?.enlarged && <span className="ww-tip-sub">Enlarged for visibility</span>}
              </div>
            )}
          </div>

          <div className="ww-legend" aria-label="Map color legend">
            {LEGEND_ITEMS.map((item) => (
              <span key={item.label}>
                <i style={{ background: item.colorVar }} />
                {item.label}
              </span>
            ))}
          </div>

          <div className="ww-options" role="group" aria-label="Choose the fact behind this map">
            {round.choices.map((choice, idx) => {
              const isPicked = currentPick === idx
              const isCorrect = idx === round.correctIndex
              const stateCls = answered
                ? isCorrect
                  ? 'correct'
                  : isPicked
                    ? 'wrong'
                    : ''
                : ''
              const metaLine = formatChoiceMeta(choice)
              const infoOpen = openInfoIdx === idx

              return (
                <div key={choice.id} className="ww-choice">
                  <button
                    type="button"
                    disabled={answered}
                    onClick={() => handlePick(idx)}
                    className={`ww-option ${stateCls}`.trim()}
                    title={metaLine ? `${choice.title} · ${metaLine}` : choice.title}
                  >
                    <span>{choice.title}</span>
                    {metaLine && <span className="ww-period">{metaLine}</span>}
                  </button>
                  {!answered && <span className="ww-choice-key">{idx + 1}</span>}
                  {(choice.explanation || choice.topic || metaLine) && (
                    <>
                      <button
                        type="button"
                        className="ww-info-mark"
                        aria-label={`About ${choice.title}`}
                        aria-expanded={infoOpen}
                        onClick={() => setOpenInfoIdx((cur) => (cur === idx ? null : idx))}
                      >
                        i
                      </button>
                      {infoOpen && (
                        <div className="ww-info-popover" role="dialog" aria-label={choice.title}>
                          <h4>{choice.title}</h4>
                          {(metaLine || choice.topic) && (
                            <p className="ww-info-period">
                              {[choice.topic, metaLine].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          {choice.explanation && <p>{choice.explanation}</p>}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>

          {answered && correctChoice && (
            <div className="ww-result" aria-live="polite">
              <div>
                <h3>
                  {currentPick === round.correctIndex ? 'Correct!' : 'The answer was'} {correctChoice.title}
                  {correctChoice.year ? ` · ${correctChoice.year}` : ''}
                </h3>
                {correctChoice.explanation && <p>{correctChoice.explanation}</p>}
                {(correctChoice.organization || correctChoice.topic || correctChoice.unit) && (
                  <p className="ww-source">
                    {[correctChoice.organization, correctChoice.topic, correctChoice.unit]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <button type="button" onClick={handleNext} className="ww-btn">
                {roundIdx + 1 < WORLD_WARP_ROUNDS ? 'Next map →' : 'See results →'}
              </button>
            </div>
          )}
        </>
      )}

      {showSummary && (
        <div className="ww-summary-card">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="ww-kicker">
                {correctCount === WORLD_WARP_ROUNDS ? 'All correct' : 'Daily summary'}
              </div>
              <div className="ww-summary-headline">
                {correctCount} / {WORLD_WARP_ROUNDS}
              </div>
              <p className="text-sm" style={{ color: 'var(--muted)' }}>
                Maps identified · {puzzle.day} · Daily score saved
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => jumpToRound(0)}
                className="ww-btn ghost"
              >
                Explore the maps
              </button>
              <button type="button" onClick={handleShare} className="ww-btn">
                {copied ? 'Copied!' : 'Share result'}
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            {puzzle.rounds.map((r, i) => {
              const ok = picks[i] === r.correctIndex
              const answer = r.choices[r.correctIndex]
              return (
                <button
                  key={r.number}
                  type="button"
                  onClick={() => jumpToRound(i)}
                  className="ww-summary-row w-full cursor-pointer text-left hover:opacity-90"
                >
                  <span>
                    <span className={ok ? 'ww-mark-right mr-2' : 'ww-mark-wrong mr-2'}>
                      {ok ? '✓' : '✕'}
                    </span>
                    <span className="font-semibold">{answer?.title}</span>
                    {answer?.year ? (
                      <span className="ml-1.5 text-xs" style={{ color: 'var(--muted)' }}>
                        · {answer.year}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-xs" style={{ fontFamily: 'var(--mono)', color: 'var(--muted)' }}>
                    Map {i + 1} →
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
