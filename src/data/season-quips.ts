/*
 * Pun banks for the seasonal line above the home tiles. Each day shows 1 line per bank, the same for every
 * visitor, and hovering or tapping the line steps to the next one.
 */

/** Holds the Dec 1-23 lines after the countdown, at least 23 so none repeats in a season. */
export const XMAS = [
  "snow joke, we're almost there",
  'let it snow, let it solve',
  "i'm dreaming of a white board",
  'snow place like home',
  'ice to see you again',
  'mistle-toe the line',
  'oh deer, so close',
  "santa's list: checked twice",
  'wreath-ing the finish line',
  'elf-improvement season',
  "don't be a grinch, solve a clue",
  'the plot thickens like eggnog',
  'cocoa for the brain',
  'gift wrap: a puzzle in paper',
  "there's snow business like it",
  'icicle be there soon',
  'carol-ing through the clues',
  "fir real, it's close",
  'pine-ing for presents',
  'reindeer games, anyone?',
  'yule be fine',
  'nut-cracking time',
  'a flurry of festive fun',
  'stocking up on stuffers',
  'sleigh all day',
  'bell-ieve in the countdown',
  'ho ho hold on tight',
  'tree-mendous news',
  'tinsel: shiny and unsolvable',
  'ready, set, sleigh',
]

/** Holds the Christmas Eve lines, 1 per year. */
export const XMAS_EVE = [
  'all through the house, one more clue',
  'leave out cookies and a crossword',
  'santa checks his list, you check your grid',
  'sleep tight, the sleigh is packed',
  "'twas the night, and all is bright",
  'tonight, even the grid is quiet',
]

/** Holds the Christmas Day lines, 1 per year. */
export const XMAS_DAY = [
  'merry christmas, solve something nice',
  'merry christmas (5 across, obviously)',
  'unwrap, sip, repeat. merry christmas',
  'merry christmas, may your gifts fit',
  'merry christmas, from my grid to yours',
  'the best gift today is time',
]

/** Holds the Dec 26-31 lines after the countdown to midnight, at least 6 so none repeats. */
export const NYE = [
  'drop the ball, not the streak',
  'countdown to a clean grid',
  'resolutions: solve more',
  'auld lang syne, new clue',
  'pop the cork, fill the grid',
  'ten, nine, eight, spelling bee',
  'sparkle till midnight',
  'new year, new puzzle streak',
  'cheers to a pangram year',
  'out with old, in with new',
  'midnight kiss, then bedtime',
  'last call, last clue',
]

/** Holds the New Year's Day lines, 1 per year. */
export const NEW_YEAR = [
  'happy new year, fresh clues await',
  'new year, same love for a good puzzle',
  'new year: more pangrams, fewer typos',
  'resolution: 1 puzzle a day',
  'fresh calendar, blank grid',
  'happy new year, clean slate',
  'happy new year, may your streak hold',
  'new year, new whiteboard wipe',
]

/** Returns the line at index i of a bank, wrapping around its end. */
export function quipAt(bank: string[], i: number): string {
  return bank[((i % bank.length) + bank.length) % bank.length]!
}
