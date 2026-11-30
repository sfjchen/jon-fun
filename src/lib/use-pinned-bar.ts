'use client'

/**
 * Keeps a crossword's clue bar on screen while its grid is. A phone keyboard or pinch zoom shifts the visible part of
 * the page (the visual viewport) away from the page's own top, so a plain sticky bar slides off screen while typing.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react'

/**
 * Returns a ref for the area holding the bar and grid, and the fixed-position style that pins the bar to the top of
 * the visible screen, or nothing while the bar is already in view.
 */
export function usePinnedBar<T extends HTMLElement>() {
  const area = useRef<T>(null)
  const [pin, setPin] = useState('')
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const place = () => {
      const box = area.current?.getBoundingClientRect()
      const zoomed = view.scale > 1.02
      // The bar's own spot has left the visible screen, but enough of the grid below it is still showing.
      const hidden = Boolean(box && box.top < view.offsetTop - 1 && box.bottom > view.offsetTop + 120)
      setPin(
        zoomed
          ? JSON.stringify({
              width: '100vw',
              transform: `translate(${view.offsetLeft}px, ${view.offsetTop}px) scale(${1 / view.scale})`,
            })
          : hidden && box
            ? JSON.stringify({ width: box.width, transform: `translate(${box.left}px, ${view.offsetTop}px)` })
            : '',
      )
    }
    place()
    view.addEventListener('resize', place)
    view.addEventListener('scroll', place)
    window.addEventListener('scroll', place, { passive: true })
    return () => {
      view.removeEventListener('resize', place)
      view.removeEventListener('scroll', place)
      window.removeEventListener('scroll', place)
    }
  }, [])
  return { area, pinned: pin ? (JSON.parse(pin) as CSSProperties) : undefined }
}
