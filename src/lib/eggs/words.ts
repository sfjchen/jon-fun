/*
 * Magic words: typing snow, heart, pi, boo or moon anywhere outside a text field sets off a short doodle effect, each
 * once per page load. Snow and hearts drift down, pi drops pie slices, boo dims the lights with a ghost floating by,
 * moon sends a crescent across the top. With Reduce Motion on, the doodles appear in place and fade.
 */

import { isTypingTarget } from '@/lib/keyboard'
import { motionOk, overlay } from './util'
import { playSound, type Cue } from '@/lib/sound'

const PEN = 'fill="none" stroke="#1a1a1a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
/** Returns a 6-armed snowflake path with a V of branches on each arm, so it never reads as a plus or an x. */
function flake(): string {
  let d = ''
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 3
    const [bx, by] = [12 + 5.5 * Math.cos(a), 12 + 5.5 * Math.sin(a)]
    d += `M12 12 L${12 + 10 * Math.cos(a)} ${12 + 10 * Math.sin(a)} `
    for (const t of [-0.9, 0.9]) d += `M${bx} ${by} L${bx + 3.6 * Math.cos(a + t)} ${by + 3.6 * Math.sin(a + t)} `
  }
  return `<path d="${d}" stroke="#7c93b3"/>`
}

const ART: Record<string, string> = {
  snow: flake(),
  heart: '<path d="M12 21 C4 15 2 11 2 8 A5 5 0 0 1 12 6 A5 5 0 0 1 22 8 C22 11 20 15 12 21 Z" fill="#f4a6b7"/>',
  pi: '<path d="M3 20 L12 3 L21 20 Z" fill="#f0c27a"/><path d="M5 17 H19" stroke="#c98a3d"/>',
  boo:
    '<path d="M5 22 V10 A7 7 0 0 1 19 10 V22 L16 19.5 L12 22 L8 19.5 Z" fill="#fff"/>' +
    '<circle cx="9.5" cy="10" r="1.3" fill="#1a1a1a"/><circle cx="14.5" cy="10" r="1.3" fill="#1a1a1a"/>',
  moon: '<path d="M15 3 A9 9 0 1 0 21 15 A7 7 0 1 1 15 3 Z" fill="#f7da21"/>',
}

/** Returns a doodle as an inline svg of the given size. */
function art(word: string, size: number): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ${PEN}>${ART[word]}</svg>`
}

/** Drops n doodles from the top of the screen at random spots, or shows them in place with no motion. */
function rain(word: string, n: number) {
  const move = motionOk()
  for (let i = 0; i < n; i++) {
    const el = overlay(
      art(word, 18 + Math.random() * 16),
      { left: `${Math.random() * 96}vw`, top: move ? '-40px' : `${Math.random() * 90}vh` },
      3600,
    )
    const fall = move
      ? [
          { transform: 'translateY(0) rotate(0)' },
          { transform: `translateY(${70 + Math.random() * 40}vh) rotate(${Math.random() * 120 - 60}deg)`, opacity: 0 },
        ]
      : [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }]
    el.animate(fall, {
      duration: 2400 + Math.random() * 900,
      delay: Math.random() * 600,
      easing: 'ease-in',
      fill: 'both',
    })
  }
}

/** Dims the page for 3 seconds while a ghost floats across. */
function boo() {
  overlay('', { inset: '0', background: '#0b1630' }, 3200).animate(
    [{ opacity: 0 }, { opacity: 0.45, offset: 0.15 }, { opacity: 0.45, offset: 0.8 }, { opacity: 0 }],
    { duration: 3200, fill: 'both' },
  )
  const g = overlay(art('boo', 56), { left: '-60px', top: '30vh' }, 3200)
  g.style.zIndex = '61'
  g.animate(
    motionOk()
      ? [{ transform: 'translate(0, 0)' }, { transform: 'translate(55vw, -6vh)' }, { transform: 'translate(110vw, 0)' }]
      : [{ transform: 'translate(45vw, 0)' }, { transform: 'translate(45vw, 0)' }],
    { duration: 3200, easing: 'ease-in-out', fill: 'both' },
  )
}

/** Sends a crescent moon across the top of the page. */
function moon() {
  overlay(art('moon', 54), { left: '-60px', top: '18px' }, 4200).animate(
    motionOk()
      ? [{ transform: 'translateX(0)' }, { transform: 'translateX(110vw)' }]
      : [
          { transform: 'translateX(48vw)', opacity: 1 },
          { transform: 'translateX(48vw)', opacity: 0 },
        ],
    { duration: 4200, easing: 'linear', fill: 'both' },
  )
}

const EFFECTS: Record<string, () => void> = {
  snow: () => rain('snow', 26),
  heart: () => rain('heart', 18),
  pi: () => rain('pi', 14),
  boo,
  moon,
}

/** Maps each magic word to its sound cue. */
const CUES: Record<string, Cue> = { snow: 'chime', heart: 'pop', pi: 'pop', boo: 'ghost', moon: 'bell' }

/** Listens for the magic words. Returns the cleanup. */
export function startWords(): () => void {
  let typed = ''
  const used = new Set<string>()
  const onKey = (e: KeyboardEvent) => {
    if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return
    typed = (typed + e.key.toLowerCase()).slice(-5)
    for (const w of Object.keys(EFFECTS)) {
      if (typed.endsWith(w) && !used.has(w) && !(w === 'pi' && typed.endsWith('api'))) {
        used.add(w)
        typed = ''
        playSound(CUES[w] ?? 'chime')
        EFFECTS[w]!()
      }
    }
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}
