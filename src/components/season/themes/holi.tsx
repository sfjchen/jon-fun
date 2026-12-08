'use client'

/*
 * Holi (Mar, the full moon of Phalguna): a cloud of colored powder on the logo, water balloons, a marigold and a kite
 * hanging from the top, and festival doodles in the margins - bowls of colored powder that burst into splats when
 * brushed, and a pichkari (water gun) that squirts, then reset once every one has swapped - plus a dhol and a gujiya.
 */

import {
  BLUE,
  BROWN,
  DARK_GREEN,
  GRAY,
  HAT,
  ORANGE,
  Ornament,
  PAPER,
  PINK,
  PURPLE,
  RED,
  Toy,
  ToyBox,
  YELLOW,
  pen,
} from '../hang'

/** Draws a powder splat filled with `fill` in the 70 by 60 box. */
function Splat({ fill }: { fill: string }) {
  return (
    <g fill={fill} stroke="none" opacity={0.92}>
      <path d="M59 34 Q60 40 56 41 Q51 42 48 45 Q46 48 43 47 Q40 46 35 47 Q30 48 25 48 Q20 49 19 46 Q18 43 16 41 Q13 38 15 33 Q16 28 15 27 Q14 26 15 19 Q16 13 19 14 Q23 15 26 14 Q29 14 34 13 Q38 12 41 13 Q44 14 50 14 Q56 13 54 18 Q52 24 55 26 Q58 28 59 34 Z" />
      <circle cx={51} cy={8} r={2.3} />
      <circle cx={15} cy={10} r={1.7} />
      <circle cx={66} cy={29} r={2.8} />
      <circle cx={57} cy={48} r={1.9} />
      <circle cx={29} cy={4} r={2.5} />
    </g>
  )
}

/** Draws a dish of powder in color `fill`: a mound in a brass dish in the 70 by 60 box. */
function Bowl({ fill }: { fill: string }) {
  return (
    <>
      <path d="M14 38 Q20 14 35 14 Q50 14 56 38 Z" fill={fill} />
      <path d="M6 38 H64 Q62 56 35 56 Q8 56 6 38 Z" fill={YELLOW} />
    </>
  )
}

/** Draws a water balloon filled with `fill` and tied off, in the 34 by 46 box. */
function Balloon({ fill }: { fill: string }) {
  return (
    <>
      <path d="M17 2 Q2 2 2 20 Q2 38 17 40 Q32 38 32 20 Q32 2 17 2 Z" fill={fill} />
      <path d="M14 40 L17 45 L20 40 Z" fill={fill} strokeWidth={1.8} />
      <path d="M9 14 Q9 8 14 7" strokeWidth={1.6} />
    </>
  )
}

/** Draws the logo hat: a cloud of colored powder puffs. */
export function Hat() {
  const p = [
    [RED, 14, 32, 12],
    [YELLOW, 34, 24, 15],
    [BLUE, 58, 30, 13],
    [DARK_GREEN, 80, 22, 14],
    [PURPLE, 102, 32, 12],
    [ORANGE, 46, 38, 9],
    [PINK, 90, 40, 8],
  ] as const
  return (
    <svg
      viewBox="0 0 120 50"
      style={{ ...HAT, left: '-0.05em', top: '-0.3em', width: '2.1em', rotate: '0deg' }}
      aria-hidden
      {...pen}
    >
      <g stroke="none" opacity={0.85}>
        {p.map(([c, x, y, r]) => (
          <circle key={x} cx={x} cy={y} r={r} fill={c} />
        ))}
      </g>
    </svg>
  )
}

/** Draws the hanging balloons, marigold and kite and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="holi">
        <Ornament
          id="ho-b1"
          len={56}
          w={34}
          h={46}
          material="pop"
          size={0.4}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Balloon fill={PINK} />
        </Ornament>
        <Ornament
          id="ho-mari"
          len={96}
          w={44}
          h={44}
          material="leaf"
          size={0.3}
          style={{ left: 60, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <g fill={ORANGE} strokeWidth={2}>
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <circle
                key={a}
                cx={22 + 13 * Math.cos((a * Math.PI) / 180)}
                cy={22 + 13 * Math.sin((a * Math.PI) / 180)}
                r={7}
              />
            ))}
          </g>
          <circle cx={22} cy={22} r={9} fill={YELLOW} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="ho-kite"
          len={36}
          w={44}
          h={70}
          material="paper"
          size={0.5}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <path d="M22 2 L2 24 L22 50 Z" fill={PINK} />
          <path d="M22 2 L42 24 L22 50 Z" fill={YELLOW} />
          <path d="M22 50 Q14 56 22 60 Q30 64 22 68" strokeWidth={2} />
        </Ornament>
        <Ornament
          id="ho-b2"
          len={84}
          w={34}
          h={46}
          material="pop"
          size={0.6}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <Balloon fill={BLUE} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="ho-gun"
            material="splash"
            viewBox="0 0 100 30"
            w={72}
            h={22}
            style={{ left: 22, top: 200, rotate: '-10deg' }}
            alt={
              <>
                <path d="M3 8 V22 M3 15 H14" strokeWidth={3.5} />
                <rect x={14} y={8} width={44} height={14} rx={4} fill={BLUE} />
                <path d="M24 8 V22 M34 8 V22" strokeWidth={1.8} />
                <path d="M58 11 H68 L72 15 L68 19 H58 Z" fill={GRAY} />
                <g fill={PINK} strokeWidth={1.6}>
                  <circle cx={78} cy={9} r={2.5} />
                  <circle cx={85} cy={15} r={3} />
                  <circle cx={80} cy={22} r={2.5} />
                  <circle cx={93} cy={11} r={2.5} />
                  <circle cx={96} cy={21} r={2} />
                </g>
              </>
            }
          >
            <path d="M3 8 V22 M3 15 H14" strokeWidth={3.5} />
            <rect x={14} y={8} width={44} height={14} rx={4} fill={BLUE} />
            <path d="M24 8 V22 M34 8 V22" strokeWidth={1.8} />
            <path d="M58 11 H68 L72 15 L68 19 H58 Z" fill={GRAY} />
          </Toy>
          <Toy
            id="ho-yel"
            material="splash"
            viewBox="0 0 70 60"
            w={75}
            h={64}
            style={{ right: 20, top: 190, rotate: '-8deg' }}
            alt={<Splat fill={YELLOW} />}
          >
            <Bowl fill={YELLOW} />
          </Toy>
          <Toy
            id="ho-guj"
            material="pop"
            viewBox="0 0 60 40"
            w={60}
            h={40}
            style={{ left: 30, top: 370, rotate: '-4deg' }}
          >
            <path d="M4 32 Q4 6 30 6 Q56 6 56 32 Z" fill={ORANGE} />
            <path d="M10 28 Q10 12 30 12 Q50 12 50 28" strokeWidth={1.6} strokeDasharray="2 4" />
          </Toy>
          <Toy
            id="ho-grn"
            material="splash"
            viewBox="0 0 70 60"
            w={61}
            h={52}
            style={{ right: 26, top: 540, rotate: '-8deg' }}
            alt={<Splat fill={DARK_GREEN} />}
          >
            <Bowl fill={DARK_GREEN} />
          </Toy>
          <Toy
            id="ho-red"
            material="splash"
            viewBox="0 0 70 60"
            w={70}
            h={60}
            style={{ right: 24, top: 370, rotate: '-2deg' }}
            alt={<Splat fill={RED} />}
          >
            <Bowl fill={RED} />
          </Toy>
          <Toy
            id="ho-dhol"
            material="drum"
            viewBox="0 0 70 50"
            w={70}
            h={50}
            style={{ left: 24, top: 510, rotate: '6deg' }}
          >
            <path d="M12 8 Q35 2 58 8 Q64 25 58 42 Q35 48 12 42 Q6 25 12 8 Z" fill={BROWN} />
            <path d="M20 6 L28 44 M32 5 L40 45 M44 6 L50 44" stroke={RED} strokeWidth={1.8} />
            <ellipse cx={12} cy={25} rx={5} ry={17} fill={PAPER} />
            <ellipse cx={58} cy={25} rx={5} ry={17} fill={PAPER} />
          </Toy>
          <Toy
            id="ho-bal"
            material="pop"
            viewBox="0 0 34 46"
            w={34}
            h={46}
            style={{ right: 44, top: 640, rotate: '8deg' }}
          >
            <Balloon fill={PURPLE} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
