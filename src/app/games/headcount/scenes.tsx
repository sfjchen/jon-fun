/**
 * Renders original pixel-art SVG scenes for Headcount's front door, foyer, five party rooms, and night exterior
 * in the #15122b / #ffb547 / #ff4f8b / #8b7cff arcade palette.
 */

/** Renders brick wall mortar courses across a rectangular facade region. */
function BrickCourses({ x, y, width, rows }: { x: number; y: number; width: number; rows: number }) {
  return (
    <g fill="#c4bcad" opacity="0.7">
      {Array.from({ length: rows }, (_, i) => (
        <rect key={i} x={x} y={y + i * 10} width={width} height="1.5" />
      ))}
    </g>
  )
}

/** Renders the front-porch double-door scene for Headcount's start screen. */
export function DoorScene({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 260"
      preserveAspectRatio="xMidYMin slice"
      className={className}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Headcount party door"
    >
      {/* Night sky & trees on left */}
      <rect x="0" y="0" width="400" height="260" fill="#1e1a3c" />
      <rect x="0" y="0" width="56" height="92" fill="#110e24" />
      <rect x="8" y="14" width="2" height="2" fill="#f4ede4" />
      <rect x="38" y="20" width="2" height="2" fill="#f4ede4" />
      <rect x="0" y="54" width="38" height="34" fill="#1f6b43" />
      <rect x="26" y="60" width="28" height="28" fill="#165232" />
      <rect x="10" y="62" width="16" height="14" fill="#2f8f5b" />
      {/* Awning ceiling */}
      <rect x="54" y="0" width="346" height="24" fill="#b8b0a4" />
      <g stroke="#968e82" strokeWidth="2">
        <line x1="72" y1="0" x2="86" y2="24" />
        <line x1="106" y1="0" x2="116" y2="24" />
        <line x1="284" y1="0" x2="274" y2="24" />
        <line x1="318" y1="0" x2="304" y2="24" />
        <line x1="354" y1="0" x2="338" y2="24" />
      </g>
      {/* Left garage & wall */}
      <rect x="0" y="88" width="56" height="92" fill="#c8c0b4" />
      <BrickCourses x={0} y={92} width={54} rows={3} />
      <rect x="0" y="114" width="54" height="66" fill="#524d63" />
      <rect x="2" y="118" width="48" height="10" fill="#2c2648" />
      <rect x="6" y="120" width="10" height="6" fill="#ffb547" />
      <rect x="20" y="120" width="10" height="6" fill="#ffb547" />
      <rect x="34" y="120" width="10" height="6" fill="#ffb547" />
      <polygon points="10,110 42,110 54,180 0,180" fill="#ffb547" opacity="0.14" />
      <rect x="22" y="102" width="8" height="10" fill="#1e193d" />
      <rect x="24" y="104" width="4" height="6" fill="#ffe699" />
      {/* Main brick facade & right wing */}
      <rect x="54" y="24" width="290" height="156" fill="#ddd6c9" />
      <rect x="344" y="24" width="56" height="156" fill="#cfc8ba" />
      <BrickCourses x={56} y={28} width={286} rows={15} />
      <BrickCourses x={346} y={28} width={54} rows={15} />
      {/* Left warm window with 3 party silhouettes */}
      <rect x="70" y="42" width="68" height="72" fill="#15122b" />
      <rect x="74" y="46" width="60" height="64" fill="#ffb547" />
      <rect x="78" y="50" width="6" height="56" fill="#ffe09e" opacity="0.45" />
      <rect x="70" y="76" width="68" height="3" fill="#15122b" />
      <rect x="103" y="42" width="3" height="72" fill="#15122b" />
      <rect x="86" y="92" width="12" height="18" fill="#15122b" />
      <rect x="88" y="83" width="8" height="8" fill="#15122b" />
      <rect x="100" y="96" width="10" height="14" fill="#15122b" />
      <rect x="102" y="89" width="6" height="6" fill="#15122b" />
      <rect x="114" y="90" width="12" height="20" fill="#15122b" />
      <rect x="116" y="81" width="8" height="8" fill="#15122b" />
      {/* Right pink window with 2 party silhouettes & sparkles */}
      <rect x="262" y="42" width="68" height="72" fill="#15122b" />
      <rect x="266" y="46" width="60" height="64" fill="#ff4f8b" />
      <rect x="270" y="50" width="6" height="56" fill="#ffc4d9" opacity="0.4" />
      <rect x="262" y="76" width="68" height="3" fill="#15122b" />
      <rect x="295" y="42" width="3" height="72" fill="#15122b" />
      <rect x="280" y="60" width="3" height="3" fill="#f4ede4" />
      <rect x="314" y="54" width="3" height="3" fill="#f4ede4" />
      <rect x="292" y="84" width="2" height="2" fill="#ffe699" />
      <rect x="274" y="90" width="12" height="20" fill="#15122b" />
      <rect x="276" y="82" width="8" height="7" fill="#15122b" />
      <rect x="304" y="93" width="11" height="17" fill="#15122b" />
      <rect x="306" y="85" width="7" height="7" fill="#15122b" />
      {/* Far right tall window with 2 silhouettes */}
      <rect x="352" y="42" width="44" height="76" fill="#15122b" />
      <rect x="356" y="46" width="36" height="68" fill="#ffb547" />
      <rect x="352" y="78" width="44" height="3" fill="#15122b" />
      <rect x="373" y="42" width="3" height="76" fill="#15122b" />
      <rect x="359" y="96" width="12" height="18" fill="#15122b" />
      <rect x="361" y="88" width="8" height="7" fill="#15122b" />
      <rect x="377" y="95" width="12" height="19" fill="#15122b" />
      <rect x="379" y="87" width="8" height="7" fill="#15122b" />
      {/* Table with red cooler & Solo cups on left */}
      <rect x="70" y="148" width="48" height="6" fill="#7a4a2a" />
      <rect x="74" y="154" width="4" height="26" fill="#4f311b" />
      <rect x="110" y="154" width="4" height="26" fill="#4f311b" />
      <rect x="78" y="136" width="20" height="12" fill="#b91c1c" />
      <polygon points="102,138 110,138 108,148 104,148" fill="#e03131" />
      <polygon points="100,141 112,141 111,148 101,148" fill="#2563eb" opacity="0.65" />
      {/* Pink bike & hedge on right */}
      <rect x="306" y="164" width="12" height="14" fill="none" stroke="#94a3b8" strokeWidth="2" />
      <rect x="328" y="164" width="12" height="14" fill="none" stroke="#94a3b8" strokeWidth="2" />
      <polyline points="312,171 323,156 334,171" fill="none" stroke="#ff4f8b" strokeWidth="2.5" />
      <rect x="320" y="152" width="6" height="3" fill="#15122b" />
      <rect x="342" y="164" width="58" height="22" fill="#166534" />
      <rect x="346" y="160" width="8" height="4" fill="#22c55e" />
      <rect x="362" y="160" width="8" height="4" fill="#22c55e" />
      <rect x="378" y="160" width="8" height="4" fill="#22c55e" />
      {/* Wood door surround */}
      <rect x="142" y="20" width="116" height="160" fill="#6b4428" />
      <rect x="148" y="20" width="104" height="160" fill="#4f311b" />
      {/* Overhead porch light */}
      <rect x="198" y="0" width="4" height="16" fill="#15122b" />
      <rect x="190" y="14" width="20" height="12" fill="#1e193d" />
      <rect x="194" y="17" width="12" height="6" fill="#ffe699" />
      {/* Warm sidelight panes */}
      <g fill="#f0c878" className="hc-sidelight">
        <rect x="150" y="42" width="12" height="28" />
        <rect x="150" y="74" width="12" height="28" />
        <rect x="150" y="106" width="12" height="28" />
        <rect x="150" y="138" width="12" height="28" />
        <rect x="238" y="42" width="12" height="28" />
        <rect x="238" y="74" width="12" height="28" />
        <rect x="238" y="106" width="12" height="28" />
        <rect x="238" y="138" width="12" height="28" />
      </g>
      {/* Double doors */}
      <rect x="166" y="42" width="33" height="134" fill="#15122b" stroke="#0c0a1a" strokeWidth="2" />
      <rect x="201" y="42" width="33" height="134" fill="#15122b" stroke="#0c0a1a" strokeWidth="2" />
      <rect x="172" y="52" width="21" height="42" fill="#1e193d" />
      <rect x="207" y="52" width="21" height="42" fill="#1e193d" />
      <rect x="180" y="68" width="5" height="5" fill="#ffb547" />
      <rect x="215" y="68" width="5" height="5" fill="#ffb547" />
      <rect x="193" y="102" width="4" height="18" fill="#ffb547" />
      <rect x="203" y="102" width="4" height="18" fill="#ffb547" />
      <rect x="162" y="176" width="76" height="4" fill="#ffb547" />
      {/* Hanging diamond-glow sconces */}
      <g className="hc-sconce-glow">
        <polygon points="144,54 158,70 144,86 130,70" fill="#ffb547" opacity="0.28" />
        <polygon points="256,54 270,70 256,86 242,70" fill="#ffb547" opacity="0.28" />
      </g>
      <rect x="140" y="60" width="8" height="14" fill="#1e193d" />
      <rect x="142" y="63" width="4" height="8" fill="#ffe699" />
      <rect x="252" y="60" width="8" height="14" fill="#1e193d" />
      <rect x="254" y="63" width="4" height="8" fill="#ffe699" />
      {/* Potted plants + red cups */}
      <rect x="128" y="150" width="18" height="30" fill="#2c2648" />
      <rect x="135" y="130" width="4" height="20" fill="#5c3a21" />
      <rect x="129" y="114" width="16" height="16" fill="#2f9e59" />
      <polygon points="131,140 139,140 137,150 133,150" fill="#e03131" />
      <rect x="254" y="150" width="18" height="30" fill="#2c2648" />
      <rect x="261" y="130" width="4" height="20" fill="#5c3a21" />
      <rect x="255" y="114" width="16" height="16" fill="#2f9e59" />
      <polygon points="261,140 269,140 267,150 263,150" fill="#e03131" />
      {/* Delivery box */}
      <rect x="236" y="166" width="16" height="14" fill="#8c5a2b" />
      <line x1="244" y1="166" x2="244" y2="180" stroke="#5c3a21" strokeWidth="1.5" />
      {/* Stone tiled porch, light spill & welcome mat */}
      <rect x="0" y="180" width="400" height="80" fill="#5b546b" />
      <polygon points="154,180 246,180 288,260 112,260" fill="#a88c72" opacity="0.34" />
      <g stroke="#443e52" strokeWidth="1.5">
        <line x1="0" y1="196" x2="400" y2="196" />
        <line x1="0" y1="214" x2="400" y2="214" />
        <line x1="0" y1="234" x2="400" y2="234" />
        <line x1="80" y1="180" x2="36" y2="260" />
        <line x1="140" y1="180" x2="112" y2="260" />
        <line x1="200" y1="180" x2="200" y2="260" />
        <line x1="260" y1="180" x2="288" y2="260" />
        <line x1="320" y1="180" x2="364" y2="260" />
      </g>
      <polygon points="156,192 244,192 254,220 146,220" fill="#8c5a2b" />
      <polygon points="164,196 236,196 244,216 156,216" fill="#a87038" />
    </svg>
  )
}

/** Renders the foyer staircase scene used behind the How It Works walkthrough. */
export function FoyerScene({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 260"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Walls */}
      <rect x="0" y="0" width="400" height="156" fill="#ddd2c2" />
      <rect x="0" y="96" width="120" height="60" fill="#c7bdae" />
      <rect x="280" y="96" width="120" height="60" fill="#c7bdae" />
      {/* Side doorways */}
      <polygon points="16,12 58,28 58,158 16,178" fill="#5e54b8" stroke="#f4ede4" strokeWidth="3" />
      <polygon points="342,28 384,12 384,178 342,158" fill="#cf892f" stroke="#f4ede4" strokeWidth="3" />
      <polygon points="346,124 380,136 380,174 346,158" fill="#5e54b8" />
      {/* Framed wall pictures */}
      <rect x="132" y="24" width="22" height="26" fill="#6b4428" />
      <rect x="135" y="27" width="16" height="20" fill="#f4ede4" />
      <rect x="139" y="31" width="8" height="12" fill="#38bdf8" />
      <rect x="246" y="24" width="22" height="26" fill="#6b4428" />
      <rect x="249" y="27" width="16" height="20" fill="#f4ede4" />
      <rect x="253" y="31" width="8" height="12" fill="#ff4f8b" />
      {/* Night window */}
      <rect x="164" y="18" width="72" height="44" fill="#15122b" stroke="#6b4428" strokeWidth="4" />
      <rect x="174" y="24" width="3" height="3" fill="#f4ede4" />
      <rect x="210" y="22" width="10" height="12" fill="#ffe699" />
      <rect x="214" y="22" width="6" height="8" fill="#15122b" />
      {/* Pink-carpeted stairs */}
      <polygon points="146,72 254,72 276,156 124,156" fill="#8c5a2b" />
      <polygon points="158,72 242,72 258,156 142,156" fill="#ff4f8b" />
      <g stroke="#d6336c" strokeWidth="2">
        <line x1="154" y1="88" x2="246" y2="88" />
        <line x1="151" y1="104" x2="249" y2="104" />
        <line x1="148" y1="120" x2="252" y2="120" />
        <line x1="145" y1="136" x2="255" y2="136" />
      </g>
      {/* Hanging lamps & warm light */}
      <polygon points="142,46 172,46 196,156 118,156" fill="#ffb547" opacity="0.16" />
      <polygon points="228,46 258,46 282,156 204,156" fill="#ffb547" opacity="0.16" />
      <rect x="155" y="0" width="3" height="28" fill="#15122b" />
      <polygon points="141,28 171,28 179,44 133,44" fill="#15122b" />
      <rect x="152" y="44" width="9" height="6" fill="#ffe699" />
      <rect x="242" y="0" width="3" height="28" fill="#15122b" />
      <polygon points="228,28 258,28 266,44 220,44" fill="#15122b" />
      <rect x="239" y="44" width="9" height="6" fill="#ffe699" />
      {/* Wooden floor, rug & Solo cups */}
      <rect x="0" y="156" width="400" height="104" fill="#7a4a2a" />
      <g stroke="#5c3a21" strokeWidth="1.5">
        <line x1="0" y1="184" x2="400" y2="184" />
        <line x1="0" y1="216" x2="400" y2="216" />
        <line x1="130" y1="156" x2="90" y2="260" />
        <line x1="200" y1="156" x2="200" y2="260" />
        <line x1="270" y1="156" x2="310" y2="260" />
      </g>
      <polygon points="140,164 260,164 278,202 122,202" fill="#f4ede4" />
      <polygon points="150,168 250,168 264,198 136,198" fill="#231d47" />
      <polygon points="96,204 106,204 104,220 98,220" fill="#e03131" />
      <polygon points="282,196 292,196 290,212 284,212" fill="#e03131" />
      <polygon points="296,206 306,206 304,222 298,222" fill="#e03131" />
    </svg>
  )
}

/** Renders the pixel-art scene for one of the 5 party rooms. */
export function RoomScene({ room, className }: { room: number; className?: string }) {
  if (room === 0) {
    // Kitchen: purple tile backsplash, pink pendant lamps, bottles & Solo cups, kitchen island
    return (
      <svg
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className={className}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="400" height="156" fill="#2c2452" />
        <rect x="0" y="64" width="400" height="66" fill="#463b7a" />
        <g stroke="#2c2452" strokeWidth="1.5">
          <line x1="0" y1="80" x2="400" y2="80" />
          <line x1="0" y1="96" x2="400" y2="96" />
          <line x1="0" y1="112" x2="400" y2="112" />
          <line x1="40" y1="64" x2="40" y2="130" />
          <line x1="80" y1="64" x2="80" y2="130" />
          <line x1="120" y1="64" x2="120" y2="130" />
          <line x1="160" y1="64" x2="160" y2="130" />
          <line x1="200" y1="64" x2="200" y2="130" />
          <line x1="240" y1="64" x2="240" y2="130" />
          <line x1="280" y1="64" x2="280" y2="130" />
          <line x1="320" y1="64" x2="320" y2="130" />
          <line x1="360" y1="64" x2="360" y2="130" />
        </g>
        <rect x="266" y="16" width="88" height="46" fill="#15122b" stroke="#6b4428" strokeWidth="3" />
        <rect x="282" y="26" width="2" height="2" fill="#f4ede4" />
        <rect x="320" y="22" width="2" height="2" fill="#f4ede4" />
        <rect x="136" y="8" width="110" height="52" fill="#3a3066" stroke="#1e193d" strokeWidth="2" />
        <line x1="191" y1="8" x2="191" y2="60" stroke="#1e193d" strokeWidth="2" />
        <polygon points="104,52 152,52 184,140 72,140" fill="#ffb547" opacity="0.16" />
        <polygon points="248,52 296,52 328,140 216,140" fill="#ffb547" opacity="0.16" />
        <rect x="126" y="0" width="3" height="32" fill="#15122b" />
        <polygon points="110,32 146,32 156,52 100,52" fill="#ff4f8b" />
        <rect x="123" y="52" width="10" height="5" fill="#ffe699" />
        <rect x="270" y="0" width="3" height="32" fill="#15122b" />
        <polygon points="254,32 290,32 300,52 244,52" fill="#ff4f8b" />
        <rect x="267" y="52" width="10" height="5" fill="#ffe699" />
        {/* Counter, stove & party drinks */}
        <rect x="0" y="130" width="400" height="12" fill="#d9d2c5" />
        <rect x="190" y="96" width="10" height="34" fill="#2f9e59" />
        <rect x="192" y="108" width="6" height="10" fill="#f4ede4" />
        <polygon points="214,114 224,114 222,130 216,130" fill="#e03131" />
        <polygon points="228,114 238,114 236,130 230,130" fill="#e03131" />
        <polygon points="298,114 308,114 306,130 300,130" fill="#e03131" />
        {/* Foreground kitchen island */}
        <rect x="0" y="156" width="400" height="104" fill="#8c5a2b" />
        <rect x="16" y="156" width="368" height="18" fill="#e5dfd3" />
        <rect x="52" y="182" width="132" height="78" fill="#6b4428" />
        <rect x="216" y="182" width="132" height="78" fill="#6b4428" />
      </svg>
    )
  }

  if (room === 1) {
    // Living Room: disco ball, string lights, TV, glass patio doors, coffee table
    return (
      <svg
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className={className}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="400" height="156" fill="#231d47" />
        <rect x="140" y="20" width="236" height="128" fill="#15122b" stroke="#5b546b" strokeWidth="3" />
        <rect x="164" y="38" width="38" height="32" fill="#235c3f" />
        <rect x="240" y="34" width="42" height="36" fill="#235c3f" />
        <rect x="148" y="88" width="220" height="56" fill="#2b5985" />
        {/* TV */}
        <rect x="16" y="20" width="96" height="56" fill="#0f0c20" stroke="#363059" strokeWidth="3" />
        <rect x="24" y="26" width="80" height="42" fill="#1e2a5a" />
        <rect x="44" y="38" width="24" height="10" fill="#38bdf8" />
        {/* Disco ball */}
        <rect x="199" y="0" width="2" height="52" fill="#8b7cff" />
        <rect x="182" y="52" width="36" height="36" fill="#8b7cff" />
        <g fill="#f4ede4" opacity="0.8">
          <rect x="186" y="56" width="6" height="6" />
          <rect x="198" y="56" width="6" height="6" />
          <rect x="192" y="64" width="6" height="6" />
          <rect x="204" y="64" width="6" height="6" />
          <rect x="186" y="72" width="6" height="6" />
          <rect x="198" y="72" width="6" height="6" />
        </g>
        {/* String lights */}
        <g fill="#ffb547">
          <rect x="116" y="16" width="8" height="8" />
          <rect x="174" y="10" width="8" height="8" />
          <rect x="232" y="14" width="8" height="8" />
          <rect x="292" y="12" width="8" height="8" />
          <rect x="348" y="16" width="8" height="8" />
        </g>
        {/* Floor & coffee table */}
        <rect x="0" y="156" width="400" height="104" fill="#6b4428" />
        <rect x="52" y="182" width="296" height="58" fill="#d9d2c5" />
        <polygon points="104,166 114,166 112,184 106,184" fill="#e03131" />
        <polygon points="274,164 284,164 282,182 276,182" fill="#e03131" />
        <rect x="218" y="150" width="12" height="34" fill="#4f311b" />
      </svg>
    )
  }

  if (room === 2) {
    // Backyard: starry sky, crescent moon, string lights, trees, glowing pool, lounge chairs
    return (
      <svg
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className={className}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="400" height="114" fill="#110e24" />
        <rect x="38" y="20" width="3" height="3" fill="#f4ede4" />
        <rect x="122" y="14" width="3" height="3" fill="#f4ede4" />
        <rect x="228" y="26" width="3" height="3" fill="#f4ede4" />
        <rect x="346" y="18" width="3" height="3" fill="#f4ede4" />
        <rect x="272" y="14" width="22" height="22" fill="#ffe699" />
        <rect x="278" y="14" width="16" height="16" fill="#110e24" />
        {/* Trees */}
        <rect x="86" y="60" width="8" height="48" fill="#4f311b" />
        <rect x="68" y="28" width="44" height="38" fill="#237a47" />
        <rect x="212" y="60" width="8" height="48" fill="#4f311b" />
        <rect x="194" y="28" width="44" height="38" fill="#237a47" />
        <rect x="334" y="60" width="8" height="48" fill="#4f311b" />
        <rect x="316" y="28" width="44" height="38" fill="#237a47" />
        {/* String lights */}
        <g fill="#ffb547">
          <rect x="28" y="46" width="7" height="7" />
          <rect x="98" y="52" width="7" height="7" />
          <rect x="168" y="50" width="7" height="7" />
          <rect x="240" y="52" width="7" height="7" />
          <rect x="312" y="50" width="7" height="7" />
        </g>
        {/* Lawn & patio */}
        <rect x="0" y="106" width="400" height="24" fill="#1e6b3d" />
        <rect x="0" y="130" width="400" height="130" fill="#8f8699" />
        {/* Pool & pink floatie */}
        <polygon points="0,114 216,114 182,174 0,174" fill="#2b6cb0" stroke="#cbd5e1" strokeWidth="3" />
        <rect x="76" y="136" width="32" height="12" fill="#ff4f8b" />
        <rect x="85" y="139" width="14" height="5" fill="#2b6cb0" />
        {/* Lounge chairs */}
        <polygon points="244,120 304,120 294,136 234,136" fill="#e2dcd0" />
        <polygon points="304,120 364,120 354,136 294,136" fill="#e2dcd0" />
      </svg>
    )
  }

  if (room === 3) {
    // Basement: bottle shelves, TV, neon pink lightning bolt, ping-pong / beer-pong table
    return (
      <svg
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className={className}
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="400" height="156" fill="#1c1638" />
        <rect x="0" y="38" width="60" height="5" fill="#6b4428" />
        <rect x="0" y="70" width="60" height="5" fill="#6b4428" />
        <rect x="10" y="20" width="8" height="18" fill="#ff4f8b" />
        <rect x="22" y="18" width="8" height="20" fill="#34d399" />
        <rect x="34" y="22" width="8" height="16" fill="#f4ede4" />
        <rect x="12" y="52" width="8" height="18" fill="#ffb547" />
        <rect x="26" y="50" width="8" height="20" fill="#ff4f8b" />
        <rect x="40" y="52" width="8" height="18" fill="#8b7cff" />
        <rect x="82" y="16" width="218" height="90" fill="#0d0a1c" stroke="#2c2452" strokeWidth="4" />
        <rect x="106" y="38" width="46" height="18" fill="#38bdf8" />
        <rect x="218" y="52" width="36" height="24" fill="#b45309" />
        <polygon points="350,16 374,16 360,48 378,48 348,92 356,58 340,58" fill="#ff4f8b" />
        <rect x="0" y="156" width="400" height="104" fill="#4f311b" />
        <polygon points="38,154 362,154 384,220 16,220" fill="#1d5c45" stroke="#f4ede4" strokeWidth="2" />
        <line x1="200" y1="154" x2="200" y2="220" stroke="#f4ede4" strokeWidth="2" />
        <rect x="20" y="178" width="360" height="6" fill="#e2dcd0" />
        <polygon points="170,158 178,158 176,170 172,170" fill="#e03131" />
        <polygon points="190,156 198,156 196,168 192,168" fill="#e03131" />
        <polygon points="210,158 218,158 216,170 212,170" fill="#e03131" />
      </svg>
    )
  }

  // Rooftop: city skyline, string lights, crescent moon, balcony railing with cups
  return (
    <svg
      viewBox="0 0 400 260"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="400" height="142" fill="#110e24" />
      <rect x="308" y="14" width="24" height="24" fill="#ffe699" />
      <rect x="314" y="14" width="18" height="18" fill="#110e24" />
      <rect x="14" y="78" width="48" height="66" fill="#1e193d" />
      <rect x="82" y="92" width="58" height="52" fill="#251f4a" />
      <rect x="218" y="48" width="38" height="96" fill="#1e193d" />
      <rect x="274" y="84" width="62" height="60" fill="#251f4a" />
      <rect x="350" y="70" width="50" height="74" fill="#1e193d" />
      <g fill="#ffb547">
        <rect x="232" y="56" width="4" height="4" />
        <rect x="240" y="56" width="4" height="4" />
        <rect x="232" y="68" width="4" height="4" />
        <rect x="240" y="68" width="4" height="4" />
        <rect x="232" y="80" width="4" height="4" />
        <rect x="232" y="92" width="4" height="4" />
        <rect x="28" y="92" width="4" height="4" />
        <rect x="38" y="106" width="4" height="4" />
        <rect x="292" y="96" width="4" height="4" />
        <rect x="366" y="84" width="4" height="4" />
      </g>
      <g fill="#ffb547">
        <rect x="58" y="38" width="5" height="6" />
        <rect x="140" y="40" width="5" height="6" />
        <rect x="236" y="34" width="5" height="6" />
        <rect x="332" y="40" width="5" height="6" />
      </g>
      <rect x="204" y="36" width="5" height="6" fill="#ff4f8b" />
      <rect x="0" y="116" width="400" height="4" fill="#cbd5e1" />
      <g stroke="#94a3b8" strokeWidth="2">
        <line x1="34" y1="120" x2="34" y2="144" />
        <line x1="100" y1="120" x2="100" y2="144" />
        <line x1="166" y1="120" x2="166" y2="144" />
        <line x1="234" y1="120" x2="234" y2="144" />
        <line x1="300" y1="120" x2="300" y2="144" />
        <line x1="366" y1="120" x2="366" y2="144" />
      </g>
      <polygon points="90,104 98,104 96,116 92,116" fill="#e03131" />
      <polygon points="286,104 294,104 292,116 288,116" fill="#e03131" />
      <rect x="0" y="144" width="400" height="116" fill="#6b4428" />
      <rect x="0" y="144" width="400" height="8" fill="#4f311b" />
    </svg>
  )
}

/** Renders the wide house-exterior night scene for the final scorecard screen. */
export function ExteriorScene({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 260"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="400" height="142" fill="#110e24" />
      <rect x="44" y="18" width="2" height="2" fill="#f4ede4" />
      <rect x="116" y="28" width="2" height="2" fill="#f4ede4" />
      <rect x="304" y="14" width="18" height="18" fill="#ffe699" />
      <rect x="309" y="14" width="13" height="13" fill="#110e24" />
      {/* House & garage */}
      <rect x="148" y="42" width="146" height="114" fill="#d9d2c5" />
      <rect x="38" y="88" width="110" height="68" fill="#c8c0b4" />
      <rect x="46" y="96" width="94" height="60" fill="#4a4459" />
      {/* Lit windows */}
      <rect x="164" y="56" width="22" height="26" fill="#ffb547" />
      <rect x="200" y="56" width="22" height="26" fill="#ff4f8b" />
      <rect x="236" y="56" width="22" height="26" fill="#ffb547" />
      <rect x="204" y="98" width="38" height="36" fill="#ffb547" />
      {/* Lawn & street */}
      <rect x="0" y="156" width="400" height="26" fill="#1e5c3a" />
      <rect x="0" y="182" width="400" height="78" fill="#2c2648" />
      {/* Parked cars */}
      <rect x="56" y="178" width="44" height="14" fill="#94a3b8" />
      <rect x="64" y="170" width="26" height="8" fill="#cbd5e1" />
      <rect x="62" y="190" width="8" height="6" fill="#110e24" />
      <rect x="86" y="190" width="8" height="6" fill="#110e24" />
      <rect x="314" y="178" width="44" height="14" fill="#2563eb" />
      <rect x="322" y="170" width="26" height="8" fill="#3b82f6" />
      <rect x="320" y="190" width="8" height="6" fill="#110e24" />
      <rect x="344" y="190" width="8" height="6" fill="#110e24" />
    </svg>
  )
}
