'use client'
import type { NoillirkPuzzle } from '@/lib/daily/noillirk'

/**
 * Loads one day's puzzle for a daily game and renders it under the shared header.
 */

import dynamic from 'next/dynamic'
import { useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import DayNav, { action } from '@/components/daily/DayNav'
import type { MiniPuzzle } from '@/components/mini/MiniPlay'
import { firstDay, isNytGame, playableDay, shiftDay, siteDay } from '@/lib/daily'
import { usePlayDay } from '@/lib/play-day'
import { useDailyPuzzle } from '@/lib/use-daily-puzzle'
import { GAME_KEYS } from '@/lib/game-keys'
import { GAMES, getPlayer, isPracticeResult, logResult, resultLabel } from '@/lib/results'
import { WONDERHOPS_MAX_SCORE } from '@/lib/wonderhops'
import { useSavedRun, type DailyGameId } from '@/lib/daily/saved-run'
import type { ConnectionsPuzzle } from '@/lib/connections'
import type { ArtifactDay } from '@/components/daily/AnthropeumPlay'
import type { KrillionPuzzle } from '@/components/daily/KrillionPlay'
import type { Party } from '@/lib/headcount'
import type { KabloomPuzzle } from '@/lib/kabloom'
import type { FamousPuzzle } from '@/lib/daily/famous'
import type { FermiPuzzle } from '@/lib/daily/fermi'
import type { WorldlePuzzle } from '@/lib/daily/worldle'
import type { DailyRollPuzzle } from '@/lib/daily/daily-roll'
import type { PerceptlePuzzle } from '@/lib/daily/perceptle'
import type { WonderhopsPuzzle } from '@/lib/daily/wonderhops'
import type { PooplePuzzle } from '@/lib/daily/poople'
import type { ContextoPuzzle } from '@/lib/daily/contexto'
import type { StatlasPuzzle } from '@/lib/daily/statlas'
import type { WorldWarpPuzzle } from '@/lib/world-warp'
import type { PyralinksSheet } from '@/lib/daily/pyralinks'
import type { TravlePuzzle } from '@/lib/daily/travle'
import type { MapTapPuzzle } from '@/lib/daily/maptap'
import type { Edition } from '@/lib/daily/chainle'
import type { FivefoldPuzzle } from '@/components/daily/FivefoldPlay'

/** Each game page downloads only its own player, so Wordle does not carry the Anthropeum map or the Mini grid. */
const LOAD = {
  kabloom: () => import('@/app/games/kabloom/play'),
  famous: () => import('@/app/games/famous/play'),
  fermi: () => import('@/app/games/fermi/play'),
  worldle: () => import('@/app/games/worldle/play'),
  'daily-roll': () => import('@/app/games/daily-roll/play'),
  perceptle: () => import('@/app/games/perceptle/play'),
  wonderhops: () => import('@/components/daily/WonderhopsPlay'),
  poople: () => import('@/app/games/poople/play'),
  contexto: () => import('@/app/games/contexto/play'),
  statlas: () => import('@/components/daily/StatlasPlay'),
  'world-warp': () => import('@/components/daily/WorldWarpPlay'),
  pyralinks: () => import('@/components/daily/PyralinksPlay'),
  travle: () => import('@/app/games/travle/play'),
  maptap: () => import('@/app/games/maptap/play'),
  headcount: () => import('@/app/games/headcount/play'),
  chainle: () => import('@/app/games/chainle/play'),
  mini: () => import('@/components/mini/MiniPlay'),
  connections: () => import('@/components/connections/ConnectionsPlay'),
  anthropeum: () => import('@/components/daily/AnthropeumPlay'),
  krillion: () => import('@/components/daily/KrillionPlay'),
  noillirk: () => import('@/components/daily/NoillirkPlay'),
  fivefold: () => import('@/components/daily/FivefoldPlay'),
}
const MiniPlay = dynamic(LOAD.mini)
const ConnectionsPlay = dynamic(LOAD.connections)
const AnthropeumPlay = dynamic(LOAD.anthropeum)
const KrillionPlay = dynamic(LOAD.krillion)
const NoillirkPlay = dynamic(LOAD.noillirk)
const KabloomPlay = dynamic(LOAD.kabloom)
const FamousPlay = dynamic(LOAD.famous)
const FermiPlay = dynamic(LOAD.fermi)
const WorldlePlay = dynamic(LOAD.worldle)
const DailyRollPlay = dynamic(LOAD['daily-roll'])
const PerceptlePlay = dynamic(LOAD.perceptle)
const WonderhopsPlay = dynamic(LOAD.wonderhops)
const WorldWarpPlay = dynamic(LOAD['world-warp'])
const PooplePlay = dynamic(LOAD.poople)
const ContextoPlay = dynamic(LOAD.contexto)
const StatlasPlay = dynamic(LOAD.statlas)
const PyralinksPlay = dynamic(LOAD.pyralinks)
const TravlePlay = dynamic(LOAD.travle)
const MapTapPlay = dynamic(LOAD.maptap)
const HeadcountPlay = dynamic(LOAD.headcount)
const ChainlePlay = dynamic(LOAD.chainle)
const FivefoldPlay = dynamic(LOAD.fivefold)

/** How each game plays, in the order a new player needs it. */
const HOW: Record<DailyGameId, string[]> = {
  connections: [
    'Find 4 groups of 4 words that share something.',
    'Select 4 words and tap Submit. A wrong guess costs 1 of your 4 mistakes.',
    '"One away..." means 3 of your 4 words belong together.',
    'Groups run from easiest (yellow) to hardest (purple).',
  ],
  mini: [
    'Fill the grid. Tap a square twice, or press Space, to switch Across and Down.',
    'Tab jumps to the next clue. The timer pauses when you leave the page.',
    'Autocheck marks wrong letters as you type and still ranks. Check and Reveal mark your solve as assisted, which does not rank.',
  ],
  krillion: [
    '7 prompts, 25 seconds each.',
    'Name 1 answer per prompt. Rarer accepted answers score more, up to 100.',
    'Wrong answers can be retried while the clock runs.',
  ],
  noillirk: [
    '10 prompts, 30 seconds each.',
    'Name 1 answer from the crowd. More common accepted answers score more (10 to 100 base points).',
    'Round weights increase from 1x to 4x, up to 2500 total points.',
  ],
  fivefold: [
    'Find the hidden 5-letter word in 6 tries. Type or tap letters, then Enter.',
    'A green tile is in the right spot. A yellow tile is in the word but in another spot. A gray tile is not in the word.',
    'Hard mode (optional, stays on until you turn it off, starts before a first guess): green letters stay put and yellow letters must be reused.',
  ],
  kabloom: [
    '7 or 8 rounds up the volcano. Each prompt has a short reading clock, then 25 seconds to answer.',
    'Wrong answers can be retried while the clock runs. Each answer works once, so an early pick can leave a later round with nothing left.',
    'A close misspelling comes back as a suggestion. Send it again to confirm.',
    'The climb ends at the summit or when a clock runs out. On a metres day a missed round earns 0 m, the climb goes on, and faster answers climb higher.',
  ],
  famous: [
    'Pick the topic with more search interest over the last 5 years in each comparison.',
    'The right topic stays on as the next comparison’s left side, with its total showing.',
  ],
  fermi: [
    '3 estimation questions. Type a number for each and lock it in. 2500, 2.5k and 1e4 all work.',
    'Each answer shows how many times off you were. 1.00× is exact.',
  ],
  'daily-roll': [
    'Name as many of the day’s category as you can. The clock starts at 30 seconds, and every 3 answers add 7.',
    'Every 3 answers also raise the multiplier, up to 5×. 6 seconds with no answer drops it a step.',
    'Small typos count. Naming the whole list is a Whiteout, with a bonus for the time left.',
  ],
  perceptle: [
    '5 quick tests: count the dots, mark where the ball lands, set an angle, keep a beat and split a line.',
    'Each scores up to 100 by how close you were. Fridays are harder.',
  ],
  wonderhops: [
    'Pick a direction: Sky (common), Abyss (rare), Past (oldest), or Future (newest).',
    'Answer 7 open-ended prompts (40 seconds in Abyss, 30 seconds in other modes). Rejected answers can be retried while the clock runs.',
  ],
  poople: [
    'Change 1 letter at a time to turn the start word into POOP. Every step must be a real 4-letter word.',
    'Par is the shortest ladder. Fewer steps is better.',
  ],
  contexto: [
    'Guess the secret word. Each guess shows its place in a list of every word sorted by meaning, 1 being the answer.',
    'Guess as many as you like. Hints reveal a closer word, and giving up shows the answer.',
  ],
  statlas: [
    'The land on each 3D globe stands as high as one statistic. Pick which statistic it is.',
    'There are 5 globes a day, 100 points each (500 max). Turn and zoom the globe, or press H for flat mode and B for borders.',
  ],
  'world-warp': [
    'Each round shows a world map where every country is resized in proportion to a mystery statistic.',
    'Pick which of the 4 statistics produced the warped map across 5 daily rounds.',
  ],
  pyralinks: [
    'Drag or tap two tiles to swap them across the 15-node pyramid.',
    'Tap any link to mark it orange so connected tiles move together as a group.',
    'Press Guess to check your pyramid (4 guesses max) — verified green links lock in place, and broken links show in red.',
    'Turn on Expert Mode to hide broken-link hints and earn the 🏅 mark on solved shares.',
  ],
  worldle: [
    'Name the country or territory from its outline in 6 guesses.',
    'Each miss shows how far away it is, which way to go and how close you are in percent.',
  ],
  travle: [
    'Link the 2 countries by naming the ones between them, in any order.',
    'Green is on a shortest route, orange is a detour that still helps, red does not help. Longer routes allow more extra guesses.',
  ],
  maptap: [
    'Drop a pin where each of the 5 places is, then lock it in.',
    'A tap scores up to 100 by distance. Round 3 counts double and rounds 4 and 5 triple, for 1,000 in all.',
  ],
  headcount: ['Predict the crowd’s split, ranking, median, underdog and pie. Lock in one guess per room.'],
  chainle: [
    'One word per round. Find the connection between the clues in the first four rounds and the closest word in round five.',
  ],
  anthropeum: [
    '10 museum artifacts. Pin where each was made and pick a 250-year period.',
    'Each artifact scores up to 5,000 for place and 5,000 for time.',
  ],
}

/** Per-game visual theme for the "not published yet" / "no edition" error state. */
const UNAVAILABLE_STYLE: Partial<Record<DailyGameId, { card: string; btn: string }>> = {
  kabloom: {
    card: 'rounded-2xl border border-[#ff7a2f]/40 bg-[#241418] p-5 text-[#fff4e0] shadow-lg',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-full bg-[#ff5a1f] px-4 py-1.5 text-sm font-bold text-white hover:brightness-110',
  },
  headcount: {
    card: 'border border-[#7c6aa8]/50 bg-[#161224] p-5 font-mono text-[#e9e3ff]',
    btn: 'mt-3 inline-flex min-h-10 items-center border border-[#ffb547] bg-[#ffb547] px-4 py-1.5 text-xs font-bold text-[#161224] uppercase hover:brightness-110',
  },
  chainle: {
    card: 'rounded-2xl border border-[#7c3aed]/35 bg-[#f7f4ff] p-5 text-[#1e1b4b]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-full bg-[#7c3aed] px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110',
  },
  famous: {
    card: 'rounded-2xl border border-[#1a73e8]/30 bg-[var(--ink-paper)] p-5 text-[var(--ink-text)]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-full bg-[#1a73e8] px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110',
  },
  fermi: {
    card: 'rounded-[24px] bg-[#FF5E3A] p-5 text-white shadow-lg',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-full bg-[#FFE566] px-4 py-1.5 text-sm font-extrabold text-[#191817] hover:brightness-105',
  },
  worldle: {
    card: 'rounded-2xl border border-emerald-500/35 bg-[#111827] p-5 text-[#f3f4f6]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-lg bg-[#16a34a] px-4 py-1.5 text-sm font-bold text-white hover:brightness-110',
  },
  travle: {
    card: 'rounded-2xl border border-[#504945] bg-[#282828] p-5 text-[#ebdbb2]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-lg bg-[#689d6a] px-4 py-1.5 text-sm font-bold text-[#fbf1c7] hover:brightness-110',
  },
  maptap: {
    card: 'rounded-2xl border border-[#44f8fb]/40 bg-[#000011] p-5 text-[#cfe8ff]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-full bg-gradient-to-r from-[#44f8fb] to-[#00bfff] px-4 py-1.5 text-sm font-bold text-[#0f1923] hover:brightness-105',
  },
  'daily-roll': {
    card: 'rounded-2xl border border-[#1F3954] bg-[#0a1622] p-5 text-[#e7f0f7]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-full bg-[#2F7FB5] px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110',
  },
  perceptle: {
    card: 'border border-[rgba(230,237,243,0.16)] bg-[#0c1014] p-5 font-mono text-[#e6edf3]',
    btn: 'mt-3 inline-flex min-h-10 items-center border border-[#2ed9ff] bg-[#2ed9ff] px-4 py-1.5 text-sm font-bold text-[#05242d] hover:brightness-110',
  },
  poople: {
    card: 'rounded-lg border border-black/10 bg-[#eeeeee] p-5 text-[#111111]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded bg-[#915d36] px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110',
  },
  contexto: {
    card: 'rounded-[10px] border border-[#423232]/20 bg-[#fffdfa] p-5 text-[#423232] dark:border-white/20 dark:bg-[#1e293b] dark:text-white',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-[10px] bg-[#1d9bf0] px-4 py-1.5 text-sm font-bold text-white hover:brightness-110',
  },
  statlas: {
    card: 'rounded-xl border border-indigo-200/60 bg-[#f4f5fc] p-5 text-[#1e2238] dark:border-indigo-900/50 dark:bg-[#191b2a] dark:text-[#eef0ff]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-lg bg-[#454bb8] px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110',
  },
  pyralinks: {
    card: 'rounded-xl border border-white/15 bg-[#21071b] p-5 text-[#f5eef3]',
    btn: 'mt-3 inline-flex min-h-10 items-center rounded-lg bg-[#f97316] px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110',
  },
  wonderhops: {
    card: 'border border-[#ece6da33] bg-[#090e15] p-5 font-mono text-[#ece6da]',
    btn: 'mt-3 inline-flex min-h-10 items-center bg-[#dccfb8] px-4 py-1.5 text-sm font-semibold text-[#141a22] hover:brightness-105',
  },
}

/**
 * Renders the daily game for the `?d=` day, or today.
 */
export default function DailyGame({ game }: { game: DailyGameId }) {
  const params = useSearchParams()
  const raw = params.get('d')
  const day = usePlayDay(playableDay(game, raw) ? raw : null, game)
  const { data: loaded, error, missingEdition, retry } = useDailyPuzzle(game, day)
  // A day already finished under this name opens on its saved result, so the game waits for that check.
  const saved = useSavedRun(game, day, loaded?.puzzle)
  const data = saved.ready && !saved.played ? loaded : undefined
  // A run finished on another device while this page was open remounts the game on its result.
  const key = `${game}:${day}:${saved.rev}`
  // Fetches the player's code alongside the puzzle instead of after it.
  useEffect(() => void LOAD[game](), [game])
  const info = (
    <>
      <ul className="list-disc space-y-1 pl-4">
        {HOW[game].map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {isNytGame(game) && <p>Original NYT puzzle for the selected publication date.</p>}
      <p style={{ color: 'var(--ink-muted)' }}>Scoring: {GAMES[game].rules}</p>
      <p style={{ color: 'var(--ink-muted)' }}>Everyone gets the same puzzle each day (Pacific time).</p>
      {isNytGame(game) && (
        <Link className="block underline" href="/games/archives">
          Browse past puzzles
        </Link>
      )}
    </>
  )
  return (
    <div
      className={`daily-game mx-auto w-full ${game === 'anthropeum' || game === 'krillion' ? 'max-w-none' : game === 'fivefold' ? 'max-w-lg md:max-w-xl' : 'max-w-4xl'}`}
      data-testid={`daily-${game}`}
    >
      <DayNav
        title={GAMES[game].title}
        path={GAMES[game].url}
        day={day}
        publishedOnly={
          isNytGame(game) ||
          [
            'chainle',
            'headcount',
            'kabloom',
            'famous',
            'fermi',
            'worldle',
            'travle',
            'maptap',
            'daily-roll',
            'perceptle',
            'poople',
            'contexto',
            'statlas',
            'pyralinks',
            'wonderhops',
            'world-warp',
          ].includes(game)
        }
        minDay={firstDay(game)}
        info={info}
        keys={GAME_KEYS[game]}
      >
        {game === 'mini' && day <= siteDay() && (
          <Link className={action} href={`/games/crossword?edition=mini&d=${day}`}>
            Play together
          </Link>
        )}
        {(game === 'chainle' || game === 'headcount' || game === 'kabloom' || game === 'contexto') && (
          <Link className={action} href={`/games/${game}/archive`}>
            Archive
          </Link>
        )}
      </DayNav>
      {data && day <= siteDay() && isPracticeResult(game, day) && (
        <p className="mb-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
          Started as a future preview · not ranked
        </p>
      )}
      {error && (
        <div
          className={
            UNAVAILABLE_STYLE[game]?.card ??
            'rounded-xl border border-[var(--ink-border)] bg-[var(--ink-paper)] p-5 text-[var(--ink-text)]'
          }
          data-testid={missingEdition ? 'daily-missing-edition' : 'daily-unavailable'}
        >
          <p className="text-sm font-medium" role={missingEdition ? 'status' : 'alert'}>
            {error}
          </p>
          {missingEdition ? (
            day !== siteDay() ? (
              <Link
                href={GAMES[game].url}
                prefetch={false}
                className={UNAVAILABLE_STYLE[game]?.btn ?? 'mt-3 inline-block text-sm font-semibold underline'}
              >
                Go to today&apos;s puzzle
              </Link>
            ) : (
              shiftDay(day, -1) >= firstDay(game) && (
                <Link
                  href={`${GAMES[game].url}?d=${shiftDay(day, -1)}`}
                  prefetch={false}
                  className={UNAVAILABLE_STYLE[game]?.btn ?? 'mt-3 inline-block text-sm font-semibold underline'}
                >
                  Play yesterday&apos;s puzzle
                </Link>
              )
            )
          ) : (
            <button
              type="button"
              className={UNAVAILABLE_STYLE[game]?.btn ?? 'mt-3 text-sm font-semibold underline'}
              onClick={retry}
            >
              Try again
            </button>
          )}
        </div>
      )}
      {!data && !error && !saved.played && <p style={{ color: 'var(--ink-muted)' }}>Loading the daily puzzle…</p>}
      {saved.played && (
        <div className="rounded-xl bg-[var(--ink-paper)] p-4 text-center" data-testid="daily-played">
          <h2 className="text-xl font-bold">{resultLabel({ game, day, ...saved.played })}</h2>
          <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
            {getPlayer()?.name} already played this day · saved to your daily scores
          </p>
        </div>
      )}
      {data && game === 'kabloom' && <KabloomPlay key={key} puzzle={data.puzzle as KabloomPuzzle} dailyDay={day} />}
      {data && game === 'famous' && <FamousPlay key={key} puzzle={data.puzzle as FamousPuzzle} dailyDay={day} />}
      {data && game === 'fermi' && <FermiPlay key={key} puzzle={data.puzzle as FermiPuzzle} dailyDay={day} />}
      {data && game === 'daily-roll' && (
        <DailyRollPlay key={key} puzzle={data.puzzle as DailyRollPuzzle} dailyDay={day} />
      )}
      {data && game === 'perceptle' && (
        <PerceptlePlay key={key} puzzle={data.puzzle as PerceptlePuzzle} dailyDay={day} />
      )}
      {data && game === 'wonderhops' && (
        <WonderhopsPlay
          key={key}
          puzzle={data.puzzle as WonderhopsPuzzle}
          dailyDay={day}
          onFinish={({ score, stats, moves }) => {
            logResult('wonderhops', score, stats.solved, day, {
              seconds: stats.seconds,
              solved: score > 0,
              max: WONDERHOPS_MAX_SCORE,
              sourceDate: data.sourceDate,
              puzzleId: String((data.puzzle as WonderhopsPuzzle).editionId),
              moves,
            })
          }}
        />
      )}
      {data && game === 'poople' && <PooplePlay key={key} puzzle={data.puzzle as PooplePuzzle} dailyDay={day} />}
      {data && game === 'contexto' && <ContextoPlay key={key} puzzle={data.puzzle as ContextoPuzzle} dailyDay={day} />}
      {data && game === 'statlas' && <StatlasPlay key={key} puzzle={data.puzzle as StatlasPuzzle} dailyDay={day} />}
      {data && game === 'world-warp' && <WorldWarpPlay key={key} puzzle={data.puzzle as WorldWarpPuzzle} />}
      {data && game === 'pyralinks' && (
        <PyralinksPlay key={key} puzzle={data.puzzle as PyralinksSheet} dailyDay={day} />
      )}
      {data && game === 'worldle' && <WorldlePlay key={key} puzzle={data.puzzle as WorldlePuzzle} dailyDay={day} />}
      {data && game === 'travle' && <TravlePlay key={key} puzzle={data.puzzle as TravlePuzzle} dailyDay={day} />}
      {data && game === 'maptap' && <MapTapPlay key={key} puzzle={data.puzzle as MapTapPuzzle} dailyDay={day} />}
      {data && game === 'headcount' && <HeadcountPlay key={key} puzzle={data.puzzle as Party} />}
      {data && game === 'chainle' && <ChainlePlay key={key} puzzle={data.puzzle as Edition} />}
      {data && game === 'mini' && <MiniPlay key={key} puzzle={data.puzzle as MiniPuzzle} dailyDay={day} />}
      {data && game === 'connections' && (
        <ConnectionsPlay
          key={key}
          basePath="/games/connections"
          idOrSlug={(data.puzzle as ConnectionsPuzzle).slug}
          initialPuzzle={data.puzzle as ConnectionsPuzzle}
          dailyDay={day}
        />
      )}
      {data && game === 'anthropeum' && <AnthropeumPlay key={key} puzzle={data.puzzle as ArtifactDay} dailyDay={day} />}
      {data && game === 'fivefold' && <FivefoldPlay key={key} puzzle={data.puzzle as FivefoldPuzzle} dailyDay={day} />}
      {data && game === 'krillion' && <KrillionPlay key={key} puzzle={data.puzzle as KrillionPuzzle} dailyDay={day} />}
      {data && game === 'noillirk' && <NoillirkPlay key={key} puzzle={data.puzzle as NoillirkPuzzle} dailyDay={day} />}
    </div>
  )
}
