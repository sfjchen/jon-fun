'use client'

/*
 * Valentine's Day (Feb 14): a 3-heart hat on the logo, paper hearts and a tiny cupid's arrow hanging from the top,
 * and love letters in the margins that open into hearts when brushed, then reseal once every letter is open.
 */

import { DARK_GREEN, GRAY, GREEN, HAT, Ornament, PAPER, PINK, RED, Toy, ToyBox, pen } from '../hang'

const HEART = 'M22 36 C6 24 2 14 8 8 C14 2 21 6 22 12 C23 6 30 2 36 8 C42 14 38 24 22 36 Z'

/** Draws a heart filled with `fill` in the 44 by 40 heart box. */
function Heart({ fill, x = 0, y = 0, k = 1 }: { fill: string; x?: number; y?: number; k?: number }) {
  return <path transform={`translate(${x} ${y}) scale(${k})`} d={HEART} fill={fill} strokeWidth={2.5 / k} />
}

/** Draws a sealed envelope with a heart stamp in a 60 by 44 box. */
function Letter() {
  return (
    <>
      <rect x={4} y={5} width={52} height={35} rx={3} fill={PAPER} />
      <path d="M4 7 L30 26 L56 7" />
      <path d="M4 39 L22 22 M56 39 L38 22" strokeWidth={1.6} />
      <Heart fill={RED} x={21} y={17} k={0.55} />
    </>
  )
}

/** Draws the open letter: the flap up and a heart rising out, in the same 60 by 44 box. */
function OpenLetter() {
  return (
    <>
      <rect x={4} y={14} width={52} height={28} rx={3} fill={PAPER} />
      <Heart fill={PINK} x={14} y={-8} k={0.75} />
      <path d="M4 16 L30 2 L56 16" />
      <path d="M4 40 L22 26 M56 40 L38 26" strokeWidth={1.6} />
    </>
  )
}

/** Draws the logo hat: 3 hearts. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 90 60"
      style={{ ...HAT, left: '-0.3em', top: '-0.2em', width: '1em', rotate: '-8deg' }}
      aria-hidden
      {...pen}
    >
      <Heart fill={RED} x={2} y={20} k={0.8} />
      <Heart fill={PINK} x={30} y={0} />
      <Heart fill={RED} x={64} y={24} k={0.62} />
    </svg>
  )
}

/** Draws the hanging hearts and arrow and the margin letters, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="valentine">
        <Ornament
          id="v-h1"
          len={64}
          w={44}
          h={40}
          material="paper"
          size={0.4}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Heart fill={RED} />
        </Ornament>
        <Ornament
          id="v-h2"
          len={30}
          w={34}
          h={31}
          material="paper"
          size={0.2}
          style={{ left: 62, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <Heart fill={PINK} k={0.77} />
        </Ornament>
        <Ornament
          id="v-rose"
          len={46}
          w={40}
          h={80}
          material="leaf"
          size={0.6}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <path d="M20 40 V78" stroke={DARK_GREEN} strokeWidth={3} />
          <path d="M20 62 Q8 54 6 44 Q18 46 20 58 Z M20 70 Q32 64 34 56 Q22 56 20 66 Z" fill={GREEN} strokeWidth={2} />
          <path d="M12 30 L8 40 L20 36 L32 40 L28 30 Z" fill={DARK_GREEN} strokeWidth={2} />
          <path d="M9 22 Q6 6 20 4 Q34 6 31 22 Q30 36 20 38 Q10 36 9 22 Z" fill={RED} />
          <path d="M14 14 Q20 10 27 15 Q29 24 21 28 Q14 26 15 20 Q19 17 23 20" strokeWidth={1.8} />
        </Ornament>
        <Ornament
          id="v-h3"
          len={90}
          w={44}
          h={40}
          material="paper"
          size={0.55}
          style={{ right: 6, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <Heart fill={PINK} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="v-l1"
            material="paper"
            altMaterial="pop"
            viewBox="0 0 60 44"
            w={64}
            h={47}
            style={{ left: 26, top: 190, rotate: '-4deg' }}
            className="xl:ml-12"
            alt={<OpenLetter />}
          >
            <Letter />
          </Toy>
          <Toy
            id="v-l2"
            material="paper"
            altMaterial="pop"
            viewBox="0 0 60 44"
            w={60}
            h={44}
            style={{ right: 26, top: 290, rotate: '5deg' }}
            className="xl:mr-12"
            alt={<OpenLetter />}
          >
            <Letter />
          </Toy>
          <Toy
            id="v-l3"
            material="paper"
            altMaterial="pop"
            viewBox="0 0 60 44"
            w={60}
            h={44}
            style={{ left: 30, top: 480, rotate: '3deg' }}
            className="xl:ml-12"
            alt={<OpenLetter />}
          >
            <Letter />
          </Toy>
          <Toy
            id="v-arrow"
            material="whoosh"
            viewBox="0 0 80 30"
            w={80}
            h={30}
            style={{ right: 12, top: 460, rotate: '-8deg' }}
            className="xl:mr-12"
          >
            <path d="M10 15 H70" />
            <path d="M66 7 L79 15 L66 23 Z" fill={GRAY} />
            <path d="M4 8 L16 15 L4 22 L8 15 Z M12 8 L22 15 L12 22 L15 15 Z" fill={PINK} strokeWidth={2} />
          </Toy>
          <Toy
            id="v-h4"
            material="pop"
            viewBox="0 0 44 40"
            w={30}
            h={27}
            style={{ left: 40, top: 340, rotate: '6deg' }}
            className="xl:ml-12"
          >
            <Heart fill={RED} />
          </Toy>
          <Toy
            id="v-h5"
            material="pop"
            viewBox="0 0 44 40"
            w={26}
            h={24}
            style={{ right: 44, top: 150, rotate: '-8deg' }}
            className="xl:mr-12"
          >
            <Heart fill={PINK} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
