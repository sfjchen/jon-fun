'use client'

/*
 * Father's Day (3rd Sunday of June): a baseball cap on the logo, ties, a fish and a mustache hanging from the top,
 * and margin doodles - grills that fire up, mugs that gain a heart, a tee shot, a hammer and a bow tie - that wiggle
 * and sound when brushed, then reset once every swapping doodle has changed.
 */

import {
  BLUE,
  BROWN,
  GRAY,
  HAT,
  INK,
  ORANGE,
  Ornament,
  PAPER,
  PINK,
  RED,
  Toy,
  ToyBox,
  WHITE,
  YELLOW,
  pen,
} from '../hang'

const NAVY = '#3b5b9c'
const COAL = '#c04a40'
const SMOKE = '#6b6359'

/** Draws a necktie filled with `fill` and yellow stripes in the 24 by 70 box. */
function Tie({ fill }: { fill: string }) {
  return (
    <>
      <path d="M7 3 H17 L19 14 L12 18 L5 14 Z" fill={fill} />
      <path d="M5 14 L12 18 L19 14 L22 56 L12 68 L2 56 Z" fill={fill} />
      <path d="M4 30 L20 24 M3 42 L21 35 M3 54 L21 47" stroke={YELLOW} strokeWidth={2.6} />
      <path d="M5 14 L12 18 L19 14 L22 56 L12 68 L2 56 Z" />
    </>
  )
}

/** Draws a charcoal grill on legs in the 60 by 78 box, with smoke and glowing coals when `lit`. */
function Grill({ lit }: { lit?: boolean }) {
  return (
    <>
      {lit && <ellipse cx={30} cy={40} rx={28} ry={28} fill={RED} stroke="none" opacity={0.28} />}
      {lit && <path d="M22 6 Q14 2 22 -3 M36 6 Q30 2 38 -2" stroke={SMOKE} strokeWidth={2.2} />}
      <path d="M14 56 L8 74 M46 56 L52 74 M30 60 V74" strokeWidth={3} />
      <path d="M7 37 H53 Q53 58 30 60 Q7 58 7 37 Z" fill={COAL} />
      <path d="M8 34 A22 22 0 0 1 52 34 Z" fill={RED} />
      <path d="M6 35 H54" strokeWidth={3.5} />
      <path d="M52 42 Q60 42 58 50" strokeWidth={3} />
      <circle cx={30} cy={14} r={3} fill={INK} />
      <path d="M20 42 Q30 46 40 42" stroke={WHITE} strokeWidth={1.8} opacity={0.7} />
      {lit && <path d="M10 34 H50" stroke={ORANGE} strokeWidth={2.4} />}
    </>
  )
}

/** Draws a coffee mug in the 50 by 50 box, with a heart on it when `heart`. */
function Mug({ heart }: { heart?: boolean }) {
  return (
    <>
      <path d="M16 9 Q12 5 16 1 M26 9 Q22 5 26 1" stroke={SMOKE} strokeWidth={1.6} />
      <path d="M36 18 Q48 18 48 28 Q48 38 36 38" strokeWidth={3.5} />
      <path d="M6 12 H38 V40 Q38 47 22 47 Q6 47 6 40 Z" fill={BLUE} />
      {heart && (
        <path
          d="M22 40 C13 33 11 27 14 24 C18 21 21 24 22 27 C23 24 26 21 30 24 C33 27 31 33 22 40 Z"
          fill={RED}
          strokeWidth={2}
        />
      )}
    </>
  )
}

/** Draws the logo hat: a navy baseball cap with a red brim. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 70 50"
      style={{ ...HAT, left: '-0.3em', top: '-0.3em', width: '1em', rotate: '-10deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M8 38 Q6 8 34 8 Q56 8 58 38 Z" fill={NAVY} />
      <path d="M34 8 V38 M20 12 Q16 24 18 38 M48 12 Q52 24 50 38" strokeWidth={1.5} />
      <circle cx={34} cy={8} r={3} fill={NAVY} strokeWidth={1.8} />
      <path d="M6 38 H58 Q70 38 68 44 Q60 46 44 44 H6 Z" fill={RED} />
      <path d="M20 28 l4 -4 l4 4 l-4 4 Z" fill={YELLOW} strokeWidth={1.5} />
    </svg>
  )
}

/** Draws the hanging ties, fish and mustache and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="fathersDay">
        <Ornament
          id="fd-t1"
          len={60}
          w={24}
          h={70}
          material="paper"
          size={0.4}
          style={{ left: 14, top: -120 }}
          className={wide}
        >
          <Tie fill={NAVY} />
        </Ornament>
        <Ornament
          id="fd-fish"
          len={96}
          w={58}
          h={34}
          material="drip"
          size={0.5}
          style={{ left: 62, top: -120 }}
          className={wide}
          delay={1.5}
        >
          <path d="M44 17 L56 6 V28 Z" fill={ORANGE} />
          <path d="M4 17 Q18 0 40 14 Q42 17 40 20 Q18 34 4 17 Z" fill={BLUE} />
          <path d="M20 8 Q26 2 32 10" fill={PINK} strokeWidth={2} />
          <circle cx={13} cy={15} r={2} fill={INK} />
          <path d="M26 12 Q29 17 26 22" strokeWidth={1.6} />
        </Ornament>
        <Ornament
          id="fd-stache"
          len={36}
          w={56}
          h={24}
          material="squeak"
          size={0.3}
          style={{ right: 12, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <path
            d="M28 10 Q22 2 12 4 Q2 6 2 16 Q10 8 16 12 Q22 16 28 14 Q34 16 40 12 Q46 8 54 16 Q54 6 44 4 Q34 2 28 10 Z"
            fill={BROWN}
          />
        </Ornament>
        <Ornament
          id="fd-t2"
          len={84}
          w={24}
          h={70}
          material="paper"
          size={0.5}
          style={{ right: 66, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <Tie fill={RED} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="fd-g1"
            material="drum"
            altMaterial="sparkle"
            viewBox="0 -8 60 82"
            w={58}
            h={79}
            style={{ left: 22, top: 110, rotate: '3deg' }}
            alt={<Grill lit />}
          >
            <Grill />
          </Toy>
          <Toy
            id="fd-g2"
            material="drum"
            altMaterial="sparkle"
            viewBox="0 -8 60 82"
            w={58}
            h={79}
            style={{ right: 20, top: 400, rotate: '-2deg' }}
            alt={<Grill lit />}
          >
            <Grill />
          </Toy>
          <Toy
            id="fd-mug"
            material="clink"
            altMaterial="sparkle"
            viewBox="0 0 50 50"
            w={46}
            h={46}
            style={{ left: 34, top: 340, rotate: '-4deg' }}
            alt={<Mug heart />}
          >
            <Mug />
          </Toy>
          <Toy
            id="fd-golf"
            material="pop"
            size={0.2}
            viewBox="0 0 40 50"
            w={46}
            h={58}
            style={{ right: 50, top: 200, rotate: '4deg' }}
          >
            <path d="M20 36 V48 M12 33 H28 L24 36 H16 Z" fill={YELLOW} />
            <circle cx={20} cy={21} r={11} fill={WHITE} />
            <path d="M15 19 h0.1 M22 16 h0.1 M25 23 h0.1 M17 25 h0.1" />
          </Toy>
          <Toy
            id="fd-hammer"
            material="wood"
            viewBox="0 0 50 50"
            w={50}
            h={50}
            style={{ left: 40, top: 520, rotate: '-6deg' }}
          >
            <path d="M8 40 L12 44 L36 18 L32 14 Z" fill={BROWN} />
            <path d="M26 8 L44 22 L38 28 L20 14 Z" fill={GRAY} />
          </Toy>
          <Toy
            id="fd-bow"
            material="squeak"
            viewBox="0 0 60 34"
            w={56}
            h={32}
            style={{ right: 40, top: 640, rotate: '5deg' }}
          >
            <path d="M30 17 L4 4 V30 Z" fill={NAVY} />
            <path d="M30 17 L56 4 V30 Z" fill={NAVY} />
            <path d="M25 11 H35 V23 H25 Z" fill={RED} />
            <path d="M12 12 h0.1 M12 22 h0.1 M48 12 h0.1 M48 22 h0.1" stroke={PAPER} strokeWidth={3} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
