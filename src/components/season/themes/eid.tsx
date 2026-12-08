'use client'

/*
 * Eid al-Fitr (end of Ramadan): a crescent moon and star hat on the logo, lanterns, a crescent and a star hanging from
 * the top that swing and ring when brushed, and margin doodles - lanterns that light up, a gift that opens in a burst
 * of stars, a star garland, a moon and a plate of cookies. Once every swapper has changed, they all reset.
 */

import { BLUE, BROWN, GRAY, HAT, ORANGE, Ornament, PAPER, PINK, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const STAR = 'M12 2 L14.6 8.4 L21.5 8.9 L16.3 13.4 L17.9 20.1 L12 16.5 L6.1 20.1 L7.7 13.4 L2.5 8.9 L9.4 8.4 Z'
const CRIMSON = '#c04a40'
const GOLD = '#e8b92a'
const CREAM = '#fff8e0'

/** Draws a 5-point star centered at (x, y) in a box of side 24k. */
function Star({ x, y, k = 1, fill = YELLOW }: { x: number; y: number; k?: number; fill?: string }) {
  return (
    <path transform={`translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`} d={STAR} fill={fill} strokeWidth={1.8 / k} />
  )
}

/** Draws a crescent moon with a star in the 50 by 50 box, scaled by `k`. */
function Moon({ k = 1 }: { k?: number }) {
  return (
    <g transform={`scale(${k})`} strokeWidth={2.5 / k}>
      <path d="M23.4 8.1 A19 19 0 1 0 40 33 A15 15 0 1 1 23.4 8.1 Z" fill={YELLOW} />
      <Star x={38} y={11} k={0.8} />
    </g>
  )
}

/** Draws a fanous lantern in the 50 by 90 box, scaled by `k`: glowing with a yellow window when `on`. */
function Fanous({ on = true, k = 1 }: { on?: boolean; k?: number }) {
  return (
    <g transform={`scale(${k})`} strokeWidth={2.5 / k}>
      {on && <ellipse cx={25} cy={46} rx={24} ry={34} fill={YELLOW} stroke="none" opacity={0.35} />}
      <circle cx={25} cy={5} r={3.5} />
      <path d="M25 8 V12" />
      <path d="M15 24 Q25 8 35 24 Z" fill={CRIMSON} />
      <rect x={17} y={23} width={16} height={5} rx={2} fill={GOLD} />
      <path d="M10 30 H40 L43 56 H7 Z" fill={CREAM} />
      <path d="M15 54 V42 Q25 30 35 42 V54 Z" fill={on ? YELLOW : BLUE} strokeWidth={2 / k} />
      <path d="M28 38 A7 7 0 1 0 28 51 A5.2 5.2 0 1 1 28 38 Z" fill={WHITE} strokeWidth={1.3 / k} />
      <path d="M7 56 H43 L36 66 H14 Z" fill={CRIMSON} />
      <path d="M14 66 L25 80 L36 66" fill={GOLD} />
      <circle cx={25} cy={83} r={3.5} fill={GOLD} />
      <path d="M25 86 V89" strokeWidth={2 / k} />
    </g>
  )
}

/** Draws a gift in the 50 by 56 box: a ribboned box, or with `open` a lifted lid and stars bursting out. */
function Gift({ open = false }: { open?: boolean }) {
  return (
    <>
      <rect x={6} y={26} width={38} height={26} rx={2} fill={PINK} />
      <rect x={21} y={26} width={8} height={26} fill={YELLOW} />
      {open ? (
        <>
          <rect x={3} y={14} width={44} height={9} rx={2} fill={BLUE} transform="rotate(-14 25 18)" />
          <Star x={25} y={10} k={0.9} />
          <Star x={8} y={14} k={0.5} fill={ORANGE} />
          <Star x={43} y={18} k={0.5} fill={ORANGE} />
        </>
      ) : (
        <>
          <rect x={3} y={17} width={44} height={9} rx={2} fill={BLUE} />
          <path d="M25 17 Q12 2 12 11 Q14 17 25 17 Q38 17 38 11 Q38 2 25 17 Z" fill={YELLOW} strokeWidth={2} />
        </>
      )}
    </>
  )
}

/** Draws the logo hat: a crescent moon and star. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 50 50"
      style={{ ...HAT, left: '0.15em', top: '-0.2em', width: '0.55em', rotate: '-8deg' }}
      aria-hidden
      {...pen}
    >
      <Moon />
    </svg>
  )
}

/** Draws the hanging lanterns, crescent and star and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="eid">
        <Ornament
          id="ei-f1"
          len={56}
          w={36}
          h={65}
          material="windchime"
          size={0.6}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Fanous k={0.72} />
        </Ornament>
        <Ornament
          id="ei-moon"
          len={32}
          w={40}
          h={40}
          material="glass"
          size={0.3}
          style={{ left: 70, top: -120 }}
          className={wide}
          delay={1.3}
        >
          <Moon k={0.8} />
        </Ornament>
        <Ornament
          id="ei-star"
          len={88}
          w={30}
          h={30}
          material="star"
          size={0.2}
          style={{ right: 74, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <Star x={15} y={15} k={1.25} />
        </Ornament>
        <Ornament
          id="ei-f2"
          len={46}
          w={30}
          h={54}
          material="windchime"
          size={0.4}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <Fanous k={0.6} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="ei-fan1"
            material="windchime"
            altMaterial="sparkle"
            size={0.7}
            viewBox="0 0 50 90"
            w={51}
            h={92}
            style={{ left: 24, top: 230, rotate: '-7deg' }}
            alt={<Fanous />}
          >
            <Fanous on={false} />
          </Toy>
          <Toy
            id="ei-gift"
            material="paper"
            altMaterial="pop"
            size={0.4}
            viewBox="0 0 50 56"
            w={50}
            h={56}
            style={{ left: 28, top: 400, rotate: '4deg' }}
            alt={<Gift open />}
          >
            <Gift />
          </Toy>
          <Toy
            id="ei-garland"
            material="star"
            size={0.2}
            viewBox="0 0 140 50"
            w={88}
            h={32}
            style={{ left: 6, top: 560 }}
          >
            <path d="M2 6 Q70 30 138 6" strokeWidth={2} />
            {[18, 44, 70, 96, 122].map((x, i) => {
              const t = (x - 2) / 136
              const y = 6 + 48 * t * (1 - t)
              return (
                <g key={x}>
                  <path d={`M${x} ${y} V${y + 10}`} strokeWidth={1.8} />
                  <Star x={x} y={y + 20} fill={[YELLOW, PINK, BLUE, YELLOW, ORANGE][i]!} />
                </g>
              )
            })}
          </Toy>
          <Toy
            id="ei-moon2"
            material="star"
            size={0.3}
            viewBox="0 0 50 50"
            w={49}
            h={49}
            style={{ right: 24, top: 190, rotate: '-6deg' }}
          >
            <Moon />
          </Toy>
          <Toy
            id="ei-fan2"
            material="windchime"
            altMaterial="sparkle"
            size={0.5}
            viewBox="0 0 50 90"
            w={51}
            h={92}
            style={{ right: 28, top: 320, rotate: '6deg' }}
            alt={<Fanous />}
          >
            <Fanous on={false} />
          </Toy>
          <Toy
            id="ei-star2"
            material="star"
            size={0.2}
            viewBox="0 0 24 24"
            w={34}
            h={34}
            style={{ right: 38, top: 440 }}
          >
            <Star x={12} y={12} />
          </Toy>
          <Toy
            id="ei-plate"
            material="clink"
            size={0.4}
            viewBox="0 0 70 40"
            w={74}
            h={42}
            style={{ right: 14, top: 560 }}
          >
            <ellipse cx={35} cy={28} rx={32} ry={9} fill={GRAY} />
            {[
              [20, 22],
              [35, 16],
              [50, 22],
            ].map(([x, y]) => (
              <g key={x}>
                <circle cx={x} cy={y} r={9} fill={PAPER} />
                <circle cx={x} cy={y} r={1.5} fill={BROWN} strokeWidth={1} />
              </g>
            ))}
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
