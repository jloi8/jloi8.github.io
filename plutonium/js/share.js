import { PLANETS } from "./board.js?v=20261223b";

export const SHARE_HIT = "🟩";
export const SHARE_MISS = "🟥";
export const SHARE_ROUNDS = 8;
export const SHARE_EARTH = "🌍";
export const SHARE_PASSED = "✨";
export const SHARE_ROCKET = "🚀";
export const SHARE_AHEAD = "🌑";
export const SHARE_STOPS = 7;
export const SHARE_PLANET_SCORES = PLANETS.map((planet) => planet.score);
export const SHARE_URL = "https://plutonium.day";

export function sharePlanetIndex(score) {
  const points = Number(score) || 0;
  let index = 0;
  for (let i = 0; i < SHARE_PLANET_SCORES.length; i += 1) {
    if (points >= SHARE_PLANET_SCORES[i]) index = i;
  }
  return index;
}

export function sharePlanetTrack(planetIndex) {
  const stop = Math.max(0, Math.min(SHARE_STOPS - 1, Number(planetIndex) || 0));
  return Array.from({ length: SHARE_STOPS }, (_, i) => {
    if (i === stop) return SHARE_ROCKET;
    if (i === 0) return SHARE_EARTH;
    if (i < stop) return SHARE_PASSED;
    return SHARE_AHEAD;
  }).join("");
}

export function shareSquareCount(wager) {
  return Math.max(1, Math.round((Number(wager) || 0) / 10));
}

export function roundWasHit(round) {
  if (!round) return false;
  if (round.correct) return true;
  const earned = Number(round.delta ?? round.earned);
  return Number.isFinite(earned) && earned > 0;
}

export function shareRoundRow(round) {
  const count = shareSquareCount(round?.wager);
  return (roundWasHit(round) ? SHARE_HIT : SHARE_MISS).repeat(count);
}

export function shareWagerGrid(results) {
  return Array.from({ length: SHARE_ROUNDS }, (_, index) => shareRoundRow(results?.[index]));
}

export function shareTopPercentLine(topPercent, totalPlayers) {
  const players = Number(totalPlayers) || 0;
  const top = Number(topPercent);
  if (players >= 5 && Number.isFinite(top)) return `Top ${Math.round(top)}% today`;
  return "";
}

export function buildShareText({ number, score, rankTitle, results, topPercent, totalPlayers }) {
  const topLine = shareTopPercentLine(topPercent, totalPlayers);
  return [
    `🔭 Plutonium ${number} · ${score}/360`,
    rankTitle,
    ...(topLine ? [topLine] : []),
    sharePlanetTrack(sharePlanetIndex(score)),
    ...shareWagerGrid(results),
    SHARE_URL,
  ].join("\n");
}
