import { rankForElevation } from "./game.js";
import { SKIER_PALETTE, SKIER_ROWS, drawPixelSprite } from "./sprites.js";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;
export const SHARE_CARD_FILENAME = "lyric-drop-run.png";
export const SHARE_CARD_FOOTER = "plutonium.day/lyric";

const PALETTE = {
  sky0: "#1b2a4a",
  sky1: "#2a4570",
  sky2: "#4d7ea8",
  snow: "#f4fbff",
  ice: "#b9d7ea",
  peak: "#dceaf5",
  ink: "#122033",
  gold: "#f2c14e",
  mint: "#3dd6c6",
  coral: "#e85d4c",
  mute: "#8aa0b8",
};

function px(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawMountain(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT);
  g.addColorStop(0, PALETTE.sky0);
  g.addColorStop(0.45, PALETTE.sky1);
  g.addColorStop(1, PALETTE.sky2);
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

export function renderShareCard(canvas, { elevation, rounds, rankName }) {
  const ctx = canvas.getContext("2d");
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  ctx.imageSmoothingEnabled = false;
  drawMountain(ctx);

  ctx.fillStyle = PALETTE.gold;
  ctx.font = "64px 'Press Start 2P', monospace";
  ctx.textAlign = "center";
  ctx.fillText("LYRIC DROP", 540, 160);

  ctx.fillStyle = PALETTE.snow;
  ctx.font = "28px 'Silkscreen', monospace";
  ctx.fillText("ALPINE LYRIC DESCENT", 540, 220);

  const climb = Math.max(0, Math.min(500, Number(elevation) || 0));
  const trackTop = 340;
  const trackBot = 1480;
  const trackH = trackBot - trackTop;
  px(ctx, 118, trackTop, 36, trackH, "#1a2c44");
  const fillH = Math.round((climb / 500) * trackH);
  px(ctx, 118, trackBot - fillH, 36, fillH, PALETTE.mint);

  const skierY = Math.max(trackTop - 20, trackBot - fillH - 128);
  drawPixelSprite(ctx, SKIER_ROWS, SKIER_PALETTE, 168, skierY, 8);

  const rank = rankName || rankForElevation(climb).name;
  ctx.textAlign = "center";
  ctx.fillStyle = PALETTE.snow;
  ctx.font = "42px 'Press Start 2P', monospace";
  ctx.fillText(`${climb}/500m`, 640, 400);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = "28px 'Press Start 2P', monospace";
  ctx.fillText(rank.toUpperCase(), 640, 460);

  px(ctx, 330, 500, 680, 860, "rgba(18, 32, 51, 0.72)");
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
    ctx.fillText(`${points}m`, 840, y + 44);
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
