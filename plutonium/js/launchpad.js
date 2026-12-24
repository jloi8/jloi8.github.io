import { shouldWearSantaHat } from "./board.js?v=20261224a";

const OUTLINE = "#0e0929";

function rect(x, y, w, h, fill) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
}

function sprite(rows, palette, ox, oy, scale = 2) {
  let out = "";
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    for (let c = 0; c < row.length; c += 1) {
      const fill = palette[row[c]];
      if (!fill) continue;
      out += rect(ox + c * scale, oy + r * scale, scale, scale, fill);
    }
  }
  return out;
}

function starDot(x, y, size, color, cls) {
  return `<rect class="pixel-star ${cls}" x="${x}" y="${y}" width="${size}" height="${size}" fill="${color}"/>`;
}

function starPlus(x, y, color, cls) {
  return `
    <g class="pixel-star ${cls}" transform="translate(${x} ${y})">
      ${rect(2, 0, 2, 2, color)}
      ${rect(0, 2, 6, 2, color)}
      ${rect(2, 4, 2, 2, color)}
    </g>`;
}

const PLUTO_PALETTE = {
  K: OUTLINE,
  F: "#fff8e7",
  H: "#f0dcc8",
  P: "#ff6b9d",
};

const PLUTO_ROWS = [
  "....KKKKK....",
  "..KKFFFFFKK..",
  ".KFFHHHHHHFK.",
  "KFFHHHHHHHHK.",
  "KHHPPHHPPHHK.",
  "KHHPPPPPPHHK.",
  ".KHHPPPPHHK..",
  "..KHHPPHHK...",
  "...KKHHKK....",
  "....KKKK.....",
];

export const ASTRO_PALETTE = {
  K: OUTLINE,
  W: "#fff8e7",
  C: "#5ce1e6",
  S: "#b8fff6",
  B: "#7c83fd",
  G: "#ffd94a",
  P: "#ff6b9d",
};

export const ASTRO_ROWS = [
  ".....KKKKKK.....",
  "....KWWWWWWK....",
  "...KWWWWWWWWK...",
  "..KWWCCCCCCWWK..",
  "..KWCCSSCCCCWK..",
  "..KWCCCCCCCCWK..",
  "..KWWCCCCCCWWK..",
  "...KWWWWWWWWK...",
  "..KKWWWWWWWWKK..",
  "..KWWWWWWWWWWK..",
  "..KWBWWWWWWBWK..",
  "..KWWWWWWWWWWK..",
  "...KWWWWWWWWK...",
  "....KWKKKKWK....",
  "....KWK..KWK....",
  "....KKK..KKK....",
];

export const SANTA_HAT_PALETTE = {
  K: OUTLINE,
  R: "#ff4d5a",
  D: "#d63a48",
  W: "#fff8e7",
};

// Tilted cap; last two rows are the white trim that sits on the helmet.
export const ASTRO_SANTA_HAT_ROWS = [
  "..............WW..",
  ".............WWWW.",
  "............KRRRK.",
  "...........KRRRDK.",
  "..........KRRRRDK.",
  ".........KRRRRRDK.",
  "........KRRRRRRDK.",
  ".......KWWWWWWWWWK",
  ".......KKKKKKKKKKK",
];

// Smaller hat for the rocket nose / cockpit window.
export const ROCKET_SANTA_HAT_ROWS = [
  ".............WW..",
  "............WWWW.",
  "...........KRRRK.",
  "..........KRRRDK.",
  ".........KRRRRDK.",
  "........KWWWWWWWK",
  "........KKKKKKKKK",
];

export function astroSantaHatMarkup(ox, oy, scale) {
  if (!shouldWearSantaHat()) return "";
  const hatOy = oy - (ASTRO_SANTA_HAT_ROWS.length - 2) * scale;
  return `<g class="santa-hat" shape-rendering="crispEdges">${sprite(ASTRO_SANTA_HAT_ROWS, SANTA_HAT_PALETTE, ox - scale, hatOy, scale)}</g>`;
}

export function rocketSantaHatMarkup(ox, oy, scale) {
  if (!shouldWearSantaHat()) return "";
  const hatOy = oy - (ROCKET_SANTA_HAT_ROWS.length - 2) * scale;
  return `<g class="santa-hat" shape-rendering="crispEdges">${sprite(ROCKET_SANTA_HAT_ROWS, SANTA_HAT_PALETTE, ox, hatOy, scale)}</g>`;
}

export function drawPixelSprite(ctx, rows, palette, ox, oy, scale) {
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    for (let c = 0; c < row.length; c += 1) {
      const fill = palette[row[c]];
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(Math.round(ox + c * scale), Math.round(oy + r * scale), Math.round(scale), Math.round(scale));
    }
  }
}

export function drawAstroSantaHat(ctx, ox, oy, scale) {
  if (!shouldWearSantaHat()) return;
  const hatOy = oy - (ASTRO_SANTA_HAT_ROWS.length - 2) * scale;
  drawPixelSprite(ctx, ASTRO_SANTA_HAT_ROWS, SANTA_HAT_PALETTE, ox - scale, hatOy, scale);
}

export function drawRocketSantaHat(ctx, ox, oy, scale) {
  if (!shouldWearSantaHat()) return;
  const hatOy = oy - (ROCKET_SANTA_HAT_ROWS.length - 2) * scale;
  drawPixelSprite(ctx, ROCKET_SANTA_HAT_ROWS, SANTA_HAT_PALETTE, ox, hatOy, scale);
}

export const ROCKET_PALETTE = {
  K: OUTLINE,
  W: "#fff8e7",
  R: "#ff6b9d",
  C: "#5ce1e6",
  S: "#b8fff6",
  G: "#ffd94a",
  Y: "#ffe9a0",
  O: "#ff8a3a",
  N: "#3a3358",
};

export const ROCKET_ROWS = [
  ".......KK.......",
  "......KRRK......",
  ".....KRRRRK.....",
  "....KRRRRRRK....",
  "....KRWWWWRK....",
  "...KWWWWWWWWK...",
  "...KWWWCCWWWK...",
  "...KWWCSSCWWK...",
  "...KWWWCCWWWK...",
  "...KWWWWWWWWK...",
  "....KWWWWWWK....",
  "...KKWWWWWWKK...",
  "..KRRKWWWWKRRK..",
  ".KRRRKWWWWKRRRK.",
  "..KKKKKNNKKKKK..",
  "......KNNK......",
];

function padMarkup() {
  return `
    <g class="launch-pad" shape-rendering="crispEdges">
      ${rect(70, 392, 220, 10, OUTLINE)}
      ${rect(74, 396, 212, 20, "#7c83fd")}
      ${rect(74, 396, 212, 4, "#fff8e7")}
      ${rect(86, 404, 16, 6, "#ffd94a")}
      ${rect(118, 404, 16, 6, "#ffd94a")}
      ${rect(150, 404, 16, 6, "#ffd94a")}
      ${rect(182, 404, 16, 6, "#ffd94a")}
      ${rect(214, 404, 16, 6, "#ffd94a")}
      ${rect(246, 404, 16, 6, "#ffd94a")}
      ${rect(90, 416, 18, 24, OUTLINE)}
      ${rect(94, 416, 10, 24, "#5b4ea8")}
      ${rect(252, 416, 18, 24, OUTLINE)}
      ${rect(256, 416, 10, 24, "#5b4ea8")}
      ${rect(62, 438, 236, 14, OUTLINE)}
      ${rect(66, 440, 228, 8, "#312682")}
      ${rect(168, 386, 24, 8, "#ffd94a")}
      ${rect(172, 388, 16, 4, "#fff8e7")}
    </g>`;
}

export function launchpadSceneMarkup() {
  return `
    <svg class="launch-scene-svg" viewBox="0 0 360 480" width="360" height="480" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Cute 8-bit rocket waiting on the launchpad" shape-rendering="crispEdges">
      <rect x="0" y="0" width="360" height="480" fill="#261d68"/>
      <rect x="0" y="0" width="360" height="210" fill="#312682"/>
      <rect x="0" y="340" width="360" height="140" fill="#1b1448"/>
      ${starDot(22, 22, 3, "#fff8e7", "twinkle-a")}
      ${starDot(58, 54, 3, "#ffe9a0", "twinkle-b")}
      ${starDot(96, 18, 3, "#5ce1e6", "twinkle-c")}
      ${starDot(138, 46, 3, "#fff8e7", "twinkle-a")}
      ${starDot(188, 16, 3, "#ffe9a0", "twinkle-b")}
      ${starDot(236, 50, 3, "#fff8e7", "twinkle-c")}
      ${starDot(312, 28, 3, "#5ce1e6", "twinkle-a")}
      ${starDot(338, 72, 3, "#ffe9a0", "twinkle-b")}
      ${starDot(18, 108, 3, "#5ce1e6", "twinkle-c")}
      ${starDot(72, 148, 3, "#fff8e7", "twinkle-a")}
      ${starDot(148, 122, 3, "#ffe9a0", "twinkle-b")}
      ${starDot(292, 136, 3, "#fff8e7", "twinkle-c")}
      ${starDot(330, 168, 3, "#5ce1e6", "twinkle-a")}
      ${starDot(44, 214, 3, "#ffe9a0", "twinkle-b")}
      ${starDot(318, 228, 3, "#fff8e7", "twinkle-c")}
      ${starDot(28, 286, 3, "#5ce1e6", "twinkle-a")}
      ${starDot(332, 302, 3, "#ffe9a0", "twinkle-b")}
      ${starPlus(118, 34, "#fff8e7", "twinkle-b")}
      ${starPlus(86, 78, "#ffe9a0", "twinkle-a")}
      ${starPlus(34, 168, "#5ce1e6", "twinkle-c")}
      ${starPlus(326, 118, "#fff8e7", "twinkle-b")}
      <g class="launch-pluto" transform="translate(246 58)" shape-rendering="crispEdges">
        ${sprite(PLUTO_ROWS, PLUTO_PALETTE, 0, 0, 3)}
      </g>
      ${padMarkup()}
      <rect id="launch-rocket-slot" class="launch-rocket-slot" x="132" y="328" width="64" height="64" fill="transparent"/>
      <g class="launch-astro" transform="translate(236 344)" shape-rendering="crispEdges">
        <g class="astronaut-bob">
          ${sprite(ASTRO_ROWS, ASTRO_PALETTE, 0, 0, 3)}
          ${astroSantaHatMarkup(0, 0, 3)}
          ${rect(40, 27, 6, 14, OUTLINE)}
          ${rect(42, 29, 6, 12, "#7c83fd")}
          ${rect(42, 33, 6, 3, "#5ce1e6")}
          ${rect(46, 39, 3, 3, "#ffd94a")}
        </g>
      </g>
    </svg>`;
}

export function launchRocketMarkup() {
  const sparks = Array.from({ length: 10 }, (_, i) => {
    const left = 18 + (i % 5) * 14;
    const delay = (i % 5) * 40;
    return `<i class="rocket-spark spark-${i % 4}" style="left:${left}%;animation-delay:${delay}ms"></i>`;
  }).join("");
  const padSmoke = Array.from({ length: 7 }, (_, i) => `<b class="pad-smoke pad-smoke-${i}"></b>`).join("");
  return `
    ${padSmoke}
    <div class="launch-rocket" id="launch-rocket">
      <div class="rocket-trail" aria-hidden="true">${sparks}</div>
      <svg class="launch-rocket-svg" viewBox="0 0 64 120" overflow="visible" preserveAspectRatio="xMidYMin meet" shape-rendering="crispEdges" aria-hidden="true">
        <g class="launch-plume" opacity="0">
          ${rect(26, 64, 12, 16, "#fff8e7")}
          ${rect(22, 78, 20, 14, "#ffd94a")}
          ${rect(16, 90, 32, 12, "#ffe9a0")}
          ${rect(20, 100, 24, 10, "#ff8a3a")}
          ${rect(26, 108, 12, 8, "#ff6b5a")}
        </g>
        ${sprite(ROCKET_ROWS, ROCKET_PALETTE, 0, 0, 4)}
        ${rocketSantaHatMarkup(0, 0, 4)}
      </svg>
    </div>`;
}

export function ascentRocketMarkup() {
  return `
    <svg class="ascent-rocket-svg" viewBox="0 0 64 120" overflow="visible" preserveAspectRatio="xMidYMin meet" shape-rendering="crispEdges" aria-hidden="true">
      <g class="ascent-plume">
        ${rect(26, 64, 12, 16, "#fff8e7")}
        ${rect(22, 78, 20, 14, "#ffd94a")}
        ${rect(16, 90, 32, 12, "#ffe9a0")}
        ${rect(20, 100, 24, 10, "#ff8a3a")}
        ${rect(26, 108, 12, 8, "#ff6b5a")}
      </g>
      ${sprite(ROCKET_ROWS, ROCKET_PALETTE, 0, 0, 4)}
      ${rocketSantaHatMarkup(0, 0, 4)}
    </svg>`;
}

export function liftoffFxMarkup() {
  const flames = Array.from({ length: 16 }, (_, i) => {
    const left = 2 + i * 6.2;
    return `<i class="pixel-flame flame-${i % 4}" style="left:${left}%"></i>`;
  }).join("");
  const smoke = Array.from({ length: 14 }, (_, i) => {
    const left = 1 + i * 7.1;
    const delay = (i % 6) * 50;
    return `<b class="pixel-smoke smoke-${i % 3}" style="left:${left}%;animation-delay:${delay}ms"></b>`;
  }).join("");
  return `${smoke}${flames}`;
}
