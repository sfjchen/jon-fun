'use client'

/*
 * April Fools' Day (Apr 1): a jester cap on the logo, a spider, balloon, jester bell and joker card hanging from the
 * top, and prank props in the margins: whoopee cushions that deflate with a pfft, googly eyes that look away, a
 * rubber chicken and banana peels.
 */

import { GRAY, HAT, INK, ORANGE, Ornament, PAPER, PINK, PURPLE, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

/** Draws a banana peel in a 60 by 40 box: a curved banana with 2 peeled flaps drooping off its stem end. */
function Peel() {
  return (
    <>
      <path d="M14 14 Q30 36 54 16 Q56 22 52 26 Q28 44 12 22 Z" fill={YELLOW} />
      <path d="M14 14 Q2 14 4 26 Q8 32 12 26 Q14 22 14 14 Z" fill={YELLOW} />
      <path d="M14 18 Q12 6 4 8 Q2 16 8 20 Z" fill="#fff3b0" />
      <path d="M52 17 L56 14 M54 21 L58 20" stroke="#8a5a2b" strokeWidth={3} />
    </>
  )
}

/** Draws a puffed-up whoopee cushion in a 70 by 50 box: a round pillow with a stitched seam and a nozzle. */
function Cushion() {
  return (
    <>
      <path d="M56 28 L66 24 Q70 30 66 38 L56 34 Z" fill={WHITE} />
      <path d="M6 28 Q6 6 34 6 Q60 6 60 28 Q60 48 34 48 Q6 48 6 28 Z" fill={PINK} />
      <path d="M14 28 Q14 14 34 14 Q52 14 52 28 Q52 40 34 40 Q14 40 14 28 Z" strokeWidth={1.4} strokeDasharray="3 4" />
    </>
  )
}

/** Draws the deflated cushion with 3 puffs of air, in the same 70 by 50 box. */
function Flat() {
  return (
    <>
      <path d="M4 40 Q20 30 36 36 Q56 42 64 38 Q62 46 36 46 Q10 48 4 40 Z" fill={PINK} />
      <path d="M58 38 L66 36 Q69 41 66 46 L58 44 Z" fill={WHITE} />
      <path d="M12 28 Q18 22 14 14 M26 26 Q32 18 28 8 M40 28 Q46 22 42 14" strokeWidth={2} stroke={GRAY} />
    </>
  )
}

/** Draws a pair of googly eyes in a 40 by 24 box, pupils turned down (look 0) or up and out (look 1). */
function Eyes({ look }: { look: 0 | 1 }) {
  return (
    <>
      <circle cx={10} cy={12} r={9} fill={WHITE} />
      <circle cx={look ? 7 : 13} cy={look ? 8 : 15} r={4} fill={INK} />
      <circle cx={30} cy={12} r={9} fill={WHITE} />
      <circle cx={look ? 33 : 26} cy={look ? 8 : 9} r={4} fill={INK} />
    </>
  )
}

/** Draws the logo hat: a jester cap with 2 bell-tipped points. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 90 46"
      style={{ ...HAT, left: '-0.1em', top: '-0.22em', width: '0.95em', rotate: '-5deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M10 40 Q8 24 14 12 Q26 22 36 30 Q42 18 45 8 Q50 20 54 30 Q68 22 76 12 Q84 26 80 40 Z" fill={PURPLE} />
      <path d="M45 8 Q40 20 36 30 Q45 33 54 30 Q52 18 45 8 Z" fill={YELLOW} strokeWidth={2} />
      <path d="M8 41 Q45 34 82 41" stroke={RED} strokeWidth={5} />
      <circle cx={14} cy={11} r={4.5} fill={YELLOW} strokeWidth={2} />
      <circle cx={45} cy={6} r={4.5} fill={YELLOW} strokeWidth={2} />
      <circle cx={76} cy={11} r={4.5} fill={YELLOW} strokeWidth={2} />
    </svg>
  )
}

/** Draws the hanging gags and the margin props, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="aprilFools">
        <Ornament
          id="af-spider"
          len={70}
          w={40}
          h={34}
          material="pluck"
          size={0.4}
          style={{ left: 12, top: -120 }}
          className={wide}
        >
          <path d="M8 14 L2 4 M10 20 L2 22 M12 26 L4 32 M32 14 L38 4 M30 20 L38 22 M28 26 L36 32" strokeWidth={2} />
          <ellipse cx={20} cy={20} rx={11} ry={9} fill={INK} />
          <circle cx={16} cy={18} r={2} fill={WHITE} stroke="none" />
          <circle cx={24} cy={18} r={2} fill={WHITE} stroke="none" />
        </Ornament>
        <Ornament
          id="af-bell"
          len={34}
          w={32}
          h={36}
          material="jingle"
          size={0.2}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <circle cx={16} cy={18} r={13} fill={YELLOW} />
          <path d="M5 20 Q16 26 27 20" strokeWidth={2} />
          <circle cx={16} cy={28} r={2.4} fill={INK} stroke="none" />
        </Ornament>
        <Ornament
          id="af-bal"
          len={50}
          w={40}
          h={56}
          material="pop"
          size={0.55}
          style={{ right: 70, top: -120 }}
          className={wider}
          delay={2.2}
        >
          <path d="M20 4 Q38 4 38 24 Q38 42 20 46 Q2 42 2 24 Q2 4 20 4 Z" fill={RED} />
          <path d="M20 46 L16 51 H24 Z" fill={RED} strokeWidth={2} />
          <path d="M20 51 Q14 54 20 56" strokeWidth={1.6} />
          <path d="M11 14 Q8 18 9 24" stroke={WHITE} strokeWidth={2.4} />
        </Ornament>
        <Ornament
          id="af-card"
          len={90}
          w={36}
          h={50}
          material="paper"
          size={0.5}
          style={{ right: 8, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <rect x={3} y={3} width={30} height={44} rx={4} fill={PAPER} />
          <path d="M18 12 L24 22 L18 32 L12 22 Z" fill={RED} />
          <path d="M14 38 Q18 42 22 38" strokeWidth={2} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="af-cu1"
            material="squeak"
            altMaterial="horn"
            viewBox="0 0 70 50"
            w={70}
            h={50}
            style={{ left: 20, top: 110, rotate: '-8deg' }}
            alt={<Flat />}
          >
            <Cushion />
          </Toy>
          <Toy
            id="af-cu2"
            material="squeak"
            altMaterial="horn"
            viewBox="0 0 70 50"
            w={76}
            h={54}
            style={{ right: 18, top: 540, rotate: '7deg' }}
            alt={<Flat />}
          >
            <Cushion />
          </Toy>
          <Toy
            id="af-eyes"
            material="boing"
            altMaterial="squeak"
            viewBox="0 0 40 24"
            w={46}
            h={28}
            style={{ left: 30, top: 570, rotate: '-8deg' }}
            alt={<Eyes look={1} />}
          >
            <Eyes look={0} />
          </Toy>
          <Toy id="af-hen" material="squeak" viewBox="0 0 90 50" w={82} h={46} style={{ right: 14, top: 140 }}>
            <path d="M64 34 L74 46 M72 36 L84 44" strokeWidth={3} stroke={ORANGE} />
            <path d="M18 24 Q22 12 50 14 Q74 14 80 28 Q76 40 50 38 Q26 38 18 28 Z" fill={YELLOW} />
            <path d="M40 24 Q52 20 62 28" strokeWidth={1.8} />
            <path d="M14 22 Q10 8 20 6 Q30 8 28 22 Z" fill={YELLOW} />
            <path d="M16 8 L18 1 L21 6 L24 0 L26 7" fill={RED} strokeWidth={2} />
            <path d="M14 14 L6 16 L14 19 Z" fill={ORANGE} strokeWidth={1.8} />
            <path d="M16 20 Q14 28 18 28 Q22 26 20 20 Z" fill={RED} strokeWidth={1.8} />
            <circle cx={21} cy={13} r={1.8} fill={INK} stroke="none" />
          </Toy>
          <Toy
            id="af-p1"
            material="whoosh"
            viewBox="0 0 60 40"
            w={49}
            h={33}
            style={{ left: 30, top: 270, rotate: '-17deg' }}
          >
            <Peel />
          </Toy>
          <Toy
            id="af-p2"
            material="whoosh"
            viewBox="0 0 60 40"
            w={59}
            h={39}
            style={{ right: 30, top: 340, rotate: '11deg' }}
          >
            <Peel />
          </Toy>
          <Toy
            id="af-p3"
            material="whoosh"
            viewBox="0 0 60 40"
            w={56}
            h={37}
            style={{ left: 24, top: 430, rotate: '-10deg' }}
          >
            <Peel />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
