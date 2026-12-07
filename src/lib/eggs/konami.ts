/*
 * Konami egg: up up down down left right left right b a on a keyboard, or the same 8 swipes on a phone, rolls the
 * page once and drops the game tiles in crooked, then lets them straighten over about 3 seconds.
 */

import { isTypingTarget } from '@/lib/keyboard'
import { motionOk } from './util'
import { playSound } from '@/lib/sound'

const KEYS = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
]
const SWIPES = KEYS.slice(0, 8)

/** Rolls the main column, then tilts each tile and lets it settle back. */
function roll() {
  playSound('combo')
  playSound('whoosh')
  const main = document.querySelector('main')
  const tiles = Array.from(document.querySelectorAll<HTMLElement>('main ul[data-arrows] > li'))
  const move = motionOk()
  if (move)
    main?.animate([{ transform: 'none' }, { transform: 'rotate(360deg)' }], { duration: 1000, easing: 'ease-in-out' })
  tiles.forEach((li, i) => {
    const tilt = `rotate(${((i * 37) % 17) - 8}deg) translateY(${(i * 13) % 9}px)`
    li.animate(move ? [{ transform: tilt }, { transform: 'none' }] : [{ transform: tilt }, { transform: tilt }], {
      duration: move ? 3000 : 1500,
      delay: move ? 900 : 0,
      easing: 'cubic-bezier(.3,1.5,.5,1)',
      fill: 'backwards',
    })
  })
}

/** Listens for the key or swipe sequence. Returns the cleanup. */
export function startKonami(): () => void {
  let at = 0
  const step = (k: string, seq: string[]) => {
    at = k === seq[at] ? at + 1 : k === seq[0] ? 1 : 0
    if (at === seq.length) {
      at = 0
      roll()
    }
  }
  const onKey = (e: KeyboardEvent) => {
    if (!isTypingTarget(e.target)) step(e.key.length === 1 ? e.key.toLowerCase() : e.key, KEYS)
  }
  let x0 = 0
  let y0 = 0
  const onStart = (e: TouchEvent) => {
    x0 = e.touches[0]!.clientX
    y0 = e.touches[0]!.clientY
  }
  const onEnd = (e: TouchEvent) => {
    const dx = e.changedTouches[0]!.clientX - x0
    const dy = e.changedTouches[0]!.clientY - y0
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 40) return
    const k = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowDown' : 'ArrowUp'
    step(k, SWIPES)
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('touchstart', onStart, { passive: true })
  window.addEventListener('touchend', onEnd, { passive: true })
  return () => {
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('touchstart', onStart)
    window.removeEventListener('touchend', onEnd)
  }
}
