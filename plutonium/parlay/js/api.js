export const API_TIMEOUT_MS = 4000;
export const SCORE_STORE_KEY = "parlay_daily_score_v1";
export const GAME_ID = "parlay";
export const MIN_SCORE = 0;
export const MAX_SCORE = 9000;

export const PAYOUT_BARS = [
  { score: 0, short: "$0", label: "BUST" },
  { score: 150, short: "150", label: "$150" },
  { score: 300, short: "300", label: "$300" },
  { score: 750, short: "750", label: "$750" },
  { score: 2250, short: "2K", label: "$2,250" },
  { score: 9000, short: "9K", label: "$9,000" },
];

export function apiBase(hostname = globalThis.location?.hostname, override = globalThis.window?.PLUTONIUM_API_BASE) {
  if (typeof override === "string") return override.replace(/\/$/, "");
  if (hostname === "plutonium.day") return "";
  return "https://plutonium.day";
}

export function apiUrl(path, base = apiBase()) {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${base}${suffix}`;
}

export function clampScore(score) {
  const n = Math.round(Number(score) || 0);
  return Math.max(MIN_SCORE, Math.min(MAX_SCORE, n));
}

function readJsonStore(key, storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(key) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeJsonStore(key, value, storage = globalThis.localStorage) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode can block storage; the live request still runs.
  }
}

export function readScoreRecord(date, storage = globalThis.localStorage) {
  const store = readJsonStore(SCORE_STORE_KEY, storage);
  const row = store[date];
  return row && typeof row === "object" ? row : null;
}

export function writeScoreRecord(date, patch, storage = globalThis.localStorage) {
  const store = readJsonStore(SCORE_STORE_KEY, storage);
  store[date] = { ...(store[date] && typeof store[date] === "object" ? store[date] : {}), ...patch, date };
  writeJsonStore(SCORE_STORE_KEY, store, storage);
  return store[date];
}

export function hasSubmittedScore(date, storage = globalThis.localStorage) {
  return Boolean(readScoreRecord(date, storage)?.submitted);
}

function timeoutSignal(ms = API_TIMEOUT_MS) {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

async function readApiJson(res) {
  if (!res?.ok) throw new Error("API request failed");
  const data = await res.json();
  if (!data || data.ok === false) throw new Error("API payload failed");
  return data;
}

export function normalizeDailyStats(payload, fallbackScore = 0) {
  if (!payload || payload.ok === false) return null;
  const totalPlayers = Number(payload.totalPlayers);
  if (!Number.isFinite(totalPlayers) || totalPlayers < 1) return null;
  const score = Number.isFinite(Number(payload.score)) ? clampScore(payload.score) : clampScore(fallbackScore);
  const topPercent = payload.topPercent == null || payload.topPercent === "" ? null : Number(payload.topPercent);
  const percentile = payload.percentile == null || payload.percentile === "" ? null : Number(payload.percentile);
  const averageScore = payload.averageScore == null || payload.averageScore === "" ? null : Number(payload.averageScore);
  return {
    ok: true,
    date: payload.date || "",
    score,
    totalPlayers,
    percentile: Number.isFinite(percentile) ? percentile : null,
    topPercent: Number.isFinite(topPercent) ? topPercent : null,
    averageScore: Number.isFinite(averageScore) ? averageScore : null,
    buckets: payload.buckets && typeof payload.buckets === "object" ? payload.buckets : {},
    game: payload.game || GAME_ID,
  };
}

function parseBucketScore(key, item) {
  if (item && typeof item === "object") {
    const min = Number(item.min ?? item.from ?? item.low ?? item.start);
    const max = Number(item.max ?? item.to ?? item.high ?? item.end);
    const score = Number(item.score ?? item.bucket ?? item.key);
    if (Number.isFinite(min) && Number.isFinite(max)) return (min + max) / 2;
    if (Number.isFinite(min)) return min;
    if (Number.isFinite(score)) return score;
  }
  const raw = String(key ?? "");
  const range = raw.match(/(-?\d+(?:\.\d+)?)\s*[-:–]\s*(-?\d+(?:\.\d+)?)/);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  const numeric = Number(raw.replace(/[$,]/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

function bucketCount(item) {
  if (typeof item === "number") return Math.max(0, item);
  if (!item || typeof item !== "object") return Math.max(0, Number(item) || 0);
  return Math.max(0, Number(item.count ?? item.players ?? item.total ?? item.n ?? item.value) || 0);
}

export function payoutBarIndex(score) {
  const gold = clampScore(score);
  let index = 0;
  for (let i = 0; i < PAYOUT_BARS.length; i += 1) {
    if (gold >= PAYOUT_BARS[i].score) index = i;
  }
  return index;
}

export function groupBucketsByPayout(buckets) {
  const counts = PAYOUT_BARS.map(() => 0);
  if (!buckets) return counts;

  const visit = (score, count) => {
    if (!Number.isFinite(score) || count <= 0) return;
    counts[payoutBarIndex(score)] += count;
  };

  if (Array.isArray(buckets)) {
    buckets.forEach((item, index) => {
      if (typeof item === "number") {
        visit(PAYOUT_BARS[Math.min(index, PAYOUT_BARS.length - 1)]?.score ?? index, item);
        return;
      }
      visit(parseBucketScore(index, item), bucketCount(item));
    });
    return counts;
  }

  Object.entries(buckets).forEach(([key, item]) => {
    visit(parseBucketScore(key, item), bucketCount(item));
  });
  return counts;
}

export function clampPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function betterThanFromBuckets(stats) {
  const total = Number(stats?.totalPlayers) || 0;
  const others = total - 1;
  if (others <= 0) return 100;
  const score = Number(stats?.score);
  if (!Number.isFinite(score)) return null;
  const counts = groupBucketsByPayout(stats?.buckets);
  const seen = counts.reduce((sum, count) => sum + count, 0);
  if (seen <= 0) return null;
  const you = payoutBarIndex(score);
  const below = counts.slice(0, you).reduce((sum, count) => sum + count, 0);
  return clampPercent((below / others) * 100);
}

export function betterThanPercent(stats) {
  const total = Number(stats?.totalPlayers) || 0;
  if (total <= 1) return 100;
  const fromPercentile = clampPercent(stats?.percentile);
  if (fromPercentile != null) return fromPercentile;
  const fromBuckets = betterThanFromBuckets(stats);
  if (fromBuckets != null) return fromBuckets;
  const top = Number(stats?.topPercent);
  if (Number.isFinite(top)) return clampPercent(100 - top);
  return 0;
}

export function percentileHeadline(stats, shownBetter = null) {
  const value = shownBetter == null ? betterThanPercent(stats) : clampPercent(shownBetter);
  const n = value == null ? 0 : value;
  return `BETTER THAN ${n}% OF PLAYERS TODAY`;
}

export function shareTopLine(stats) {
  const top = Number(stats?.topPercent);
  const percentile = Number(stats?.percentile);
  if (Number.isFinite(top)) return `Top ${Math.round(top)}%`;
  if (Number.isFinite(percentile)) return `Top ${Math.max(1, Math.round(100 - percentile))}%`;
  return "";
}

export function hasLivePercentile(stats) {
  return Number.isFinite(Number(stats?.topPercent)) || Number.isFinite(Number(stats?.percentile));
}

export async function fetchDailyStats(date, score, { timeoutMs = API_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  const gold = clampScore(score);
  const res = await fetchImpl(
    apiUrl(`/api/stats?date=${encodeURIComponent(date)}&score=${encodeURIComponent(gold)}&game=${encodeURIComponent(GAME_ID)}`),
    {
      method: "GET",
      signal: timeoutSignal(timeoutMs),
    },
  );
  return normalizeDailyStats(await readApiJson(res), gold);
}

export async function submitDailyScore(date, score, { timeoutMs = API_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  const gold = clampScore(score);
  const res = await fetchImpl(apiUrl("/api/score"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, score: gold, game: GAME_ID }),
    signal: timeoutSignal(timeoutMs),
  });
  return normalizeDailyStats(await readApiJson(res), gold);
}

export async function loadDailyStats(date, score, options = {}) {
  const storage = options.storage || globalThis.localStorage;
  const gold = clampScore(score);
  const cached = readScoreRecord(date, storage);
  if (cached?.submitted) {
    const stats = await fetchDailyStats(date, gold, options);
    if (stats) writeScoreRecord(date, { submitted: true, score: gold, stats }, storage);
    return stats;
  }
  const stats = await submitDailyScore(date, gold, options);
  writeScoreRecord(date, { submitted: true, score: gold, stats: stats || null }, storage);
  return stats;
}
