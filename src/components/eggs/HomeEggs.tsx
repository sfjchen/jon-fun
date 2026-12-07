'use client'

/*
 * Starts the home page's easter eggs (title taps, Konami, tile wobble, tab title, magic words, clock surprises and
 * the console note) and stops them when the visitor leaves the page. Each egg lives in its own small module.
 */

import { useEffect } from 'react'
import { startClock } from '@/lib/eggs/clock'
import { startConsole } from '@/lib/eggs/console'
import { startKonami } from '@/lib/eggs/konami'
import { startLogo } from '@/lib/eggs/logo'
import { startTab } from '@/lib/eggs/tab'
import { startTiles } from '@/lib/eggs/tiles'
import { startWords } from '@/lib/eggs/words'

/** Renders nothing and runs the eggs while mounted. */
export function HomeEggs() {
  useEffect(() => {
    const stops = [startLogo, startKonami, startTiles, startTab, startWords, startClock, startConsole].map((f) => f())
    return () => stops.forEach((s) => s())
  }, [])
  return null
}
