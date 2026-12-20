import { PLANETS } from "./board.js";

const TRACK = [
  [28, 112],
  [78, 64],
  [132, 100],
  [188, 52],
  [242, 92],
  [296, 56],
  [338, 82],
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothPath(points) {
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

export function pointOnTrack(score) {
  const value = Math.max(0, score);
  if (value >= 361) {
    const extra = Math.min(1, (value - 360) / 80);
    return [lerp(338, 350, extra), lerp(82, 40, extra)];
  }
  for (let i = 0; i < PLANETS.length - 1; i += 1) {
    const start = PLANETS[i];
    const end = PLANETS[i + 1];
    if (value <= end.score) {
      const t = (value - start.score) / (end.score - start.score);
      return [lerp(TRACK[i][0], TRACK[i + 1][0], t), lerp(TRACK[i][1], TRACK[i + 1][1], t)];
    }
  }
  return TRACK[TRACK.length - 1];
}

function headingAt(score) {
  const a = pointOnTrack(Math.max(0, score - 6));
  const b = pointOnTrack(score + 6);
  return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
}

function labelY(name, y, index) {
  if (name === "Saturn") return y - 28;
  if (name === "Jupiter") return y + 32;
  if (name === "Earth") return y + 28;
  if (name === "Pluto") return y + 26;
  return index % 2 === 0 ? y + 28 : y - 18;
}

function planetArt(name, x, y, lit) {
  const dim = lit ? 1 : 0.42;
  const glow = lit
    ? `<circle cx="${x}" cy="${y}" r="${name === "Jupiter" ? 22 : name === "Saturn" ? 24 : 16}" fill="${
        name === "Earth"
          ? "#3B82F6"
          : name === "Mars"
            ? "#E07A4A"
            : name === "Jupiter"
              ? "#E0A85A"
              : name === "Saturn"
                ? "#E8D08A"
                : name === "Uranus"
                  ? "#7EDDD6"
                  : name === "Neptune"
                    ? "#4C74FF"
                    : "#F4EDE4"
      }" opacity=".16"/>`
    : "";

  if (name === "Earth") {
    return `
      <g opacity="${dim}">
        ${glow}
        <circle cx="${x}" cy="${y}" r="12.5" fill="url(#earth)"/>
        <path d="M${x - 7} ${y - 2}c3.4-4.4 8-3.2 9 1.2 2.2 1.2 1.2 5.4-2.2 5.6-4.4 1-8-2.2-6.8-6.8z" fill="#3DDC97" opacity=".92"/>
        <path d="M${x + 1.2} ${y + 3.2}c2.2-1.2 5.4 0 5.4 3.2-2.2 2.2-5.4 1.2-5.4-3.2z" fill="#2FBF71" opacity=".88"/>
        <ellipse cx="${x - 3.4}" cy="${y - 4.4}" rx="3.6" ry="1.8" fill="#fff" opacity=".3"/>
      </g>`;
  }
  if (name === "Mars") {
    return `
      <g opacity="${dim}">
        ${glow}
        <circle cx="${x}" cy="${y}" r="9" fill="url(#mars)"/>
        <circle cx="${x - 2.2}" cy="${y + 1.2}" r="1.6" fill="#8A2E1C" opacity=".55"/>
        <circle cx="${x + 2.6}" cy="${y - 1.6}" r="1.2" fill="#8A2E1C" opacity=".45"/>
        <ellipse cx="${x - 2.2}" cy="${y - 3.2}" rx="2.4" ry="1.2" fill="#fff" opacity=".24"/>
      </g>`;
  }
  if (name === "Jupiter") {
    return `
      <g opacity="${dim}">
        ${glow}
        <clipPath id="jupClip"><circle cx="${x}" cy="${y}" r="16.5"/></clipPath>
        <circle cx="${x}" cy="${y}" r="16.5" fill="url(#jupiter)"/>
        <g clip-path="url(#jupClip)">
          <rect x="${x - 18}" y="${y - 10}" width="36" height="3.4" fill="#E8B56A" opacity=".55"/>
          <rect x="${x - 18}" y="${y - 3.4}" width="36" height="2.8" fill="#C9843A" opacity=".5"/>
          <rect x="${x - 18}" y="${y + 3.2}" width="36" height="3.6" fill="#F0C98A" opacity=".45"/>
          <rect x="${x - 18}" y="${y + 9.6}" width="36" height="2.6" fill="#B56A2E" opacity=".4"/>
          <ellipse cx="${x + 4.4}" cy="${y + 2.2}" rx="3.8" ry="2.3" fill="#C4512C"/>
        </g>
        <ellipse cx="${x - 5.4}" cy="${y - 6.4}" rx="4.4" ry="2.2" fill="#fff" opacity=".22"/>
      </g>`;
  }
  if (name === "Saturn") {
    return `
      <g opacity="${dim}">
        ${glow}
        <ellipse cx="${x}" cy="${y}" rx="22" ry="6.8" fill="none" stroke="#E8D7A2" stroke-width="2.6" transform="rotate(-18 ${x} ${y})" opacity=".92"/>
        <circle cx="${x}" cy="${y}" r="12.5" fill="url(#saturn)"/>
        <ellipse cx="${x}" cy="${y}" rx="22" ry="6.8" fill="none" stroke="#F4E7BE" stroke-width="1.4" transform="rotate(-18 ${x} ${y})" opacity=".55" stroke-dasharray="20 24"/>
        <ellipse cx="${x - 3.2}" cy="${y - 4.4}" rx="3.6" ry="1.7" fill="#fff" opacity=".24"/>
      </g>`;
  }
  if (name === "Uranus") {
    return `
      <g opacity="${dim}">
        ${glow}
        <ellipse cx="${x}" cy="${y}" rx="14.5" ry="3.6" fill="none" stroke="#B9F3F0" stroke-width="1.3" transform="rotate(78 ${x} ${y})" opacity=".72"/>
        <circle cx="${x}" cy="${y}" r="10.5" fill="url(#uranus)"/>
        <ellipse cx="${x - 2.8}" cy="${y - 3.8}" rx="3" ry="1.4" fill="#fff" opacity=".3"/>
      </g>`;
  }
  if (name === "Neptune") {
    return `
      <g opacity="${dim}">
        ${glow}
        <circle cx="${x}" cy="${y}" r="10.2" fill="url(#neptune)"/>
        <ellipse cx="${x - 2.6}" cy="${y - 3.4}" rx="2.8" ry="1.3" fill="#fff" opacity=".26"/>
        <path d="M${x - 5.4} ${y + 1.2}c3.2 2.2 8.6 2.2 12 0" fill="none" stroke="#7EA2FF" stroke-width="1.1" opacity=".48"/>
      </g>`;
  }
  return `
    <g opacity="${dim}">
      ${glow}
      <circle cx="${x}" cy="${y}" r="13.5" fill="#E8EEF8" opacity=".14"/>
      <circle cx="${x}" cy="${y}" r="7" fill="url(#pluto)"/>
      <circle cx="${x + 2.4}" cy="${y - 1.5}" r="1.6" fill="#C9B7A4" opacity=".72"/>
      <ellipse cx="${x - 1.8}" cy="${y - 2.4}" rx="2" ry="1" fill="#fff" opacity=".38"/>
    </g>`;
}

export function solarSystemMarkup(score, litScore = score) {
  const [sx, sy] = pointOnTrack(score);
  const heading = headingAt(score);
  const path = smoothPath(TRACK);
  const traveled = [];
  for (let i = 0; i < PLANETS.length; i += 1) {
    if (score >= PLANETS[i].score) traveled.push(TRACK[i]);
    else {
      traveled.push(pointOnTrack(score));
      break;
    }
  }
  if (score >= 361) traveled.push(pointOnTrack(score));
  const trail = traveled.length > 1 ? smoothPath(traveled) : "";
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
        <stop offset="0%" stop-color="#7DD3FC" stop-opacity=".2"/>
        <stop offset="55%" stop-color="#A78BFA" stop-opacity=".75"/>
        <stop offset="100%" stop-color="#F5D76E" stop-opacity=".4"/>
      </linearGradient>
      <radialGradient id="earth" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#7DD3FC"/>
        <stop offset="55%" stop-color="#2563EB"/>
        <stop offset="100%" stop-color="#0B1F4D"/>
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
        <feGaussianBlur stdDeviation="2.4" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <circle cx="352" cy="28" r="1.1" fill="#F5D76E" opacity=".45"/>
    <circle cx="346" cy="38" r=".8" fill="#F8FAFF" opacity=".35"/>
    <circle cx="356" cy="46" r=".7" fill="#A78BFA" opacity=".4"/>
    <path d="${path}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="7" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="url(#orbitGlow)" stroke-width="1.8" stroke-linecap="round"/>
    <path d="${trail}" fill="none" stroke="#A78BFA" stroke-width="2.4" stroke-linecap="round" opacity=".78"/>
    ${planets}
    <g transform="translate(${sx} ${sy}) rotate(${heading}) scale(1.28)" filter="url(#shipGlow)">
      <circle cx="-12.2" cy="0" r="4.1" fill="#A78BFA" opacity=".34"/>
      <circle cx="-9.6" cy="0" r="2.1" fill="#F5D76E"/>
      <path d="M-7.2 -4.1 L-2.2 0 L-7.2 4.1 L-9.2 0 Z" fill="#C4B5FD"/>
      <ellipse cx="-0.2" cy="0" rx="9.4" ry="3.5" fill="#FFFFFF"/>
      <ellipse cx="-0.2" cy="0" rx="9.4" ry="3.5" fill="none" stroke="#0B1226" stroke-width=".6" opacity=".35"/>
      <circle cx="2.8" cy="0" r="1.8" fill="#38BDF8"/>
    </g>
  `;
}
