import { nyToday } from "./game.js";

export const STREAK_STORE_KEY = "snowline_streak_v1";
export const LEGACY_STREAK_STORE_KEY = "lyric_drop_streak_v1";

export function nyYesterday(date = new Date()) {
  const today = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : nyToday(date);
  const [year, month, day] = today.split("-").map(Number);
  const prior = new Date(Date.UTC(year, month - 1, day));
  prior.setUTCDate(prior.getUTCDate() - 1);
  const yyyy = prior.getUTCFullYear();
  const mm = String(prior.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(prior.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function emptyStreak() {
  return { currentStreak: 0, bestStreak: 0, lastCompletedDate: "" };
}

function parseStreak(raw) {
  try {
    const parsed = JSON.parse(raw || "{}");
    return {
      currentStreak: Math.max(0, Number(parsed?.currentStreak) || 0),
      bestStreak: Math.max(0, Number(parsed?.bestStreak) || 0),
      lastCompletedDate: typeof parsed?.lastCompletedDate === "string" ? parsed.lastCompletedDate : "",
    };
  } catch {
    return emptyStreak();
  }
}

export function readStreak(storage = globalThis.localStorage) {
  const current = parseStreak(storage?.getItem(STREAK_STORE_KEY));
  if (current.lastCompletedDate || current.currentStreak || current.bestStreak) return current;
  const legacy = parseStreak(storage?.getItem(LEGACY_STREAK_STORE_KEY));
  if (legacy.lastCompletedDate || legacy.currentStreak || legacy.bestStreak) {
    writeStreak(legacy, storage);
    return legacy;
  }
  return current;
}

export function writeStreak(next, storage = globalThis.localStorage) {
  const value = {
    currentStreak: Math.max(0, Number(next?.currentStreak) || 0),
    bestStreak: Math.max(0, Number(next?.bestStreak) || 0),
    lastCompletedDate: typeof next?.lastCompletedDate === "string" ? next.lastCompletedDate : "",
  };
  try {
    storage?.setItem(STREAK_STORE_KEY, JSON.stringify(value));
  } catch {
    // Private mode can block storage.
  }
  return value;
}

export function recordDailyCompletion({
  mode = "daily",
  todayNY = nyToday(),
  yesterdayNY = nyYesterday(todayNY),
  storage = globalThis.localStorage,
} = {}) {
  const current = readStreak(storage);
  if (mode !== "daily") return current;
  if (!todayNY) return current;
  if (current.lastCompletedDate === todayNY) return current;
  const continued = current.lastCompletedDate === yesterdayNY;
  const currentStreak = continued ? current.currentStreak + 1 : 1;
  return writeStreak(
    {
      currentStreak,
      bestStreak: Math.max(current.bestStreak, currentStreak),
      lastCompletedDate: todayNY,
    },
    storage,
  );
}

export function nextNyMidnightMs(now = new Date()) {
  const today = nyToday(now);
  let lo = now.getTime();
  let hi = lo + 36 * 60 * 60 * 1000;
  while (nyToday(new Date(hi)) === today) hi += 12 * 60 * 60 * 1000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (nyToday(new Date(mid)) === today) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function msUntilNextNyMidnight(now = new Date()) {
  return Math.max(0, nextNyMidnightMs(now) - now.getTime());
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function nextLineLabel(now = new Date()) {
  return `NEXT LINE IN ${formatCountdown(msUntilNextNyMidnight(now))}`;
}

export function streakLine(streak = readStreak()) {
  const current = Math.max(0, Number(streak?.currentStreak) || 0);
  const best = Math.max(0, Number(streak?.bestStreak) || 0);
  return `STREAK ${current} · BEST ${best}`;
}
