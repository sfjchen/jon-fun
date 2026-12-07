/*
 * Title egg: tapping or clicking sfjc.dev 5 times in a row makes the letters tumble down and hop back in order, and
 * 10 times pencils the visitor's day streak under the title for a few seconds. On the home page the title no longer
 * reloads it, so taps stay taps.
 */

import { HAND, motionOk, visitStreak } from './util'
import { playSound } from '@/lib/sound'

/**
 * Hides the logo text and lays a copy of its letters over it, drops each letter with a spin and lets it hop back, then
 * removes the copy. Leaves React's own text untouched.
 */
function tumble(a: HTMLElement) {
  if (a.dataset.tumbling) return
  a.dataset.tumbling = '1'
  const box = document.createElement('span')
  box.setAttribute('aria-hidden', 'true')
  Object.assign(box.style, { position: 'absolute', inset: '0', color: 'var(--ink-text)', pointerEvents: 'none' })
  const letters = [...'sfjc.dev'].map((ch) => {
    const s = document.createElement('span')
    s.textContent = ch
    s.style.display = 'inline-block'
    box.appendChild(s)
    return s
  })
  a.style.color = 'transparent'
  a.appendChild(box)
  const anims = letters.map((s, i) => {
    const spin = (i % 2 ? 1 : -1) * (30 + ((i * 47) % 50))
    const frames = motionOk()
      ? [
          { transform: 'none' },
          { transform: `translateY(0.5em) rotate(${spin}deg)`, offset: 0.35 },
          { transform: `translateY(0.35em) rotate(${spin / 2}deg)`, offset: 0.6 },
          { transform: 'translateY(-0.12em)', offset: 0.85 },
          { transform: 'none' },
        ]
      : [{ opacity: 1 }, { opacity: 0.2, offset: 0.5 }, { opacity: 1 }]
    return s.animate(frames, { duration: 1400, delay: i * 70, easing: 'ease-in-out' })
  })
  void Promise.all(anims.map((x) => x.finished)).finally(() => {
    box.remove()
    a.style.color = ''
    delete a.dataset.tumbling
  })
}

/** Pencils the day streak under the logo and fades it out. */
function streakNote(a: HTMLElement) {
  const n = visitStreak()
  const note = document.createElement('span')
  note.setAttribute('aria-live', 'polite')
  note.textContent = n > 1 ? `${n} days in a row. hi again` : 'day 1. welcome in'
  Object.assign(note.style, {
    position: 'absolute',
    left: '50%',
    top: '100%',
    transform: 'translateX(-50%) rotate(-3deg)',
    whiteSpace: 'nowrap',
    fontFamily: HAND,
    fontSize: '18px',
    fontWeight: '400',
    color: '#6b6359',
    transition: 'opacity 600ms',
    pointerEvents: 'none',
  })
  a.appendChild(note)
  window.setTimeout(() => (note.style.opacity = '0'), 3200)
  window.setTimeout(() => note.remove(), 4000)
}

/** Counts quick taps on the logo and starts the egg at 5 and 10. Returns the cleanup. */
export function startLogo(): () => void {
  visitStreak()
  let taps = 0
  let last = 0
  const onClick = (e: MouseEvent) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-sfjc-logo]') : null
    if (!a) return
    if (location.pathname === '/') e.preventDefault()
    const now = Date.now()
    taps = now - last < 900 ? taps + 1 : 1
    last = now
    if (taps === 5) {
      playSound('pop')
      tumble(a)
    }
    if (taps === 10) {
      playSound('win')
      streakNote(a)
    }
  }
  document.addEventListener('click', onClick, true)
  return () => document.removeEventListener('click', onClick, true)
}
