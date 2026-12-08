'use client'

/*
 * Loads each year theme's art on demand, so the home page only downloads the theme it shows. Every theme module
 * exports Hat (drawn on the sfjc.dev logo) and Doodles (hanging ornaments and margin toys on wide screens);
 * Hanukkah and Crossword Day draw theirs beside the Christmas doodles in December.
 */

import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'
import type { YearThemeId } from '@/lib/season'

type Art = { Hat: ComponentType; Doodles: ComponentType }

const LOAD: Record<YearThemeId, () => Promise<Art>> = {
  winter: () => import('./winter'),
  puzzleDay: () => import('./puzzleDay'),
  groundhog: () => import('./groundhog'),
  lunarNewYear: () => import('./lunarNewYear'),
  valentine: () => import('./valentine'),
  eid: () => import('./eid'),
  piDay: () => import('./piDay'),
  stPatricks: () => import('./stPatricks'),
  spring: () => import('./spring'),
  holi: () => import('./holi'),
  easter: () => import('./easter'),
  aprilFools: () => import('./aprilFools'),
  earthDay: () => import('./earthDay'),
  may4th: () => import('./may4th'),
  mothersDay: () => import('./mothersDay'),
  juneteenth: () => import('./juneteenth'),
  fathersDay: () => import('./fathersDay'),
  summer: () => import('./summer'),
  tauDay: () => import('./tauDay'),
  july4: () => import('./july4'),
  eclipse: () => import('./eclipse'),
  perseids: () => import('./perseids'),
  pirate: () => import('./pirate'),
  fall: () => import('./fall'),
  moleDay: () => import('./moleDay'),
  diwali: () => import('./diwali'),
  halloween: () => import('./halloween'),
  muertos: () => import('./muertos'),
  thanksgiving: () => import('./thanksgiving'),
  hanukkah: () => import('./hanukkah'),
  crossword: () => import('./crossword'),
}

/** Builds the lazily loaded part (Hat or Doodles) of every theme once, so none ever remounts. */
const parts = (key: keyof Art) =>
  Object.fromEntries(
    Object.entries(LOAD).map(([id, load]) => [id, dynamic(() => load().then((m) => m[key]), { ssr: false })]),
  ) as Record<YearThemeId, ComponentType>

const HATS = parts('Hat')
const DOODLES = parts('Doodles')

/** Draws a year theme's logo hat. */
export function YearHat({ id }: { id: YearThemeId }) {
  const Hat = HATS[id]
  return <Hat />
}

/** Draws a year theme's hanging ornaments and margin toys. */
export function YearDoodles({ id }: { id: YearThemeId }) {
  const Doodles = DOODLES[id]
  return <Doodles />
}
