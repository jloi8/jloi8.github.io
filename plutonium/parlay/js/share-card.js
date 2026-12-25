import { MULTIPLIERS, formatGold, rankForPayout } from "./game.js";
import { COIN_PALETTE, COIN_ROWS, COWBOY_PALETTE, COWBOY_ROWS, drawPixelSprite } from "./sprites.js";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;
export const SHARE_CARD_FILENAME = "parlay-wanted.png";
export const SHARE_CARD_FOOTER = "plutonium.day/parlay";

const PALETTE = {
  ink: "#2a1810",
  paper: "#f3e0b5",
  paperDark: "#e2c48a",
  sunset: "#e07a3d",
  dusk: "#7a2f4a",
  night: "#1c1430",
  gold: "#ffd94a",
  wood: "#8a4e16",
  cream: "#fff4d6",
  bust: "#c23b22",
  hit: "#1f6b3a",
};

function px(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawSky(ctx) {
  px(ctx, 0, 0, SHARE_CARD_WIDTH, 520, PALETTE.sunset);
  px(ctx, 0, 520, SHARE_CARD_WIDTH, 420, PALETTE.dusk);
  px(ctx, 0, 940, SHARE_CARD_WIDTH, 980, PALETTE.night);
  px(ctx, 780, 120, 140, 140, PALETTE.gold);
  px(ctx, 800, 140, 100, 100, "#ffe9a0");
}

function drawPoster(ctx) {
  px(ctx, 70, 70, 940, 1780, PALETTE.ink);
  px(ctx, 90, 90, 900, 1740, PALETTE.paper);
  px(ctx, 110, 110, 860, 1700, PALETTE.paperDark);
  px(ctx, 126, 126, 828, 1668, PALETTE.paper);
}

function drawText(ctx, text, x, y, size, color, align = "center") {
  ctx.fillStyle = color;
  ctx.font = `${size}px "Press Start 2P", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(text, x, y);
}

export function renderShareCard(canvas, run) {
  const ctx = canvas.getContext("2d");
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  ctx.imageSmoothingEnabled = false;

  drawSky(ctx);
  drawPoster(ctx);

  drawText(ctx, "WANTED", 540, 160, 72, PALETTE.ink);
  drawText(ctx, "HIGH NOON PARLAY", 540, 250, 28, PALETTE.wood);

  drawPixelSprite(ctx, COWBOY_ROWS, COWBOY_PALETTE, 430, 310, 14);
  drawPixelSprite(ctx, COIN_ROWS, COIN_PALETTE, 250, 430, 10);
  drawPixelSprite(ctx, COIN_ROWS, COIN_PALETTE, 760, 430, 10);

  const rank = rankForPayout(run?.payout || 0).title.toUpperCase();
  if (run?.busted) {
    drawText(ctx, "BUSTED", 540, 640, 48, PALETTE.bust);
    drawText(ctx, `LEG ${run.legIndex + 1}`, 540, 710, 28, PALETTE.ink);
    drawText(ctx, `LOST ${formatGold(run.lostPot)}`, 540, 760, 28, PALETTE.bust);
  } else {
    drawText(ctx, formatGold(run?.payout || 0), 540, 640, 52, PALETTE.hit);
    drawText(ctx, rank, 540, 720, 24, PALETTE.ink);
  }

  const ladderTop = 820;
  for (let i = MULTIPLIERS.length - 1; i >= 0; i -= 1) {
    const row = MULTIPLIERS.length - 1 - i;
    const y = ladderTop + row * 150;
    const hit = run?.hits?.[i];
    const fill = hit === true ? "#d9f2c8" : hit === false ? "#f3c2b8" : "#efe0b8";
    px(ctx, 190, y, 700, 128, PALETTE.ink);
    px(ctx, 202, y + 12, 676, 104, fill);
    const mark = hit === true ? (run.cashedOut && i === run.hits.length - 1 ? "CASH" : "HIT") : hit === false ? "BUST" : "----";
    drawText(ctx, `LEG ${i + 1}  ${MULTIPLIERS[i]}x`, 250, y + 36, 24, PALETTE.ink, "left");
    drawText(ctx, mark, 830, y + 36, 24, PALETTE.ink, "right");
    drawText(ctx, formatGold([150, 300, 750, 2250, 9000][i]), 250, y + 74, 20, PALETTE.wood, "left");
  }

  drawText(ctx, SHARE_CARD_FOOTER, 540, 1700, 24, PALETTE.ink);
  return canvas;
}

export async function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
