'use client'

/**
 * Poople player: four-letter word ladder from the daily starting word to "poop". Each guess must be a valid
 * four-letter word in the edition's dictionary that differs by exactly one letter from the previous word.
 * Letters matching "poop" in the same position flip to poop brown; reaching "poop" logs the step count and
 * formats the original brown/white square share grid.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SavedNote } from '@/components/daily/ScoreSync'
import type { PooplePuzzle } from '@/lib/daily/poople'
import { POOPLE_TARGET, poopleIsOneLetterDiff, poopleRunKey, poopleShareText, replayPoople } from '@/lib/poople'
import { logResult } from '@/lib/results'

const KEYBOARD_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['Enter', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'Backspace'],
] as const

const RAIN_COUNT = 24

type Raindrop = {
  left: number
  rotate: number
  delay: number
  duration: number
}

function makeRaindrops(): Raindrop[] {
  return Array.from({ length: RAIN_COUNT }, () => ({
    left: Math.random() * 100,
    rotate: Math.random() * 30 - 15,
    delay: Math.random() * 2400,
    duration: Math.random() * 1000 + 2200,
  }))
}

/** Validates a persisted word ladder against the daily starting word and dictionary. */
function restoreWords(raw: string | null, startWord: string, dict: ReadonlySet<string>): string[] {
  if (!raw) return [startWord]
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed[0] !== startWord) return [startWord]
    const clean: string[] = [startWord]
    for (let i = 1; i < parsed.length; i++) {
      const word = parsed[i]
      const prev = clean[i - 1]!
      if (typeof word !== 'string' || prev === POOPLE_TARGET) return [startWord]
      const lower = word.trim().toLowerCase()
      if (!/^[a-z]{4}$/.test(lower) || !dict.has(lower) || !poopleIsOneLetterDiff(prev, lower)) {
        return [startWord]
      }
      clean.push(lower)
    }
    return clean
  } catch {
    return [startWord]
  }
}

/** Plays a dated Poople word-ladder edition and syncs the finished step count. */
export default function PooplePlay({ puzzle, dailyDay }: { puzzle: PooplePuzzle; dailyDay: string }) {
  const key = poopleRunKey(dailyDay)
  const dict = useMemo(() => {
    const set = new Set(puzzle.dictionary)
    set.add(POOPLE_TARGET)
    set.add(puzzle.startWord)
    return set
  }, [puzzle])

  const [words, setWords] = useState<string[] | null>(null)
  const [currentWord, setCurrentWord] = useState('')
  const [invalidEntry, setInvalidEntry] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [justWon, setJustWon] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [copiedFlash, setCopiedFlash] = useState(false)
  const [notice, setNotice] = useState('')
  const [raindrops] = useState<Raindrop[]>(() => makeRaindrops())

  const scrollRef = useRef<HTMLDivElement>(null)
  const errorTimerRef = useRef<number | null>(null)

  useEffect(() => {
    function syncFromStorage() {
      setWords(restoreWords(localStorage.getItem(key), puzzle.startWord, dict))
      setCurrentWord('')
      setInvalidEntry(false)
      setErrorMessage('')
      setJustWon(false)
    }
    syncFromStorage()
    window.addEventListener('storage', syncFromStorage)
    return () => window.removeEventListener('storage', syncFromStorage)
  }, [key, puzzle.startWord, dict])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [words?.length, currentWord])

  useEffect(() => {
    return () => {
      if (errorTimerRef.current !== null) window.clearTimeout(errorTimerRef.current)
    }
  }, [])

  const solved = Boolean(words && words[words.length - 1] === POOPLE_TARGET)

  const triggerError = useCallback((msg: string) => {
    if (errorTimerRef.current !== null) window.clearTimeout(errorTimerRef.current)
    setErrorMessage(msg)
    setInvalidEntry(true)
    errorTimerRef.current = window.setTimeout(() => {
      setInvalidEntry(false)
    }, 1000)
  }, [])

  const submitWord = useCallback(() => {
    if (!words || solved) return
    const candidate = currentWord.toLowerCase()
    const lastWord = words[words.length - 1] ?? puzzle.startWord

    if (candidate.length !== 4) {
      triggerError('')
      return
    }
    if (!dict.has(candidate)) {
      triggerError('Not in word list')
      setCurrentWord('')
      return
    }
    if (!poopleIsOneLetterDiff(lastWord, candidate)) {
      triggerError('Not one letter different')
      setCurrentWord('')
      return
    }

    const next = [...words, candidate]
    setWords(next)
    setCurrentWord('')
    setInvalidEntry(false)
    setErrorMessage('')

    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      setNotice('Progress is available only in this tab.')
    }

    if (candidate === POOPLE_TARGET) {
      setJustWon(true)
      const replayed = replayPoople(puzzle, next)
      if (typeof replayed !== 'string') {
        logResult('poople', replayed.steps, replayed.steps, dailyDay, {
          moves: next,
          n: replayed.steps,
          solved: true,
          sourceDate: puzzle.date,
          puzzleId: String(puzzle.editionId),
        })
      }
    }
  }, [words, solved, currentWord, puzzle, dict, triggerError, key, dailyDay])

  const handleKey = useCallback(
    (k: string) => {
      if (!words || solved) return
      if (/^[a-zA-Z]$/.test(k)) {
        if (currentWord.length < 4) setCurrentWord((prev) => prev + k.toLowerCase())
      } else if (k === 'Enter') {
        submitWord()
      } else if (k === 'Backspace') {
        if (currentWord.length > 0) setCurrentWord((prev) => prev.slice(0, -1))
      }
    },
    [words, solved, currentWord.length, submitWord],
  )

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return
      }
      if (e.key === 'Enter' || e.key === 'Backspace' || /^[a-zA-Z]$/.test(e.key)) {
        if (e.key === 'Enter') e.preventDefault()
        handleKey(e.key)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleKey])

  if (!words) return <p>Loading puzzle…</p>

  const steps = Math.max(0, words.length - 1)
  const replay = solved ? replayPoople(puzzle, words) : null
  const share = replay && typeof replay !== 'string' ? poopleShareText(puzzle, replay) : ''
  const overPar = steps - puzzle.par

  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  const button = 'min-h-11 rounded-full bg-[var(--game-color)] px-5 py-2 font-semibold text-white'

  return (
    <section className="mx-auto w-full max-w-xl space-y-3" data-testid="poople-play">
      <style>{`
        .poople-box {
          --poople-brown: #915d36;
          border: 2px solid var(--ink-border);
          background-color: transparent;
          color: var(--ink-text);
        }
        @media (prefers-color-scheme: dark) {
          .poople-box {
            --poople-brown: #67320b;
          }
        }
        .poople-box-hit {
          animation: poople-highlight-flip 0.5s forwards linear;
          color: #ffffff;
          border-color: var(--poople-brown);
        }
        @keyframes poople-highlight-flip {
          0% { transform: scaleX(1); animation-timing-function: ease-in; background-color: transparent; }
          49.9% { background-color: transparent; }
          50% { transform: scaleX(0); background-color: var(--poople-brown); animation-timing-function: ease-out; }
          100% { transform: scaleX(1); background-color: var(--poople-brown); }
        }
        .poople-row-in {
          animation: poople-fade-in 0.25s both ease-out;
        }
        @keyframes poople-fade-in {
          0% { opacity: 0; transform: translateY(10%); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .poople-wiggle > .poople-box {
          animation: poople-wiggle 0.25s both ease;
        }
        @keyframes poople-wiggle {
          0% { translate: 0; }
          25% { translate: -7px; }
          75% { translate: 7px; }
          100% { translate: 0; }
        }
        .poople-jump .poople-row {
          animation: poople-jump 0.75s forwards cubic-bezier(0.25, 0.75, 0.75, 1) 3;
        }
        @keyframes poople-jump {
          50% { translate: 0 -24px; animation-timing-function: cubic-bezier(0.25, 0, 0.75, 0.25); }
        }
        .poople-raindrop {
          position: fixed;
          top: -2em;
          pointer-events: none;
          font-size: 1.5rem;
          z-index: 50;
          animation: poople-rainfall forwards ease-in;
        }
        @keyframes poople-rainfall {
          to { translate: 0 calc(100vh + 3em); visibility: hidden; }
        }
        @media (prefers-reduced-motion: reduce) {
          .poople-box-hit {
            animation: none;
            background-color: var(--poople-brown);
          }
          .poople-row-in,
          .poople-wiggle > .poople-box,
          .poople-jump .poople-row {
            animation: none;
          }
          .poople-raindrop {
            display: none;
          }
        }
      `}</style>

      {justWon && (
        <div aria-hidden="true">
          {raindrops.map((drop, i) => (
            <div
              key={i}
              className="poople-raindrop"
              style={{
                left: `${drop.left}%`,
                animationDelay: `${drop.delay}ms`,
                animationDuration: `${drop.duration}ms`,
                rotate: `${drop.rotate}deg`,
              }}
            >
              💩
            </div>
          ))}
        </div>
      )}

      <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
        <p className="tracking-wider uppercase">
          {puzzle.startWord} → {POOPLE_TARGET}
        </p>
        <p className="text-sm text-[var(--ink-muted)]">
          #{puzzle.editionId} · Par {puzzle.par}
        </p>
        <div className="flex items-center gap-2">
          <p className="tabular-nums" data-testid={solved ? 'poople-result' : undefined}>
            {steps} {steps === 1 ? 'guess' : 'guesses'}
          </p>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play Poople"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--ink-border)] text-xs font-bold text-[var(--ink-muted)] hover:border-[#915d36] hover:text-[#915d36]"
          >
            ?
          </button>
        </div>
      </div>

      <div className={`${card} space-y-3`}>
        <p className="min-h-5 text-center text-sm text-[var(--ink-muted)]" role="alert">
          {invalidEntry ? errorMessage : ''}
        </p>

        <div
          ref={scrollRef}
          className={`mx-auto max-h-[42vh] min-h-[12rem] space-y-1.5 overflow-y-auto px-2 py-2 ${
            justWon ? 'poople-jump' : ''
          }`}
        >
          {words.map((word, rowIdx) => (
            <div key={`${rowIdx}-${word}`} className="poople-row flex justify-center gap-1.5">
              {Array.from({ length: 4 }, (_, colIdx) => {
                const letter = word[colIdx] ?? ''
                const isHit = letter === POOPLE_TARGET[colIdx]
                return (
                  <div
                    key={colIdx}
                    className={`poople-box flex h-14 w-14 items-center justify-center rounded-sm text-2xl font-bold uppercase select-none sm:h-16 sm:w-16 ${
                      isHit ? 'poople-box-hit' : ''
                    }`}
                  >
                    {letter}
                  </div>
                )
              })}
            </div>
          ))}

          {!solved && (
            <div
              id="currentWordRow"
              className={`poople-row poople-row-in flex justify-center gap-1.5 ${invalidEntry ? 'poople-wiggle' : ''}`}
            >
              {Array.from({ length: 4 }, (_, colIdx) => {
                const letter = currentWord[colIdx] ?? ''
                const isCursor = colIdx === currentWord.length
                return (
                  <div
                    key={colIdx}
                    className={`poople-box flex h-14 w-14 items-center justify-center rounded-sm text-2xl font-bold uppercase select-none sm:h-16 sm:w-16 ${
                      isCursor ? '!border-[#915d36] dark:!border-[#c48b5c]' : ''
                    }`}
                  >
                    {letter}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {!solved && (
          <div className="space-y-1.5 pt-2" aria-label="On-screen keyboard">
            {KEYBOARD_ROWS.map((row, rowIdx) => (
              <div key={rowIdx} className="flex justify-center gap-1">
                {row.map((k) => {
                  const isAction = k === 'Enter' || k === 'Backspace'
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => handleKey(k)}
                      aria-label={k === 'Backspace' ? 'Backspace' : k}
                      className={`flex h-11 items-center justify-center rounded border border-[var(--ink-border)] bg-[var(--ink-bg)] font-bold text-[var(--ink-text)] transition-colors select-none hover:brightness-95 active:brightness-90 ${
                        isAction ? 'px-2.5 text-xs sm:px-3.5 sm:text-sm' : 'w-8 text-sm uppercase sm:w-10 sm:text-base'
                      }`}
                    >
                      {k === 'Backspace' ? '⌫' : k}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {solved && (
        <div className={`${card} space-y-3 text-center`}>
          <h2 className="text-2xl font-bold tabular-nums">
            {steps} {steps === 1 ? 'guess' : 'guesses'}{' '}
            <span className="text-base font-normal text-[var(--ink-muted)]">
              ({overPar === 0 ? 'Par' : overPar > 0 ? `+${overPar} over par` : `${overPar} under par`})
            </span>
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            You used <strong>{steps} guesses</strong>. The best solution was <strong>{puzzle.par} guesses</strong>.
          </p>
          {share && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(share)
                  setCopiedFlash(true)
                  setNotice('Result copied.')
                  setTimeout(() => setCopiedFlash(false), 1200)
                } catch {
                  setNotice(share)
                }
              }}
              className={`mx-auto block w-full max-w-xs rounded-lg border border-[var(--ink-border)] px-3 py-2 text-xs transition-colors ${
                copiedFlash ? 'bg-[#915d36]/20' : 'bg-[var(--ink-bg)] hover:bg-[var(--ink-bg)]/70'
              }`}
            >
              <p className="font-mono whitespace-pre-line">{share.split('\n').slice(1, -1).join('\n')}</p>
              <p className="mt-1 font-medium text-[#915d36] dark:text-[#c48b5c]">
                {copiedFlash ? 'Copied!' : 'Tap to copy results'}
              </p>
            </button>
          )}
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
            aria-label="How to Play Poople"
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">How to Play Poople</h2>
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
              Turn the starting word into <b>POOP</b> in as few guesses as possible.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--ink-muted)]">
              <li>Each word must be a valid 4-letter word in the dictionary.</li>
              <li>Each guess must differ by exactly one letter from the word above it.</li>
              <li>Letters that match POOP in the same position turn brown.</li>
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
