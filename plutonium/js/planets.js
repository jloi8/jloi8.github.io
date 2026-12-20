import { PLANETS } from "./board.js";

export const TRACK = [
  [30, 118],
  [80, 70],
  [134, 108],
  [190, 56],
  [244, 98],
  [298, 60],
  [336, 88],
];

const DEEP_SPACE = [350, 42];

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
  if (name === "Saturn") return y - 30;
  if (name === "Jupiter") return y + 34;
  if (name === "Earth") return y + 30;
  if (name === "Pluto") return y + 28;
  return index % 2 === 0 ? y + 30 : y - 20;
}

function planetArt(name, x, y, lit) {
  const dim = lit ? 1 : 0.46;
  const glowColor =
    name === "Earth"
      ? "#4ea2ff"
      : name === "Mars"
        ? "#e07a4a"
        : name === "Jupiter"
          ? "#e0a85a"
          : name === "Saturn"
            ? "#e8d08a"
            : name === "Uranus"
              ? "#7eddd6"
              : name === "Neptune"
                ? "#4c74ff"
                : "#f4ede4";
  const glowR = name === "Jupiter" ? 24 : name === "Saturn" ? 26 : name === "Earth" ? 18 : 16;
  const glow = `<circle cx="${x}" cy="${y}" r="${glowR}" fill="${glowColor}" opacity="${lit ? 0.2 : 0.08}"/>`;

  if (name === "Earth") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Earth" opacity="${dim}">
        ${glow}
        <circle cx="${x}" cy="${y}" r="14.2" fill="none" stroke="#9ad4ff" stroke-width="1.4" opacity=".28"/>
        <circle cx="${x}" cy="${y}" r="12.6" fill="url(#earth)"/>
        <path d="M${x - 7.2} ${y - 2.2}c3.5-4.6 8.2-3.3 9.2 1.2 2.3 1.3 1.3 5.6-2.2 5.8-4.5 1-8.2-2.3-7-7z" fill="#3DDC97" opacity=".94"/>
        <path d="M${x + 1.1} ${y + 3.1}c2.3-1.3 5.6 0 5.6 3.3-2.3 2.3-5.6 1.3-5.6-3.3z" fill="#2FBF71" opacity=".9"/>
        <ellipse cx="${x - 3.6}" cy="${y - 4.6}" rx="3.8" ry="1.9" fill="#fff" opacity=".34"/>
        <circle cx="${x + 15.5}" cy="${y - 8.5}" r="2.3" fill="url(#moon)"/>
      </g>`;
  }
  if (name === "Mars") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Mars" opacity="${dim}">
        ${glow}
        <circle cx="${x}" cy="${y}" r="10.4" fill="none" stroke="#ffb089" stroke-width="1.1" opacity=".22"/>
        <circle cx="${x}" cy="${y}" r="9.2" fill="url(#mars)"/>
        <circle cx="${x - 2.3}" cy="${y + 1.3}" r="1.7" fill="#8A2E1C" opacity=".58"/>
        <circle cx="${x + 2.7}" cy="${y - 1.7}" r="1.25" fill="#8A2E1C" opacity=".48"/>
        <ellipse cx="${x - 2.3}" cy="${y - 3.3}" rx="2.5" ry="1.25" fill="#fff" opacity=".28"/>
      </g>`;
  }
  if (name === "Jupiter") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Jupiter" opacity="${dim}">
        ${glow}
        <clipPath id="jupClip"><circle cx="${x}" cy="${y}" r="16.8"/></clipPath>
        <circle cx="${x}" cy="${y}" r="16.8" fill="url(#jupiter)"/>
        <g clip-path="url(#jupClip)">
          <rect x="${x - 18}" y="${y - 10.2}" width="36" height="3.5" fill="#E8B56A" opacity=".58"/>
          <rect x="${x - 18}" y="${y - 3.5}" width="36" height="2.9" fill="#C9843A" opacity=".52"/>
          <rect x="${x - 18}" y="${y + 3.1}" width="36" height="3.7" fill="#F0C98A" opacity=".48"/>
          <rect x="${x - 18}" y="${y + 9.6}" width="36" height="2.7" fill="#B56A2E" opacity=".42"/>
          <ellipse cx="${x + 4.5}" cy="${y + 2.3}" rx="3.9" ry="2.4" fill="#C4512C"/>
        </g>
        <ellipse cx="${x - 5.5}" cy="${y - 6.5}" rx="4.5" ry="2.3" fill="#fff" opacity=".26"/>
        <circle cx="${x + 20}" cy="${y + 8}" r="1.7" fill="#d9c4a0"/>
      </g>`;
  }
  if (name === "Saturn") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Saturn" opacity="${dim}">
        ${glow}
        <ellipse cx="${x}" cy="${y}" rx="23.2" ry="7.1" fill="none" stroke="#c9b27a" stroke-width="3.1" transform="rotate(-18 ${x} ${y})" opacity=".55"/>
        <ellipse cx="${x}" cy="${y}" rx="22.2" ry="6.8" fill="none" stroke="#E8D7A2" stroke-width="2.5" transform="rotate(-18 ${x} ${y})" opacity=".94"/>
        <circle cx="${x}" cy="${y}" r="12.6" fill="url(#saturn)"/>
        <ellipse cx="${x}" cy="${y}" rx="22.2" ry="6.8" fill="none" stroke="#F4E7BE" stroke-width="1.35" transform="rotate(-18 ${x} ${y})" opacity=".58" stroke-dasharray="20 24"/>
        <ellipse cx="${x - 3.3}" cy="${y - 4.5}" rx="3.7" ry="1.75" fill="#fff" opacity=".28"/>
      </g>`;
  }
  if (name === "Uranus") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Uranus" opacity="${dim}">
        ${glow}
        <ellipse cx="${x}" cy="${y}" rx="15" ry="3.7" fill="none" stroke="#B9F3F0" stroke-width="1.35" transform="rotate(78 ${x} ${y})" opacity=".76"/>
        <circle cx="${x}" cy="${y}" r="10.7" fill="url(#uranus)"/>
        <ellipse cx="${x - 2.9}" cy="${y - 3.9}" rx="3.1" ry="1.45" fill="#fff" opacity=".32"/>
      </g>`;
  }
  if (name === "Neptune") {
    return `
      <g class="planet ${lit ? "lit" : ""}" data-planet="Neptune" opacity="${dim}">
        ${glow}
        <circle cx="${x}" cy="${y}" r="11.6" fill="none" stroke="#8fb4ff" stroke-width="1.15" opacity=".24"/>
        <circle cx="${x}" cy="${y}" r="10.4" fill="url(#neptune)"/>
        <ellipse cx="${x - 2.7}" cy="${y - 3.5}" rx="2.9" ry="1.35" fill="#fff" opacity=".28"/>
        <path d="M${x - 5.5} ${y + 1.3}c3.3 2.3 8.8 2.3 12.2 0" fill="none" stroke="#7EA2FF" stroke-width="1.15" opacity=".5"/>
      </g>`;
  }
  return `
    <g class="planet ${lit ? "lit" : ""}" data-planet="Pluto" opacity="${dim}">
      ${glow}
      <circle cx="${x}" cy="${y}" r="13.8" fill="#E8EEF8" opacity=".12"/>
      <circle cx="${x}" cy="${y}" r="7.2" fill="url(#pluto)"/>
      <circle cx="${x + 2.5}" cy="${y - 1.6}" r="1.65" fill="#C9B7A4" opacity=".74"/>
      <ellipse cx="${x - 1.9}" cy="${y - 2.5}" rx="2.1" ry="1.05" fill="#fff" opacity=".4"/>
      <circle cx="${x + 11}" cy="${y - 7}" r="2.1" fill="#cfc3b4" opacity=".8"/>
    </g>`;
}

function astronautMarkup() {
  return `
    <g id="astronaut" class="astronaut" transform="translate(18 22)">
      <g class="astronaut-bob">
        <ellipse cx="11" cy="28.5" rx="7.5" ry="2.1" fill="#000" opacity=".22"/>
        <rect x="14.6" y="13.2" width="5.2" height="8.4" rx="1.4" fill="#8b97a8"/>
        <rect x="15.4" y="14.2" width="3.6" height="2.1" rx=".6" fill="#3ee0ff" opacity=".7"/>
        <rect x="6.2" y="12.4" width="10.4" height="12.6" rx="3.4" fill="#d7dee8"/>
        <rect x="7.4" y="13.6" width="8" height="7.2" rx="2.6" fill="#1a3148"/>
        <ellipse cx="10.2" cy="16.4" rx="2.4" ry="1.5" fill="#7fe7ff" opacity=".55"/>
        <circle cx="11.4" cy="10.2" r="6.1" fill="#e8eef6"/>
        <circle cx="11.4" cy="10.4" r="4.5" fill="#16324a"/>
        <ellipse cx="10.1" cy="9.2" rx="2.1" ry="1.3" fill="#9af0ff" opacity=".7"/>
        <rect x="8.1" y="23.6" width="3.1" height="5.2" rx="1.2" fill="#c5ced8"/>
        <rect x="12.2" y="23.6" width="3.1" height="5.2" rx="1.2" fill="#c5ced8"/>
        <rect x="4.4" y="15.2" width="2.6" height="6.4" rx="1.2" fill="#d7dee8"/>
        <rect x="16.2" y="15.4" width="2.6" height="6.2" rx="1.2" fill="#d7dee8"/>
        <circle cx="17.6" cy="22.4" r="1.1" fill="#ffb020" opacity=".85"/>
      </g>
    </g>`;
}

function shipMarkup() {
  return `
    <g id="ship" class="ship">
      <g class="ship-plume" opacity="0">
        <ellipse class="plume-outer" cx="-16.5" cy="0" rx="8.4" ry="3.4" fill="#ffb020" opacity=".55"/>
        <ellipse class="plume-mid" cx="-13.4" cy="0" rx="5.2" ry="2.2" fill="#ffe08a" opacity=".8"/>
        <ellipse class="plume-core" cx="-10.8" cy="0" rx="2.6" ry="1.2" fill="#fff6d2"/>
      </g>
      <path d="M-8.6 -5.1 L-2.4 0 L-8.6 5.1 L-11.2 0 Z" fill="#7f93a8"/>
      <path d="M-8.2 -4.2 L-3.2 0 L-8.2 4.2 L-10.2 0 Z" fill="#c5d2e0"/>
      <ellipse cx="0.4" cy="0" rx="10.2" ry="4.1" fill="#e8eef6"/>
      <ellipse cx="0.4" cy="0" rx="10.2" ry="4.1" fill="none" stroke="#1a2433" stroke-width=".8"/>
      <path d="M-6.4 -3.6 L8.6 -2.2 L8.6 2.2 L-6.4 3.6 Z" fill="#9aabbd" opacity=".35"/>
      <rect x="3.2" y="-1.7" width="4.4" height="3.4" rx="1.2" fill="#1d4f78"/>
      <rect x="3.7" y="-1.2" width="3.3" height="2.4" rx=".8" fill="#3ee0ff"/>
      <circle cx="-1.4" cy="0" r="1.15" fill="#ffb020"/>
      <path d="M8.8 -1.5 L13.4 0 L8.8 1.5 Z" fill="#f0c14a"/>
    </g>`;
}

export function solarSystemMarkup(litScore = 0) {
  const path = orbitPathD(litScore);
  const planets = PLANETS.map((planet, i) => {
    const [x, y] = TRACK[i];
    const lit = litScore >= planet.score;
    return `
      ${planetArt(planet.name, x, y, lit)}
      <text x="${x}" y="${labelY(planet.name, y, i)}" text-anchor="middle" class="planet-label ${lit ? "lit" : ""}">${planet.name}</text>
    `;
  }).join("");

  return `
    <defs>
      <linearGradient id="orbitGlow" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#3ee0ff" stop-opacity=".25"/>
        <stop offset="55%" stop-color="#f0c14a" stop-opacity=".8"/>
        <stop offset="100%" stop-color="#3dff9a" stop-opacity=".45"/>
      </linearGradient>
      <linearGradient id="trailGlow" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#3ee0ff"/>
        <stop offset="100%" stop-color="#f0c14a"/>
      </linearGradient>
      <radialGradient id="earth" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#8fd4ff"/>
        <stop offset="55%" stop-color="#2563EB"/>
        <stop offset="100%" stop-color="#0B1F4D"/>
      </radialGradient>
      <radialGradient id="moon" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#f4f7ff"/>
        <stop offset="100%" stop-color="#8b93a3"/>
      </radialGradient>
      <radialGradient id="mars" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#F0A07A"/>
        <stop offset="60%" stop-color="#C4512C"/>
        <stop offset="100%" stop-color="#6B2416"/>
      </radialGradient>
      <radialGradient id="jupiter" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#F6D7A2"/>
        <stop offset="55%" stop-color="#D89A4A"/>
        <stop offset="100%" stop-color="#8A4E1E"/>
      </radialGradient>
      <radialGradient id="saturn" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#F8E7B0"/>
        <stop offset="60%" stop-color="#D4B56A"/>
        <stop offset="100%" stop-color="#8A6A2E"/>
      </radialGradient>
      <radialGradient id="uranus" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#D9FFFB"/>
        <stop offset="60%" stop-color="#7EDDD6"/>
        <stop offset="100%" stop-color="#2A7C86"/>
      </radialGradient>
      <radialGradient id="neptune" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#8FB4FF"/>
        <stop offset="55%" stop-color="#2F5BFF"/>
        <stop offset="100%" stop-color="#132A7A"/>
      </radialGradient>
      <radialGradient id="pluto" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="55%" stop-color="#E4D7C8"/>
        <stop offset="100%" stop-color="#8E8378"/>
      </radialGradient>
      <filter id="shipGlow" x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="1.6" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <rect x="0" y="0" width="360" height="168" fill="#071018"/>
    <circle cx="52" cy="18" r="1" fill="#F5D76E" opacity=".5"/>
    <circle cx="118" cy="14" r=".8" fill="#F8FAFF" opacity=".4"/>
    <circle cx="168" cy="22" r="1.1" fill="#A78BFA" opacity=".35"/>
    <circle cx="214" cy="12" r=".7" fill="#F8FAFF" opacity=".45"/>
    <circle cx="268" cy="20" r="1" fill="#7fe7ff" opacity=".4"/>
    <circle cx="312" cy="16" r=".8" fill="#F5D76E" opacity=".4"/>
    <circle cx="344" cy="28" r="1.1" fill="#F5D76E" opacity=".45"/>
    <circle cx="348" cy="48" r=".8" fill="#F8FAFF" opacity=".35"/>
    ${astronautMarkup()}
    <path id="orbit-path" d="${path}" fill="none" stroke="rgba(180,210,230,.16)" stroke-width="7" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="url(#orbitGlow)" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>
    <path id="orbit-trail" d="${path}" fill="none" stroke="url(#trailGlow)" stroke-width="2.6" stroke-linecap="round"/>
    ${planets}
    <g filter="url(#shipGlow)">${shipMarkup()}</g>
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
      node.setAttribute("opacity", lit ? "1" : "0.46");
      node.classList.toggle("lit", lit);
    });
  });
  svg.querySelectorAll(".planet-label").forEach((label, i) => {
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
