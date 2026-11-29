'use client'

/**
 * Plays the publisher's 4 Daily Orbs puzzles for a date. Every scoring attempt is kept, so a day whose orbs are all
 * final is sent to the boards and the server replays it for the score. A round then goes on for fun.
 */

import Link from 'next/link'
import { SavedNote } from '@/components/daily/ScoreSync'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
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

const path = '/games/orbs'
const colors: Record<OrbColor, string> = {
  orange: 'border-t-orange-500 text-orange-700 dark:text-orange-300',
  green: 'border-t-emerald-500 text-emerald-700 dark:text-emerald-300',
  blue: 'border-t-sky-500 text-sky-700 dark:text-sky-300',
  purple: 'border-t-violet-500 text-violet-700 dark:text-violet-300',
}
const tile = 'w-full min-h-11 rounded-xl border p-2 text-sm transition sm:p-3 sm:text-base'
const panel = 'rounded-xl border border-[var(--ink-border)] p-3 sm:p-4'
// The 2 sides of a matching or sorting round. The shorter side stays on screen while the longer one scrolls, so a
// tall column of photos or items never pushes its answers out of reach, and a side taller than the screen scrolls
// on its own.
const columns = 'grid grid-cols-2 items-start gap-2 sm:gap-4'
const column = 'sticky top-2 max-h-[calc(100svh-1rem)] min-w-0 space-y-2 overflow-y-auto p-0.5'
/** Plays 1 attempt and tells whether the input mask refused it. */
type Check = (move: OrbsMove) => boolean | undefined
type Progress = OrbsRun

const editionHref = (day: string, color?: OrbColor) => path + '?d=' + day + (color ? '&puzzle=' + color : '')

function ProgressMarks({ puzzle, progress }: { puzzle: PublisherPuzzle; progress: Progress }) {
  const orbs = orbsOrbCount(puzzle, progress)
  const remaining = ORB_LIVES - progress.misses
  return (
    <span className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-lg leading-none">
      <span role="img" aria-label={orbs + ' of 3 orbs'}>
        {'●'.repeat(orbs) + '○'.repeat(3 - orbs)}
      </span>
      {puzzle.type !== 'long-list' && (
        <span role="img" aria-label={remaining + ' of 3 lives'}>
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

/** What every kind of round is drawn from: its state, whether it is over, and the way to play an attempt. */
type Play<T extends PublisherPuzzle['type']> = {
  puzzle: Extract<PublisherPuzzle, { type: T }>
  run: Progress
  over: boolean
  check: Check
}
const results = panel + ' divide-y divide-[var(--ink-border)] py-1 text-sm sm:py-1 [&>li]:py-2'
const missed = 'text-[var(--ink-muted)]'

/**
 * Lists the guesses of a written round or clue the way the original does: the answers found, the accepted
 * non-answers, the misses with the line shown for each, and once the round is over the answers not found.
 */
function Guesses({ found, accepted, wrong, left }: Record<'found' | 'accepted' | 'wrong' | 'left', string[]>) {
  const chips = [
    ...found.map((text) => ({ text, mark: '✓', tone: 'font-semibold' })),
    ...accepted.map((text) => ({ text, mark: '○', tone: '' })),
    ...wrong.map((text) => ({ text, mark: '✗', tone: missed })),
    ...left.map((text) => ({ text, mark: '', tone: missed + ' border-dashed' })),
  ]
  if (!chips.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5 text-sm">
      {chips.map(({ text, mark, tone }, index) => (
        <li key={index} className={'rounded-lg border border-[var(--ink-border)] px-2 py-1 ' + tone}>
          <PublisherOrbsText text={text} /> {mark}
        </li>
      ))}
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

/**
 * A matching round: 2 columns of tiles to pair, then the pairs matched with the publisher's note on each, the wrong
 * pairs tried, and once the round is over the pairs missed.
 */
function Matching({ puzzle, run, over, check }: Play<'bijection'>) {
  const [selection, select] = useState<{ side: 'itemA' | 'itemB'; text: string }>()
  const separator = puzzle.separator ?? '→'
  const remaining = puzzle.pairs.filter((pair) => !run.correct.includes(pair.id))
  // Independent column order keeps answers from lining up in feed order.
  const left = [
    ...new Set([...remaining].sort((a, b) => (a.sortA ?? Infinity) - (b.sortA ?? Infinity)).map((pair) => pair.itemA)),
  ]
  const right = [
    ...new Set(
      [...remaining]
        .sort((a, b) => (a.sortB ?? Infinity) - (b.sortB ?? Infinity) || a.itemB.localeCompare(b.itemB))
        .map((pair) => pair.itemB),
    ),
  ]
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
        <div className={columns} data-arrows="grab">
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
          {wrong.map(([a, b], index) => (
            <li key={index} className={missed}>
              <s>
                <PublisherOrbsText text={a + ' ' + separator + ' ' + b} />
              </s>{' '}
              ✗
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/**
 * A sorting round: the items still open and the categories to put them in, then each item answered with its
 * category, the wrong pick struck through, and the publisher's note. By the original's rules an item has 1 try.
 */
function Sorting({ puzzle, run, over, check, note }: Play<'categorization'> & { note: (message: string) => void }) {
  const [selected, select] = useState<string>()
  const picked = new Map((puzzle.original ? (run.wrong ?? []) : []).map(([id, category]) => [id, category]))
  const remaining = puzzle.items.filter((item) => !run.correct.includes(item.id) && !picked.has(item.id))
  const item = remaining.find((item) => item.id === selected)
  // An answered item names its category with the category's icon, unless the icon is a picture.
  const named = (category: string) =>
    ((puzzle.categoryIcons?.[category] ?? '').replace(/.*\{\{img:.*/s, '') + ' ' + category).trim()
  const shown = puzzle.items.filter((item) => over || !remaining.includes(item))
  return (
    <>
      {!over && (
        <div className={columns} data-arrows="grab">
          <div className={column}>
            <h3 className="font-semibold">Items</h3>
            {remaining.map((item) => (
              <Tile
                key={item.id}
                text={item.description ? item.text + '\n' + item.description : item.text}
                selected={item.id === selected}
                onClick={() => select(item.id === selected ? undefined : item.id)}
              />
            ))}
          </div>
          <div className={column}>
            <h3 className="font-semibold">Categories</h3>
            {puzzle.categories.map((category) => {
              const left = remaining.filter((item) => item.category === category).length
              return (
                <div key={category}>
                  <Tile
                    text={(
                      (puzzle.categoryIcons?.[category] ?? '') +
                      ' ' +
                      (puzzle.categoryButtonLabels?.[category] ?? category)
                    ).trim()}
                    disabled={!!puzzle.showCategoryRemainingCounts && !left}
                    onClick={() => {
                      if (!item) return note('Choose an item first.')
                      select(undefined)
                      check([item.id, category])
                    }}
                  />
                  {puzzle.showCategoryRemainingCounts && (
                    <p className="text-center text-xs text-[var(--ink-muted)]">
                      <strong>{left}</strong> more
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
      {shown.length > 0 && (
        <ul className={results}>
          {shown.map((item) => (
            <li key={item.id} className={run.correct.includes(item.id) ? '' : missed}>
              <div>
                <span className="font-semibold">
                  <PublisherOrbsText text={item.text} />
                </span>
                {' — '}
                {picked.has(item.id) && (
                  <>
                    <s>
                      <PublisherOrbsText text={named(picked.get(item.id)!)} />
                    </s>
                    {' → '}
                  </>
                )}
                <PublisherOrbsText text={named(item.category)} />
                {run.correct.includes(item.id) ? ' ✓' : picked.has(item.id) ? ' ✗' : ''}
              </div>
              {item.reveal && <PublisherOrbsText block text={item.reveal} />}
            </li>
          ))}
        </ul>
      )}
    </>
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
    if (!check(move)) change('')
  }
  return (
    <form
      className={slot === undefined ? 'flex items-center gap-2' : 'mx-1 inline-flex items-center gap-1 align-middle'}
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
function ClueRow({ puzzle, run, over, check, clue, number }: Play<'themed'> & { clue: Clue; number: number }) {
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
      />
      {clue.reveal && !open && (
        <div className="text-sm">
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
function Listing({ puzzle, run, over, check, color }: Play<'open-ended' | 'long-list'> & { color: OrbColor }) {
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
        <div className={panel}>
          <PublisherOrbsText block text={puzzle.progressList} answers={{ names, found: hit, all: over }} />
        </div>
      )}
      {!over && <Guess puzzle={puzzle} label="Answer" placeholder={placeholder} check={check} />}
      <Guesses {...guessesOf(run, '', puzzle.answers, puzzle.neutralAnswers, found, over)} />
    </>
  )
}

/**
 * 1 round on its own screen: the publisher's title, notes and instructions, the round itself, the line shown for
 * the last attempt, the way to give up and see the answers, and the publisher's closing note once it is over.
 */
function Round({
  puzzle,
  color,
  progress,
  save,
}: {
  puzzle: PublisherPuzzle
  color: OrbColor
  progress: Progress
  save: (next: Progress) => void
}) {
  const [feedback, setFeedback] = useState<string>()
  const [asking, ask] = useState(false)
  const over = orbsDone(puzzle, progress)
  const scored = orbsScored(puzzle, progress)

  /** Plays 1 attempt, shows its line, saves the round if it changed and tells whether the mask refused it. */
  function check(move: OrbsMove) {
    const next = playOrbs(puzzle, progress, move)
    if (!next) return
    setFeedback(next.message)
    if (next.run !== progress) save(next.run)
    return next.refused
  }
  const play = { run: progress, over, check }

  return (
    <section className="space-y-3">
      <div className={panel + ' border-t-4 ' + colors[color]}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="font-lora text-2xl font-bold text-[var(--ink-text)]">{puzzle.title}</h2>
          <ProgressMarks puzzle={puzzle} progress={progress} />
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
      {puzzle.type === 'bijection' ? (
        <Matching puzzle={puzzle} {...play} />
      ) : puzzle.type === 'categorization' ? (
        <Sorting puzzle={puzzle} {...play} note={setFeedback} />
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
    </section>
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
    const moves = Object.fromEntries(ORB_COLORS.map((slot) => [slot, next[slot].moves])) as Partial<OrbsMoves>
    if (!ORB_COLORS.every((slot) => moves[slot])) return
    const score = ORB_COLORS.reduce((sum, slot) => sum + orbsOrbCount(playable[slot], next[slot]), 0)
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
      <>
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
          puzzle={playable[color]}
          color={color}
          progress={progress[color]}
          save={(next) => saveAll({ ...progress, [color]: next }, [color])}
        />
      </>
    )
  return (
    <nav aria-label="Publisher Orbs puzzles" className="space-y-3" data-arrows="grab">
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
            <ProgressMarks puzzle={playable[slot]} progress={progress[slot]} />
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
