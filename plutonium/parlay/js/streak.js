import { nyToday, nyYesterday } from "./daily.js";

export const STREAK_STORE_KEY = "parlay_streak_v1";
export const BANKROLL_STORE_KEY = "parlay_bankroll_v1";

export function emptyStreak() {
  return { currentStreak: 0, bestStreak: 0, lastCompletedDate: "" };
}

export function readStreak(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(STREAK_STORE_KEY) || "{}");
    return {
      currentStreak: Math.max(0, Number(parsed?.currentStreak) || 0),
      bestStreak: Math.max(0, Number(parsed?.bestStreak) || 0),
      lastCompletedDate: typeof parsed?.lastCompletedDate === "string" ? parsed.lastCompletedDate : "",
    };
  } catch {
    return emptyStreak();
  }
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

export function readBankroll(storage = globalThis.localStorage) {
  try {
    return Math.max(0, Number(storage?.getItem(BANKROLL_STORE_KEY)) || 0);
  } catch {
    return 0;
  }
}

export function addBankroll(amount, storage = globalThis.localStorage) {
  const next = readBankroll(storage) + Math.max(0, Number(amount) || 0);
  try {
    storage?.setItem(BANKROLL_STORE_KEY, String(next));
  } catch {
    // ignore
  }
  return next;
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

export function nextParlayLabel(now = new Date()) {
  return `NEXT PARLAY IN ${formatCountdown(msUntilNextNyMidnight(now))}`;
}

export function streakLine(streak = readStreak()) {
  const current = Math.max(0, Number(streak?.currentStreak) || 0);
  const best = Math.max(0, Number(streak?.bestStreak) || 0);
  return `STREAK ${current} · BEST ${best}`;
}
