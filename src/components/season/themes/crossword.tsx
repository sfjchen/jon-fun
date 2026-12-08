'use client'

/*
 * Crossword Day and the winter solstice (Dec 21, drawn over the Christmas doodles): a mini crossword grid and a star
 * hang from the top, and a candle that lights, a pencil and a crescent moon that gives way to the returning sun sit in
 * the free margin spots. Brushed toys swap, then reset once the grid, candle, bulb and moon have.
 */

import { BLUE, GRAY, INK, Ornament, PINK, Toy, ToyBox, WHITE, YELLOW } from '../hang'

const FLAME = '#f0a35e'
const MOON = '#fbe9a0'
const BLACK = new Set([2, 4, 6, 12, 16, 18, 24])

/** Draws a 5 by 5 crossword grid in a 62 by 62 box, with a few squares tinted `tint` when set. */
function Grid({ tint }: { tint?: string }) {
  return (
    <>
      {Array.from({ length: 25 }, (_, i) => (
        <rect
          key={i}
          x={1 + (i % 5) * 12}
          y={1 + Math.floor(i / 5) * 12}
          width={12}
          height={12}
          fill={BLACK.has(i) ? INK : tint && i % 7 === 0 ? tint : WHITE}
          strokeWidth={1.4}
        />
      ))}
    </>
  )
}

/** Draws a candle in a 14 by 64 box, with a flame above it when `lit` is set. */
function Candle({ lit }: { lit?: boolean }) {
  return (
    <>
      <rect x={3} y={26} width={8} height={36} rx={2} fill="#fff8e0" />
      <path d="M3 36 Q7 39 11 36" strokeWidth={1.5} />
      <path d="M7 26 V21" strokeWidth={2} />
      {lit && (
        <>
          <ellipse cx={7} cy={11} rx={7} ry={11} fill={YELLOW} stroke="none" opacity={0.4} />
          <path d="M7 1 Q13 9 7 14 Q1 9 7 1 Z" fill={FLAME} strokeWidth={1.8} />
        </>
      )}
    </>
  )
}

/** Draws the star in a 36 by 34 box. */
function Star() {
  return (
    <path
      d="M18 2 L22.4 12 L33.5 13 L25 20.4 L27.6 31 L18 25.5 L8.4 31 L11 20.4 L2.5 13 L13.6 12 Z"
      fill={YELLOW}
      strokeWidth={1.8}
    />
  )
}

/** Draws an idea bulb in a 36 by 48 box, glowing with short rays when `lit` is set. */
function Bulb({ lit }: { lit?: boolean }) {
  return (
    <>
      <path d="M18 4 Q32 4 32 18 Q32 26 24 32 V36 H12 V32 Q4 26 4 18 Q4 4 18 4 Z" fill={lit ? YELLOW : BLUE} />
      <path d="M12 40 H24 M14 44 H22" strokeWidth={2} />
      {lit && <path d="M18 -2 V-6 M5 2 L2 -1 M31 2 L34 -1" strokeWidth={1.8} />}
    </>
  )
}

/** Returns nothing: this theme only shows in December, when the Santa hat takes the logo. */
export function Hat() {
  return null
}

/** Draws the hanging grid and star and 3 margin toys in the spots the Christmas doodles leave free. */
export function Doodles() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="crossword">
        <Ornament
          id="c-grid"
          len={70}
          w={52}
          h={52}
          material="paper"
          size={0.45}
          style={{ left: 130, top: -120 }}
          className="hidden xl:block"
          delay={1.3}
        >
          <g transform="scale(0.84)">
            <Grid tint={BLUE} />
          </g>
        </Ornament>
        <Ornament
          id="c-star"
          len={110}
          w={36}
          h={34}
          material="star"
          size={0.3}
          style={{ right: 140, top: -120 }}
          className="hidden xl:block"
          delay={2.1}
        >
          <Star />
        </Ornament>
        <div className="hidden lg:block">
          <Toy
            id="c-grid1"
            material="paper"
            altMaterial="tick"
            viewBox="0 0 62 62"
            w={50}
            h={50}
            style={{ left: 30, top: 130, rotate: '-4deg' }}
            className="xl:ml-12"
            alt={<Grid tint={YELLOW} />}
          >
            <Grid />
          </Toy>
          <Toy
            id="c-pencil"
            material="wood"
            size={0.6}
            viewBox="0 0 80 20"
            w={80}
            h={20}
            style={{ left: 12, top: 360, rotate: '-4deg' }}
            className="xl:ml-12"
          >
            <path d="M16 4 L2 10 L16 16 Z" fill="#f1dfb0" />
            <path d="M2 10 L6 8.5 V11.5 Z" fill={INK} strokeWidth={1.4} />
            <rect x={16} y={4} width={48} height={12} fill={YELLOW} />
            <path d="M16 10 H64" strokeWidth={1.4} />
            <rect x={64} y={4} width={6} height={12} fill={GRAY} />
            <rect x={70} y={4} width={8} height={12} rx={3} fill={PINK} />
          </Toy>
          <Toy
            id="c-moon"
            material="chirp"
            altMaterial="sparkle"
            viewBox="0 0 40 40"
            w={44}
            h={44}
            style={{ right: 50, top: 100, rotate: '6deg' }}
            className="xl:mr-12"
            alt={
              <>
                <circle cx={20} cy={20} r={9} fill={YELLOW} />
                <path d="M20 3 V7 M20 33 V37 M3 20 H7 M33 20 H37 M8 8 L11 11 M29 29 L32 32 M32 8 L29 11 M8 32 L11 29" />
              </>
            }
          >
            <path d="M18.7 5 A16 16 0 1 0 34.3 25.8 A13 13 0 1 1 18.7 5 Z" fill={MOON} />
          </Toy>
          <Toy
            id="c-bulb"
            material="glass"
            altMaterial="sparkle"
            viewBox="0 0 36 48"
            w={32}
            h={43}
            style={{ right: 56, top: 290, rotate: '-4deg' }}
            className="xl:mr-12"
            alt={<Bulb lit />}
          >
            <Bulb />
          </Toy>
          <Toy
            id="c-candle"
            material="tick"
            altMaterial="sparkle"
            viewBox="0 0 14 64"
            w={22}
            h={100}
            style={{ right: 50, top: 390, rotate: '3deg' }}
            className="xl:mr-12"
            alt={<Candle lit />}
          >
            <Candle />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
