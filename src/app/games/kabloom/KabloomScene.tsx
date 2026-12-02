'use client'

/**
 * Pixel-art world and volcano island scene for Kabloom. Renders the full-bleed sky, dithered horizon, distant
 * islands and buoys, tall volcano with snowy ski-lift, branching lava rivers, expressive face, 7-ledge zigzag
 * trail, climber, windmill, village cottages with festival bunting, market stall, and sandy beach.
 */

import { KABLOOM_ROUNDS } from '@/lib/kabloom'

export type KabloomSkyMood = 'night' | 'sunset' | 'angry' | 'golden' | 'lava'

const LEDGES: ReadonlyArray<{ x: number; y: number; w: number }> = [
  { x: 186, y: 178, w: 24 },
  { x: 266, y: 164, w: 24 },
  { x: 202, y: 150, w: 24 },
  { x: 262, y: 136, w: 22 },
  { x: 206, y: 122, w: 22 },
  { x: 254, y: 108, w: 22 },
  { x: 218, y: 94, w: 24 },
]

const SKY_PALETTE: Record<KabloomSkyMood, { top: string; mid: string; low: string; horizon: string }> = {
  night: { top: '#1e1428', mid: '#2b1b3d', low: '#522b48', horizon: '#9c4a46' },
  sunset: { top: '#211530', mid: '#372047', low: '#7c384b', horizon: '#d47148' },
  angry: { top: '#241022', mid: '#4b1d2e', low: '#98322c', horizon: '#df6b39' },
  golden: { top: '#251936', mid: '#4d2e4c', low: '#b26146', horizon: '#f0b05c' },
  lava: { top: '#1e0f1c', mid: '#451821', low: '#8f2d22', horizon: '#e85f2a' },
}

/**
 * Renders the full-bleed pixel-art volcano island, sky, and sea for the current climb state.
 */
export function KabloomScene({
  started,
  over,
  cleared,
  mood,
  readSec,
  category,
}: {
  started: boolean
  over: boolean
  cleared: number
  mood: { sky: KabloomSkyMood; quake: 0 | 1 | 2 | 3 }
  readSec: number
  category: string
}) {
  const nightMode = !started && !over
  const pal = SKY_PALETTE[mood.sky]
  const climberPos = cleared > 0 ? LEDGES[cleared - 1]! : { x: 126, y: 196, w: 16 }

  return (
    <div className={`kb-scene${mood.quake >= 2 ? ` kb-stage--quake-${mood.quake}` : ''}`}>
      {/* Full-width sky, dithered horizon, distant islands, and sea details */}
      <svg
        viewBox="0 0 1280 272"
        preserveAspectRatio="xMidYMax slice"
        className="kb-outer-world"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="kb-sky-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={pal.top} />
            <stop offset="45%" stopColor={pal.mid} />
            <stop offset="78%" stopColor={pal.low} />
            <stop offset="100%" stopColor={pal.horizon} />
          </linearGradient>
          <pattern id="kb-dither" width="4" height="4" patternUnits="userSpaceOnUse">
            <rect x="0" y="0" width="2" height="2" fill={pal.horizon} />
            <rect x="2" y="2" width="2" height="2" fill={pal.horizon} />
          </pattern>
        </defs>
        <rect x="0" y="0" width="1280" height="239" fill="url(#kb-sky-grad)" />
        <rect x="0" y="218" width="1280" height="12" fill="url(#kb-dither)" opacity="0.55" />
        <rect x="0" y="230" width="1280" height="9" fill={pal.horizon} opacity="0.85" />
        <rect x="0" y="239" width="1280" height="33" fill="#233a57" />
        <rect x="0" y="239" width="1280" height="4" fill="#284b70" />
        {/* Twinkling stars across the wide sky */}
        <g fill="#fff4e0">
          <rect x="64" y="22" width="3" height="3" opacity="0.7" />
          <rect x="132" y="48" width="2" height="2" opacity="0.6" />
          <rect x="198" y="18" width="3" height="3" opacity="0.8" />
          <rect x="276" y="64" width="2" height="2" opacity="0.55" />
          <rect x="348" y="34" width="2" height="2" opacity="0.75" />
          <rect x="920" y="28" width="3" height="3" opacity="0.75" />
          <rect x="996" y="54" width="2" height="2" opacity="0.6" />
          <rect x="1064" y="16" width="3" height="3" opacity="0.85" />
          <rect x="1142" y="42" width="2" height="2" opacity="0.7" />
          <rect x="1214" y="24" width="3" height="3" opacity="0.65" />
          {/* 4-point pixel sparkle stars */}
          <path d="M168 38h2v6h-2zM166 40h6v2h-6z" opacity="0.85" />
          <path d="M1088 34h2v6h-2zM1086 36h6v2h-6z" opacity="0.9" />
        </g>

        {/* Distant clouds on wide viewports */}
        <g fill={nightMode ? '#442c58' : '#f4b488'} opacity={nightMode ? 0.75 : 0.85}>
          <rect x="118" y="88" width="44" height="6" />
          <rect x="128" y="82" width="24" height="6" />
          <rect x="1084" y="76" width="52" height="6" />
          <rect x="1096" y="70" width="28" height="6" />
        </g>

        {/* Distant left & right flat islands */}
        <g>
          <rect x="190" y="206" width="72" height="6" fill="#469652" />
          <rect x="196" y="212" width="60" height="4" fill="#e6cf98" />
          <rect x="212" y="198" width="6" height="8" fill="#2f733b" />
          <rect x="1104" y="204" width="84" height="6" fill="#469652" />
          <rect x="1110" y="210" width="72" height="4" fill="#e6cf98" />
          <rect x="1128" y="194" width="8" height="10" fill="#2f733b" />
          <rect x="1150" y="196" width="6" height="8" fill="#3a8646" />
        </g>

        {/* Distant sea waves & buoys */}
        <g fill="#4d79a3">
          <rect x="78" y="232" width="16" height="2" />
          <rect x="156" y="248" width="20" height="2" />
          <rect x="248" y="262" width="14" height="2" />
          <rect x="1032" y="238" width="18" height="2" />
          <rect x="1148" y="256" width="22" height="2" />
          <rect x="1210" y="236" width="14" height="2" />
        </g>
        <g>
          {/* Left red/white buoy */}
          <rect x="176" y="260" width="12" height="4" fill="#b9341a" />
          <rect x="179" y="254" width="6" height="6" fill="#fff4e0" />
          <rect x="180" y="250" width="4" height="4" fill="#ff7a2f" />
          {/* Right red/white buoy */}
          <rect x="1064" y="256" width="12" height="4" fill="#b9341a" />
          <rect x="1067" y="250" width="6" height="6" fill="#fff4e0" />
          <rect x="1068" y="246" width="4" height="4" fill="#ff7a2f" />
        </g>
      </svg>

      {/* Main centered volcano island */}
      <svg
        viewBox="0 0 480 272"
        preserveAspectRatio="xMidYMax meet"
        className="kb-volcano-svg"
        shapeRendering="crispEdges"
        role="img"
        aria-label={`${cleared} of ${KABLOOM_ROUNDS} rounds climbed`}
      >
        {/* Starfield */}
        <g fill="#fff4e0">
          <rect x="26" y="18" width="2" height="2" opacity="0.6" />
          <rect x="64" y="34" width="2" height="2" opacity="0.7" />
          <rect x="102" y="14" width="3" height="3" opacity="0.8" />
          <rect x="148" y="28" width="2" height="2" opacity="0.55" />
          <rect x="186" y="12" width="2" height="2" opacity="0.85" />
          <rect x="228" y="22" width="2" height="2" opacity="0.7" />
          <rect x="272" y="10" width="2" height="2" opacity="0.9" />
          <rect x="314" y="20" width="2" height="2" opacity="0.7" />
          <rect x="358" y="14" width="2" height="2" opacity="0.85" />
          <rect x="402" y="28" width="2" height="2" opacity="0.65" />
          <rect x="446" y="18" width="3" height="3" opacity="0.75" />
        </g>

        {/* Crescent moon on start, glowing sun + birds during climb */}
        {nightMode ? (
          <path d="M168 58a12 12 0 1 0 12 14 9 9 0 1 1-12-14z" fill="#ffe699" />
        ) : (
          <g>
            <circle cx="344" cy="128" r="20" fill="#ffe699" opacity="0.22" />
            <circle cx="344" cy="128" r="13" fill="#fff0b3" />
            {/* Distant birds */}
            <path d="M312 104l3 2 3-2M326 98l2 2 2-2M336 106l2 2 2-2" fill="none" stroke="#1e1428" strokeWidth="1.2" />
          </g>
        )}

        {/* Pixel clouds */}
        <g fill={nightMode ? '#4a3260' : '#f4b488'} opacity={nightMode ? 0.85 : 0.92}>
          <rect x="108" y="68" width="32" height="4" />
          <rect x="116" y="64" width="16" height="4" />
          <rect x="318" y="72" width="36" height="4" />
          <rect x="328" y="68" width="18" height="4" />
          <rect x="74" y="102" width="26" height="4" />
          <rect x="364" y="96" width="28" height="4" />
        </g>

        {/* Sleeping Zzz or smoke puffs */}
        {nightMode ? (
          <g fill="#fff4e0" fontFamily="monospace" fontSize="11" fontWeight="bold">
            <text x="272" y="34">Z</text>
            <text x="260" y="44" fontSize="9">
              z
            </text>
          </g>
        ) : (
          !over && (
            <g fill="#cbb8cf" opacity="0.85">
              <rect x="236" y="36" width="8" height="5" />
              <rect x="242" y="26" width="10" height="5" />
              <rect x="234" y="16" width="6" height="4" />
            </g>
          )
        )}

        {/* Eruption on timeout/loss */}
        {over && cleared < KABLOOM_ROUNDS && (
          <g className="kabloom-erupt" fill="#ff7a2f">
            <rect x="220" y="24" width="16" height="16" />
            <rect x="234" y="14" width="16" height="16" fill="#ffc94d" />
            <rect x="246" y="26" width="14" height="14" />
            <rect x="210" y="34" width="8" height="8" fill="#ffc94d" />
            <rect x="262" y="32" width="8" height="8" fill="#ffc94d" />
          </g>
        )}

        {/* Tall volcano cone */}
        <path d="M138 206 L210 46 H270 L342 206 Z" fill="#6b5566" stroke="#1e1428" strokeWidth="2.5" strokeLinejoin="round" />
        {/* Rocky pixel shading on volcano */}
        <path d="M214 50 L182 140 L212 132 L226 168 L266 154 L288 184 L334 202 L268 50 Z" fill="#594455" opacity="0.65" />
        {/* Craggy crater rim */}
        <rect x="208" y="44" width="12" height="6" fill="#594455" />
        <rect x="258" y="44" width="14" height="6" fill="#594455" />

        {/* Snowy left ridge & ski-lift */}
        <path d="M138 206 L198 92 L212 106 L198 128 L206 148 L186 206 Z" fill="#e6eef7" />
        <path d="M148 206 L198 108 L206 120 L194 146 L200 164 L182 206 Z" fill="#c2d4e8" />
        {/* Ski-lift cable, top hut, 3 lift chairs, and base chalet */}
        <line x1="164" y1="184" x2="206" y2="96" stroke="#1e1428" strokeWidth="1.5" />
        <rect x="194" y="90" width="18" height="12" fill="#8c5a2b" stroke="#1e1428" strokeWidth="1.5" />
        <rect x="192" y="88" width="22" height="4" fill="#fff4e0" stroke="#1e1428" strokeWidth="1" />
        <rect x="186" y="122" width="8" height="8" fill="#3a86a8" stroke="#1e1428" strokeWidth="1" />
        <rect x="176" y="142" width="8" height="8" fill="#b9341a" stroke="#1e1428" strokeWidth="1" />
        <rect x="166" y="162" width="8" height="8" fill="#ffc94d" stroke="#1e1428" strokeWidth="1" />
        {/* Base ski chalet */}
        <rect x="150" y="182" width="26" height="18" fill="#7a4c28" stroke="#1e1428" strokeWidth="1.5" />
        <path d="M146 182 L163 170 L180 182 Z" fill="#8c5a2b" stroke="#1e1428" strokeWidth="1.5" />
        <rect x="155" y="188" width="5" height="5" fill="#ffc94d" />
        <rect x="165" y="188" width="5" height="12" fill="#2b1b3d" />

        {/* Grassy lower volcano slopes */}
        <path d="M168 206 L194 152 L222 162 L248 148 L278 164 L306 142 L344 206 Z" fill="#469652" />
        <path d="M184 206 L204 168 L236 178 L266 164 L298 180 L330 206 Z" fill="#5cae62" opacity="0.6" />
        {/* Slope boulders & pine trees */}
        <rect x="272" y="178" width="8" height="6" fill="#4b3a4a" />
        <path d="M294 176l4-10 4 10zM316 184l4-10 4 10zM204 188l4-8 4 8z" fill="#2d6e3a" />

        {/* Glowing branching lava rivers */}
        <path d="M214 48h10l-8 26 6 24-10 38-8 68h-9l9-70 10-36-6-24Z" fill="#ff7a2f" />
        <path d="M256 48h10l7 26-7 24 12 38 14 68h-10l-12-66-10-38 7-26Z" fill="#ff7a2f" />
        <path d="M262 128l28 24-6 6-26-22z" fill="#ff7a2f" />
        <path d="M217 48h4l-6 24 4 24-8 38-6 64h-4l6-64 8-38-4-24Z" fill="#ffc94d" />
        <path d="M259 48h4l5 24-5 24 10 38 10 64h-4l-10-64-9-38 5-24Z" fill="#ffc94d" />

        {/* Volcano face */}
        <rect x="221" y="76" width="6" height="3" fill="#e58a8a" opacity="0.75" />
        <rect x="253" y="76" width="6" height="3" fill="#e58a8a" opacity="0.75" />
        {nightMode ? (
          <g fill="#1e1428">
            <rect x="225" y="68" width="8" height="2.5" />
            <rect x="247" y="68" width="8" height="2.5" />
            <rect x="237" y="79" width="6" height="2.5" />
          </g>
        ) : mood.sky === 'angry' ? (
          <g fill="#1e1428">
            <rect x="226" y="66" width="7" height="4.5" />
            <rect x="247" y="66" width="7" height="4.5" />
            <rect x="233" y="78" width="14" height="5" />
          </g>
        ) : cleared === KABLOOM_ROUNDS ? (
          <g fill="#1e1428">
            <path d="M225 70l4-4 4 4M247 70l4-4 4 4" fill="none" stroke="#1e1428" strokeWidth="2" />
            <path d="M234 78c3 4 9 4 12 0" fill="none" stroke="#1e1428" strokeWidth="2" />
          </g>
        ) : (
          <g fill="#1e1428">
            <rect x="227" y="67" width="6" height="3.5" />
            <rect x="247" y="67" width="6" height="3.5" />
            <rect x="235" y="79" width="10" height="2.5" />
          </g>
        )}

        {/* Dotted zig-zag trail & wooden plank ledges */}
        <polyline
          points={LEDGES.map((l) => `${l.x + l.w / 2},${l.y}`).join(' ')}
          fill="none"
          stroke="#faedc1"
          strokeWidth="1.5"
          strokeDasharray="2 3"
          opacity="0.85"
        />
        {LEDGES.map((l, i) => (
          <rect
            key={i}
            x={l.x}
            y={l.y}
            width={l.w}
            height="4"
            fill={i < cleared ? '#ff7a2f' : '#c88e50'}
            stroke="#1e1428"
            strokeWidth="1.2"
          />
        ))}
        {cleared === KABLOOM_ROUNDS && (
          <path d="M240 46V24l16 6-16 6" fill="#ffc94d" stroke="#fff4e0" strokeWidth="1.5" />
        )}

        {/* Pixel climber */}
        <g
          className="kabloom-climber"
          style={{ transform: `translate(${climberPos.x + climberPos.w / 2 - 5}px, ${climberPos.y - 16}px)` }}
        >
          {/* Red cap */}
          <rect x="1" y="0" width="8" height="3" fill="#b9341a" stroke="#1e1428" strokeWidth="1" />
          {/* Head */}
          <rect x="2" y="3" width="6" height="4" fill="#ffd9b3" stroke="#1e1428" strokeWidth="1" />
          {/* Shirt */}
          <rect x="1" y="7" width="8" height="5" fill="#fff4e0" stroke="#1e1428" strokeWidth="1" />
          {/* Pants */}
          <rect x="2" y="12" width="2.5" height="4" fill="#2b1b3d" />
          <rect x="5.5" y="12" width="2.5" height="4" fill="#2b1b3d" />
        </g>

        {/* Main green island & stepped sandy beach */}
        <path d="M40 230 L64 202 H416 L440 230 Z" fill="#469652" />
        <path d="M58 206 L64 202 H416 L422 206 Z" fill="#63b568" />
        <path d="M32 238 L40 230 H440 L448 238 Z" fill="#f0d9a0" />
        <rect x="32" y="236" width="416" height="3" fill="#d9bc7c" />

        {/* Sea water at base */}
        <rect x="0" y="239" width="480" height="33" fill="#233a57" />
        <rect x="0" y="239" width="480" height="4" fill="#284b70" />

        {/* Sea wave highlights & sun reflection */}
        <g fill="#4d79a3">
          <rect x="28" y="248" width="14" height="2" />
          <rect x="122" y="258" width="18" height="2" />
          <rect x="236" y="252" width="14" height="2" />
          <rect x="364" y="260" width="16" height="2" />
          <rect x="444" y="248" width="14" height="2" />
        </g>
        {!nightMode && (
          <g fill="#f4b488" opacity="0.8">
            <rect x="336" y="244" width="16" height="2" />
            <rect x="339" y="250" width="10" height="2" />
            <rect x="341" y="256" width="6" height="2" />
            <rect x="338" y="262" width="12" height="2" />
          </g>
        )}

        {/* Left pier & sailboats */}
        <g>
          <rect x="26" y="234" width="22" height="3" fill="#8c5a2b" />
          <rect x="30" y="237" width="3" height="5" fill="#6e472b" />
          <rect x="42" y="237" width="3" height="5" fill="#6e472b" />
          {/* Left sailboat */}
          <path d="M12 246h16l-3 5H15z" fill="#8c5a2b" />
          <path d="M20 233v13h9z" fill="#fff4e0" />
          {/* Right boat */}
          <path d="M446 244h16l-3 5h-10z" fill="#8c5a2b" />
          <path d="M454 232v12h-8z" fill="#fff4e0" />
        </g>

        {/* Left windmill & fenced crop patch */}
        <g>
          <rect x="72" y="182" width="12" height="24" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M71 182l7-7 7 7z" fill="#b9341a" stroke="#1e1428" strokeWidth="1.2" />
          <line x1="67" y1="175" x2="89" y2="197" stroke="#fff4e0" strokeWidth="2" />
          <line x1="89" y1="175" x2="67" y2="197" stroke="#fff4e0" strokeWidth="2" />
          {/* Fenced patch */}
          <rect x="50" y="212" width="20" height="12" fill="#6e472b" stroke="#1e1428" strokeWidth="1" />
          <rect x="53" y="214" width="14" height="8" fill="#5cae62" />
        </g>

        {/* Village cottages (left, center, right) */}
        <g>
          {/* Cottage 1 */}
          <rect x="92" y="204" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M90 204l11-8 11 8z" fill="#c44536" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="99" y="212" width="4" height="8" fill="#6e472b" />
          <rect x="94" y="208" width="3" height="3" fill="#ffc94d" />
          {/* Cottage 2 */}
          <rect x="120" y="214" width="18" height="14" fill="#fff4e0" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M118 214l11-8 11 8z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="126" y="220" width="4" height="8" fill="#ffc94d" />
          {/* Cottage 3 (teal) */}
          <rect x="158" y="206" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M156 206l11-8 11 8z" fill="#2e9e8b" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="165" y="214" width="4" height="8" fill="#6e472b" />
          {/* Cottage 4 */}
          <rect x="190" y="204" width="18" height="15" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M188 204l11-8 11 8z" fill="#d99b52" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="197" y="211" width="4" height="8" fill="#2b1b3d" />
          {/* Market stall */}
          <rect x="220" y="214" width="24" height="11" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="218" y="210" width="28" height="4" fill="#b9341a" stroke="#1e1428" strokeWidth="1" />
          <rect x="224" y="210" width="4" height="4" fill="#fff4e0" />
          <rect x="232" y="210" width="4" height="4" fill="#fff4e0" />
          <rect x="240" y="210" width="4" height="4" fill="#fff4e0" />
          {/* Cottage 5 (blue) */}
          <rect x="284" y="206" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M282 206l11-8 11 8z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="291" y="214" width="4" height="8" fill="#ffc94d" />
          {/* Cottage 6 (red roof) */}
          <rect x="336" y="208" width="20" height="15" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M334 208l12-9 12 9z" fill="#c44536" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="344" y="215" width="4" height="8" fill="#6e472b" />
          <rect x="339" y="212" width="3" height="3" fill="#ffc94d" />
        </g>

        {/* Festival bunting across the village */}
        <g>
          <path d="M108 202 Q140 212 174 202 Q208 212 248 202 Q288 212 338 204" fill="none" stroke="#2b1b3d" strokeWidth="1" />
          <rect x="122" y="205" width="3" height="3" fill="#ff7a2f" />
          <rect x="138" y="207" width="3" height="3" fill="#ffc94d" />
          <rect x="154" y="205" width="3" height="3" fill="#3a86a8" />
          <rect x="190" y="205" width="3" height="3" fill="#b9341a" />
          <rect x="206" y="207" width="3" height="3" fill="#ffc94d" />
          <rect x="224" y="205" width="3" height="3" fill="#5cae62" />
          <rect x="262" y="205" width="3" height="3" fill="#ff7a2f" />
          <rect x="280" y="207" width="3" height="3" fill="#ffc94d" />
          <rect x="312" y="206" width="3" height="3" fill="#b9341a" />
        </g>

        {/* Palm trees & coastal bushes */}
        <g>
          <rect x="378" y="196" width="8" height="16" fill="#2d6e3a" />
          <rect x="394" y="202" width="6" height="12" fill="#2d6e3a" />
          <rect x="114" y="220" width="2" height="10" fill="#6e472b" />
          <path d="M108 220h14l-7-4z" fill="#469652" />
          <rect x="370" y="220" width="2" height="10" fill="#6e472b" />
          <path d="M364 220h14l-7-4z" fill="#469652" />
        </g>
      </svg>

      {!started && !over && (
        <div className="kb-banners">
          <div className="kb-signpost" aria-hidden="true" />
          <div className="kb-banners__stack">
            <span className="kb-banner-red">EVERY ANSWER ONLY ONCE</span>
            <span className="kb-banner-gold">
              <svg width="14" height="14" viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
                <rect x="2" y="3" width="10" height="9" fill="#fff4e0" stroke="#2b1b3d" strokeWidth="1.5" />
                <rect x="2" y="3" width="10" height="3" fill="#943513" />
              </svg>
              <span className="kb-banner-gold__eyebrow">TODAY&apos;S THEME</span> {category}
            </span>
          </div>
        </div>
      )}
      {started && readSec > 0 && !over && (
        <div className="kb-reading-pill" role="timer">
          Getting to a safe distance... {readSec}
        </div>
      )}
    </div>
  )
}
