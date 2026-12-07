/*
 * Tile wobble: game tiles lift and wobble like paper stickers as a mouse or finger slides across them.
 */

import { motionOk } from './util'

const TILE = 'main ul[data-arrows] > li'

/** Wobbles 1 tile unless it is already moving. */
function wobble(li: HTMLElement) {
  if (li.getAnimations().length) return
  li.animate(
    [
      { transform: 'none' },
      { transform: 'translateY(-3px) rotate(-1.4deg)' },
      { transform: 'translateY(-1px) rotate(0.9deg)' },
      { transform: 'none' },
    ],
    { duration: 420, easing: 'ease-out' },
  )
}

/** Watches mouse and finger movement over the tiles. Returns the cleanup. */
export function startTiles(): () => void {
  if (!motionOk()) return () => {}
  let lastTouch: Element | null = null
  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || !(e.target instanceof Element)) return
    const li = e.target.closest<HTMLElement>(TILE)
    if (li && !(e.relatedTarget instanceof Node && li.contains(e.relatedTarget))) wobble(li)
  }
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0]
    const li = t ? document.elementFromPoint(t.clientX, t.clientY)?.closest<HTMLElement>(TILE) : null
    if (li && li !== lastTouch) wobble(li)
    lastTouch = li ?? null
  }
  document.addEventListener('pointerover', onOver)
  document.addEventListener('touchmove', onTouch, { passive: true })
  return () => {
    document.removeEventListener('pointerover', onOver)
    document.removeEventListener('touchmove', onTouch)
  }
}
