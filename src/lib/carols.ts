/**
 * Public-domain melodies for the home page's seasonal music box, written as "semitones from C5:beats" pairs.
 * Carols play through Christmas, Auld Lang Syne from Boxing Day to New Year's Day.
 */

import type { Song } from '@/lib/sound'
import type { SeasonPhase } from '@/lib/season'

/** Parses a tempo and a "note:beats" melody string into a song. */
const song = (bpm: number, s: string): Song => ({
  bpm,
  notes: s.split(/\s+/).map((p) => p.split(':').map(Number) as [number, number]),
})

const JINGLE = song(
  132,
  `4:1 4:1 4:2 4:1 4:1 4:2 4:1 7:1 0:1.5 2:.5 4:4 5:1 5:1 5:1.5 5:.5 5:1 4:1 4:1 4:.5 4:.5 4:1 2:1 2:1 4:1 2:2 7:2
   4:1 4:1 4:2 4:1 4:1 4:2 4:1 7:1 0:1.5 2:.5 4:4 5:1 5:1 5:1.5 5:.5 5:1 4:1 4:1 4:.5 4:.5 7:1 7:1 5:1 2:1 0:4`.trim(),
)

const DECK = song(
  120,
  `7:1.5 5:.5 4:1 2:1 0:1 2:1 4:1 0:1 2:.5 4:.5 5:.5 2:.5 4:1.5 2:.5 0:1 -1:1 0:2
   7:1.5 5:.5 4:1 2:1 0:1 2:1 4:1 0:1 2:.5 4:.5 5:.5 2:.5 4:1.5 2:.5 0:1 -1:1 0:2`.trim(),
)

const WISH = song(
  150,
  `-5:1 0:1 0:.5 2:.5 0:.5 -1:.5 -3:1 -3:1 -3:1 2:1 2:.5 4:.5 2:.5 0:.5 -1:1 -5:1 -5:1
   4:1 4:.5 5:.5 4:.5 2:.5 0:1 -3:1 -5:.5 -5:.5 -3:1 2:1 -1:1 0:3`.trim(),
)

const AULD = song(
  96,
  `-5:1 0:1.5 0:.5 0:1 4:1 2:1.5 0:.5 2:1 4:.5 2:.5 0:1.5 0:.5 4:1 7:1 9:3 9:1
   7:1.5 4:.5 4:1 0:1 2:1.5 0:.5 2:1 4:.5 2:.5 0:1.5 -3:.5 -3:1 -5:1 0:3`.trim(),
)

/** Returns the songs for a season phase. */
export const carolsFor = (p: SeasonPhase): Song[] => (p === 'xmas' ? [JINGLE, DECK, WISH] : [AULD])
