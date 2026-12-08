'use client'

/*
 * Mother's Day (2nd Sunday of May): a flower-crown hat on the logo, paper flowers, a butterfly and a heart balloon
 * hanging from the top, and margin doodles - cards that open to a note, buds that bloom, a bouquet, a teacup and a
 * butterfly - that wiggle and sound when brushed, then reset once every swapping doodle has changed.
 */

import {
  BLUE,
  BROWN,
  DARK_GREEN,
  GREEN,
  HAT,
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

const HEART = 'M22 36 C6 24 2 14 8 8 C14 2 21 6 22 12 C23 6 30 2 36 8 C42 14 38 24 22 36 Z'
const ANG = [0, 72, 144, 216, 288]

/** Draws a 5-petal flower of petal fill `c` and a yellow center, centered at (x, y), petals `r` from it. */
function Flower({ c, x, y, r = 6 }: { c: string; x: number; y: number; r?: number }) {
  return (
    <g strokeWidth={1.8}>
      {ANG.map((a) => (
        <circle
          key={a}
          cx={x + r * Math.cos((a * Math.PI) / 180)}
          cy={y + r * Math.sin((a * Math.PI) / 180)}
          r={r * 0.9}
          fill={c}
        />
      ))}
      <circle cx={x} cy={y} r={r * 0.55} fill={YELLOW} strokeWidth={1.5} />
    </g>
  )
}

/** Draws a sealed pink card with a heart, centered in an 80 by 50 box. */
function Card() {
  return (
    <g transform="translate(10 2)">
      <rect x={5} y={5} width={46} height={34} rx={3} fill={PINK} />
      <path transform="translate(14 8) scale(0.7)" d={HEART} fill={RED} strokeWidth={3.2} />
      <path d="M11 33 H45" stroke={WHITE} strokeWidth={2.2} />
    </g>
  )
}

/** Draws the card opened flat with a little flower on it, in a 80 by 50 box. */
function OpenCard() {
  return (
    <>
      <path d="M4 8 L40 5 V45 L4 46 Z" fill={PAPER} />
      <path d="M40 5 L76 8 V46 L40 45 Z" fill={WHITE} />
      <path transform="translate(14 14) scale(0.65)" d={HEART} fill={PINK} strokeWidth={3} />
      <path d="M50 20 H68 M50 30 H64" strokeWidth={2} />
      <Flower c={BLUE} x={22} y={38} r={3.5} />
    </>
  )
}

/** Draws a closed tulip bud on a stem in a 60 by 80 box. */
function Bud({ c }: { c: string }) {
  return (
    <>
      <path d="M30 78 V34" stroke={DARK_GREEN} />
      <path d="M30 60 Q16 50 12 56 Q18 64 30 60 Z" fill={GREEN} />
      <path d="M20 14 Q20 38 30 38 Q40 38 40 14 Q35 20 30 12 Q25 20 20 14 Z" fill={c} />
    </>
  )
}

/** Draws the bud opened into a flower on the same stem, in the 60 by 80 box. */
function Bloom({ c }: { c: string }) {
  return (
    <>
      <path d="M30 78 V34" stroke={DARK_GREEN} />
      <path d="M30 60 Q16 50 12 56 Q18 64 30 60 Z" fill={GREEN} />
      <Flower c={c} x={30} y={27} r={12} />
    </>
  )
}

/** Draws the logo hat: a flower crown. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 110 40"
      style={{ ...HAT, left: '-0.05em', top: '-0.28em', width: '2em', rotate: '-4deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M6 30 Q55 10 104 30" stroke={DARK_GREEN} />
      <Flower c={PINK} x={14} y={26} r={5} />
      <Flower c={PURPLE} x={36} y={18} r={5} />
      <Flower c={PINK} x={58} y={15} r={5} />
      <Flower c={BLUE} x={80} y={18} r={5} />
      <Flower c={PINK} x={98} y={26} r={5} />
    </svg>
  )
}

/** Draws the hanging flowers, butterfly and balloon and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="mothersDay">
        <Ornament
          id="md-f1"
          len={60}
          w={40}
          h={40}
          material="paper"
          size={0.3}
          style={{ left: 6, top: -120 }}
          className={wide}
        >
          <Flower c={PINK} x={20} y={20} r={9} />
        </Ornament>
        <Ornament
          id="md-bf"
          len={34}
          w={44}
          h={36}
          material="chirp"
          size={0.2}
          style={{ left: 52, top: -120 }}
          className={wide}
          delay={1.3}
        >
          <path d="M22 8 V30" strokeWidth={3} />
          <path d="M22 18 Q4 2 4 14 Q4 24 20 22 Z M22 18 Q40 2 40 14 Q40 24 24 22 Z" fill={PURPLE} />
          <path d="M20 24 Q8 26 10 32 Q16 34 21 27 Z M24 24 Q36 26 34 32 Q28 34 23 27 Z" fill={PINK} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="md-bal"
          len={90}
          w={44}
          h={64}
          material="pop"
          size={0.5}
          style={{ right: 56, top: -120 }}
          className={wider}
          delay={2.1}
        >
          <path d="M22 44 Q18 56 22 62" strokeWidth={2} />
          <path d="M22 4 C6 4 4 26 22 44 C40 26 38 4 22 4 Z" fill={RED} />
          <path d="M12 12 Q16 8 20 9" stroke={WHITE} strokeWidth={2.2} />
        </Ornament>
        <Ornament
          id="md-f2"
          len={46}
          w={40}
          h={40}
          material="paper"
          size={0.4}
          style={{ right: 6, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <Flower c={PURPLE} x={20} y={20} r={9} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="md-c1"
            material="paper"
            altMaterial="sparkle"
            viewBox="0 0 80 50"
            w={72}
            h={45}
            style={{ left: 14, top: 260, rotate: '3deg' }}
            alt={<OpenCard />}
          >
            <Card />
          </Toy>
          <Toy
            id="md-bud1"
            material="pop"
            altMaterial="sparkle"
            viewBox="0 0 60 80"
            w={44}
            h={59}
            style={{ right: 40, top: 650, rotate: '-5deg' }}
            alt={<Bloom c={PINK} />}
          >
            <Bud c={PINK} />
          </Toy>
          <Toy
            id="md-bud2"
            material="leaf"
            altMaterial="sparkle"
            viewBox="0 0 60 80"
            w={44}
            h={59}
            style={{ left: 40, top: 640, rotate: '4deg' }}
            alt={<Bloom c={RED} />}
          >
            <Bud c={RED} />
          </Toy>
          <Toy
            id="md-bq"
            material="leaf"
            viewBox="0 0 50 80"
            w={56}
            h={90}
            style={{ left: 32, top: 440, rotate: '-1deg' }}
          >
            <path d="M20 36 L16 20 M25 36 V14 M30 36 L34 22" stroke={DARK_GREEN} strokeWidth={2.4} />
            <Flower c={PINK} x={16} y={18} r={5.5} />
            <Flower c={BLUE} x={36} y={20} r={5} />
            <Flower c={RED} x={25} y={9} r={5} />
            <path d="M6 34 L44 34 L30 72 H20 Z" fill={PAPER} />
            <path d="M6 34 Q25 42 44 34" fill={PINK} strokeWidth={2} />
          </Toy>
          <Toy
            id="md-cup"
            material="clink"
            viewBox="0 0 60 50"
            w={56}
            h={47}
            style={{ right: 36, top: 330, rotate: '-4deg' }}
          >
            <path d="M22 12 Q18 4 24 2 M32 12 Q28 4 34 2" stroke={BROWN} strokeWidth={2} />
            <path d="M8 16 H48 Q48 42 28 42 Q8 42 8 16 Z" fill={WHITE} />
            <path d="M48 20 Q60 20 56 30 Q54 34 46 34" />
            <path d="M4 46 H52" />
            <path transform="translate(20 20) scale(0.4)" d={HEART} fill={PINK} strokeWidth={5} />
          </Toy>
          <Toy
            id="md-bfl"
            material="chirp"
            viewBox="0 0 44 36"
            w={44}
            h={36}
            style={{ right: 40, top: 520, rotate: '10deg' }}
          >
            <path d="M22 8 V30" strokeWidth={3} />
            <path d="M22 18 Q4 2 4 14 Q4 24 20 22 Z M22 18 Q40 2 40 14 Q40 24 24 22 Z" fill={BLUE} />
            <path
              d="M20 24 Q8 26 10 32 Q16 34 21 27 Z M24 24 Q36 26 34 32 Q28 34 23 27 Z"
              fill={PINK}
              strokeWidth={2}
            />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
