/*
 * Shared helpers for the home page easter eggs: the reduced-motion check, the handwriting font, a small fixed doodle
 * layer that removes itself, and the visit streak the title egg writes out.
 */

export const HAND = "'Patrick Hand', cursive"
const VISITS_KEY = 'sfjc-visits'

/** Returns whether the visitor allows motion (macOS and iOS Reduce Motion turn it off). */
export function motionOk(): boolean {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Returns today's local date as YYYY-MM-DD. */
export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Records today's visit and returns how many days in a row, ending today, this browser has opened the home page.
 * Keeps the last 400 days.
 */
export function visitStreak(): number {
  let days: string[] = []
  try {
    days = JSON.parse(localStorage.getItem(VISITS_KEY) ?? '[]') as string[]
    if (!days.includes(today())) days = [...days, today()].slice(-400)
    localStorage.setItem(VISITS_KEY, JSON.stringify(days))
  } catch {}
  const set = new Set(days)
  let n = 0
  for (const d = new Date(); set.has(today(d)); d.setDate(d.getDate() - 1)) n++
  return Math.max(1, n)
}

/**
 * Adds a fixed, click-through element over the page with the given html and style, and removes it after ms.
 * Returns the element.
 */
export function overlay(html: string, style: Partial<CSSStyleDeclaration>, ms: number): HTMLElement {
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.innerHTML = html
  Object.assign(el.style, { position: 'fixed', pointerEvents: 'none', zIndex: '60' }, style)
  document.body.appendChild(el)
  window.setTimeout(() => el.remove(), ms)
  return el
}
