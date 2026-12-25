import { rankForElevation } from "./game.js";

export const SHARE_URL = "https://plutonium.day/snowline";
export const SHARE_HIT = "🟩";
export const SHARE_MID = "🟨";
export const SHARE_LOW = "🟧";
export const SHARE_MISS = "⬛";

export function squaresForPoints(points) {
  const value = Number(points) || 0;
  if (value >= 100) return SHARE_HIT.repeat(5);
  if (value >= 80) return SHARE_HIT.repeat(4) + SHARE_MISS;
  if (value >= 60) return SHARE_HIT.repeat(3) + SHARE_MISS.repeat(2);
  if (value >= 40) return SHARE_MID.repeat(2) + SHARE_MISS.repeat(3);
  if (value >= 20) return SHARE_LOW + SHARE_MISS.repeat(4);
  return SHARE_MISS.repeat(5);
}

export function shareRoundRow(index, round) {
  const points = Number(round?.points) || 0;
  return `${index + 1} ${squaresForPoints(points)} ${points}`;
}

export function shareHeadline({ number, elevation, topPercent, totalPlayers }) {
  const rank = rankForElevation(elevation);
  const players = Number(totalPlayers) || 0;
  const top = Number(topPercent);
  const topBit = players >= 5 && Number.isFinite(top) ? ` · Top ${Math.round(top)}%` : "";
  return `🏔️ Snowline #${number} · ${elevation}/500 · ${rank.name}${topBit}`;
}

export function buildShareText({ number, elevation, rounds, topPercent, totalPlayers }) {
  const rows = Array.from({ length: 5 }, (_, i) => shareRoundRow(i, rounds?.[i]));
  return [shareHeadline({ number, elevation, topPercent, totalPlayers }), ...rows, SHARE_URL].join("\n");
}
