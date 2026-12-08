'use client'

/*
 * First day of fall (Sep 22) and back to school: a twig of autumn leaves on the logo, a leaf, acorn, apple and pencil
 * hanging from the top, and campus-autumn things in the margins: acorns that spring into squirrels, drifting leaves,
 * a notebook and a backpack.
 */

import { BROWN, GREEN, HAT, INK, ORANGE, Ornament, PAPER, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const DARK_BROWN = '#8a6a46'
const FUR = '#c9824a'

/** Draws a leaf filled with `fill` in the 54 by 44 leaf box. */
function Leaf({ fill }: { fill: string }) {
  return (
    <>
      <path d="M6 38 Q8 10 46 6 Q46 36 6 38 Z" fill={fill} />
      <path d="M6 38 Q24 26 40 12" strokeWidth={1.5} />
    </>
  )
}

/** Draws an acorn in the 60 by 60 box shared with the squirrel it turns into. */
function Acorn() {
  return (
    <g transform="translate(13 8)">
      <path d="M6 16 Q17 8 28 16 Q28 40 17 42 Q6 40 6 16 Z" fill={BROWN} />
      <path d="M4 16 Q17 4 30 16 Q17 22 4 16 Z" fill={DARK_BROWN} />
      <path d="M17 8 V2" />
    </g>
  )
}

/** Draws the squirrel clutching an acorn, in the same 60 by 60 box. */
function Squirrel() {
  return (
    <>
      <path d="M38 52 Q58 50 56 28 Q54 8 38 10 Q48 22 40 36 Z" fill={FUR} />
      <path d="M50 40 Q54 28 46 20" strokeWidth={1.5} />
      <ellipse cx={30} cy={40} rx={14} ry={16} fill={FUR} />
      <ellipse cx={28} cy={44} rx={7} ry={9} fill="#f1dfb0" stroke="none" />
      <path d="M14 8 L18 17 L24 12 Z M26 12 L30 6 L33 15 Z" fill={FUR} strokeWidth={2} />
      <circle cx={23} cy={22} r={10} fill={FUR} />
      <circle cx={19} cy={20} r={1.8} fill={INK} stroke="none" />
      <circle cx={14} cy={24} r={1.8} fill={INK} stroke="none" />
      <path d="M20 27 Q23 29 25 26" strokeWidth={1.5} />
      <path d="M20 38 Q16 44 24 46 Q30 40 20 38 Z" fill={BROWN} strokeWidth={1.8} />
      <ellipse cx={22} cy={56} rx={8} ry={3.5} fill={FUR} />
    </>
  )
}

/** Draws the logo hat: a twig with 3 autumn leaves. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 64 56"
      style={{ ...HAT, left: '-0.3em', top: '-0.2em', width: '0.95em', rotate: '-10deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M10 50 Q30 34 54 14" />
      <path d="M28 36 Q16 18 26 8 Q38 22 28 36 Z" fill={ORANGE} />
      <path d="M42 24 Q48 6 60 8 Q56 26 42 24 Z" fill={RED} />
      <path d="M18 44 Q4 40 6 28 Q20 30 18 44 Z" fill={YELLOW} />
    </svg>
  )
}

/** Draws the hanging leaf, acorn, apple and pencil and the margin autumn things, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="fall">
        <Ornament
          id="f-leaf"
          len={64}
          w={54}
          h={44}
          material="leaf"
          size={0.4}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Leaf fill={ORANGE} />
        </Ornament>
        <Ornament
          id="f-acorn"
          len={30}
          w={34}
          h={44}
          material="wood"
          size={0.3}
          style={{ left: 74, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <path d="M6 16 Q17 8 28 16 Q28 40 17 42 Q6 40 6 16 Z" fill={BROWN} />
          <path d="M4 16 Q17 4 30 16 Q17 22 4 16 Z" fill={DARK_BROWN} />
          <path d="M17 8 V2" />
        </Ornament>
        <Ornament
          id="f-apple"
          len={46}
          w={40}
          h={44}
          material="thud"
          size={0.4}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <path d="M20 12 Q4 6 5 24 Q6 42 20 40 Q34 42 35 24 Q36 6 20 12 Z" fill={RED} />
          <path d="M20 12 Q20 6 24 3" />
          <path d="M22 8 Q30 2 34 8 Q28 12 22 8 Z" fill={GREEN} strokeWidth={2} />
          <path d="M10 20 Q10 26 13 30" stroke={WHITE} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="f-pencil"
          len={90}
          w={20}
          h={70}
          material="tick"
          size={0.6}
          style={{ right: 6, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <path d="M3 4 H17 V54 L10 68 L3 54 Z" fill={YELLOW} />
          <path d="M3 4 Q10 -2 17 4" fill={PAPER} />
          <path d="M3 54 H17 L10 68 Z" fill="#f1dfb0" strokeWidth={2} />
          <path d="M8 62 L10 68 L12 62" fill={INK} strokeWidth={1.4} />
          <path d="M10 8 V52" strokeWidth={1.4} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="f-acorn1"
            material="wood"
            altMaterial="chirp"
            viewBox="0 0 60 60"
            w={50}
            h={50}
            style={{ left: 24, top: 200, rotate: '-5deg' }}
            alt={<Squirrel />}
          >
            <Acorn />
          </Toy>
          <Toy
            id="f-leaf1"
            material="leaf"
            size={0.4}
            viewBox="0 0 54 44"
            w={48}
            h={39}
            style={{ left: 46, top: 330, rotate: '-4deg' }}
          >
            <Leaf fill={YELLOW} />
          </Toy>
          <Toy
            id="f-acorn2"
            material="wood"
            altMaterial="chirp"
            viewBox="0 0 60 60"
            w={56}
            h={56}
            style={{ left: 60, top: 450, rotate: '4deg' }}
            alt={<Squirrel />}
          >
            <Acorn />
          </Toy>
          <Toy
            id="f-acorn3"
            material="wood"
            altMaterial="chirp"
            viewBox="0 0 60 60"
            w={46}
            h={46}
            style={{ left: 30, top: 700, rotate: '-6deg' }}
            alt={<Squirrel />}
          >
            <Acorn />
          </Toy>
          <Toy
            id="f-book"
            material="paper"
            viewBox="0 0 50 36"
            w={48}
            h={35}
            style={{ right: 22, top: 200, rotate: '2deg' }}
          >
            <rect x={8} y={8} width={40} height={26} rx={2} fill={PAPER} />
            <path d="M12 31 H46" strokeWidth={1} />
            <rect x={3} y={4} width={40} height={27} rx={2} fill="#3b5b9c" />
            <path d="M3 4 H11 V31 H3 Z" fill="#2c4678" strokeWidth={2} />
            <path d="M17 12 H36 M17 17 H31" stroke={YELLOW} strokeWidth={2.4} />
          </Toy>
          <Toy
            id="f-pack"
            material="thud"
            size={0.8}
            viewBox="0 0 44 56"
            w={48}
            h={61}
            style={{ right: 24, top: 330, rotate: '-3deg' }}
          >
            <path d="M15 6 Q22 -1 29 6" strokeWidth={3} />
            <path d="M6 16 Q6 5 22 5 Q38 5 38 16 V50 Q38 54 34 54 H10 Q6 54 6 50 Z" fill={RED} />
            <path d="M10 33 H34 V48 Q34 50 32 50 H12 Q10 50 10 48 Z" fill="#c04a40" strokeWidth={2.2} />
            <path d="M12 22 H32" strokeWidth={2} />
            <circle cx={22} cy={38} r={2.2} fill={YELLOW} strokeWidth={1.5} />
            <path d="M6 24 Q1 32 6 42 M38 24 Q43 32 38 42" strokeWidth={2.4} />
          </Toy>
          <Toy
            id="f-apple1"
            material="thud"
            size={0.4}
            viewBox="0 0 40 44"
            w={42}
            h={46}
            style={{ right: 30, top: 700, rotate: '-6deg' }}
          >
            <path d="M20 12 Q4 6 5 24 Q6 42 20 40 Q34 42 35 24 Q36 6 20 12 Z" fill={RED} />
            <path d="M20 12 Q20 6 24 3" />
            <path d="M22 8 Q30 2 34 8 Q28 12 22 8 Z" fill={GREEN} strokeWidth={2} />
            <path d="M10 20 Q10 26 13 30" stroke={WHITE} strokeWidth={2} />
          </Toy>
          <Toy
            id="f-leaf2"
            material="leaf"
            size={0.2}
            viewBox="0 0 54 44"
            w={50}
            h={41}
            style={{ right: 36, top: 520, rotate: '15deg' }}
          >
            <Leaf fill={RED} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
