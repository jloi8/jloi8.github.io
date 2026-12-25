import { MULTIPLIERS, formatGold, rankForPayout } from "./game.js";

export const SHARE_URL = "https://plutonium.day/parlay";
export const SHARE_HIT = "🟩";
export const SHARE_CASHOUT = "💰";
export const SHARE_BUST = "💀";
export const SHARE_AHEAD = "⬜";

export function shareLegSquares(run) {
  return MULTIPLIERS.map((mult, index) => {
    const label = mult === 2 || mult === 3 || mult === 4 ? `${mult}×` : `${mult}×`;
    const hit = run?.hits?.[index];
    if (hit === true) {
      const cashedHere = run.cashedOut && index === run.hits.length - 1;
      return `${cashedHere ? SHARE_CASHOUT : SHARE_HIT}${label}`;
    }
    if (hit === false) return `${SHARE_BUST}${label}`;
    return `${SHARE_AHEAD}${label}`;
  }).join(" ");
}

export function buildShareText(run) {
  const rank = rankForPayout(run?.payout || 0).title;
  const number = run?.number || 1;
  let headline;
  if (run?.busted) {
    headline = `💀 Parlay #${number} · Busted on Leg ${run.legIndex + 1} (-${formatGold(run.lostPot)})`;
  } else if ((run?.payout || 0) >= 9000) {
    headline = `🤠 Parlay #${number} · Swept ${formatGold(run.payout)} (${rank})`;
  } else {
    headline = `🤠 Parlay #${number} · Cashed Out ${formatGold(run?.payout || 0)} (${rank})`;
  }
  return [headline, shareLegSquares(run), SHARE_URL].join("\n");
}
