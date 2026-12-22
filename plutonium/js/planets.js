import { PLANETS } from "./board.js";

export const TRACK = [
  [30, 78],
  [80, 42],
  [134, 72],
  [190, 34],
  [244, 68],
  [298, 38],
  [336, 62],
];

const DEEP_SPACE = [350, 26];
const OUTLINE = "#0e0929";

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothPath(points) {
  if (points.length < 2) return "";
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x} ${c1y} ${c2x} ${c2y} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

function orbitPoints(score) {
  if (score >= 361) return [...TRACK, DEEP_SPACE];
  return TRACK;
}

export function orbitPathD(score = 0) {
  return smoothPath(orbitPoints(score));
}

function labelY(name, y, index) {
  if (name === "Saturn") return y - 16;
  if (name === "Jupiter") return y + 20;
  if (name === "Earth") return y + 20;
  if (name === "Pluto") return y + 18;
  return index % 2 === 0 ? y + 18 : y - 14;
}

function scoreY(name, y) {
  if (name === "Earth") return 116;
  if (name === "Mars") return 64;
  if (name === "Jupiter") return 112;
  if (name === "Saturn") return 58;
  if (name === "Uranus") return 108;
  if (name === "Neptune") return 62;
  return 98;
}

function scoreX(name, x) {
  if (name === "Pluto") return Math.min(x, 346);
  if (name === "Earth") return Math.max(x, 14);
  return x;
}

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

function starPlus(x, y, color, cls) {
  return `
    <g class="pixel-star ${cls}" transform="translate(${x} ${y})">
      ${rect(2, 0, 2, 2, color)}
      ${rect(0, 2, 6, 2, color)}
      ${rect(2, 4, 2, 2, color)}
    </g>`;
}

function starDot(x, y, size, color, cls) {
  return `<rect class="pixel-star ${cls}" x="${x}" y="${y}" width="${size}" height="${size}" fill="${color}"/>`;
}

function starfieldMarkup() {
  return `
    ${starDot(18, 8, 2, "#fff8e7", "twinkle-a")}
    ${starDot(46, 22, 2, "#ffe9a0", "twinkle-b")}
    ${starDot(72, 6, 2, "#5ce1e6", "twinkle-c")}
    ${starDot(108, 14, 2, "#fff8e7", "twinkle-a")}
    ${starDot(146, 6, 2, "#ffe9a0", "twinkle-b")}
    ${starDot(176, 18, 2, "#fff8e7", "twinkle-c")}
    ${starDot(214, 8, 2, "#5ce1e6", "twinkle-a")}
    ${starDot(248, 16, 2, "#fff8e7", "twinkle-b")}
    ${starDot(286, 6, 2, "#ffe9a0", "twinkle-c")}
    ${starDot(322, 14, 2, "#fff8e7", "twinkle-a")}
    ${starDot(348, 26, 2, "#5ce1e6", "twinkle-b")}
    ${starDot(12, 40, 2, "#ffe9a0", "twinkle-c")}
    ${starDot(58, 112, 2, "#fff8e7", "twinkle-a")}
    ${starDot(102, 118, 2, "#5ce1e6", "twinkle-b")}
    ${starDot(168, 114, 2, "#ffe9a0", "twinkle-c")}
    ${starDot(228, 116, 2, "#fff8e7", "twinkle-a")}
    ${starDot(274, 110, 2, "#5ce1e6", "twinkle-b")}
    ${starDot(330, 114, 2, "#ffe9a0", "twinkle-c")}
    ${starPlus(92, 8, "#fff8e7", "twinkle-b")}
    ${starPlus(198, 4, "#ffe9a0", "twinkle-a")}
    ${starPlus(304, 20, "#5ce1e6", "twinkle-c")}
    ${starPlus(24, 100, "#fff8e7", "twinkle-a")}
    ${starPlus(340, 92, "#ffe9a0", "twinkle-b")}
  `;
}

const PLANET_PALETTE = {
  K: OUTLINE,
  B: "#5aa4ff",
  N: "#3b6dff",
  L: "#8aecff",
  G: "#52e396",
  E: "#7af0b0",
  R: "#ff6b5a",
  M: "#ff9a7a",
  D: "#c4453a",
  J: "#ffd94a",
  C: "#fff1c2",
  O: "#ffb347",
  P: "#ff6b9d",
  S: "#ffe08a",
  U: "#5ce1e6",
  I: "#b8fff6",
  T: "#3ec8d0",
  V: "#5b6cff",
  W: "#8aa0ff",
  Z: "#3a4ad6",
  A: "#7c83fd",
  F: "#fff8e7",
  H: "#f0dcc8",
  Q: "#d7c4b0",
  Y: "#ffd94a",
};

const EARTH_ROWS = [
  "......KKKKK......",
  "....KKLBBBBKK....",
  "...KLGGBBBBBBK...",
  "..KBBGGGGBBBBBK..",
  ".KBBBGGGBBBBGGBK.",
  "KBBBBBBBBGGBBBBBK",
  "KBBBBBBBGGBBBBBBK",
  "KNBBBBBBBBBBBBBBK",
  "KNNBBBBBBBBBBBBBK",
  ".KNNNBBBBBBBBBBK.",
  "..KNNNBBBBBBBBK..",
  "...KKNNBBBBBKK...",
  ".....KKKKKKK.....",
];

const MARS_ROWS = [
  "....KKKKK....",
  "..KKMMMMMKK..",
  ".KMMRRRRRMMK.",
  "KMRRDDRRRRRMK",
  "KRRRRRRRDDRRK",
  "KRRDDRRRRRRRK",
  ".KRRRRRRRRRK.",
  "..KKRRRRRKK..",
  "....KKKKK....",
];

const JUPITER_ROWS = [
  "......KKKKK......",
  "....KKCCCCCKK....",
  "...KCCCCCCCCCK...",
  "..KJJJJJJJJJJJK..",
  ".KOOOOOOOOOOOOOK.",
  "KOOOOOPPPPOOOOOOK",
  "KSSSSSSSSSSSSSSSK",
  "KOOOOOOOOOOOOOOOK",
  ".KJJJJJJJJJJJJJK.",
  "..KOOOOOOOOOOOK..",
  "...KKOOOOOOOKK...",
  ".....KKKKKKK.....",
];

const SATURN_ROWS = [
  ".......KKKKK.......",
  ".....KKCCCCCKK.....",
  "....KCCCCCCCCCK....",
  "...KJJJJJJJJJJJK...",
  "..KJJJJJJJJJJJJJK..",
  "..KSSSSSSSSSSSSSK..",
  "...KJJJJJJJJJJJK...",
  "....KKJJJJJJJKK....",
  "......KKKKKKK......",
];

const URANUS_ROWS = [
  ".....KKKKK.....",
  "...KKIIIIKKK...",
  "..KIIIIIIIIK...",
  ".KUUUUUUUUUUK..",
  "KUUUUUUUUUUUUK.",
  "KUUUUUUUUUUUUK.",
  ".KTTTTTTTTTTK..",
  "..KTTTTTTTTK...",
  "...KKTTTTKKK...",
  ".....KKKKK.....",
];

const NEPTUNE_ROWS = [
  ".....KKKKK.....",
  "...KKWWWWKKK...",
  "..KWWWWWWWWK...",
  ".KVVVVVVVVVVK..",
  "KVVVAAAAAAVVVK.",
  "KVVVVVVVVVVVVK.",
  ".KZZZZZZZZZZK..",
  "..KZZZZZZZZK...",
  "...KKZZZZKKK...",
  ".....KKKKK.....",
];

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

function spriteAt(rows, x, y, scale = 2) {
  const w = rows[0].length * scale;
  const h = rows.length * scale;
  return sprite(rows, PLANET_PALETTE, Math.round(x - w / 2), Math.round(y - h / 2), scale);
}

function planetArt(name, x, y, lit) {
  const dim = lit ? 1 : 0.78;

  if (name === "Earth") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Earth" opacity="${dim}" shape-rendering="crispEdges">
        ${spriteAt(EARTH_ROWS, x, y, 2)}
      </g>`;
  }
  if (name === "Mars") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Mars" opacity="${dim}" shape-rendering="crispEdges">
        ${spriteAt(MARS_ROWS, x, y, 2)}
      </g>`;
  }
  if (name === "Jupiter") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Jupiter" opacity="${dim}" shape-rendering="crispEdges">
        ${spriteAt(JUPITER_ROWS, x, y, 2)}
      </g>`;
  }
  if (name === "Saturn") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Saturn" opacity="${dim}" shape-rendering="crispEdges">
        ${rect(x - 26, y - 4, 52, 2, OUTLINE)}
        ${rect(x - 24, y - 2, 48, 6, "#ffe9a0")}
        ${rect(x - 26, y + 4, 52, 2, OUTLINE)}
        ${rect(x - 22, y, 10, 2, "#ffd94a")}
        ${rect(x + 12, y, 10, 2, "#ffd94a")}
        ${spriteAt(SATURN_ROWS, x, y, 2)}
      </g>`;
  }
  if (name === "Uranus") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Uranus" opacity="${dim}" shape-rendering="crispEdges">
        ${spriteAt(URANUS_ROWS, x, y, 2)}
      </g>`;
  }
  if (name === "Neptune") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Neptune" opacity="${dim}" shape-rendering="crispEdges">
        ${spriteAt(NEPTUNE_ROWS, x, y, 2)}
      </g>`;
  }
  return `
    <g class="planet ${lit ? "lit" : ""}" data-planet="Pluto" opacity="${dim}" shape-rendering="crispEdges">
      ${spriteAt(PLUTO_ROWS, x, y, 2)}
    </g>`;
}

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
  "..KKWWWWWWWWKK..",
  "..KWWWWWWWWWWK..",
  "..KWBWWWWWWBWK..",
  "..KWWWWWWWWWWK..",
  "...KWWWWWWWWK...",
  "....KWKKKKWK....",
  "....KWK..KWK....",
  "....KKK..KKK....",
];

function astronautMarkup() {
  return `
    <g id="astronaut" class="astronaut" transform="translate(6 4)" shape-rendering="crispEdges">
      <g class="astronaut-bob">
        ${sprite(ASTRO_ROWS, ASTRO_PALETTE, 0, 0, 2)}
        ${rect(26, 18, 4, 10, OUTLINE)}
        ${rect(28, 20, 4, 8, "#7c83fd")}
        ${rect(28, 22, 4, 2, "#5ce1e6")}
        ${rect(30, 28, 2, 2, "#ffd94a")}
      </g>
    </g>`;
}

const SHIP_PALETTE = {
  K: OUTLINE,
  W: "#fff8e7",
  R: "#ff6b9d",
  C: "#5ce1e6",
  S: "#b8fff6",
  G: "#ffd94a",
  N: "#3a3358",
};

const SHIP_ROWS = [
  "..............KK",
  "............KKRK",
  "..........KKRRRK",
  "........KKRWWWWK",
  "..KKKKKKWWWWCCWK",
  "KKNNNNKWWWWCSSWK",
  "..KKKKKKWWWWCCWK",
  "........KKWWWWWK",
  "..........KKRRRK",
  "............KKRK",
  "..............KK",
];

function shipMarkup() {
  return `
    <g id="ship" class="ship" shape-rendering="crispEdges">
      <g class="ship-plume" opacity="0">
        ${rect(-26, -4, 4, 8, "#ff8a3a")}
        ${rect(-22, -6, 4, 12, "#ffd94a")}
        ${rect(-18, -4, 4, 8, "#fff8e7")}
        ${rect(-30, -2, 4, 4, "#ff6b9d")}
      </g>
      ${sprite(SHIP_ROWS, SHIP_PALETTE, -16, -11, 2)}
    </g>`;
}

export function solarSystemMarkup(litScore = 0) {
  const path = orbitPathD(litScore);
  const planets = PLANETS.map((planet, i) => {
    const [x, y] = TRACK[i];
    const lit = litScore >= planet.score;
    const markerX = scoreX(planet.name, x);
    const markerY = scoreY(planet.name, y);
    return `
      ${planetArt(planet.name, x, y, lit)}
      <text x="${x}" y="${labelY(planet.name, y, i)}" text-anchor="middle" class="planet-label ${lit ? "lit" : ""}">${planet.name}</text>
      <text x="${markerX + 1}" y="${markerY + 1}" text-anchor="middle" class="planet-score-shadow">${planet.score}</text>
      <text x="${markerX}" y="${markerY}" text-anchor="middle" class="planet-score ${lit ? "lit" : ""}" data-planet-score="${planet.name}" data-score="${planet.score}">${planet.score}</text>
    `;
  }).join("");

  return `
    <rect x="0" y="0" width="360" height="128" fill="#261d68"/>
    <rect x="0" y="0" width="360" height="42" fill="#312682"/>
    <rect x="0" y="86" width="360" height="42" fill="#1b1448"/>
    ${starDot(22, 6, 2, "#fff8e7", "twinkle-b")}
    ${starDot(64, 14, 2, "#5ce1e6", "twinkle-a")}
    ${starDot(118, 4, 2, "#ffe9a0", "twinkle-c")}
    ${starDot(188, 12, 2, "#fff8e7", "twinkle-b")}
    ${starDot(246, 6, 2, "#5ce1e6", "twinkle-a")}
    ${starDot(312, 14, 2, "#ffe9a0", "twinkle-c")}
    ${starDot(338, 4, 2, "#fff8e7", "twinkle-b")}
    ${starPlus(148, 8, "#ffe9a0", "twinkle-a")}
    ${starPlus(278, 10, "#5ce1e6", "twinkle-c")}
    ${starDot(18, 118, 2, "#5ce1e6", "twinkle-a")}
    ${starDot(76, 122, 2, "#fff8e7", "twinkle-b")}
    ${starDot(142, 116, 2, "#ffe9a0", "twinkle-c")}
    ${starDot(208, 122, 2, "#5ce1e6", "twinkle-a")}
    ${starDot(266, 118, 2, "#fff8e7", "twinkle-b")}
    ${starDot(324, 114, 2, "#ffe9a0", "twinkle-c")}
    ${starPlus(48, 108, "#fff8e7", "twinkle-b")}
    ${starPlus(300, 106, "#ffe9a0", "twinkle-a")}
    ${starfieldMarkup()}
    ${astronautMarkup()}
    <path id="orbit-path" d="${path}" fill="none" stroke="#7c83fd" stroke-width="2" stroke-dasharray="3 5" stroke-linecap="square" opacity=".7"/>
    <path id="orbit-trail" d="${path}" fill="none" stroke="#ffd94a" stroke-width="3" stroke-linecap="square"/>
    ${planets}
    ${shipMarkup()}
  `;
}

function closestLength(path, x, y, start, total) {
  let best = start;
  let bestD = Infinity;
  const step = Math.max(0.8, total / 240);
  for (let len = start; len <= total; len += step) {
    const p = path.getPointAtLength(len);
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = len;
    }
  }
  return best;
}

function planetLengths(path) {
  const total = path.getTotalLength();
  const lengths = [0];
  for (let i = 1; i < TRACK.length; i += 1) {
    lengths.push(closestLength(path, TRACK[i][0], TRACK[i][1], lengths[i - 1], total));
  }
  return { total, lengths };
}

export function lengthAtScore(path, score) {
  const { total, lengths } = planetLengths(path);
  const value = Math.max(0, score);
  if (value >= 361) {
    const extra = Math.min(1, (value - 360) / 80);
    return lerp(lengths[lengths.length - 1], total, extra);
  }
  if (value >= 360) return lengths[lengths.length - 1];
  for (let i = 0; i < PLANETS.length - 1; i += 1) {
    const start = PLANETS[i];
    const end = PLANETS[i + 1];
    if (value <= end.score) {
      const t = (value - start.score) / (end.score - start.score);
      return lerp(lengths[i], lengths[i + 1], t);
    }
  }
  return lengths[lengths.length - 1];
}

export function applyFlightProgress(svg, score, { thrusting = false } = {}) {
  if (!svg) return;
  const path = svg.querySelector("#orbit-path");
  const trail = svg.querySelector("#orbit-trail");
  const ship = svg.querySelector("#ship");
  if (!path || !trail || !ship) return;

  const total = path.getTotalLength();
  const dist = Math.max(0, Math.min(total, lengthAtScore(path, score)));
  const point = path.getPointAtLength(dist);
  const look = Math.min(total, dist + 2.4);
  const back = Math.max(0, dist - 2.4);
  const ahead = path.getPointAtLength(look);
  const behind = path.getPointAtLength(back);
  const heading = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI;

  ship.setAttribute("transform", `translate(${point.x} ${point.y}) rotate(${heading})`);
  ship.classList.toggle("thrusting", Boolean(thrusting));

  trail.style.strokeDasharray = `${total}`;
  trail.style.strokeDashoffset = `${Math.max(0, total - dist)}`;

  PLANETS.forEach((planet) => {
    const lit = score >= planet.score;
    svg.querySelectorAll(`[data-planet="${planet.name}"]`).forEach((node) => {
      node.setAttribute("opacity", lit ? "1" : "0.78");
      node.classList.toggle("lit", lit);
    });
  });
  svg.querySelectorAll(".planet-label").forEach((label, i) => {
    label.classList.toggle("lit", score >= PLANETS[i].score);
  });
  svg.querySelectorAll(".planet-score").forEach((label, i) => {
    label.classList.toggle("lit", score >= PLANETS[i].score);
  });
}

export function pointOnCurve(svg, score) {
  const path = svg?.querySelector("#orbit-path");
  if (!path) return null;
  const dist = lengthAtScore(path, score);
  const point = path.getPointAtLength(dist);
  return [point.x, point.y];
}

function portraitPlanet(name) {
  if (name === "Deep Space" || name === "Pluto") return "Pluto";
  return name;
}

export function planetBadgeMarkup(name) {
  const planet = portraitPlanet(name);
  return `
    <svg class="milestone-planet" viewBox="0 0 80 56" role="img" aria-label="${planet}" shape-rendering="crispEdges">
      ${planetArt(planet, 40, 28, true)}
    </svg>`;
}

const ASCENT_PLANET_BOX = {
  Earth: "22 14 36 28",
  Mars: "26 18 28 22",
  Jupiter: "22 14 36 28",
  Saturn: "12 16 56 24",
  Uranus: "24 16 32 24",
  Neptune: "24 16 32 24",
  Pluto: "26 16 28 24",
};

export function ascentPlanetMarkup(name) {
  const planet = portraitPlanet(name);
  const box = ASCENT_PLANET_BOX[planet] || ASCENT_PLANET_BOX.Mars;
  const wide = planet === "Saturn" ? 58 : 52;
  const [, , vbW, vbH] = box.split(" ").map(Number);
  const tall = Math.round(wide * (vbH / vbW));
  return `
    <svg class="ascent-planet-svg" viewBox="${box}" width="${wide}" height="${tall}" role="img" aria-label="${planet}" shape-rendering="crispEdges">
      ${planetArt(planet, 40, 28, true)}
    </svg>`;
}

export function flightPortrait(name) {
  const planet = portraitPlanet(name);
  return `
    <svg class="flight-portrait" viewBox="0 0 148 80" role="img" aria-label="${planet} and astronaut" shape-rendering="crispEdges">
      <rect x="0" y="0" width="148" height="80" fill="#120c32"/>
      ${starDot(14, 10, 2, "#fff8e7", "twinkle-a")}
      ${starDot(72, 12, 2, "#5ce1e6", "twinkle-b")}
      ${starDot(130, 8, 2, "#ffe9a0", "twinkle-c")}
      ${starDot(22, 66, 2, "#5ce1e6", "twinkle-b")}
      ${starPlus(54, 8, "#fff8e7", "twinkle-a")}
      ${starPlus(124, 62, "#ffe9a0", "twinkle-c")}
      <g transform="translate(28 22)"><g class="portrait-astro">${sprite(ASTRO_ROWS, ASTRO_PALETTE, 0, 0, 2)}</g></g>
      ${planetArt(planet, 96, 42, true)}
    </svg>`;
}
