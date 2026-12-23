export const API_TIMEOUT_MS = 4000;
export const SCORE_STORE_KEY = "plutonium_daily_score_v1";
export const EVENT_STORE_KEY = "plutonium_daily_events_v1";
export const FUNNEL_EVENTS = ["liftoff", "round_4", "finish", "share_click", "share_card"];

export const PLANET_TIERS = [
  { id: "earth", name: "EARTH", short: "EA", min: 0, max: 29, color: "#5aa4ff" },
  { id: "mars", name: "MARS", short: "MA", min: 30, max: 69, color: "#ff6b5a" },
  { id: "jupiter", name: "JUPITER", short: "JU", min: 70, max: 119, color: "#ffd94a" },
  { id: "saturn", name: "SATURN", short: "SA", min: 120, max: 179, color: "#ffe08a" },
  { id: "uranus", name: "URANUS", short: "UR", min: 180, max: 249, color: "#5ce1e6" },
  { id: "neptune", name: "NEPTUNE", short: "NE", min: 250, max: 319, color: "#7c83fd" },
  { id: "pluto", name: "PLUTO", short: "PL", min: 320, max: 360, color: "#f0dcc8" },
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

function readJsonStore(key) {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(key) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeJsonStore(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode can block storage; the live request still runs.
  }
}

export function readScoreRecord(date) {
  const store = readJsonStore(SCORE_STORE_KEY);
  const row = store[date];
  return row && typeof row === "object" ? row : null;
}

export function writeScoreRecord(date, patch) {
  const store = readJsonStore(SCORE_STORE_KEY);
  store[date] = { ...(store[date] && typeof store[date] === "object" ? store[date] : {}), ...patch, date };
  writeJsonStore(SCORE_STORE_KEY, store);
  return store[date];
}

export function hasSubmittedScore(date) {
  const row = readScoreRecord(date);
  return Boolean(row?.submitted);
}

export function readEventRecord(date) {
  const store = readJsonStore(EVENT_STORE_KEY);
  const row = store[date];
  return row && typeof row === "object" ? row : {};
}

export function hasFiredEvent(date, event) {
  return Boolean(readEventRecord(date)[event]);
}

export function markEventFired(date, event) {
  const store = readJsonStore(EVENT_STORE_KEY);
  store[date] = { ...(store[date] && typeof store[date] === "object" ? store[date] : {}), [event]: true };
  writeJsonStore(EVENT_STORE_KEY, store);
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
  const score = Number.isFinite(Number(payload.score)) ? Number(payload.score) : Number(fallbackScore) || 0;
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
  const named = PLANET_TIERS.find((tier) => tier.id === raw.toLowerCase() || tier.name.toLowerCase() === raw.toLowerCase());
  if (named) return (named.min + named.max) / 2;
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? numeric : null;
}

function bucketCount(item) {
  if (typeof item === "number") return Math.max(0, item);
  if (!item || typeof item !== "object") return Math.max(0, Number(item) || 0);
  return Math.max(0, Number(item.count ?? item.players ?? item.total ?? item.n ?? item.value) || 0);
}

function isPlanetCountArray(buckets) {
  return Array.isArray(buckets)
    && buckets.length === PLANET_TIERS.length
    && buckets.every((item) => typeof item === "number" || (item && typeof item === "object" && item.count != null && item.min == null && item.score == null));
}

function forEachBucketScore(buckets, visit) {
  if (!buckets) return;

  if (Array.isArray(buckets)) {
    if (isPlanetCountArray(buckets)) {
      buckets.forEach((item, index) => {
        const tier = PLANET_TIERS[index];
        visit((tier.min + tier.max) / 2, bucketCount(item), index);
      });
      return;
    }
    buckets.forEach((item, index) => {
      if (typeof item === "number") {
        visit(buckets.length === 361 ? index : index * (360 / Math.max(1, buckets.length - 1)), item, null);
        return;
      }
      visit(parseBucketScore(index, item), bucketCount(item), null);
    });
    return;
  }

  Object.entries(buckets).forEach(([key, item]) => {
    visit(parseBucketScore(key, item), bucketCount(item), null);
  });
}

export function groupBucketsByPlanet(buckets) {
  const counts = PLANET_TIERS.map(() => 0);
  if (!buckets) return counts;
  if (isPlanetCountArray(buckets)) return buckets.map((item) => bucketCount(item));

  forEachBucketScore(buckets, (score, count) => {
    if (!Number.isFinite(score) || count <= 0) return;
    const clamped = Math.max(0, Math.min(360, score));
    const index = PLANET_TIERS.findIndex((tier) => clamped >= tier.min && clamped <= tier.max);
    if (index >= 0) counts[index] += count;
  });
  return counts;
}

export function playerTierIndex(score) {
  const value = Math.max(0, Math.min(360, Number(score) || 0));
  const index = PLANET_TIERS.findIndex((tier) => value >= tier.min && value <= tier.max);
  return index < 0 ? 0 : index;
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

  let below = 0;
  let seen = 0;
  const you = playerTierIndex(score);
  forEachBucketScore(stats?.buckets, (bucketScore, count, planetIndex) => {
    if (!Number.isFinite(bucketScore) || count <= 0) return;
    seen += count;
    if (planetIndex != null) {
      if (planetIndex < you) below += count;
      return;
    }
    if (bucketScore < score) below += count;
  });
  if (seen <= 0) return null;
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
  return `BETTER THAN ${n}% OF JOURNEYS TODAY`;
}

export function shareTopLine(stats) {
  const total = Number(stats?.totalPlayers) || 0;
  const top = Number(stats?.topPercent);
  if (total >= 5 && Number.isFinite(top)) return `Top ${Math.round(top)}% today`;
  return "";
}

export async function fetchDailyStats(date, score, { timeoutMs = API_TIMEOUT_MS } = {}) {
  const res = await fetch(apiUrl(`/api/stats?date=${encodeURIComponent(date)}&score=${encodeURIComponent(score)}`), {
    method: "GET",
    signal: timeoutSignal(timeoutMs),
  });
  return normalizeDailyStats(await readApiJson(res), score);
}

export async function submitDailyScore(date, score, { timeoutMs = API_TIMEOUT_MS } = {}) {
  const res = await fetch(apiUrl("/api/score"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, score }),
    signal: timeoutSignal(timeoutMs),
  });
  return normalizeDailyStats(await readApiJson(res), score);
}

export async function loadDailyStats(date, score, options = {}) {
  const cached = readScoreRecord(date);
  if (cached?.submitted) {
    const stats = await fetchDailyStats(date, score, options);
    if (stats) writeScoreRecord(date, { submitted: true, score, stats });
    return stats;
  }
  const stats = await submitDailyScore(date, score, options);
  if (stats) writeScoreRecord(date, { submitted: true, score, stats });
  return stats;
}

export function postDailyEvent(date, event) {
  if (!FUNNEL_EVENTS.includes(event) || !date) return;
  if (hasFiredEvent(date, event)) return;
  markEventFired(date, event);
  fetch(apiUrl("/api/event"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, event }),
    keepalive: true,
  }).catch(() => {});
}
