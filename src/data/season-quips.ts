/*
 * Pun banks for the seasonal line above the home tiles, keyed by theme. Each day shows 1 line per theme, the same for
 * every visitor, and hovering or tapping the line steps to the next one. A line is a one-liner, or a { q, a } joke
 * whose punchline shows on the next hover or tap. A single-day holiday with 2+ lines also takes the line on the day
 * before, with a different pick than the day itself. Themes beyond the live Christmas season hold placeholder lines
 * until their banks are written.
 */

/** Names 1 line: a one-liner, or a setup and its punchline. */
export type Quip = string | { q: string; a: string }

/** Holds the lines for each theme. */
export const QUIPS = {
  christmas: [
    { q: 'what do snowmen eat for breakfast?', a: 'frosted flakes' },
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
  ],
  christmasEve: [
  'all through the house, one more clue',
  'leave out cookies and a crossword',
  'santa checks his list, you check your grid',
  'sleep tight, the sleigh is packed',
  "'twas the night, and all is bright",
  'tonight, even the grid is quiet',
  ],
  christmasDay: [
  'merry christmas, solve something nice',
  'merry christmas (5 across, obviously)',
  'unwrap, sip, repeat. merry christmas',
  'merry christmas, may your gifts fit',
  'merry christmas, from my grid to yours',
  'the best gift today is time',
  ],
  nye: [
    { q: 'what did the calendar say on dec 31?', a: 'my days are numbered' },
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
  ],
  newYear: [
  'happy new year, fresh clues await',
  'new year, same love for a good puzzle',
  'new year: more pangrams, fewer typos',
  'resolution: 1 puzzle a day',
  'fresh calendar, blank grid',
  'happy new year, clean slate',
  'happy new year, may your streak hold',
  'new year, new whiteboard wipe',
  ],
  winter: [
    "snow way, it's cold again",
    'snow problem, grab a pencil',
    "it's a snow day, solve all day",
  ],
  puzzleDay: [
    'happy puzzle day, piece it together',
    'puzzle day: every piece counts',
    'today, getting stumped is the point',
  ],
  groundhog: [
    'groundhog day: see shadow, solve again',
    '6 more weeks of winter, 6 more puzzles',
    "phil's forecast: more indoor puzzling",
  ],
  lunarNewYear: [
    'happy lunar new year, year of the goat',
    'happy lunar new year, stay sure-footed',
    "here's to a baa-rilliant year",
  ],
  valentine: [
    "you're my type of puzzle",
    'you had me at pangram',
    "you're a perfect set",
  ],
  eid: [
    'eid mubarak, sweet treats all around',
    'eid mubarak, may your table be full',
    'eid mubarak, with sweets and sunshine',
  ],
  piDay: [
    'happy pi day, 3.14159 reasons to snack',
    'pi day: irrational, but delicious',
    'happy pi day, easy as pie',
  ],
  stPatricks: [
    "happy st patrick's day, feeling lucky?",
    'luck of the irish, luck of the draw',
    'three leaves make a set',
  ],
  spring: [
    'spring has sprung a new puzzle',
    "bloom where you're planted",
    'thyme to spring into action',
  ],
  holi: [
    'happy holi, color your whole grid',
    'happy holi, may your day be bright',
    'happy holi, spread the colors',
  ],
  easter: [
    'happy easter, egg-cellent clue hunting',
    'some bunny loves puzzles',
    'hop to it, the hunt is on',
  ],
  aprilFools: [
    'april fools: 1 across is a lie',
    'trust nothing today, even this line',
    "the joke's on you, or is it",
  ],
  earthDay: [
    'happy earth day, go outside',
    'earth day: solve a puzzle, plant a tree',
    'earth day: you rock, literally',
  ],
  mothersDay: [
    'mom: solver of all my problems',
    "happy mother's day, you're the best answer",
    'mom knows the answer, always',
  ],
  juneteenth: [
    'happy juneteenth, a day of freedom',
    'happy juneteenth, with joy and reflection',
    'happy juneteenth, june 19, 1865 remembered',
  ],
  fathersDay: [
    "happy father's day, king of the dad joke",
    'dad: the original search engine',
    "dad's got the answer, or a pun",
  ],
  summer: [
    "sun's out, pens out",
    'summer: grids, shades, lemonade',
    'happy 4th of july, solve with a bang',
  ],
  may4th: [
    { q: 'what did yoda say when he saw himself in 4k?', a: 'hdmi' },
    { q: 'what program do jedi use to open pdfs?', a: 'adobe wan kenobi' },
    { q: 'where did luke get his new hand?', a: 'the second-hand store' },
    { q: 'why did anakin cross the road?', a: 'to get to the dark side' },
  ],
  tauDay: [
    'happy tau day, twice the pi',
    'tau day: a full circle, finally',
    '6.28 is the new 3.14',
  ],
  eclipse: [
    'watch the sun take a break',
    'eclipse day: the sun clocks out',
    "the sun's on break over spain",
  ],
  perseids: [
    'perseids tonight: wish upon a clue',
    'shooting stars: look up, then solve',
    'star light, star bright, guess the clue',
  ],
  pirate: [
    'talk like a pirate day, arr you ready',
    "ahoy, solve the seven c's",
    'avast, a crossword be ahead',
  ],
  fall: [
    'first day of fall, leaf it to us',
    'autumn: sweater weather, crossword weather',
    'back to school: pencils sharpened',
  ],
  moleDay: [
    "holy moly, it's mole day",
    'mole day: avogadro would be proud',
    'happy mole day, 6.02 times 10 to the 23rd',
  ],
  diwali: [
    'happy diwali, may your day glow',
    'happy diwali, a festival of lights',
    'happy diwali, lamps lit and sweets shared',
  ],
  halloween: [
    'happy halloween, boo-tiful grids',
    'no tricks, just treats and a clue',
    'ghouls just wanna have fun',
  ],
  muertos: [
    'feliz día de los muertos',
    'feliz día de los muertos, marigolds glow',
    'feliz día de los muertos, con cariño',
  ],
  thanksgiving: [
    'happy thanksgiving, gobble up a grid',
    'thankful for puzzles and pie',
    'stuffing: the best 8-letter clue',
  ],
  crossword: [
    'longest night: more time to solve',
    'winter solstice, the night is long, solve',
    'happy crossword day, 1 across: fun',
  ],
  hanukkah: [
    'happy hanukkah, 8 nights of light',
    'chag sameach, light the way',
    'chag sameach, with latkes and light',
  ],
} satisfies Record<string, Quip[]>

/** Names a theme with a pun bank. */
export type QuipTheme = keyof typeof QUIPS

/**
 * Returns the pun for a theme on a given day: day counts days since the epoch, so the pick changes daily and is the
 * same for everyone, and bump steps to later lines.
 */
export function dailyQuip(theme: QuipTheme, day: number, bump = 0): Quip {
  const bank: readonly Quip[] = QUIPS[theme]
  const i = day + bump
  return bank[((i % bank.length) + bank.length) % bank.length]!
}

/** Lists the single-day holidays the pun line follows, by local month (0-based) and day. */
const HOLIDAYS: { theme: QuipTheme; m: number; d: number }[] = [
  { theme: 'christmasEve', m: 11, d: 24 },
  { theme: 'christmasDay', m: 11, d: 25 },
  { theme: 'nye', m: 11, d: 31 },
  { theme: 'newYear', m: 0, d: 1 },
  { theme: 'may4th', m: 4, d: 4 },
]

/**
 * Returns the pun for a local date: a holiday's own line on its day, else the next day's holiday line when its bank
 * holds 2+ (the eve picks 1 past the day's pick, so the 2 days never repeat), else the theme's daily line. A holiday
 * on the date itself beats the next day's eve.
 */
export function seasonQuip(date: Date, theme: QuipTheme, bump = 0): Quip {
  const [y, mo, d] = [date.getFullYear(), date.getMonth(), date.getDate()]
  const n = Math.floor(Date.UTC(y, mo, d) / 86_400_000)
  const on = (k: number) => {
    const t = new Date(y, mo, d + k)
    return HOLIDAYS.find((h) => h.m === t.getMonth() && h.d === t.getDate())
  }
  const today = on(0)
  if (today) return dailyQuip(today.theme, n, bump)
  const next = on(1)
  if (next && QUIPS[next.theme].length >= 2) return dailyQuip(next.theme, n + 2, bump)
  return dailyQuip(theme, n, bump)
}
