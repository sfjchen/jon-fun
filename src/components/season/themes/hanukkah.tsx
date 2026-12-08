'use client'

/*
 * Hanukkah (8 nights in December, drawn over the Christmas doodles): a gold star of David and a blue dreidel hang from
 * the top, and a dreidel that spins, a gelt coin that flips and a menorah that lights its candles wait in the free
 * margin spots. Brushed toys swap, then reset once all 3 have.
 */

import { BLUE, INK, Ornament, PAPER, PINK, PURPLE, Toy, ToyBox, WHITE, YELLOW } from '../hang'

const GOLD = '#e8b92a'
const CREAM = '#fff8e0'
const FLAME = '#f0a35e'

/** Draws a dreidel in a 40 by 50 box, tilted with motion marks when `spin` is set. */
function Dreidel({ spin }: { spin?: boolean }) {
  return (
    <g transform={spin ? 'rotate(14 20 26)' : undefined}>
      <path d="M20 2 V12" strokeWidth={3} />
      <circle cx={20} cy={3} r={2.4} fill={GOLD} strokeWidth={1.6} />
      <rect x={7} y={12} width={26} height={20} rx={3} fill={BLUE} />
      <path d="M7 32 L20 47 L33 32 Z" fill={PURPLE} />
      <path d="M20 16 L26 22 L20 28 L14 22 Z" fill={YELLOW} strokeWidth={1.8} />
      <circle cx={20} cy={47} r={1.5} fill={INK} stroke="none" />
      {spin && <path d="M2 18 Q-2 26 2 34 M38 18 Q42 26 38 34" strokeWidth={1.6} />}
    </g>
  )
}

/** Draws the star of David in a 44 by 48 box: 2 overlapping triangles. */
function Star() {
  return (
    <>
      <path d="M22 4 L40 36 H4 Z" fill={GOLD} />
      <path d="M22 44 L4 12 H40 Z" fill={BLUE} />
    </>
  )
}

/** Draws a candle in a 14 by 50 box at the x offset `x`, with a flame above it when `lit` is set. */
function Candle({ x, lit }: { x: number; lit?: boolean | undefined }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x={3} y={30} width={8} height={20} rx={2} fill={CREAM} strokeWidth={2} />
      <path d="M7 30 V25" strokeWidth={2} />
      {lit && <path d="M7 11 Q13 19 7 24 Q1 19 7 11 Z" fill={FLAME} strokeWidth={1.8} />}
    </g>
  )
}

/** Draws a menorah in a 120 by 62 box: a gold base under 9 candles, all lit when `lit` is set. */
function Menorah({ lit }: { lit?: boolean }) {
  return (
    <>
      <path d="M7 52 Q7 60 20 60 H100 Q113 60 113 52" stroke={GOLD} strokeWidth={5} />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <Candle key={i} x={i * 13} lit={lit} />
      ))}
    </>
  )
}

/** Draws a gelt coin in a 32 by 32 box, showing its star face or its ridged back when `back` is set. */
function Gelt({ back }: { back?: boolean }) {
  return (
    <>
      <circle cx={16} cy={16} r={13} fill={GOLD} />
      <circle cx={16} cy={16} r={9} strokeWidth={1.5} />
      {back ? (
        <path d="M10 16 H22 M12 11 H20 M12 21 H20" strokeWidth={1.6} stroke={PAPER} />
      ) : (
        <path
          d="M16 9 L18 14 L23 14 L19 18 L20.5 23 L16 20 L11.5 23 L13 18 L9 14 L14 14 Z"
          fill={WHITE}
          strokeWidth={1.4}
        />
      )}
    </>
  )
}

/** Draws a jelly doughnut in a 44 by 36 box: a pink glaze, sprinkles and a hole. */
function Donut() {
  return (
    <>
      <ellipse cx={22} cy={20} rx={20} ry={14} fill="#e9c38a" />
      <path d="M4 18 Q6 4 22 4 Q38 4 40 18 Q34 14 30 20 Q26 14 22 20 Q18 14 14 20 Q10 14 4 18 Z" fill={PINK} />
      <ellipse cx={22} cy={17} rx={5} ry={3} fill={PAPER} strokeWidth={1.6} />
      <path d="M10 12 L13 10 M30 9 L33 11 M16 8 L19 7 M28 15 L31 14" stroke={WHITE} strokeWidth={1.8} />
    </>
  )
}

/** Returns nothing: this theme only shows in December, when the Santa hat takes the logo. */
export function Hat() {
  return null
}

/** Draws the hanging star and dreidel and 3 margin toys in the spots the Christmas doodles leave free. */
export function Doodles() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="hanukkah">
        <Ornament
          id="h-star"
          len={90}
          w={44}
          h={48}
          material="star"
          size={0.4}
          style={{ left: 138, top: -120 }}
          className="hidden xl:block"
          delay={1.1}
        >
          <Star />
        </Ornament>
        <Ornament
          id="h-dreidel"
          len={120}
          w={40}
          h={50}
          material="wood"
          size={0.3}
          style={{ right: 140, top: -120 }}
          className="hidden xl:block"
          delay={2}
        >
          <Dreidel />
        </Ornament>
        <div className="hidden lg:block">
          <Toy
            id="h-gelt"
            material="coin"
            altMaterial="coin"
            size={0.7}
            viewBox="0 0 32 32"
            w={34}
            h={34}
            style={{ left: 40, top: 130 }}
            className="xl:ml-12"
            alt={<Gelt back />}
          >
            <Gelt />
          </Toy>
          <Toy
            id="h-donut"
            material="thud"
            viewBox="0 0 44 36"
            w={44}
            h={36}
            style={{ right: 40, top: 112, rotate: '6deg' }}
            className="xl:mr-12"
          >
            <Donut />
          </Toy>
          <Toy
            id="h-dre"
            material="wood"
            altMaterial="whoosh"
            viewBox="-4 0 48 50"
            w={45}
            h={47}
            style={{ left: 36, top: 340, rotate: '8deg' }}
            className="xl:ml-12"
            alt={<Dreidel spin />}
          >
            <Dreidel />
          </Toy>
          <Toy
            id="h-gelt2"
            material="coin"
            size={0.5}
            viewBox="0 0 32 32"
            w={28}
            h={28}
            style={{ right: 48, top: 470 }}
            className="xl:mr-12"
          >
            <Gelt />
          </Toy>
          <Toy
            id="h-men"
            material="windchime"
            altMaterial="sparkle"
            viewBox="0 0 120 62"
            w={78}
            h={40}
            style={{ right: 14, top: 330 }}
            className="xl:mr-12"
            alt={<Menorah lit />}
          >
            <Menorah />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
