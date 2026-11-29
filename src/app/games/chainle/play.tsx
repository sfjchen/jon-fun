'use client'

/**
 * Plays a day's 5 Chainle rounds, 1 guess each. An edition marked for the original's scoring is judged by the
 * server, which holds the word space, and a refused word can be replaced. Older editions score on the device.
 */
import { useEffect, useState } from 'react'
import type { ChainlePuzzle } from '@/lib/daily/chainle'
import { runKey } from '@/lib/daily/saved-run'
import { logResult } from '@/lib/results'
import { SavedNote } from '@/components/daily/ScoreSync'
import { chainlePoints } from '@/lib/chainle-score'

type Judged = { points?: number[]; refused?: string; error?: string }

/**
 * Asks the server for the points of each move so far, and whether the newest word is refused.
 */
async function judge(day: string, moves: string[]): Promise<Judged> {
  try {
    const res = await fetch('/api/chainle/score', { method: 'POST', body: JSON.stringify({ day, moves }) })
    return (await res.json()) as Judged
  } catch {
    return { error: 'Could not reach the server. Try again.' }
  }
}

export default function ChainlePlay({ puzzle }: { puzzle: ChainlePuzzle }) {
  const key = runKey('chainle', puzzle.date, puzzle.date)
  const [moves, setMoves] = useState<string[] | null>(null)
  const [served, setServed] = useState<{ run: string; points: number[] }>({ run: '', points: [] })
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const [guess, setGuess] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    function restore() {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
        setMoves(Array.isArray(value) && value.length <= 5 && value.every((x) => typeof x === 'string') ? value : [])
      } catch {
        setMoves([])
      }
    }
    restore()
    window.addEventListener('storage', restore)
    return () => window.removeEventListener('storage', restore)
  }, [key])
  const run = moves?.join(' ') ?? ''
  // Fetches the points of a restored run, which the device cannot work out for a server-scored edition, and
  // tries again every 3 seconds while the server cannot be reached.
  useEffect(() => {
    if (!puzzle.scoring || !run || served.run === run) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    judge(puzzle.date, run.split(' ')).then(({ points }) => {
      if (!live) return
      if (points) setServed({ run, points })
      else timer = setTimeout(() => setRetry((n) => n + 1), 3000)
    })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [puzzle.scoring, puzzle.date, run, served.run, retry])
  if (!moves) return <p>Loading round…</p>
  const round = puzzle.pairs[moves.length]
  const points = moves.map((word, i) =>
    puzzle.scoring ? (served.run === run ? served.points[i]! : null) : chainlePoints(puzzle.pairs[i]!, word),
  )
  const total = points.reduce<number>((a, b) => a + (b ?? 0), 0)
  const ready = !points.includes(null)
  const shown = ready ? total.toLocaleString('en-US') : '…'
  const share =
    'Chainle · ' + puzzle.date + '\n' + points.map((n) => n ?? 0).join(' · ') + '\n' + total + '/5000 · sfjc.dev'
  const card = 'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 sm:p-5'
  return (
    <section className="mx-auto w-full max-w-xl space-y-3">
      <div className={`${card} flex items-center justify-between py-3 font-semibold`}>
        <p>{round ? `Round ${moves.length + 1} of 5` : 'Finished'}</p>
        <p className="tabular-nums" data-testid={round ? undefined : 'chainle-result'}>
          {shown}/5,000
        </p>
      </div>
      {round && (
        <form
          className={`${card} space-y-3`}
          onSubmit={async (e) => {
            e.preventDefault()
            const word = guess.trim().toLowerCase()
            if (!word || busy) return
            const next = [...moves, word]
            let scored = total + chainlePoints(round, word)
            if (puzzle.scoring) {
              setBusy(true)
              const judged = await judge(puzzle.date, next)
              setBusy(false)
              if (!judged.points || judged.refused)
                return setNotice(judged.refused ?? judged.error ?? 'Could not score the guess.')
              setServed({ run: next.join(' '), points: judged.points })
              scored = judged.points.reduce((a, b) => a + b, 0)
            }
            setNotice('')
            if (next.length === 5)
              logResult('chainle', scored, 5, puzzle.date, { moves: next, sourceDate: puzzle.date })
            setMoves(next)
            try {
              localStorage.setItem(key, JSON.stringify(next))
            } catch {
              setNotice('Progress is available only in this tab.')
            }
            setGuess('')
          }}
        >
          <p className="text-sm text-[var(--ink-muted)]">
            {round.anchors.length === 1 ? 'Closest connection' : 'Find the connecting word'} · 1 guess
          </p>
          <h2 className="text-2xl font-bold">{round.anchors.join(' · ')}</h2>
          <div className="flex gap-2">
            <input
              aria-label="Your word"
              placeholder="Your word"
              autoComplete="off"
              autoCapitalize="none"
              autoFocus
              className="min-w-0 flex-1 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-3 py-2"
              required
              maxLength={64}
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
            />
            <button
              className="rounded-lg bg-[var(--game-color)] px-5 py-2 font-semibold text-white disabled:opacity-60"
              disabled={busy}
            >
              Guess
            </button>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            {puzzle.scoring
              ? 'The closer your word links the clues, the more it earns, up to 1,000. A refused word can be replaced.'
              : 'Published answers earn their listed points. Other words earn 0.'}
          </p>
        </form>
      )}
      {moves.length > 0 && (
        <ol className={`${card} space-y-2 text-sm`}>
          {moves.map((word, i) => (
            <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span>
                <span className="text-[var(--ink-muted)]">{puzzle.pairs[i]!.anchors.join(' · ')}</span>{' '}
                <strong>{word}</strong>
              </span>
              <span className="text-[var(--ink-muted)] tabular-nums">
                {points[i] ?? '…'} · answer {puzzle.pairs[i]!.answers[0]!.word}
              </span>
            </li>
          ))}
        </ol>
      )}
      {!round && (
        <div className={`${card} space-y-2 text-center`}>
          <h2 className="text-xl font-bold">{shown} points</h2>
          <p className="text-sm text-[var(--ink-muted)]">
            <SavedNote />
          </p>
          <button
            className="rounded-full bg-[var(--game-color)] px-5 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={!ready}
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
            Copy result
          </button>
        </div>
      )}
      <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
        {notice}
      </p>
    </section>
  )
}
