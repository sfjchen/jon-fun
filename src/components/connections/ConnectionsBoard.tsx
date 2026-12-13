'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { gridKeyIndex, useHotkeys } from '@/lib/keyboard'
import { shuffle } from '@/lib/random'
import type { ConnectionsDifficulty, ConnectionsGroup, ConnectionsProgress, ConnectionsPuzzle } from '@/lib/connections'
import {
  findMatchingGroup,
  guessKey,
  isOneAway,
  normalizeWord,
  sortGroupsByDifficulty,
  wordKey,
} from '@/lib/connections'

const TIER_BG: Record<ConnectionsDifficulty, string> = {
  yellow: '#f9df6d',
  green: '#a0c35a',
  blue: '#b0c4ef',
  purple: '#ba81c5',
}

const TIER_LABEL: Record<ConnectionsDifficulty, string> = {
  yellow: '1 · Easy',
  green: '2',
  blue: '3',
  purple: '4 · Hard',
}

const MAX_MISTAKES = 4

type Tile = { word: string; difficulty: ConnectionsDifficulty; category: string }

export type ConnectionsCompletePayload = {
  won: boolean
  wrongGuesses: number
  solvedDifficulties: ConnectionsDifficulty[]
  /** Each guess as the difficulty of its 4 words, in the order guessed, for the share grid. */
  guessColors: ConnectionsDifficulty[][]
  /** The finished game's guesses and give-up, which the results API replays to score it. */
  progress: ConnectionsProgress
}

/**
 * Picks a tile font size that keeps the longest word of a tile on one line in a 4-column phone grid.
 */
function tileText(word: string): string {
  const longest = Math.max(...word.split(/\s+/).map((w) => w.length))
  if (longest <= 6) return 'text-[16px] sm:text-[20px]'
  if (longest <= 8) return 'text-[14px] sm:text-[18px]'
  if (longest <= 10) return 'text-[12px] sm:text-[16px]'
  return 'text-[10.5px] sm:text-[14px]'
}

const pill = 'h-12 rounded-full border px-5 text-base font-semibold transition active:scale-95'

export type ConnectionsBoardProps = {
  puzzle: ConnectionsPuzzle
  onComplete: (p: ConnectionsCompletePayload) => void
  /** Restores a saved game. */
  initialProgress?: ConnectionsProgress | undefined
  /** Called after every guess or give-up so the caller can save the game. */
  onProgress?: (p: ConnectionsProgress) => void
}

export default function ConnectionsBoard({ puzzle, onComplete, initialProgress, onProgress }: ConnectionsBoardProps) {
  const allTiles = useMemo(() => {
    const tiles: Tile[] = []
    for (const g of puzzle.groups) {
      for (const w of g.words) {
        tiles.push({ word: w, difficulty: g.difficulty, category: g.category })
      }
    }
    return tiles
  }, [puzzle.groups])

  const [order, setOrder] = useState<Tile[]>(() => {
    const tiles = new Map(allTiles.map((t) => [wordKey(t.word), t]))
    const original = puzzle.startingWords?.map((w) => tiles.get(wordKey(w))).filter((t): t is Tile => !!t)
    return original?.length === 16 && new Set(original.map((t) => wordKey(t.word))).size === 16
      ? original
      : shuffle(allTiles)
  })
  const [progress, setProgress] = useState<ConnectionsProgress>(() => initialProgress ?? { guesses: [], gaveUp: false })
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [shake, setShake] = useState(false)
  const [poppingMistake, setPoppingMistake] = useState<number | null>(null)
  const [shuffling, setShuffling] = useState(false)
  const [bouncingGroup, setBouncingGroup] = useState<{ category: string; keys: Set<string> } | null>(null)
  const [pulsingCategory, setPulsingCategory] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const bounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const shuffleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const finishedRef = useRef(false)

  const solved = useMemo(
    () =>
      progress.guesses.map((g) => findMatchingGroup(puzzle.groups, g)).filter((g): g is ConnectionsGroup => g !== null),
    [progress.guesses, puzzle.groups],
  )
  const wrongGuesses = progress.guesses.length - solved.length
  const won = solved.length === puzzle.groups.length
  const done = won || wrongGuesses >= MAX_MISTAKES || progress.gaveUp
  const mistakesRemaining = Math.max(0, MAX_MISTAKES - wrongGuesses)

  const revealed = useMemo(() => {
    const visibleSolved = bouncingGroup ? solved.filter((g) => g.category !== bouncingGroup.category) : solved
    if (!done || won) return visibleSolved
    const rest = puzzle.groups.filter((g) => !solved.includes(g))
    return [...visibleSolved, ...sortGroupsByDifficulty(rest)]
  }, [done, won, solved, puzzle.groups, bouncingGroup])

  const pool = useMemo(() => {
    if (done && !bouncingGroup) return []
    const solvedKeys = new Set(
      solved.filter((g) => g.category !== bouncingGroup?.category).flatMap((g) => g.words.map(wordKey)),
    )
    return order.filter((t) => !solvedKeys.has(wordKey(t.word)))
  }, [done, solved, order, bouncingGroup])

  useEffect(() => {
    if (!done || finishedRef.current) return
    finishedRef.current = true
    const tier = new Map(allTiles.map((t) => [wordKey(t.word), t.difficulty]))
    onComplete({
      won,
      wrongGuesses,
      solvedDifficulties: solved.map((g) => g.difficulty),
      guessColors: progress.guesses.map((g) => g.map((w) => tier.get(wordKey(w)) ?? 'yellow')),
      progress,
    })
  }, [done, won, wrongGuesses, solved, onComplete, allTiles, progress])

  useEffect(
    () => () => {
      clearTimeout(toastTimer.current)
      clearTimeout(bounceTimer.current)
      clearTimeout(pulseTimer.current)
      clearTimeout(shuffleTimer.current)
    },
    [],
  )

  const flash = useCallback((msg: string) => {
    clearTimeout(toastTimer.current)
    setToast(msg)
    toastTimer.current = setTimeout(() => setToast(null), 2000)
  }, [])

  const commit = useCallback(
    (next: ConnectionsProgress) => {
      setProgress(next)
      onProgress?.(next)
    },
    [onProgress],
  )

  const toggleSel = useCallback(
    (word: string) => {
      if (done) return
      const k = wordKey(word)
      setSelectedKeys((prev) => {
        const next = new Set(prev)
        if (next.has(k)) next.delete(k)
        else if (next.size < 4) next.add(k)
        return next
      })
    },
    [done],
  )

  const submit = useCallback(() => {
    if (done) return
    const selectedWords = [...selectedKeys]
      .map((k) => pool.find((t) => wordKey(t.word) === k)?.word)
      .filter((w): w is string => Boolean(w))
    if (selectedWords.length !== 4) return

    const key = guessKey(selectedWords)
    if (progress.guesses.some((g) => guessKey(g) === key)) {
      flash('Already guessed!')
      return
    }

    commit({ ...progress, guesses: [...progress.guesses, selectedWords] })
    const matched = findMatchingGroup(puzzle.groups, selectedWords)
    if (matched) {
      clearTimeout(bounceTimer.current)
      clearTimeout(pulseTimer.current)
      setSelectedKeys(new Set())
      const reduced = typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
      if (!reduced) {
        setBouncingGroup({ category: matched.category, keys: new Set(matched.words.map(wordKey)) })
        bounceTimer.current = setTimeout(() => {
          setBouncingGroup(null)
          setPulsingCategory(matched.category)
          pulseTimer.current = setTimeout(() => setPulsingCategory(null), 350)
        }, 600)
      }
      return
    }

    setPoppingMistake(mistakesRemaining - 1)
    setTimeout(() => setPoppingMistake(null), 420)
    setShake(true)
    setTimeout(() => setShake(false), 320)
    if (isOneAway(puzzle.groups, selectedWords)) flash('One away...')
  }, [done, selectedKeys, pool, progress, puzzle.groups, commit, flash, mistakesRemaining])

  const deselectAll = useCallback(() => setSelectedKeys(new Set()), [])

  const shufflePool = useCallback(() => {
    if (done) return
    setOrder((p) => shuffle(p))
    clearTimeout(shuffleTimer.current)
    setShuffling(true)
    shuffleTimer.current = setTimeout(() => setShuffling(false), 1000)
  }, [done])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done) return
      const t = e.target as HTMLElement
      if (t?.closest('input') || t?.closest('textarea')) return
      if (e.key === 'Enter' && selectedKeys.size === 4) {
        e.preventDefault()
        submit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [done, selectedKeys.size, submit])

  // Tiles map to the 1234 / QWER / ASDF / ZXCV key block by position, Backspace or Escape clears the picks and Space
  // shuffles. The arrows walk the tiles through the grid's data-arrows group.
  useHotkeys((k) => {
    if (done) return
    if (k === 'Backspace' || k === 'Escape') return (deselectAll(), true)
    if (k === ' ') return (shufflePool(), true)
    const t = pool[gridKeyIndex(k, 4)]
    if (t) return (toggleSel(t.word), true)
  })

  const neutral = puzzle.difficultyKnown === false
  let bounceOrder = 0
  return (
    <div className="relative mx-auto w-full max-w-[624px] space-y-4 select-none" data-testid="connections-board">
      <style>{`@keyframes cx-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
        @keyframes cx-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
        @keyframes cx-pulse{0%{transform:scale(1);z-index:4}40%,70%{transform:scale(1.2)}100%{transform:scale(1);z-index:4}}
        @keyframes cx-pop{25%{transform:scale(1.2)}75%{transform:scale(.4)}100%{transform:scale(0)}}
        @keyframes cx-textfade{0%{color:rgba(0,0,0,0)}100%{color:#121212}}
        @keyframes cx-textfade-sel{0%{color:rgba(255,255,255,0)}100%{color:#fff}}
        @keyframes cx-reveal{0%{opacity:0;transform:scale(.92)}60%{opacity:1;transform:scale(1.025)}100%{opacity:1;transform:scale(1)}}
        .cx-reveal{animation:cx-reveal .38s cubic-bezier(.2,.8,.2,1) both}
        .cx-pulse{animation:cx-pulse .3s linear both}
        @media(prefers-reduced-motion:reduce){.cx-reveal,.cx-pulse{animation:none}}`}</style>
      {toast && (
        <div
          role="status"
          className="absolute top-0 left-1/2 z-20 -translate-x-1/2 -translate-y-full rounded px-3.5 py-2 text-sm leading-4 font-bold"
          style={{
            background: '#121212',
            color: '#fff',
            transition: 'opacity 300ms cubic-bezier(0.645, 0.045, 0.355, 1)',
          }}
        >
          {toast}
        </div>
      )}
      <div data-arrows="grab" className="grid grid-cols-4 gap-2">
        {revealed.map((g) => {
          const isSolved = solved.includes(g)
          const animClass = pulsingCategory === g.category ? 'cx-pulse' : isSolved ? '' : 'cx-reveal'
          return (
            <div
              key={`${g.difficulty}-${g.category}`}
              data-testid="connections-revealed-group"
              title={neutral ? undefined : `Difficulty ${TIER_LABEL[g.difficulty]}`}
              className={`${animClass} col-span-4 flex min-h-[84px] flex-col items-center justify-center rounded-[6px] px-2 py-1 text-center sm:min-h-[80px]`}
              style={{ backgroundColor: neutral ? '#d5dce4' : TIER_BG[g.difficulty], color: '#121212' }}
            >
              <p className="text-base leading-6 font-bold uppercase sm:text-[20px]">{g.category}</p>
              <p className="text-sm leading-5 uppercase sm:text-[18px]">{g.words.map(normalizeWord).join(', ')}</p>
            </div>
          )
        })}
        {pool.map((t) => {
          const k = wordKey(t.word)
          const isBouncing = bouncingGroup?.keys.has(k) ?? false
          const sel = selectedKeys.has(k) || isBouncing
          const bounceDelay = isBouncing ? `${bounceOrder++ * 0.1}s` : undefined
          const anim = isBouncing
            ? `cx-bounce .3s ease-in ${bounceDelay} 1`
            : sel && shake
              ? 'cx-shake .2s ease-in 1.5'
              : shuffling
                ? `${sel ? 'cx-textfade-sel' : 'cx-textfade'} 1s ease`
                : undefined
          return (
            <button
              key={`${k}-${t.word}`}
              type="button"
              aria-pressed={sel}
              data-cx-tile
              onClick={() => toggleSel(t.word)}
              className={`flex h-[84px] items-center justify-center rounded-[6px] px-1 text-center leading-tight font-bold uppercase transition-colors focus:outline-none focus-visible:ring-2 sm:h-[80px] ${tileText(t.word)}`}
              style={{
                backgroundColor: sel ? '#5a594e' : '#efefe6',
                color: sel ? '#fff' : '#121212',
                animation: anim,
              }}
            >
              {puzzle.tileImages?.[t.word] ? (
                // eslint-disable-next-line @next/next/no-img-element -- Original NYT picture tile; preserve SVG artwork.
                <img
                  src={puzzle.tileImages[t.word]!.url}
                  alt={puzzle.tileImages[t.word]!.alt}
                  className="h-14 max-w-full rounded bg-white object-contain p-1"
                />
              ) : (
                normalizeWord(t.word)
              )}
            </button>
          )
        })}
      </div>

      {!done && (
        <>
          <div
            className="flex items-center justify-center gap-2.5 text-base"
            aria-label={`${mistakesRemaining} mistakes remaining`}
          >
            Mistakes remaining:
            {[0, 1, 2, 3].map((i) => {
              const alive = i < mistakesRemaining
              const popping = i === poppingMistake
              return (
                <span
                  key={i}
                  className="h-4 w-4 rounded-full"
                  style={{
                    backgroundColor: '#5a594e',
                    opacity: alive || popping ? 1 : 0,
                    animation: popping ? 'cx-pop .4s ease-in forwards' : undefined,
                  }}
                />
              )
            })}
          </div>
          <div className="flex justify-center gap-2.5">
            <button
              type="button"
              data-keys="Space"
              className={pill}
              style={{ backgroundColor: '#fff', borderColor: '#121212', color: '#121212' }}
              onClick={shufflePool}
            >
              Shuffle
            </button>
            <button
              type="button"
              className={pill}
              style={
                selectedKeys.size
                  ? { backgroundColor: '#fff', borderColor: '#121212', color: '#121212' }
                  : { backgroundColor: '#fff', borderColor: '#979797', color: '#8b8b8b' }
              }
              data-keys="Backspace Escape"
              disabled={!selectedKeys.size}
              onClick={deselectAll}
            >
              Deselect all
            </button>
            <button
              type="button"
              data-keys="Enter"
              className={pill}
              disabled={selectedKeys.size !== 4}
              onClick={submit}
              style={
                selectedKeys.size === 4
                  ? { backgroundColor: '#121212', borderColor: '#121212', color: '#fff' }
                  : { backgroundColor: '#fff', borderColor: '#979797', color: '#8b8b8b' }
              }
            >
              Submit
            </button>
          </div>
        </>
      )}
    </div>
  )
}
