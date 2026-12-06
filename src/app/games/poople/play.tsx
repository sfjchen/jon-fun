'use client'

/**
 * Poople player: four-letter word ladder from the daily starting word to "poop". Each guess must be a valid
 * four-letter word in the edition's dictionary that differs by exactly one letter from the previous word.
 * Letters matching "poop" in the same position flip to poop brown; reaching "poop" logs the step count and
 * formats the original brown/white square share grid.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
        logResult('poople', replayed.steps, undefined, dailyDay, {
          moves: next,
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

  /* Points the window listener at the latest handler during commit, so a key pressed right after a render that
     restores the ladder never reaches a handler that still sees the old state. */
  const keyRef = useRef(handleKey)
  useLayoutEffect(() => {
    keyRef.current = handleKey
  }, [handleKey])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return
      }
      if (e.key === 'Enter' || e.key === 'Backspace' || /^[a-zA-Z]$/.test(e.key)) {
        if (e.key === 'Enter') e.preventDefault()
        keyRef.current(e.key)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (!words) return <p>Loading puzzle…</p>

  const steps = Math.max(0, words.length - 1)
  const replay = solved ? replayPoople(puzzle, words) : null
  const share = replay && typeof replay !== 'string' ? poopleShareText(puzzle, replay) : ''
  const overPar = steps - puzzle.par

  const card = 'p-3 text-[#111111] sm:p-4 dark:text-[#d3d3d3]'
  const button = 'min-h-11 rounded bg-[#915d36] px-5 py-2 font-semibold text-white transition hover:brightness-110 dark:bg-[#67320b]'

  return (
    <section className="w-full" data-testid="poople-play">
      <style>{`
        .poople-shell {
          --poople-bg: #eeeeee;
          --poople-primary: #111111;
          --poople-secondary: #666666;
          --poople-brown: #915d36;
          --poople-key-bg: rgba(0, 0, 0, 0.24);
          --poople-key-hover: rgba(0, 0, 0, 0.32);
          --poople-key-active: rgba(0, 0, 0, 0.4);
          width: 100vw;
          max-width: 100vw;
          margin-left: calc(50% - 50vw);
          min-height: calc(100dvh - 110px);
          background-color: var(--poople-bg);
          color: var(--poople-primary);
          padding: 0 0.75rem 1.25rem;
          display: flex;
          flex-direction: column;
        }
        @media (prefers-color-scheme: dark) {
          .poople-shell {
            --poople-bg: #202020;
            --poople-primary: #d3d3d3;
            --poople-secondary: #707070;
            --poople-brown: #67320b;
            --poople-key-bg: rgba(255, 255, 255, 0.16);
            --poople-key-hover: rgba(255, 255, 255, 0.24);
            --poople-key-active: rgba(255, 255, 255, 0.32);
          }
        }
        .dark .poople-shell {
          --poople-bg: #202020;
          --poople-primary: #d3d3d3;
          --poople-secondary: #707070;
          --poople-brown: #67320b;
          --poople-key-bg: rgba(255, 255, 255, 0.16);
          --poople-key-hover: rgba(255, 255, 255, 0.24);
          --poople-key-active: rgba(255, 255, 255, 0.32);
        }
        .poople-box {
          width: min(4rem, 15vw);
          height: min(4rem, 15vw);
          margin: 0.2rem;
          font-size: 2rem;
          line-height: 1;
          font-weight: 700;
          border: 2px solid var(--poople-secondary);
          background-color: transparent;
          color: var(--poople-primary);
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
          50% { translate: 0 -50px; animation-timing-function: cubic-bezier(0.25, 0, 0.75, 0.25); }
        }
        .poople-fade-scroll {
          -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 16px, black calc(100% - 16px), transparent 100%);
          mask-image: linear-gradient(to bottom, transparent 0%, black 16px, black calc(100% - 16px), transparent 100%);
        }
        .poople-fade-scroll::-webkit-scrollbar {
          display: none;
        }
        .poople-key {
          flex: 1 1 0;
          min-width: 0;
          max-width: 2.6rem;
          height: min(2.67rem, 10.67vw);
          margin: 2px;
          border-radius: 4px;
          background-color: var(--poople-key-bg);
          color: var(--poople-primary);
          font-weight: 700;
          transition: background-color 0.1s;
        }
        .poople-key:hover {
          background-color: var(--poople-key-hover);
        }
        .poople-key:active {
          background-color: var(--poople-key-active);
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

      <div className="poople-shell">
        <header className="-mx-3 flex items-center justify-between border-b border-black/15 px-3 py-2 sm:px-6 dark:border-white/15">
          <div className="flex items-center gap-1.5 text-lg font-extrabold tracking-tight sm:hidden">
            <span>Poople</span>
            <span aria-hidden="true">💩</span>
          </div>
          <div className="hidden w-8 sm:block" />
          <div className="text-center">
            <div className="hidden items-center justify-center gap-2 text-2xl font-extrabold tracking-tight sm:flex">
              <span>Poople</span>
              <span aria-hidden="true">💩</span>
            </div>
            <p className="text-sm font-medium text-[#666666] uppercase dark:text-[#909090]">
              #{puzzle.editionId}: {puzzle.startWord}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="How to play Poople"
            className="tap-pad relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-xs font-semibold text-[#666666] hover:text-[#111111] dark:text-[#909090] dark:hover:text-[#d3d3d3]"
          >
            ?
          </button>
        </header>

        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-between gap-2 pt-2">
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

      <div className={`${card} flex flex-1 flex-col justify-between space-y-2`}>
        <p
          className={`min-h-5 text-center text-sm text-[#666666] transition-opacity duration-200 dark:text-[#909090] ${
            invalidEntry && errorMessage ? 'opacity-100' : 'opacity-0'
          }`}
          role="alert"
        >
          {invalidEntry ? errorMessage : ''}
        </p>

        <div
          ref={scrollRef}
          className={`poople-fade-scroll mx-auto max-h-[42vh] min-h-[12rem] overflow-y-auto px-4 py-4 ${
            justWon ? 'poople-jump' : ''
          }`}
        >
          {words.map((word, rowIdx) => (
            <div key={`${rowIdx}-${word}`} className="poople-row flex justify-center">
              {Array.from({ length: 4 }, (_, colIdx) => {
                const letter = word[colIdx] ?? ''
                const isHit = letter === POOPLE_TARGET[colIdx]
                return (
                  <div
                    key={colIdx}
                    className={`poople-box flex items-center justify-center uppercase select-none ${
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
              className={`poople-row poople-row-in flex justify-center ${invalidEntry ? 'poople-wiggle' : ''}`}
            >
              {Array.from({ length: 4 }, (_, colIdx) => {
                const letter = currentWord[colIdx] ?? ''
                return (
                  <div
                    key={colIdx}
                    className="poople-box flex items-center justify-center uppercase select-none"
                  >
                    {letter}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {!solved && (
          <div className="mx-auto w-full max-w-[26rem] space-y-2 pt-1">
            <div aria-label="On-screen keyboard">
              {KEYBOARD_ROWS.map((row, rowIdx) => (
                <div key={rowIdx} className="flex justify-center">
                  {row.map((k) => {
                    const isAction = k === 'Enter' || k === 'Backspace'
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKey(k)}
                        aria-label={k === 'Backspace' ? 'Backspace' : k}
                        className={`poople-key flex cursor-pointer items-center justify-center select-none ${
                          isAction ? 'max-w-[4rem] grow-[1.6] px-1 text-xs sm:text-sm' : 'text-sm uppercase sm:text-base'
                        }`}
                      >
                        {k === 'Backspace' ? '⌫' : k}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="cursor-pointer text-xs text-[#666666] hover:text-[#111111] dark:text-[#909090] dark:hover:text-[#d3d3d3]"
              >
                How to play
              </button>
            </div>
          </div>
        )}
      </div>

      {solved && (
        <div className={`${card} space-y-3 text-center`}>
          <h2 className="text-2xl font-bold tabular-nums" data-testid="poople-result">
            {steps} {steps === 1 ? 'guess' : 'guesses'}{' '}
            <span className="text-base font-normal text-[#666666] dark:text-[#909090]">
              ({overPar === 0 ? 'Par' : overPar > 0 ? `+${overPar} over par` : `${overPar} under par`})
            </span>
          </h2>
          <p className="text-sm text-[#666666] dark:text-[#909090]">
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
              className={`mx-auto block w-full max-w-xs cursor-pointer rounded border border-black/15 px-3 py-2 text-xs transition-colors dark:border-white/15 ${
                copiedFlash ? 'bg-[#915d36]/20' : 'bg-white/60 hover:bg-white/90 dark:bg-black/25 dark:hover:bg-black/40'
              }`}
            >
              <p className="font-mono whitespace-pre-line">{share.split('\n').slice(1, -1).join('\n')}</p>
              <p className="mt-1 font-medium text-[#915d36] dark:text-[#c48b5c]">
                {copiedFlash ? 'Copied!' : 'Tap to copy results'}
              </p>
            </button>
          )}
          <p className="text-sm text-[#666666] dark:text-[#909090]">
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
            className="max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto rounded-lg border border-black/15 bg-[#eeeeee] p-5 text-[#111111] shadow-xl dark:border-white/15 dark:bg-[#202020] dark:text-[#d3d3d3]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="w-7" />
              <h2 className="text-lg font-medium">How to play Poople</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="cursor-pointer rounded px-2 py-1 text-sm font-semibold text-[#666666] hover:bg-black/5 dark:text-[#909090] dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            <p className="text-sm font-bold">Get to &quot;POOP&quot; in as few steps as possible</p>
            <p className="text-sm">Each word must be exactly one letter different from the last:</p>
            <div className="flex flex-col items-center gap-1 py-1" aria-hidden="true">
              {['BARN', 'BORN'].map((ex) => (
                <div key={ex} className="flex gap-1">
                  {ex.split('').map((ch, idx) => (
                    <span
                      key={idx}
                      className={`flex h-9 w-9 items-center justify-center border-2 text-lg font-bold ${
                        idx === 1
                          ? 'border-[#5a6c8e] bg-[#364156] text-white'
                          : 'border-[#666666] bg-[#222222] text-white'
                      }`}
                    >
                      {ch}
                    </span>
                  ))}
                </div>
              ))}
            </div>
            <p className="text-sm">
              A random starting word is chosen daily. Can you find the shortest path? Letters that match POOP in the
              same position turn brown.
            </p>
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="cursor-pointer text-base font-medium text-[#666666] hover:text-[#111111] dark:text-[#909090] dark:hover:text-[#d3d3d3]"
              >
                Click here to play!
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
      </div>
    </section>
  )
}
