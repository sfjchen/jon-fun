import { useRef, type ButtonHTMLAttributes } from 'react'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & { onPress: () => void }

/**
 * Renders a crossword or Mini clue bar button. A finger's press acts on release instead of on click, since iOS Safari's
 * click takes focus out of the grid, which closes and reopens the phone keyboard and scrolls the page.
 */
export default function BarButton({ onPress, ...props }: Props) {
  const at = useRef<[number, number]>([0, 0])
  return (
    <button
      type="button"
      {...props}
      onPointerDown={(e) => e.preventDefault()}
      onTouchStart={(e) => {
        const t = e.changedTouches[0]!
        at.current = [t.clientX, t.clientY]
      }}
      onTouchEnd={(e) => {
        // A press that turned into a scroll can't be cancelled or has moved, so it does nothing.
        if (!e.cancelable) return
        e.preventDefault()
        const t = e.changedTouches[0]!,
          [x, y] = at.current
        if (Math.hypot(t.clientX - x, t.clientY - y) <= 10) onPress()
      }}
      onClick={onPress}
    />
  )
}
