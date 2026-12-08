'use client'

/*
 * Summer (Jun 21 - Sep 22): a sun in shades on the logo, a sun, starfish, shell and paper parasol hanging from the
 * top, and beach doodles in the margins - an ice cream that gains a scoop, a crab that pinches, a sandcastle the tide
 * washes over, a beach ball, lemonade and a wave - that wiggle and sound when brushed.
 */

import { BLUE, GREEN, HAT, INK, ORANGE, Ornament, PINK, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const SAND = '#e9c38a'
const LEMON = '#fbf0a0'

/** Draws a smiling sun with shades in the 90 by 90 box. */
function Sun() {
  return (
    <>
      <path
        d="M70 50 L82 53 M59 67 L66 77 M40 70 L37 82 M23 59 L13 66 M20 40 L8 38 M31 23 L24 13 M50 20 L52 8 M67 31 L77 24"
        stroke={ORANGE}
        strokeWidth={3}
      />
      <circle cx={45} cy={45} r={20} fill={YELLOW} />
      <path d="M32 42 H58 M32 42 Q32 50 39 50 Q44 50 44 42 M46 42 Q46 50 52 50 Q58 50 58 42" fill={INK} />
      <path d="M38 56 Q45 61 52 56" />
    </>
  )
}

/** Draws a scallop shell filled with `fill` in the 44 by 44 box. */
function Shell({ fill }: { fill: string }) {
  return (
    <>
      <path d="M22 40 L5 20 Q5 4 22 4 Q39 4 39 20 Z" fill={fill} />
      <path d="M22 40 L9 14 M22 40 L15 8 M22 40 L22 6 M22 40 L29 8 M22 40 L35 14" strokeWidth={1.6} />
      <path d="M16 40 H28 V43 H16 Z" fill={SAND} strokeWidth={2} />
    </>
  )
}

/** Draws an ice cream cone in the 40 by 86 box, with a second scoop and a cherry when `tall`. */
function Cone({ tall }: { tall?: boolean }) {
  return (
    <>
      {tall && <circle cx={20} cy={4} r={12} fill={BLUE} />}
      {tall && <circle cx={20} cy={-9} r={4} fill={RED} strokeWidth={2} />}
      <path d="M8 30 L20 66 L32 30 Z" fill={SAND} />
      <path d="M12 38 H28 M15 48 H25" strokeWidth={1.6} />
      <circle cx={20} cy={22} r={14} fill={PINK} />
      <path d="M6 28 Q10 36 14 29 Q18 37 22 29 Q26 36 30 29 Q33 33 34 28" />
    </>
  )
}

/** Draws a crab in the 60 by 44 box, with its claws raised when `up`. */
function Crab({ up }: { up?: boolean }) {
  const y = up ? 6 : 18
  return (
    <>
      <path d="M16 36 L8 42 M22 39 L18 44 M38 39 L42 44 M44 36 L52 42" />
      <path d={`M14 28 Q5 ${y + 8} 7 ${y + 2} M46 28 Q55 ${y + 8} 53 ${y + 2}`} />
      <circle cx={7} cy={y} r={6} fill={RED} />
      <circle cx={53} cy={y} r={6} fill={RED} />
      <path d="M24 17 V10 M36 17 V10" strokeWidth={2} />
      <ellipse cx={30} cy={28} rx={18} ry={12} fill={RED} />
      <circle cx={24} cy={8} r={3.5} fill={WHITE} strokeWidth={2} />
      <circle cx={36} cy={8} r={3.5} fill={WHITE} strokeWidth={2} />
      <path d="M25 28 Q30 33 35 28" strokeWidth={2} />
    </>
  )
}

/** Draws the logo hat: a smiling sun in shades. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 90 90"
      style={{ ...HAT, left: '-0.5em', top: '-0.28em', width: '1.15em', rotate: '-8deg' }}
      aria-hidden
      {...pen}
    >
      <Sun />
    </svg>
  )
}

/** Draws the hanging sun, starfish, shell and parasol and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="summer">
        <Ornament
          id="su-sun"
          len={56}
          w={56}
          h={56}
          material="sparkle"
          size={0.5}
          style={{ left: 8, top: -120 }}
          className={wide}
        >
          <g transform="scale(0.62)" strokeWidth={4}>
            <Sun />
          </g>
        </Ornament>
        <Ornament
          id="su-star"
          len={96}
          w={48}
          h={46}
          material="clink"
          size={0.4}
          style={{ left: 70, top: -120 }}
          className={wide}
          delay={1.6}
        >
          <path
            d="M24 2 L29.9 15.9 L44.9 17.2 L33.5 27.1 L36.9 41.8 L24 34 L11.1 41.8 L14.5 27.1 L3.1 17.2 L18.1 15.9 Z"
            fill={ORANGE}
          />
          <path d="M24 14 h0.1 M18 24 h0.1 M31 24 h0.1" />
        </Ornament>
        <Ornament
          id="su-shell"
          len={40}
          w={44}
          h={44}
          material="windchime"
          size={0.3}
          style={{ right: 10, top: -120 }}
          className={wider}
          delay={0.9}
        >
          <Shell fill={PINK} />
        </Ornament>
        <Ornament
          id="su-umb"
          len={80}
          w={44}
          h={52}
          material="paper"
          size={0.5}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <path d="M22 20 V50" />
          <path d="M3 22 Q22 -4 41 22 Q34 17 28 22 Q22 17 16 22 Q10 17 3 22 Z" fill={RED} />
          <path d="M22 6 Q16 12 15 21 M22 6 Q28 12 29 21" strokeWidth={1.6} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="su-ice"
            material="drip"
            altMaterial="pop"
            viewBox="0 -16 40 86"
            w={34}
            h={73}
            style={{ left: 40, top: 190, rotate: '-4deg' }}
            alt={<Cone tall />}
          >
            <Cone />
          </Toy>
          <Toy
            id="su-ball"
            material="pop"
            size={0.8}
            viewBox="0 0 60 60"
            w={58}
            h={58}
            style={{ left: 24, top: 370, rotate: '-10deg' }}
          >
            <circle cx={30} cy={30} r={24} fill={WHITE} />
            <path d="M30 6 Q14 30 30 54" fill={RED} />
            <path d="M30 6 Q46 30 30 54" fill={BLUE} />
            <path d="M8 22 Q30 26 52 22" strokeWidth={1.6} />
            <circle cx={30} cy={30} r={24} />
          </Toy>
          <Toy
            id="su-crab"
            material="squeak"
            altMaterial="boing"
            viewBox="0 0 60 44"
            w={60}
            h={44}
            style={{ left: 30, top: 520, rotate: '3deg' }}
            alt={<Crab up />}
          >
            <Crab />
          </Toy>
          <Toy
            id="su-castle"
            material="thud"
            altMaterial="splash"
            viewBox="0 -6 64 62"
            w={64}
            h={62}
            style={{ right: 36, top: 240, rotate: '2deg' }}
            alt={
              <>
                <path d="M4 52 Q32 14 60 52 Z" fill={SAND} />
                <path d="M0 46 Q8 38 16 46 Q24 38 32 46 Q40 38 48 46 Q56 38 64 46 V56 H0 Z" fill={BLUE} />
              </>
            }
          >
            <path d="M32 6 V-4" />
            <path d="M32 -4 L44 0 L32 4 Z" fill={RED} strokeWidth={2} />
            <path d="M4 52 V14 H18 V52 M46 52 V14 H60 V52 M18 52 V26 H46 V52 M24 26 V6 H40 V26" fill={SAND} />
            <path d="M28 52 V42 Q32 36 36 42 V52" fill={GREEN} strokeWidth={2} />
          </Toy>
          <Toy
            id="su-lemon"
            material="glass"
            size={0.4}
            viewBox="0 0 44 60"
            w={42}
            h={57}
            style={{ right: 60, top: 440, rotate: '-5deg' }}
          >
            <path d="M28 14 L34 2" stroke={RED} strokeWidth={3} />
            <path d="M8 14 H36 L32 54 H12 Z" fill={LEMON} />
            <path d="M14 24 H30" strokeWidth={1.6} />
            <circle cx={34} cy={14} r={8} fill={YELLOW} />
            <path d="M26 14 H42" strokeWidth={1.6} />
          </Toy>
          <Toy id="su-wave" material="splash" viewBox="0 0 80 32" w={80} h={32} style={{ right: 24, top: 570 }}>
            <path
              d="M2 20 Q10 4 20 18 Q26 24 30 16 Q40 4 50 18 Q56 24 60 16 Q68 6 78 14"
              stroke={BLUE}
              strokeWidth={3.2}
            />
            <path d="M8 28 Q16 20 24 28 Q32 20 40 28 Q48 20 56 28" stroke={BLUE} strokeWidth={2.4} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
