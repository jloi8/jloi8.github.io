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

const ASTRO_PALETTE = {
  K: OUTLINE,
  W: "#fff8e7",
  C: "#5ce1e6",
  S: "#b8fff6",
  B: "#7c83fd",
  G: "#ffd94a",
  P: "#ff6b9d",
};

const ASTRO_ROWS = [
  ".....KKKKKK.....",
  "....KWWWWWWK....",
  "...KWWWWWWWWK...",
  "..KWWCCCCCCWWK..",
  "..KWCCSSCCCCWK..",
  "..KWCCCCCCCCWK..",
  "..KWWCCCCCCWWK..",
  "...KWWWWWWWWK...",
  "....KWWWWWWK....",
  "...KKWWWWWWKK...",
  "..KWWWWWWWWWWK..",
  "..KWBWWWWWWBWK..",
  "..KWWWWWWWWWWK..",
  "...KWWWWWWWWK...",
  "....KWKKKKWK....",
  "....KWK..KWK....",
  "....KKK..KKK....",
];

const ROCKET_PALETTE = {
  K: OUTLINE,
  W: "#fff8e7",
  R: "#ff6b9d",
  C: "#5ce1e6",
  S: "#b8fff6",
  G: "#ffd94a",
  Y: "#ffe9a0",
  O: "#ff8a3a",
};

const ROCKET_ROWS = [
  ".......KK.......",
  "......KRRK......",
  ".....KRRRRK.....",
  ".....KRWWRK.....",
  "....KWWWWWWK....",
  "....KWWCCWWK....",
  "....KWCCCCWK....",
  "....KWCSSCWK....",
  "....KWCCCCWK....",
  "....KWWCCWWK....",
  "....KWWWWWWK....",
  "....KWWWWWWK....",
  "...KKWWWWWWKK...",
  "..KRRKWWWWKRRK..",
  "..KRRKKKKKKRRK..",
  "...KK.KGGK.KK...",
  "......KYYK......",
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
      <g transform="translate(132 324)" shape-rendering="crispEdges">
        <g id="launch-rocket" class="launch-rocket">
          <g class="launch-plume" opacity="0">
            ${rect(22, 68, 8, 10, "#fff8e7")}
            ${rect(18, 76, 16, 10, "#ffd94a")}
            ${rect(14, 84, 24, 10, "#ff8a3a")}
            ${rect(20, 92, 12, 8, "#ff6b5a")}
          </g>
          ${sprite(ROCKET_ROWS, ROCKET_PALETTE, 0, 0, 4)}
        </g>
      </g>
      <g class="launch-astro" transform="translate(236 341)" shape-rendering="crispEdges">
        <g class="astronaut-bob">
          ${sprite(ASTRO_ROWS, ASTRO_PALETTE, 0, 0, 3)}
          ${rect(40, 30, 6, 14, OUTLINE)}
          ${rect(42, 32, 6, 12, "#7c83fd")}
          ${rect(42, 36, 6, 3, "#5ce1e6")}
          ${rect(46, 42, 3, 3, "#ffd94a")}
        </g>
      </g>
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
