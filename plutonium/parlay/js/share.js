import { MULTIPLIERS, formatGold, rankForPayout, whatIfShareLine } from "./game.js";
import { shareTopLine } from "./api.js";
import { SHARE_URL, challengeShareUrl } from "./challenge.js";

export { SHARE_URL };
export const SHARE_HIT = "🟩";
export const SHARE_CASHOUT = "💰";
export const SHARE_BUST = "💀";
export const SHARE_AHEAD = "⬜";

export function shareLegSquares(run) {
  return MULTIPLIERS.map((mult, index) => {
    const label = `${Number(mult).toFixed(1)}×`;
    const hit = run?.hits?.[index];
    if (hit === true) {
      const cashAt = Number.isInteger(run.cashIndex) && run.cashIndex >= 0 ? run.cashIndex : run.hits.length - 1;
      const cashedHere = run.cashedOut && index === cashAt;
      return `${cashedHere ? SHARE_CASHOUT : SHARE_HIT}${label}`;
    }
    if (hit === false) return `${SHARE_BUST}${label}`;
    return `${SHARE_AHEAD}${label}`;
  }).join(" ");
}

export function buildShareText(run, extras = {}) {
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
  const topLine = extras.topLine || shareTopLine(extras.stats || run?.dailyStats);
  const whatIf = extras.whatIfLine || whatIfShareLine(run);
  const line1 = topLine ? `${headline} · ${topLine}` : headline;
  return [line1, shareLegSquares(run), ...(whatIf ? [whatIf] : []), challengeShareUrl(run)].join("\n");
}
