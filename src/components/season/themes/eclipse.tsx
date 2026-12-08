'use client'

/*
 * Solar eclipse: eclipse glasses on the logo, a sun, a moon and a few stars hanging from the top, and margin doodles
 * where a sun gets covered by the moon and grows a corona, a daytime sky turns to night, and glasses flip their lenses
 * dark, then everything resets once every one has changed.
 */

import { BLUE, GRAY, HAT, INK, Ornament, PAPER, ORANGE, Toy, ToyBox, YELLOW, pen } from '../hang'

const NIGHT = '#1b2440'
const LENS = '#2a2a38'
const GLOW = '#fff3b0'
const CARD = '#d9b98a'
const STAR = 'M12 2 L14.6 8.4 L21.5 8.9 L16.3 13.4 L17.9 20.1 L12 16.5 L6.1 20.1 L7.7 13.4 L2.5 8.9 L9.4 8.4 Z'

/** Draws a star in the 24 by 24 star box, at (x, y) scaled by k. */
function Star({ x = 0, y = 0, k = 1 }: { x?: number; y?: number; k?: number }) {
  return <path transform={`translate(${x} ${y}) scale(${k})`} d={STAR} fill={YELLOW} strokeWidth={1.8 / k} />
}

/** Draws a sun with 12 short rays in the 60 by 60 box. */
function Sun() {
  return (
    <>
      <path
        d="M30 2 V9 M30 51 V58 M2 30 H9 M51 30 H58 M10 10 L15 15 M45 45 L50 50 M50 10 L45 15 M15 45 L10 50"
        stroke={ORANGE}
        strokeWidth={4}
      />
      <circle cx={30} cy={30} r={17} fill={YELLOW} />
    </>
  )
}

/** Draws a total eclipse in the 60 by 60 box: a dark moon over the sun, with a glowing corona around it. */
function Eclipsed() {
  return (
    <>
      <circle cx={30} cy={30} r={27} fill={GLOW} stroke="none" />
      <path
        d="M30 2 V9 M30 51 V58 M2 30 H9 M51 30 H58 M10 10 L15 15 M45 45 L50 50 M50 10 L45 15 M15 45 L10 50"
        stroke={GLOW}
        strokeWidth={4}
      />
      <circle cx={30} cy={30} r={17} fill={NIGHT} />
    </>
  )
}

/** Draws the eclipse glasses in the 70 by 30 box, with lenses filled by `lens`. */
function Glasses({ lens }: { lens: string }) {
  return (
    <>
      <path d="M3 6 H67 V19 Q67 26 60 26 H44 Q40 26 38 21 Q35 17 32 21 Q30 26 26 26 H10 Q3 26 3 19 Z" fill={CARD} />
      <rect x={8} y={10} width={21} height={11} rx={4} fill={lens} />
      <rect x={41} y={10} width={21} height={11} rx={4} fill={lens} />
      <path d="M12 14 L16 12 M45 14 L49 12" stroke="#8a8aa8" strokeWidth={1.6} />
    </>
  )
}

/** Draws a crescent moon in the 40 by 40 box. */
function Moon() {
  return <path d="M28 4 Q10 6 8 22 Q8 36 24 37 Q34 37 36 30 Q20 30 18 18 Q18 8 28 4 Z" fill={PAPER} />
}

/** Draws the logo hat: eclipse glasses. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 70 30"
      style={{ ...HAT, left: '0.2em', top: '-0.2em', width: '1.1em', rotate: '-6deg' }}
      aria-hidden
      {...pen}
    >
      <Glasses lens={LENS} />
    </svg>
  )
}

/** Draws the hanging sun, moon and stars and the margin eclipse toys, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="eclipse">
        <Ornament
          id="e-sun"
          len={60}
          w={60}
          h={60}
          material="gong"
          size={0.6}
          style={{ left: 4, top: -120 }}
          className={wide}
        >
          <Sun />
        </Ornament>
        <Ornament
          id="e-moon"
          len={96}
          w={36}
          h={36}
          material="windchime"
          size={0.4}
          style={{ left: 64, top: -120 }}
          className={wide}
          delay={1.6}
        >
          <Moon />
        </Ornament>
        <Ornament
          id="e-star"
          len={36}
          w={24}
          h={24}
          material="star"
          size={0.1}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={0.9}
        >
          <Star />
        </Ornament>
        <Ornament
          id="e-star2"
          len={80}
          w={30}
          h={30}
          material="sparkle"
          size={0.2}
          style={{ right: 10, top: -120 }}
          className={wider}
          delay={2.4}
        >
          <Star k={1.25} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="e-s1"
            material="gong"
            altMaterial="thud"
            viewBox="0 0 60 60"
            w={72}
            h={72}
            style={{ right: 20, top: 230, rotate: '4deg' }}
            alt={<Eclipsed />}
          >
            <Sun />
          </Toy>
          <Toy
            id="e-s2"
            material="gong"
            altMaterial="thud"
            viewBox="0 0 60 60"
            w={56}
            h={56}
            style={{ left: 36, top: 640, rotate: '-6deg' }}
            alt={<Eclipsed />}
          >
            <Sun />
          </Toy>
          <Toy
            id="e-sky"
            material="chirp"
            altMaterial="windchime"
            viewBox="0 0 60 60"
            w={50}
            h={50}
            style={{ left: 40, top: 300, rotate: '5deg' }}
            alt={
              <>
                <circle cx={30} cy={30} r={26} fill={NIGHT} />
                <Star x={14} y={12} k={0.6} />
                <Star x={34} y={30} k={0.8} />
              </>
            }
          >
            <circle cx={30} cy={30} r={26} fill={BLUE} />
            <path d="M12 38 Q16 30 24 34 Q28 26 36 32 Q44 30 46 38 Z" fill={PAPER} />
          </Toy>
          <Toy
            id="e-g"
            material="paper"
            altMaterial="thud"
            viewBox="0 0 70 30"
            w={72}
            h={31}
            style={{ right: 24, top: 520, rotate: '-5deg' }}
            alt={<Glasses lens={INK} />}
          >
            <Glasses lens={GRAY} />
          </Toy>
          <Toy
            id="e-m"
            material="pluck"
            viewBox="0 0 40 40"
            w={44}
            h={44}
            style={{ left: 36, top: 500, rotate: '-10deg' }}
          >
            <Moon />
          </Toy>
          <Toy
            id="e-st"
            material="star"
            viewBox="0 0 24 24"
            w={30}
            h={30}
            style={{ right: 60, top: 770, rotate: '10deg' }}
          >
            <Star />
          </Toy>
          <Toy
            id="e-pin"
            material="gong"
            viewBox="0 0 40 40"
            w={40}
            h={40}
            style={{ left: 46, top: 770, rotate: '-4deg' }}
          >
            <circle cx={18} cy={22} r={15} fill={YELLOW} />
            <circle cx={25} cy={17} r={13} fill={NIGHT} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
