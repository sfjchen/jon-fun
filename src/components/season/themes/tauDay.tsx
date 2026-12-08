'use client'

/*
 * Tau Day (Jun 28): a tau-and-pie hat on the logo, a tau charm, a pie slice, a ring and a 6.28 tag hanging from the
 * top, and pies in the margins that split into 2 halves when brushed (twice the pi), then reform once every pie is
 * split.
 */

import { BLUE, HAT, INK, Ornament, PAPER, PINK, RED, YELLOW, Toy, ToyBox, pen } from '../hang'

const TAU = '#8c3838'
const CRUST = '#e9c38a'
const FILL = '#c8643c'

/** Draws the tau letter in the 40 by 50 box, in dark red. */
function Tau({ x = 0, y = 0, k = 1 }: { x?: number; y?: number; k?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${k})`}
      d="M6 14 Q22 8 36 12 M21 12 Q20 28 22 38 Q25 46 34 40"
      stroke={TAU}
      strokeWidth={3.4 / k}
    />
  )
}

/** Draws a pie seen from the side at (x, y), scaled by k, in the 80 by 56 pie box. */
function Pie({ x = 0, y = 0, k = 1 }: { x?: number; y?: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} strokeWidth={2.5 / k}>
      <path d="M6 34 Q40 50 74 34 L70 46 Q40 58 10 46 Z" fill={CRUST} />
      <path d="M6 34 Q40 6 74 34 Q40 46 6 34 Z" fill={FILL} />
      <path d="M22 28 L26 24 M40 24 L42 18 M56 28 L60 24 M34 32 L38 30" strokeWidth={1.6 / k} />
    </g>
  )
}

/** Draws 2 half-size pies side by side in the 90 by 60 box. */
function TwoPies() {
  return (
    <>
      <Pie y={14} k={0.56} x={0} />
      <Pie y={14} k={0.56} x={45} />
    </>
  )
}

/** Draws the logo hat: a tau beside a circle with its radius dotted. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 70 50"
      style={{ ...HAT, left: '0.2em', top: '-0.25em', width: '0.72em', rotate: '-6deg' }}
      aria-hidden
      {...pen}
    >
      <Tau />
      <circle cx={52} cy={26} r={14} fill={BLUE} />
      <path d="M52 26 H66" strokeDasharray="2 3" />
      <circle cx={52} cy={26} r={1.8} fill={INK} stroke="none" />
    </svg>
  )
}

/** Draws the hanging tau, slice, ring and tag and the margin pies, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="tauDay">
        <Ornament
          id="t-tau"
          len={60}
          w={40}
          h={50}
          material="glass"
          size={0.4}
          style={{ left: 12, top: -120 }}
          className={wide}
        >
          <Tau />
        </Ornament>
        <Ornament
          id="t-slice"
          len={34}
          w={38}
          h={36}
          material="paper"
          size={0.3}
          style={{ left: 58, top: -120 }}
          className={wide}
          delay={1.5}
        >
          <path d="M4 40 L23 4 L42 40 Q23 46 4 40 Z" fill={CRUST} />
          <path d="M9 32 L23 8 L37 32 Q23 36 9 32 Z" fill={FILL} />
        </Ornament>
        <Ornament
          id="t-ring"
          len={96}
          w={44}
          h={44}
          material="clink"
          size={0.5}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <circle cx={22} cy={22} r={19} fill={BLUE} />
          <path d="M22 22 H41" strokeDasharray="2 3" />
          <circle cx={22} cy={22} r={2} fill={INK} stroke="none" />
        </Ornament>
        <Ornament
          id="t-tag"
          len={52}
          w={56}
          h={30}
          material="paper"
          size={0.2}
          style={{ right: 62, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <rect x={3} y={3} width={50} height={24} rx={4} fill={PAPER} />
          <text x={9} y={21} fontSize={16} fill={TAU} stroke="none">
            6.28
          </text>
        </Ornament>
        <div className={wide}>
          <Toy
            id="t-p1"
            material="boing"
            altMaterial="pop"
            viewBox="0 0 90 60"
            w={66}
            h={44}
            style={{ right: 22, top: 400, rotate: '1deg' }}
            alt={<TwoPies />}
          >
            <Pie x={5} />
          </Toy>
          <Toy
            id="t-p2"
            material="boing"
            altMaterial="pop"
            viewBox="0 0 90 60"
            w={66}
            h={44}
            style={{ left: 22, top: 420, rotate: '-6deg' }}
            alt={<TwoPies />}
          >
            <Pie x={5} />
          </Toy>
          <Toy
            id="t-p3"
            material="boing"
            altMaterial="pop"
            viewBox="0 0 90 60"
            w={60}
            h={40}
            style={{ right: 30, top: 660, rotate: '-5deg' }}
            alt={<TwoPies />}
          >
            <Pie x={5} />
          </Toy>
          <Toy
            id="t-c"
            material="clink"
            altMaterial="sparkle"
            viewBox="0 0 64 64"
            w={52}
            h={52}
            style={{ left: 28, top: 700, rotate: '-10deg' }}
            alt={
              <>
                <circle cx={32} cy={32} r={26} fill={YELLOW} />
                <path d="M32 32 H58" strokeDasharray="3 3" />
                <path d="M16 20 Q32 4 50 14" stroke={TAU} strokeWidth={3} />
                <circle cx={32} cy={32} r={2.5} fill={INK} />
              </>
            }
          >
            <circle cx={32} cy={32} r={26} fill={BLUE} />
            <path d="M32 32 H58" strokeDasharray="3 3" />
            <circle cx={32} cy={32} r={2.5} fill={INK} />
          </Toy>
          <Toy
            id="t-tau"
            material="pluck"
            viewBox="0 0 40 50"
            w={34}
            h={43}
            style={{ right: 42, top: 240, rotate: '-9deg' }}
          >
            <Tau />
          </Toy>
          <Toy
            id="t-pi"
            material="tick"
            viewBox="0 0 120 30"
            w={84}
            h={21}
            style={{ left: 14, top: 250, rotate: '3deg' }}
          >
            <text x={4} y={22} fontSize={22} fill={TAU} stroke="none">
              3.14159
            </text>
          </Toy>
          <Toy
            id="t-slice"
            material="pop"
            viewBox="0 0 46 44"
            w={34}
            h={32}
            style={{ left: 62, top: 580, rotate: '8deg' }}
          >
            <path d="M4 40 L23 4 L42 40 Q23 46 4 40 Z" fill={CRUST} />
            <path d="M9 32 L23 8 L37 32 Q23 36 9 32 Z" fill={PINK} />
            <circle cx={23} cy={20} r={3} fill={RED} strokeWidth={1.6} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
