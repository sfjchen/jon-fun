'use client'

/*
 * Día de los Muertos (Nov 1-2): a marigold garland hat on the logo, papel picado flags, a sugar skull and a marigold
 * swaying from the top, and marigold buds, a candle, a sugar skull and pan de muerto in the margins. Buds bloom, the
 * candle lights and the skull winks when brushed, then everything resets once all have swapped.
 */

import {
  BROWN,
  GREEN,
  DARK_GREEN,
  HAT,
  ORANGE,
  Ornament,
  PAPER,
  PINK,
  BLUE,
  PURPLE,
  Toy,
  ToyBox,
  YELLOW,
  pen,
} from '../hang'
import type { ReactNode } from 'react'

const GOLD = '#f7a21b'
const PETALS = [...Array(8).keys()].map((i) => [20 + 10 * Math.cos(i * 0.785), 20 + 10 * Math.sin(i * 0.785)])
const CORE = [...Array(8).keys()].map((i) => [20 + 6 * Math.cos(i * 0.785 + 0.4), 20 + 6 * Math.sin(i * 0.785 + 0.4)])

/** Draws a marigold in the 40 by 40 box, shifted by (`x`, `y`) and scaled by `k`. */
function Marigold({ x = 0, y = 0, k = 1 }: { x?: number; y?: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} strokeWidth={1.8 / k}>
      {PETALS.map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={6.5} fill={ORANGE} />
      ))}
      {CORE.map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={4.5} fill={GOLD} strokeWidth={1.4 / k} />
      ))}
      <circle cx={20} cy={20} r={4.5} fill={YELLOW} strokeWidth={1.4 / k} />
    </g>
  )
}

/** Draws a marigold plant in the 40 by 50 box: a closed bud, or a full bloom when `open`. */
function Plant({ open }: { open?: boolean }) {
  return (
    <>
      <path d="M20 38 V48" stroke={DARK_GREEN} strokeWidth={3} />
      <path d="M20 44 Q30 42 32 34 Q22 36 20 42 Z" fill={GREEN} strokeWidth={2} />
      {open ? (
        <Marigold x={0} y={0} />
      ) : (
        <>
          <path d="M20 8 Q32 12 29 24 Q26 32 20 32 Q14 32 11 24 Q8 12 20 8 Z" fill={ORANGE} />
          <path d="M20 9 V22 M15 12 Q15 20 17 23 M25 12 Q25 20 23 23" strokeWidth={1.5} />
          <path d="M12 28 Q20 38 28 28 Q20 32 12 28 Z" fill={GREEN} strokeWidth={2} />
        </>
      )}
    </>
  )
}

/** Draws a papel picado flag in the 30 by 46 box with `fill` and the paper cutouts in `children`. */
function Flag({ fill, children }: { fill: string; children: ReactNode }) {
  return (
    <>
      <path d="M2 2 H28 V40 L23.5 46 L19 41 L15 46 L11 41 L6.5 46 L2 40 Z" fill={fill} strokeWidth={2} />
      <g fill={PAPER} strokeWidth={1.4}>
        {children}
      </g>
    </>
  )
}

/** Draws a sugar skull in the 44 by 50 box, winking when `wink`. */
function Skull({ wink }: { wink?: boolean }) {
  return (
    <>
      <path d="M22 3 Q40 3 40 22 Q40 30 34 34 V46 H10 V34 Q4 30 4 22 Q4 3 22 3 Z" fill={PAPER} />
      <circle cx={22} cy={10} r={3} fill={YELLOW} strokeWidth={1.6} />
      <circle cx={14} cy={21} r={5.5} fill={PINK} strokeWidth={2} />
      {wink ? <path d="M25 21 Q30 16 35 21" /> : <circle cx={30} cy={21} r={5.5} fill={BLUE} strokeWidth={2} />}
      <path d="M22 28 L19 33 H25 Z" fill={PURPLE} strokeWidth={1.8} />
      <path d="M10 39 H34 M16 36 V46 M22 36 V46 M28 36 V46" strokeWidth={1.8} />
    </>
  )
}

/** Draws a candle in a dish in the 30 by 64 box, with a flame and glow when `lit`. */
function Candle({ lit }: { lit?: boolean }) {
  return (
    <>
      <ellipse cx={15} cy={58} rx={14} ry={4.5} fill={GOLD} />
      <rect x={8} y={24} width={14} height={34} rx={3} fill={PAPER} />
      <path d="M8 34 Q11 40 14 34 Q17 42 22 34" strokeWidth={1.5} />
      <path d="M15 24 V19" strokeWidth={2} />
      {lit && (
        <>
          <ellipse cx={15} cy={12} rx={11} ry={13} fill={YELLOW} stroke="none" opacity={0.4} />
          <path d="M15 3 Q22 12 15 19 Q8 12 15 3 Z" fill={ORANGE} strokeWidth={1.8} />
          <path d="M15 10 Q18 14 15 18 Q12 14 15 10 Z" fill={YELLOW} stroke="none" />
        </>
      )}
    </>
  )
}

/** Draws the logo hat: a garland of 5 marigolds. */
export function Hat() {
  const at: [number, number][] = [
    [14, 27],
    [38, 18],
    [62, 14],
    [86, 18],
    [108, 27],
  ]
  return (
    <svg
      viewBox="0 0 120 40"
      style={{ ...HAT, left: '-0.05em', top: '-0.3em', width: '2.2em', rotate: '-3deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M4 30 Q60 6 116 30" stroke={DARK_GREEN} strokeWidth={3} />
      {at.map(([cx, cy]) => (
        <Marigold key={cx} x={cx - 7} y={cy - 7} k={0.35} />
      ))}
    </svg>
  )
}

/** Draws the hanging papel picado, skull and marigold and the margin buds, candle and bread, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="muertos">
        <Ornament
          id="m-flag1"
          len={80}
          w={30}
          h={46}
          material="paper"
          size={0.3}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Flag fill={PINK}>
            <path d="M15 8 l5 6 l-5 6 l-5 -6 Z" />
            <circle cx={15} cy={28} r={2.4} />
          </Flag>
        </Ornament>
        <Ornament
          id="m-flag2"
          len={40}
          w={30}
          h={46}
          material="paper"
          size={0.3}
          style={{ left: 56, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <Flag fill={YELLOW}>
            <circle cx={10} cy={14} r={2.4} />
            <circle cx={20} cy={14} r={2.4} />
            <path d="M9 26 H21" />
          </Flag>
        </Ornament>
        <Ornament
          id="m-skull"
          len={60}
          w={44}
          h={50}
          material="clink"
          size={0.5}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <Skull />
        </Ornament>
        <Ornament
          id="m-gold"
          len={96}
          w={40}
          h={40}
          material="leaf"
          size={0.4}
          style={{ right: 6, top: -120 }}
          className={wide}
          delay={0.7}
        >
          <Marigold />
        </Ornament>
        <div className={wide}>
          <Toy
            id="m-bud1"
            material="leaf"
            altMaterial="sparkle"
            viewBox="0 0 40 50"
            w={40}
            h={50}
            style={{ left: 36, top: 240, rotate: '7deg' }}
            alt={<Plant open />}
          >
            <Plant />
          </Toy>
          <Toy
            id="m-bud2"
            material="leaf"
            altMaterial="sparkle"
            viewBox="0 0 40 50"
            w={44}
            h={55}
            style={{ right: 24, top: 330, rotate: '-4deg' }}
            alt={<Plant open />}
          >
            <Plant />
          </Toy>
          <Toy
            id="m-skull2"
            material="clink"
            altMaterial="sparkle"
            viewBox="0 0 44 50"
            w={50}
            h={57}
            style={{ right: 30, top: 500, rotate: '5deg' }}
            alt={<Skull wink />}
          >
            <Skull />
          </Toy>
          <Toy
            id="m-gold2"
            material="leaf"
            size={0.3}
            viewBox="0 0 40 50"
            w={36}
            h={45}
            style={{ left: 28, top: 440, rotate: '-10deg' }}
          >
            <Plant open />
          </Toy>
          <Toy
            id="m-candle"
            material="tick"
            altMaterial="sparkle"
            viewBox="0 0 30 64"
            w={34}
            h={72}
            style={{ left: 48, top: 620, rotate: '-5deg' }}
            alt={<Candle lit />}
          >
            <Candle />
          </Toy>
          <Toy
            id="m-pan"
            material="thud"
            size={0.6}
            viewBox="0 0 56 40"
            w={64}
            h={46}
            style={{ right: 24, top: 700, rotate: '4deg' }}
          >
            <ellipse cx={28} cy={24} rx={26} ry={15} fill={BROWN} />
            <path d="M14 14 Q18 24 14 32 M28 10 V34 M42 14 Q38 24 42 32" stroke={PAPER} strokeWidth={4} />
            <circle cx={28} cy={9} r={4} fill={PAPER} strokeWidth={2} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
