import { rankForElevation } from "./game.js";
import { SKIER_PALETTE, SKIER_ROWS, drawPixelSprite } from "./sprites.js";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;
export const SHARE_CARD_FILENAME = "snowline-run.png";
export const SHARE_CARD_FOOTER = "plutonium.day/snowline";

const PALETTE = {
  sky0: "#12243f",
  sky1: "#1d3d66",
  sky2: "#3d6f99",
  snow: "#f7fcff",
  ice: "#b9e4f2",
  peak: "#e7f4fb",
  ink: "#102033",
  gold: "#ffb347",
  mint: "#3dd6c6",
  coral: "#e85d4c",
  mute: "#8aa0b8",
  frost: "#7ee7f2",
};

function px(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawMountain(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT);
  g.addColorStop(0, PALETTE.sky0);
  g.addColorStop(0.38, PALETTE.sky1);
  g.addColorStop(0.72, PALETTE.sky2);
  g.addColorStop(1, "#f0a15a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  for (let i = 0; i < 48; i += 1) {
    px(ctx, 40 + ((i * 97) % 1000), 70 + ((i * 53) % 820), 8, 8, i % 3 ? PALETTE.snow : PALETTE.gold);
  }

  ctx.fillStyle = "#7ea4bf";
  ctx.beginPath();
  ctx.moveTo(0, 1420);
  ctx.lineTo(180, 1180);
  ctx.lineTo(340, 1360);
  ctx.lineTo(560, 1120);
  ctx.lineTo(780, 1340);
  ctx.lineTo(1080, 1160);
  ctx.lineTo(1080, 1920);
  ctx.lineTo(0, 1920);
  ctx.fill();

  ctx.fillStyle = PALETTE.peak;
  ctx.beginPath();
  ctx.moveTo(130, 1240);
  ctx.lineTo(180, 1180);
  ctx.lineTo(240, 1250);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(500, 1180);
  ctx.lineTo(560, 1120);
  ctx.lineTo(630, 1190);
  ctx.fill();

  ctx.fillStyle = "#d7e8f4";
  ctx.fillRect(0, 1560, 1080, 360);
  ctx.fillStyle = PALETTE.snow;
  ctx.fillRect(0, 1688, 1080, 232);
}

function squareColor(points) {
  if (points >= 80) return PALETTE.mint;
  if (points >= 40) return PALETTE.gold;
  if (points >= 20) return PALETTE.coral;
  return "#31445c";
}

export function renderShareCard(canvas, { elevation, rounds, rankName, topPercent, totalPlayers }) {
  const ctx = canvas.getContext("2d");
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  ctx.imageSmoothingEnabled = false;
  drawMountain(ctx);

  ctx.fillStyle = PALETTE.gold;
  ctx.font = "64px 'Press Start 2P', monospace";
  ctx.textAlign = "center";
  ctx.fillText("SNOWLINE", 540, 160);

  ctx.fillStyle = PALETTE.snow;
  ctx.font = "28px 'Silkscreen', monospace";
  ctx.fillText("DAILY ALPINE LYRIC RUN", 540, 220);

  const climb = Math.max(0, Math.min(500, Number(elevation) || 0));
  const trackTop = 340;
  const trackBot = 1480;
  const trackH = trackBot - trackTop;
  px(ctx, 118, trackTop, 36, trackH, "#1a2c44");
  const fillH = Math.round((climb / 500) * trackH);
  px(ctx, 118, trackBot - fillH, 36, fillH, PALETTE.frost);

  const skierY = Math.max(trackTop - 20, trackBot - fillH - 128);
  drawPixelSprite(ctx, SKIER_ROWS, SKIER_PALETTE, 150, skierY, 10);

  const rank = rankName || rankForElevation(climb).name;
  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.snow;
  ctx.font = "42px 'Press Start 2P', monospace";
  ctx.fillText(`${climb}/500`, 640, 400);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = "28px 'Press Start 2P', monospace";
  ctx.fillText(rank.toUpperCase(), 640, 460);
  const players = Number(totalPlayers) || 0;
  const top = Number(topPercent);
  if (players >= 5 && Number.isFinite(top)) {
    ctx.fillStyle = PALETTE.mint;
    ctx.font = "24px 'Press Start 2P', monospace";
    ctx.fillText(`TOP ${Math.round(top)}%`, 540, 1768);
  }

  px(ctx, 330, 500, 680, 860, "rgba(16, 32, 51, 0.72)");
  (rounds || []).forEach((round, i) => {
    const y = 530 + i * 160;
    const points = Number(round?.points) || 0;
    const filled = Math.max(0, Math.min(5, Math.round(points / 20)));
    ctx.fillStyle = PALETTE.snow;
    ctx.font = "28px 'Press Start 2P', monospace";
    ctx.textAlign = "left";
    ctx.fillText(String(i + 1), 360, y + 50);
    for (let s = 0; s < 5; s += 1) {
      px(ctx, 430 + s * 78, y, 64, 64, s < filled ? squareColor(points) : "#31445c");
    }
    ctx.fillStyle = PALETTE.ice;
    ctx.font = "24px 'Silkscreen', monospace";
    ctx.fillText(`${points}`, 860, y + 44);
  });

  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.gold;
  ctx.font = "28px 'Press Start 2P', monospace";
  ctx.fillText(SHARE_CARD_FOOTER, 540, 1820);
  return canvas;
}

export async function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
