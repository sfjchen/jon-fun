'use client'

/*
 * Thanksgiving (4th Thursday of November): a pilgrim hat on the logo, a leaf twig, acorn, pumpkin and red leaf hanging
 * from the top, and harvest doodles in the margins. The turkeys fan their tails and the pie loses a slice when brushed,
 * then everything resets once all three have swapped.
 */

import { BROWN, GREEN, HAT, INK, ORANGE, Ornament, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const TAIL = [-50, -25, 0, 25, 50]
const FAN = [-80, -55, -28, 0, 28, 55, 80]
const FAN_FILL = [RED, ORANGE, YELLOW, RED, YELLOW, ORANGE, RED]
const LEAF = 'M6 38 Q8 10 46 6 Q46 36 6 38 Z'

/** Draws a turkey in a 90 by 80 box: a small tail normally, or a wide multicolored fan when `fan` is set. */
function Turkey({ fan }: { fan?: boolean }) {
  return (
    <>
      {(fan ? FAN : TAIL).map((r, i) => (
        <ellipse
          key={r}
          cx={45}
          cy={fan ? 12 : 18}
          rx={fan ? 9 : 8}
          ry={fan ? 24 : 20}
          fill={fan ? FAN_FILL[i] : ORANGE}
          transform={`rotate(${r} 45 46)`}
        />
      ))}
      <ellipse cx={45} cy={54} rx={20} ry={18} fill={BROWN} />
      <circle cx={45} cy={30} r={10} fill={BROWN} />
      <circle cx={42} cy={28} r={1.8} fill={INK} />
      <circle cx={49} cy={28} r={1.8} fill={INK} />
      <path d="M44 32 L46 38 L48 32" fill={YELLOW} strokeWidth={1.6} />
      <path d="M49 34 Q52 40 49 44" stroke={RED} strokeWidth={2.6} />
      <path d="M38 72 V78 M52 72 V78" stroke={ORANGE} />
    </>
  )
}

/** Draws a pie in an 80 by 50 box, with a slice lifted out when `cut` is set. */
function Pie({ cut }: { cut?: boolean }) {
  return (
    <>
      <path d="M6 26 Q40 40 74 26 L70 40 Q40 52 10 40 Z" fill="#e9c38a" />
      <path d="M6 26 Q40 8 74 26 Q40 36 6 26 Z" fill={ORANGE} />
      {cut ? (
        <path d="M40 24 L22 14 Q40 8 58 14 Z" fill="#e9c38a" strokeWidth={1.6} />
      ) : (
        <path d="M34 18 Q40 10 48 18 Q40 22 34 18 Z" fill={WHITE} strokeWidth={1.6} />
      )}
      {cut && <path d="M30 6 Q26 0 30 -4 M42 6 Q38 0 42 -4" strokeWidth={1.6} />}
    </>
  )
}

/** Draws a fall leaf in a 54 by 44 box filled with `fill`. */
function Leaf({ fill }: { fill: string }) {
  return (
    <>
      <path d={LEAF} fill={fill} />
      <path d="M6 38 Q24 26 40 12" strokeWidth={1.5} />
    </>
  )
}

/** Draws an acorn in a 34 by 44 box. */
function Acorn() {
  return (
    <>
      <path d="M6 16 Q17 8 28 16 Q28 40 17 42 Q6 40 6 16 Z" fill={BROWN} />
      <path d="M4 16 Q17 4 30 16 Q17 22 4 16 Z" fill="#8a6a46" />
      <path d="M17 8 V2" />
    </>
  )
}

/** Draws a pumpkin in a 50 by 44 box. */
function Pumpkin() {
  return (
    <>
      <ellipse cx={25} cy={26} rx={22} ry={16} fill={ORANGE} />
      <path d="M25 10 Q14 26 25 42 M25 10 Q36 26 25 42" strokeWidth={1.8} />
      <path d="M25 10 Q24 4 28 2" stroke={INK} />
      <path d="M26 8 Q34 4 36 10 Q30 12 26 8 Z" fill={GREEN} strokeWidth={1.8} />
    </>
  )
}

/** Draws the logo hat: a black pilgrim hat with a buckle. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 64 56"
      style={{ ...HAT, left: '-0.3em', top: '-0.25em', width: '0.9em', rotate: '-14deg' }}
      aria-hidden
      {...pen}
    >
      <rect x={16} y={6} width={32} height={32} rx={2} fill={INK} />
      <path d="M4 42 Q32 34 60 42 Q60 50 32 48 Q4 50 4 42 Z" fill={INK} />
      <rect x={16} y={28} width={32} height={8} fill={BROWN} />
      <rect x={27} y={27} width={10} height={10} fill={YELLOW} strokeWidth={1.8} />
    </svg>
  )
}

/** Draws the hanging leaves, acorn, pumpkin and red leaf and the margin harvest doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="thanksgiving">
        <Ornament
          id="t-twig"
          len={40}
          w={54}
          h={72}
          material="leaf"
          size={0.5}
          style={{ left: 4, top: -120 }}
          className={wide}
        >
          <path d="M27 2 V68" stroke={BROWN} strokeWidth={3} />
          <path d="M27 20 Q10 18 6 30 Q20 34 27 24 Z" fill={ORANGE} strokeWidth={2} />
          <path d="M27 36 Q44 34 48 46 Q34 50 27 40 Z" fill={YELLOW} strokeWidth={2} />
          <path d="M27 52 Q12 52 8 62 Q22 66 27 56 Z" fill={RED} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="t-acorn"
          len={90}
          w={34}
          h={44}
          material="wood"
          size={0.2}
          style={{ left: 60, top: -120 }}
          className={wide}
          delay={1.6}
        >
          <Acorn />
        </Ornament>
        <Ornament
          id="t-pump"
          len={50}
          w={50}
          h={44}
          material="thud"
          size={0.8}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.4}
        >
          <Pumpkin />
        </Ornament>
        <Ornament
          id="t-leaf"
          len={96}
          w={54}
          h={44}
          material="leaf"
          size={0.3}
          style={{ right: 0, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <Leaf fill={RED} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="t-leaf1"
            material="leaf"
            viewBox="0 0 54 44"
            w={46}
            h={37}
            style={{ left: 26, top: 190, rotate: '-3deg' }}
            className="xl:ml-12"
          >
            <Leaf fill={YELLOW} />
          </Toy>
          <Toy
            id="t-acorn1"
            material="wood"
            viewBox="0 0 34 44"
            w={34}
            h={44}
            style={{ right: 40, top: 180, rotate: '-4deg' }}
            className="xl:mr-12"
          >
            <Acorn />
          </Toy>
          <Toy
            id="t-tk1"
            material="chirp"
            altMaterial="pop"
            viewBox="0 0 90 80"
            w={72}
            h={64}
            style={{ left: 14, top: 270 }}
            className="xl:ml-12"
            alt={<Turkey fan />}
          >
            <Turkey />
          </Toy>
          <Toy
            id="t-tk2"
            material="chirp"
            altMaterial="pop"
            size={0.7}
            viewBox="0 0 90 80"
            w={72}
            h={64}
            style={{ right: 16, top: 330 }}
            className="xl:mr-12"
            alt={<Turkey fan />}
          >
            <Turkey />
          </Toy>
          <Toy
            id="t-pie"
            material="thud"
            altMaterial="paper"
            viewBox="0 0 80 50"
            w={72}
            h={45}
            style={{ left: 16, top: 410, rotate: '5deg' }}
            className="xl:ml-12"
            alt={<Pie cut />}
          >
            <Pie />
          </Toy>
          <Toy
            id="t-corn"
            material="paper"
            viewBox="0 0 40 80"
            w={34}
            h={68}
            style={{ right: 34, top: 470, rotate: '6deg' }}
            className="xl:mr-12"
          >
            <path d="M20 6 Q32 20 30 56 Q20 62 10 56 Q8 20 20 6 Z" fill={YELLOW} />
            <path d="M14 20 H26 M12 30 H28 M12 40 H28 M14 50 H26" strokeWidth={1.4} />
            <path d="M10 56 Q0 50 4 74 Q14 66 20 60 Q26 66 36 74 Q40 50 30 56" fill={GREEN} />
          </Toy>
          <Toy
            id="t-pump1"
            material="thud"
            size={0.9}
            viewBox="0 0 50 44"
            w={56}
            h={49}
            style={{ left: 22, top: 520, rotate: '-5deg' }}
            className="xl:ml-12"
          >
            <Pumpkin />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
