'use client'

/*
 * Earth Day (Apr 22): a leafy twig on the logo, a globe, leafy twig, raindrop and sun hanging from the top, and
 * margin seedlings that sprout and a globe that smiles when brushed, then reset once every one has grown, plus a
 * butterfly, bee and tree.
 */

import {
  BLUE,
  BROWN,
  GREEN,
  HAT,
  INK,
  ORANGE,
  Ornament,
  PINK,
  PURPLE,
  RED,
  Toy,
  ToyBox,
  WHITE,
  YELLOW,
  pen,
} from '../hang'

/** Draws a leafy twig branch in a 64 by 56 box. */
function Twig() {
  return (
    <>
      <path d="M10 50 Q30 34 54 14" />
      <path
        d="M28 36 Q16 18 26 8 Q38 22 28 36 Z M42 24 Q48 6 60 8 Q56 26 42 24 Z M18 44 Q4 40 6 28 Q20 30 18 44 Z"
        fill={GREEN}
      />
    </>
  )
}

/** Draws the Earth in a 70 by 70 box, with a smile when `happy`. */
function Globe({ happy }: { happy?: boolean }) {
  return (
    <>
      <circle cx={35} cy={35} r={28} fill={BLUE} />
      <path
        d="M18 20 Q26 16 30 24 Q28 32 20 32 Q14 28 18 20 Z M38 38 Q48 34 54 42 Q50 54 40 52 Q34 46 38 38 Z M40 12 Q48 14 50 22 Q44 24 40 18 Z"
        fill={GREEN}
        strokeWidth={2}
      />
      {happy ? (
        <>
          <circle cx={26} cy={30} r={2} fill={INK} stroke="none" />
          <circle cx={42} cy={30} r={2} fill={INK} stroke="none" />
          <path d="M24 42 Q34 54 44 42" strokeWidth={2} />
        </>
      ) : (
        <path d="M24 50 Q28 54 34 54" stroke={WHITE} strokeWidth={2} />
      )}
    </>
  )
}

/** Draws an empty clay pot with a mound of soil in a 60 by 70 box. */
function Soil() {
  return (
    <>
      <path d="M16 46 H44 L40 68 H20 Z" fill="#e8a27a" />
      <path d="M10 38 H50 V46 H10 Z" fill="#e8a27a" />
      <path d="M13 38 Q30 30 47 38 Z" fill={BROWN} />
    </>
  )
}

/** Draws a flower grown from the pot, in the same 60 by 70 box. */
function Sprout() {
  return (
    <>
      <path d="M30 36 V16" />
      <path d="M30 32 Q16 18 6 26 Q16 38 30 32 Z M30 26 Q44 10 54 18 Q46 32 30 26 Z" fill={GREEN} />
      <circle cx={30} cy={12} r={9} fill={PINK} />
      <circle cx={30} cy={12} r={4} fill={YELLOW} strokeWidth={1.8} />
      <path d="M16 46 H44 L40 68 H20 Z" fill="#e8a27a" />
      <path d="M10 38 H50 V46 H10 Z" fill="#e8a27a" />
    </>
  )
}

/** Draws the logo hat: a leafy twig. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 64 56"
      style={{ ...HAT, left: '-0.3em', top: '-0.27em', width: '0.9em', rotate: '-10deg' }}
      aria-hidden
      {...pen}
    >
      <Twig />
    </svg>
  )
}

/** Draws the hanging globe, twig, raindrop and sun and the margin seedlings, globe, butterfly, bee and tree. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="earthDay">
        <Ornament
          id="ed-globe"
          len={62}
          w={70}
          h={70}
          material="glass"
          size={0.6}
          style={{ left: 8, top: -120 }}
          className={wide}
        >
          <Globe />
        </Ornament>
        <Ornament
          id="ed-twig"
          len={36}
          w={64}
          h={56}
          material="leaf"
          size={0.35}
          style={{ left: 84, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <g transform="rotate(-50 32 28)">
            <Twig />
          </g>
        </Ornament>
        <Ornament
          id="ed-drop"
          len={50}
          w={30}
          h={44}
          material="drip"
          size={0.3}
          style={{ right: 80, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <path d="M15 3 Q28 22 27 31 Q26 42 15 42 Q4 42 3 31 Q2 22 15 3 Z" fill={BLUE} />
          <path d="M9 30 Q9 36 14 37" stroke={WHITE} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="ed-sun"
          len={90}
          w={50}
          h={50}
          material="sparkle"
          size={0.5}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.6}
        >
          <path
            d="M25 2 V8 M25 42 V48 M2 25 H8 M42 25 H48 M9 9 L13 13 M37 37 L41 41 M41 9 L37 13 M13 37 L9 41"
            strokeWidth={2.4}
          />
          <circle cx={25} cy={25} r={12} fill={YELLOW} />
          <path d="M20 23 Q22 20 25 23 M27 23 Q29 20 31 23 M20 29 Q25 33 30 29" strokeWidth={1.8} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="ed-s1"
            material="leaf"
            altMaterial="pop"
            viewBox="0 0 60 70"
            w={60}
            h={70}
            style={{ right: 24, top: 130, rotate: '1deg' }}
            alt={<Sprout />}
          >
            <Soil />
          </Toy>
          <Toy
            id="ed-s2"
            material="leaf"
            altMaterial="pop"
            viewBox="0 0 60 70"
            w={59}
            h={69}
            style={{ left: 28, top: 400, rotate: '-3deg' }}
            alt={<Sprout />}
          >
            <Soil />
          </Toy>
          <Toy
            id="ed-s3"
            material="leaf"
            altMaterial="pop"
            viewBox="0 0 60 70"
            w={60}
            h={70}
            style={{ left: 40, top: 520, rotate: '7deg' }}
            alt={<Sprout />}
          >
            <Soil />
          </Toy>
          <Toy
            id="ed-globe"
            material="glass"
            altMaterial="chirp"
            viewBox="0 0 70 70"
            w={56}
            h={56}
            style={{ right: 32, top: 530, rotate: '6deg' }}
            alt={<Globe happy />}
          >
            <Globe />
          </Toy>
          <Toy
            id="ed-bf"
            material="whoosh"
            viewBox="0 0 60 46"
            w={57}
            h={44}
            style={{ left: 36, top: 100, rotate: '-3deg' }}
          >
            <path d="M30 22 Q14 2 6 12 Q2 26 30 24 Z M30 22 Q46 2 54 12 Q58 26 30 24 Z" fill={PURPLE} />
            <path d="M30 24 Q16 42 10 34 Q10 26 30 24 Z M30 24 Q44 42 50 34 Q50 26 30 24 Z" fill={BLUE} />
            <path d="M30 12 V36 M30 12 Q26 4 22 4 M30 12 Q34 4 38 4" strokeWidth={2} />
          </Toy>
          <Toy
            id="ed-bee"
            material="tick"
            viewBox="0 0 50 40"
            w={54}
            h={43}
            style={{ right: 28, top: 320, rotate: '9deg' }}
          >
            <path d="M18 10 Q12 0 6 6 Q4 14 18 14 Z M28 10 Q32 0 40 6 Q42 14 28 14 Z" fill={WHITE} strokeWidth={1.6} />
            <ellipse cx={24} cy={24} rx={14} ry={10} fill={YELLOW} />
            <path d="M20 15 V33 M28 15 V33" strokeWidth={3} />
            <path d="M38 24 L46 24" />
          </Toy>
          <Toy
            id="ed-tree"
            material="wood"
            viewBox="0 0 60 90"
            w={52}
            h={78}
            style={{ left: 38, top: 250, rotate: '3deg' }}
          >
            <path d="M26 88 V56 M34 88 V56" stroke={BROWN} strokeWidth={3} />
            <path d="M30 56 Q4 58 8 38 Q2 22 18 18 Q20 2 36 6 Q52 4 50 20 Q60 30 52 42 Q56 58 30 56 Z" fill={GREEN} />
            <circle cx={22} cy={34} r={3} fill={RED} strokeWidth={1.5} />
            <circle cx={40} cy={26} r={3} fill={RED} strokeWidth={1.5} />
            <circle cx={34} cy={44} r={3} fill={ORANGE} strokeWidth={1.5} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
