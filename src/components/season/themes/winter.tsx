'use client'

/*
 * Winter (Dec 21 to Mar 19): a knit beanie on the logo, a snowflake, icicle, mitten and bauble hanging from the top,
 * and a snowman, sled, mug, mitten and snowflakes in the margins. The snowman tips his hat, the mug gets
 * marshmallows and the little flakes grow when brushed, then reset once all have changed.
 */

import { BLUE, BROWN, GRAY, HAT, INK, Ornament, ORANGE, PAPER, RED, Toy, ToyBox, WHITE, pen } from '../hang'

const FLAKE =
  'M15 15 L15 28 M15 22 L18.7 25 M15 22 L11.3 25 M15 15 L3.7 21.5 M8.8 18.6 L8.1 23.2 M8.8 18.6 L4.5 16.9 ' +
  'M15 15 L3.7 8.5 M8.8 11.4 L4.5 13.1 M8.8 11.4 L8.1 6.8 M15 15 L15 2 M15 7.8 L11.3 4.9 M15 7.8 L18.7 4.9 ' +
  'M15 15 L26.3 8.5 M21.2 11.4 L21.9 6.8 M21.2 11.4 L25.5 13.1 M15 15 L26.3 21.5 M21.2 18.6 L25.5 16.9 ' +
  'M21.2 18.6 L21.9 23.2'

/** Draws a snowflake scaled by `k` in the 30 by 30 flake box, centered there. */
function Flake({ k = 1 }: { k?: number }) {
  return (
    <path
      transform={`translate(${15 - 15 * k} ${15 - 15 * k}) scale(${k})`}
      d={FLAKE}
      stroke="#7c93b3"
      strokeWidth={2 / k}
    />
  )
}

/** Draws the red mitten in the 50 by 60 box. */
function Mitten() {
  return (
    <>
      <path d="M14 54 V24 Q14 8 28 8 Q42 8 42 24 V54 Z" fill={RED} />
      <path d="M14 30 Q4 26 6 18 Q10 12 16 18" fill={RED} />
      <rect x={11} y={46} width={34} height={10} rx={3} fill={PAPER} />
      <path d="M20 22 h4 M30 26 h4 M22 34 h4" strokeWidth={1.5} />
    </>
  )
}

/** Draws the snowman in the 70 by 100 box; `hi` tips the hat and raises both arms. */
function Snowman({ hi = false }: { hi?: boolean }) {
  return (
    <>
      <circle cx={35} cy={72} r={24} fill={WHITE} />
      <circle cx={35} cy={36} r={17} fill={WHITE} />
      <path d="M20 44 Q35 54 50 44 L52 50 L46 52" fill={RED} strokeWidth={2} />
      <circle cx={30} cy={32} r={2} fill={INK} />
      <circle cx={40} cy={32} r={2} fill={INK} />
      <path d="M35 37 L46 39 L35 40 Z" fill={ORANGE} />
      {hi && <path d="M26 42 Q35 47 44 42" strokeWidth={1.8} />}
      <circle cx={35} cy={66} r={2.2} fill={INK} />
      <circle cx={35} cy={78} r={2.2} fill={INK} />
      <path d={hi ? 'M12 58 L1 40 M58 58 L69 40' : 'M12 58 L0 48 M58 58 L70 46'} stroke={BROWN} />
      <path d="M22 22 H48 L44 6 H26 Z" fill={INK} transform={hi ? 'translate(4 -5) rotate(10 35 14)' : ''} />
    </>
  )
}

/** Draws the logo hat: a knit beanie with a pom-pom. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 64 56"
      style={{ ...HAT, left: '-0.3em', top: '-0.18em', width: '0.85em', rotate: '-16deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M8 38 Q8 10 32 10 Q56 10 56 38 Z" fill={BLUE} />
      <path d="M14 30 Q32 22 50 30 M12 22 Q32 14 52 22" stroke={WHITE} strokeWidth={2.4} />
      <rect x={6} y={34} width={52} height={11} rx={4} fill={PAPER} />
      <circle cx={32} cy={8} r={7} fill={PAPER} />
    </svg>
  )
}

/** Draws the hanging flake, icicle, mitten and bauble and the margin toys, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="winter">
        <Ornament
          id="w-flake"
          len={60}
          w={60}
          h={60}
          material="star"
          size={0.5}
          style={{ left: 12, top: -120 }}
          className={wide}
        >
          <g transform="translate(15 15)">
            <Flake k={2} />
          </g>
        </Ornament>
        <Ornament
          id="w-ice"
          len={30}
          w={24}
          h={56}
          material="clink"
          size={0.3}
          style={{ left: 78, top: -120 }}
          className={wide}
          delay={1.6}
        >
          <path d="M3 4 H21 L12 54 Z" fill={BLUE} />
          <path d="M9 12 L12 36" stroke={WHITE} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="w-mit"
          len={80}
          w={50}
          h={60}
          material="thud"
          size={0.5}
          style={{ right: 12, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <Mitten />
        </Ornament>
        <Ornament
          id="w-bauble"
          len={44}
          w={36}
          h={46}
          material="glass"
          size={0.4}
          style={{ right: 74, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <rect x={13} y={2} width={10} height={7} rx={2} fill={GRAY} />
          <circle cx={18} cy={28} r={16} fill={BLUE} />
          <path d="M8 24 Q10 16 17 14" stroke={WHITE} strokeWidth={2.4} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="w-man"
            material="pop"
            altMaterial="jingle"
            viewBox="0 0 70 100"
            w={67}
            h={96}
            style={{ right: 22, top: 135 }}
            alt={<Snowman hi />}
          >
            <Snowman />
          </Toy>
          <Toy
            id="w-sled"
            material="whoosh"
            viewBox="0 0 90 50"
            w={89}
            h={49}
            style={{ left: 12, top: 510, rotate: '-4deg' }}
          >
            <path d="M12 16 H70 L68 28 H14 Z" fill={RED} />
            <path d="M22 28 V38 M60 28 V38" />
            <path d="M4 40 H76 Q88 40 86 28" fill="none" />
            <path d="M86 28 Q80 24 72 22" strokeWidth={1.6} />
          </Toy>
          <Toy
            id="w-mug"
            material="clink"
            altMaterial="pop"
            viewBox="0 0 56 56"
            w={50}
            h={50}
            style={{ left: 22, top: 200, rotate: '-5deg' }}
            alt={
              <>
                <path d="M10 28 H42 V44 Q42 52 26 52 Q10 52 10 44 Z" fill={PAPER} />
                <path d="M42 32 Q52 32 52 38 Q52 44 42 42" />
                <rect x={14} y={14} width={13} height={13} rx={4} fill={WHITE} />
                <rect x={27} y={17} width={13} height={11} rx={4} fill={WHITE} />
                <path d="M18 36 h16" stroke={RED} strokeWidth={3} />
              </>
            }
          >
            <path d="M10 22 H42 V44 Q42 52 26 52 Q10 52 10 44 Z" fill={PAPER} />
            <path d="M42 28 Q52 28 52 36 Q52 44 42 42" />
            <path d="M14 22 Q26 28 38 22" fill={BROWN} strokeWidth={2} />
            <path d="M20 16 Q16 10 20 4 M30 16 Q26 10 30 4" stroke="#6b6359" strokeWidth={1.6} />
            <path d="M18 36 h16" stroke={RED} strokeWidth={3} />
          </Toy>
          <Toy
            id="w-mitt"
            material="thud"
            viewBox="0 0 50 60"
            w={57}
            h={69}
            style={{ right: 26, top: 485, rotate: '-10deg' }}
          >
            <Mitten />
          </Toy>
          <Toy
            id="w-f1"
            material="sparkle"
            altMaterial="star"
            viewBox="0 0 30 30"
            w={20}
            h={20}
            style={{ left: 40, top: 440, rotate: '1deg' }}
            alt={<Flake k={1.1} />}
          >
            <Flake k={0.55} />
          </Toy>
          <Toy
            id="w-f2"
            material="sparkle"
            altMaterial="star"
            viewBox="0 0 30 30"
            w={22}
            h={22}
            style={{ left: 60, top: 320, rotate: '-3deg' }}
            alt={<Flake k={1.1} />}
          >
            <Flake k={0.55} />
          </Toy>
          <Toy id="w-f3" material="sparkle" viewBox="0 0 30 30" w={30} h={30} style={{ right: 40, top: 330 }}>
            <Flake />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
