import { hashString, mulberry32, shuffle } from "./rng.js";
import { CATEGORIES, PROPS, propsByCategory } from "./props.js";

export const PARLAY_EPOCH = "2026-12-25";
export const NY_TZ = "America/New_York";

export function nyDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const iso = `${parts.year}-${parts.month}-${parts.day}`;
  return { iso, weekday: parts.weekday, year: parts.year, month: parts.month, day: parts.day };
}

export function nyToday(date = new Date()) {
  return nyDateParts(date).iso;
}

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

export function daysBetween(fromIso, toIso) {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  const from = Date.UTC(fy, fm - 1, fd);
  const to = Date.UTC(ty, tm - 1, td);
  return Math.round((to - from) / 86400000);
}

export function parlayDayIndex(dateStr = nyToday()) {
  return daysBetween(PARLAY_EPOCH, dateStr);
}

export function parlayNumber(dateStr = nyToday()) {
  return parlayDayIndex(dateStr) + 1;
}

export function formatNyDate(dateStr = nyToday()) {
  const [year, month, day] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 16, 0, 0));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TZ,
    weekday: "long",
    month: "short",
    day: "numeric",
  })
    .format(utc)
    .toUpperCase();
}

export function dailySeed(dateStr) {
  return hashString(`parlay:${dateStr}`);
}

export function practiceSeed(token = String(Date.now())) {
  return hashString(`parlay-practice:${token}`);
}

function decorateLeg(prop, rng, index) {
  const swap = rng() < 0.5;
  const options = swap ? [prop.b, prop.a] : [prop.a, prop.b];
  const answer = swap ? 1 - prop.answer : prop.answer;
  return {
    index,
    id: prop.id,
    category: prop.category,
    kind: prop.kind,
    typeLabel: prop.typeLabel,
    prompt: prop.prompt,
    options,
    answer,
    fact: prop.fact,
    multiplier: null,
  };
}

export function buildParlay(seedInput) {
  const seed = typeof seedInput === "number" ? seedInput >>> 0 : hashString(String(seedInput));
  const rng = mulberry32(seed);
  const categories = shuffle(CATEGORIES, rng).slice(0, 5);
  const used = new Set();
  const legs = categories.map((category, index) => {
    const pool = propsByCategory(category).filter((prop) => !used.has(prop.id));
    const prop = pool[Math.floor(rng() * pool.length)];
    used.add(prop.id);
    return decorateLeg(prop, rng, index);
  });
  return { seed, categories, legs, propIds: legs.map((leg) => leg.id) };
}

function floorDiv(n, d) {
  return Math.floor(n / d);
}

function categorySetForDay(dayIndex) {
  const cycle = floorDiv(dayIndex, 2);
  const slot = dayIndex - cycle * 2;
  const rng = mulberry32(hashString(`parlay-cats:${cycle}`));
  const shuffled = shuffle(CATEGORIES, rng);
  return slot === 0 ? shuffled.slice(0, 5) : shuffled.slice(5);
}

function categoriesForDay(dayIndex) {
  const picked = categorySetForDay(dayIndex);
  const orderRng = mulberry32(hashString(`parlay-cat-order:${dayIndex}`));
  return shuffle(picked, orderRng);
}

function dayUsesCategory(dayIndex, category) {
  return categorySetForDay(dayIndex).includes(category);
}

function categoryAppearanceIndex(category, dayIndex) {
  if (dayIndex >= 0) {
    let appearance = 0;
    for (let day = 0; day < dayIndex; day += 1) {
      if (dayUsesCategory(day, category)) appearance += 1;
    }
    return appearance;
  }
  let later = 0;
  for (let day = dayIndex + 1; day < 0; day += 1) {
    if (dayUsesCategory(day, category)) later += 1;
  }
  return -1 - later;
}

function rawCategoryDeck(category, cycle) {
  const pool = propsByCategory(category);
  const rng = mulberry32(hashString(`parlay-deck:${category}:${cycle}`));
  return shuffle(pool, rng);
}

function applyBoundaryGuard(deck, previousLastId) {
  if (deck.length < 2 || deck[0].id !== previousLastId) return deck;
  let swapAt = 1;
  while (swapAt < deck.length - 1 && deck[swapAt].id === previousLastId) swapAt += 1;
  const guarded = deck.slice();
  [guarded[0], guarded[swapAt]] = [guarded[swapAt], guarded[0]];
  return guarded;
}

function guardedCategoryDeck(category, cycle) {
  const start = Math.min(cycle, -1);
  let deck = rawCategoryDeck(category, start);
  for (let next = start + 1; next <= cycle; next += 1) {
    deck = applyBoundaryGuard(rawCategoryDeck(category, next), deck[deck.length - 1].id);
  }
  return deck;
}

function propForCategoryOnDay(category, dayIndex) {
  const poolSize = propsByCategory(category).length;
  const appearance = categoryAppearanceIndex(category, dayIndex);
  const cycle = floorDiv(appearance, poolSize);
  const offset = appearance - cycle * poolSize;
  return guardedCategoryDeck(category, cycle)[offset];
}

export function buildDailyParlay(dateStr = nyToday()) {
  const seed = dailySeed(dateStr);
  const dayIndex = parlayDayIndex(dateStr);
  const rng = mulberry32(seed);
  const categories = categoriesForDay(dayIndex);
  const legs = categories.map((category, index) => decorateLeg(propForCategoryOnDay(category, dayIndex), rng, index));
  return {
    date: dateStr,
    number: parlayNumber(dateStr),
    seed,
    categories,
    legs,
    propIds: legs.map((leg) => leg.id),
  };
}

export function buildPracticeParlay(token) {
  return { date: "practice", number: 0, ...buildParlay(practiceSeed(token)) };
}

export function assertDailyShape(parlay) {
  const cats = parlay.legs.map((leg) => leg.category);
  const ids = parlay.legs.map((leg) => leg.id);
  return {
    fiveLegs: parlay.legs.length === 5,
    uniqueCategories: new Set(cats).size === 5,
    uniqueProps: new Set(ids).size === 5,
    knownProps: ids.every((id) => PROPS.some((prop) => prop.id === id)),
  };
}
