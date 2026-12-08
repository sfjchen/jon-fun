'use client'

/*
 * Independence Day (Jul 4): a firework burst on the logo, a paper star, bunting, a balloon and a lantern hanging
 * from the top, and cookout doodles in the margins - sparklers that burst into fireworks, popsicles that get a
 * bite, a rocket and a star - that wiggle and sound when brushed, then reset once every swapping doodle has changed.
 */

import { BLUE, GRAY, HAT, Ornament, PAPER, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const SAND = '#e9c38a'
const RAY = [RED, YELLOW, BLUE, RED, YELLOW, BLUE, RED, YELLOW]

/** Draws a firework burst of 8 colored rays centered at (x, y), scaled by k. */
function Burst({ x, y, k = 1 }: { x: number; y: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} strokeWidth={2.4 / k}>
      {RAY.map((c, i) => {
        const a = ((i + 0.5) * Math.PI) / 4
        return <path key={i} d={`M0 0 L${(26 * Math.cos(a)).toFixed(1)} ${(26 * Math.sin(a)).toFixed(1)}`} stroke={c} />
      })}
      <circle r={5} fill={YELLOW} strokeWidth={2.5 / k} />
      <path d="M-30 -22 h0.1 M32 -20 h0.1 M28 26 h0.1 M-26 24 h0.1" stroke={RED} strokeWidth={5 / k} />
    </g>
  )
}

/** Draws a 5-point star filled with `fill` in the 44 by 40 box. */
function Star({ fill }: { fill: string }) {
  return (
    <path
      d="M22 2 L26.7 15.5 L41 15.8 L29.6 24.5 L33.8 38.2 L22 30 L10.2 38.2 L14.4 24.5 L3 15.8 L17.3 15.5 Z"
      fill={fill}
    />
  )
}

/** Draws a sparkler in the 90 by 90 box: a wire handle and a gray coated tip, bursting into sparks when `lit`. */
function Sparkler({ lit }: { lit?: boolean }) {
  return (
    <>
      <path d="M45 88 V40" stroke="#6b6359" strokeWidth={2.4} />
      <path d="M39 76 H51 V88 H39 Z" fill={RED} strokeWidth={2} />
      <path d="M40 40 H50 V20 H40 Z" fill={GRAY} />
      <path d="M40 28 H50 M40 34 H50" strokeWidth={1.6} />
      {lit && <Burst x={45} y={20} />}
    </>
  )
}

/** Draws a red, white and blue popsicle on a stick in the 36 by 80 box, with a bite out of it when `bite`. */
function Pop({ bite }: { bite?: boolean }) {
  const body = bite
    ? 'M6 52 V16 Q6 4 18 4 Q22 4 24 8 Q20 10 22 14 Q26 16 30 14 V52 Z'
    : 'M6 52 V16 Q6 4 18 4 Q30 4 30 16 V52 Z'
  return (
    <>
      <path d="M14 52 H22 V76 Q18 80 14 76 Z" fill={SAND} />
      <path d={body} fill={RED} />
      <path d="M6 28 H30 V40 H6 Z" fill={WHITE} strokeWidth={0} />
      <path d="M6 40 H30 V52 H6 Z" fill={BLUE} strokeWidth={0} />
      <path d={body} />
    </>
  )
}

/** Draws the logo hat: a firework burst. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 90 60"
      style={{ ...HAT, left: '-0.5em', top: '-0.2em', width: '1.2em', rotate: '-8deg', overflow: 'visible' }}
      aria-hidden
      {...pen}
    >
      <Burst x={45} y={30} k={1.1} />
    </svg>
  )
}

/** Draws the hanging star, bunting, balloon and lantern and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="july4">
        <Ornament
          id="j4-star"
          len={54}
          w={44}
          h={40}
          material="star"
          size={0.4}
          style={{ left: 12, top: -120 }}
          className={wide}
        >
          <Star fill={BLUE} />
        </Ornament>
        <Ornament
          id="j4-bunt"
          len={92}
          w={72}
          h={30}
          material="paper"
          size={0.5}
          style={{ left: 56, top: -120 }}
          className={wide}
          delay={1.5}
        >
          <path d="M36 0 V8 M2 4 Q36 12 70 4" />
          <path d="M8 6 L26 9 L16 26 Z" fill={RED} />
          <path d="M30 10 L46 10 L38 28 Z" fill={WHITE} />
          <path d="M50 9 L68 6 L58 26 Z" fill={BLUE} />
        </Ornament>
        <Ornament
          id="j4-bal"
          len={50}
          w={40}
          h={56}
          material="pop"
          size={0.6}
          style={{ right: 10, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <path d="M20 2 Q38 2 38 22 Q38 38 20 44 Q2 38 2 22 Q2 2 20 2 Z" fill={RED} />
          <path d="M16 44 H24 L20 49 Z" fill={RED} strokeWidth={2} />
          <path d="M20 49 Q14 53 20 55" strokeWidth={1.8} />
          <path d="M10 16 Q12 9 18 8" stroke={WHITE} strokeWidth={1.8} />
        </Ornament>
        <Ornament
          id="j4-lan"
          len={80}
          w={40}
          h={54}
          material="paper"
          size={0.5}
          style={{ right: 66, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <path d="M12 2 H28 V6 H12 Z" fill={BLUE} />
          <path d="M10 6 H30 Q38 20 30 40 H10 Q2 20 10 6 Z" fill={WHITE} />
          <path d="M15 6 Q10 22 15 40 H25 Q30 22 25 6 Z" fill={RED} />
          <path d="M14 40 V46 M20 40 V50 M26 40 V46" strokeWidth={2} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="j4-sp1"
            material="sparkle"
            altMaterial="pop"
            viewBox="0 0 90 90"
            w={66}
            h={66}
            style={{ left: 59, top: 444, rotate: '-6deg' }}
            alt={<Sparkler lit />}
          >
            <Sparkler />
          </Toy>
          <Toy
            id="j4-sp2"
            material="sparkle"
            altMaterial="pop"
            viewBox="0 0 90 90"
            w={62}
            h={62}
            style={{ right: 20, top: 190, rotate: '8deg' }}
            alt={<Sparkler lit />}
          >
            <Sparkler />
          </Toy>
          <Toy
            id="j4-pop1"
            material="clink"
            altMaterial="squeak"
            size={0.3}
            viewBox="0 0 36 80"
            w={32}
            h={71}
            style={{ left: 36, top: 230, rotate: '8deg' }}
            alt={<Pop bite />}
          >
            <Pop />
          </Toy>
          <Toy
            id="j4-pop2"
            material="clink"
            altMaterial="squeak"
            size={0.5}
            viewBox="0 0 36 80"
            w={34}
            h={75}
            style={{ right: 52, top: 480, rotate: '-9deg' }}
            alt={<Pop bite />}
          >
            <Pop />
          </Toy>
          <Toy
            id="j4-rocket"
            material="whoosh"
            viewBox="0 0 30 80"
            w={30}
            h={80}
            style={{ right: 90, top: 680, rotate: '12deg' }}
          >
            <path d="M15 50 V78" stroke={SAND} strokeWidth={3} />
            <path d="M6 36 L1 50 H6 Z M24 36 L29 50 H24 Z" fill={RED} />
            <path d="M15 4 Q26 18 24 44 H6 Q4 18 15 4 Z" fill={PAPER} />
            <path d="M15 4 Q20 10 22 18 H8 Q10 10 15 4 Z" fill={RED} />
            <circle cx={15} cy={30} r={4} fill={BLUE} />
          </Toy>
          <Toy
            id="j4-star"
            material="star"
            size={0.2}
            viewBox="0 0 44 40"
            w={40}
            h={36}
            style={{ left: 70, top: 700, rotate: '-12deg' }}
          >
            <Star fill={YELLOW} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
