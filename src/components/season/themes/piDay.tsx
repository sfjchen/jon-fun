'use client'

/*
 * Pi Day (Mar 14): a pie hat on the logo, a pie slice, the pi sign, a circle and a pencil hanging from the top that
 * swing and thud when brushed, and margin doodles - pies that get cut open, a circle that fills in, pie slices, the
 * digits of pi and a pi sign. Once every swapper has changed, they all reset.
 */

import { BLUE, HAT, INK, Ornament, PAPER, PINK, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const CRUST = '#e9c38a'
const FILLING = '#c8643c'
const MAROON = '#8c3838'
const PI = 'M8 14 Q24 8 44 12 M18 12 Q18 30 12 42 M32 12 Q30 32 38 42 Q42 44 44 38'

/** Draws a whole pie in the 80 by 56 box, or with `cut` a slice taken out and steam rising. */
function Pie({ cut = false }: { cut?: boolean }) {
  return (
    <>
      <path d="M6 34 Q40 50 74 34 L70 46 Q40 58 10 46 Z" fill={CRUST} />
      {cut ? (
        <>
          <path d="M6 34 Q20 18 40 16 L40 40 Q20 40 6 34 Z" fill={FILLING} />
          <path d="M40 16 Q60 18 74 34 Q58 42 40 40 Z" fill={WHITE} strokeDasharray="3 4" />
          <path d="M58 10 L62 4 M66 14 L72 10 M50 8 L50 2" stroke="#6b6359" strokeWidth={1.6} />
        </>
      ) : (
        <>
          <path d="M6 34 Q40 6 74 34 Q40 46 6 34 Z" fill={FILLING} />
          <path d="M22 28 L26 24 M40 24 L42 18 M56 28 L60 24 M34 32 L38 30" strokeWidth={1.6} />
        </>
      )}
    </>
  )
}

/** Draws a pie slice in the 56 by 50 box, scaled by `k`. */
function Slice({ k = 1 }: { k?: number }) {
  return (
    <g transform={`scale(${k})`} strokeWidth={2.5 / k}>
      <path d="M4 38 L48 10 Q56 28 46 46 Z" fill={CRUST} />
      <path d="M4 38 L42 14 Q48 28 40 42 Z" fill={FILLING} strokeWidth={1.8} />
    </g>
  )
}

/** Draws the logo hat: a whole pie. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 80 56"
      style={{ ...HAT, left: '-0.3em', top: '-0.3em', width: '0.9em', rotate: '-10deg' }}
      aria-hidden
      {...pen}
    >
      <Pie />
    </svg>
  )
}

/** Draws the hanging slice, pi sign, circle and pencil and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="piDay">
        <Ornament
          id="pi-slice"
          len={60}
          w={42}
          h={38}
          material="thud"
          size={0.4}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Slice k={0.75} />
        </Ornament>
        <Ornament
          id="pi-sign"
          len={34}
          w={40}
          h={38}
          material="wood"
          size={0.3}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <path d={PI} transform="scale(0.85)" stroke={MAROON} strokeWidth={3.2} />
        </Ornament>
        <Ornament
          id="pi-circle"
          len={90}
          w={44}
          h={44}
          material="tick"
          size={0.3}
          style={{ right: 72, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <circle cx={22} cy={22} r={19} fill={BLUE} />
          <path d="M22 22 H41" strokeDasharray="3 3" />
          <circle cx={22} cy={22} r={2.5} fill={INK} />
        </Ornament>
        <Ornament
          id="pi-pencil"
          len={48}
          w={16}
          h={66}
          material="wood"
          size={0.2}
          style={{ right: 10, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <rect x={2} y={10} width={12} height={40} fill={YELLOW} />
          <path d="M2 50 L8 64 L14 50 Z" fill={PAPER} />
          <rect x={2} y={2} width={12} height={8} rx={2} fill={PINK} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="pi-pie1"
            material="thud"
            altMaterial="pop"
            size={0.5}
            viewBox="0 0 80 56"
            w={83}
            h={58}
            style={{ left: 12, top: 230, rotate: '5deg' }}
            alt={<Pie cut />}
          >
            <Pie />
          </Toy>
          <Toy
            id="pi-slice1"
            material="thud"
            size={0.3}
            viewBox="0 0 56 50"
            w={54}
            h={49}
            style={{ left: 36, top: 360, rotate: '-24deg' }}
          >
            <Slice />
          </Toy>
          <Toy
            id="pi-sign2"
            material="wood"
            size={0.4}
            viewBox="0 0 50 50"
            w={45}
            h={45}
            style={{ left: 30, top: 500, rotate: '6deg' }}
          >
            <path d={PI} stroke={MAROON} strokeWidth={3.2} />
          </Toy>
          <Toy
            id="pi-digits"
            material="tick"
            size={0.2}
            viewBox="0 0 84 30"
            w={84}
            h={28}
            style={{ right: 16, top: 190 }}
          >
            <text x={4} y={22} fontSize={22} fontFamily="inherit" fill={MAROON} stroke="none">
              3.14159
            </text>
          </Toy>
          <Toy
            id="pi-circle2"
            material="tick"
            altMaterial="sparkle"
            size={0.3}
            viewBox="0 0 64 64"
            w={61}
            h={61}
            style={{ right: 24, top: 260, rotate: '-9deg' }}
            alt={
              <>
                <circle cx={32} cy={32} r={26} fill={YELLOW} />
                <path d="M32 32 V6" strokeDasharray="3 3" />
                <circle cx={32} cy={32} r={2.5} fill={INK} />
              </>
            }
          >
            <circle cx={32} cy={32} r={26} fill={BLUE} />
            <path d="M32 32 H58" strokeDasharray="3 3" />
            <circle cx={32} cy={32} r={2.5} fill={INK} />
          </Toy>
          <Toy
            id="pi-slice2"
            material="thud"
            size={0.4}
            viewBox="0 0 56 50"
            w={50}
            h={45}
            style={{ right: 30, top: 410, rotate: '-16deg' }}
          >
            <Slice />
          </Toy>
          <Toy
            id="pi-pie2"
            material="thud"
            altMaterial="pop"
            size={0.7}
            viewBox="0 0 80 56"
            w={78}
            h={55}
            style={{ right: 24, top: 540, rotate: '-7deg' }}
            alt={<Pie cut />}
          >
            <Pie />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
