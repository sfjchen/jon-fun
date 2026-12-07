/*
 * Hand-drawn seasonal doodles for the home page margins and logo, in the notebook icons' style: ink outlines and
 * pastel fills. Each set (Christmas, New Year's Eve, New Year's Day) hangs from the top and sits beside the tiles on
 * wide screens.
 */

import type { CSSProperties } from 'react'
import type { SeasonPhase } from '@/lib/season'

const INK = '#1a1a1a'
const RED = '#e45a4f'
const GREEN = '#9fd3a8'
const YELLOW = '#f7da21'
const BLUE = '#a7c7e7'
const PURPLE = '#b39ddb'
const PAPER = '#fdf8ef'

type Spot = { style: CSSProperties; className?: string }

/** Shared SVG stroke attributes for every doodle. */
const pen = {
  fill: 'none',
  stroke: INK,
  strokeWidth: 2.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** Draws a bauble (or, with `star`, a star) hanging on a string from above the page top. */
function Hanging({ len, color, star, style, className }: Spot & { len: number; color: string; star?: boolean }) {
  return (
    <svg
      viewBox={`0 0 60 ${len + 60}`}
      width={60}
      height={len + 60}
      className={`season-sway absolute ${className ?? ''}`}
      style={style}
      {...pen}
    >
      <path d={`M30 0 V${len + (star ? 8 : 0)}`} />
      {star ? (
        <path
          transform={`translate(8 ${len + 4}) scale(1.1)`}
          d="M20 3 L24.5 15 L37 15.5 L27 23.5 L31 36 L20 28.5 L9 36 L13 23.5 L3 15.5 L15.5 15 Z"
          fill={color}
        />
      ) : (
        <>
          <rect x={24} y={len} width={12} height={8} rx={2} fill={PAPER} />
          <circle cx={30} cy={len + 32} r={23} fill={color} />
          <path d={`M8 ${len + 28} Q19 ${len + 21} 30 ${len + 28} T52 ${len + 28}`} />
          <path d={`M10 ${len + 40} Q20 ${len + 34} 30 ${len + 40} T50 ${len + 40}`} strokeDasharray="1 6" />
        </>
      )}
    </svg>
  )
}

/** Draws a holly sprig: 2 leaves and 3 berries. */
function Holly({ style }: Spot) {
  return (
    <svg viewBox="0 0 80 56" width={92} height={64} className="season-wiggle absolute" style={style} {...pen}>
      <path d="M40 34 Q30 22 12 24 Q16 28 12 32 Q20 32 18 38 Q30 36 40 34 Z" fill={GREEN} />
      <path d="M40 34 Q50 20 68 20 Q64 25 68 28 Q60 29 62 35 Q50 36 40 34 Z" fill={GREEN} />
      <path d="M38 33 Q28 28 18 28 M42 33 Q54 26 62 25" strokeWidth={1.5} />
      <circle cx={37} cy={37} r={4.5} fill={RED} />
      <circle cx={46} cy={39} r={4.5} fill={RED} />
      <circle cx={40} cy={45} r={4.5} fill={RED} />
    </svg>
  )
}

/** Draws a striped candy cane. */
function Cane({ style }: Spot) {
  const d = 'M16 96 V32 Q16 10 32 10 Q46 10 46 28'
  return (
    <svg viewBox="0 0 54 104" width={52} height={100} className="season-wiggle absolute" style={style} fill="none">
      <path d={d} stroke={INK} strokeWidth={14} strokeLinecap="round" />
      <path d={d} stroke="#ffffff" strokeWidth={9} strokeLinecap="round" />
      <path d={d} stroke={RED} strokeWidth={9} strokeDasharray="7 8" />
    </svg>
  )
}

/** Draws a hanging Christmas stocking: fur cuff, striped leg, toe pointing sideways, heel and toe patches. */
function Stocking({ style }: Spot) {
  return (
    <svg viewBox="0 0 64 90" width={68} height={96} className="season-wiggle absolute" style={style} {...pen}>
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
    </svg>
  )
}

/** Draws a 5-point star. */
function Star({ size, style }: Spot & { size: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className="season-wiggle absolute" style={style} {...pen}>
      <path d="M20 3 L24.5 15 L37 15.5 L27 23.5 L31 36 L20 28.5 L9 36 L13 23.5 L3 15.5 L15.5 15 Z" fill={YELLOW} />
    </svg>
  )
}

/** Draws a small pencil sparkle. */
function Spark({ style }: Spot) {
  return (
    <svg viewBox="0 0 16 16" width={15} height={15} className="absolute" style={style} {...pen} strokeWidth={1.8}>
      <path d="M8 2 V14 M2 8 H14" stroke="#6b6359" />
    </svg>
  )
}

/** Draws 2 glasses clinking with bubbles. */
function Glasses({ style }: Spot) {
  return (
    <svg viewBox="0 0 80 76" width={88} height={84} className="season-wiggle absolute" style={style} {...pen}>
      <path d="M14 12 L32 8 L34 30 Q34 38 26 40 Q18 40 16 32 Z" fill={YELLOW} transform="rotate(-10 24 24)" />
      <path d="M24 42 L26 62 M18 64 L32 62" transform="rotate(-10 24 24)" />
      <path d="M48 8 L66 12 L64 32 Q62 40 54 40 Q46 38 46 30 Z" fill={YELLOW} transform="rotate(10 56 24)" />
      <path d="M56 42 L54 62 M48 62 L62 64" transform="rotate(10 56 24)" />
      <circle cx={40} cy={6} r={2.5} strokeWidth={1.6} />
      <circle cx={46} cy={0} r={1.8} strokeWidth={1.4} transform="translate(0 2)" />
    </svg>
  )
}

/** Draws a clock reading 1 minute to midnight. */
function Clock({ style }: Spot) {
  return (
    <svg viewBox="0 0 60 60" width={70} height={70} className="season-wiggle absolute" style={style} {...pen}>
      <circle cx={30} cy={30} r={24} fill={PAPER} />
      <path d="M30 10 V14 M50 30 H46 M30 50 V46 M10 30 H14" strokeWidth={2} />
      <path d="M30 30 L30 15 M30 30 L28 18" stroke="#8c3838" />
      <circle cx={30} cy={30} r={2} fill={INK} />
    </svg>
  )
}

/** Draws a party horn with a curly blow-out. */
function Horn({ style }: Spot) {
  return (
    <svg viewBox="0 0 90 50" width={96} height={54} className="season-wiggle absolute" style={style} {...pen}>
      <path d="M6 26 L40 16 L40 36 Z" fill={PURPLE} />
      <path d="M14 23 L16 31 M24 20 L26 33" strokeWidth={1.6} />
      <path
        d="M40 22 Q56 10 62 22 Q66 32 56 32 Q48 30 54 22 Q60 14 72 16 Q84 20 82 30"
        fill="none"
        stroke={RED}
        strokeWidth={3}
      />
    </svg>
  )
}

/** Draws a curly streamer in a color. */
function Streamer({ color, style, className }: Spot & { color: string }) {
  return (
    <svg
      viewBox="0 0 40 120"
      width={36}
      height={108}
      className={`season-sway absolute ${className ?? ''}`}
      style={style}
      fill="none"
    >
      <path
        d="M20 0 Q4 12 20 24 Q36 36 20 48 Q4 60 20 72 Q36 84 20 96 Q8 106 18 118"
        stroke={INK}
        strokeWidth={7}
        strokeLinecap="round"
      />
      <path
        d="M20 0 Q4 12 20 24 Q36 36 20 48 Q4 60 20 72 Q36 84 20 96 Q8 106 18 118"
        stroke={color}
        strokeWidth={3.5}
        strokeLinecap="round"
      />
    </svg>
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
}: { p: number; year: number; height: number } & Partial<Spot>) {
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
      {...pen}
    >
      <path d={`M42 ${top - 8} H58 M50 ${top - 8} V${bottom}`} />
      <path d={`M34 ${bottom} H66 L62 ${bottom + 6} H38 Z`} fill={PAPER} />
      <g transform={`translate(50 ${cy})`}>
        <circle r={r} fill="#dfe9f5" />
        <path
          d={`M${-r} 0 H${r} M0 ${-r} V${r} M${-r * 0.7} ${-r * 0.7} Q0 ${-r * 0.2} ${r * 0.7} ${-r * 0.7} M${-r * 0.7} ${r * 0.7} Q0 ${r * 0.2} ${r * 0.7} ${r * 0.7}`}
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
  const style: CSSProperties = {
    position: 'absolute',
    left: '-0.2em',
    top: '-0.3em',
    width: '0.85em',
    rotate: '-20deg',
  }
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
 * right-hand ornaments wait for xl, where they clear the header pills.
 */
export function MarginDoodles({ phase }: { phase: SeasonPhase }) {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  const xmas = phase === 'xmas'
  const c1 = xmas ? BLUE : YELLOW
  const c2 = xmas ? RED : YELLOW
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <Hanging len={70} color={c1} star={!xmas} style={{ left: 4, top: -120 }} className={wide} />
      <Hanging
        len={30}
        color={c2}
        star={!xmas}
        style={{ left: 52, top: -120 }}
        className={`${wide} [animation-delay:-1.5s]`}
      />
      <Hanging
        len={44}
        color={xmas ? GREEN : YELLOW}
        star={!xmas}
        style={{ right: 70, top: -120 }}
        className={`${wider} [animation-delay:-2.5s]`}
      />
      <Hanging
        len={96}
        color={YELLOW}
        star={!xmas}
        style={{ right: 0, top: -120 }}
        className={`${wider} [animation-delay:-0.8s]`}
      />
      <div className={wide}>
        {xmas ? (
          <>
            <Holly style={{ left: 30, top: 230, rotate: '-12deg' }} />
            <Stocking style={{ left: 50, top: 470, rotate: '-5deg' }} />
            <Cane style={{ right: 60, top: 190, rotate: '14deg' }} />
            <Holly style={{ right: 30, top: 520, rotate: '14deg' }} />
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
            <Streamer color={RED} style={{ left: 130, top: 240 }} className="hidden xl:block" />
            <Streamer color={GREEN} style={{ right: 70, top: 440 }} />
            <Horn style={{ left: 10, top: 680, rotate: '-10deg' }} />
            <Streamer color={BLUE} style={{ left: 140, top: 500 }} className="hidden xl:block" />
          </>
        )}
        <Star size={32} style={{ left: 40, top: 760 }} />
        <Star size={24} style={{ right: 40, top: 780 }} />
        <Star size={17} style={{ left: 110, top: 700 }} />
        <Spark style={{ left: 120, top: 200 }} />
        <Spark style={{ left: 16, top: 390 }} />
        <Spark style={{ right: 20, top: 420 }} />
        <Spark style={{ right: 120, top: 330 }} />
        <Spark style={{ left: 110, top: 620 }} />
        <Spark style={{ right: 110, top: 690 }} />
      </div>
    </div>
  )
}
