'use client'

/*
 * Juneteenth (June 19): a star-burst hat on the logo, stars, a flag and a sun hanging from the top, and margin
 * doodles - stars that light up, a watermelon slice, a drum, a sunrise and a flag - that wiggle and sound when
 * brushed, then reset once every swapping doodle has changed.
 */

import { BLUE, BROWN, GREEN, HAT, INK, ORANGE, Ornament, PAPER, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const STAR = 'M20 4 L24 15 L36 16 L27 24 L30 36 L20 29 L10 36 L13 24 L4 16 L16 15 Z'
const NAVY = '#3b5b9c'
const CREAM = '#fff8e0'

/** Draws a star filled with `fill` in the 40 by 40 star box, at (x, y) scaled by `k`. */
function Star({ fill, x = 0, y = 0, k = 1 }: { fill: string; x?: number; y?: number; k?: number }) {
  return <path transform={`translate(${x} ${y}) scale(${k})`} d={STAR} fill={fill} strokeWidth={2.5 / k} />
}

/** Draws a waving red and blue flag on a pole with a white star, in a 70 by 56 box. */
function Flag() {
  return (
    <>
      <path d="M6 3 V55" strokeWidth={3} />
      <path d="M8 8 Q22 2 36 8 T66 8 V46 Q52 52 38 46 T8 46 Z" fill={RED} />
      <path d="M8 8 Q22 2 36 8 T66 8 V27 Q37 15 8 27 Z" fill={NAVY} />
      <Star fill={WHITE} x={25} y={11} k={0.6} />
    </>
  )
}

/** Draws a sun with short rays in a 44 by 44 box. */
function Sun() {
  return (
    <>
      <path
        d="M22 2 V8 M22 36 V42 M2 22 H8 M36 22 H42 M8 8 L12 12 M32 32 L36 36 M36 8 L32 12 M12 32 L8 36"
        strokeWidth={2.2}
      />
      <circle cx={22} cy={22} r={11} fill={YELLOW} />
    </>
  )
}

/** Draws the logo hat: a star burst. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 44 44"
      style={{ ...HAT, left: '-0.15em', top: '-0.2em', width: '0.55em', rotate: '-8deg' }}
      aria-hidden
      {...pen}
    >
      <path
        d="M22 2 L25.6 8.5 L32 4.7 L31.9 12.1 L39.3 12 L35.5 18.4 L42 22 L35.5 25.6 L39.3 32 L31.9 31.9 L32 39.3 L25.6 35.5 L22 42 L18.4 35.5 L12 39.3 L12.1 31.9 L4.7 32 L8.5 25.6 L2 22 L8.5 18.4 L4.7 12 L12.1 12.1 L12 4.7 L18.4 8.5 Z"
        fill={CREAM}
      />
      <path
        d="M22 11 L24.9 18 L32.5 18.6 L26.7 23.5 L28.5 30.9 L22 26.9 L15.5 30.9 L17.3 23.5 L11.5 18.6 L19.1 18 Z"
        fill={YELLOW}
        strokeWidth={2}
      />
    </svg>
  )
}

/** Draws the hanging stars, flag and sun and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="juneteenth">
        <Ornament
          id="jt-s1"
          len={64}
          w={40}
          h={40}
          material="star"
          size={0.4}
          style={{ left: 4, top: -120 }}
          className={wide}
        >
          <Star fill={YELLOW} />
        </Ornament>
        <Ornament
          id="jt-sun"
          len={34}
          w={44}
          h={44}
          material="sparkle"
          size={0.3}
          style={{ left: 52, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <Sun />
        </Ornament>
        <Ornament
          id="jt-flag"
          len={96}
          w={70}
          h={56}
          material="paper"
          size={0.6}
          style={{ right: 66, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <Flag />
        </Ornament>
        <Ornament
          id="jt-s2"
          len={50}
          w={40}
          h={40}
          material="star"
          size={0.2}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <Star fill={CREAM} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="jt-a"
            material="star"
            altMaterial="sparkle"
            viewBox="0 0 40 40"
            w={40}
            h={40}
            style={{ left: 50, top: 260, rotate: '-8deg' }}
            alt={<Star fill={YELLOW} x={-2} y={-2} k={1.1} />}
          >
            <Star fill="#ece6da" />
          </Toy>
          <Toy
            id="jt-b"
            material="star"
            altMaterial="sparkle"
            viewBox="0 0 40 40"
            w={40}
            h={40}
            style={{ right: 44, top: 480, rotate: '7deg' }}
            alt={<Star fill={YELLOW} x={-2} y={-2} k={1.1} />}
          >
            <Star fill="#ece6da" />
          </Toy>
          <Toy
            id="jt-melon"
            material="splash"
            viewBox="0 0 60 36"
            w={62}
            h={37}
            style={{ right: 30, top: 330, rotate: '-6deg' }}
          >
            <path d="M4 6 H56 Q54 34 30 34 Q6 34 4 6 Z" fill={RED} />
            <path d="M4 6 H56 Q56 10 55 12 H5 Q4 10 4 6 Z" fill={GREEN} strokeWidth={2} />
            <path d="M18 18 L19 22 M30 22 L31 26 M42 18 L43 22" stroke={INK} strokeWidth={3} />
          </Toy>
          <Toy
            id="jt-drum"
            material="drum"
            viewBox="0 0 50 50"
            w={50}
            h={50}
            style={{ left: 40, top: 450, rotate: '4deg' }}
          >
            <path d="M6 16 V38 Q25 48 44 38 V16" fill={NAVY} />
            <ellipse cx={25} cy={16} rx={19} ry={7} fill={PAPER} />
            <path d="M10 22 L18 42 M20 24 L25 46 M30 24 L32 46 M40 22 L33 42" strokeWidth={1.6} stroke={RED} />
            <path d="M10 4 L22 14 M40 4 L28 14" stroke={BROWN} strokeWidth={3} />
          </Toy>
          <Toy
            id="jt-rise"
            material="chirp"
            viewBox="0 0 60 40"
            w={56}
            h={37}
            style={{ right: 38, top: 650, rotate: '3deg' }}
          >
            <path d="M12 34 A18 18 0 0 1 48 34 Z" fill={ORANGE} />
            <path d="M30 4 V10 M8 14 L12 18 M52 14 L48 18 M2 26 H8 M52 26 H58" strokeWidth={2.2} />
            <path d="M4 36 H56" />
            <path d="M12 38 Q22 42 30 38 T48 38" stroke={BLUE} strokeWidth={2} />
          </Toy>
          <Toy
            id="jt-fl"
            material="paper"
            viewBox="0 0 70 56"
            w={56}
            h={45}
            style={{ left: 32, top: 640, rotate: '-9deg' }}
          >
            <Flag />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
