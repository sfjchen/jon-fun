'use client'

/*
 * Groundhog Day (Feb 2): a groundhog face on the logo, a sun, cloud, clock and calendar page hanging from the top,
 * and burrows, a sun, a cloud and a carrot in the margins. Brushing a burrow pops the groundhog up beside his
 * shadow, then the burrows reset once all 3 are up.
 */

import { BROWN, GREEN, HAT, INK, ORANGE, Ornament, PAPER, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const FUR = '#b98a5a'
const DIRT = '#9a6b3f'

/** Draws the burrow mound in the 110 by 70 box; `up` adds the groundhog popped out beside his shadow. */
function Burrow({ up = false }: { up?: boolean }) {
  return (
    <>
      {up && <path d="M78 68 Q84 50 96 52 Q108 56 108 66 Q96 70 80 69 Z" fill="#c9bfae" stroke="none" />}
      <path d="M4 68 Q8 34 42 32 Q76 34 80 68 Z" fill={DIRT} />
      <path d="M10 68 Q9 60 5 56 M74 68 Q75 60 79 56" stroke={GREEN} strokeWidth={2.4} />
      <ellipse cx={42} cy={42} rx={16} ry={5} fill="#3a2614" strokeWidth={2} />
      {up && (
        <>
          <circle cx={32} cy={14} r={4} fill={FUR} />
          <circle cx={52} cy={14} r={4} fill={FUR} />
          <path d="M28 43 Q25 11 42 10 Q59 11 56 43 Z" fill={FUR} />
          <ellipse cx={42} cy={27} rx={8} ry={5.5} fill="#e9c38a" strokeWidth={1.8} />
          <ellipse cx={42} cy={24.5} rx={2.8} ry={2} fill={INK} stroke="none" />
          <rect x={40.4} y={30} width={3.2} height={3.6} fill={WHITE} strokeWidth={1.3} />
          <circle cx={36} cy={20} r={1.9} fill={INK} stroke="none" />
          <circle cx={48} cy={20} r={1.9} fill={INK} stroke="none" />
          <ellipse cx={32} cy={43} rx={6} ry={3.4} fill={FUR} strokeWidth={2} />
          <ellipse cx={52} cy={43} rx={6} ry={3.4} fill={FUR} strokeWidth={2} />
        </>
      )}
    </>
  )
}

/** Draws the sun in the 60 by 60 box. */
function Sun() {
  return (
    <>
      <circle cx={30} cy={30} r={13} fill={YELLOW} />
      <path
        d="M30 4 V10 M30 50 V56 M4 30 H10 M50 30 H56 M12 12 L16 16 M44 44 L48 48 M48 12 L44 16 M16 44 L12 48"
        stroke={ORANGE}
        strokeWidth={3}
      />
      <path d="M24 31 Q30 37 36 31" strokeWidth={1.8} />
    </>
  )
}

/** Draws a cloud in the 70 by 40 box. */
function Cloud() {
  return (
    <path
      d="M10 34 Q2 34 4 26 Q6 20 14 22 Q16 10 28 12 Q36 2 48 10 Q58 8 60 18 Q68 22 64 30 Q62 34 56 34 Z"
      fill={WHITE}
    />
  )
}

/** Draws the logo hat: the groundhog's face. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 70 44"
      style={{ ...HAT, left: '0.3em', top: '-0.2em', width: '1em', rotate: '0deg' }}
      aria-hidden
      {...pen}
    >
      <circle cx={19} cy={10} r={4} fill={FUR} />
      <circle cx={51} cy={10} r={4} fill={FUR} />
      <ellipse cx={35} cy={24} rx={19} ry={18} fill={FUR} />
      <ellipse cx={35} cy={30} rx={9} ry={6.5} fill="#e9c38a" strokeWidth={1.8} />
      <ellipse cx={35} cy={27} rx={3.4} ry={2.4} fill={INK} stroke="none" />
      <rect x={33} y={32} width={4} height={4} fill={WHITE} strokeWidth={1.4} />
      <circle cx={26} cy={21} r={2.2} fill={INK} stroke="none" />
      <circle cx={44} cy={21} r={2.2} fill={INK} stroke="none" />
      <ellipse cx={18} cy={40} rx={7} ry={4.5} fill={FUR} />
      <ellipse cx={52} cy={40} rx={7} ry={4.5} fill={FUR} />
    </svg>
  )
}

/** Draws the hanging sun, cloud, clock and calendar page and the margin toys, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="groundhog">
        <Ornament
          id="g-sun"
          len={56}
          w={60}
          h={60}
          material="windchime"
          size={0.5}
          style={{ left: 8, top: -120 }}
          className={wide}
        >
          <Sun />
        </Ornament>
        <Ornament
          id="g-cloud"
          len={30}
          w={70}
          h={40}
          material="whoosh"
          size={0.4}
          style={{ left: 76, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <Cloud />
        </Ornament>
        <Ornament
          id="g-clock"
          len={90}
          w={46}
          h={46}
          material="tick"
          size={0.5}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <circle cx={23} cy={23} r={19} fill={PAPER} />
          <path d="M23 11 V23 L31 28" />
        </Ornament>
        <Ornament
          id="g-cal"
          len={44}
          w={44}
          h={50}
          material="paper"
          size={0.4}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <rect x={4} y={6} width={36} height={40} rx={3} fill={PAPER} />
          <path d="M4 18 H40" />
          <path d="M14 3 V9 M30 3 V9" />
          <path d="M18 28 Q22 24 26 28 Q26 32 18 38 H27" strokeWidth={2} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="g-h1"
            material="pop"
            altMaterial="squeak"
            viewBox="0 0 110 70"
            w={90}
            h={57}
            style={{ right: 8, top: 170 }}
            alt={<Burrow up />}
          >
            <Burrow />
          </Toy>
          <Toy
            id="g-h2"
            material="pop"
            altMaterial="squeak"
            viewBox="0 0 110 70"
            w={90}
            h={57}
            style={{ left: 8, top: 330 }}
            alt={<Burrow up />}
          >
            <Burrow />
          </Toy>
          <Toy
            id="g-h3"
            material="pop"
            altMaterial="squeak"
            viewBox="0 0 110 70"
            w={90}
            h={57}
            style={{ right: 8, top: 480 }}
            alt={<Burrow up />}
          >
            <Burrow />
          </Toy>
          <Toy
            id="g-sun2"
            material="sparkle"
            viewBox="0 0 60 60"
            w={72}
            h={72}
            style={{ left: 20, top: 470, rotate: '-7deg' }}
          >
            <Sun />
          </Toy>
          <Toy id="g-cloud2" material="whoosh" viewBox="0 0 70 40" w={64} h={37} style={{ right: 24, top: 335 }}>
            <Cloud />
          </Toy>
          <Toy
            id="g-carrot"
            material="leaf"
            viewBox="0 0 50 60"
            w={44}
            h={52}
            style={{ left: 40, top: 190, rotate: '20deg' }}
          >
            <path d="M25 8 Q18 0 14 4 M25 8 Q26 0 32 2 M25 8 Q34 4 38 10" stroke={GREEN} strokeWidth={3} />
            <path d="M12 14 Q25 8 38 14 Q32 40 25 58 Q18 40 12 14 Z" fill={ORANGE} />
            <path d="M18 22 H24 M27 32 H33 M21 40 H26" stroke={BROWN} strokeWidth={1.8} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
