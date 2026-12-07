/*
 * Clock eggs: at 3:14 PM (and all of Pi Day's 3:14) a pie slice sits beside the title for a minute and a tap eats it,
 * once per day; and if the page is open across midnight, a sticky note says "new day, new puzzles".
 */

import { HAND, motionOk, today } from './util'
import { playSound } from '@/lib/sound'

const PIE_KEY = 'sfjc-pie-day'

/** Shows the pie slice by the logo until it is eaten or a minute passes. */
function pie() {
  try {
    if (localStorage.getItem(PIE_KEY) === today()) return
    localStorage.setItem(PIE_KEY, today())
  } catch {}
  const logo = document.querySelector<HTMLElement>('[data-sfjc-logo]')
  if (!logo) return
  const b = document.createElement('button')
  b.type = 'button'
  b.setAttribute('aria-label', 'eat the pie slice')
  b.innerHTML =
    '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#1a1a1a" stroke-width="2" ' +
    'stroke-linejoin="round">' +
    '<path d="M3 20 L12 3 L21 20 Z" fill="#f0c27a"/><path d="M5 17 H19" stroke="#c98a3d"/></svg>'
  Object.assign(b.style, {
    position: 'absolute',
    left: '100%',
    top: '0.2em',
    marginLeft: '6px',
    background: 'none',
    border: '0',
    padding: '0',
    cursor: 'pointer',
  })
  const done = () => b.remove()
  b.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    playSound('pop')
    b.innerHTML = `<span style="font-family:${HAND};font-size:18px;color:#8c3838">nom</span>`
    window.setTimeout(done, 900)
  })
  logo.appendChild(b)
  if (motionOk())
    b.animate(
      [
        { transform: 'translateY(-14px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      400,
    )
  window.setTimeout(done, 60_000)
}

/** Sticks a note on the page for a new day. */
function newDay() {
  const n = document.createElement('div')
  n.setAttribute('role', 'status')
  n.textContent = 'new day, new puzzles'
  Object.assign(n.style, {
    position: 'fixed',
    right: '16px',
    top: '96px',
    zIndex: '60',
    padding: '14px 16px',
    background: '#fff3a8',
    fontFamily: HAND,
    fontSize: '20px',
    color: '#1a1a1a',
    boxShadow: '0 3px 8px rgba(0,0,0,.15)',
    rotate: '3deg',
    cursor: 'pointer',
  })
  n.addEventListener('click', () => n.remove())
  document.body.appendChild(n)
  window.setTimeout(() => n.remove(), 12_000)
}

/** Checks the clock every 20 seconds. Returns the cleanup. */
export function startClock(): () => void {
  let day = today()
  const tick = () => {
    const d = new Date()
    if (
      d.getHours() % 12 === 3 &&
      d.getMinutes() === 14 &&
      (d.getHours() === 15 || (d.getMonth() === 2 && d.getDate() === 14))
    )
      pie()
    if (today(d) !== day) {
      day = today(d)
      newDay()
    }
  }
  tick()
  const id = window.setInterval(tick, 20_000)
  return () => window.clearInterval(id)
}
