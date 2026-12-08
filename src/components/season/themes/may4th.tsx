'use client'

/*
 * May the 4th (May 4): a ringed-planet hat on the logo, stars, a crescent moon, a planet and a rocket hanging from the
 * top, and margin doodles - glowing laser swords, a rocket that lights its engine, a ringed planet, a moon pair and
 * a comet - that wiggle and sound when brushed, then reset once every swapping doodle has changed.
 */

import {
  BLUE,
  GRAY,
  GREEN,
  HAT,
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

const STAR = 'M20 4 L24 15 L36 16 L27 24 L30 36 L20 29 L10 36 L13 24 L4 16 L16 15 Z'

/** Draws a star filled with `fill` in the 40 by 40 star box, at (x, y) scaled by `k`. */
function Star({ fill, x = 0, y = 0, k = 1 }: { fill: string; x?: number; y?: number; k?: number }) {
  return <path transform={`translate(${x} ${y}) scale(${k})`} d={STAR} fill={fill} strokeWidth={2.5 / k} />
}

/** Draws a ringed planet with body color `c` in a 60 by 44 box. */
function Planet({ c }: { c: string }) {
  return (
    <>
      <circle cx={30} cy={22} r={13} fill={c} />
      <path d="M4 30 Q30 12 56 14 Q30 26 4 30 Z" fill={PAPER} strokeWidth={2} />
      <path d="M18 14 Q24 10 30 11" stroke={WHITE} strokeWidth={2} />
    </>
  )
}

/** Draws a laser sword in a 30 by 80 box: a hilt and a blade that is dark when `c` is empty, glowing when lit. */
function Sword({ c }: { c?: string }) {
  return (
    <>
      {c && <rect x={8} y={0} width={14} height={50} rx={7} fill={c} stroke="none" opacity={0.35} />}
      <rect x={11} y={4} width={8} height={44} rx={4} fill={c ?? '#ece6da'} />
      <rect x={6} y={46} width={18} height={5} rx={2} fill={GRAY} />
      <rect x={10} y={51} width={10} height={25} rx={2} fill={GRAY} />
      <path d="M10 60 H20 M10 68 H20" strokeWidth={2} />
    </>
  )
}

/** Draws a rocket in a 36 by 56 box. */
function Rocket() {
  return (
    <>
      <path d="M18 4 Q30 18 28 46 H8 Q6 18 18 4 Z" fill={WHITE} />
      <circle cx={18} cy={24} r={5} fill={BLUE} />
      <path d="M8 36 L2 52 L10 46 Z M28 36 L34 52 L26 46 Z" fill={RED} strokeWidth={2} />
    </>
  )
}

/** Draws the logo hat: a small ringed planet. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 60 44"
      style={{ ...HAT, left: '-0.2em', top: '-0.2em', width: '0.8em', rotate: '-14deg' }}
      aria-hidden
      {...pen}
    >
      <Planet c={PURPLE} />
    </svg>
  )
}

/** Draws the hanging stars, moon, planet and rocket and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="may4th">
        <Ornament
          id="m4-s1"
          len={60}
          w={40}
          h={40}
          material="star"
          size={0.3}
          style={{ left: 6, top: -120 }}
          className={wide}
        >
          <Star fill={YELLOW} />
        </Ornament>
        <Ornament
          id="m4-moon"
          len={34}
          w={36}
          h={44}
          material="windchime"
          size={0.4}
          style={{ left: 54, top: -120 }}
          className={wide}
          delay={1.3}
        >
          <path d="M26 4 A20 20 0 1 0 30 40 A16 16 0 0 1 26 4 Z" fill={PAPER} />
        </Ornament>
        <Ornament
          id="m4-pl"
          len={96}
          w={60}
          h={44}
          material="gong"
          size={0.7}
          style={{ right: 60, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <Planet c={BLUE} />
        </Ornament>
        <Ornament
          id="m4-rk"
          len={50}
          w={36}
          h={72}
          material="whoosh"
          size={0.5}
          style={{ right: 6, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <Rocket />
        </Ornament>
        <div className={wide}>
          <Toy
            id="m4-sw1"
            material="whoosh"
            altMaterial="sparkle"
            viewBox="0 0 30 80"
            w={30}
            h={80}
            style={{ left: 50, top: 250, rotate: '-10deg' }}
            alt={<Sword c={GREEN} />}
          >
            <Sword />
          </Toy>
          <Toy
            id="m4-sw2"
            material="whoosh"
            altMaterial="sparkle"
            viewBox="0 0 30 80"
            w={30}
            h={80}
            style={{ right: 50, top: 290, rotate: '8deg' }}
            alt={<Sword c={PINK} />}
          >
            <Sword />
          </Toy>
          <Toy
            id="m4-rk2"
            material="whoosh"
            altMaterial="sparkle"
            viewBox="0 0 36 72"
            w={36}
            h={72}
            style={{ left: 40, top: 620, rotate: '12deg' }}
            alt={
              <>
                <Rocket />
                <path d="M10 48 Q18 68 26 48 Z" fill={ORANGE} />
              </>
            }
          >
            <Rocket />
          </Toy>
          <Toy
            id="m4-pl2"
            material="gong"
            viewBox="0 0 60 44"
            w={60}
            h={44}
            style={{ right: 30, top: 470, rotate: '-12deg' }}
          >
            <Planet c={ORANGE} />
          </Toy>
          <Toy
            id="m4-mn"
            material="windchime"
            viewBox="0 0 40 44"
            w={36}
            h={40}
            style={{ left: 54, top: 440, rotate: '10deg' }}
          >
            <path d="M26 4 A20 20 0 1 0 30 40 A16 16 0 0 1 26 4 Z" fill={PAPER} />
          </Toy>
          <Toy
            id="m4-cm"
            material="sparkle"
            viewBox="0 0 70 30"
            w={64}
            h={27}
            style={{ right: 30, top: 650, rotate: '-6deg' }}
          >
            <path d="M4 6 L44 12 M8 16 L44 16 M4 26 L44 20" strokeWidth={2} />
            <circle cx={54} cy={16} r={11} fill={YELLOW} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
