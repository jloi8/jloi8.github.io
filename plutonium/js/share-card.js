import { DEEP_SPACE_SCORE, PLANETS, PLUTO_SCORE } from "./board.js?v=20261223b";
import {
  ASTRO_PALETTE,
  ASTRO_ROWS,
  ROCKET_PALETTE,
  ROCKET_ROWS,
  drawAstroSantaHat,
  drawPixelSprite,
  drawRocketSantaHat,
} from "./launchpad.js?v=20261223b";
import { roundWasHit } from "./share.js?v=20261223b";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;
export const SHARE_CARD_FILENAME = "plutonium-journey.png";
export const SHARE_CARD_FOOTER = "plutonium.day";

const PALETTE = {
  ink: "#0e0929",
  shadow: "#0c0724",
  deep: "#1b1448",
  mid: "#261d68",
  high: "#312682",
  ivory: "#fff8e7",
  muted: "#c9c2ff",
  cyan: "#5ce1e6",
  mint: "#52e396",
  gold: "#ffd94a",
  pink: "#ff6b9d",
  peri: "#7c83fd",
  hit: "#52e396",
  miss: "#ff6b5a",
};

const PLANET_FILL = {
  Earth: "#5aa4ff",
  Mars: "#ff6b5a",
  Jupiter: "#ffd94a",
  Saturn: "#ffe08a",
  Uranus: "#5ce1e6",
  Neptune: "#5b6cff",
  Pluto: "#f0dcc8",
  "Deep Space": "#ffd94a",
};

const STOPS = [
  ...PLANETS,
  { name: "Deep Space", score: DEEP_SPACE_SCORE },
];

function px(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function star(ctx, x, y, color, size = 6) {
  px(ctx, x + size, y, size, size, color);
  px(ctx, x, y + size, size * 3, size, color);
  px(ctx, x + size, y + size * 2, size, size, color);
}

function drawStarfield(ctx) {
  px(ctx, 0, 0, SHARE_CARD_WIDTH, 640, PALETTE.high);
  px(ctx, 0, 640, SHARE_CARD_WIDTH, 640, PALETTE.mid);
  px(ctx, 0, 1280, SHARE_CARD_WIDTH, 640, PALETTE.deep);

  const dots = [
    [72, 88, PALETTE.ivory], [180, 54, PALETTE.gold], [310, 120, PALETTE.cyan],
    [470, 70, PALETTE.ivory], [640, 110, PALETTE.pink], [820, 48, PALETTE.gold],
    [960, 96, PALETTE.cyan], [120, 240, PALETTE.gold], [250, 300, PALETTE.ivory],
    [900, 260, PALETTE.mint], [80, 520, PALETTE.cyan], [980, 500, PALETTE.ivory],
    [60, 760, PALETTE.gold], [1000, 820, PALETTE.pink], [90, 1100, PALETTE.ivory],
    [990, 1180, PALETTE.cyan], [70, 1460, PALETTE.gold], [1010, 1520, PALETTE.mint],
    [140, 1760, PALETTE.ivory], [940, 1800, PALETTE.cyan], [520, 40, PALETTE.ivory],
  ];
  dots.forEach(([x, y, color], i) => {
    px(ctx, x, y, i % 3 === 0 ? 6 : 4, i % 3 === 0 ? 6 : 4, color);
  });
  star(ctx, 200, 160, PALETTE.ivory, 6);
  star(ctx, 860, 200, PALETTE.gold, 6);
  star(ctx, 140, 980, PALETTE.cyan, 6);
  star(ctx, 900, 1340, PALETTE.pink, 6);
  star(ctx, 500, 1860, PALETTE.gold, 5);
}

function drawPixelText(ctx, text, x, y, size, color, align = "center") {
  ctx.fillStyle = color;
  ctx.font = `${size}px "Press Start 2P", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(String(text), x, y);
}

function blob(ctx, x, y, r, fill) {
  px(ctx, x - r + 8, y - r, r * 2 - 16, 8, PALETTE.ink);
  px(ctx, x - r, y - r + 8, r * 2, r * 2 - 16, PALETTE.ink);
  px(ctx, x - r + 8, y + r - 8, r * 2 - 16, 8, PALETTE.ink);
  px(ctx, x - r + 10, y - r + 8, r * 2 - 20, r * 2 - 16, fill);
  px(ctx, x - r + 8, y - r + 10, r * 2 - 16, r * 2 - 20, fill);
}

function drawPlanet(ctx, name, x, y, lit) {
  const fill = PLANET_FILL[name] || PALETTE.ivory;
  const dim = lit ? 1 : 0.45;
  ctx.save();
  ctx.globalAlpha = dim;
  if (name === "Deep Space") {
    star(ctx, x - 18, y - 18, PALETTE.gold, 12);
    ctx.restore();
    return;
  }
  const r = name === "Jupiter" || name === "Saturn" ? 30 : name === "Earth" ? 26 : 22;
  if (name === "Saturn") {
    px(ctx, x - 46, y - 6, 92, 12, PALETTE.ink);
    px(ctx, x - 42, y - 3, 84, 6, PALETTE.gold);
  }
  blob(ctx, x, y, r, fill);
  if (name === "Earth") {
    px(ctx, x - 10, y - 8, 16, 12, PALETTE.mint);
    px(ctx, x + 4, y + 4, 10, 8, PALETTE.mint);
  }
  if (name === "Mars") px(ctx, x - 8, y - 4, 10, 8, "#c4453a");
  if (name === "Jupiter") {
    px(ctx, x - 18, y - 8, 36, 6, "#ffb347");
    px(ctx, x - 16, y + 4, 32, 6, "#fff1c2");
  }
  if (name === "Uranus") px(ctx, x - 12, y + 2, 24, 6, "#3ec8d0");
  if (name === "Neptune") px(ctx, x - 10, y - 2, 20, 8, "#7c83fd");
  if (name === "Pluto") px(ctx, x - 6, y - 2, 10, 8, PALETTE.pink);
  ctx.restore();
}

function rocketAt(score) {
  const value = Math.max(0, Number(score) || 0);
  if (value >= DEEP_SPACE_SCORE) return STOPS.length - 1;
  let index = 0;
  for (let i = 0; i < PLANETS.length; i += 1) {
    if (value >= PLANETS[i].score) index = i;
  }
  if (value > PLUTO_SCORE && value < DEEP_SPACE_SCORE) return PLANETS.length - 1;
  return index;
}

function drawShareAstronaut(ctx, x, y, scale) {
  const originX = x;
  const originY = y;
  drawPixelSprite(ctx, ASTRO_ROWS, ASTRO_PALETTE, originX, originY, scale);
  drawAstroSantaHat(ctx, originX, originY, scale);
  ctx.fillStyle = "#0e0929";
  ctx.fillRect(originX + 13 * scale, originY + 9 * scale, 2 * scale, 5 * scale);
  ctx.fillStyle = "#7c83fd";
  ctx.fillRect(originX + 14 * scale, originY + 9 * scale, 2 * scale, 4 * scale);
}

function drawRocket(ctx, x, y) {
  const scale = 4;
  const originX = x - (ROCKET_ROWS[0].length * scale) / 2;
  const originY = y - (ROCKET_ROWS.length * scale) / 2;
  for (let r = 0; r < ROCKET_ROWS.length; r += 1) {
    const row = ROCKET_ROWS[r];
    for (let c = 0; c < row.length; c += 1) {
      const fill = ROCKET_PALETTE[row[c]];
      if (!fill) continue;
      px(ctx, originX + c * scale, originY + r * scale, scale, scale, fill);
    }
  }
  drawRocketSantaHat(ctx, originX, originY, scale);
  px(ctx, x - 6, originY + ROCKET_ROWS.length * scale, 12, 10, PALETTE.ivory);
  px(ctx, x - 10, originY + ROCKET_ROWS.length * scale + 10, 20, 10, PALETTE.gold);
  px(ctx, x - 8, originY + ROCKET_ROWS.length * scale + 20, 16, 8, "#ffe9a0");
  px(ctx, x - 5, originY + ROCKET_ROWS.length * scale + 28, 10, 8, "#ff8a3a");
}

function drawPath(ctx, score) {
  const left = 250;
  const gap = 90;
  const bottom = 1138;
  const top = bottom - gap * (STOPS.length - 1);
  const rocketIndex = rocketAt(score);

  px(ctx, left - 5, top, 10, gap * (STOPS.length - 1), PALETTE.peri);

  STOPS.forEach((stop, index) => {
    const y = bottom - index * gap;
    const lit = score >= stop.score;
    if (index < rocketIndex) {
      px(ctx, left - 5, y - gap, 10, gap, PALETTE.gold);
    }
    drawPlanet(ctx, stop.name, left, y, lit);
    drawPixelText(ctx, stop.name.toUpperCase(), left + 118, y - 12, 22, lit ? PALETTE.ivory : PALETTE.muted, "left");
    drawPixelText(ctx, String(stop.score), left + 118, y + 20, 18, lit ? PALETTE.gold : PALETTE.peri, "left");
    if (index === rocketIndex) drawRocket(ctx, left + 62, y);
  });
}

function drawWagers(ctx, results) {
  const originX = 120;
  const originY = 1288;
  const rowH = 52;
  const maxW = 840;
  drawPixelText(ctx, "WAGER LOG", SHARE_CARD_WIDTH / 2, 1248, 22, PALETTE.muted);

  for (let i = 0; i < 8; i += 1) {
    const round = results?.[i];
    const wager = Math.max(10, Math.min(80, Number(round?.wager) || 10));
    const hit = roundWasHit(round);
    const y = originY + i * rowH;
    const width = Math.round((wager / 80) * maxW);
    px(ctx, originX, y, maxW, 32, PALETTE.ink);
    px(ctx, originX, y, width, 32, hit ? PALETTE.hit : PALETTE.miss);
    px(ctx, originX, y, maxW, 4, PALETTE.shadow);
    drawPixelText(ctx, String(i + 1), 72, y + 16, 16, PALETTE.muted);
    drawPixelText(ctx, String(wager), originX + maxW + 36, y + 16, 16, hit ? PALETTE.mint : PALETTE.pink, "left");
  }
}

export function renderShareCard(canvas, data = {}) {
  const target = canvas || document.createElement("canvas");
  target.width = SHARE_CARD_WIDTH;
  target.height = SHARE_CARD_HEIGHT;
  const ctx = target.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const score = Math.max(0, Number(data.score) || 0);
  const rankTitle = data.rankTitle || "Orbital Stargazer";
  const dateLabel = data.dateLabel || "";

  drawStarfield(ctx);
  drawShareAstronaut(ctx, 78, 52, 6);
  drawPixelText(ctx, "PLUTONIUM", SHARE_CARD_WIDTH / 2, 110, 52, PALETTE.gold);
  if (dateLabel) drawPixelText(ctx, dateLabel, SHARE_CARD_WIDTH / 2, 178, 18, PALETTE.muted);
  drawPixelText(ctx, rankTitle.toUpperCase(), SHARE_CARD_WIDTH / 2, 246, 26, PALETTE.mint);
  drawPixelText(ctx, `${score} / 360`, SHARE_CARD_WIDTH / 2, 332, 64, PALETTE.ivory);
  const topPercent = Number(data.topPercent);
  const totalPlayers = Number(data.totalPlayers) || 0;
  if (totalPlayers >= 5 && Number.isFinite(topPercent)) {
    drawPixelText(ctx, `TOP ${Math.round(topPercent)}% TODAY`, SHARE_CARD_WIDTH / 2, 392, 20, PALETTE.gold);
    drawPixelText(ctx, "JOURNEY PATH", SHARE_CARD_WIDTH / 2, 438, 20, PALETTE.muted);
  } else {
    drawPixelText(ctx, "JOURNEY PATH", SHARE_CARD_WIDTH / 2, 418, 20, PALETTE.muted);
  }

  drawPath(ctx, score);
  drawWagers(ctx, data.results || []);
  drawPixelText(ctx, SHARE_CARD_FOOTER, SHARE_CARD_WIDTH / 2, 1848, 22, PALETTE.gold);
  return target;
}

export async function renderShareCardBlob(data = {}) {
  if (globalThis.document?.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Canvas can still paint with the fallback monospace face.
    }
  }
  const canvas = renderShareCard(document.createElement("canvas"), data);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((next) => {
      if (next) resolve(next);
      else reject(new Error("Share card PNG failed"));
    }, "image/png");
  });
  return { canvas, blob };
}

export function shareCardFile(blob) {
  return new File([blob], SHARE_CARD_FILENAME, { type: "image/png" });
}

export function downloadShareCard(blob, filename = SHARE_CARD_FILENAME) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function shareJourneyCard(data = {}) {
  const { blob } = await renderShareCardBlob(data);
  const file = shareCardFile(blob);
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "Plutonium" });
      return "shared";
    }
  } catch (error) {
    if (error?.name === "AbortError") return "cancelled";
  }
  downloadShareCard(blob);
  return "downloaded";
}
