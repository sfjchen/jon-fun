/*
 * Hand-drawn seasonal doodles for the home page margins and logo, in the notebook icons' style: ink outlines and
 * pastel fills. Each set (Christmas, New Year's Eve, New Year's Day) hangs from the top and sits beside the tiles on
 * wide screens.
 */

import type { CSSProperties, ReactNode } from 'react'
import type { SeasonPhase } from '@/lib/season'
import { BLUE, GREEN, HAT, INK, Ornament, PAPER, PURPLE, RED, Toy, YELLOW, pen } from './hang'

type Spot = { style: CSSProperties; className?: string }

/** Draws a glass bauble for an Ornament: cap, ball and 2 painted bands. */
function Bauble({ color }: { color: string }) {
  return (
    <>
      <rect x={24} y={0} width={12} height={8} rx={2} fill={PAPER} />
      <circle cx={30} cy={32} r={23} fill={color} />
      <path d="M8 28 Q19 21 30 28 T52 28" />
      <path d="M10 40 Q20 34 30 40 T50 40" strokeDasharray="1 6" />
    </>
  )
}

/** Draws a gold star for an Ornament, its top point on the string's end. */
function HungStar() {
  return (
    <path
      transform="translate(8 -1) scale(1.1)"
      d="M20 3 L24.5 15 L37 15.5 L27 23.5 L31 36 L20 28.5 L9 36 L13 23.5 L3 15.5 L15.5 15 Z"
      fill={YELLOW}
    />
  )
}

/** Draws a holly sprig: 2 leaves and 3 berries. */
function Holly({ id, style }: Spot & { id: string }) {
  return (
    <Toy id={id} material="leaf" viewBox="0 0 80 56" w={92} h={64} style={style}>
      <path d="M40 34 Q30 22 12 24 Q16 28 12 32 Q20 32 18 38 Q30 36 40 34 Z" fill={GREEN} />
      <path d="M40 34 Q50 20 68 20 Q64 25 68 28 Q60 29 62 35 Q50 36 40 34 Z" fill={GREEN} />
      <path d="M38 33 Q28 28 18 28 M42 33 Q54 26 62 25" strokeWidth={1.5} />
      <circle cx={37} cy={37} r={4.5} fill={RED} />
      <circle cx={46} cy={39} r={4.5} fill={RED} />
      <circle cx={40} cy={45} r={4.5} fill={RED} />
    </Toy>
  )
}

/** Draws a striped candy cane. */
function Cane({ style }: Spot) {
  const d = 'M16 96 V32 Q16 10 32 10 Q46 10 46 28'
  return (
    <Toy id="cane" material="clink" size={0.2} viewBox="0 0 54 104" w={52} h={100} style={style}>
      <path d={d} stroke={INK} strokeWidth={14} />
      <path d={d} stroke="#ffffff" strokeWidth={9} />
      <path d={d} stroke={RED} strokeWidth={9} strokeDasharray="7 8" strokeLinecap="butt" />
    </Toy>
  )
}

/** Draws a hanging Christmas stocking: fur cuff, striped leg, toe pointing sideways, heel and toe patches. */
function Stocking({ style }: Spot) {
  return (
    <Toy id="stocking" material="jingle" viewBox="0 0 64 90" w={68} h={96} style={style}>
      <path d="M37 12 Q44 1 47 9 Q48 13 42 14" strokeWidth={2} />
      <path d="M17 22 H39 V52 Q39 57 44 58 H49 Q58 59 58 68 Q58 78 48 79 H27 Q14 79 13 67 Q12 59 17 53 Z" fill={RED} />
      <path d="M17 36 H39 M17 43 H39" stroke={GREEN} strokeWidth={3} />
      <path d="M13.4 61 Q22 61 25 78.8 Q15 78 13 67 Z" fill={GREEN} strokeWidth={2} />
      <path d="M49 58.2 Q43 66 47 78.9 Q58 78 58 68 Q58 59 49 58.2 Z" fill={GREEN} strokeWidth={2} />
      <path
        d={
          'M13 13 Q16 10 19 13 Q22 10 25 13 Q28 10 31 13 Q34 10 37 13 Q40 10 43 13 Q45 18 43 23 Q40 26 37 23 ' +
          'Q34 26 31 23 Q28 26 25 23 Q22 26 19 23 Q16 26 13 23 Q11 18 13 13 Z'
        }
        fill="#ffffff"
      />
    </Toy>
  )
}

/** Draws a 5-point star. */
function Star({ id, size, style }: Spot & { id: string; size: number }) {
  return (
    <Toy id={id} material="star" viewBox="0 0 40 40" w={size} h={size} style={style}>
      <path d="M20 3 L24.5 15 L37 15.5 L27 23.5 L31 36 L20 28.5 L9 36 L13 23.5 L3 15.5 L15.5 15 Z" fill={YELLOW} />
    </Toy>
  )
}

/** Draws 2 glasses clinking with bubbles. */
function Glasses({ style }: Spot) {
  return (
    <Toy id="glasses" material="clink" viewBox="0 0 80 76" w={88} h={84} style={style}>
      <path d="M14 12 L32 8 L34 30 Q34 38 26 40 Q18 40 16 32 Z" fill={YELLOW} transform="rotate(-10 24 24)" />
      <path d="M24 42 L26 62 M18 64 L32 62" transform="rotate(-10 24 24)" />
      <path d="M48 8 L66 12 L64 32 Q62 40 54 40 Q46 38 46 30 Z" fill={YELLOW} transform="rotate(10 56 24)" />
      <path d="M56 42 L54 62 M48 62 L62 64" transform="rotate(10 56 24)" />
      <circle cx={40} cy={6} r={2.5} strokeWidth={1.6} />
      <circle cx={46} cy={0} r={1.8} strokeWidth={1.4} transform="translate(0 2)" />
    </Toy>
  )
}

/** Draws a clock reading 1 minute to midnight. */
function Clock({ style }: Spot) {
  return (
    <Toy id="clock" material="tick" viewBox="0 0 60 60" w={70} h={70} style={style}>
      <circle cx={30} cy={30} r={24} fill={PAPER} />
      <path d="M30 10 V14 M50 30 H46 M30 50 V46 M10 30 H14" strokeWidth={2} />
      <path d="M30 30 L30 15 M30 30 L28 18" stroke="#8c3838" />
      <circle cx={30} cy={30} r={2} fill={INK} />
    </Toy>
  )
}

/** Draws a party horn with a curly blow-out. */
function Horn({ style }: Spot) {
  return (
    <Toy id="horn" material="horn" viewBox="0 0 90 50" w={96} h={54} style={style}>
      <path d="M6 26 L40 16 L40 36 Z" fill={PURPLE} />
      <path d="M14 23 L16 31 M24 20 L26 33" strokeWidth={1.6} />
      <path d="M40 22 Q56 10 62 22 Q66 32 56 32 Q48 30 54 22 Q60 14 72 16 Q84 20 82 30" stroke={RED} strokeWidth={3} />
    </Toy>
  )
}

/** Draws a curly streamer in a color, hanging from a short string so it swings when batted. */
function Streamer({ id, color, style, className }: Spot & { id: string; color: string }) {
  const d = 'M20 0 Q4 12 20 24 Q36 36 20 48 Q4 60 20 72 Q36 84 20 96 Q8 106 18 118'
  return (
    <Ornament id={id} len={4} w={40} h={120} material="paper" style={style} className={className}>
      <path d={d} stroke={INK} strokeWidth={7} />
      <path d={d} stroke={color} strokeWidth={3.5} />
    </Ornament>
  )
}

/** Draws a small Christmas tree for the banner line. */
export function Tree() {
  return (
    <svg
      viewBox="0 0 40 48"
      width={22}
      height={26}
      className="inline-block shrink-0 align-[-5px]"
      aria-hidden
      {...pen}
      strokeWidth={2.2}
    >
      <path d="M20 6 L30 20 H25 L33 32 H26 L36 42 H4 L14 32 H7 L15 20 H10 Z" fill={GREEN} />
      <path d="M18 42 V47 H22 V42" fill="#b48a5a" />
      <circle cx={20} cy={5} r={3} fill={YELLOW} />
    </svg>
  )
}

/**
 * Draws the New Year's ball on its pole, `p` of the way down (0 top, 1 bottom), over a sign with the new year that
 * lights up when the ball lands. `height` sets the pole's length in px.
 */
export function BallDrop({
  p,
  year,
  height,
  className,
  style,
  onClick,
}: { p: number; year: number; height: number; onClick?: () => void } & Partial<Spot>) {
  const top = 26
  const bottom = height - 40
  const r = height > 120 ? 20 : 8
  const cy = top + r + p * (bottom - top - 2 * r)
  const lit = p >= 1
  const signW = height > 120 ? 84 : 40
  return (
    <svg
      viewBox={`0 0 100 ${height}`}
      width={100}
      height={height}
      className={className}
      style={style}
      aria-hidden
      onClick={onClick}
      {...pen}
    >
      <path d={`M42 ${top - 8} H58 M50 ${top - 8} V${bottom}`} />
      <path d={`M34 ${bottom} H66 L62 ${bottom + 6} H38 Z`} fill={PAPER} />
      <g style={{ transform: `translate(50px, ${cy}px)`, transition: 'transform 700ms ease-in' }}>
        <circle r={r} fill="#dfe9f5" />
        <path
          d={`M${-r} 0 Q0 ${r * 0.3} ${r} 0 M${-r * 0.7} ${-r * 0.7} Q0 ${-r * 0.2} ${r * 0.7} ${-r * 0.7} M${-r * 0.7} ${r * 0.7} Q0 ${r * 0.2} ${r * 0.7} ${r * 0.7}`}
          strokeWidth={1.4}
        />
        <circle r={r * 0.22} cx={-r * 0.4} cy={-r * 0.45} fill="#ffffff" stroke="none" />
      </g>
      <rect
        x={50 - signW / 2}
        y={bottom + 10}
        width={signW}
        height={height > 120 ? 26 : 22}
        rx={4}
        fill={lit ? YELLOW : PAPER}
      />
      <text
        x={50}
        y={bottom + (height > 120 ? 30 : 26)}
        textAnchor="middle"
        fontFamily="'Patrick Hand', cursive"
        fontSize={height > 120 ? 20 : 15}
        fill={lit ? '#8c3838' : '#6b6359'}
        stroke="none"
      >
        {year}
      </text>
    </svg>
  )
}

/**
 * Draws the hat on the sfjc.dev logo: a Santa hat for Christmas, a striped party hat after. Sized in em so it fits
 * the logo at every breakpoint.
 */
export function LogoHat({ phase }: { phase: SeasonPhase }) {
  const style = HAT
  if (phase === 'xmas') {
    return (
      <svg viewBox="0 0 64 52" style={style} aria-hidden {...pen}>
        <path d="M10 38 Q14 14 34 8 Q50 4 56 18 Q50 14 44 16 Q50 26 52 36 Z" fill={RED} />
        <circle cx={56} cy={20} r={5} fill="#ffffff" />
        <path d="M6 36 Q30 30 56 36 Q58 42 54 46 Q30 40 8 46 Q4 42 6 36 Z" fill="#ffffff" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 64 60" style={{ ...style, top: '-0.36em' }} aria-hidden {...pen}>
      <path d="M12 52 L32 8 L52 52 Q32 58 12 52 Z" fill={PURPLE} />
      <path d="M22 30 L42 30 M17 42 L47 42" stroke={YELLOW} strokeWidth={3.5} />
      <path d="M12 52 L32 8 L52 52 Q32 58 12 52 Z" />
      <circle cx={32} cy={7} r={5} fill={YELLOW} />
    </svg>
  )
}

/**
 * Renders the margin doodles for a phase, on wide screens only: phones keep the logo hat, banner, snow and ball. The
 * right-hand ornaments and the second left one wait for xl, where they clear the header pills and countdown.
 * `extra` adds an overlapping holiday's doodles.
 */
export function MarginDoodles({ phase, extra }: { phase: SeasonPhase; extra?: ReactNode }) {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  const xmas = phase === 'xmas'
  const hung: [number, string, CSSProperties, string, number][] = [
    [70, xmas ? BLUE : YELLOW, { left: 4, top: -120 }, wide, 0],
    [30, xmas ? RED : YELLOW, { left: 52, top: -120 }, wider, 1.5],
    [44, xmas ? GREEN : YELLOW, { right: 70, top: -120 }, wider, 2.5],
    [96, YELLOW, { right: 0, top: -120 }, wider, 0.8],
  ]
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {hung.map(([len, color, style, cls, delay], i) => (
        <Ornament
          key={i}
          id={`hang${i}`}
          len={len}
          w={60}
          h={xmas ? 56 : 46}
          material={xmas ? 'glass' : 'star'}
          size={[0.35, 0.55, 0.7, 0.2][i]}
          style={style}
          className={cls}
          delay={delay}
        >
          {xmas ? <Bauble color={color} /> : <HungStar />}
        </Ornament>
      ))}
      <div className={wide}>
        {xmas ? (
          <>
            <Holly id="holly1" style={{ left: 30, top: 230, rotate: '-12deg' }} />
            <Stocking style={{ left: 50, top: 470, rotate: '-5deg' }} />
            <Cane style={{ right: 60, top: 190, rotate: '14deg' }} />
            <Holly id="holly2" style={{ right: 30, top: 520, rotate: '14deg' }} />
          </>
        ) : phase === 'nye' ? (
          <>
            <Glasses style={{ right: 36, top: 200 }} />
            <Clock style={{ right: 50, top: 470, rotate: '8deg' }} />
            <Horn style={{ left: 20, top: 720, rotate: '-10deg' }} />
          </>
        ) : (
          <>
            <Glasses style={{ right: 36, top: 200 }} />
            <Streamer id="str1" color={RED} style={{ left: 130, top: 240 }} className="hidden xl:block" />
            <Streamer id="str2" color={GREEN} style={{ right: 70, top: 440 }} />
            <Horn style={{ left: 10, top: 680, rotate: '-10deg' }} />
            <Streamer id="str3" color={BLUE} style={{ left: 140, top: 500 }} className="hidden xl:block" />
          </>
        )}
        <Star id="star1" size={32} style={{ left: 40, top: 760 }} />
        <Star id="star2" size={24} style={{ right: 40, top: 780 }} />
      </div>
      {extra}
    </div>
  )
}
