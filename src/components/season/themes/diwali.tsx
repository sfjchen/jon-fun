'use client'

/*
 * Diwali (Oct/Nov): a lit diya hat on the logo, festival lanterns, a bell and a star swaying from the top, and
 * rangoli, diyas, an anar flowerpot, a laddu and a sparkler in the margins. Unlit diyas catch their flame and the
 * flowerpot sprays sparks when brushed, then everything resets once all have lit.
 */

import { BLUE, GREEN, HAT, ORANGE, Ornament, PAPER, PINK, PURPLE, RED, Toy, ToyBox, YELLOW, pen } from '../hang'

const CLAY = '#c8643c'
const DARK_CLAY = '#8a4a2c'
const AMBER = '#f0a35e'
const STAR = 'M12 2 L14.6 8.4 L21.5 8.9 L16.3 13.4 L17.9 20.1 L12 16.5 L6.1 20.1 L7.7 13.4 L2.5 8.9 L9.4 8.4 Z'

/** Draws a clay diya in the 50 by 50 box, with its flame and glow when `lit`. */
function Diya({ lit }: { lit?: boolean }) {
  return (
    <>
      {lit && <circle cx={25} cy={20} r={19} fill={YELLOW} stroke="none" opacity={0.35} />}
      <g transform="translate(0 16)">
        <path d="M3 12 Q8 30 25 30 Q42 30 47 12 Q25 20 3 12 Z" fill={CLAY} />
        <ellipse cx={25} cy={12} rx={22} ry={6} fill={DARK_CLAY} />
        <path d="M25 12 V8" strokeWidth={2} />
        <g fill={YELLOW} stroke="none">
          <circle cx={14} cy={22} r={1.6} />
          <circle cx={25} cy={25} r={1.6} />
          <circle cx={36} cy={22} r={1.6} />
        </g>
      </g>
      {lit && (
        <>
          <path d="M25 2 Q35 14 25 24 Q15 14 25 2 Z" fill={AMBER} strokeWidth={2} />
          <path d="M25 12 Q29 18 25 23 Q21 18 25 12 Z" fill={YELLOW} stroke="none" />
        </>
      )}
    </>
  )
}

/** Draws an anar flowerpot in the 40 by 56 box, spraying colored sparks when `on`. */
function Anar({ on }: { on?: boolean }) {
  return (
    <>
      {on && (
        <>
          <path d="M17 18 L12 8 M23 18 L28 8 M20 18 V6" strokeWidth={2} />
          <circle cx={20} cy={3} r={3} fill={BLUE} strokeWidth={1.8} />
          <circle cx={11} cy={6} r={2.6} fill={PINK} strokeWidth={1.8} />
          <circle cx={29} cy={6} r={2.6} fill={YELLOW} strokeWidth={1.8} />
          <circle cx={5} cy={14} r={2.2} fill={GREEN} strokeWidth={1.8} />
          <circle cx={35} cy={14} r={2.2} fill={PURPLE} strokeWidth={1.8} />
        </>
      )}
      <path d="M12 26 H28 L34 54 H6 Z" fill={RED} />
      <path d="M9 38 H31" strokeWidth={1.8} />
      <rect x={9} y={20} width={22} height={7} rx={2} fill={AMBER} />
    </>
  )
}

/** Draws the logo hat: a lit diya. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 50 50"
      style={{ ...HAT, left: '0.05em', top: '-0.3em', width: '0.55em', rotate: '0deg' }}
      aria-hidden
      {...pen}
    >
      <Diya lit />
    </svg>
  )
}

/** Draws the hanging lanterns, bell and star and the margin diyas, rangoli and fireworks, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="diwali">
        <Ornament
          id="d-lan"
          len={70}
          w={44}
          h={64}
          material="paper"
          size={0.6}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <rect x={14} y={2} width={16} height={6} rx={2} fill={YELLOW} />
          <path d="M12 8 H32 L40 34 L32 54 H12 L4 34 Z" fill={RED} />
          <path d="M22 8 V54 M13 8 L8 34 L13 54" strokeWidth={1.8} />
          <path d="M22 54 V60" />
          <circle cx={22} cy={61} r={2.5} fill={YELLOW} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="d-bell"
          len={34}
          w={30}
          h={36}
          material="jingle"
          size={0.2}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <path d="M15 4 Q4 6 4 22 L2 28 H28 L26 22 Q26 6 15 4 Z" fill={YELLOW} />
          <circle cx={15} cy={31} r={3.5} fill={AMBER} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="d-ball"
          len={56}
          w={40}
          h={52}
          material="windchime"
          size={0.5}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <ellipse cx={20} cy={25} rx={18} ry={20} fill={AMBER} />
          <path d="M12 9 Q4 25 12 41 M28 9 Q36 25 28 41 M20 5 V45" strokeWidth={1.8} />
          <rect x={13} y={2} width={14} height={5} rx={2} fill={YELLOW} />
          <rect x={14} y={43} width={12} height={4} rx={2} fill={YELLOW} />
          <path d="M20 47 V52" />
        </Ornament>
        <Ornament
          id="d-star"
          len={96}
          w={36}
          h={36}
          material="star"
          size={0.3}
          style={{ right: 6, top: -120 }}
          className={wide}
          delay={0.7}
        >
          <path d={STAR} transform="scale(1.5)" fill={YELLOW} strokeWidth={1.7} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="d-rangoli"
            material="sparkle"
            size={0.7}
            viewBox="0 0 80 80"
            w={68}
            h={68}
            style={{ left: 22, top: 306, rotate: '6deg' }}
          >
            <circle cx={40} cy={40} r={36} fill={PAPER} />
            {[...Array(16).keys()].map((i) => (
              <path
                key={i}
                d="M40 8 L45 18 H35 Z"
                fill={[RED, AMBER, YELLOW, PURPLE][i % 4]}
                strokeWidth={1.8}
                transform={`rotate(${i * 22.5} 40 40)`}
              />
            ))}
            <circle cx={40} cy={40} r={25} strokeWidth={2} />
            {[...Array(8).keys()].map((i) => (
              <ellipse
                key={i}
                cx={40}
                cy={22}
                rx={6}
                ry={11}
                fill={[PINK, BLUE, PINK, GREEN][i % 4]}
                strokeWidth={2}
                transform={`rotate(${i * 45} 40 40)`}
              />
            ))}
            <circle cx={40} cy={40} r={8} fill={RED} />
            <circle cx={40} cy={40} r={3.5} fill={YELLOW} strokeWidth={1.6} />
          </Toy>
          <Toy
            id="d-diya1"
            material="clink"
            altMaterial="whoosh"
            viewBox="0 0 50 50"
            w={50}
            h={50}
            style={{ right: 24, top: 333, rotate: '-7deg' }}
            alt={<Diya lit />}
          >
            <Diya />
          </Toy>
          <Toy
            id="d-diya2"
            material="clink"
            altMaterial="whoosh"
            viewBox="0 0 50 50"
            w={50}
            h={50}
            style={{ left: 20, top: 521, rotate: '5deg' }}
            alt={<Diya lit />}
          >
            <Diya />
          </Toy>
          <Toy
            id="d-anar"
            material="thud"
            altMaterial="sparkle"
            viewBox="0 0 40 56"
            w={44}
            h={62}
            style={{ right: 30, top: 520, rotate: '4deg' }}
            alt={<Anar on />}
          >
            <Anar />
          </Toy>
          <Toy
            id="d-laddu"
            material="pop"
            size={0.3}
            viewBox="0 0 40 40"
            w={40}
            h={40}
            style={{ left: 34, top: 690, rotate: '-6deg' }}
          >
            <circle cx={20} cy={21} r={16} fill={AMBER} />
            <path d="M15 9 Q20 5 25 9 Q20 11 15 9 Z" fill={GREEN} strokeWidth={1.8} />
            <g fill={YELLOW} stroke="none">
              <circle cx={13} cy={20} r={1.8} />
              <circle cx={22} cy={17} r={1.8} />
              <circle cx={26} cy={26} r={1.8} />
              <circle cx={16} cy={28} r={1.8} />
            </g>
          </Toy>
          <Toy
            id="d-spark"
            material="sparkle"
            size={0.2}
            viewBox="0 0 36 70"
            w={30}
            h={58}
            style={{ right: 34, top: 660, rotate: '12deg' }}
          >
            <path d="M6 66 L20 22" />
            <circle cx={22} cy={16} r={5} fill={YELLOW} />
            <circle cx={10} cy={12} r={2.5} fill={PINK} strokeWidth={1.8} />
            <circle cx={32} cy={10} r={2.5} fill={ORANGE} strokeWidth={1.8} />
            <circle cx={26} cy={3} r={2} fill={BLUE} strokeWidth={1.6} />
            <circle cx={11} cy={25} r={2} fill={GREEN} strokeWidth={1.6} />
            <circle cx={33} cy={24} r={2} fill={PURPLE} strokeWidth={1.6} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
