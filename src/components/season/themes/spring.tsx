'use client'

/*
 * First day of spring (Mar 20): a flower garland on the logo, a flower, raindrop, butterfly and birdhouse hanging from
 * the top, and garden doodles in the margins - a bud that blooms, a tulip that opens and an egg that hatches into a
 * chick when brushed, then reset once every one has swapped - plus butterflies and a bee that flutter and chirp.
 */

import {
  BLUE,
  BROWN,
  DARK_GREEN,
  GREEN,
  HAT,
  INK,
  ORANGE,
  Ornament,
  PAPER,
  PINK,
  PURPLE,
  RED,
  Toy,
  ToyBox,
  WHITE,
  YELLOW,
  pen,
} from '../hang'

/** Draws a 5-petal flower filled with `fill`, centered at (`x`, `y`) and scaled by `k`. */
function Flower({ fill, x, y, k = 1 }: { fill: string; x: number; y: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} strokeWidth={2.5 / k}>
      <g fill={fill}>
        {[0, 72, 144, 216, 288].map((a) => (
          <circle key={a} cx={6 * Math.cos((a * Math.PI) / 180)} cy={6 * Math.sin((a * Math.PI) / 180)} r={5} />
        ))}
      </g>
      <circle r={3} fill={YELLOW} />
    </g>
  )
}

/** Draws a butterfly in the 60 by 46 box. */
function Butterfly() {
  return (
    <>
      <path d="M30 22 Q14 2 6 12 Q2 26 30 24 Z M30 22 Q46 2 54 12 Q58 26 30 24 Z" fill={PURPLE} />
      <path d="M30 24 Q16 42 10 34 Q10 26 30 24 Z M30 24 Q44 42 50 34 Q50 26 30 24 Z" fill={BLUE} />
      <path d="M30 12 V36 M30 12 Q26 4 22 4 M30 12 Q34 4 38 4" strokeWidth={2} />
    </>
  )
}

/** Draws the stem and leaf shared by the bud and the bloom in the 60 by 80 box. */
function Stem() {
  return (
    <>
      <path d="M30 78 V36" stroke={DARK_GREEN} />
      <path d="M30 60 Q16 50 12 56 Q18 64 30 60 Z" fill={GREEN} />
    </>
  )
}

/** Draws the logo hat: a garland of 5 flowers on a vine. */
export function Hat() {
  const f = [
    [PINK, 14, 26],
    [PURPLE, 36, 18],
    [PINK, 58, 15],
    [BLUE, 80, 18],
    [PINK, 98, 26],
  ] as const
  return (
    <svg
      viewBox="0 0 110 40"
      style={{ ...HAT, left: '-0.05em', top: '-0.2em', width: '2.2em', rotate: '-4deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M6 30 Q55 10 104 30" stroke={DARK_GREEN} />
      {f.map(([c, x, y]) => (
        <Flower key={x} fill={c} x={x} y={y} />
      ))}
    </svg>
  )
}

/** Draws the hanging flower, raindrop, butterfly and birdhouse and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="spring">
        <Ornament
          id="sg-flower"
          len={60}
          w={44}
          h={44}
          material="leaf"
          size={0.4}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Flower fill={PINK} x={22} y={22} k={1.8} />
        </Ornament>
        <Ornament
          id="sg-drop"
          len={96}
          w={40}
          h={44}
          material="drip"
          size={0.3}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.5}
        >
          <path d="M20 2 Q8 22 8 30 Q8 42 20 42 Q32 42 32 30 Q32 22 20 2 Z" fill={BLUE} />
          <path d="M14 30 Q14 36 19 37" strokeWidth={1.6} />
        </Ornament>
        <Ornament
          id="sg-fly"
          len={40}
          w={60}
          h={46}
          material="pluck"
          size={0.4}
          style={{ right: 74, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <Butterfly />
        </Ornament>
        <Ornament
          id="sg-house"
          len={76}
          w={44}
          h={50}
          material="wood"
          size={0.6}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <rect x={6} y={18} width={32} height={30} fill={YELLOW} />
          <path d="M2 20 L22 2 L42 20 Z" fill={RED} />
          <circle cx={22} cy={32} r={6} fill={INK} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="sg-bee"
            material="whoosh"
            viewBox="0 0 50 40"
            w={52}
            h={42}
            style={{ right: 24, top: 200, rotate: '2deg' }}
          >
            <path d="M18 10 Q12 0 6 6 Q4 14 18 14 Z M28 10 Q32 0 40 6 Q42 14 28 14 Z" fill={WHITE} strokeWidth={1.6} />
            <ellipse cx={24} cy={24} rx={14} ry={10} fill={YELLOW} />
            <path d="M20 15 V33 M28 15 V33" strokeWidth={3} />
            <path d="M38 24 H46" />
          </Toy>
          <Toy
            id="sg-fly1"
            material="sparkle"
            viewBox="0 0 60 46"
            w={63}
            h={48}
            style={{ left: 26, top: 250, rotate: '16deg' }}
          >
            <Butterfly />
          </Toy>
          <Toy
            id="sg-bud"
            material="leaf"
            altMaterial="pop"
            viewBox="0 0 60 80"
            w={61}
            h={82}
            style={{ right: 28, top: 370, rotate: '-3deg' }}
            alt={
              <>
                <Stem />
                <g fill={PINK}>
                  <ellipse cx={30} cy={14} rx={8} ry={11} />
                  <ellipse cx={16} cy={26} rx={8} ry={11} transform="rotate(-70 16 26)" />
                  <ellipse cx={44} cy={26} rx={8} ry={11} transform="rotate(70 44 26)" />
                  <ellipse cx={21} cy={40} rx={8} ry={11} transform="rotate(-30 21 40)" />
                  <ellipse cx={39} cy={40} rx={8} ry={11} transform="rotate(30 39 40)" />
                </g>
                <circle cx={30} cy={28} r={6} fill={YELLOW} />
              </>
            }
          >
            <Stem />
            <path d="M30 6 Q16 18 20 32 Q30 40 40 32 Q44 18 30 6 Z" fill={PINK} />
            <path d="M30 36 Q18 34 17 22 M30 36 Q42 34 43 22" strokeWidth={1.8} />
          </Toy>
          <Toy
            id="sg-fly2"
            material="pluck"
            viewBox="0 0 60 46"
            w={48}
            h={37}
            style={{ left: 34, top: 450, rotate: '-3deg' }}
          >
            <Butterfly />
          </Toy>
          <Toy
            id="sg-tulip"
            material="leaf"
            altMaterial="pop"
            viewBox="0 0 40 80"
            w={37}
            h={74}
            style={{ left: 40, top: 650, rotate: '-8deg' }}
            alt={
              <>
                <path d="M20 78 V34" stroke={DARK_GREEN} />
                <path d="M20 56 Q8 46 6 54 Q12 62 20 58 Z" fill={GREEN} />
                <path d="M8 14 L14 22 L20 10 L26 22 L32 14 Q34 34 20 36 Q6 34 8 14 Z" fill={RED} />
              </>
            }
          >
            <path d="M20 78 V34" stroke={DARK_GREEN} />
            <path d="M20 56 Q8 46 6 54 Q12 62 20 58 Z" fill={GREEN} />
            <path d="M10 18 Q20 -2 30 18 Q34 34 20 36 Q6 34 10 18 Z" fill={RED} />
          </Toy>
          <Toy
            id="sg-nest"
            material="pop"
            altMaterial="chirp"
            viewBox="0 0 60 50"
            w={60}
            h={50}
            style={{ right: 30, top: 600, rotate: '4deg' }}
            alt={
              <>
                <circle cx={30} cy={20} r={13} fill={YELLOW} />
                <path d="M44 20 L52 23 L44 26 Z" fill={ORANGE} strokeWidth={1.8} />
                <circle cx={26} cy={17} r={1.8} fill={INK} stroke="none" />
                <path d="M6 28 Q8 46 30 46 Q52 46 54 28 Q30 38 6 28 Z" fill={BROWN} />
              </>
            }
          >
            <ellipse cx={30} cy={22} rx={11} ry={14} fill={PAPER} />
            <path d="M6 28 Q8 46 30 46 Q52 46 54 28 Q30 38 6 28 Z" fill={BROWN} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
