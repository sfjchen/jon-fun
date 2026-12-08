'use client'

/*
 * Talk Like a Pirate Day (Sep 19): a tricorn hat on the logo, a doubloon, ship's bell, treasure map and hook hanging
 * from the top, and pirate things in the margins: treasure chests that pop open to show gold, a coin that flips to its
 * starry back, plus a parrot, a map, a little ship and a wave.
 */

import { BLUE, BROWN, GRAY, GREEN, HAT, INK, Ornament, PAPER, RED, Toy, ToyBox, WHITE, YELLOW, pen } from '../hang'

const GOLD = '#e8b92a'
const WOOD = '#a07040'

/** Draws a doubloon filled with `fill` in the 30 by 30 coin box, with an optional star on its face. */
function Coin({ star }: { star?: boolean }) {
  return (
    <>
      <circle cx={15} cy={15} r={11} fill={YELLOW} />
      {star ? (
        <path
          d="M15 8 L17 13 L22 13.5 L18 17 L19.5 22 L15 19 L10.5 22 L12 17 L8 13.5 L13 13 Z"
          fill={GOLD}
          strokeWidth={1.6}
        />
      ) : (
        <path d="M15 9 V21" strokeWidth={1.6} />
      )}
    </>
  )
}

/** Draws a closed treasure chest in the 70 by 60 chest box. */
function Chest() {
  return (
    <g transform="translate(0 10)">
      <path d="M6 22 H64 V44 H6 Z" fill={BROWN} />
      <path d="M6 22 V16 Q6 4 35 4 Q64 4 64 16 V22 Z" fill={WOOD} />
      <path d="M16 5 V44 M54 5 V44" stroke="#6b6359" strokeWidth={3.4} />
      <path d="M12 31 H58 M12 38 H58" strokeWidth={1.2} />
      <rect x={29} y={17} width={12} height={13} rx={2} fill={GOLD} strokeWidth={2} />
      <path d="M35 22 V27" strokeWidth={1.6} />
    </g>
  )
}

/** Draws the open chest: lid thrown back and gold heaped in, in the same 70 by 60 box. */
function OpenChest() {
  return (
    <>
      <path d="M10 28 L6 6 Q35 -3 64 6 L60 28 Z" fill="#7a5230" />
      <path d="M6 34 H64 V57 H6 Z" fill={BROWN} />
      <path d="M16 34 V57 M54 34 V57" stroke="#6b6359" strokeWidth={3.4} />
      <path d="M10 34 Q14 20 24 24 Q35 14 46 24 Q56 20 60 34 Z" fill={GOLD} />
      <circle cx={22} cy={28} r={4.4} fill={YELLOW} strokeWidth={1.8} />
      <circle cx={34} cy={24} r={4.4} fill={YELLOW} strokeWidth={1.8} />
      <circle cx={46} cy={28} r={4.4} fill={YELLOW} strokeWidth={1.8} />
      <path
        d="M10 5 L11.3 8.2 L14.8 8.5 L12.1 10.7 L12.9 14 L10 12.2 L7.1 14 L7.9 10.7 L5.2 8.5 L8.7 8.2 Z"
        fill={YELLOW}
        strokeWidth={1.4}
      />
      <path
        d="M62 2 L63.1 4.5 L65.8 4.8 L63.7 6.6 L64.4 9.2 L62 7.8 L59.6 9.2 L60.3 6.6 L58.2 4.8 L60.9 4.5 Z"
        fill={YELLOW}
        strokeWidth={1.2}
      />
    </>
  )
}

/** Draws the logo hat: a black tricorn with a gold band and a skull. */
export function Hat() {
  return (
    <svg
      viewBox="0 0 80 56"
      style={{ ...HAT, left: '-0.3em', top: '-0.3em', width: '1em', rotate: '-12deg' }}
      aria-hidden
      {...pen}
    >
      <path d="M4 40 Q8 14 40 6 Q72 14 76 40 Q58 32 40 46 Q22 32 4 40 Z" fill="#2b2b2b" />
      <path d="M4 40 Q22 32 40 46 Q58 32 76 40" stroke={GOLD} strokeWidth={3} />
      <path d="M16 22 Q40 12 64 22" stroke={GOLD} strokeWidth={2} />
      <circle cx={40} cy={25} r={7} fill={WHITE} stroke="none" />
      <rect x={36} y={29} width={8} height={5} rx={1.5} fill={WHITE} stroke="none" />
      <circle cx={37.5} cy={25} r={1.8} fill="#2b2b2b" stroke="none" />
      <circle cx={42.5} cy={25} r={1.8} fill="#2b2b2b" stroke="none" />
    </svg>
  )
}

/** Draws the hanging doubloon, bell, map and hook and the margin pirate things, on wide screens only. */
export function Doodles() {
  const wide = 'hidden lg:block'
  const wider = 'hidden xl:block'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <ToyBox id="pirate">
        <Ornament
          id="p-coin"
          len={64}
          w={30}
          h={30}
          material="coin"
          size={0.3}
          style={{ left: 10, top: -120 }}
          className={wide}
        >
          <Coin />
        </Ornament>
        <Ornament
          id="p-bell"
          len={30}
          w={34}
          h={40}
          material="jingle"
          size={0.5}
          style={{ left: 66, top: -120 }}
          className={wide}
          delay={1.4}
        >
          <path d="M17 4 V9" />
          <path d="M6 32 Q8 12 17 10 Q26 12 28 32 Z" fill={GOLD} />
          <path d="M3 32 H31" />
          <circle cx={17} cy={36} r={3} fill={BROWN} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="p-map"
          len={46}
          w={60}
          h={42}
          material="paper"
          size={0.5}
          style={{ right: 72, top: -120 }}
          className={wider}
          delay={2.3}
        >
          <path d="M4 6 Q16 2 24 6 T44 5 T56 7 L55 22 L57 37 Q42 41 30 37 T5 38 L7 24 Z" fill="#f1dfb0" />
          <path d="M12 32 Q18 18 28 26 T42 16" stroke={RED} strokeWidth={2.4} strokeDasharray="1 5" />
          <circle cx={46} cy={14} r={5} fill={RED} strokeWidth={2} />
        </Ornament>
        <Ornament
          id="p-hook"
          len={90}
          w={30}
          h={50}
          material="clink"
          size={0.6}
          style={{ right: 6, top: -120 }}
          className={wider}
          delay={0.7}
        >
          <rect x={11} y={2} width={8} height={14} rx={2} fill={BROWN} strokeWidth={2} />
          <path d="M15 16 V32 Q15 46 4 44 Q8 38 5 34" fill="none" stroke={INK} strokeWidth={4} />
          <path d="M15 16 V32 Q15 46 4 44 Q8 38 5 34" fill="none" stroke={GRAY} strokeWidth={1.8} />
        </Ornament>
        <div className={wide}>
          <Toy
            id="p-chest1"
            material="wood"
            altMaterial="coin"
            viewBox="0 0 70 60"
            w={70}
            h={60}
            style={{ left: 22, top: 200, rotate: '-4deg' }}
            alt={<OpenChest />}
          >
            <Chest />
          </Toy>
          <Toy
            id="p-parrot"
            material="chirp"
            size={0.4}
            viewBox="0 0 50 70"
            w={44}
            h={62}
            style={{ left: 36, top: 410, rotate: '-2deg' }}
          >
            <path d="M18 48 Q14 62 18 68 L24 68 L26 58 L30 68 L34 66 Q32 56 30 48 Z" fill={GREEN} strokeWidth={2} />
            <path d="M4 58 H46" stroke={BROWN} strokeWidth={4.5} />
            <ellipse cx={24} cy={36} rx={12} ry={19} fill={RED} />
            <path d="M16 30 Q8 44 22 56 Q31 44 28 30 Z" fill={BLUE} strokeWidth={2} />
            <circle cx={24} cy={16} r={10} fill={RED} />
            <circle cx={21} cy={14} r={3.2} fill={WHITE} strokeWidth={1.6} />
            <circle cx={21} cy={14} r={1.2} fill={INK} stroke="none" />
            <path d="M29 10 Q42 10 38 24 Q37 17 30 19 Z" fill={YELLOW} strokeWidth={2} />
            <path d="M17 8 L19 3 L22 7" strokeWidth={2} />
          </Toy>
          <Toy
            id="p-bottle"
            material="glass"
            viewBox="0 0 30 64"
            w={26}
            h={55}
            style={{ left: 44, top: 560, rotate: '12deg' }}
          >
            <path d="M12 2 H18 V8 H12 Z" fill={BROWN} strokeWidth={2} />
            <path d="M12 8 V18 Q4 24 4 34 V56 Q4 62 10 62 H20 Q26 62 26 56 V34 Q26 24 18 18 V8" fill={GREEN} />
            <path d="M8 40 H22 V52 H8 Z" fill={PAPER} strokeWidth={1.6} />
          </Toy>
          <Toy
            id="p-wave"
            material="splash"
            size={0.6}
            viewBox="0 0 140 30"
            w={150}
            h={32}
            style={{ left: 24, top: 700 }}
          >
            <path
              d="M2 20 Q16 4 30 18 Q36 24 40 16 Q54 4 68 18 Q74 24 78 16 Q92 4 106 18 Q112 24 116 16 Q128 6 138 14"
              stroke={BLUE}
              strokeWidth={3.2}
            />
          </Toy>
          <Toy
            id="p-chest2"
            material="wood"
            size={0.8}
            altMaterial="coin"
            viewBox="0 0 70 60"
            w={60}
            h={52}
            style={{ right: 28, top: 340, rotate: '4deg' }}
            alt={<OpenChest />}
          >
            <Chest />
          </Toy>
          <Toy
            id="p-map2"
            material="paper"
            viewBox="0 0 70 50"
            w={60}
            h={43}
            style={{ right: 20, top: 210, rotate: '5deg' }}
          >
            <path d="M4 6 Q16 2 24 6 T44 5 T66 7 L64 22 L67 45 Q48 49 34 45 T5 46 L7 26 Z" fill="#f1dfb0" />
            <path d="M12 40 Q18 24 30 32 T44 22 T54 16" stroke={RED} strokeWidth={2.4} strokeDasharray="1 5" />
            <circle cx={55} cy={16} r={5} fill={RED} strokeWidth={2} />
            <path d="M8 38 Q10 30 18 34 Q22 40 14 42 Z" fill={GREEN} strokeWidth={1.8} />
          </Toy>
          <Toy
            id="p-coin2"
            material="coin"
            altMaterial="sparkle"
            size={0.2}
            viewBox="0 0 30 30"
            w={34}
            h={34}
            style={{ right: 24, top: 520, rotate: '2deg' }}
            alt={<Coin star />}
          >
            <Coin />
          </Toy>
          <Toy id="p-ship" material="wood" size={0.9} viewBox="0 0 90 80" w={87} h={77} style={{ right: 36, top: 680 }}>
            <path d="M45 4 V54" strokeWidth={3} />
            <path d="M45 4 L62 8 L45 12 Z" fill={INK} strokeWidth={1.6} />
            <path d="M47 16 Q74 26 70 46 H47 Z" fill={PAPER} />
            <path d="M43 20 Q18 28 22 46 H43 Z" fill={PAPER} />
            <path d="M8 52 H82 Q76 68 58 70 H30 Q14 68 8 52 Z" fill={BROWN} />
            <path d="M14 58 H76" strokeWidth={1.5} />
            <circle cx={28} cy={60} r={2.8} fill={INK} stroke="none" />
            <circle cx={45} cy={60} r={2.8} fill={INK} stroke="none" />
            <circle cx={62} cy={60} r={2.8} fill={INK} stroke="none" />
            <path d="M2 72 Q10 66 18 72 T34 72 T50 72 T66 72 T82 72 T90 70" stroke={BLUE} strokeWidth={3} />
          </Toy>
        </div>
      </ToyBox>
    </div>
  )
}
