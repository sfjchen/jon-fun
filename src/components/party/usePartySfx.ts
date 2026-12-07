'use client'

/**
 * Shared sound cues for the party games (Quip Clash, Fib It, Enough About You). Reacts to realtime
 * room changes: a player joining the lobby, a new answer round, the score reveal and the game ending.
 * Nothing plays on first render or while no room is open.
 */

import { useEffect, useRef } from 'react'
import { playSound } from '@/lib/sound'
import { TRANSITION_PHASE } from '@/lib/party/constants'

/**
 * Plays cues when the room phase or lobby size changes.
 * `phase` is undefined until a room is open, `won` is true when I lead at the end, and `truth` says whether
 * my pick this round was the real answer (null when I made none).
 */
export function usePartySfx(phase: string | undefined, count: number, won: boolean, truth: boolean | null) {
  const prevPhase = useRef<string | null>(null)
  const prevCount = useRef<number | null>(null)

  useEffect(() => {
    if (phase === undefined) {
      prevPhase.current = prevCount.current = null
      return
    }
    if (prevCount.current !== null && phase === 'lobby' && count > prevCount.current) playSound('pop')
    prevCount.current = count
    if (phase === TRANSITION_PHASE || phase === prevPhase.current) return
    const first = prevPhase.current === null
    prevPhase.current = phase
    if (first) return
    if (/_(answer|lie|intake|final_submit)$/.test(phase)) playSound('roundstart')
    else if (phase === 'finished') playSound(won ? 'win' : 'chime')
    else if (phase.endsWith('scores')) {
      playSound('reveal')
      if (truth !== null) {
        const id = setTimeout(() => playSound(truth ? 'correct' : 'wrong'), 450)
        return () => clearTimeout(id)
      }
    }
  }, [phase, count, won, truth])
}
