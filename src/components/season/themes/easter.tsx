'use client'

/*
 * Easter (Easter Sunday): bunny ears on the logo, painted eggs, a tulip and a paper butterfly hanging from the top,
 * and margin eggs that crack into chicks when brushed, then re-egg once every chick has hatched, plus a bunny.
 */

import {
  BLUE,
  BROWN,
  DARK_GREEN,
  GREEN,
  HAT,
  INK,
  Ornament,
  PINK,
  PURPLE,
  RED,
  Toy,
  ToyBox,
  WHITE,
  YELLOW,
  pen,
} from '../hang'

const EGG = 'M18 3 Q32 3 33 28 Q33 43 18 43 Q3 43 3 28 Q4 3 18 3 Z'

/** Draws a painted egg in a 36 by 46 box: pink zigzags (z), blue dots (d) or yellow stripes (s). */
function Egg({ kind }: { kind: 'z' | 'd' | 's' }) {
  const dots = [12, 20, 24, 18, 18, 28, 10, 34, 26, 34, 18, 12]
  return (
    <>
      <path d={EGG} fill={kind === 'z' ? PINK : kind === 'd' ? BLUE : YELLOW} />
      {kind === 'z' && (
        <>
          <path d="M4 28 L9 22 L14 28 L19 22 L24 28 L29 22 L33 27" stroke={WHITE} strokeWidth={3} />
          <path d="M5 36 L10 32 L15 37 L21 32 L27 37 L32 33" stroke={PURPLE} strokeWidth={2.4} />
        </>
      )}
      {kind === 'd' &&
        [0, 2, 4, 6, 8, 10].map((i) => (
          <circle key={i} cx={dots[i]} cy={dots[i + 1]} r={2.6} fill={YELLOW} strokeWidth={1.4} />
        ))}
      {kind === 's' && (
        <>
          <path d="M4 18 Q18 24 32 18" stroke={RED} strokeWidth={4} />
          <path d="M3 28 Q18 34 33 28" stroke={BLUE} strokeWidth={4} />
          <path d="M5 37 Q18 42 31 37" stroke={GREEN} strokeWidth={4} />
        </>
      )}
      <path d={EGG} />
    </>
  )
}

/** Draws a hatched chick in a shell collar, fitted into the 36 by 46 egg box. */
function Chick() {
  return (
    <g transform="translate(-1 6) scale(0.92)">
      <circle cx={20} cy={18} r={13} fill={YELLOW} />
      <path d="M17 5 Q16 1 13 1 M21 5 Q22 0 26 1" strokeWidth={2} />
      <circle cx={15} cy={15} r={1.9} fill={INK} stroke="none" />
      <circle cx={25} cy={15} r={1.9} fill={INK} stroke="none" />
      <path d="M17 19 L20 23 L23 19 Z" fill="#f0a35e" strokeWidth={1.8} />
      <path d="M6 20 Q3 26 9 26 M34 20 Q37 26 31 26" strokeWidth={2} />
      <path d="M4 27 L9 31 L14 26 L20 31 L26 26 L31 31 L36 27 Q36 38 20 38 Q4 38 4 27 Z" fill={WHITE} />
    </g>
  )
}

/** Draws the logo hat: 2 bunny ears over a pink band. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 70 38"
      style={{ ...HAT, left: '0.1em', top: '-0.3em', width: '1em', rotate: '0deg' }}
      aria-hidden
      {...pen}
    >
      <ellipse cx={22} cy={16} rx={6.5} ry={12} fill={WHITE} transform="rotate(-10 22 16)" />
      <ellipse cx={48} cy={16} rx={6.5} ry={12} fill={WHITE} transform="rotate(10 48 16)" />
      <ellipse cx={22} cy={17} rx={3} ry={7.5} fill={PINK} stroke="none" transform="rotate(-10 22 16)" />
      <ellipse cx={48} cy={17} rx={3} ry={7.5} fill={PINK} stroke="none" transform="rotate(10 48 16)" />
      <path d="M10 35 Q35 28 60 35" stroke={PINK} strokeWidth={4} />
    </svg>
  )
}

/** Draws the hanging eggs, tulip and butterfly and the margin eggs, basket, tulip and bunny, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="easter">
        <Ornament
          id="e-z"
          len={60}
          w={36}
          h={46}
          material="glass"
          size={0.4}
          style={{ left: 12, top: -120 }}
          className={wide}
        >
          <Egg kind="z" />
        </Ornament>
        <Ornament
          id="e-d"
          len={34}
          w={36}
          h={46}
          material="glass"
          size={0.25}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.3}
        >
          <Egg kind="d" />
        </Ornament>
        <Ornament
          id="e-tulip"
          len={48}
          w={40}
          h={80}
          material="leaf"
          size={0.6}
          style={{ right: 74, top: -120 }}
          className={wider}
          delay={2.1}
        >
          <path d="M20 78 V34" stroke={DARK_GREEN} />
          <path d="M20 56 Q8 46 6 54 Q12 62 20 58 Z" fill={GREEN} />
          <path d="M8 14 L14 22 L20 10 L26 22 L32 14 Q34 34 20 36 Q6 34 8 14 Z" fill={RED} />
        </Ornament>
        <Ornament
          id="e-bf"
          len={92}
          w={50}
          h={42}
          material="paper"
          size={0.45}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <path d="M25 18 Q10 0 3 8 Q0 22 25 20 Z M25 18 Q40 0 47 8 Q50 22 25 20 Z" fill={PURPLE} />
          <path d="M25 21 Q12 38 6 30 Q8 22 25 21 Z M25 21 Q38 38 44 30 Q42 22 25 21 Z" fill={PINK} />
          <path d="M25 8 V34 M25 8 Q22 2 18 2 M25 8 Q28 2 32 2" strokeWidth={2} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="e-egg1"
            material="glass"
            altMaterial="chirp"
            viewBox="0 0 36 46"
            w={36}
            h={47}
            style={{ left: 48, top: 90, rotate: '-6deg' }}
            alt={<Chick />}
          >
            <Egg kind="s" />
          </Toy>
          <Toy
            id="e-egg2"
            material="glass"
            altMaterial="chirp"
            viewBox="0 0 36 46"
            w={40}
            h={51}
            style={{ right: 34, top: 330, rotate: '-7deg' }}
            alt={<Chick />}
          >
            <Egg kind="s" />
          </Toy>
          <Toy
            id="e-egg3"
            material="glass"
            altMaterial="chirp"
            viewBox="0 0 36 46"
            w={37}
            h={48}
            style={{ left: 46, top: 560, rotate: '-3deg' }}
            alt={<Chick />}
          >
            <Egg kind="z" />
          </Toy>
          <Toy
            id="e-egg4"
            material="clink"
            viewBox="0 0 36 46"
            w={39}
            h={50}
            style={{ left: 24, top: 400, rotate: '-2deg' }}
          >
            <Egg kind="d" />
          </Toy>
          <Toy
            id="e-basket"
            material="wood"
            viewBox="0 0 60 50"
            w={60}
            h={50}
            style={{ left: 30, top: 235, rotate: '10deg' }}
          >
            <path d="M10 26 Q30 -6 50 26" stroke={BROWN} strokeWidth={3.5} />
            <ellipse cx={19} cy={23} rx={6} ry={8} fill={PINK} strokeWidth={2} />
            <ellipse cx={31} cy={21} rx={6} ry={8} fill={YELLOW} strokeWidth={2} />
            <ellipse cx={42} cy={23} rx={6} ry={8} fill={BLUE} strokeWidth={2} />
            <path
              d="M6 28 L10 22 L15 28 L20 22 L26 28 L32 22 L38 28 L44 22 L50 28 L54 24"
              fill={GREEN}
              strokeWidth={2}
            />
            <path d="M6 28 H54 L48 46 Q30 50 12 46 Z" fill="#d9a96a" />
            <path d="M10 36 H51 M14 42 H47 M20 28 L22 47 M30 28 V49 M40 28 L38 48" strokeWidth={1.5} />
          </Toy>
          <Toy
            id="e-tulip"
            material="leaf"
            viewBox="0 0 40 80"
            w={39}
            h={79}
            style={{ right: 26, top: 180, rotate: '7deg' }}
          >
            <path d="M20 78 V34" stroke={DARK_GREEN} />
            <path d="M20 56 Q8 46 6 54 Q12 62 20 58 Z" fill={GREEN} />
            <path d="M8 14 L14 22 L20 10 L26 22 L32 14 Q34 34 20 36 Q6 34 8 14 Z" fill={RED} />
          </Toy>
          <Toy
            id="e-bunny"
            material="boing"
            viewBox="0 0 60 70"
            w={58}
            h={68}
            style={{ right: 30, top: 500, rotate: '1deg' }}
          >
            <ellipse cx={21} cy={14} rx={5.5} ry={13} fill={WHITE} transform="rotate(-8 21 14)" />
            <ellipse cx={39} cy={14} rx={5.5} ry={13} fill={WHITE} transform="rotate(8 39 14)" />
            <ellipse cx={21} cy={15} rx={2.4} ry={8} fill={PINK} stroke="none" transform="rotate(-8 21 14)" />
            <ellipse cx={39} cy={15} rx={2.4} ry={8} fill={PINK} stroke="none" transform="rotate(8 39 14)" />
            <ellipse cx={30} cy={54} rx={17} ry={14} fill={WHITE} />
            <circle cx={30} cy={34} r={13} fill={WHITE} />
            <circle cx={25} cy={32} r={1.9} fill={INK} stroke="none" />
            <circle cx={35} cy={32} r={1.9} fill={INK} stroke="none" />
            <path d="M28 37 L30 39 L32 37 Z" fill={PINK} strokeWidth={1.6} />
            <path d="M30 39 V42 M26 43 Q30 45 34 43" strokeWidth={1.5} />
            <path d="M20 38 L12 37 M20 40 L12 42 M40 38 L48 37 M40 40 L48 42" strokeWidth={1.2} />
            <ellipse cx={19} cy={66} rx={8} ry={4} fill={WHITE} />
            <ellipse cx={41} cy={66} rx={8} ry={4} fill={WHITE} />
            <circle cx={48} cy={58} r={5} fill={WHITE} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
