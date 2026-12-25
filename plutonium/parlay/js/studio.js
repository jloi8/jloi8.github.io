import { nyToday } from "./daily.js";

// Plutonium has no storage.js; daily completion lives in these keys.
export const PLUTONIUM_STORE_KEY = "make-it-to-pluto-v1";
export const PLUTONIUM_STREAK_KEY = "plutonium_streak_v1";
export const PARLAY_DAILY_KEY = "parlay_daily_v1";
export const PARLAY_STREAK_KEY = "parlay_streak_v1";
export const LYRIC_DAILY_KEY = "lyric_drop_run_v1";
export const LYRIC_STREAK_KEY = "lyric_drop_streak_v1";
export const SNOWLINE_DAILY_KEY = "snowline_daily_v1";
export const SNOWLINE_STREAK_KEY = "snowline_streak_v1";

export const STUDIO_GAMES = [
  { id: "plutonium", name: "Plutonium", href: "/" },
  { id: "lyric", name: "Lyric Drop", href: "/lyric/" },
  { id: "parlay", name: "Parlay", href: "/parlay/" },
];

function readJson(storage, key) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function streakDoneToday(storage, key, today) {
  const streak = readJson(storage, key);
  return Boolean(streak && streak.lastCompletedDate === today);
}

export function plutoniumCompletedToday(today = nyToday(), storage = globalThis.localStorage) {
  if (streakDoneToday(storage, PLUTONIUM_STREAK_KEY, today)) return true;
  const store = readJson(storage, PLUTONIUM_STORE_KEY);
  return Boolean(store?.dailyResult && store.dailyResult.date === today);
}

export function parlayCompletedToday(today = nyToday(), storage = globalThis.localStorage) {
  if (streakDoneToday(storage, PARLAY_STREAK_KEY, today)) return true;
  const daily = readJson(storage, PARLAY_DAILY_KEY);
  return Boolean(daily && daily.date === today && daily.completed);
}

export function lyricCompletedToday(today = nyToday(), storage = globalThis.localStorage) {
  if (streakDoneToday(storage, LYRIC_STREAK_KEY, today)) return true;
  const store = readJson(storage, LYRIC_DAILY_KEY);
  const daily = store?.daily;
  return Boolean(daily && daily.date === today && (daily.phase === "results" || daily.completed));
}

export function snowlineCompletedToday(today = nyToday(), storage = globalThis.localStorage) {
  if (streakDoneToday(storage, SNOWLINE_STREAK_KEY, today)) return true;
  const daily = readJson(storage, SNOWLINE_DAILY_KEY);
  return Boolean(daily && daily.date === today && (daily.completed || daily.finished));
}

export function studioCompletionMap(today = nyToday(), storage = globalThis.localStorage) {
  return {
    plutonium: plutoniumCompletedToday(today, storage),
    lyric: lyricCompletedToday(today, storage) || snowlineCompletedToday(today, storage),
    parlay: parlayCompletedToday(today, storage),
  };
}

export function studioFooterGames(today = nyToday(), storage = globalThis.localStorage) {
  const done = studioCompletionMap(today, storage);
  return STUDIO_GAMES.map((game) => ({
    ...game,
    done: Boolean(done[game.id]),
  }));
}

export function studioFooterHtml(today = nyToday(), storage = globalThis.localStorage) {
  const links = studioFooterGames(today, storage)
    .map((game) => {
      const check = game.done ? `<span class="studio-check" aria-label="Completed today">✓</span>` : "";
      return `<a class="studio-link${game.done ? " is-done" : ""}" href="${game.href}">${game.name}${check}</a>`;
    })
    .join("");
  return `<nav class="studio-footer" aria-label="More on plutonium.day"><p class="studio-kicker">More on plutonium.day</p><div class="studio-links">${links}</div></nav>`;
}
