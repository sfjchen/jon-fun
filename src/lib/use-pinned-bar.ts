'use client'

/**
 * Keeps a crossword's clue bar on screen while its grid is, and keeps the focused square out from under it. A phone
 * keyboard or pinch zoom shifts the visible part of the page (the visual viewport) away from the page's own top, so a
 * plain sticky bar slides off screen while typing, and the browser's own scroll to the focused square ignores the bar.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react'

/**
 * Returns refs for the area holding the bar and grid and for the bar itself, the fixed-position style that pins the
 * bar to the top of the visible screen (or nothing while the bar is already in view), and the bar's height for the
 * placeholder that holds its spot.
 */
export function usePinnedBar<T extends HTMLElement>() {
  const area = useRef<T>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [pin, setPin] = useState('')
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const place = () => {
      const box = area.current?.getBoundingClientRect()
      const zoomed = view.scale > 1.02
      // The bar's own spot has left the visible screen, but enough of the grid below it is still showing.
      const hidden = Boolean(box && box.top < view.offsetTop - 1 && box.bottom > view.offsetTop + 120)
      const height = bar.current?.offsetHeight ?? 48
      setPin(
        zoomed
          ? JSON.stringify({
              width: '100vw',
              transform: `translate(${view.offsetLeft}px, ${view.offsetTop}px) scale(${1 / view.scale})`,
              height,
            })
          : hidden && box
            ? JSON.stringify({ width: box.width, transform: `translate(${box.left}px, ${view.offsetTop}px)`, height })
            : '',
      )
    }
    // Scrolls the page just enough that the focused square sits below the bar and above the keyboard.
    const reveal = () => {
      const cell = document.activeElement
      if (!(cell instanceof HTMLElement) || !area.current?.contains(cell) || bar.current?.contains(cell)) return
      const sq = cell.getBoundingClientRect()
      const top = Math.max(bar.current?.getBoundingClientRect().bottom ?? 0, view.offsetTop) + 4
      const bottom = view.offsetTop + view.height - 4
      if (sq.top < top) window.scrollBy(0, sq.top - top)
      else if (sq.bottom > bottom && sq.top - (sq.bottom - bottom) >= top) window.scrollBy(0, sq.bottom - bottom)
    }
    // Waits for the bar to move into place and the browser's own scroll to the square to land before measuring.
    const update = () => {
      place()
      clearTimeout(timer)
      timer = setTimeout(reveal, 60)
    }
    update()
    view.addEventListener('resize', update)
    view.addEventListener('scroll', place)
    window.addEventListener('scroll', place, { passive: true })
    document.addEventListener('focusin', update)
    return () => {
      clearTimeout(timer)
      view.removeEventListener('resize', update)
      view.removeEventListener('scroll', place)
      window.removeEventListener('scroll', place)
      document.removeEventListener('focusin', update)
    }
  }, [])
  const style = pin ? (JSON.parse(pin) as CSSProperties & { height: number }) : undefined
  return { area, bar, pinned: style && { ...style, height: undefined }, gap: style?.height }
}
