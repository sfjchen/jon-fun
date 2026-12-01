'use client'

/**
 * Plays the publisher's 4 Daily Orbs puzzles for a date. Every scoring attempt is kept, so a day whose orbs are all
 * final is sent to the boards and the server replays it for the score. A round then goes on for fun.
 */

import Link from 'next/link'
import { SavedNote } from '@/components/daily/ScoreSync'
import { useSearchParams } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import DayNav, { action } from '@/components/daily/DayNav'
import PublisherOrbsText, { orbsHintText, type HintAnswers } from '@/components/daily/PublisherOrbsText'
import { shiftDay, validDay } from '@/lib/daily'
import { GAME_KEYS } from '@/lib/game-keys'
import { useSiteDay } from '@/lib/play-day'
import {
  answerText,
  ORB_COLORS,
  ORB_LIVES,
  orbsAnswerName,
  orbsClueIds,
  orbsDone,
  orbsOrbCount,
  orbsScored,
  orbsSlotted,
  orbsTyped,
  playOrbs,
  PUBLISHER_ORBS_FIRST_DAY,
  PUBLISHER_ORBS_RANKED_FROM,
  replayOrbs,
  type OrbColor,
  type OrbsMove,
  type OrbsMoves,
  type OrbsRun,
  type PublisherOrbsEdition,
  type PublisherPuzzle,
} from '@/lib/publisher-orbs'
import { GAMES, getPlayer, logResult } from '@/lib/results'
import { STATE_PULLED } from '@/lib/stateSync'
import './orbs-puzzles.css'

const path = '/games/orbs'
const colors: Record<OrbColor, string> = {
  orange: 'border-t-[#ff8a00] text-[#c76a00] dark:text-[#ffb74d]',
  green: 'border-t-[#4caf50] text-[#2e7d32] dark:text-[#81c784]',
  blue: 'border-t-[#42a5f5] text-[#1976d2] dark:text-[#64b5f6]',
  purple: 'border-t-[#ab47bc] text-[#7b1fa2] dark:text-[#ce93d8]',
}
const ORB_HEX: Record<OrbColor, string> = {
  orange: '#ff8a00',
  green: '#4caf50',
  blue: '#42a5f5',
  purple: '#ab47bc',
}
const tile = 'w-full min-h-11 rounded-[14px] border p-2 text-sm transition sm:p-3 sm:text-base'
const panel = 'rounded-[14px] border border-[var(--ink-border)] p-3 sm:p-4'
// The 2 sides of a matching or sorting round. The shorter side stays on screen while the longer one scrolls, so a
// tall column of photos or items never pushes its answers out of reach, and a side taller than the screen scrolls
// on its own.
const columns = 'grid grid-cols-2 items-start gap-2 sm:gap-4'
const column = 'sticky top-2 max-h-[calc(100svh-1rem)] min-w-0 space-y-2 overflow-y-auto p-0.5'
/** Plays 1 attempt and tells whether the input mask refused it. */
type Check = (move: OrbsMove) => boolean | undefined
type Progress = OrbsRun

const editionHref = (day: string, color?: OrbColor) => path + '?d=' + day + (color ? '&puzzle=' + color : '')

function ProgressMarks({ puzzle, progress, color }: { puzzle: PublisherPuzzle; progress: Progress; color: OrbColor }) {
  const orbs = orbsOrbCount(puzzle, progress)
  const remaining = ORB_LIVES - progress.misses
  const lastHeart = remaining === 1 && !orbsScored(puzzle, progress)
  return (
    <span
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-lg leading-none"
      style={{ ['--orb-accent' as string]: ORB_HEX[color] }}
    >
      <span className="inline-flex items-center gap-1" role="img" aria-label={orbs + ' of 3 orbs'}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={`orbs-dot${i < orbs ? ' orbs-dot--filled' : ''}`} />
        ))}
      </span>
      {puzzle.type !== 'long-list' && (
        <span role="img" aria-label={remaining + ' of 3 lives'} className={lastHeart ? 'orbs-last-heart' : undefined}>
          {'♥'.repeat(remaining) + '♡'.repeat(ORB_LIVES - remaining)}
        </span>
      )}
    </span>
  )
}

/**
 * Reads a saved round. A round saved when a clue with several answers still scored as 1 holds ids the clue no longer
 * has, so it is replayed from its attempts, or starts over when they no longer replay.
 */
function loadProgress(key: string, puzzle: PublisherPuzzle): Progress {
  const empty: Progress = { correct: [], misses: 0, moves: [] }
  try {
    const run = JSON.parse(localStorage.getItem(key) ?? 'null') as Progress | null
    if (
      run &&
      Array.isArray(run.correct) &&
      Number.isInteger(run.misses) &&
      run.misses >= 0 &&
      run.misses <= ORB_LIVES
    ) {
      const ids = puzzle.type === 'themed' ? puzzle.clues.flatMap(orbsClueIds) : run.correct
      return run.correct.every((id) => ids.includes(id)) ? run : (replayOrbs(puzzle, run.moves ?? []) ?? empty)
    }
  } catch {}
  return empty
}

function Tile({
  text,
  selected,
  disabled,
  onClick,
}: {
  text: string
  selected?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      className={
        tile +
        (selected
          ? ' -translate-y-0.5 border-[var(--game-color,var(--ink-accent))] bg-[color-mix(in_srgb,var(--game-color,var(--ink-accent))_16%,var(--ink-bg))] font-semibold shadow-md ring-2 ring-[var(--game-color,var(--ink-accent))]'
          : ' border-[var(--ink-border)] bg-[var(--ink-paper)] hover:border-[var(--ink-accent)] disabled:opacity-40')
      }
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
    >
      <PublisherOrbsText text={text} />
    </button>
  )
}

/** A missed guess that the player can flag as should-be-accepted. */
type FlagTarget = { key: string; defaultMessage: string; label: string }

/** What every kind of round is drawn from: its state, whether it is over, and the way to play an attempt. */
type Play<T extends PublisherPuzzle['type']> = {
  puzzle: Extract<PublisherPuzzle, { type: T }>
  run: Progress
  over: boolean
  check: Check
  flagged: Record<string, string>
  onFlag: (target: FlagTarget) => void
}
const results = panel + ' divide-y divide-[var(--ink-border)] py-1 text-sm sm:py-1 [&>li]:py-2'
const missed = 'text-[var(--ink-muted)]'

/** Renders the speech-bubble icon the publisher shows on flaggable misses. */
function FlagIcon() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="inline-block shrink-0"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  )
}

/**
 * Lists the guesses of a written round or clue the way the original does: the answers found, the accepted
 * non-answers, the misses with the line shown for each, and once the round is over the answers not found.
 */
function Guesses({
  found,
  accepted,
  wrong,
  left,
  flagged,
  flagTarget,
  onFlag,
}: Record<'found' | 'accepted' | 'wrong' | 'left', string[]> & {
  flagged: Record<string, string>
  flagTarget: (text: string) => FlagTarget
  onFlag: (target: FlagTarget) => void
}) {
  const chips = [
    ...found.map((text) => ({ text, mark: '✓', tone: 'font-semibold', miss: false })),
    ...accepted.map((text) => ({ text, mark: '○', tone: '', miss: false })),
    ...wrong.map((text) => ({ text, mark: '✗', tone: missed, miss: true })),
    ...left.map((text) => ({ text, mark: '', tone: missed + ' border-dashed', miss: false })),
  ]
  if (!chips.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5 text-sm">
      {chips.map(({ text, mark, tone, miss }, index) => {
        const target = miss ? flagTarget(text) : undefined
        const saved = target ? Boolean(flagged[target.key]) : false
        return (
          <li key={index} className={'orbs-chip-enter rounded-lg border border-[var(--ink-border)] px-2 py-1 ' + tone}>
            {target ? (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-left hover:text-[var(--ink-text)]"
                aria-label={`"${text}" - tap to flag as should-be-accepted`}
                onClick={() => onFlag(target)}
              >
                <span>
                  <PublisherOrbsText text={text} /> {mark}
                </span>
                <FlagIcon />
                {saved && <span className="text-xs font-medium text-[var(--ink-text)]">Flagged</span>}
              </button>
            ) : (
              <>
                <PublisherOrbsText text={text} /> {mark}
              </>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Collects a written round's or clue's guesses for `Guesses` from the run: `clue` is the clue's id, '' for a round
 * without clues.
 */
function guessesOf(
  run: Progress,
  clue: string,
  answers: Answer[],
  neutral: Answer[] | undefined,
  found: boolean[],
  over: boolean,
) {
  const kept = (run.neutral ?? []).flatMap(([from, name]) => (from === clue ? [name] : []))
  return {
    found: answers.filter((_, i) => found[i]).map(answerText),
    accepted: (neutral ?? []).filter((answer) => kept.includes(orbsAnswerName(answer))).map(answerText),
    wrong: (run.wrong ?? []).flatMap(([from, guess, name, shown]) =>
      from === clue ? [shown ?? name ?? guess ?? ''] : [],
    ),
    left: over ? answers.filter((_, i) => !found[i]).map(answerText) : [],
  }
}

const sortText = (text: string) => text.replace(/^\{\{[^}]+\}\}\s*/, '').toLowerCase()

/** Orders a matching column by explicit sort keys when present, or alphabetically ignoring leading markers. */
function sortedColumn(pairs: Extract<PublisherPuzzle, { type: 'bijection' }>['pairs'], side: 'A' | 'B'): string[] {
  const key = side === 'A' ? 'itemA' : 'itemB'
  const sort = side === 'A' ? 'sortA' : 'sortB'
  const byValue = new Map(pairs.map((pair) => [pair[key], pair]))
  return [...new Set(pairs.map((pair) => pair[key]))].sort((a, b) => {
    const da = byValue.get(a)?.[sort]
    const db = byValue.get(b)?.[sort]
    return da !== undefined && db !== undefined ? da - db : sortText(a).localeCompare(sortText(b))
  })
}

/**
 * A matching round: 2 columns of tiles to pair, then the pairs matched with the publisher's note on each, the wrong
 * pairs tried, and once the round is over the pairs missed.
 */
function Matching({ puzzle, run, over, check, flagged, onFlag }: Play<'bijection'>) {
  const [selection, select] = useState<{ side: 'itemA' | 'itemB'; text: string }>()
  const separator = puzzle.separator ?? '→'
  const remaining = puzzle.pairs.filter((pair) => !run.correct.includes(pair.id))
  const left = sortedColumn(remaining, 'A')
  const right = sortedColumn(remaining, 'B')
  const wrong = puzzle.original ? (run.wrong ?? []) : []
  // A wrong pair already tried cannot be picked again.
  const tried = (side: 'itemA' | 'itemB', text: string) =>
    !!selection &&
    selection.side !== side &&
    wrong.some(([a, b]) => (side === 'itemA' ? a === text && b === selection.text : a === selection.text && b === text))

  /** Picks a tile, or with a tile of the other column picked plays the pair. */
  function tap(side: 'itemA' | 'itemB', text: string) {
    if (!selection || selection.side === side) {
      select(selection?.text === text && selection.side === side ? undefined : { side, text })
      return
    }
    select(undefined)
    check(side === 'itemA' ? [text, selection.text] : [selection.text, text])
  }
  // The pairs missed come in the order of the column the publisher reveals by.
  const order = puzzle.revealOrder === 'B' ? right : left
  const rest = over
    ? [...remaining].sort(
        (a, b) =>
          order.indexOf(puzzle.revealOrder === 'B' ? a.itemB : a.itemA) -
          order.indexOf(puzzle.revealOrder === 'B' ? b.itemB : b.itemA),
      )
    : []
  const matched = run.correct.flatMap((id) => puzzle.pairs.find((pair) => pair.id === id) ?? [])

  return (
    <>
      {!over && (
        <div className={columns + ' bijection-container'} data-arrows="grab">
          {(
            [
              { side: 'itemA', title: puzzle.columnA, values: left },
              { side: 'itemB', title: puzzle.columnB, values: right },
            ] as const
          ).map(({ side, title, values }) => (
            <div key={side} className={column}>
              {title && (
                <h3 className="font-semibold">
                  <PublisherOrbsText text={title} />
                </h3>
              )}
              {values.map((text) => (
                <Tile
                  key={text}
                  text={text}
                  selected={selection?.side === side && selection.text === text}
                  disabled={tried(side, text)}
                  onClick={() => tap(side, text)}
                />
              ))}
            </div>
          ))}
        </div>
      )}
      {matched.length + wrong.length + rest.length > 0 && (
        <ul className={results}>
          {[...matched, ...rest].map((pair) => (
            <li key={pair.id} className={matched.includes(pair) ? '' : missed}>
              <div className="font-semibold">
                <PublisherOrbsText text={pair.matchedDisplay ?? pair.itemA + ' ' + separator + ' ' + pair.itemB} />
                {matched.includes(pair) && ' ✓'}
              </div>
              {pair.display && <PublisherOrbsText block text={pair.display} />}
            </li>
          ))}
          {wrong.map(([a, b], index) => {
            const key = 'pair:' + a + '::' + b
            const saved = Boolean(flagged[key])
            return (
              <li key={index} className={missed}>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-left hover:text-[var(--ink-text)]"
                  aria-label="Flag this pair as should-be-accepted"
                  onClick={() =>
                    onFlag({
                      key,
                      label: a + ' ' + separator + ' ' + b,
                      defaultMessage: `I think "${a}" and "${b}" should be accepted as a match.`,
                    })
                  }
                >
                  <span>
                    <s>
                      <PublisherOrbsText text={a + ' ' + separator + ' ' + b} />
                    </s>{' '}
                    ✗
                  </span>
                  <FlagIcon />
                  {saved && <span className="text-xs font-medium text-[var(--ink-text)]">Flagged</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

/**
 * A sorting round: each open item carries its own per-item category popover (shown on hover/focus on desktop, always
 * visible on touch/mobile), and answered or revealed items show their category chip, wrong pick and publisher note.
 */
function Sorting({ puzzle, run, over, check, flagged, onFlag }: Play<'categorization'>) {
  const [activeId, setActiveId] = useState<string>()
  const picked = new Map((puzzle.original ? (run.wrong ?? []) : []).map(([id, category]) => [id, category]))
  const remaining = puzzle.items.filter((item) => !run.correct.includes(item.id) && !picked.has(item.id))
  // An answered item names its category with the category's icon, unless the icon is a picture.
  const named = (category: string) =>
    ((puzzle.categoryIcons?.[category] ?? '').replace(/.*\{\{img:.*/s, '') + ' ' + category).trim()

  return (
    <ul className={panel + ' cat-list divide-y divide-[var(--ink-border)] py-1 sm:py-1'}>
      {puzzle.items.map((item) => {
        const correct = run.correct.includes(item.id)
        const wrongPick = picked.get(item.id)
        const open = !over && !correct && wrongPick === undefined
        const active = open && activeId === item.id
        return (
          <li
            key={item.id}
            data-active={active ? 'true' : undefined}
            className={'orbs-cat-row space-y-2 py-2.5 ' + (!open && !correct ? missed : '')}
            onMouseEnter={open ? () => setActiveId(item.id) : undefined}
            onMouseLeave={open ? () => setActiveId((cur) => (cur === item.id ? undefined : cur)) : undefined}
            onClick={open ? () => setActiveId(item.id) : undefined}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <span className="font-semibold">
                  <PublisherOrbsText text={item.text} />
                </span>
                {item.description && (
                  <div className="text-sm text-[var(--ink-muted)]">
                    <PublisherOrbsText block text={item.description} />
                  </div>
                )}
              </div>
              {open ? (
                <div className="orbs-cat-popover cat-popover shrink-0">
                  {puzzle.categories.map((category) => {
                    const left = remaining.filter((entry) => entry.category === category).length
                    const disabled = !!puzzle.showCategoryRemainingCounts && !left
                    const label = (
                      (puzzle.categoryIcons?.[category] ?? '') +
                      ' ' +
                      (puzzle.categoryButtonLabels?.[category] ?? category)
                    ).trim()
                    return (
                      <div key={category} className="flex flex-col items-center">
                        <button
                          type="button"
                          disabled={disabled}
                          aria-label={puzzle.categoryButtonLabels?.[category] !== undefined ? category : undefined}
                          className="min-h-9 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-paper)] px-2.5 py-1 text-sm font-medium text-[var(--ink-text)] hover:border-[var(--ink-accent)] disabled:opacity-40"
                          onClick={(event) => {
                            event.stopPropagation()
                            setActiveId(undefined)
                            check([item.id, category])
                          }}
                        >
                          <PublisherOrbsText text={label} />
                        </button>
                        {puzzle.showCategoryRemainingCounts && (
                          <span className="text-xs text-[var(--ink-muted)]">
                            <strong>{left}</strong> more
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="shrink-0 text-sm">
                  {wrongPick !== undefined && (
                    <>
                      <s>
                        <PublisherOrbsText text={named(wrongPick)} />
                      </s>
                      {' → '}
                    </>
                  )}
                  <PublisherOrbsText text={named(item.category)} />
                  {correct ? (
                    ' ✓'
                  ) : wrongPick !== undefined ? (
                    <button
                      type="button"
                      className="ml-1.5 inline-flex items-center gap-1 hover:text-[var(--ink-text)]"
                      aria-label="Flag this as should-be-accepted"
                      onClick={() =>
                        onFlag({
                          key: 'cat:' + item.id,
                          label: item.text + ' → ' + item.category,
                          defaultMessage: `Please take a look whether "${item.text}" belongs in "${item.category}".`,
                        })
                      }
                    >
                      <span>✗</span>
                      <FlagIcon />
                      {flagged['cat:' + item.id] && (
                        <span className="text-xs font-medium text-[var(--ink-text)]">Flagged</span>
                      )}
                    </button>
                  ) : (
                    ''
                  )}
                </div>
              )}
            </div>
            {!open && item.reveal && <PublisherOrbsText block text={item.reveal} />}
          </li>
        )
      })}
    </ul>
  )
}

type Written = Exclude<PublisherPuzzle, { type: 'bijection' | 'categorization' }>
type Answer = Clue['answers'][number]
const field = 'min-h-10 min-w-0 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-paper)] px-3 align-middle'

/**
 * The input of a written round, a clue or 1 blank of a clue. The puzzle's rules edit the guess as it is typed, Enter
 * or Submit plays it, and so does leaving the input unless the publisher turned that off. A guess the input mask
 * refuses stays in the input.
 */
function Guess({
  puzzle,
  clue,
  slot,
  label,
  placeholder,
  typed,
  check,
}: {
  puzzle: Written
  clue?: Clue
  slot?: number
  label: string
  placeholder: string
  typed?: (value: string) => void
  check: Check
}) {
  const [value, setValue] = useState('')
  const [rejected, setRejected] = useState(false)
  const mask = { ...puzzle.inputMask, ...clue?.inputMask }
  /** Keeps the text typed and tells the row that follows it. */
  function change(next: string) {
    setValue(next)
    typed?.(next)
  }
  /** Plays the guess and clears the input, unless the mask refused it. */
  function submit(guess: string) {
    if (!guess.trim()) return
    const move = clue ? [clue.id, guess, ...(slot === undefined ? [] : [String(slot)])] : [guess]
    if (!check(move)) {
      change('')
      return
    }
    setRejected(true)
    setTimeout(() => setRejected(false), 350)
  }
  return (
    <form
      className={
        (slot === undefined ? 'flex items-center gap-2' : 'mx-1 inline-flex items-center gap-1 align-middle') +
        (rejected ? ' orbs-mask-reject' : '')
      }
      onSubmit={(event) => {
        event.preventDefault()
        submit(value)
      }}
    >
      <input
        className={field + (slot === undefined && !mask.size ? ' flex-1' : '')}
        aria-label={label}
        value={value}
        size={mask.size ? Math.floor(mask.size) : slot === undefined ? undefined : 10}
        inputMode={clue?.inputType === 'number' || mask.allow === 'digits' ? 'numeric' : undefined}
        onChange={(event) => change(orbsTyped(event.target.value, puzzle, clue))}
        onBlur={() => {
          if (!puzzle.disableBlurSubmit) setTimeout(() => document.hasFocus() && submit(value), 0)
        }}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        maxLength={200}
        placeholder={placeholder}
      />
      <button
        type="submit"
        className={action + ' min-h-10 border border-[var(--ink-border)]'}
        disabled={!value.trim()}
        // Keeps the input focused, so pressing the button does not also play the guess by leaving the input.
        onMouseDown={(event) => event.preventDefault()}
      >
        Submit
      </button>
    </form>
  )
}

type Clue = Extract<PublisherPuzzle, { type: 'themed' }>['clues'][number]

/**
 * 1 clue of a clue round: its hint, with an input in each blank or 1 below, a consonant and vowel pattern to type
 * against when the puzzle has one, the clue's guesses, and the publisher's note once the clue is solved or the round
 * over.
 */
function ClueRow({
  puzzle,
  run,
  over,
  check,
  flagged,
  onFlag,
  clue,
  number,
}: Play<'themed'> & { clue: Clue; number: number }) {
  const [typed, setTyped] = useState('')
  const ids = orbsClueIds(clue)
  const found = clue.answers.map((_, i) => run.correct.includes(ids[i] ?? clue.id))
  const solved = ids.every((id) => run.correct.includes(id))
  const open = !solved && !over
  const names = clue.answers.map(orbsAnswerName)
  const answers: HintAnswers = { names, found: names.filter((_, i) => found[i]) }
  const hint = orbsHintText(open ? clue.hint : (clue.revealedHint ?? clue.hint), answers)
  const parts = hint.split('{{input}}')
  const left = found.filter((hit) => !hit).length
  const placeholder =
    ids.length > 1 ? (left < ids.length ? left + ' more...' : ids.length + ' answers...') : (clue.placeholder ?? '')
  // A blank of its own shows its answer once found or over. A single blank shows the answers found, or over the rest.
  const filled = clue.answers.filter((_, i) => (solved ? true : !found[i]))
  const pattern = puzzle.consonantVowelFeedback ? hint.match(/^([\s\S]*?)\n\n\{\{dim:([Cv]+)\}\}\s*$/) : null
  const letters = [
    ...typed
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[\s.'’-]/g, ''),
  ]
  return (
    <li className={'space-y-2 py-3 ' + (solved ? 'opacity-80' : '')}>
      {parts.length > 1 ? (
        <div className="text-lg leading-10">
          {parts.map((part, i) => (
            <span key={i}>
              <PublisherOrbsText text={part} answers={answers} />
              {i === parts.length - 1 ? null : orbsSlotted(clue) ? (
                open && !found[i] ? (
                  <Guess
                    puzzle={puzzle}
                    clue={clue}
                    slot={i}
                    label={`Clue ${number}, answer ${i + 1}`}
                    placeholder=""
                    check={check}
                  />
                ) : (
                  <strong>
                    <PublisherOrbsText text={clue.answers[i] === undefined ? '' : answerText(clue.answers[i])} />
                  </strong>
                )
              ) : open ? (
                <Guess
                  puzzle={puzzle}
                  clue={clue}
                  label={'Clue ' + number}
                  placeholder={placeholder || (puzzle.placeholder ?? '')}
                  check={check}
                />
              ) : (
                <strong>
                  <PublisherOrbsText text={filled.map(answerText).join(', ')} />
                </strong>
              )}
            </span>
          ))}
        </div>
      ) : (
        <>
          <div className="text-lg">
            <PublisherOrbsText block text={pattern?.[1] ?? hint} answers={answers} />
          </div>
          {pattern && (
            <div className="flex flex-wrap items-end gap-1 font-mono" aria-label="Consonant and vowel pattern">
              {[...pattern[2]!].map((want, i) => {
                const got = letters[i]
                const fits = got !== undefined && /^[a-z]$/.test(got) && ('aeiouy'.includes(got) ? 'v' : 'C') === want
                return (
                  <span key={i} className="inline-grid justify-items-center">
                    <span className={fits ? 'text-emerald-600' : 'text-red-600'}>
                      {!open || got === undefined ? ' ' : fits ? '✓' : '✗'}
                    </span>
                    <span className="opacity-65">{want}</span>
                  </span>
                )
              })}
              {open && letters.length > pattern[2]!.length && (
                <span className="ml-1 text-sm text-red-600">✗ {letters.length - pattern[2]!.length} extra</span>
              )}
            </div>
          )}
          {open && (
            <Guess
              puzzle={puzzle}
              clue={clue}
              label={'Clue ' + number}
              placeholder={placeholder || (puzzle.placeholder ?? '')}
              typed={setTyped}
              check={check}
            />
          )}
        </>
      )}
      <Guesses
        {...guessesOf(run, clue.id, clue.answers, clue.neutralAnswers, found, over && !orbsSlotted(clue))}
        {...(orbsSlotted(clue) && { found: [] })}
        flagged={flagged}
        flagTarget={(typed) => ({
          key: 'clue:' + clue.id + ':' + typed,
          label: typed,
          defaultMessage: `I think "${typed}" should be accepted for this clue.`,
        })}
        onFlag={onFlag}
      />
      {clue.reveal && !open && (
        <div className="clue-reveal text-sm">
          <PublisherOrbsText block text={clue.reveal} />
        </div>
      )}
    </li>
  )
}

/**
 * An open or long-list round: the counts left in each group, the publisher's progress list with a slot per answer,
 * 1 input whose placeholder says what is left or how far the next orb is, and the guesses made.
 */
function Listing({
  puzzle,
  run,
  over,
  check,
  flagged,
  onFlag,
  color,
}: Play<'open-ended' | 'long-list'> & { color: OrbColor }) {
  const found = puzzle.answers.map((_, i) => run.correct.includes(String(i)))
  const names = puzzle.answers.map(orbsAnswerName)
  const hit = names.filter((_, i) => found[i])
  const left = names.length - hit.length
  const next = puzzle.starThresholds.findIndex((threshold) => hit.length < threshold)
  const orb = { orange: '🟠', green: '🟢', blue: '🔵', purple: '🟣' }[color]
  // The original's plural: unchanged after an s, -ies after a consonant and y, else an added s.
  const noun = puzzle.placeholderNoun ?? ''
  const plural = noun.endsWith('s') ? noun : /[^aeiou]y$/i.test(noun) ? noun.slice(0, -1) + 'ies' : noun + 's'
  const placeholder =
    puzzle.type === 'long-list' || puzzle.placeholderMode === 'next-orb'
      ? next >= 0
        ? `${puzzle.starThresholds[next]! - hit.length} more for ${orb.repeat(next + 1)}`
        : left
          ? `${left} more ${left === 1 ? 'word' : 'words'}, but no more orbs to earn`
          : 'All words found!'
      : left + (noun ? ' ' + (left === 1 ? noun : plural) : '') + ' remaining...'
  const groups = (puzzle.groups ?? []).map((group) => ({
    ...group,
    left: group.members.filter((name) => !hit.includes(name)).length,
  }))
  return (
    <>
      {groups.length > 0 && (
        <div className={panel}>
          <p className="text-sm text-[var(--ink-muted)]">Answers remaining</p>
          <ul
            className={
              puzzle.groupDisplay === 'table' ? 'divide-y divide-[var(--ink-border)]' : 'flex flex-wrap gap-1.5'
            }
          >
            {groups.map(({ key, label, left }) => (
              <li
                key={key}
                className={
                  (puzzle.groupDisplay === 'table'
                    ? 'flex justify-between py-1.5'
                    : 'rounded-lg border border-[var(--ink-border)] px-2 py-1 text-sm') + (left ? '' : ' opacity-45')
                }
              >
                <span>{label}</span> <strong className="tabular-nums">{left || '✓'}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
      {puzzle.type === 'open-ended' && puzzle.progressList && (
        <div className={panel + ' answer-progress-list'}>
          <PublisherOrbsText block text={puzzle.progressList} answers={{ names, found: hit, all: over }} />
        </div>
      )}
      {!over && <Guess puzzle={puzzle} label="Answer" placeholder={placeholder} check={check} />}
      <Guesses
        {...guessesOf(run, '', puzzle.answers, puzzle.neutralAnswers, found, over)}
        flagged={flagged}
        flagTarget={(typed) => ({
          key: 'open:' + typed,
          label: typed,
          defaultMessage: `I think "${typed}" should be accepted for this puzzle.`,
        })}
        onFlag={onFlag}
      />
    </>
  )
}

const SEEN_HINTS_KEY = 'sfjc_publisher_orbs_hints'
type HintId = 'correct-1' | 'orb-1' | 'orb-3' | 'heart-1' | 'heart-3'
type TutorialHint = { id: HintId; text: string }

/** Returns the exact tutorial hint copy for a first-time milestone. */
function hintText(id: HintId, firstOrbThreshold: number): string {
  switch (id) {
    case 'correct-1':
      return `Correct answers fill orbs. ${firstOrbThreshold === 1 ? '1 answer fills' : `${firstOrbThreshold} answers fill`} the first orb here.`
    case 'orb-1':
      return 'Your first orb! Collect 6 across the four puzzles to win the day.'
    case 'orb-3':
      return 'You’ve maxed out this question!'
    case 'heart-1':
      return 'Each incorrect answer costs a heart. Lose all 3 and you can’t earn more orbs here.'
    case 'heart-3':
      return 'No hearts left. You keep your orbs and can still play for fun, but can’t earn more here.'
  }
}

/** Reads the set of tutorial hints already shown to this player. */
function loadSeenHints(): Set<HintId> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_HINTS_KEY) ?? 'null') as unknown
    if (Array.isArray(parsed)) return new Set(parsed as HintId[])
  } catch {}
  return new Set()
}

/** Marks a tutorial hint as seen so it is only shown once. */
function markHintSeen(id: HintId) {
  const seen = loadSeenHints()
  if (seen.has(id)) return
  seen.add(id)
  try {
    localStorage.setItem(SEEN_HINTS_KEY, JSON.stringify([...seen]))
  } catch {}
}

/** Reads saved miss flags for a round from localStorage. */
function loadFlags(key: string): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, string>
  } catch {}
  return {}
}

/** Modal dialog for flagging a missed guess as should-be-accepted, modelled on the publisher's feedback modal. */
function FlagDialog({
  target,
  savedNote,
  onSave,
  onClose,
}: {
  target: FlagTarget
  savedNote: string | undefined
  onSave: (message: string) => void
  onClose: () => void
}) {
  const titleId = useId()
  const [message, setMessage] = useState(savedNote ?? target.defaultMessage)
  const [status, setStatus] = useState<'editing' | 'saved'>('editing')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = message.trim()
    if (!trimmed) return
    onSave(trimmed)
    navigator.clipboard
      ?.writeText(trimmed)
      .then(() => setCopied(true))
      .catch(() => {})
    setStatus('saved')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md space-y-3 rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-4 shadow-xl"
      >
        <h3 id={titleId} className="text-base font-bold text-[var(--ink-text)]">
          Flag miss
        </h3>
        <p className="text-sm text-[var(--ink-muted)]">{target.label}</p>
        {status === 'saved' ? (
          <div className="space-y-3">
            <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
              Flagged locally{copied ? ' and copied to clipboard' : ''}.
            </p>
            <div className="flex justify-end">
              <button type="button" className={action + ' border border-[var(--ink-border)]'} onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <textarea
              rows={4}
              autoFocus
              aria-label="Flag reason"
              className="w-full rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] p-2.5 text-sm text-[var(--ink-text)]"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className={action + ' border border-[var(--ink-border)]'} onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className={action + ' border border-[var(--ink-accent)] font-semibold'}
                disabled={!message.trim()}
              >
                Flag miss
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

const ROMANS: ReadonlyArray<readonly [number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
]

/** Converts a positive edition integer to its Roman numeral. */
function romanNumeral(edition: number): string {
  if (!Number.isInteger(edition) || edition < 1) return ''
  let left = edition
  let out = ''
  for (const [value, symbol] of ROMANS) {
    while (left >= value) {
      out += symbol
      left -= value
    }
  }
  return out
}

/** Strips the trailing Roman edition suffix when the series dropdown shows it beside the title. */
function seriesTitle(title: string, currentEdition?: number): string {
  const roman = currentEdition ? romanNumeral(currentEdition) : ''
  const suffix = roman ? ' ' + roman : ''
  return suffix && title.endsWith(suffix) ? title.slice(0, -suffix.length) : title
}

/** Renders the series edition dropdown beside a multi-part puzzle's title. */
function SeriesMenu({ navigation }: { navigation: PublisherPuzzle['seriesNavigation'] }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!navigation || navigation.editions.length < 2) return null
  const current = romanNumeral(navigation.currentEdition)
  const others = [...navigation.editions]
    .filter((entry) => entry.edition !== navigation.currentEdition)
    .sort((a, b) => a.edition - b.edition)
  if (!others.length) return null

  return (
    <span ref={wrap} className="relative inline-block align-middle">
      <button
        type="button"
        aria-label={`Choose puzzle edition; current edition ${current}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-bg)] px-2 py-0.5 text-sm font-semibold text-[var(--ink-text)] hover:border-[var(--ink-accent)]"
      >
        <span>{current}</span>
        <svg
          width={12}
          height={12}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <span
          role="menu"
          className="absolute left-0 z-20 mt-1 min-w-44 rounded-lg border border-[var(--ink-border)] bg-[var(--ink-paper)] py-1 shadow-lg"
        >
          {others.map((entry) => (
            <a
              key={entry.id}
              role="menuitem"
              href={'https://dailyorbs.com' + entry.path}
              target="_blank"
              rel="noreferrer"
              onClick={() => setOpen(false)}
              className="block px-3 py-1.5 text-sm font-normal text-[var(--ink-text)] hover:bg-[var(--ink-bg)]"
            >
              {entry.title}
            </a>
          ))}
        </span>
      )}
    </span>
  )
}

const TOPIC_LABELS: Record<string, string> = {
  wordplay: 'Wordplay',
  vocabulary: 'Vocabulary',
  languages: 'Languages',
  science: 'Science',
  nature: 'Nature',
  health: 'Health',
  music: 'Music',
  'film-tv': 'Film & TV',
  literature: 'Literature',
  cartoons: 'Cartoons',
  games: 'Games',
  'arts-crafts': 'Arts & Crafts',
  'social-media': 'Social Media',
  celebrities: 'Celebrities',
  holidays: 'Holidays',
  sports: 'Sports',
  flags: 'Flags',
  countries: 'Countries',
  places: 'Places',
  history: 'History',
  politics: 'Politics',
  law: 'Law',
  religion: 'Religion',
  mythology: 'Mythology',
  philosophy: 'Philosophy',
  food: 'Food',
  business: 'Business',
  technology: 'Technology',
  transport: 'Transport',
}

/** Formats a puzzle topic slug the way the publisher does. */
function topicLabel(topic: string): string {
  if (TOPIC_LABELS[topic]) return TOPIC_LABELS[topic]
  const spaced = topic.replaceAll('-', ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/**
 * 1 round on its own screen: the publisher's title, notes and instructions, the round itself, the line shown for
 * the last attempt, the way to give up and see the answers, and the publisher's closing note once it is over.
 */
function Round({
  day,
  puzzle,
  color,
  progress,
  save,
}: {
  day: string
  puzzle: PublisherPuzzle
  color: OrbColor
  progress: Progress
  save: (next: Progress) => void
}) {
  const [feedback, setFeedback] = useState<string>()
  const [asking, ask] = useState(false)
  const flagKey = 'sfjc_publisher_orbs_flags:' + day + ':' + puzzle.id
  const [flags, setFlags] = useState<Record<string, string>>(() => loadFlags(flagKey))
  const [flagging, setFlagging] = useState<FlagTarget | null>(null)
  const [hints, setHints] = useState<TutorialHint[]>([])
  const over = orbsDone(puzzle, progress)
  const scored = orbsScored(puzzle, progress)

  /** Saves a flagged miss locally for this round. */
  function saveFlag(key: string, message: string) {
    const next = { ...flags, [key]: message }
    setFlags(next)
    try {
      localStorage.setItem(flagKey, JSON.stringify(next))
    } catch {}
  }

  /** Enqueues any first-time tutorial hints triggered by an attempt. */
  function queueHints(prev: Progress, next: Progress) {
    const seen = loadSeenHints()
    const triggered: HintId[] = []
    const prevOrbs = orbsOrbCount(puzzle, prev)
    const nextOrbs = orbsOrbCount(puzzle, next)
    if (puzzle.type !== 'long-list' && prev.correct.length === 0 && next.correct.length >= 1)
      triggered.push('correct-1')
    if (prevOrbs < 1 && nextOrbs >= 1) triggered.push('orb-1')
    else if (prevOrbs < 3 && nextOrbs >= 3) triggered.push('orb-3')
    if (puzzle.type !== 'long-list') {
      if (prev.misses === 0 && next.misses === 1) triggered.push('heart-1')
      else if (prev.misses < ORB_LIVES && next.misses >= ORB_LIVES) triggered.push('heart-3')
    }
    const fresh = triggered.filter((id) => !seen.has(id))
    if (!fresh.length) return
    const firstThreshold = puzzle.starThresholds[0] ?? 1
    setHints((queue) => {
      const added = fresh
        .filter((id) => !queue.some((item) => item.id === id))
        .map((id) => ({ id, text: hintText(id, firstThreshold) }))
      return added.length ? [...queue, ...added] : queue
    })
  }

  useEffect(() => {
    if (hints[0]) markHintSeen(hints[0].id)
  }, [hints])

  /** Plays 1 attempt, shows its line, saves the round if it changed and tells whether the mask refused it. */
  function check(move: OrbsMove) {
    const next = playOrbs(puzzle, progress, move)
    if (!next) return
    setFeedback(next.message)
    if (next.run !== progress) {
      queueHints(progress, next.run)
      save(next.run)
    }
    return next.refused
  }
  const play = { run: progress, over, check, flagged: flags, onFlag: setFlagging }

  return (
    <section className="space-y-3" data-puzzle-id={puzzle.id}>
      <div className={panel + ' border-t-4 ' + colors[color]}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="flex flex-wrap items-center gap-2 font-lora text-2xl font-bold text-[var(--ink-text)]">
            <span>
              {puzzle.seriesNavigation && puzzle.seriesNavigation.editions.length >= 2
                ? seriesTitle(puzzle.title, puzzle.seriesNavigation.currentEdition)
                : puzzle.title}
            </span>
            <SeriesMenu navigation={puzzle.seriesNavigation} />
          </h2>
          <ProgressMarks puzzle={puzzle} progress={progress} color={color} />
        </div>
        <div className="mt-2 space-y-2 text-[var(--ink-text)]">
          {puzzle.notice && (
            <div className="text-sm">
              <PublisherOrbsText block text={puzzle.notice} />
            </div>
          )}
          <PublisherOrbsText block text={puzzle.description} />
          {puzzle.explanation && (
            <div className="text-sm text-[var(--ink-muted)]">
              <PublisherOrbsText block text={puzzle.explanation} />
            </div>
          )}
        </div>
      </div>
      {hints[0] && (
        <aside
          aria-label="Puzzle hint"
          className={
            panel + ' flex items-center justify-between gap-3 border-[var(--ink-accent)] bg-[var(--ink-paper)] text-sm'
          }
        >
          <p>{hints[0].text}</p>
          <button
            type="button"
            className={action + ' shrink-0 border border-[var(--ink-border)]'}
            onClick={() => setHints((queue) => queue.slice(1))}
          >
            Got it
          </button>
        </aside>
      )}
      {puzzle.type === 'bijection' ? (
        <Matching puzzle={puzzle} {...play} />
      ) : puzzle.type === 'categorization' ? (
        <Sorting puzzle={puzzle} {...play} />
      ) : puzzle.type === 'themed' ? (
        <ul className={panel + ' divide-y divide-[var(--ink-border)] py-0 sm:py-0'}>
          {puzzle.clues.map((clue, index) => (
            <ClueRow key={clue.id} puzzle={puzzle} {...play} clue={clue} number={index + 1} />
          ))}
        </ul>
      ) : (
        <Listing puzzle={puzzle} {...play} color={color} />
      )}
      {over ? (
        <p role="status" className={panel}>
          {progress.misses >= ORB_LIVES ? 'Out of lives' : progress.ended ? 'Round ended' : 'Round complete'} ·{' '}
          {progress.correct.length} found
        </p>
      ) : (
        <>
          <p role="status" className="min-h-6 text-sm text-[var(--ink-muted)]">
            {feedback && <PublisherOrbsText text={feedback} />}
          </p>
          {scored && (
            <p className="text-sm">
              {progress.misses >= ORB_LIVES ? 'Out of lives. Your orbs are kept' : 'All 3 orbs earned'} — keep playing
              for fun, or show the answers.
            </p>
          )}
          {asking && !scored ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Reveal all remaining answers? This ends the round.</span>
              <button type="button" className={action + ' border border-[var(--ink-border)]'} onClick={() => check([])}>
                Reveal
              </button>
              <button
                type="button"
                className={action + ' border border-[var(--ink-border)]'}
                onClick={() => ask(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={action + ' border border-[var(--ink-border)]'}
              onClick={() => (scored ? check([]) : ask(true))}
            >
              Show answers
            </button>
          )}
        </>
      )}
      {over && puzzle.reveal && (
        <div className={panel}>
          <PublisherOrbsText
            block
            text={puzzle.reveal}
            {...('answers' in puzzle && {
              answers: { names: puzzle.answers.map(orbsAnswerName), found: [], all: true },
            })}
          />
        </div>
      )}
      {puzzle.footnote && (
        <div className="text-sm text-[var(--ink-muted)]">
          <PublisherOrbsText block text={puzzle.footnote} />
        </div>
      )}
      {puzzle.topics && puzzle.topics.length > 0 && (
        <p className="text-center text-sm text-[var(--ink-muted)]">Tags: {puzzle.topics.map(topicLabel).join(', ')}</p>
      )}
      {flagging && (
        <FlagDialog
          target={flagging}
          savedNote={flags[flagging.key]}
          onSave={(message) => saveFlag(flagging.key, message)}
          onClose={() => setFlagging(null)}
        />
      )}
    </section>
  )
}

const VICTORY_ORBS = ['🟠', '🟢', '🔵', '🟣', '🟠', '🟢']

/** Plays the non-blocking orb bloom celebration when a day finishes with at least 6 orbs. */
function VictoryCelebration({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 2600)
    return () => clearTimeout(timer)
  }, [onDone])
  return (
    <div className="orbs-victory-celebration" role="status" aria-live="polite" aria-atomic="true">
      <div className="relative h-56 w-56">
        {VICTORY_ORBS.map((orb, i) => {
          const angle = ((i * 60 - 90) * Math.PI) / 180
          const x = Math.round(Math.cos(angle) * 86) + 'px'
          const y = Math.round(Math.sin(angle) * 86) + 'px'
          return (
            <span
              key={i}
              aria-hidden="true"
              className="orbs-victory-orb"
              style={{ ['--orb-x' as string]: x, ['--orb-y' as string]: y, ['--orb-delay' as string]: i * 70 + 'ms' }}
            >
              {orb}
            </span>
          )
        })}
        <div className="orbs-victory-center flex h-full flex-col items-center justify-center gap-1 rounded-full bg-[var(--ink-paper)]/90 shadow-lg">
          <span className="text-3xl" aria-hidden="true">
            🏆
          </span>
          <span className="font-lora text-base font-bold text-[var(--ink-text)]">Day complete!</span>
        </div>
      </div>
    </div>
  )
}

function Edition({ edition, color }: { edition: PublisherOrbsEdition; color: OrbColor | undefined }) {
  const { day, playable } = edition
  const storageKey = (slot: OrbColor) => 'sfjc_publisher_orbs:' + day + ':' + slot + ':' + playable[slot].id
  const [progress, setProgress] = useState(
    () =>
      Object.fromEntries(ORB_COLORS.map((slot) => [slot, loadProgress(storageKey(slot), playable[slot])])) as Record<
        OrbColor,
        Progress
      >,
  )
  const [notice, setNotice] = useState('')
  const [celebrating, setCelebrating] = useState(false)
  const untouched = ORB_COLORS.every((slot) => !progress[slot].correct.length && !progress[slot].misses)
  const over = (runs: Record<OrbColor, Progress>) => ORB_COLORS.every((slot) => orbsScored(playable[slot], runs[slot]))
  const finished = over(progress)
  const ranked = day >= PUBLISHER_ORBS_RANKED_FROM && ORB_COLORS.every((slot) => progress[slot].moves)
  const orbs = (slot: OrbColor) => orbsOrbCount(playable[slot], progress[slot])
  const total = ORB_COLORS.reduce((sum, slot) => sum + orbs(slot), 0)
  const share =
    'Daily Orbs · ' +
    day +
    '\n' +
    ORB_COLORS.map((slot) => '●'.repeat(orbs(slot)) + '○'.repeat(3 - orbs(slot))).join(' ') +
    '\n' +
    total +
    '/' +
    GAMES.orbs.max +
    ' · sfjc.dev'

  // Stores the changed rounds only, so a round synced from another device is not overwritten by this page's older
  // copy. Sends the day's attempts for the server to replay once every round's orbs are final. The first result sent is
  // the one kept, so playing on for fun changes nothing.
  function saveAll(next: Record<OrbColor, Progress>, changed: readonly OrbColor[] = ORB_COLORS, send = true) {
    setProgress(next)
    for (const slot of changed)
      try {
        localStorage.setItem(storageKey(slot), JSON.stringify(next[slot]))
      } catch {}
    if (!send || day < PUBLISHER_ORBS_RANKED_FROM || !over(next)) return
    const score = ORB_COLORS.reduce((sum, slot) => sum + orbsOrbCount(playable[slot], next[slot]), 0)
    if (!finished && score >= 6) setCelebrating(true)
    const moves = Object.fromEntries(ORB_COLORS.map((slot) => [slot, next[slot].moves])) as Partial<OrbsMoves>
    if (!ORB_COLORS.every((slot) => moves[slot])) return
    logResult('orbs', score, score, day, { moves, solved: score === GAMES.orbs.max, sourceDate: day })
  }

  // Rounds another device played arrive through the state mirror and replace this page's copy.
  useEffect(() => {
    const onPulled = (e: Event) => {
      if ((e as CustomEvent<string[]>).detail.some((k) => k.startsWith('sfjc_publisher_orbs:' + day + ':')))
        setProgress(
          Object.fromEntries(
            ORB_COLORS.map((slot) => [slot, loadProgress(storageKey(slot), playable[slot])]),
          ) as Record<OrbColor, Progress>,
        )
    }
    window.addEventListener(STATE_PULLED, onPulled)
    return () => window.removeEventListener(STATE_PULLED, onPulled)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  // A day this player finished on another device opens on that run.
  useEffect(() => {
    const player = getPlayer()
    if (!player || !untouched || day < PUBLISHER_ORBS_RANKED_FROM) return
    const controller = new AbortController()
    void fetch('/api/results/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ group: player.group, name: player.name, game: 'orbs', day }),
    })
      .then((response) => (response.ok ? (response.json() as Promise<{ result: { moves?: OrbsMoves } | null }>) : null))
      .then((saved) => {
        const moves = saved?.result?.moves
        // A round started here while the lookup was out keeps this device's run.
        if (!moves || ORB_COLORS.some((slot) => loadProgress(storageKey(slot), playable[slot]).moves?.length)) return
        const runs = ORB_COLORS.map((slot) => replayOrbs(playable[slot], moves[slot] ?? []))
        if (runs.every((run, i) => run && orbsScored(playable[ORB_COLORS[i]!], run)))
          saveAll(
            Object.fromEntries(ORB_COLORS.map((slot, i) => [slot, runs[i]])) as Record<OrbColor, Progress>,
            ORB_COLORS,
            false,
          )
      })
      .catch(() => {})
    return () => controller.abort()
    // Runs once per edition: a player who has started here keeps this device's run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  if (color)
    return (
      <div className="orbs-shell space-y-3">
        <Link
          className="inline-block py-2 text-sm font-semibold underline"
          href={editionHref(day)}
          prefetch={false}
          data-hotkey="Escape"
        >
          ← All four puzzles
        </Link>
        <Round
          key={color}
          day={day}
          puzzle={playable[color]}
          color={color}
          progress={progress[color]}
          save={(next) => saveAll({ ...progress, [color]: next }, [color])}
        />
      </div>
    )
  return (
    <nav aria-label="Publisher Orbs puzzles" className="orbs-shell space-y-3" data-arrows="grab">
      {celebrating && <VictoryCelebration onDone={() => setCelebrating(false)} />}
      {edition.originalDate && edition.originalDate !== day && (
        <p className="text-sm text-[var(--ink-muted)]">Originally published {edition.originalDate}</p>
      )}
      {finished && (
        <div className={panel + ' space-y-2 bg-[var(--ink-paper)] text-center'}>
          <h2 className="text-xl font-bold" data-testid="orbs-result">
            {total}/{GAMES.orbs.max} orbs
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">{ranked ? <SavedNote /> : 'Practice · not ranked'}</p>
          <button
            type="button"
            className={action + ' border border-[var(--ink-border)]'}
            data-hotkey="s"
            onClick={() =>
              navigator.clipboard.writeText(share).then(
                () => setNotice('Result copied.'),
                () => setNotice(share),
              )
            }
          >
            Copy result
          </button>
          <p role="status" className="min-h-5 text-sm whitespace-pre-line text-[var(--ink-muted)]">
            {notice}
          </p>
        </div>
      )}
      {ORB_COLORS.map((slot, i) => (
        <Link
          key={slot}
          href={editionHref(day, slot)}
          prefetch={false}
          data-hotkey={String(i + 1)}
          className={panel + ' block border-t-4 bg-[var(--ink-paper)] hover:bg-[var(--ink-bg)] ' + colors[slot]}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-lora text-xl font-bold text-[var(--ink-text)]">{playable[slot].title}</h2>
            <ProgressMarks puzzle={playable[slot]} progress={progress[slot]} color={slot} />
          </div>
          <p className="mt-1 text-sm text-[var(--ink-text)]">
            <PublisherOrbsText text={playable[slot].description} />
          </p>
        </Link>
      ))}
    </nav>
  )
}

function LoadEdition({ day, color }: { day: string; color: OrbColor | undefined }) {
  const [edition, setEdition] = useState<PublisherOrbsEdition>()
  const [error, setError] = useState(false)
  /** The UTC hour today's edition comes out, set while the publisher has not released it. */
  const [release, setRelease] = useState<number>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/orbs/publisher?d=' + day + '&play=1', { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) {
          const body = (await response.json()) as { notYet?: boolean; releaseUtcHour?: number }
          if (body.notYet && !controller.signal.aborted) return setRelease(body.releaseUtcHour ?? 10)
        }
        if (!response.ok) throw new Error('Could not load the edition')
        const result = (await response.json()) as PublisherOrbsEdition
        if (result.day !== day || !result.playable) throw new Error('Edition date did not match')
        if (!controller.signal.aborted) {
          setRelease(undefined)
          setEdition(result)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [day, attempt])
  if (release !== undefined && !edition) {
    const at = new Date()
    at.setUTCHours(release, 0, 0, 0)
    return (
      <div className={panel + ' space-y-2'}>
        <p role="status">
          Resets at{' '}
          {at
            .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
            .replace(':00', '')
            .replace(' ', '')
            .toLowerCase()}
        </p>
        <Link
          href={'/games/orbs?d=' + shiftDay(day, -1)}
          className="inline-flex min-h-10 items-center rounded-full border border-[var(--ink-border)] bg-[var(--ink-bg)] px-4 text-sm font-medium hover:border-[var(--ink-accent)]"
        >
          Play yesterday’s Orbs
        </Link>
      </div>
    )
  }
  if (error)
    return (
      <div className={panel}>
        <p role="alert">Could not load the publisher’s puzzles for {day}.</p>
        <button
          type="button"
          className="mt-2 min-h-10 underline"
          onClick={() => {
            setError(false)
            retry(attempt + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  return edition ? <Edition edition={edition} color={color} /> : <p role="status">Loading the Daily Orbs edition…</p>
}

export default function PublisherOrbs() {
  const params = useSearchParams()
  const today = useSiteDay()
  const requested = params.get('d')
  const day = validDay(requested) ? requested : today
  const color = ORB_COLORS.find((slot) => slot === params.get('puzzle'))

  return (
    <div className="daily-game mx-auto w-full max-w-3xl" data-testid="publisher-orbs">
      <DayNav
        title="Daily Orbs"
        path={path}
        day={day || undefined}
        publishedOnly
        minDay={PUBLISHER_ORBS_FIRST_DAY}
        keys={GAME_KEYS.orbs}
        info={
          <>
            <p>Pick any puzzle. Tap two tiles to match them, choose a category, or type your answer.</p>
            <p>Correct answers earn orbs. Most rounds give you three lives. Long lists allow unlimited guesses.</p>
            <p>Out of lives or at 3 orbs, a round’s orbs are final and you can keep playing it for fun.</p>
            <p style={{ color: 'var(--ink-muted)' }}>Scoring: {GAMES.orbs.rules}</p>
            <p style={{ color: 'var(--ink-muted)' }}>Everyone gets the same puzzle each day (Pacific time).</p>
            <p>
              Puzzles by{' '}
              <a className="underline" href="https://dailyorbs.com">
                Daily Orbs
              </a>
              .
            </p>
          </>
        }
      >
        <Link className={action} href="/games/orbs/archive">
          Archive
        </Link>
      </DayNav>
      {day && <LoadEdition key={day} day={day} color={color} />}
    </div>
  )
}
