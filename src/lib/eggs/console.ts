/*
 * Console egg: a small notebook drawing in the browser console and window.sfjc.help(), which lists hints for the
 * home page's easter eggs without giving them all away.
 */

const NOTE = [
  ' ____________________',
  '|o  sfjc.dev         |',
  '|o  ---------------  |',
  '|o  today: puzzles   |',
  '|o  tomorrow: more   |',
  '|o__________________ |',
].join('\n')

const HINTS = [
  'the title likes to be tapped. a lot.',
  'old cheat codes still work here, on keys or with swipes.',
  'try typing a few short words: snow, heart, pi, boo, moon.',
  'the line under the title has more where that came from.',
  'pie tastes best at 3:14.',
]

/** Prints the notebook once and sets up window.sfjc.help(). Returns the cleanup. */
export function startConsole(): () => void {
  const w = window as unknown as { sfjc?: { help: () => void } }
  if (w.sfjc) return () => {}
  console.log(`%c${NOTE}\n\npsst. type sfjc.help()`, 'font-family: monospace; color: #8c3838')
  w.sfjc = { help: () => console.log(HINTS.map((h) => `- ${h}`).join('\n')) }
  return () => {}
}
