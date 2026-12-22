export const SHARE_HIT = "🟩";
export const SHARE_MISS = "🟥";
export const SHARE_ROUNDS = 8;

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
