'use client'

/*
 * Perseid meteor shower (Aug 12): a 5-star hat on the logo, stars and a crescent moon hanging from the top, and margin
 * stars that streak into shooting stars when brushed, then settle back once every one has streaked. A constellation,
 * a moon and a telescope wiggle and sound too.
 */

import { BLUE, GRAY, HAT, Ornament, PAPER, PURPLE, Toy, ToyBox, YELLOW, pen } from '../hang'

const DUST = '#ece6da'
const STAR = 'M12 2 L14.6 8.4 L21.5 8.9 L16.3 13.4 L17.9 20.1 L12 16.5 L6.1 20.1 L7.7 13.4 L2.5 8.9 L9.4 8.4 Z'

/** Draws a yellow star centered at (x, y), scaled by k, from the 24 by 24 star path. */
function Star({ x, y, k, fill = YELLOW }: { x: number; y: number; k: number; fill?: string }) {
  return (
    <path transform={`translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`} d={STAR} fill={fill} strokeWidth={1.8 / k} />
  )
}

/** Draws a shooting star in the 120 by 70 box: a dashed purple trail, a blue streak and a star at the head. */
function Streak() {
  return (
    <>
      <path d="M6 64 Q50 40 92 20" stroke={PURPLE} strokeWidth={3} strokeDasharray="6 6" />
      <path d="M14 66 Q46 50 84 30" stroke={BLUE} strokeWidth={2} />
      <Star x={100} y={15} k={1.4} />
    </>
  )
}

/** Draws a crescent moon in the 40 by 40 box. */
function Moon() {
  return <path d="M28 4 Q10 6 8 22 Q8 36 24 37 Q34 37 36 30 Q20 30 18 18 Q18 8 28 4 Z" fill={PAPER} />
}

/** Draws the logo hat: 5 stars scattered above the first letters. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 120 50"
      style={{ ...HAT, left: '0.1em', top: '-0.2em', width: '1.2em', rotate: '0deg' }}
      aria-hidden
      {...pen}
    >
      <Star x={12} y={32} k={0.9} />
      <Star x={40} y={20} k={1.95} />
      <Star x={70} y={26} k={0.85} />
      <Star x={96} y={8} k={1.2} />
      <Star x={112} y={36} k={0.8} />
    </svg>
  )
}

/** Draws the hanging stars and moon and the margin shooting stars, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="perseids">
        <Ornament
          id="p-s1"
          len={70}
          w={36}
          h={36}
          material="star"
          size={0.4}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Star x={18} y={18} k={1.5} />
        </Ornament>
        <Ornament
          id="p-s2"
          len={34}
          w={26}
          h={26}
          material="sparkle"
          size={0.1}
          style={{ left: 68, top: -120 }}
          className={wide}
          delay={1.3}
        >
          <Star x={13} y={13} k={1.08} />
        </Ornament>
        <Ornament
          id="p-moon"
          len={92}
          w={40}
          h={40}
          material="windchime"
          size={0.5}
          style={{ right: 12, top: -120 }}
          className={wider}
          delay={2.1}
        >
          <Moon />
        </Ornament>
        <Ornament
          id="p-s3"
          len={46}
          w={30}
          h={30}
          material="glass"
          size={0.2}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={0.6}
        >
          <Star x={15} y={15} k={1.25} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="p-a"
            material="star"
            altMaterial="whoosh"
            viewBox="0 0 120 70"
            w={90}
            h={52}
            style={{ left: 12, top: 240, rotate: '3deg' }}
            alt={<Streak />}
          >
            <Star x={60} y={35} k={1.6} fill={DUST} />
          </Toy>
          <Toy
            id="p-b"
            material="star"
            altMaterial="whoosh"
            viewBox="0 0 120 70"
            w={90}
            h={52}
            style={{ right: 12, top: 520, rotate: '7deg' }}
            alt={<Streak />}
          >
            <Star x={60} y={35} k={1.6} fill={DUST} />
          </Toy>
          <Toy
            id="p-c"
            material="star"
            altMaterial="whoosh"
            viewBox="0 0 120 70"
            w={90}
            h={52}
            style={{ left: 12, top: 600, rotate: '-4deg' }}
            alt={<Streak />}
          >
            <Star x={60} y={35} k={1.6} fill={DUST} />
          </Toy>
          <Toy
            id="p-con"
            material="chirp"
            altMaterial="sparkle"
            viewBox="0 0 180 130"
            w={100}
            h={72}
            style={{ right: 8, top: 240, rotate: '0deg' }}
            alt={
              <>
                <path d="M10 112 L40 90 L70 96 L96 60 L130 52 L160 20" stroke={PURPLE} strokeWidth={2} />
                <Star x={10} y={112} k={0.9} />
                <Star x={40} y={90} k={1.2} />
                <Star x={70} y={96} k={0.9} />
                <Star x={96} y={60} k={1.5} />
                <Star x={130} y={52} k={1.2} />
                <Star x={160} y={20} k={1.65} />
              </>
            }
          >
            <path
              d="M10 112 L40 90 L70 96 L96 60 L130 52 L160 20"
              stroke={GRAY}
              strokeWidth={1.6}
              strokeDasharray="4 5"
            />
            <Star x={10} y={112} k={0.9} />
            <Star x={40} y={90} k={1.2} />
            <Star x={70} y={96} k={0.9} />
            <Star x={96} y={60} k={1.5} />
            <Star x={130} y={52} k={1.2} />
            <Star x={160} y={20} k={1.65} />
          </Toy>
          <Toy
            id="p-moon"
            material="pluck"
            viewBox="0 0 80 80"
            w={64}
            h={64}
            style={{ left: 20, top: 420, rotate: '7deg' }}
          >
            <circle cx={40} cy={40} r={30} fill={PAPER} />
            <path d="M40 10 Q20 40 40 70" fill={DUST} strokeWidth={2} />
            <circle cx={52} cy={30} r={4} fill={DUST} strokeWidth={1.6} />
            <circle cx={56} cy={50} r={6} fill={DUST} strokeWidth={1.6} />
          </Toy>
          <Toy id="p-tel" material="wood" viewBox="0 0 90 90" w={70} h={70} style={{ right: 30, top: 650 }}>
            <path d="M14 40 L70 14 L76 26 L20 52 Z" fill={BLUE} />
            <path d="M66 12 L80 6 L86 20 L72 26" fill={PURPLE} />
            <path d="M44 36 L30 84 M44 36 L58 84 M44 36 V84" />
          </Toy>
          <Toy
            id="p-d"
            material="sparkle"
            viewBox="0 0 24 24"
            w={22}
            h={22}
            style={{ left: 30, top: 740, rotate: '-6deg' }}
          >
            <Star x={12} y={12} k={1} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
