'use client'

/*
 * Halloween (Oct 31): a witch hat on the logo, a bat, a spider, a ghost and a crescent moon swaying from the top, and
 * pumpkins, a cauldron, candy corn and a full moon in the margins. Pumpkins light up their faces and the cauldron
 * bubbles over when brushed, then everything resets once all have swapped.
 */

import {
  DARK_GREEN,
  GRAY,
  GREEN,
  HAT,
  INK,
  ORANGE,
  Ornament,
  PAPER,
  PURPLE,
  Toy,
  ToyBox,
  WHITE,
  YELLOW,
  pen,
} from '../hang'

const WING =
  'M27 14 Q16 4 2 8 Q6 14 5 20 Q9 17 12 22 Q15 19 19 25 Q24 24 27 22 Q30 28 32 28 Q34 28 37 22 ' +
  'Q40 24 45 25 Q49 19 52 22 Q55 17 59 20 Q58 14 62 8 Q48 4 37 14 Q32 11 27 14 Z'

/** Draws a pumpkin in the 76 by 66 box, glowing with a carved face when `lit`. */
function Pumpkin({ lit }: { lit?: boolean }) {
  return (
    <>
      {lit && <circle cx={38} cy={38} r={36} fill={YELLOW} stroke="none" opacity={0.35} />}
      <path d="M38 12 Q40 4 48 3" stroke={DARK_GREEN} />
      <ellipse cx={24} cy={38} rx={17} ry={22} fill={ORANGE} />
      <ellipse cx={52} cy={38} rx={17} ry={22} fill={ORANGE} />
      <ellipse cx={38} cy={38} rx={14} ry={23} fill={ORANGE} />
      {lit && (
        <>
          <path d="M26 30 L32 36 L25 37 Z M50 30 L44 36 L51 37 Z" fill={YELLOW} />
          <path d="M24 46 Q38 58 52 46 L48 48 L45 45 L41 50 L38 46 L35 50 L31 45 L28 48 Z" fill={YELLOW} />
        </>
      )}
    </>
  )
}

/** Draws a black cauldron in the 70 by 60 box, with green bubbles rising when `on`. */
function Cauldron({ on }: { on?: boolean }) {
  return (
    <>
      {on && (
        <>
          <circle cx={28} cy={12} r={5} fill={GREEN} strokeWidth={2} />
          <circle cx={42} cy={7} r={4} fill={GREEN} strokeWidth={2} />
          <circle cx={36} cy={16} r={2.5} fill={GREEN} strokeWidth={1.8} />
        </>
      )}
      <path d="M10 22 Q4 46 20 54 H50 Q66 46 60 22 Z" fill={GRAY} />
      <ellipse cx={35} cy={22} rx={27} ry={6} fill={PURPLE} />
      <ellipse cx={35} cy={22} rx={22} ry={3.5} fill={GREEN} strokeWidth={1.8} />
      <path d="M20 54 V58 M50 54 V58" />
    </>
  )
}

/** Draws the logo hat: a witch hat with a yellow buckle. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 64 56"
      style={{ ...HAT, left: '-0.3em', top: '-0.3em', width: '0.9em', rotate: '-14deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M4 46 Q32 36 60 46 Q60 52 32 50 Q4 52 4 46 Z" fill={PURPLE} />
      <path d="M16 44 L28 6 Q34 0 42 10 Q38 12 40 18 L48 44 Z" fill={PURPLE} />
      <path d="M18 38 Q32 33 46 38" stroke={YELLOW} strokeWidth={4.5} />
      <rect x={28} y={33} width={8} height={8} fill={YELLOW} strokeWidth={1.6} />
    </svg>
  )
}

/** Draws the hanging bat, spider, ghost and moon and the margin pumpkins, cauldron and sweets, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="halloween">
        <Ornament
          id="h-bat"
          len={50}
          w={64}
          h={32}
          material="whoosh"
          size={0.3}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <path d={WING} fill={INK} strokeWidth={2.5} />
          <path d="M28 11 L27 4 L31 8 M36 11 L37 4 L33 8" fill={INK} strokeWidth={2.5} />
          <circle cx={30} cy={15} r={1.3} fill={WHITE} stroke="none" />
          <circle cx={34} cy={15} r={1.3} fill={WHITE} stroke="none" />
        </Ornament>
        <Ornament
          id="h-spider"
          len={100}
          w={40}
          h={28}
          material="pluck"
          size={0.2}
          style={{ left: 74, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <path d="M12 10 L2 4 M12 14 L0 14 M12 18 L2 26 M28 10 L38 4 M28 14 L40 14 M28 18 L38 26" strokeWidth={2} />
          <circle cx={20} cy={14} r={9} fill={INK} />
          <circle cx={17} cy={12} r={1.6} fill={WHITE} stroke="none" />
          <circle cx={23} cy={12} r={1.6} fill={WHITE} stroke="none" />
        </Ornament>
        <Ornament
          id="h-ghost"
          len={60}
          w={42}
          h={53}
          material="ghost"
          size={0.6}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <g transform="scale(0.7)">
            <path
              d="M8 70 V30 Q8 4 30 4 Q52 4 52 30 V70 L44 62 L37 70 L30 62 L23 70 L16 62 Z"
              fill={WHITE}
              strokeWidth={3.6}
            />
            <ellipse cx={22} cy={28} rx={3.5} ry={5} fill={INK} />
            <ellipse cx={38} cy={28} rx={3.5} ry={5} fill={INK} />
            <ellipse cx={30} cy={42} rx={5} ry={6} fill={INK} />
          </g>
        </Ornament>
        <Ornament
          id="h-moon"
          len={36}
          w={40}
          h={44}
          material="windchime"
          size={0.4}
          style={{ right: 6, top: -120 }}
          className={wide}
          delay={0.7}
        >
          <path d="M26 2 Q4 6 4 24 Q4 40 26 42 Q12 34 14 22 Q14 10 26 2 Z" fill={YELLOW} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="h-pump1"
            material="thud"
            altMaterial="ghost"
            viewBox="0 0 76 66"
            w={73}
            h={63}
            style={{ right: 14, top: 200, rotate: '2deg' }}
            alt={<Pumpkin lit />}
          >
            <Pumpkin />
          </Toy>
          <Toy
            id="h-pump2"
            material="thud"
            altMaterial="ghost"
            viewBox="0 0 76 66"
            w={73}
            h={63}
            style={{ right: 18, top: 640, rotate: '6deg' }}
            alt={<Pumpkin lit />}
          >
            <Pumpkin />
          </Toy>
          <Toy
            id="h-eye"
            material="squeak"
            size={0.3}
            viewBox="0 0 40 40"
            w={40}
            h={40}
            style={{ right: 30, top: 420, rotate: '-8deg' }}
          >
            <circle cx={20} cy={20} r={16} fill={WHITE} />
            <path d="M5 18 Q10 17 12 20 M35 22 Q30 23 28 20" stroke="#e45a4f" strokeWidth={1.4} />
            <circle cx={20} cy={20} r={8} fill={GREEN} strokeWidth={2} />
            <circle cx={20} cy={20} r={3.5} fill={INK} />
          </Toy>
          <Toy
            id="h-candy"
            material="paper"
            size={0.2}
            viewBox="0 0 36 44"
            w={40}
            h={49}
            style={{ left: 30, top: 230, rotate: '-3deg' }}
          >
            <path d="M18 4 Q24 4 32 38 Q18 44 4 38 Q12 4 18 4 Z" fill={WHITE} />
            <path d="M8 26 Q18 30 28 26 L32 38 Q18 44 4 38 Z" fill={YELLOW} />
            <path d="M10 18 Q18 21 26 18 L28 26 Q18 30 8 26 Z" fill={ORANGE} />
          </Toy>
          <Toy
            id="h-cauldron"
            material="clink"
            altMaterial="splash"
            viewBox="0 0 70 60"
            w={77}
            h={66}
            style={{ left: 14, top: 440, rotate: '-4deg' }}
            alt={<Cauldron on />}
          >
            <Cauldron />
          </Toy>
          <Toy
            id="h-moon2"
            material="ghost"
            size={0.8}
            viewBox="0 0 80 80"
            w={64}
            h={64}
            style={{ left: 28, top: 690, rotate: '10deg' }}
          >
            <circle cx={40} cy={40} r={30} fill={PAPER} />
            <path d="M40 10 Q20 40 40 70" fill={GRAY} strokeWidth={2} />
            <circle cx={52} cy={30} r={4} fill={GRAY} strokeWidth={1.6} />
            <circle cx={56} cy={50} r={6} fill={GRAY} strokeWidth={1.6} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
