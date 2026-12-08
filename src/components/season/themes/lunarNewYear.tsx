'use client'

/*
 * Lunar New Year (late Jan to mid Feb): a red lantern hat on the logo, lanterns, a firecracker string and a gold coin
 * hanging from the top that swing and ring when brushed, and margin doodles - lanterns that light up, firecrackers that
 * burst into a star, red envelopes that pop out a coin, a plum branch, a cloud and a goat. Once every swapper has
 * changed, they all reset.
 */

import { BROWN, HAT, INK, Ornament, PAPER, PINK, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const STAR = 'M12 2 L14.6 8.4 L21.5 8.9 L16.3 13.4 L17.9 20.1 L12 16.5 L6.1 20.1 L7.7 13.4 L2.5 8.9 L9.4 8.4 Z'

/** Draws a lantern in the 60 by 110 box, scaled by `k`: lit and glowing when `on`, plain paper when off. */
function Lantern({ on = true, k = 1 }: { on?: boolean; k?: number }) {
  const fill = on ? RED : PAPER
  const cap = on ? YELLOW : PAPER
  return (
    <g transform={`scale(${k})`} strokeWidth={2.5 / k}>
      {on && <ellipse cx={30} cy={60} rx={34} ry={36} fill={YELLOW} stroke="none" opacity={0.35} />}
      <path d="M30 0 V30" />
      <rect x={20} y={28} width={20} height={7} rx={2} fill={cap} />
      <ellipse cx={30} cy={60} rx={24} ry={26} fill={fill} />
      <path d="M30 34 V86 M14 42 Q22 60 14 78 M46 42 Q38 60 46 78" strokeWidth={1.5 / k} />
      <rect x={22} y={84} width={16} height={6} rx={2} fill={cap} />
      <path d="M26 90 V106 M30 90 V108 M34 90 V106" stroke={on ? RED : INK} strokeWidth={(on ? 2 : 1.5) / k} />
    </g>
  )
}

/** Draws a string of 5 firecrackers in the 40 by 110 box, scaled by `k`. */
function Crackers({ k = 1 }: { k?: number }) {
  return (
    <g transform={`scale(${k})`} strokeWidth={2.5 / k}>
      <path d="M20 0 V14" stroke={BROWN} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          x={i % 2 ? 12 : 18}
          y={14 + i * 18}
          width={12}
          height={20}
          rx={3}
          fill={RED}
          transform={`rotate(${i % 2 ? -15 : 15} ${i % 2 ? 18 : 24} ${24 + i * 18})`}
        />
      ))}
    </g>
  )
}

/** Draws a red envelope with a gold seal in the 44 by 60 box; `open` lifts a coin out of it. */
function Envelope({ open = false }: { open?: boolean }) {
  return (
    <>
      {open && <circle cx={22} cy={12} r={9} fill={YELLOW} />}
      <rect x={4} y={open ? 22 : 4} width={36} height={open ? 34 : 52} rx={3} fill={RED} />
      <path d={open ? 'M4 32 Q22 44 40 32' : 'M4 18 Q22 30 40 18'} />
      {!open && <circle cx={22} cy={26} r={6} fill={YELLOW} strokeWidth={1.8} />}
    </>
  )
}

/** Draws the logo hat: a lit red lantern hanging off the logo's right side. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 60 110"
      style={{ ...HAT, left: 'auto', right: '-0.65em', top: '-0.1em', width: '0.5em', rotate: '8deg' }}
      aria-hidden
      {...pen}
    >
      <Lantern />
    </svg>
  )
}

/** Draws the hanging lanterns, firecrackers and coin and the margin doodles, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="lunarNewYear">
        <Ornament
          id="ln-l1"
          len={60}
          w={36}
          h={66}
          material="paper"
          size={0.6}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Lantern k={0.6} />
        </Ornament>
        <Ornament
          id="ln-coin"
          len={34}
          w={40}
          h={40}
          material="coin"
          size={0.3}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.5}
        >
          <circle cx={20} cy={20} r={17} fill={YELLOW} />
          <rect x={14} y={14} width={12} height={12} rx={1.5} />
        </Ornament>
        <Ornament
          id="ln-fc"
          len={44}
          w={24}
          h={66}
          material="sparkle"
          size={0.4}
          style={{ right: 72, top: -120 }}
          className={wider}
          delay={2.4}
        >
          <Crackers k={0.6} />
        </Ornament>
        <Ornament
          id="ln-l2"
          len={92}
          w={30}
          h={55}
          material="paper"
          size={0.3}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.8}
        >
          <Lantern k={0.5} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="ln-env"
            material="paper"
            altMaterial="coin"
            size={0.4}
            viewBox="0 0 44 60"
            w={44}
            h={60}
            style={{ left: 24, top: 230, rotate: '-5deg' }}
            alt={<Envelope open />}
          >
            <Envelope />
          </Toy>
          <Toy
            id="ln-fc2"
            material="sparkle"
            altMaterial="sparkle"
            size={0.6}
            viewBox="0 0 40 110"
            w={34}
            h={94}
            style={{ left: 36, top: 320, rotate: '-3deg' }}
            alt={<path d={STAR} transform="translate(-4 31) scale(2)" fill={YELLOW} strokeWidth={1.4} />}
          >
            <Crackers />
          </Toy>
          <Toy
            id="ln-cloud"
            material="whoosh"
            size={0.4}
            viewBox="0 0 90 44"
            w={84}
            h={41}
            style={{ left: 8, top: 480 }}
          >
            <path d="M8 36 Q4 20 20 20 Q22 6 38 10 Q48 0 60 10 Q78 8 78 24 Q90 28 84 38 Z" fill={PAPER} />
            <path d="M30 28 Q34 20 40 26 Q44 32 38 32 M56 24 Q60 16 66 22" strokeWidth={1.6} />
          </Toy>
          <Toy
            id="ln-lan1"
            material="paper"
            altMaterial="sparkle"
            size={0.8}
            viewBox="0 0 60 110"
            w={50}
            h={92}
            style={{ left: 140, top: 480, rotate: '-6deg' }}
            className={wider}
            alt={<Lantern />}
          >
            <Lantern on={false} />
          </Toy>
          <Toy
            id="ln-lan2"
            material="paper"
            altMaterial="sparkle"
            size={0.5}
            viewBox="0 0 60 110"
            w={59}
            h={109}
            style={{ right: 24, top: 190, rotate: '2deg' }}
            alt={<Lantern />}
          >
            <Lantern on={false} />
          </Toy>
          <Toy
            id="ln-plum"
            material="leaf"
            size={0.4}
            viewBox="0 0 110 70"
            w={80}
            h={51}
            style={{ right: 16, top: 360 }}
          >
            <path d="M4 62 Q40 50 60 30 Q80 12 106 8" stroke={BROWN} strokeWidth={3} />
            <path d="M48 40 Q52 52 62 54" stroke={BROWN} strokeWidth={2} />
            {[
              [30, 52],
              [62, 54],
              [70, 24],
              [92, 12],
              [48, 36],
            ].map(([x, y]) => (
              <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
                <circle r={7} fill={PINK} strokeWidth={1.8} />
                <circle r={2} fill={YELLOW} stroke="none" />
              </g>
            ))}
          </Toy>
          <Toy
            id="ln-goat"
            material="squeak"
            size={0.7}
            viewBox="0 0 90 80"
            w={82}
            h={73}
            style={{ right: 16, top: 550, rotate: '-3deg' }}
          >
            <path d="M18 40 Q20 24 40 24 H62 Q72 24 74 34 Q74 46 64 50 H26 Q16 50 18 40 Z" fill={WHITE} />
            <path d="M28 50 V70 M38 50 V72 M56 50 V72 M64 50 V70" />
            <path d="M68 28 Q72 12 84 14 Q88 24 80 30" fill={WHITE} />
            <path d="M72 16 Q70 4 80 2 M78 16 Q80 6 88 6" stroke={BROWN} strokeWidth={2.2} />
            <circle cx={80} cy={20} r={1.8} fill={INK} />
            <path d="M82 30 Q84 38 80 40" strokeWidth={1.8} />
            <path d="M18 36 Q10 34 12 26" strokeWidth={2} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
