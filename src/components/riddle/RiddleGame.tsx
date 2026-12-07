'use client'

/*
 * Daily Riddle views: today's riddle (or a past day's via ?d=) with progressive hints and the answer, and the
 * archive of past days with tag and difficulty filters. Pictures are fetched as SVG text and inlined, so their
 * labels use the page's Patrick Hand font.
 */
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react'
import { shiftDay, validDay } from '@/lib/daily'
import { useSiteDay } from '@/lib/play-day'
import {
  isMatchstick,
  loadProgress,
  PROGRESS_KEY,
  PROGRESS_SAVED,
  RIDDLE_EPOCH,
  riddleDays,
  riddleFor,
  saveProgress,
  type Riddle,
  type RiddleProgress,
} from '@/lib/riddle'
import { playSound } from '@/lib/sound'
import { STATE_PULLED } from '@/lib/stateSync'

const svgCache = new Map<string, Promise<string>>()
const btn =
  'min-h-11 rounded-lg border px-4 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-40 ' +
  'focus-visible:ring-2 focus-visible:ring-[var(--ink-accent)] focus-visible:outline-none'
const pic = 'mx-auto my-3 w-full overflow-hidden rounded-lg border [&_svg]:block [&_svg]:h-auto [&_svg]:w-full'
const ink = { color: 'var(--ink-text)' }
const muted = { color: 'var(--ink-muted)' }

/**
 * Formats a YYYY-MM-DD day as e.g. "Monday, December 7".
 */
function longDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}

/**
 * Renders a riddle picture inline, renaming its element ids so 2 copies on 1 page never collide.
 */
function RiddleSvg({ file, label, wide }: { file: string; label: string; wide: boolean }) {
  const prefix = `r${useId().replace(/[^a-zA-Z0-9]/g, '')}-`
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    if (!svgCache.has(file)) {
      svgCache.set(
        file,
        fetch(`/riddles/${file}`).then((r) => {
          if (!r.ok) throw Error(`riddle picture ${r.status}`)
          return r.text()
        }),
      )
    }
    svgCache
      .get(file)!
      .then((t) => {
        if (live) {
          setSvg(
            t
              .replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
              .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
              .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`),
          )
        }
      })
      .catch(() => svgCache.delete(file))
    return () => {
      live = false
    }
  }, [file, prefix])
  return (
    <div
      role="img"
      aria-label={label}
      className={`${pic} ${wide ? 'max-w-3xl' : 'max-w-xl'}`}
      style={{ borderColor: 'var(--ink-border)', minHeight: svg ? undefined : '8rem' }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

/**
 * Calls back when riddle progress changes here, in another tab, or by a sync pull from another device.
 */
function subscribeProgress(cb: () => void) {
  const evs = [STATE_PULLED, PROGRESS_SAVED, 'storage']
  for (const e of evs) window.addEventListener(e, cb)
  return () => {
    for (const e of evs) window.removeEventListener(e, cb)
  }
}

/**
 * Shows a riddle's difficulty as 5 dots, filled up to its level.
 */
function Dots({ n }: { n: number }) {
  return (
    <span aria-label={`Difficulty ${n} of 5`} title={`Difficulty ${n} of 5`} style={{ color: 'var(--ink-accent)' }}>
      {'●'.repeat(n)}
      <span style={{ opacity: 0.3 }}>{'●'.repeat(5 - n)}</span>
    </span>
  )
}

/**
 * Renders a riddle's tags as small chips.
 */
function Tags({ tags }: { tags: string[] }) {
  return (
    <>
      {tags.map((t) => (
        <span
          key={t}
          className="rounded-full border px-2 text-sm"
          style={{ borderColor: 'var(--ink-border)', ...muted }}
        >
          {t}
        </span>
      ))}
    </>
  )
}

/**
 * Plays one riddle: setup and picture, Hint 1, then Hint 2, then the answer with its explanation and picture.
 * Progress saves to this browser as it changes.
 */
function RiddleCard({ riddle }: { riddle: Riddle }) {
  const raw = useSyncExternalStore(
    subscribeProgress,
    () => localStorage.getItem(PROGRESS_KEY + riddle.id) ?? '',
    () => '',
  )
  // eslint-disable-next-line react-hooks/exhaustive-deps -- raw is the stored value loadProgress parses.
  const p = useMemo(() => loadProgress(riddle.id), [raw, riddle.id])
  const wide = isMatchstick(riddle)

  /**
   * Applies a change to the latest saved progress, so a newer copy synced from another device is kept, and plays
   * the flip for a reveal and a chime for a solve.
   */
  function update(change: (cur: RiddleProgress) => Partial<RiddleProgress>) {
    const cur = loadProgress(riddle.id)
    const next = { ...cur, ...change(cur) }
    saveProgress(riddle.id, next)
    playSound(next.solved && !cur.solved ? 'correct' : 'flip')
  }

  return (
    <article
      className="rounded-xl border p-3 sm:p-6"
      style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-paper)' }}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Dots n={riddle.difficulty} />
        <Tags tags={riddle.tags} />
      </div>
      <h2 className="font-lora text-2xl leading-tight font-semibold sm:text-3xl" style={ink}>
        {riddle.title}
      </h2>
      <p className="mt-2 whitespace-pre-line" style={ink}>
        {riddle.setup}
      </p>
      {riddle.img && <RiddleSvg file={riddle.img} label={`${riddle.title} picture`} wide={wide} />}

      <div className="mt-4 flex flex-wrap gap-2">
        {riddle.hints.map((_, i) => (
          <button
            key={i}
            type="button"
            className={btn}
            style={{ borderColor: 'var(--ink-text)', ...ink, borderStyle: p.hints > i ? 'dashed' : 'solid' }}
            disabled={p.hints !== i || p.answer}
            onClick={() => update(() => ({ hints: i + 1 }))}
          >
            Hint {i + 1}
          </button>
        ))}
        <button
          type="button"
          className={btn}
          style={{ borderColor: 'var(--ink-text)', ...ink, borderStyle: p.answer ? 'dashed' : 'solid' }}
          disabled={p.answer}
          onClick={() => update(() => ({ answer: true }))}
        >
          Answer
        </button>
        <button
          type="button"
          className={`${btn} ml-auto`}
          style={
            p.solved
              ? { borderColor: 'var(--ink-accent)', backgroundColor: 'var(--ink-accent)', color: '#fff' }
              : { borderColor: 'var(--ink-accent)', color: 'var(--ink-accent)' }
          }
          aria-pressed={p.solved}
          onClick={() => update((cur) => ({ solved: !cur.solved }))}
        >
          {p.solved ? 'Solved ✓' : 'I got it'}
        </button>
      </div>

      {riddle.hints.slice(0, p.answer ? riddle.hints.length : p.hints).map((h, i) => (
        <p
          key={i}
          className="mt-3 rounded-r-lg border-l-4 px-3 py-1"
          style={{ borderColor: 'var(--ink-accent)', backgroundColor: 'var(--ink-bg)', ...ink }}
        >
          <span style={{ color: 'var(--ink-accent)' }}>Hint {i + 1}.</span> {h}
        </p>
      ))}
      {p.answer && (
        <div
          className="mt-3 rounded-r-lg border-l-4 px-3 py-2"
          style={{ borderColor: 'var(--ink-accent)', backgroundColor: 'var(--ink-bg)', ...ink }}
        >
          <p className="text-lg" style={{ color: 'var(--ink-accent)' }}>
            {riddle.answer}
          </p>
          <p className="mt-1">{riddle.explanation}</p>
          {riddle.answer_img && (
            <RiddleSvg file={riddle.answer_img} label={`${riddle.title} answer picture`} wide={wide} />
          )}
        </div>
      )}
    </article>
  )
}

/**
 * Shows today's riddle, or the riddle of the day in ?d=, with links to the days around it and the archive.
 */
export function RiddleToday() {
  const today = useSiteDay()
  const asked = useSearchParams().get('d')
  const day = asked && validDay(asked) && asked >= RIDDLE_EPOCH && asked <= today ? asked : today
  const riddle = day ? riddleFor(day) : null
  const prev = day > RIDDLE_EPOCH ? shiftDay(day, -1) : ''
  const next = day && day < today ? shiftDay(day, 1) : ''
  const navLink = 'min-h-11 rounded-lg px-3 py-2 hover:underline'

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="space-y-1">
        <h1 className="font-lora text-3xl font-semibold sm:text-4xl" style={ink}>
          Daily Riddle
        </h1>
        <p style={muted}>
          {day ? longDay(day) : ' '}
          {day && day !== today ? ' (past riddle)' : ''} · easy on Monday, hardest on the weekend
        </p>
      </header>
      <nav className="flex flex-wrap items-center gap-1" style={{ color: 'var(--ink-accent)' }}>
        {prev ? (
          <Link href={`/games/riddle?d=${prev}`} prefetch={false} className={navLink} onClick={() => playSound('page')}>
            ← Previous
          </Link>
        ) : null}
        {next ? (
          <Link
            href={next === today ? '/games/riddle' : `/games/riddle?d=${next}`}
            prefetch={false}
            className={navLink}
            onClick={() => playSound('page')}
          >
            Next →
          </Link>
        ) : null}
        <Link href="/games/riddle/archive" className={`${navLink} ml-auto`}>
          Archive
        </Link>
      </nav>
      {riddle && <RiddleCard key={riddle.id} riddle={riddle} />}
    </div>
  )
}

/**
 * Lists every past day's riddle with its status here, filterable by tag and difficulty.
 */
export function RiddleArchive() {
  const today = useSiteDay()
  const days = useMemo(() => (today ? riddleDays(today) : []), [today])
  const [tag, setTag] = useState('')
  const [level, setLevel] = useState(0)
  const stored = useCallback(
    () => days.map(({ riddle }) => localStorage.getItem(PROGRESS_KEY + riddle.id) ?? '').join('\n'),
    [days],
  )
  const raw = useSyncExternalStore(subscribeProgress, stored, () => '')
  const progress = useMemo(
    () => Object.fromEntries(days.map(({ riddle }) => [riddle.id, loadProgress(riddle.id)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- raw is the stored values loadProgress parses.
    [days, raw],
  )
  const tags = useMemo(() => [...new Set(days.flatMap(({ riddle }) => riddle.tags))].sort(), [days])
  const shown = days.filter(
    ({ riddle }) => (!tag || riddle.tags.includes(tag)) && (!level || riddle.difficulty === level),
  )
  const chip = 'min-h-10 min-w-10 rounded-full border px-3 transition'

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="space-y-1">
        <h1 className="font-lora text-3xl font-semibold sm:text-4xl" style={ink}>
          Riddle Archive
        </h1>
        <p style={muted}>
          <Link href="/games/riddle" className="hover:underline" style={{ color: 'var(--ink-accent)' }}>
            Today&apos;s riddle
          </Link>{' '}
          · {shown.length} of {days.length} days
        </p>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter by tag"
          value={tag}
          onChange={(e) => {
            setTag(e.target.value)
            playSound('tap')
          }}
          className="min-h-10 rounded-full border px-3"
          style={{ borderColor: 'var(--ink-text)', backgroundColor: 'var(--ink-paper)', ...ink }}
        >
          <option value="">all tags</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <div role="group" aria-label="Filter by difficulty" className="flex flex-wrap gap-1">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={level === n}
              className={chip}
              style={
                level === n
                  ? { borderColor: 'var(--ink-text)', backgroundColor: 'var(--ink-text)', color: 'var(--ink-bg)' }
                  : { borderColor: 'var(--ink-text)', ...ink }
              }
              onClick={() => {
                setLevel(n)
                playSound('tap')
              }}
            >
              {n || 'any'}
            </button>
          ))}
        </div>
      </div>
      <ul className="list-none space-y-2 p-0">
        {shown.map(({ day, riddle }) => {
          const p = progress[riddle.id]
          return (
            <li key={day}>
              <Link
                href={day === today ? '/games/riddle' : `/games/riddle?d=${day}`}
                className="block rounded-lg border px-3 py-2 transition hover:-translate-y-0.5"
                style={{ borderColor: 'var(--ink-border)', backgroundColor: 'var(--ink-paper)' }}
              >
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-sm" style={muted}>
                    {longDay(day)}
                  </span>
                  <span className="ml-auto text-sm" style={{ color: 'var(--ink-accent)' }}>
                    {p?.solved
                      ? 'solved ✓'
                      : p?.answer
                        ? 'answer seen'
                        : p?.hints
                          ? p.hints === 1
                            ? '1 hint'
                            : '2 hints'
                          : ''}
                  </span>
                </div>
                <div className="font-lora text-lg font-semibold" style={ink}>
                  {riddle.title}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Dots n={riddle.difficulty} />
                  <Tags tags={riddle.tags} />
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
      {!shown.length && today && <p style={muted}>No past riddles match these filters.</p>}
    </div>
  )
}
