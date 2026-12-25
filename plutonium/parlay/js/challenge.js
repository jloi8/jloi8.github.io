import { formatGold } from "./game.js";

export const SHARE_URL = "https://plutonium.day/parlay";
export const SHARE_CHALLENGE_BASE = "https://plutonium.day/parlay/";
export const CHALLENGE_MAX_PAYOUT = 9000;

export function parseChallenge(search = "") {
  const rawSearch = String(search || "");
  const query = rawSearch.startsWith("?") ? rawSearch.slice(1) : rawSearch;
  let raw = null;
  try {
    raw = new URLSearchParams(query).get("vs");
  } catch {
    return null;
  }
  if (raw == null) return null;
  const value = String(raw).trim();
  if (!value) return null;
  const bust = /^bust([1-5])$/.exec(value);
  if (bust) return { kind: "bust", leg: Number(bust[1]), raw: value };
  if (!/^\d+$/.test(value)) return null;
  const payout = Number(value);
  if (!Number.isInteger(payout) || payout < 0 || payout > CHALLENGE_MAX_PAYOUT) return null;
  return { kind: "payout", payout, raw: value };
}

export function challengeShareParam(run) {
  if (run?.busted) {
    const leg = Math.min(5, Math.max(1, (Number(run.legIndex) || 0) + 1));
    return `bust${leg}`;
  }
  const payout = Math.round(Number(run?.payout) || 0);
  if (payout > 0) return String(payout);
  return "";
}

export function challengeShareUrl(run) {
  const param = challengeShareParam(run);
  if (!param) return SHARE_URL;
  return `${SHARE_CHALLENGE_BASE}?vs=${param}`;
}

export function challengeBanner(challenge) {
  if (!challenge) return "";
  if (challenge.kind === "bust") {
    return `YOUR FRIEND BUSTED ON LEG ${challenge.leg} — DON'T CHOKE`;
  }
  if (challenge.payout === 0) return "YOUR FRIEND WALKED AWAY EMPTY — BEAT $0";
  return `YOUR FRIEND CASHED OUT ${formatGold(challenge.payout)} — CAN YOU BEAT IT?`;
}

export function playerChallengeScore(run) {
  if (!run?.completed) return null;
  if (run.busted) return 0;
  return Math.max(0, Math.round(Number(run.payout) || 0));
}

export function challengeVerdict(run, challenge) {
  const score = playerChallengeScore(run);
  if (score == null || !challenge) return "";
  if (challenge.kind === "bust") {
    if (score > 0) return "✓ BEAT THE CHALLENGE";
    return "BUSTED TOO — TRY TOMORROW";
  }
  if (score > challenge.payout) return "✓ BEAT THE CHALLENGE";
  if (score === challenge.payout) return "TIED THE CHALLENGE";
  if (challenge.payout === 0) return "TIED THE CHALLENGE";
  return `FELL SHORT OF ${formatGold(challenge.payout)}`;
}

export function challengeVerdictKind(run, challenge) {
  const verdict = challengeVerdict(run, challenge);
  if (!verdict) return "";
  if (verdict.startsWith("✓")) return "beat";
  if (verdict.startsWith("TIED")) return "tie";
  return "short";
}
