'use client'

/**
 * Keeps a crossword's clue bar on screen while its grid is, and keeps the focused square out from under it. A phone
 * keyboard or pinch zoom shifts the visible part of the page (the visual viewport) away from the page's own top, so a
 * plain sticky bar slides off screen while typing, and the browser's own scroll to the focused square ignores the bar.
 * The bar is moved by writing its style straight to the page on every scroll, resize and zoom event, since waiting for
 * a React render left it a frame or more behind, off screen, while the page moved. iOS Safari pans the page for its
 * keyboard after its last event has fired, so after focus enters the grid or the keyboard changes the bar is also
 * placed every frame until the pan settles. Focus moving between squares with the keyboard up skips that loop.
 */
import { useEffect, useRef } from 'react'

/**
 * Returns refs for the area holding the bar and grid and for the bar itself. While pinned, the bar sits fixed at the
 * top of the visible screen and the area's top padding holds its spot, so the grid never jumps. While `off` is true
 * the page pins the whole area itself, so the bar stays in place and nothing scrolls.
 */
export function usePinnedBar<T extends HTMLElement>(off?: { current: boolean }) {
  const area = useRef<T>(null)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let frame = 0
    let flow = 0
    const place = () => {
      const box = area.current?.getBoundingClientRect()
      const el = bar.current
      if (!box || !el || !area.current) return
      const zoomed = view.scale > 1.02
      // At page width the bar is as tall pinned as in place, so it is measured whenever the page is not zoomed.
      if (!zoomed) flow = el.offsetHeight
      // The bar's own spot has left the visible screen while some of the grid below it still shows.
      const hidden = !off?.current && box.top < view.offsetTop - 1 && box.bottom > view.offsetTop + flow
      const pinned = !off?.current && (zoomed || hidden)
      // On phones the pinned bar spans the screen with its content still over the grid: iOS Safari tints its status
      // bar with a full-width bar at the top, but softly blurs a narrower one's text under it.
      const page = document.documentElement.clientWidth
      const wide = hidden && !zoomed && page < 768
      const s = el.style
      s.position = pinned ? 'fixed' : ''
      s.top = s.left = pinned ? '0' : ''
      s.zIndex = pinned ? '20' : ''
      s.boxShadow = pinned ? '0 1px 3px rgb(0 0 0 / 0.15)' : ''
      s.transformOrigin = pinned ? 'top left' : ''
      s.width = zoomed ? '100vw' : wide ? `${page}px` : hidden ? `${box.width}px` : ''
      s.borderRadius = wide ? '0' : ''
      s.paddingLeft = wide ? `${box.left + 4}px` : ''
      s.paddingRight = wide ? `${page - box.right + 4}px` : ''
      s.transform = zoomed
        ? `translate(${view.offsetLeft}px, ${view.offsetTop}px) scale(${1 / view.scale})`
        : hidden
          ? `translate(${wide ? 0 : box.left}px, ${view.offsetTop}px)`
          : ''
      if (!off?.current)
        area.current.style.paddingTop = pinned ? `${flow + parseFloat(getComputedStyle(el).marginBottom)}px` : ''
    }
    // Scrolls the page just enough that the focused square sits below the bar and above the keyboard.
    const reveal = () => {
      const cell = document.activeElement
      if (off?.current) return
      if (!(cell instanceof HTMLElement) || !area.current?.contains(cell) || bar.current?.contains(cell)) return
      const sq = cell.getBoundingClientRect()
      const top = Math.max(bar.current?.getBoundingClientRect().bottom ?? 0, view.offsetTop) + 4
      const bottom = view.offsetTop + view.height - 4
      if (sq.top < top) window.scrollBy(0, sq.top - top)
      else if (sq.bottom > bottom && sq.top - (sq.bottom - bottom) >= top) window.scrollBy(0, sq.bottom - bottom)
    }
    // Places the bar every frame for the next 800 ms, past the keyboard's open animation and the pan after it.
    const settle = () => {
      cancelAnimationFrame(frame)
      const end = performance.now() + 800
      const tick = () => {
        place()
        if (performance.now() < end) frame = requestAnimationFrame(tick)
      }
      tick()
    }
    // Waits for the bar to move into place and the browser's own scroll to the square to land before measuring.
    const update = () => {
      settle()
      clearTimeout(timer)
      timer = setTimeout(reveal, 60)
    }
    // Focus moving between squares with the keyboard already up leaves the screen as it is, so only the square check
    // runs, not a frame loop per key.
    const focusIn = (e: FocusEvent) => {
      const typing = area.current?.contains(e.relatedTarget as Node | null) && view.height < window.innerHeight * 0.85
      if (!typing) return update()
      clearTimeout(timer)
      timer = setTimeout(reveal, 60)
    }
    update()
    view.addEventListener('resize', update)
    view.addEventListener('scroll', place)
    window.addEventListener('scroll', place, { passive: true })
    document.addEventListener('focusin', focusIn)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      view.removeEventListener('resize', update)
      view.removeEventListener('scroll', place)
      window.removeEventListener('scroll', place)
      document.removeEventListener('focusin', focusIn)
    }
  }, [off])
  return { area, bar }
}
