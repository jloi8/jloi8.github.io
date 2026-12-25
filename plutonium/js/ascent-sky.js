import { hashString, mulberry32 } from "./rng.js?v=20261224b";

const PALETTE_STOPS = [
  { t: 0, top: [72, 62, 158], mid: [52, 44, 132], bot: [38, 34, 108] },
  { t: 0.18, top: [58, 50, 142], mid: [42, 38, 118], bot: [30, 28, 96] },
  { t: 0.36, top: [42, 40, 124], mid: [30, 30, 98], bot: [20, 20, 74] },
  { t: 0.55, top: [28, 32, 92], mid: [18, 22, 68], bot: [12, 14, 48] },
  { t: 0.74, top: [16, 18, 52], mid: [10, 12, 36], bot: [6, 8, 24] },
  { t: 0.9, top: [8, 8, 24], mid: [5, 5, 16], bot: [3, 3, 10] },
  { t: 1, top: [5, 4, 14], mid: [3, 2, 9], bot: [1, 1, 5] },
];

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRgb(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function rgbCss(rgb) {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

export function spaceDepth(score) {
  return clamp01((Number(score) || 0) / 360);
}

export function spaceBand(score) {
  const shown = Math.max(0, Number(score) || 0);
  if (shown >= 250) return "deep";
  if (shown >= 70) return "mid";
  return "early";
}

export function spacePalette(score) {
  const t = spaceDepth(score);
  let index = 0;
  while (index < PALETTE_STOPS.length - 2 && PALETTE_STOPS[index + 1].t < t) index += 1;
  const from = PALETTE_STOPS[index];
  const to = PALETTE_STOPS[index + 1];
  const span = Math.max(0.0001, to.t - from.t);
  const local = clamp01((t - from.t) / span);
  const top = mixRgb(from.top, to.top, local);
  const mid = mixRgb(from.mid, to.mid, local);
  const bot = mixRgb(from.bot, to.bot, local);
  return {
    top: rgbCss(top),
    mid: rgbCss(mid),
    bot: rgbCss(bot),
    topRgb: top,
    midRgb: mid,
    botRgb: bot,
    depth: t,
    band: spaceBand(score),
    luminance: (0.2126 * mid[0] + 0.7152 * mid[1] + 0.0722 * mid[2]) / 255,
  };
}

function starFill(rng, depth) {
  const roll = rng();
  if (depth > 0.7) {
    if (roll < 0.55) return "#d8d2ff";
    if (roll < 0.82) return "#fff8e7";
    return "#8fdde0";
  }
  if (roll < 0.5) return "#fff8e7";
  if (roll < 0.78) return "#ffe9a0";
  return "#5ce1e6";
}

export function ascentStarfieldMarkup(score, seedKey = "ascent") {
  const rng = mulberry32(hashString(`${seedKey}:${Math.round(Number(score) || 0)}`));
  const depth = spaceDepth(score);
  const stars = [];
  const count = 92 + Math.round(depth * 28);
  for (let i = 0; i < count; i += 1) {
    const sizeRoll = rng();
    const size = sizeRoll < 0.62 ? 1 : sizeRoll < 0.9 ? 2 : 4;
    const x = Math.round(6 + rng() * 378);
    const y = Math.round(8 + rng() * 1984);
    const opacity = (0.28 + rng() * 0.5) * (depth > 0.75 ? 0.86 : 1);
    stars.push(
      `<rect class="ascent-star s${size}" x="${x}" y="${y}" width="${size}" height="${size}" fill="${starFill(rng, depth)}" opacity="${opacity.toFixed(2)}" />`,
    );
  }
  const sparkles = [];
  const sparkleCount = 7 + Math.round(rng() * 4);
  for (let i = 0; i < sparkleCount; i += 1) {
    const x = Math.round(14 + rng() * 360);
    const y = Math.round(20 + rng() * 1960);
    const color = rng() > 0.5 ? "#fff8e7" : rng() > 0.5 ? "#ffe9a0" : "#5ce1e6";
    sparkles.push(`
      <g class="ascent-sparkle" transform="translate(${x} ${y})" opacity="${(0.34 + rng() * 0.28).toFixed(2)}">
        <rect x="2" y="0" width="2" height="2" fill="${color}" />
        <rect x="0" y="2" width="6" height="2" fill="${color}" />
        <rect x="2" y="4" width="2" height="2" fill="${color}" />
      </g>`);
  }
  return `
    <svg class="ascent-stars" viewBox="0 0 390 2000" preserveAspectRatio="none" aria-hidden="true" shape-rendering="crispEdges">
      ${stars.join("")}
      ${sparkles.join("")}
    </svg>`;
}

function pixelSvg(view, body, className) {
  return `<svg class="${className}" viewBox="${view}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}

function asteroidMarkup(kind = 0) {
  if (kind === 1) {
    return pixelSvg(
      "0 0 12 10",
      `<rect x="3" y="1" width="6" height="1" fill="#c9c2ff"/>
       <rect x="2" y="2" width="8" height="2" fill="#9a93c9"/>
       <rect x="1" y="4" width="10" height="3" fill="#7c83fd"/>
       <rect x="2" y="7" width="8" height="2" fill="#5c5694"/>
       <rect x="4" y="3" width="2" height="2" fill="#16103a"/>
       <rect x="7" y="5" width="2" height="1" fill="#16103a"/>`,
      "pixel-rock",
    );
  }
  return pixelSvg(
    "0 0 10 10",
    `<rect x="3" y="1" width="4" height="1" fill="#c9c2ff"/>
     <rect x="2" y="2" width="6" height="2" fill="#9a93c9"/>
     <rect x="1" y="4" width="8" height="3" fill="#7a74b8"/>
     <rect x="2" y="7" width="6" height="2" fill="#5c5694"/>
     <rect x="4" y="4" width="2" height="2" fill="#16103a"/>`,
    "pixel-rock",
  );
}

function cometMarkup() {
  return pixelSvg(
    "0 0 18 8",
    `<rect x="0" y="3" width="2" height="2" fill="#fff8e7"/>
     <rect x="2" y="3" width="3" height="2" fill="#ffe9a0"/>
     <rect x="5" y="2" width="4" height="3" fill="#5ce1e6"/>
     <rect x="9" y="2" width="3" height="4" fill="#fff8e7"/>
     <rect x="12" y="3" width="4" height="2" fill="#ffd94a"/>
     <rect x="15" y="3" width="2" height="2" fill="#fff8e7"/>`,
    "pixel-comet",
  );
}

function satelliteMarkup() {
  return pixelSvg(
    "0 0 14 8",
    `<rect x="0" y="2" width="3" height="4" fill="#5ce1e6"/>
     <rect x="11" y="2" width="3" height="4" fill="#5ce1e6"/>
     <rect x="4" y="2" width="6" height="4" fill="#fff8e7"/>
     <rect x="6" y="3" width="2" height="2" fill="#7c83fd"/>
     <rect x="6" y="0" width="2" height="2" fill="#ffd94a"/>
     <rect x="6" y="6" width="2" height="2" fill="#c9c2ff"/>`,
    "pixel-sat",
  );
}

function ufoMarkup() {
  return pixelSvg(
    "0 0 16 10",
    `<rect x="5" y="1" width="6" height="3" fill="#5ce1e6"/>
     <rect x="6" y="2" width="2" height="1" fill="#fff8e7"/>
     <rect x="2" y="4" width="12" height="2" fill="#c9c2ff"/>
     <rect x="1" y="5" width="14" height="2" fill="#7c83fd"/>
     <rect x="3" y="7" width="2" height="2" fill="#ffd94a"/>
     <rect x="7" y="7" width="2" height="2" fill="#52e396"/>
     <rect x="11" y="7" width="2" height="2" fill="#ff6b9d"/>`,
    "pixel-ufo",
  );
}

function alienMarkup() {
  return pixelSvg(
    "0 0 10 12",
    `<rect x="2" y="1" width="6" height="5" fill="#52e396"/>
     <rect x="3" y="2" width="1" height="2" fill="#0e0929"/>
     <rect x="6" y="2" width="1" height="2" fill="#0e0929"/>
     <rect x="4" y="5" width="2" height="1" fill="#0e0929"/>
     <rect x="3" y="6" width="4" height="3" fill="#3bbf78"/>
     <rect x="1" y="7" width="2" height="2" fill="#52e396"/>
     <rect x="7" y="7" width="2" height="2" fill="#52e396"/>
     <rect x="3" y="9" width="1" height="2" fill="#52e396"/>
     <rect x="6" y="9" width="1" height="2" fill="#52e396"/>`,
    "pixel-alien",
  );
}

function nebulaMarkup() {
  return pixelSvg(
    "0 0 22 12",
    `<rect x="2" y="4" width="4" height="4" fill="#7c83fd" opacity="0.7"/>
     <rect x="6" y="2" width="6" height="6" fill="#5ce1e6" opacity="0.45"/>
     <rect x="11" y="4" width="5" height="5" fill="#ff6b9d" opacity="0.4"/>
     <rect x="8" y="6" width="4" height="3" fill="#c9c2ff" opacity="0.5"/>
     <rect x="15" y="3" width="3" height="3" fill="#7c83fd" opacity="0.35"/>`,
    "pixel-nebula",
  );
}

function shootingStarMarkup() {
  return pixelSvg(
    "0 0 16 10",
    `<rect x="12" y="1" width="2" height="2" fill="#fff8e7"/>
     <rect x="10" y="3" width="2" height="2" fill="#ffe9a0"/>
     <rect x="8" y="5" width="2" height="2" fill="#5ce1e6"/>
     <rect x="6" y="6" width="2" height="1" fill="#c9c2ff"/>
     <rect x="4" y="7" width="2" height="1" fill="#7c83fd"/>`,
    "pixel-shoot",
  );
}

function detailNode({ kind, markup, left, top, delay, drift }) {
  return `<i class="ascent-detail ${kind}" style="left:${left}%;top:${top}%;animation-delay:${delay}ms;--drift:${drift}px">${markup}</i>`;
}

export function ascentDetailsMarkup(score) {
  const shown = Math.max(0, Number(score) || 0);
  const band = spaceBand(shown);
  const rng = mulberry32(hashString(`details:${Math.round(shown)}`));
  const bits = [];

  if (shown >= 30) {
    bits.push(detailNode({ kind: "rock rock-a", markup: asteroidMarkup(0), left: 6, top: 62, delay: 0, drift: 8 }));
    bits.push(detailNode({ kind: "rock rock-b", markup: asteroidMarkup(1), left: 86, top: 54, delay: 180, drift: -6 }));
  }
  if (shown >= 70) {
    bits.push(detailNode({ kind: "rock rock-c", markup: asteroidMarkup(rng() > 0.5 ? 1 : 0), left: 10, top: 28, delay: 90, drift: 5 }));
    bits.push(detailNode({ kind: "comet", markup: cometMarkup(), left: 78, top: 22, delay: 240, drift: 10 }));
  }
  if (shown >= 120) {
    bits.push(detailNode({ kind: "sat", markup: satelliteMarkup(), left: 8, top: 74, delay: 120, drift: 7 }));
  }
  if (band === "deep" || shown >= 180) {
    bits.push(detailNode({ kind: "nebula", markup: nebulaMarkup(), left: 4, top: 18, delay: 0, drift: 4 }));
    bits.push(detailNode({ kind: "shoot", markup: shootingStarMarkup(), left: 80, top: 16, delay: 300, drift: 12 }));
    bits.push(detailNode({ kind: "rock rock-d", markup: asteroidMarkup(1), left: 88, top: 70, delay: 160, drift: -5 }));
  }
  if (shown >= 250) {
    bits.push(detailNode({ kind: "ufo", markup: ufoMarkup(), left: 7, top: 48, delay: 80, drift: 6 }));
    bits.push(detailNode({ kind: "alien", markup: alienMarkup(), left: 88, top: 40, delay: 200, drift: 4 }));
  }
  if (shown >= 320) {
    bits.push(detailNode({ kind: "ufo ufo-b", markup: ufoMarkup(), left: 82, top: 78, delay: 260, drift: -7 }));
    bits.push(detailNode({ kind: "nebula nebula-b", markup: nebulaMarkup(), left: 70, top: 8, delay: 40, drift: 3 }));
  }

  return bits.join("");
}
