// Generates the recipe illustrations and step icons in public/recipes and public/steps.
// Run with: node scripts/make-recipe-art.mjs
// Everything is drawn from the brand palette so the art matches the Holly North Fork badge.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public");

const C = {
  ink: "#3E5646", // deep green: outlines and text
  sage: "#5C7364", // mid green: caps, leaves
  tan: "#D4BC96", // badge tan: labels, lids
  cream: "#F4EAD8", // background
  paper: "#FBF6EC", // product bodies
  honey: "#E2C27A", // beeswax
  orange: "#D9944F", // sweet orange
  lavender: "#8E7BB5",
  olive: "#7E8F4E",
  shea: "#8B6A4A",
  water: "#BFD3CF",
};
const STROKE = `stroke="${C.ink}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
const THIN = `stroke="${C.ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

/* ---------- shared pieces ---------- */

function backdrop() {
  return `<rect width="480" height="320" rx="28" fill="${C.cream}"/>
  <circle cx="240" cy="168" r="122" fill="${C.tan}" opacity="0.45"/>
  <ellipse cx="240" cy="276" rx="150" ry="14" fill="${C.ink}" opacity="0.12"/>`;
}

/** The badge's mountains, small, for product labels. */
function mountains(x, y, w) {
  const h = w * 0.5;
  return `<path d="M${x} ${y + h} L${x + w * 0.32} ${y + h * 0.15} L${x + w * 0.48} ${y + h * 0.5} L${x + w * 0.66} ${y} L${x + w} ${y + h} Z" fill="${C.ink}"/>
  <path d="M${x + w * 0.58} ${y + h * 0.2} L${x + w * 0.66} ${y} L${x + w * 0.74} ${y + h * 0.2} Z" fill="${C.paper}"/>`;
}

function tube(cx, { body = C.paper } = {}) {
  const x = cx - 36;
  return `<g>
  <rect x="${x}" y="72" width="72" height="44" rx="10" fill="${C.sage}" ${STROKE}/>
  <rect x="${x + 4}" y="112" width="64" height="12" fill="${C.ink}" opacity="0.25"/>
  <rect x="${x}" y="112" width="72" height="156" rx="10" fill="${body}" ${STROKE}/>
  <rect x="${x}" y="150" width="72" height="74" fill="${C.tan}" ${THIN}/>
  ${mountains(x + 18, 164, 36)}
  <rect x="${x + 14}" y="196" width="44" height="5" rx="2.5" fill="${C.ink}"/>
  <rect x="${x + 20}" y="207" width="32" height="4" rx="2" fill="${C.ink}" opacity="0.6"/>
  <rect x="${x}" y="250" width="72" height="18" rx="6" fill="${C.sage}" ${THIN}/>
  </g>`;
}

function tin(cx, { open = false, fill = C.honey, bar = false } = {}) {
  const top = 196;
  const body = `<path d="M${cx - 96} ${top} V${top + 46} A96 22 0 0 0 ${cx + 96} ${top + 46} V${top}" fill="${C.paper}" ${STROKE}/>`;
  if (!open) {
    return `<g>${body}
    <ellipse cx="${cx}" cy="${top}" rx="96" ry="22" fill="${C.tan}" ${STROKE}/>
    <ellipse cx="${cx}" cy="${top - 2}" rx="62" ry="13" fill="${C.paper}" ${THIN}/>
    ${mountains(cx - 18, top - 12, 36)}
    </g>`;
  }
  const surface = bar
    ? `<ellipse cx="${cx}" cy="${top}" rx="84" ry="18" fill="${fill}" ${THIN}/>
       ${[-40, 0, 40].map((dx) => hexagon(cx + dx, top, 11, C.honey, 0.9)).join("")}`
    : `<ellipse cx="${cx}" cy="${top}" rx="84" ry="18" fill="${fill}" ${THIN}/>
       <path d="M${cx - 50} ${top - 6} Q${cx - 20} ${top - 13} ${cx + 10} ${top - 9}" fill="none" stroke="${C.paper}" stroke-width="5" stroke-linecap="round" opacity="0.9"/>`;
  return `<g>${body}
  <ellipse cx="${cx}" cy="${top}" rx="96" ry="22" fill="${C.paper}" ${STROKE}/>
  ${surface}
  </g>`;
}

function lidLeaning(cx, cy) {
  return `<g transform="rotate(-14 ${cx} ${cy})">
  <ellipse cx="${cx}" cy="${cy}" rx="78" ry="18" fill="${C.tan}" ${STROKE}/>
  <ellipse cx="${cx}" cy="${cy - 2}" rx="50" ry="10" fill="${C.paper}" ${THIN}/>
  </g>`;
}

function jar(cx, { open = false, filling = null } = {}) {
  const x = cx - 78;
  const label = `<rect x="${x}" y="168" width="156" height="62" fill="${C.tan}" ${THIN}/>
  ${mountains(cx - 20, 178, 40)}
  <rect x="${cx - 30}" y="206" width="60" height="5" rx="2.5" fill="${C.ink}"/>
  <rect x="${cx - 22}" y="216" width="44" height="4" rx="2" fill="${C.ink}" opacity="0.6"/>`;
  const body = `<rect x="${x}" y="132" width="156" height="134" rx="20" fill="${C.paper}" ${STROKE}/>${label}`;
  if (!open) {
    return `<g>${body}
    <rect x="${x - 6}" y="102" width="168" height="38" rx="10" fill="${C.sage}" ${STROKE}/>
    <path d="M${x + 14} 112 V130 M${x + 34} 112 V130 M${x + 54} 112 V130 M${x + 74} 112 V130 M${x + 94} 112 V130 M${x + 114} 112 V130 M${x + 134} 112 V130 M${x + 154} 112 V130" stroke="${C.ink}" stroke-width="2" opacity="0.35"/>
    </g>`;
  }
  const top =
    filling === "whip"
      ? `<path d="M${x + 4} 134 C${x + 10} 104 ${x + 40} 112 ${x + 46} 96 C${x + 56} 74 ${x + 80} 92 ${cx} 70 C${cx + 14} 90 ${cx + 40} 78 ${cx + 46} 98 C${cx + 54} 112 ${cx + 72} 104 ${x + 152} 134 Z" fill="${C.paper}" ${STROKE}/>
         <path d="M${x + 40} 116 C${x + 60} 104 ${x + 80} 112 ${cx + 4} 100 M${cx + 16} 112 C${cx + 30} 106 ${cx + 44} 112 ${cx + 54} 120" fill="none" ${THIN}/>`
      : `<ellipse cx="${cx}" cy="134" rx="74" ry="14" fill="${C.paper}" ${STROKE}/>
         <path d="M${cx - 30} 132 C${cx - 18} 112 ${cx + 2} 128 ${cx + 6} 112 C${cx + 10} 100 ${cx + 26} 104 ${cx + 24} 118 C${cx + 22} 128 ${cx + 6} 130 ${cx - 2} 126" fill="${C.paper}" ${THIN}/>`;
  return `<g>${body}${top}</g>`;
}

function hexagon(cx, cy, r, fill, opacity = 1) {
  const pts = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  });
  return `<polygon points="${pts.join(" ")}" fill="${fill}" opacity="${opacity}" ${THIN}/>`;
}

function honeycomb(x, y, fill = C.honey) {
  const r = 16;
  const w = r * Math.sqrt(3);
  const cells = [
    [0, 0],
    [w, 0],
    [w / 2, r * 1.5],
    [w * 1.5, r * 1.5],
    [-w / 2, r * 1.5],
  ];
  return cells.map(([dx, dy]) => hexagon(x + dx, y + dy, r, fill)).join("");
}

function orangeSlice(cx, cy, r) {
  const segs = Array.from({ length: 8 }, (_, i) => {
    const a = (Math.PI / 4) * i;
    return `M${cx} ${cy} L${(cx + (r - 9) * Math.cos(a)).toFixed(1)} ${(cy + (r - 9) * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.orange}" ${STROKE}/>
  <circle cx="${cx}" cy="${cy}" r="${r - 8}" fill="#F0C27E" stroke="${C.paper}" stroke-width="3"/>
  <path d="${segs}" stroke="${C.paper}" stroke-width="3" stroke-linecap="round"/>`;
}

function leaf(x, y, angle, len = 46, fill = C.sage) {
  return `<g transform="translate(${x} ${y}) rotate(${angle})">
  <path d="M0 0 C${len * 0.3} ${-len * 0.32} ${len * 0.72} ${-len * 0.32} ${len} 0 C${len * 0.72} ${len * 0.32} ${len * 0.3} ${len * 0.32} 0 0 Z" fill="${fill}" ${THIN}/>
  <path d="M4 0 H${len - 6}" stroke="${C.ink}" stroke-width="2" opacity="0.6"/>
  </g>`;
}

function peppermint(x, y, flip = 1) {
  return `<g>
  <path d="M${x} ${y} Q${x + 6 * flip} ${y - 60} ${x + 2 * flip} ${y - 118}" fill="none" ${THIN}/>
  ${leaf(x + 2 * flip, y - 20, flip > 0 ? -30 : -150, 50)}
  ${leaf(x + 3 * flip, y - 20, flip > 0 ? 210 : 30, 50)}
  ${leaf(x + 4 * flip, y - 64, flip > 0 ? -40 : -140, 42)}
  ${leaf(x + 4 * flip, y - 64, flip > 0 ? 220 : 40, 42)}
  ${leaf(x + 2 * flip, y - 104, -90, 30)}
  </g>`;
}

function lavender(x, y, tilt = 0) {
  const buds = Array.from({ length: 7 }, (_, i) => {
    const by = y - 70 - i * 13;
    const off = i % 2 ? 7 : -7;
    return `<ellipse cx="${x + off}" cy="${by}" rx="7" ry="10" fill="${C.lavender}" ${THIN}/>`;
  }).join("");
  return `<g transform="rotate(${tilt} ${x} ${y})">
  <path d="M${x} ${y} V${y - 66}" ${THIN}/>
  ${leaf(x, y - 26, -60, 28)}${leaf(x, y - 34, 240, 28)}
  ${buds}
  </g>`;
}

function olive(x, y) {
  return `<g>
  <path d="M${x} ${y} Q${x + 40} ${y - 20} ${x + 92} ${y - 12}" fill="none" ${THIN}/>
  ${leaf(x + 20, y - 8, -150, 40, C.olive)}${leaf(x + 44, y - 13, -30, 40, C.olive)}${leaf(x + 70, y - 13, -160, 38, C.olive)}
  <ellipse cx="${x + 58}" cy="${y + 6}" rx="9" ry="12" fill="${C.olive}" ${THIN}/>
  <ellipse cx="${x + 82}" cy="${y + 2}" rx="8" ry="11" fill="${C.ink}" ${THIN}/>
  </g>`;
}

function sheaNuts(x, y) {
  return `<g>
  <ellipse cx="${x}" cy="${y}" rx="20" ry="15" fill="${C.shea}" ${STROKE}/>
  <ellipse cx="${x + 34}" cy="${y + 6}" rx="17" ry="13" fill="${C.shea}" ${STROKE}/>
  <path d="M${x - 8} ${y - 5} Q${x} ${y - 10} ${x + 8} ${y - 6}" stroke="${C.paper}" stroke-width="3" fill="none" stroke-linecap="round"/>
  ${leaf(x - 10, y - 14, -120, 40)}
  </g>`;
}

function droplets(x, y) {
  const drop = (dx, dy, s) =>
    `<path d="M${x + dx} ${y + dy - 22 * s} C${x + dx + 14 * s} ${y + dy - 4 * s} ${x + dx + 12 * s} ${y + dy + 10 * s} ${x + dx} ${y + dy + 10 * s} C${x + dx - 12 * s} ${y + dy + 10 * s} ${x + dx - 14 * s} ${y + dy - 4 * s} ${x + dx} ${y + dy - 22 * s} Z" fill="${C.water}" ${THIN}/>`;
  return drop(0, 0, 1.2) + drop(30, 30, 0.85) + drop(-6, 46, 0.7);
}

function svg(body, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320" role="img" aria-label="${title}">
<title>${title}</title>
${body}
</svg>
`;
}

/* ---------- recipes ---------- */

const recipes = {
  "classic-lip-balm": ["Classic beeswax lip balm tube with peppermint and honeycomb", () => backdrop() + honeycomb(104, 214) + tube(240) + peppermint(352, 266, 1)],
  "emulsion-body-lotion": ["Body lotion jar with lavender and water droplets", () => backdrop() + droplets(110, 190) + jar(240) + lavender(372, 266, 8) + lavender(394, 268, 18)],
  "sweet-orange-lip-balm": ["Sweet orange lip balm tube with orange slices", () => backdrop() + orangeSlice(118, 212, 42) + orangeSlice(354, 230, 34) + leaf(372, 180, -60, 40) + tube(240)],
  "unscented-lip-balm": ["Unscented lip balm tube with pale beeswax honeycomb", () => backdrop() + honeycomb(104, 214, C.paper) + tube(240) + honeycomb(352, 214, C.paper)],
  "peppermint-shine-lip-tin": ["Open lip balm tin with a glossy surface and peppermint", () => backdrop() + lidLeaning(150, 128) + tin(250, { open: true, fill: "#F3E5C0" }) + peppermint(392, 266, -1)],
  "whipped-body-butter": ["Open jar of whipped body butter with shea nuts", () => backdrop() + jar(236, { open: true, filling: "whip" }) + sheaNuts(352, 248) + lavender(110, 268, -10)],
  "lavender-lotion-bar": ["Lotion bar in an open tin with lavender", () => backdrop() + tin(230, { open: true, fill: C.honey, bar: true }) + lavender(376, 262, 10) + lavender(398, 266, 20) + lavender(96, 262, -12)],
  "unscented-daily-lotion": ["Daily lotion jar with water droplets", () => backdrop() + droplets(112, 186) + jar(240) + droplets(362, 196)],
  "rich-shea-body-cream": ["Open jar of rich cream with shea nuts and lavender", () => backdrop() + jar(240, { open: true }) + sheaNuts(96, 250) + lavender(380, 266, 10)],
  "sweet-orange-olive-lotion": ["Lotion jar with an orange slice and an olive branch", () => backdrop() + olive(40, 112) + jar(240) + orangeSlice(366, 232, 36)],
};

/* ---------- step icons ---------- */

function icon(body, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="${title}">
<title>${title}</title>
<circle cx="48" cy="48" r="46" fill="${C.cream}" stroke="${C.tan}" stroke-width="3"/>
${body}
</svg>
`;
}
const S = `stroke="${C.ink}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;

const steps = {
  weigh: [
    "Weigh",
    `<rect x="20" y="58" width="56" height="14" rx="4" fill="${C.tan}" ${S}/>
     <rect x="26" y="52" width="44" height="7" rx="3" fill="${C.paper}" ${S}/>
     <path d="M34 52 C34 36 62 36 62 52 Z" fill="${C.honey}" ${S}/>
     <text x="48" y="69" font-family="Georgia, serif" font-size="9" text-anchor="middle" fill="${C.ink}">0.0 g</text>`,
  ],
  melt: [
    "Melt",
    `<path d="M24 46 H72 V66 a8 8 0 0 1 -8 8 H32 a8 8 0 0 1 -8 -8 Z" fill="${C.paper}" ${S}/>
     <path d="M28 52 H68" stroke="${C.honey}" stroke-width="7" stroke-linecap="round"/>
     <path d="M18 46 H78" ${S}/>
     <path d="M36 36 q4 -6 0 -12 M48 36 q4 -6 0 -12 M60 36 q4 -6 0 -12" fill="none" ${S}/>
     <path d="M30 80 q4 -6 8 0 q4 -6 8 0 q4 -6 8 0 q4 -6 8 0" fill="none" stroke="${C.orange}" stroke-width="3.5" stroke-linecap="round"/>`,
  ],
  heat: [
    "Heat the water",
    `<path d="M22 44 H66 V66 a8 8 0 0 1 -8 8 H30 a8 8 0 0 1 -8 -8 Z" fill="${C.water}" ${S}/>
     <path d="M26 54 q5 -4 10 0 q5 4 10 0 q5 -4 10 0 q5 4 6 0" fill="none" stroke="${C.paper}" stroke-width="3" stroke-linecap="round"/>
     <rect x="70" y="22" width="8" height="40" rx="4" fill="${C.paper}" ${S}/>
     <circle cx="74" cy="66" r="7" fill="${C.orange}" ${S}/>
     <path d="M74 60 V40" stroke="${C.orange}" stroke-width="3.5" stroke-linecap="round"/>`,
  ],
  cool: [
    "Cool",
    `<path d="M16 58 H80 V66 a10 10 0 0 1 -10 10 H26 a10 10 0 0 1 -10 -10 Z" fill="${C.water}" ${S}/>
     <path d="M30 40 H66 V60 a6 6 0 0 1 -6 6 H36 a6 6 0 0 1 -6 -6 Z" fill="${C.paper}" ${S}/>
     <path d="M34 46 H62" stroke="${C.honey}" stroke-width="6" stroke-linecap="round"/>
     <path d="M48 16 V32 M41 20 L55 28 M55 20 L41 28" ${S}/>`,
  ],
  add: [
    "Stir in",
    `<path d="M26 54 H70 V68 a8 8 0 0 1 -8 8 H34 a8 8 0 0 1 -8 -8 Z" fill="${C.paper}" ${S}/>
     <path d="M30 60 H66" stroke="${C.honey}" stroke-width="6" stroke-linecap="round"/>
     <rect x="44" y="14" width="10" height="14" rx="4" fill="${C.sage}" ${S}/>
     <path d="M45 28 H53 L51 40 H47 Z" fill="${C.paper}" ${S}/>
     <path d="M49 44 c3 4 3 7 0 8 c-3 -1 -3 -4 0 -8 Z" fill="${C.lavender}" ${S}/>`,
  ],
  blend: [
    "Blend",
    `<path d="M26 50 H70 V68 a8 8 0 0 1 -8 8 H34 a8 8 0 0 1 -8 -8 Z" fill="${C.paper}" ${S}/>
     <rect x="42" y="12" width="14" height="22" rx="5" fill="${C.sage}" ${S}/>
     <path d="M49 34 V60" ${S}/>
     <path d="M42 60 H56 L53 66 H45 Z" fill="${C.tan}" ${S}/>
     <path d="M32 58 q6 -4 10 0 M58 58 q6 -4 8 0" fill="none" ${S}/>`,
  ],
  whip: [
    "Whip",
    `<path d="M24 52 H72 L66 74 H30 Z" fill="${C.paper}" ${S}/>
     <path d="M30 52 C34 40 44 46 48 36 C52 46 62 40 66 52 Z" fill="${C.paper}" ${S}/>
     <path d="M62 14 L50 36 M56 12 C46 18 44 30 50 36 C58 32 64 22 62 14 Z" fill="none" ${S}/>`,
  ],
  ph: [
    "Check pH",
    `<rect x="40" y="14" width="16" height="60" rx="4" fill="${C.paper}" ${S}/>
     <rect x="42" y="50" width="12" height="8" fill="${C.honey}"/>
     <rect x="42" y="60" width="12" height="8" fill="${C.olive}"/>
     <text x="70" y="40" font-family="Georgia, serif" font-size="14" font-weight="700" fill="${C.ink}">pH</text>`,
  ],
  pour: [
    "Pour",
    `<g transform="rotate(-35 40 32)"><path d="M22 22 H52 V44 a8 8 0 0 1 -8 8 H30 a8 8 0 0 1 -8 -8 Z" fill="${C.paper}" ${S}/><path d="M52 26 h6 v10 h-6" fill="none" ${S}/></g>
     <path d="M54 44 C56 52 58 56 58 60" stroke="${C.honey}" stroke-width="5" stroke-linecap="round"/>
     <rect x="50" y="60" width="16" height="22" rx="3" fill="${C.paper}" ${S}/>
     <rect x="50" y="66" width="16" height="8" fill="${C.tan}"/>`,
  ],
  fill: [
    "Fill the jars",
    `<rect x="26" y="44" width="40" height="34" rx="7" fill="${C.paper}" ${S}/>
     <rect x="26" y="54" width="40" height="14" fill="${C.tan}"/>
     <path d="M30 44 C34 34 42 40 46 32 C50 40 58 34 62 44 Z" fill="${C.paper}" ${S}/>
     <path d="M74 14 L60 36" ${S}/><ellipse cx="58" cy="39" rx="6" ry="4" fill="${C.paper}" ${S}/>`,
  ],
  set: [
    "Let it set",
    `<rect x="18" y="52" width="28" height="26" rx="4" fill="${C.paper}" ${S}/>
     <ellipse cx="32" cy="52" rx="14" ry="4" fill="${C.honey}" ${S}/>
     <circle cx="64" cy="40" r="16" fill="${C.paper}" ${S}/>
     <path d="M64 31 V40 L71 44" fill="none" ${S}/>`,
  ],
  store: [
    "Date and store",
    `<path d="M26 30 H60 L72 44 L60 58 H26 Z" fill="${C.tan}" ${S}/>
     <circle cx="62" cy="44" r="4" fill="${C.paper}" ${S}/>
     <path d="M32 40 H50 M32 48 H46" ${S}/>
     <path d="M30 70 L40 78 L58 62" fill="none" stroke="${C.olive}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  ],
  step: [
    "Step",
    `${leaf(30, 52, -20, 40)}`,
  ],
};

/* ---------- write ---------- */

mkdirSync(join(root, "recipes"), { recursive: true });
mkdirSync(join(root, "steps"), { recursive: true });
for (const [name, [title, draw]] of Object.entries(recipes)) writeFileSync(join(root, "recipes", `${name}.svg`), svg(draw(), title));
for (const [name, [title, body]] of Object.entries(steps)) writeFileSync(join(root, "steps", `${name}.svg`), icon(body, title));
console.log(`Wrote ${Object.keys(recipes).length} recipe images and ${Object.keys(steps).length} step icons.`);
