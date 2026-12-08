/**
 * Public-domain melodies for the home page's seasonal music box, written as "semitones from F4:beats" pairs at
 * gentle tempos.
 * Carols play through Christmas, Auld Lang Syne from Boxing Day to New Year's Day.
 */

import type { Song } from '@/lib/sound'
import type { SeasonPhase } from '@/lib/season'

/** Parses a tempo and a "note:beats" melody string into a song. */
const song = (bpm: number, s: string): Song => ({
  bpm,
  notes: s.split(/\s+/).map((p) => p.split(':').map(Number) as [number, number]),
})

const SILENT = song(
  76,
  `7:1.5 9:.5 7:1 4:3 7:1.5 9:.5 7:1 4:3 14:2 14:1 11:3 12:2 12:1 7:3
   9:2 9:1 12:1.5 11:.5 9:1 7:1.5 9:.5 7:1 4:3 9:2 9:1 12:1.5 11:.5 9:1 7:1.5 9:.5 7:1 4:3
   14:2 14:1 17:1.5 14:.5 11:1 12:3 16:3 12:1 7:1 4:1 7:1.5 5:.5 2:1 0:6`.trim(),
)

const DECK = song(
  96,
  `7:1.5 5:.5 4:1 2:1 0:1 2:1 4:1 0:1 2:.5 4:.5 5:.5 2:.5 4:1.5 2:.5 0:1 -1:1 0:2
   7:1.5 5:.5 4:1 2:1 0:1 2:1 4:1 0:1 2:.5 4:.5 5:.5 2:.5 4:1.5 2:.5 0:1 -1:1 0:2`.trim(),
)

const WISH = song(
  116,
  `-5:1 0:1 0:.5 2:.5 0:.5 -1:.5 -3:1 -3:1 -3:1 2:1 2:.5 4:.5 2:.5 0:.5 -1:1 -5:1 -5:1
   4:1 4:.5 5:.5 4:.5 2:.5 0:1 -3:1 -5:.5 -5:.5 -3:1 2:1 -1:1 0:3`.trim(),
)

const AULD = song(
  84,
  `-5:1 0:1.5 0:.5 0:1 4:1 2:1.5 0:.5 2:1 4:.5 2:.5 0:1.5 0:.5 4:1 7:1 9:3 9:1
   7:1.5 4:.5 4:1 0:1 2:1.5 0:.5 2:1 4:.5 2:.5 0:1.5 -3:.5 -3:1 -5:1 0:3`.trim(),
)

/** Returns the songs for a season phase. */
export const carolsFor = (p: SeasonPhase): Song[] => (p === 'xmas' ? [SILENT, DECK, WISH] : [AULD])
