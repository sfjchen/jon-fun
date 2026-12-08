'use client'

/*
 * St. Patrick's Day (Mar 17): a green top hat on the logo, a coin, shamrock, rainbow and leprechaun hat hanging from
 * the top, and lucky doodles in the margins - grass that sprouts a shamrock, a pot of gold that overflows and a coin
 * that flips, all of which swap when brushed, then reset once every one has swapped.
 */

import { DARK_GREEN, GRAY, GREEN, HAT, INK, Ornament, RED, Toy, ToyBox, YELLOW, BLUE, pen } from '../hang'

/** Draws a shamrock (3 leaves, a stem and 2 grass blades) in the 70 by 64 box. */
function Clover({ fill = GREEN }: { fill?: string }) {
  return (
    <>
      <path d="M8 62 Q10 50 4 40 M62 62 Q62 52 66 46" stroke={DARK_GREEN} />
      <g fill={fill}>
        <path d="M35 30 Q22 18 26 10 Q32 6 35 14 Q38 6 44 10 Q48 18 35 30 Z" />
        <path d="M35 30 Q22 42 14 36 Q10 30 18 27 Q10 22 14 16 Q22 12 35 30 Z" />
        <path d="M35 30 Q48 42 56 36 Q60 30 52 27 Q60 22 56 16 Q48 12 35 30 Z" />
      </g>
      <path d="M35 30 Q38 46 30 60" />
    </>
  )
}

/** Draws a pot of gold with a heap of `n` coins in the 74 by 64 box. */
function Pot({ n }: { n: number }) {
  const coins = [
    [24, 18],
    [40, 14],
    [52, 20],
    [32, 6],
    [46, 4],
  ]
  return (
    <>
      {coins.slice(0, n).map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r={8} fill={YELLOW} />
      ))}
      <path d="M8 26 H66 Q70 30 64 34 Q66 58 37 60 Q8 58 10 34 Q4 30 8 26 Z" fill={INK} />
    </>
  )
}

/** Draws a coin with an optional shamrock face in the 30 by 30 box. */
function Coin({ face }: { face?: boolean }) {
  return (
    <>
      <circle cx={15} cy={15} r={12} fill={YELLOW} />
      {face ? (
        <>
          <circle cx={11} cy={12} r={3} fill={GREEN} strokeWidth={1.6} />
          <circle cx={19} cy={12} r={3} fill={GREEN} strokeWidth={1.6} />
          <circle cx={15} cy={17} r={3} fill={GREEN} strokeWidth={1.6} />
          <path d="M15 20 V25" strokeWidth={1.6} />
        </>
      ) : (
        <path d="M15 8 V22" strokeWidth={1.6} />
      )}
    </>
  )
}

/** Draws a tuft of grass in the bottom of the 70 by 64 box. */
function Grass() {
  return (
    <path
      d="M8 62 Q10 48 4 36 M18 62 Q18 42 24 32 M30 62 Q28 48 34 38 M42 62 Q44 44 38 34 M54 62 Q54 50 60 40 M64 62 Q62 52 68 46"
      stroke={DARK_GREEN}
      strokeWidth={2.6}
    />
  )
}

/** Draws the logo hat: a green top hat with a gold buckle. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 60 52"
      style={{ ...HAT, left: '-0.15em', top: '-0.22em', width: '0.95em', rotate: '-14deg' }}
      aria-hidden
      {...pen}
    >
      <rect x={16} y={6} width={28} height={30} rx={2} fill={GREEN} />
      <path d="M4 40 Q30 32 56 40 Q56 48 30 46 Q4 48 4 40 Z" fill={GREEN} />
      <rect x={16} y={26} width={28} height={7} fill={INK} />
      <rect x={26} y={25} width={8} height={9} fill={YELLOW} strokeWidth={1.6} />
    </svg>
  )
}

/** Draws the hanging coin, shamrock, rainbow and hat and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="stPatricks">
        <Ornament
          id="sp-coin"
          len={50}
          w={30}
          h={30}
          material="coin"
          size={0.3}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Coin />
        </Ornament>
        <Ornament
          id="sp-clover"
          len={90}
          w={70}
          h={64}
          material="leaf"
          size={0.6}
          style={{ left: 50, top: -120 }}
          className={wide}
          delay={1.3}
        >
          <Clover />
        </Ornament>
        <Ornament
          id="sp-rainbow"
          len={36}
          w={90}
          h={48}
          material="windchime"
          size={0.5}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <g transform="scale(0.6)">
            <path d="M10 76 Q10 10 75 10 Q140 10 140 76" stroke={RED} strokeWidth={7} />
            <path d="M22 76 Q22 22 75 22 Q128 22 128 76" stroke={YELLOW} strokeWidth={7} />
            <path d="M34 76 Q34 34 75 34 Q116 34 116 76" stroke={GREEN} strokeWidth={7} />
            <path d="M46 76 Q46 46 75 46 Q104 46 104 76" stroke={BLUE} strokeWidth={7} />
          </g>
        </Ornament>
        <Ornament
          id="sp-hat"
          len={80}
          w={54}
          h={44}
          material="thud"
          size={0.5}
          style={{ right: 6, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <path d="M14 6 H40 L42 30 H12 Z" fill={GREEN} />
          <path d="M2 36 Q27 26 52 36 Q52 42 27 40 Q2 42 2 36 Z" fill={GREEN} />
          <path d="M12 26 H42" strokeWidth={5} />
          <rect x={22} y={22} width={10} height={9} fill={YELLOW} strokeWidth={1.6} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="sp-g1"
            material="leaf"
            altMaterial="chirp"
            viewBox="0 0 70 64"
            w={69}
            h={63}
            style={{ right: 20, top: 190, rotate: '-3deg' }}
            alt={<Clover />}
          >
            <Grass />
          </Toy>
          <Toy
            id="sp-g2"
            material="leaf"
            altMaterial="chirp"
            viewBox="0 0 70 64"
            w={70}
            h={64}
            style={{ left: 20, top: 210, rotate: '-6deg' }}
            alt={<Clover />}
          >
            <Grass />
          </Toy>
          <Toy
            id="sp-pot"
            material="coin"
            altMaterial="sparkle"
            viewBox="0 0 74 64"
            w={71}
            h={62}
            style={{ right: 24, top: 330, rotate: '-10deg' }}
            alt={<Pot n={5} />}
          >
            <Pot n={3} />
          </Toy>
          <Toy
            id="sp-harp"
            material="pluck"
            viewBox="0 0 50 62"
            w={50}
            h={62}
            style={{ left: 36, top: 380, rotate: '4deg' }}
          >
            <path d="M8 56 V10 Q8 4 16 4 Q44 6 44 20 Q44 30 30 36 L22 56 Z" fill={YELLOW} />
            <path d="M16 12 V50 M24 14 V46 M32 18 V42 M38 22 V38" strokeWidth={1.6} />
          </Toy>
          <Toy
            id="sp-shoe"
            material="clink"
            viewBox="0 0 64 54"
            w={56}
            h={47}
            style={{ left: 40, top: 530, rotate: '-8deg' }}
          >
            <path d="M8 4 H22 V28 Q22 34 32 34 Q42 34 42 28 V4 H56 V30 Q56 50 32 50 Q8 50 8 30 Z" fill={GRAY} />
            <circle cx={15} cy={12} r={1.5} />
            <circle cx={15} cy={24} r={1.5} />
            <circle cx={49} cy={12} r={1.5} />
            <circle cx={49} cy={24} r={1.5} />
          </Toy>
          <Toy
            id="sp-clover"
            material="leaf"
            viewBox="0 0 70 64"
            w={72}
            h={66}
            style={{ right: 24, top: 520, rotate: '7deg' }}
          >
            <Clover />
          </Toy>
          <Toy
            id="sp-flip"
            material="coin"
            altMaterial="sparkle"
            viewBox="0 0 30 30"
            w={40}
            h={40}
            style={{ right: 36, top: 660, rotate: '-2deg' }}
            alt={<Coin face />}
          >
            <Coin />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
