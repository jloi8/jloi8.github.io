import { nyToday } from "./game.js";

export const STUDIO_GAMES = [
  { id: "plutonium", name: "Plutonium", href: "/", streakKey: "plutonium_streak_v1" },
  { id: "snowline", name: "Snowline", href: "/snowline/", streakKey: "snowline_streak_v1" },
  { id: "parlay", name: "Parlay", href: "/parlay/", streakKey: "parlay_streak_v1" },
];

export function readLastCompletedDate(streakKey, storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(streakKey) || "{}");
    return typeof parsed?.lastCompletedDate === "string" ? parsed.lastCompletedDate : "";
  } catch {
    return "";
  }
}

export function completedToday(streakKey, todayNY = nyToday(), storage = globalThis.localStorage) {
  return Boolean(todayNY) && readLastCompletedDate(streakKey, storage) === todayNY;
}

export function studioCompletion(todayNY = nyToday(), storage = globalThis.localStorage) {
  return STUDIO_GAMES.map((game) => ({
    ...game,
    done: completedToday(game.streakKey, todayNY, storage),
  }));
}

export function studioFooterHtml(todayNY = nyToday(), storage = globalThis.localStorage) {
  const links = studioCompletion(todayNY, storage)
    .map((game) => {
      const mark = game.done ? `<span class="studio-check" aria-label="Completed today">✓</span>` : "";
      return `<a class="studio-link" href="${game.href}">${game.name}${mark}</a>`;
    })
    .join("");
  return `<nav class="studio-footer" aria-label="More on plutonium.day">
    <p class="studio-kicker">More on plutonium.day</p>
    <div class="studio-links">${links}</div>
  </nav>`;
}
