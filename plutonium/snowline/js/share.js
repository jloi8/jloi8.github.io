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

export function clampShareScore(score) {
  const value = Math.round(Number(score) || 0);
  return Math.max(0, Math.min(500, value));
}

export function shareUrlForScore(score) {
  return `${SHARE_URL}/?vs=${clampShareScore(score)}`;
}

export function parseChallengeScore(raw) {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 0 || value > 500) return null;
  return value;
}

export function readChallengeScore(search = "") {
  try {
    return parseChallengeScore(new URLSearchParams(String(search || "")).get("vs"));
  } catch {
    return null;
  }
}

export function challengeBannerText(score) {
  return `YOUR FRIEND SCORED ${score}/500 — CAN YOU BEAT IT?`;
}

export function challengeVerdict(playerScore, target) {
  const player = clampShareScore(playerScore);
  const goal = clampShareScore(target);
  if (player > goal) return { kind: "beat", text: "✓ BEAT THE CHALLENGE" };
  if (player === goal) return { kind: "tie", text: "TIED THE CHALLENGE" };
  return { kind: "short", text: `FELL SHORT OF ${goal}/500` };
}

export function buildShareText({ number, elevation, rounds, topPercent, totalPlayers }) {
  const rows = Array.from({ length: 5 }, (_, i) => shareRoundRow(i, rounds?.[i]));
  const challengeUrl = `https://plutonium.day/snowline/?vs=${clampShareScore(elevation)}`;
  return [shareHeadline({ number, elevation, topPercent, totalPlayers }), ...rows, challengeUrl].join("\n");
}
