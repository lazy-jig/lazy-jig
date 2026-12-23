#!/usr/bin/env node
// Transit • node scripts/build-hero.mjs
import { writeFileSync } from "node:fs";

// Repeatable sky and orbital dust. Both editions share the same exposure.
function randomSource(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n) => Number(n.toFixed(2));
const rand = randomSource(1230);
const between = (a, b) => round(a + rand() * (b - a));

function sky() {
  const points = [];
  const glints = [[92, 74, 3.3], [296, 54, 5.4], [661, 191, 3.9], [807, 144, 2.5]];
  for (let i = 0; i < 166; i++) {
    const x = between(3, 857);
    const y = between(3, 237);
    const u = .961 * (x - 526) - .276 * (y - 119);
    const v = .276 * (x - 526) + .961 * (y - 119);
    // Leave the near and far arcs free of stationary stars, including the turn.
    const height = 39 * Math.sqrt(Math.max(0, 1 - (u / 264) ** 2));
    const inBelt = Math.abs(u) < 310 && Math.abs(Math.abs(v) - height) < 35;
    if (inBelt || (x < 190 && y > 133)) continue;
    if (x < 9 || x > 851 || y < 9 || y > 231) continue;
    if (Math.hypot(x - 735, y - 83) < 76) continue;
    if (glints.some(([gx, gy]) => Math.hypot(x - gx, y - gy) < 15)) continue;
    const power = rand() ** 3;
    points.push(`<circle cx="${x}" cy="${y}" r="${round(.38 + power * .77)}" opacity="${round(between(.18, .51) + power * .24)}"/>`);
  }
  for (const [x, y, size] of glints) {
    points.push(`<g transform="translate(${x} ${y}) scale(${size})"><g class="glint" style="animation-delay:-${between(0, 6)}s">
      <circle r="2.5" fill="url(#spark)" opacity=".25"/><path d="M0 -1.2 Q.05 -.06 1 0 Q.05 .06 0 1.2 Q-.05 .06 -1 0 Q-.05 -.06 0 -1.2Z"/>
    </g></g>`);
  }
  return points.join("\n      ");
}

// A dash is a grain or a sliver of light. Each irregular train travels by
// exactly one period per loop. Round caps keep even the finest grains visible.
const period = 360;
function train(count, length) {
  const weights = Array.from({ length: count }, () => .12 + rand() ** 2);
  const unit = (period - count * length) / weights.reduce((a, b) => a + b);
  const gaps = weights.map(w => round(w * unit));
  gaps[0] = round(period - count * length - gaps.slice(1).reduce((a, b) => a + b, 0));
  return gaps.map(g => `${length} ${g}`).join(" ");
}

// In the orbital plane the nearer arc runs right to left. Continue around
// the far lip until the path vanishes behind the planet, not at the turn.
function orbit(a, b, back = false) {
  return back
    ? `M0 -${b} A${a} ${b} 0 0 1 ${a} 0 A${a} ${b} 0 0 1 0 ${b}`
    : `M${a} 0 A${a} ${b} 0 1 1 0 -${b}`;
}

function rings(back) {
  const lines = [];
  for (const [a, b, width, alpha] of [
    [287, 48, .55, .39], [268, 41, .55, .5], [264, 39, 1.1, .89],
    [257, 37, .48, .68], [239, 31, .7, .36], [222, 28, .4, .34],
  ]) {
    lines.push(`<path d="${orbit(a, b, back)}" stroke-width="${width}" opacity="${alpha}"/>`);
  }
  return lines.join("\n      ");
}

function dust() {
  const tracks = [];
  for (let i = 0; i < 76; i++) {
    const stray = i >= 50;
    const offset = (rand() + rand() - 1) * (stray ? 27 : 8);
    const a = round(264 + offset * 1.5 + between(-17, 17));
    const b = round(39 + offset);
    const thread = i % 7 === 0;
    const width = thread ? between(.35, .77) : between(.54, stray ? 1.95 : 1.48);
    const dash = thread ? train(6, between(4, 19)) : train(stray ? 9 : 19, .08);
    // Each track completes a whole number of cycles in 56 seconds.
    const duration = 56 / (6 + Math.floor(rand() * 9));
    tracks.push(`<path class="drift" d="${orbit(a, b)}" stroke-width="${width}" stroke-dasharray="${dash}" opacity="${between(.28, .97)}" style="animation-duration:${duration}s;animation-delay:-${between(0, duration)}s"/>`);
  }
  return tracks.join("\n      ");
}

const trails = dust();
const field = sky();

function hero(light) {
  return `<svg width="860" height="240" viewBox="0 0 860 240" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="lazy-jig · 行行">
  <defs>
    <clipPath id="frame"><rect width="860" height="240" rx="18"/></clipPath>
    <clipPath id="near"><path d="M-350 -90H0V-88A88 88 0 0 0 -88 0H350V100H-350Z"/></clipPath>
    <style>
      @keyframes drift { to { stroke-dashoffset: -${period}px } }
      @keyframes sail {
        0%,100% { transform: translate(-19px,3.3px) rotate(-4deg) }
        50% { transform: translate(19px,-4.3px) rotate(4deg) }
      }
      @keyframes shimmer {
        0%,100% { opacity:.66; transform:scale(.93) }
        50% { opacity:1; transform:scale(1.09) }
      }
      @keyframes echo {
        from { stroke-dashoffset: 0; opacity:0 }
        12% { opacity:0 }
        22% { opacity:1 }
        61% { opacity:.64 }
        86%,to { stroke-dashoffset:-640px; opacity:0 }
      }
      @keyframes glint { 0%,100% { opacity:.38 } 50% { opacity:1 } }
      .drift { animation:drift linear infinite }
      .echo { animation:echo 7s linear -2.2s infinite }
      .sail { animation:sail 14s ease-in-out -3.5s infinite }
      .shimmer { animation:shimmer 7s ease-in-out -2s infinite }
      .glint { animation:glint 7s ease-in-out infinite }
      @media (prefers-reduced-motion: reduce) {
        .drift,.echo,.sail,.shimmer,.glint { animation-play-state:paused }
      }
    </style>
    <radialGradient id="space" cx="66%" cy="42%" r="66%">
      <stop stop-color="${light ? "#21252c" : "#191e25"}"/>
      <stop offset=".63" stop-color="${light ? "#0c0e12" : "#080a0e"}"/>
      <stop offset="1" stop-color="${light ? "#060709" : "#020305"}"/>
    </radialGradient>
    <radialGradient id="air">
      <stop stop-color="#ebf3ff" stop-opacity=".48"/>
      <stop offset=".34" stop-color="#ccd7e9" stop-opacity=".19"/>
      <stop offset=".66" stop-color="#b3c3dd" stop-opacity=".049"/>
      <stop offset="1" stop-color="#91a5bd" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="body" cx="50%" cy="50%" r="50%">
      <stop stop-color="#020305"/>
      <stop offset=".77" stop-color="#050609"/>
      <stop offset=".92" stop-color="#0c0f14"/>
      <stop offset=".975" stop-color="#252932"/>
      <stop offset="1" stop-color="#808792"/>
    </radialGradient>
    <linearGradient id="night" x1="81%" y1="10%" x2="38%" y2="72%">
      <stop stop-color="#010204" stop-opacity="0"/>
      <stop offset=".43" stop-color="#010204" stop-opacity=".72"/>
      <stop offset="1" stop-color="#010204"/>
    </linearGradient>
    <linearGradient id="rim" x1="82%" y1="10%" x2="25%" y2="79%">
      <stop stop-color="#fff"/>
      <stop offset=".15" stop-color="#dae4f4" stop-opacity=".64"/>
      <stop offset=".52" stop-color="#939ca6" stop-opacity=".16"/>
      <stop offset="1" stop-color="#939ca6" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="wake" gradientUnits="userSpaceOnUse" x1="-304" x2="272">
      <stop stop-color="#b7c5dc" stop-opacity="0"/>
      <stop offset=".1" stop-color="#c0cce0" stop-opacity=".24"/>
      <stop offset=".36" stop-color="#c0cce0" stop-opacity=".38"/>
      <stop offset=".7" stop-color="#e3e9f3" stop-opacity=".83"/>
      <stop offset=".84" stop-color="#fff"/>
      <stop offset=".9" stop-color="#fff" stop-opacity=".5"/>
      <stop offset=".96" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="spark">
      <stop stop-color="#fff"/>
      <stop offset=".16" stop-color="#fcfdff" stop-opacity=".6"/>
      <stop offset=".46" stop-color="#e6efff" stop-opacity=".2"/>
      <stop offset="1" stop-color="#cfdbf4" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="silver" x2=".78" y2="1">
      <stop stop-color="#fff"/>
      <stop offset=".38" stop-color="#9ea5ae"/>
      <stop offset=".495" stop-color="#14171e"/>
      <stop offset=".65" stop-color="#5c626c"/>
      <stop offset=".89" stop-color="#f8fbff"/>
    </linearGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".78" numOctaves="3" stitchTiles="stitch"/>
      <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .9 .9 .9 0 -1.25"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <radialGradient id="falloff">
      <stop stop-color="#fff" stop-opacity=".29"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="4"/></filter>
  </defs>
  <g clip-path="url(#frame)">
    <rect width="860" height="240" fill="url(#space)"/>
    <ellipse cx="592" cy="63" rx="172" ry="130" fill="url(#air)"/>
    <ellipse cx="590" cy="70" rx="207" ry="150" fill="url(#falloff)" filter="url(#grain)"/>
    <g fill="#f2f6ff">
      ${field}
    </g>
    <g transform="translate(526 119) rotate(-16)" stroke="#d6e2f1" opacity=".18">
      ${rings(true)}
    </g>
    <g transform="translate(526 119)">
      <circle r="88" stroke="url(#rim)" stroke-width="4.5" filter="url(#soft)" opacity=".72"/>
      <circle r="87.6" fill="url(#body)"/>
      <circle r="87.5" fill="#fff" opacity=".26" filter="url(#grain)"/>
      <circle r="88.25" fill="url(#night)" stroke="url(#rim)" stroke-width="1.2"/>
      <path d="M-43 -76.8 A88 88 0 0 1 83 29.3 A90 90 0 0 0 -43 -76.8Z" fill="url(#rim)"/>
    </g>
    <g transform="translate(526 119) rotate(-16)">
      <g stroke="url(#wake)" clip-path="url(#near)">
        <path d="${orbit(264, 39)}" stroke-width="5.5" opacity=".44" filter="url(#soft)"/>
        ${rings(false)}
        <g stroke-linecap="round">
          ${trails}
          <path class="echo" d="${orbit(264, 39)}" stroke-width="1.6" stroke-dasharray="64 740"/>
          <path class="echo" d="${orbit(261, 38)}" stroke-width=".85" stroke-dasharray="29 740" style="animation-delay:-2.03s"/>
        </g>
      </g>
      <g transform="translate(211 23.44)">
        <g class="sail">
          <g transform="rotate(22)">
            <g class="shimmer">
              <circle r="99" fill="url(#air)" opacity=".83"/>
              <circle r="49" fill="url(#spark)"/>
              <ellipse rx="1.1" ry="79" fill="url(#spark)"/>
              <ellipse rx="66" ry="1" fill="url(#spark)"/>
            </g>
            <path d="M0 -46 C3 -11 7 -4 36 0 C7 4 3 11 0 46 C-3 11 -7 4 -36 0 C-7 -4 -3 -11 0 -46Z" fill="#fff" filter="url(#soft)" opacity=".86"/>
            <path d="M0 -46 C3 -11 7 -4 36 0 C7 4 3 11 0 46 C-3 11 -7 4 -36 0 C-7 -4 -3 -11 0 -46Z" fill="#fff"/>
            <path d="M0 -39 C3 -10 7 -4 28 0 C-2 0 0 -5 0 -39Z M0 39 C-3 10 -7 4 -28 0 C2 0 0 5 0 39Z" fill="url(#silver)"/>
          </g>
        </g>
      </g>
    </g>
    <g font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif">
      <text x="43" y="174" font-size="26" font-weight="500" fill="#f6f7fa" letter-spacing=".15">lazy-jig</text>
      <text x="45" y="199" font-size="13" fill="#a6abb3" letter-spacing="3">行行</text>
    </g>
  </g>
  <rect x=".5" y=".5" width="859" height="239" rx="17.5" stroke="${light ? "#000" : "#9099a7"}" stroke-opacity="${light ? ".35" : ".15"}"/>
</svg>
`;
}

for (const theme of ["dark", "light"]) {
  const svg = hero(theme === "light");
  writeFileSync(new URL(`../assets/hero-${theme}.svg`, import.meta.url), svg);
}
