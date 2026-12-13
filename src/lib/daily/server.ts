import { isNytGame } from '@/lib/daily'
import { nytPuzzle } from '@/lib/daily/nyt'
import type { GameId } from '@/lib/results'
export async function dailyPuzzle(
  game: GameId,
  day: string,
): Promise<{ day: string; sourceDate: string; puzzle: unknown }> {
  if (game === 'anthropeum') {
    const { anthropeumPuzzle } = await import('@/lib/daily/anthropeum')
    const puzzle = await anthropeumPuzzle(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'krillion') {
    const { krillionForDay } = await import('@/lib/daily/krillion')
    const puzzle = await krillionForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'noillirk') {
    const { noillirkForDay } = await import('@/lib/daily/noillirk')
    const puzzle = await noillirkForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'kabloom') {
    const { kabloomForDay } = await import('./kabloom')
    const puzzle = await kabloomForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'famous') {
    const { famousForDay } = await import('./famous')
    const puzzle = await famousForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'fermi') {
    const { fermiForDay } = await import('./fermi')
    const puzzle = await fermiForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'daily-roll') {
    const { dailyRollForDay } = await import('./daily-roll')
    const puzzle = await dailyRollForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'perceptle') {
    const { perceptleForDay } = await import('./perceptle')
    const puzzle = await perceptleForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'statlas') {
    const { statlasForDay } = await import('./statlas')
    const puzzle = await statlasForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'wonderhops') {
    const { wonderhopsForDay } = await import('./wonderhops')
    const puzzle = await wonderhopsForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'poople') {
    const { poopleForDay } = await import('./poople')
    const puzzle = await poopleForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'pyralinks') {
    const { pyralinksForDay } = await import('./pyralinks')
    const puzzle = await pyralinksForDay(day)
    return { day, sourceDate: puzzle.day, puzzle }
  }
  if (game === 'worldle') {
    const { worldleForDay } = await import('./worldle')
    const puzzle = await worldleForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'travle') {
    const { travleForDay } = await import('./travle')
    const puzzle = await travleForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'maptap') {
    const { maptapForDay } = await import('./maptap')
    const puzzle = await maptapForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'headcount') {
    const { headcountForDay } = await import('./headcount')
    const puzzle = await headcountForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'chainle') {
    const { chainleForDay } = await import('./chainle')
    const puzzle = await chainleForDay(day)
    return { day, sourceDate: puzzle.date, puzzle }
  }
  if (game === 'world-warp') {
    const { worldWarpForDay } = await import('./world-warp')
    const puzzle = await worldWarpForDay(day)
    if (!puzzle) throw new Error('World Warp edition for this date is not released yet')
    return { day, sourceDate: puzzle.day, puzzle }
  }
  if (game === 'orbs') {
    const { orbsForDay } = await import('@/lib/daily/orbs')
    return { day, sourceDate: day, puzzle: await orbsForDay(day) }
  }
  if (game === 'crossword') {
    // The solution stays on the server: rooms check entries against it.
    const { crosswordForDay } = await import('@/lib/puzzle-rooms/crossword')
    const board = await crosswordForDay(day, false)
    const puzzle = Object.fromEntries(
      Object.entries(board)
        .filter(([key]) => key !== 'solution' && key !== 'alternatives')
        .map(([key, value]) =>
          key === 'overlays' && value && typeof value === 'object' && 'beforeStart' in value
            ? [key, { beforeStart: value.beforeStart }]
            : [key, value],
        ),
    )
    return { day, sourceDate: board.date, puzzle }
  }
  if (isNytGame(game)) return { day, sourceDate: day, puzzle: await nytPuzzle(game, day) }
  throw new Error('Unknown daily game')
}
