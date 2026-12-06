'use client'

/**
 * Minute Cryptic player: daily cryptic crossword clue with progressive indicator/fodder/definition
 * highlighting, letter-by-letter reveals in the publisher's order, par tracking, and share export.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MinuteCrypticDailyPuzzle } from '@/lib/daily/minute-cryptic'
import {
  buildMinuteCrypticShareText,
  crypticParDelta,
  formatAnswerPattern,
  formatParDelta,
  isCrypticSolved,
  normalizeCrypticGuess,
} from '@/lib/minute-cryptic'
import { logResult } from '@/lib/results'
import './minute-cryptic.css'

const KB_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '⌫'],
] as const

function renderHighlightedClue(clueText: string, hints: MinuteCrypticDailyPuzzle['hints'], hintsUsed: number) {
  const active = hints.slice(0, hintsUsed)
  if (active.length === 0) return clueText

  const marks: { start: number; end: number; colour: string }[] = []
  for (const h of active) {
    for (const [start, end] of h.highlighting) {
      marks.push({ start, end, colour: h.colour })
    }
  }
  marks.sort((a, b) => a.start - b.start)

  const parts: React.ReactNode[] = []
  let cursor = 0
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i]
    if (!m || m.start < cursor) continue
    if (m.start > cursor) parts.push(clueText.slice(cursor, m.start))
    const cls = m.colour === 'pink' ? 'mc-hl-pink' : m.colour === 'yellow' ? 'mc-hl-yellow' : 'mc-hl-blue'
    parts.push(
      <span key={`${m.start}-${i}`} className={cls}>
        {clueText.slice(m.start, m.end)}
      </span>,
    )
    cursor = m.end
  }
  if (cursor < clueText.length) parts.push(clueText.slice(cursor))
  return parts
}

export default function MinuteCrypticPlay({ puzzle }: { puzzle: MinuteCrypticDailyPuzzle }) {
  const answer = useMemo(() => normalizeCrypticGuess(puzzle.answer), [puzzle.answer])
  const totalLen = answer.length
  const storageKey = `sfjc_minute_cryptic:${puzzle.date}`

  const [letters, setLetters] = useState<string[]>(() => Array(totalLen).fill(''))
  const [revealed, setRevealed] = useState<boolean[]>(() => Array(totalLen).fill(false))
  const [hintsUsed, setHintsUsed] = useState(0)
  const [activeIdx, setActiveIdx] = useState(0)
  const [solved, setSolved] = useState(false)
  const [shaking, setShaking] = useState(false)
  const [showHints, setShowHints] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) return
      const saved = JSON.parse(raw)
      if (Array.isArray(saved.letters) && saved.letters.length === totalLen) setLetters(saved.letters)
      if (Array.isArray(saved.revealed) && saved.revealed.length === totalLen) setRevealed(saved.revealed)
      if (typeof saved.hintsUsed === 'number') setHintsUsed(saved.hintsUsed)
      if (typeof saved.solved === 'boolean') setSolved(saved.solved)
    } catch {
      // ignore corrupt storage
    }
  }, [storageKey, totalLen])

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ letters, revealed, hintsUsed, solved }))
    } catch {
      // ignore storage errors
    }
  }, [storageKey, letters, revealed, hintsUsed, solved])

  const lettersRevealedCount = revealed.filter(Boolean).length
  const totalUsed = hintsUsed + lettersRevealedCount

  const handleKey = useCallback(
    (key: string) => {
      if (solved) return
      if (key === '⌫' || key === 'Backspace') {
        setLetters((prev) => {
          const next = [...prev]
          if (next[activeIdx] && !revealed[activeIdx]) {
            next[activeIdx] = ''
            return next
          }
          for (let i = activeIdx - 1; i >= 0; i--) {
            if (!revealed[i]) {
              next[i] = ''
              setActiveIdx(i)
              break
            }
          }
          return next
        })
        return
      }
      if (/^[A-Z]$/i.test(key)) {
        const ch = key.toUpperCase()
        setLetters((prev) => {
          const next = [...prev]
          let target = activeIdx
          if (revealed[target]) {
            const open = next.findIndex((_, i) => i >= target && !revealed[i])
            if (open === -1) return prev
            target = open
          }
          next[target] = ch
          const nextOpen = next.findIndex((c, i) => i > target && !revealed[i] && !c)
          if (nextOpen !== -1) setActiveIdx(nextOpen)
          else if (target + 1 < totalLen && !revealed[target + 1]) setActiveIdx(target + 1)
          return next
        })
      }
    },
    [activeIdx, revealed, solved, totalLen],
  )

  const handleCheck = useCallback(() => {
    if (solved) return
    const guess = letters.join('')
    if (guess.length < totalLen) return
    if (isCrypticSolved(guess, answer)) {
      setSolved(true)
      const score = crypticParDelta(hintsUsed, lettersRevealedCount, puzzle.par)
      logResult('minute-cryptic', score, 0, formatParDelta(score), {
        shareText: buildMinuteCrypticShareText(puzzle.date, hintsUsed, lettersRevealedCount, puzzle.par, true),
      })
    } else {
      setShaking(true)
      setTimeout(() => setShaking(false), 380)
    }
  }, [answer, hintsUsed, letters, lettersRevealedCount, puzzle.date, puzzle.par, solved, totalLen])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Enter') {
        e.preventDefault()
        handleCheck()
      } else if (e.key === 'Backspace' || /^[a-zA-Z]$/.test(e.key)) {
        handleKey(e.key)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleCheck, handleKey])

  const revealNextClueHint = () => {
    if (hintsUsed < puzzle.hints.length) {
      setHintsUsed((h) => h + 1)
      setShowHints(true)
    }
  }

  const revealNextLetter = () => {
    const order = puzzle.letterRevealOrder.length > 0 ? puzzle.letterRevealOrder : answer.split('').map((_, i) => i)
    const idx = order.find((i) => !revealed[i])
    if (idx === undefined) return
    setRevealed((prev) => {
      const next = [...prev]
      next[idx] = true
      return next
    })
    setLetters((prev) => {
      const next = [...prev]
      next[idx] = answer[idx] ?? ''
      return next
    })
  }

  const groups: number[][] = []
  let offset = 0
  for (const len of puzzle.config) {
    groups.push(Array.from({ length: len }, (_, k) => offset + k))
    offset += len
  }

  const allFilled = letters.every((c) => c.length === 1)
  const parDelta = crypticParDelta(hintsUsed, lettersRevealedCount, puzzle.par)

  return (
    <div className="mc-shell">
      <div className="mc-container">
        <div className="mc-header">
          <div className="mc-meta">
            <div className="mc-date">{puzzle.date}</div>
            <div className="mc-setter">By {puzzle.setterName}</div>
          </div>
        </div>

        <div className="mc-clue-card">
          {renderHighlightedClue(puzzle.clueText, puzzle.hints, hintsUsed)}{' '}
          <span>{formatAnswerPattern(puzzle.config)}</span>
        </div>

        <div className="mc-boxes-wrap">
          {groups.map((group, gIdx) => (
            <div key={gIdx} className={`mc-word-group ${shaking ? 'mc-shake' : ''}`}>
              {group.map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => !revealed[idx] && setActiveIdx(idx)}
                  className={`mc-cell ${solved ? 'mc-solved' : revealed[idx] ? 'mc-revealed' : activeIdx === idx ? 'mc-active' : ''}`}
                >
                  {letters[idx] || ''}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="mc-par-row">
          <div className="mc-dots">
            {Array.from({ length: Math.max(8, totalUsed + 1) }, (_, i) => (
              <span
                key={i}
                className={`mc-dot ${i === puzzle.par - 1 ? 'mc-dot-par' : ''} ${i < totalUsed ? 'mc-dot-used' : ''}`}
              />
            ))}
          </div>
          <div className="mc-par-label">par ({puzzle.par})</div>
        </div>

        <div className="mc-actions">
          <button type="button" className="mc-pill mc-pill-hints" onClick={() => setShowHints((s) => !s)}>
            hints
          </button>
          <button type="button" className="mc-pill mc-pill-check" disabled={!allFilled || solved} onClick={handleCheck}>
            {solved ? 'solved!' : 'check'}
          </button>
        </div>

        {showHints && (
          <div className="mc-hint-box">
            {puzzle.hints.slice(0, hintsUsed).map((h, i) => (
              <div key={i}>{h.text}</div>
            ))}
            {!solved && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {hintsUsed < puzzle.hints.length && (
                  <button type="button" className="mc-pill mc-pill-hints" onClick={revealNextClueHint}>
                    show clue hint ({hintsUsed + 1}/{puzzle.hints.length})
                  </button>
                )}
                {lettersRevealedCount < totalLen && (
                  <button type="button" className="mc-pill mc-pill-hints" onClick={revealNextLetter}>
                    reveal a letter
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {solved && (
          <div className="mc-hint-box">
            <div>
              <strong>Solved!</strong> {formatParDelta(parDelta)} ({totalUsed} hints used)
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="mc-pill mc-pill-check"
                onClick={() => {
                  const text = buildMinuteCrypticShareText(puzzle.date, hintsUsed, lettersRevealedCount, puzzle.par, true)
                  navigator.clipboard?.writeText(text)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1800)
                }}
              >
                {copied ? 'copied!' : 'share'}
              </button>
              {puzzle.explainerVideo && (
                <a href={puzzle.explainerVideo} target="_blank" rel="noreferrer" className="mc-pill mc-pill-hints">
                  explainer video
                </a>
              )}
            </div>
          </div>
        )}

        {!solved && (
          <div className="mc-keyboard">
            {KB_ROWS.map((row, rIdx) => (
              <div key={rIdx} className="mc-kb-row">
                {row.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`mc-key ${k === '⌫' ? 'mc-key-wide' : ''}`}
                    onClick={() => handleKey(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
