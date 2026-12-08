'use client'

/*
 * Mole Day (Oct 23, 6:02 am to 6:02 pm): safety goggles on the logo, a flask, atom, test tube and 6.02 scroll hanging
 * from the top, and lab things in the margins: beakers that bubble over, a molecule, a pencil-and-numbers pad, and
 * moles (the animal) that pop up from their hills.
 */

import {
  BLUE,
  BROWN,
  GREEN,
  HAT,
  INK,
  PAPER,
  PINK,
  PURPLE,
  RED,
  Toy,
  ToyBox,
  WHITE,
  YELLOW,
  Ornament,
  pen,
} from '../hang'

const MOLE = '#9a8478'
const TEAL = '#2f7a46'

/** Draws a beaker filled with liquid in `fill` in the 40 by 70 box, shifted down by `y` to leave room for bubbles. */
function Beaker({ fill, y = 14 }: { fill: string; y?: number }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <path d="M9 34 H31 V48 Q31 51 28 51 H12 Q9 51 9 48 Z" fill={fill} stroke="none" />
      <path d="M8 6 V48 Q8 52 12 52 H28 Q32 52 32 48 V6" />
      <path d="M5 6 H35" />
      <path d="M8 18 h6 M8 26 h4 M8 34 h6 M8 42 h4" strokeWidth={1.6} />
      <path d="M9 34 Q14 31 20 34 T31 34" strokeWidth={1.6} />
    </g>
  )
}

/** Draws the same beaker fizzing: green liquid with bubbles rising out. */
function Fizz() {
  return (
    <>
      <Beaker fill={GREEN} />
      <circle cx={18} cy={10} r={4} fill={GREEN} strokeWidth={1.8} />
      <circle cx={26} cy={4} r={3} fill={GREEN} strokeWidth={1.8} />
      <circle cx={22} cy={20} r={3} fill={GREEN} strokeWidth={1.8} />
    </>
  )
}

/** Draws a mole's dirt hill in the 60 by 50 hill box. */
function Hill() {
  return (
    <>
      <path d="M4 46 Q8 24 30 24 Q52 24 56 46 Z" fill={BROWN} />
      <path d="M18 38 h4 M34 34 h5 M28 42 h4" strokeWidth={1.6} />
    </>
  )
}

/** Draws a mole popping out of its hill, in the same 60 by 56 box. */
function Mole() {
  return (
    <>
      <circle cx={30} cy={18} r={13} fill={MOLE} />
      <path d="M19 28 Q14 34 18 36 M41 28 Q46 34 42 36" strokeWidth={2.2} />
      <circle cx={30} cy={23} r={4.5} fill={PINK} strokeWidth={2} />
      <circle cx={23} cy={14} r={1.6} fill={INK} stroke="none" />
      <circle cx={37} cy={14} r={1.6} fill={INK} stroke="none" />
      <Hill />
    </>
  )
}

/** Draws the logo hat: green-strapped safety goggles. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 90 40"
      style={{ ...HAT, left: '0.1em', top: '-0.2em', width: '1.2em', rotate: '-3deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M2 20 Q45 10 88 20" stroke={TEAL} strokeWidth={6} />
      <circle cx={26} cy={20} r={14} fill="#d6f1f7" />
      <circle cx={64} cy={20} r={14} fill="#d6f1f7" />
      <path d="M40 18 H50" strokeWidth={3} />
      <path d="M16 14 Q19 10 24 10 M54 14 Q57 10 62 10" stroke={WHITE} strokeWidth={2.2} />
    </svg>
  )
}

/** Draws the hanging flask, atom, test tube and scroll and the margin lab things, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="mole">
        <Ornament
          id="m-flask"
          len={64}
          w={40}
          h={46}
          material="glass"
          size={0.4}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <path d="M15 4 H25 M17 4 V18 L4 42 Q3 46 8 46 H32 Q37 46 36 42 L23 18 V4" />
          <path d="M9 34 H31 L35 42 Q36 45 32 45 H8 Q4 45 5 42 Z" fill={PINK} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="m-atom"
          len={30}
          w={50}
          h={50}
          material="sparkle"
          size={0.3}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <ellipse cx={25} cy={25} rx={22} ry={8} />
          <ellipse cx={25} cy={25} rx={22} ry={8} transform="rotate(60 25 25)" />
          <ellipse cx={25} cy={25} rx={22} ry={8} transform="rotate(120 25 25)" />
          <circle cx={25} cy={25} r={6} fill={RED} />
          <circle cx={46} cy={25} r={3} fill={BLUE} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="m-tube"
          len={46}
          w={20}
          h={64}
          material="clink"
          size={0.5}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <path d="M3 4 V52 Q3 62 10 62 Q17 62 17 52 V4" />
          <path d="M3 30 H17 V52 Q17 62 10 62 Q3 62 3 52 Z" fill={YELLOW} strokeWidth={2} />
          <path d="M1 4 H19" />
        </Ornament>
        <Ornament
          id="m-scroll"
          len={90}
          w={56}
          h={40}
          material="paper"
          size={0.6}
          style={{ right: 6, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <rect x={4} y={4} width={48} height={30} rx={6} fill={PAPER} />
          <path d="M10 8 V30 M46 8 V30" strokeWidth={1.6} />
          <text
            x={28}
            y={26}
            textAnchor="middle"
            fontSize={15}
            fontWeight={700}
            fill={INK}
            stroke="none"
            fontFamily="inherit"
          >
            6.02
          </text>
        </Ornament>
        <div className={wide}>
          <Toy
            id="m-b1"
            material="glass"
            altMaterial="drip"
            viewBox="0 0 40 70"
            w={44}
            h={77}
            style={{ left: 36, top: 200, rotate: '7deg' }}
            alt={<Fizz />}
          >
            <Beaker fill={BLUE} />
          </Toy>
          <Toy
            id="m-pad"
            material="paper"
            viewBox="0 0 50 40"
            w={50}
            h={40}
            style={{ left: 40, top: 325, rotate: '-4deg' }}
          >
            <rect x={4} y={4} width={42} height={32} rx={3} fill={PAPER} />
            <path d="M4 12 H46" strokeWidth={2} />
            <path d="M10 20 H30 M10 27 H24" strokeWidth={1.6} />
            <path d="M32 34 L44 18 L47 21 L36 36 Z" fill={YELLOW} strokeWidth={1.8} />
          </Toy>
          <Toy
            id="m-mol"
            material="pluck"
            size={0.5}
            viewBox="0 0 60 50"
            w={69}
            h={57}
            style={{ left: 22, top: 440, rotate: '-8deg' }}
          >
            <path d="M30 26 L10 12 M30 26 L50 12 M30 26 L30 44 M30 26 L52 38" strokeWidth={3} />
            <circle cx={10} cy={12} r={6} fill={BLUE} />
            <circle cx={50} cy={12} r={6} fill={BLUE} />
            <circle cx={30} cy={44} r={5} fill={YELLOW} />
            <circle cx={52} cy={38} r={5} fill={GREEN} />
            <circle cx={30} cy={26} r={10} fill={RED} />
          </Toy>
          <Toy
            id="m-mole1"
            material="squeak"
            altMaterial="pop"
            size={0.4}
            viewBox="0 0 60 56"
            w={66}
            h={62}
            style={{ left: 60, top: 600, rotate: '2deg' }}
            alt={<Mole />}
          >
            <Hill />
          </Toy>
          <Toy
            id="m-b2"
            material="glass"
            altMaterial="drip"
            viewBox="0 0 40 70"
            w={44}
            h={77}
            style={{ right: 36, top: 260, rotate: '-5deg' }}
            alt={<Fizz />}
          >
            <Beaker fill={BLUE} />
          </Toy>
          <Toy
            id="m-ball"
            material="boing"
            size={0.3}
            viewBox="0 0 40 40"
            w={40}
            h={40}
            style={{ right: 38, top: 430, rotate: '0deg' }}
          >
            <circle cx={20} cy={20} r={14} fill={PURPLE} />
            <path d="M12 16 Q14 11 19 10" stroke={WHITE} strokeWidth={2.2} />
          </Toy>
          <Toy
            id="m-flask"
            material="glass"
            viewBox="0 0 40 46"
            w={40}
            h={46}
            style={{ right: 36, top: 540, rotate: '6deg' }}
          >
            <path d="M15 4 H25 M17 4 V18 L4 42 Q3 46 8 46 H32 Q37 46 36 42 L23 18 V4" />
            <path d="M9 34 H31 L35 42 Q36 45 32 45 H8 Q4 45 5 42 Z" fill={PINK} strokeWidth={2} />
          </Toy>
          <Toy
            id="m-mole2"
            material="squeak"
            altMaterial="pop"
            size={0.7}
            viewBox="0 0 60 56"
            w={70}
            h={65}
            style={{ right: 30, top: 640, rotate: '-3deg' }}
            alt={<Mole />}
          >
            <Hill />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
