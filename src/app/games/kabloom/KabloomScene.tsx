'use client'

/**
 * Pixel-art world and volcano island scene for Kabloom. Renders the full-bleed sky, dithered horizon, continuous
 * full-width island and sandy beach, tall volcano with snowy ski-lift, branching lava rivers, expressive face,
 * zigzag trail, climber, windmill, village cottages with chimney smoke and bunting, market stall, and sea.
 */

export type KabloomSkyMood = 'night' | 'sunset' | 'angry' | 'golden' | 'lava'

const TRAIL: ReadonlyArray<{ x: number; y: number; w: number }> = [
  { x: 184, y: 176, w: 26 },
  { x: 266, y: 162, w: 26 },
  { x: 200, y: 148, w: 26 },
  { x: 262, y: 134, w: 24 },
  { x: 204, y: 120, w: 24 },
  { x: 254, y: 106, w: 24 },
  { x: 218, y: 92, w: 26 },
]

/**
 * Returns 1 ledge per round, spread evenly along the trail as kabloom.io does when a day has more rounds than ledges.
 */
function ledgesFor(rounds: number) {
  return Array.from({ length: rounds }, (_, i) => {
    const at = (i / (rounds - 1)) * (TRAIL.length - 1)
    const a = TRAIL[Math.floor(at)]!
    const b = TRAIL[Math.ceil(at)]!
    const mix = (p: number, q: number) => Math.round(p + (q - p) * (at % 1))
    return { x: mix(a.x, b.x), y: mix(a.y, b.y), w: mix(a.w, b.w) }
  })
}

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
  waiting,
  over,
  cleared,
  rounds,
  metres,
  mood,
  readSec,
  category,
}: {
  started: boolean
  waiting: boolean
  over: boolean
  cleared: number
  rounds: number
  /** A metres day never erupts: the volcano is calm at the end whatever was missed. */
  metres: boolean
  mood: { sky: KabloomSkyMood; quake: 0 | 1 | 2 | 3 }
  readSec: number
  category: string
}) {
  const nightMode = !started && !waiting && !over
  const happyFace = waiting || (over && (metres || cleared === rounds))
  const pal = SKY_PALETTE[mood.sky]
  const ledges = ledgesFor(rounds)
  const climberPos = cleared > 0 ? ledges[cleared - 1]! : { x: 118, y: 198, w: 16 }

  return (
    <div className={`kb-scene${mood.quake >= 2 ? ` kb-stage--quake-${mood.quake}` : ''}`}>
      {/* Full-width sky, dithered horizon, continuous coastal island/beach, and sea */}
      <svg
        viewBox="0 0 1280 280"
        preserveAspectRatio="xMidYMax slice"
        className="kb-outer-world"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="kb-sky-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={pal.top} />
            <stop offset="48%" stopColor={pal.mid} />
            <stop offset="80%" stopColor={pal.low} />
            <stop offset="100%" stopColor={pal.horizon} />
          </linearGradient>
          <pattern id="kb-dither" width="4" height="4" patternUnits="userSpaceOnUse">
            <rect x="0" y="0" width="2" height="2" fill={pal.horizon} />
            <rect x="2" y="2" width="2" height="2" fill={pal.horizon} />
          </pattern>
        </defs>
        <rect x="0" y="0" width="1280" height="214" fill="url(#kb-sky-grad)" />
        <rect x="0" y="190" width="1280" height="14" fill="url(#kb-dither)" opacity="0.55" />
        <rect x="0" y="204" width="1280" height="10" fill={pal.horizon} opacity="0.85" />

        {/* Twinkling stars across the wide sky */}
        <g fill="#fff4e0">
          <rect x="48" y="22" width="3" height="3" opacity="0.7" />
          <rect x="122" y="48" width="2" height="2" opacity="0.6" />
          <rect x="198" y="18" width="3" height="3" opacity="0.8" />
          <rect x="276" y="64" width="2" height="2" opacity="0.55" />
          <rect x="348" y="34" width="2" height="2" opacity="0.75" />
          <rect x="420" y="52" width="2" height="2" opacity="0.65" />
          <rect x="860" y="46" width="2" height="2" opacity="0.7" />
          <rect x="920" y="28" width="3" height="3" opacity="0.75" />
          <rect x="996" y="54" width="2" height="2" opacity="0.6" />
          <rect x="1064" y="16" width="3" height="3" opacity="0.85" />
          <rect x="1142" y="42" width="2" height="2" opacity="0.7" />
          <rect x="1214" y="24" width="3" height="3" opacity="0.65" />
          <path d="M168 38h2v6h-2zM166 40h6v2h-6z" opacity="0.85" />
          <path d="M1088 34h2v6h-2zM1086 36h6v2h-6z" opacity="0.9" />
        </g>

        {/* Distant clouds on wide viewports */}
        <g fill={nightMode ? '#442c58' : '#f4b488'} opacity={nightMode ? 0.78 : 0.85}>
          <rect x="96" y="84" width="48" height="6" />
          <rect x="108" y="78" width="24" height="6" />
          <rect x="292" y="110" width="38" height="5" />
          <rect x="944" y="102" width="42" height="5" />
          <rect x="1084" y="76" width="52" height="6" />
          <rect x="1096" y="70" width="28" height="6" />
        </g>

        {/* Distant sea horizon & rocky islets behind the wide island */}
        <rect x="0" y="210" width="1280" height="8" fill="#233a57" />
        <g fill="#5e6472">
          <path d="M84 210l12-16 14 6 10 10z" />
          <path d="M1156 210l14-18 16 8 8 10z" />
        </g>

        {/* Continuous green island & sandy beach extending full width on desktop */}
        <path d="M0 214 H1280 V236 H0 Z" fill="#469652" />
        <path d="M0 214 H1280 V218 H0 Z" fill="#63b568" />
        {/* Left & right coastal trees, cottages, and rocks */}
        <g>
          <rect x="64" y="198" width="12" height="16" fill="#2d6e3a" />
          <rect x="86" y="202" width="10" height="12" fill="#3a8646" />
          <rect x="148" y="204" width="22" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M144 204l15-10 15 10z" fill="#c44536" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="157" y="212" width="5" height="8" fill="#6e472b" />
          <rect x="224" y="200" width="10" height="14" fill="#2d6e3a" />
          <rect x="242" y="204" width="8" height="10" fill="#3a8646" />
          <rect x="316" y="202" width="20" height="14" fill="#fff4e0" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M312 202l14-9 14 9z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.5" />

          <rect x="944" y="202" width="20" height="14" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M940 202l14-9 14 9z" fill="#2e9e8b" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="1032" y="198" width="12" height="16" fill="#2d6e3a" />
          <rect x="1056" y="202" width="10" height="12" fill="#3a8646" />
          <rect x="1116" y="204" width="22" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.5" />
          <path d="M1112 204l15-10 15 10z" fill="#c44536" stroke="#1e1428" strokeWidth="1.5" />
          <rect x="1125" y="212" width="5" height="8" fill="#6e472b" />
          <rect x="1192" y="198" width="12" height="16" fill="#2d6e3a" />
        </g>

        {/* Continuous sandy beach */}
        <rect x="0" y="236" width="1280" height="9" fill="#f0d9a0" />
        <rect x="0" y="242" width="1280" height="3" fill="#d9bc7c" />

        {/* Sea water at base */}
        <rect x="0" y="245" width="1280" height="35" fill="#233a57" />
        <rect x="0" y="245" width="1280" height="4" fill="#284b70" />

        {/* Distant sea waves, buoys, and ships */}
        <g fill="#4d79a3">
          <rect x="78" y="256" width="16" height="2" />
          <rect x="176" y="268" width="20" height="2" />
          <rect x="292" y="254" width="14" height="2" />
          <rect x="984" y="256" width="18" height="2" />
          <rect x="1102" y="268" width="22" height="2" />
          <rect x="1210" y="252" width="14" height="2" />
        </g>
        <g>
          <rect x="136" y="266" width="12" height="4" fill="#b9341a" />
          <rect x="139" y="260" width="6" height="6" fill="#fff4e0" />
          <rect x="140" y="256" width="4" height="4" fill="#ff7a2f" />
          <rect x="1156" y="262" width="12" height="4" fill="#b9341a" />
          <rect x="1159" y="256" width="6" height="6" fill="#fff4e0" />
          <rect x="1160" y="252" width="4" height="4" fill="#ff7a2f" />
          {/* Right sailboat */}
          <path d="M1238 256h20l-4 6h-12z" fill="#8c5a2b" />
          <path d="M1248 240v16h10z" fill="#fff4e0" />
        </g>
      </svg>

      {/* Main centered volcano & village */}
      <svg
        viewBox="0 0 480 280"
        preserveAspectRatio="xMidYMax meet"
        className="kb-volcano-svg"
        shapeRendering="crispEdges"
        role="img"
        aria-label={`${cleared} of ${rounds} rounds climbed`}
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
          <path d="M148 54a13 13 0 1 0 13 15 10 10 0 1 1-13-15z" fill="#ffe699" />
        ) : (
          <g>
            <circle cx="352" cy="126" r="22" fill="#ffe699" opacity="0.22" />
            <circle cx="352" cy="126" r="14" fill="#fff0b3" />
            <path d="M312 102l3 2 3-2M326 96l2 2 2-2M336 104l2 2 2-2" fill="none" stroke="#1e1428" strokeWidth="1.2" />
          </g>
        )}

        {/* Pixel clouds */}
        <g fill={nightMode ? '#4a3260' : '#f4b488'} opacity={nightMode ? 0.85 : 0.92}>
          <rect x="92" y="66" width="36" height="4" />
          <rect x="102" y="62" width="16" height="4" />
          <rect x="326" y="70" width="40" height="4" />
          <rect x="338" y="66" width="18" height="4" />
          <rect x="54" y="102" width="28" height="4" />
          <rect x="372" y="96" width="30" height="4" />
        </g>

        {/* Sleeping Zzz or smoke puffs */}
        {nightMode ? (
          <g fill="#fff4e0" fontFamily="monospace" fontSize="11" fontWeight="bold">
            <text x="274" y="28">
              Z
            </text>
            <text x="260" y="38" fontSize="9">
              z
            </text>
          </g>
        ) : (
          !over && (
            <g fill="#cbb8cf" opacity="0.85">
              <rect x="236" y="32" width="8" height="5" />
              <rect x="242" y="22" width="10" height="5" />
              <rect x="234" y="12" width="6" height="4" />
            </g>
          )
        )}

        {/* Eruption on timeout/loss */}
        {over && !metres && cleared < rounds && (
          <g className="kabloom-erupt" fill="#ff7a2f">
            <rect x="220" y="20" width="16" height="16" />
            <rect x="234" y="10" width="16" height="16" fill="#ffc94d" />
            <rect x="246" y="22" width="14" height="14" />
            <rect x="210" y="30" width="8" height="8" fill="#ffc94d" />
            <rect x="262" y="28" width="8" height="8" fill="#ffc94d" />
          </g>
        )}

        {/* Tall volcano cone */}
        <path
          d="M124 214 L204 42 H276 L356 214 Z"
          fill="#6b5566"
          stroke="#1e1428"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M210 46 L176 142 L210 134 L226 172 L268 158 L292 188 L346 210 L272 46 Z"
          fill="#594455"
          opacity="0.65"
        />
        {/* Craggy crater rim */}
        <rect x="202" y="40" width="14" height="7" fill="#594455" />
        <rect x="262" y="40" width="16" height="7" fill="#594455" />

        {/* Snowy left ridge & ski-lift */}
        <path d="M124 214 L194 90 L210 104 L194 128 L204 148 L180 214 Z" fill="#e6eef7" />
        <path d="M136 214 L194 106 L204 118 L190 146 L196 164 L176 214 Z" fill="#c2d4e8" />
        <line x1="158" y1="184" x2="204" y2="94" stroke="#1e1428" strokeWidth="1.5" />
        <rect x="192" y="88" width="18" height="12" fill="#8c5a2b" stroke="#1e1428" strokeWidth="1.5" />
        <rect x="190" y="86" width="22" height="4" fill="#fff4e0" stroke="#1e1428" strokeWidth="1" />
        <rect x="184" y="120" width="8" height="8" fill="#3a86a8" stroke="#1e1428" strokeWidth="1" />
        <rect x="174" y="140" width="8" height="8" fill="#b9341a" stroke="#1e1428" strokeWidth="1" />
        <rect x="164" y="160" width="8" height="8" fill="#ffc94d" stroke="#1e1428" strokeWidth="1" />
        {/* Base ski chalet */}
        <rect x="142" y="182" width="28" height="18" fill="#7a4c28" stroke="#1e1428" strokeWidth="1.5" />
        <path d="M138 182 L156 170 L174 182 Z" fill="#8c5a2b" stroke="#1e1428" strokeWidth="1.5" />
        <rect x="148" y="188" width="5" height="5" fill="#ffc94d" />
        <rect x="159" y="188" width="5" height="12" fill="#2b1b3d" />

        {/* Grassy lower volcano slopes */}
        <path d="M160 214 L190 152 L220 162 L248 148 L280 164 L310 142 L356 214 Z" fill="#469652" />
        <path d="M178 214 L202 168 L236 178 L268 164 L302 180 L340 214 Z" fill="#5cae62" opacity="0.6" />
        <rect x="276" y="178" width="8" height="6" fill="#4b3a4a" />
        <path d="M298 176l4-10 4 10zM320 184l4-10 4 10zM204 188l4-8 4 8z" fill="#2d6e3a" />

        {/* Glowing branching lava rivers */}
        <path d="M210 44h10l-8 26 6 26-10 40-8 76h-9l9-78 10-38-6-26Z" fill="#ff7a2f" />
        <path d="M258 44h10l7 26-7 26 12 40 14 76h-10l-12-74-10-40 7-26Z" fill="#ff7a2f" />
        <path d="M264 128l30 24-6 6-28-22z" fill="#ff7a2f" />
        <path d="M213 44h4l-6 24 4 26-8 40-6 72h-4l6-72 8-40-4-26Z" fill="#ffc94d" />
        <path d="M261 44h4l5 24-5 26 10 40 10 72h-4l-10-72-9-40 5-26Z" fill="#ffc94d" />

        {/* Volcano face */}
        <rect x="220" y="74" width="6" height="3" fill="#e58a8a" opacity="0.75" />
        <rect x="254" y="74" width="6" height="3" fill="#e58a8a" opacity="0.75" />
        {nightMode ? (
          <g fill="#1e1428">
            <rect x="224" y="65" width="8" height="2.5" />
            <rect x="248" y="65" width="8" height="2.5" />
            <rect x="237" y="76" width="6" height="2.5" />
          </g>
        ) : happyFace ? (
          <g fill="#1e1428">
            <path d="M224 67l4-4 4 4M248 67l4-4 4 4" fill="none" stroke="#1e1428" strokeWidth="2.2" />
            <path d="M233 75c3 5 11 5 14 0" fill="none" stroke="#1e1428" strokeWidth="2.2" />
          </g>
        ) : mood.sky === 'angry' ? (
          <g fill="#1e1428">
            <rect x="225" y="63" width="7" height="4.5" />
            <rect x="248" y="63" width="7" height="4.5" />
            <rect x="233" y="75" width="14" height="5" />
          </g>
        ) : (
          <g fill="#1e1428">
            <rect x="226" y="64" width="6" height="3.5" />
            <rect x="248" y="64" width="6" height="3.5" />
            <rect x="235" y="76" width="10" height="2.5" />
          </g>
        )}

        {/* Dotted zig-zag trail & wooden plank ledges */}
        <polyline
          points={ledges.map((l) => `${l.x + l.w / 2},${l.y}`).join(' ')}
          fill="none"
          stroke="#faedc1"
          strokeWidth="1.5"
          strokeDasharray="2 3"
          opacity="0.85"
        />
        {ledges.map((l, i) => (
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
        {cleared === rounds && <path d="M240 42V20l16 6-16 6" fill="#ffc94d" stroke="#fff4e0" strokeWidth="1.5" />}

        {/* Pixel climber */}
        <g
          className="kabloom-climber"
          style={{ transform: `translate(${climberPos.x + climberPos.w / 2 - 5}px, ${climberPos.y - 16}px)` }}
        >
          <rect x="1" y="0" width="8" height="3" fill="#b9341a" stroke="#1e1428" strokeWidth="1" />
          <rect x="2" y="3" width="6" height="4" fill="#ffd9b3" stroke="#1e1428" strokeWidth="1" />
          <rect x="1" y="7" width="8" height="5" fill="#fff4e0" stroke="#1e1428" strokeWidth="1" />
          <rect x="2" y="12" width="2.5" height="4" fill="#2b1b3d" />
          <rect x="5.5" y="12" width="2.5" height="4" fill="#2b1b3d" />
        </g>

        {/* Full-width green island & sandy beach in the central 480-wide frame */}
        <rect x="0" y="214" width="480" height="22" fill="#469652" />
        <rect x="0" y="214" width="480" height="4" fill="#63b568" />
        <rect x="0" y="236" width="480" height="9" fill="#f0d9a0" />
        <rect x="0" y="242" width="480" height="3" fill="#d9bc7c" />

        {/* Sea water at base */}
        <rect x="0" y="245" width="480" height="35" fill="#233a57" />
        <rect x="0" y="245" width="480" height="4" fill="#284b70" />

        {/* Sea wave highlights & sun reflection */}
        <g fill="#4d79a3">
          <rect x="28" y="256" width="14" height="2" />
          <rect x="122" y="266" width="18" height="2" />
          <rect x="236" y="258" width="14" height="2" />
          <rect x="364" y="268" width="16" height="2" />
          <rect x="444" y="256" width="14" height="2" />
        </g>
        {!nightMode && (
          <g fill="#f4b488" opacity="0.85">
            <rect x="344" y="250" width="16" height="2" />
            <rect x="347" y="256" width="10" height="2" />
            <rect x="349" y="262" width="6" height="2" />
            <rect x="346" y="268" width="12" height="2" />
          </g>
        )}

        {/* Left windmill & fenced crop patch */}
        <g>
          <rect x="52" y="184" width="12" height="26" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M51 184l7-7 7 7z" fill="#b9341a" stroke="#1e1428" strokeWidth="1.2" />
          <line x1="47" y1="177" x2="69" y2="199" stroke="#fff4e0" strokeWidth="2" />
          <line x1="69" y1="177" x2="47" y2="199" stroke="#fff4e0" strokeWidth="2" />
          <rect x="28" y="216" width="22" height="12" fill="#6e472b" stroke="#1e1428" strokeWidth="1" />
          <rect x="31" y="218" width="16" height="8" fill="#5cae62" />
        </g>

        {/* Village cottages, chimney smoke, market stall, and villagers */}
        <g>
          {/* Chimney smoke puffs */}
          <g fill="#cbb8cf" opacity="0.7">
            <rect x="92" y="190" width="4" height="4" />
            <rect x="95" y="183" width="3" height="3" />
            <rect x="366" y="192" width="4" height="4" />
            <rect x="369" y="185" width="3" height="3" />
          </g>
          {/* Cottage 1 */}
          <rect x="82" y="206" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M80 206l11-8 11 8z" fill="#c44536" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="89" y="214" width="4" height="8" fill="#6e472b" />
          <rect x="84" y="210" width="3" height="3" fill="#ffc94d" />
          {/* Cottage 2 */}
          <rect x="112" y="218" width="18" height="14" fill="#fff4e0" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M110 218l11-8 11 8z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="118" y="224" width="4" height="8" fill="#ffc94d" />
          {/* Cottage 3 (teal) */}
          <rect x="150" y="208" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M148 208l11-8 11 8z" fill="#2e9e8b" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="157" y="216" width="4" height="8" fill="#6e472b" />
          {/* Cottage 4 */}
          <rect x="184" y="206" width="18" height="15" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M182 206l11-8 11 8z" fill="#d99b52" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="191" y="213" width="4" height="8" fill="#2b1b3d" />
          {/* Market stall */}
          <rect x="214" y="216" width="24" height="11" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="212" y="212" width="28" height="4" fill="#b9341a" stroke="#1e1428" strokeWidth="1" />
          <rect x="218" y="212" width="4" height="4" fill="#fff4e0" />
          <rect x="226" y="212" width="4" height="4" fill="#fff4e0" />
          <rect x="234" y="212" width="4" height="4" fill="#fff4e0" />
          {/* Villager & dog in square */}
          <rect x="252" y="218" width="4" height="4" fill="#ffd9b3" />
          <rect x="251" y="222" width="6" height="5" fill="#3a86a8" />
          <rect x="262" y="224" width="7" height="4" fill="#8c5a2b" />
          <rect x="268" y="222" width="3" height="3" fill="#8c5a2b" />
          {/* Cottage 5 (blue) */}
          <rect x="284" y="208" width="18" height="16" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M282 208l11-8 11 8z" fill="#3a86a8" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="291" y="216" width="4" height="8" fill="#ffc94d" />
          {/* Cottage 6 (red roof) */}
          <rect x="352" y="210" width="20" height="15" fill="#f2e2c4" stroke="#1e1428" strokeWidth="1.2" />
          <path d="M350 210l12-9 12 9z" fill="#c44536" stroke="#1e1428" strokeWidth="1.2" />
          <rect x="360" y="217" width="4" height="8" fill="#6e472b" />
          <rect x="355" y="214" width="3" height="3" fill="#ffc94d" />
        </g>

        {/* Festival bunting across the village */}
        <g>
          <path
            d="M100 204 Q134 214 168 204 Q202 214 242 204 Q282 214 352 206"
            fill="none"
            stroke="#2b1b3d"
            strokeWidth="1"
          />
          <rect x="116" y="207" width="3" height="3" fill="#ff7a2f" />
          <rect x="132" y="209" width="3" height="3" fill="#ffc94d" />
          <rect x="148" y="207" width="3" height="3" fill="#3a86a8" />
          <rect x="184" y="207" width="3" height="3" fill="#b9341a" />
          <rect x="200" y="209" width="3" height="3" fill="#ffc94d" />
          <rect x="218" y="207" width="3" height="3" fill="#5cae62" />
          <rect x="256" y="207" width="3" height="3" fill="#ff7a2f" />
          <rect x="274" y="209" width="3" height="3" fill="#ffc94d" />
          <rect x="318" y="208" width="3" height="3" fill="#b9341a" />
        </g>

        {/* Palm trees & coastal bushes */}
        <g>
          <rect x="392" y="198" width="8" height="16" fill="#2d6e3a" />
          <rect x="408" y="204" width="6" height="12" fill="#2d6e3a" />
          <rect x="104" y="224" width="2" height="10" fill="#6e472b" />
          <path d="M98 224h14l-7-4z" fill="#469652" />
          <rect x="382" y="224" width="2" height="10" fill="#6e472b" />
          <path d="M376 224h14l-7-4z" fill="#469652" />
        </g>
      </svg>

      {!started && !waiting && !over && (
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
