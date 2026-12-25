import { MULTIPLIERS, bustLostLabel, bustStamp, formatGold, multiplierLabel, rankForPayout, slipLegs, whatIfShareLine } from "./game.js";
import { shareTopLine } from "./api.js";
import { COIN_PALETTE, COIN_ROWS, COWBOY_PALETTE, COWBOY_ROWS, drawPixelSprite } from "./sprites.js";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;
export const SHARE_CARD_FILENAME = "parlay-ticket.png";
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
  woodDark: "#5c3317",
  cream: "#fff4d6",
  bust: "#c23b22",
  hit: "#1f6b3a",
  felt: "#1a5c34",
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

function drawTicket(ctx) {
  px(ctx, 54, 54, 972, 1812, PALETTE.woodDark);
  px(ctx, 70, 70, 940, 1780, PALETTE.ink);
  px(ctx, 90, 90, 900, 1740, PALETTE.paper);
  px(ctx, 110, 110, 860, 1700, PALETTE.paperDark);
  px(ctx, 126, 126, 828, 1668, PALETTE.paper);
  for (let y = 150; y < 1780; y += 36) {
    px(ctx, 78, y, 12, 12, PALETTE.night);
    px(ctx, 990, y, 12, 12, PALETTE.night);
  }
}

function drawText(ctx, text, x, y, size, color, align = "center") {
  ctx.fillStyle = color;
  ctx.font = `${size}px "Press Start 2P", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(text, x, y);
}

function drawMark(ctx, status, x, y) {
  if (status === "hit") {
    px(ctx, x, y, 56, 56, PALETTE.hit);
    px(ctx, x + 10, y + 28, 10, 10, PALETTE.cream);
    px(ctx, x + 20, y + 36, 10, 10, PALETTE.cream);
    px(ctx, x + 30, y + 26, 10, 10, PALETTE.cream);
    px(ctx, x + 38, y + 16, 10, 12, PALETTE.cream);
  } else if (status === "cash") {
    px(ctx, x, y, 56, 56, PALETTE.gold);
    px(ctx, x + 14, y + 14, 28, 28, "#ffe9a0");
    px(ctx, x + 22, y + 22, 12, 12, PALETTE.wood);
  } else if (status === "bust") {
    px(ctx, x, y, 56, 56, PALETTE.bust);
    px(ctx, x + 14, y + 10, 28, 22, PALETTE.cream);
    px(ctx, x + 18, y + 16, 6, 6, PALETTE.ink);
    px(ctx, x + 32, y + 16, 6, 6, PALETTE.ink);
    px(ctx, x + 20, y + 34, 16, 10, PALETTE.cream);
  } else {
    px(ctx, x, y, 56, 56, PALETTE.paperDark);
    px(ctx, x + 8, y + 8, 40, 40, PALETTE.paper);
  }
}

export function shareCardHasPuzzleNumber(text) {
  return /#\s*\d+/.test(String(text || ""));
}

export function renderShareCard(canvas, run, extras = {}) {
  const ctx = canvas.getContext("2d");
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  ctx.imageSmoothingEnabled = false;

  drawSky(ctx);
  drawTicket(ctx);

  drawText(ctx, "SALOON PARLAY", 540, 156, 36, PALETTE.ink);
  drawText(ctx, "HIGH NOON TICKET", 540, 214, 22, PALETTE.wood);

  drawPixelSprite(ctx, COWBOY_ROWS, COWBOY_PALETTE, 430, 270, 12);
  drawPixelSprite(ctx, COIN_ROWS, COIN_PALETTE, 250, 360, 8);
  drawPixelSprite(ctx, COIN_ROWS, COIN_PALETTE, 780, 360, 8);

  const rank = rankForPayout(run?.payout || 0).title.toUpperCase();
  if (run?.busted) {
    px(ctx, 170, 560, 740, 150, PALETTE.bust);
    px(ctx, 186, 576, 708, 118, "#3a120c");
    drawText(ctx, bustStamp(run).replace("💀 ", ""), 540, 596, 28, "#ffb4a8");
    drawText(ctx, bustLostLabel(run), 540, 648, 32, PALETTE.gold);
  } else {
    drawText(ctx, formatGold(run?.payout || 0), 540, 560, 48, PALETTE.hit);
    drawText(ctx, rank, 540, 628, 22, PALETTE.ink);
    if (run?.cashedOut) drawText(ctx, "CASHED OUT", 540, 668, 20, PALETTE.wood);
    else drawText(ctx, "FULL SWEEP", 540, 668, 20, PALETTE.wood);
  }

  const topLine = extras.topLine || shareTopLine(extras.stats || run?.dailyStats);
  const whatIf = extras.whatIfLine || whatIfShareLine(run);
  if (topLine) drawText(ctx, topLine.toUpperCase(), 540, run?.busted ? 716 : 700, 18, PALETTE.wood);
  if (whatIf) {
    const genius = /GENIUS CASH OUT/i.test(whatIf);
    px(ctx, 150, run?.busted ? 728 : 708, 780, 52, genius ? PALETTE.hit : PALETTE.bust);
    drawText(ctx, whatIf.toUpperCase(), 540, run?.busted ? 742 : 722, 14, genius ? PALETTE.gold : "#ffe9a0");
  }

  const legs = slipLegs(run);
  const extra = Boolean(topLine || whatIf);
  const ladderTop = run?.busted ? (whatIf ? 792 : extra ? 772 : 740) : whatIf ? 776 : extra ? 752 : 720;
  for (let i = MULTIPLIERS.length - 1; i >= 0; i -= 1) {
    const row = MULTIPLIERS.length - 1 - i;
    const y = ladderTop + row * (extra ? 156 : 168);
    const leg = legs[i];
    const fill = leg.status === "hit" ? "#d9f2c8" : leg.status === "cash" ? "#ffe9a0" : leg.status === "bust" ? "#f3c2b8" : "#efe0b8";
    px(ctx, 180, y, 720, 148, PALETTE.ink);
    px(ctx, 192, y + 12, 696, 124, fill);
    drawMark(ctx, leg.status, 214, y + 46);
    drawText(ctx, `LEG ${i + 1}  ${multiplierLabel(MULTIPLIERS[i])}`, 290, y + 36, 22, PALETTE.ink, "left");
    drawText(ctx, (leg.category || "").toUpperCase(), 290, y + 78, 18, PALETTE.wood, "left");
    const mark = leg.status === "hit" ? "HIT" : leg.status === "cash" ? "CASH" : leg.status === "bust" ? "BUST" : "----";
    drawText(ctx, mark, 850, y + 54, 22, PALETTE.ink, "right");
  }

  drawText(ctx, SHARE_CARD_FOOTER, 540, 1708, 24, PALETTE.ink);
  return canvas;
}

export async function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
