'use client'

/*
 * National Puzzle Day (Jan 29): a yellow jigsaw piece on the logo, jigsaw pieces and a magnifier hanging from the
 * top, and loose pieces, a mini grid and a puzzle with a gap in the margins. Brushed pieces change color, the grid
 * fills in and the gap snaps shut, then they reset once all have changed.
 */

import {
  BLUE,
  BROWN,
  DARK_GREEN,
  GREEN,
  HAT,
  INK,
  Ornament,
  PAPER,
  PINK,
  RED,
  Toy,
  ToyBox,
  WHITE,
  YELLOW,
  pen,
} from '../hang'

const PIECE =
  'M10 10 H22 C20 2 36 2 34 10 H46 V22 C54 20 54 36 46 34 V46 H34 C36 38 20 38 22 46 H10 V34 C18 36 18 20 10 22 Z'

/** Draws a jigsaw piece filled with `fill` in the 56 by 56 piece box. */
function Piece({ fill }: { fill: string }) {
  return <path d={PIECE} fill={fill} />
}

/** Draws a magnifying glass in the 60 by 60 box. */
function Lens() {
  return (
    <>
      <path d="M37 37 L54 54" strokeWidth={9} />
      <path d="M37 37 L54 54" stroke={BROWN} strokeWidth={5} />
      <circle cx={24} cy={24} r={17} fill="#dff1fb" />
      <path d="M14 22 Q16 14 24 12" stroke={WHITE} strokeWidth={2.4} />
    </>
  )
}

/** Draws a 3 by 3 mini grid in the 56 by 56 box, with its open squares filled with `fill` when given. */
function Grid({ fill }: { fill?: string }) {
  const dark = [1, 5, 6]
  return (
    <>
      <rect x={6} y={6} width={44} height={44} rx={3} fill={PAPER} />
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={i}
          x={7 + (i % 3) * 14.5}
          y={7 + Math.floor(i / 3) * 14.5}
          width={13.5}
          height={13.5}
          fill={dark.includes(i) ? INK : (fill ?? PAPER)}
          strokeWidth={1.6}
        />
      ))}
    </>
  )
}

/** Draws the logo hat: a yellow jigsaw piece. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 56 56"
      style={{ ...HAT, left: '0.2em', top: '-0.2em', width: '0.7em', rotate: '-14deg' }}
      aria-hidden
      {...pen}
    >
      <Piece fill={YELLOW} />
    </svg>
  )
}

/** Draws the hanging pieces and magnifier and the margin toys, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="puzzleDay">
        <Ornament
          id="p-a"
          len={64}
          w={56}
          h={56}
          material="wood"
          size={0.5}
          style={{ left: 8, top: -120 }}
          className={wide}
        >
          <Piece fill={BLUE} />
        </Ornament>
        <Ornament
          id="p-b"
          len={30}
          w={44}
          h={44}
          material="wood"
          size={0.3}
          style={{ left: 74, top: -120 }}
          className={wide}
          delay={1.5}
        >
          <g transform="scale(0.8)">
            <Piece fill={PINK} />
          </g>
        </Ornament>
        <Ornament
          id="p-lens"
          len={80}
          w={60}
          h={60}
          material="glass"
          size={0.5}
          style={{ right: 10, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <Lens />
        </Ornament>
        <Ornament
          id="p-c"
          len={46}
          w={56}
          h={56}
          material="wood"
          size={0.4}
          style={{ right: 80, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <Piece fill={GREEN} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="p-r"
            material="wood"
            viewBox="0 0 56 56"
            w={56}
            h={56}
            style={{ left: 16, top: 335, rotate: '8deg' }}
          >
            <Piece fill={RED} />
          </Toy>
          <Toy
            id="p-g"
            material="wood"
            altMaterial="pop"
            viewBox="0 0 56 56"
            w={53}
            h={53}
            style={{ right: 44, top: 335 }}
            alt={<Piece fill={YELLOW} />}
          >
            <Piece fill={DARK_GREEN} />
          </Toy>
          <Toy
            id="p-b"
            material="wood"
            altMaterial="pop"
            viewBox="0 0 56 56"
            w={56}
            h={56}
            style={{ left: 36, top: 470, rotate: '5deg' }}
            alt={<Piece fill={YELLOW} />}
          >
            <Piece fill={BLUE} />
          </Toy>
          <Toy
            id="p-lens2"
            material="glass"
            viewBox="0 0 60 60"
            w={52}
            h={52}
            style={{ left: 24, top: 200, rotate: '-9deg' }}
          >
            <Lens />
          </Toy>
          <Toy
            id="p-grid"
            material="tick"
            altMaterial="pop"
            viewBox="0 0 56 56"
            w={60}
            h={60}
            style={{ right: 32, top: 195, rotate: '4deg' }}
            alt={<Grid fill={GREEN} />}
          >
            <Grid />
          </Toy>
          <Toy
            id="p-gap"
            material="wood"
            altMaterial="pop"
            viewBox="0 0 56 56"
            w={64}
            h={64}
            style={{ right: 30, top: 480, rotate: '-4deg' }}
            alt={
              <>
                <rect x={4} y={4} width={48} height={48} rx={3} fill={PINK} />
                <path d="M22 4 C20 12 36 12 34 4" fill={PINK} />
                <Piece fill={YELLOW} />
              </>
            }
          >
            <rect x={4} y={4} width={48} height={48} rx={3} fill={PINK} />
            <path d={PIECE} fill={PAPER} strokeDasharray="4 4" />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
