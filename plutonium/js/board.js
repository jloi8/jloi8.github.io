import { hashString, mulberry32, pick, shuffle } from "./rng.js";

export const CATEGORIES = [
  "Movies & TV",
  "Before & After",
  "Science",
  "History",
  "Sports",
  "Music",
  "Geography",
  "Food & Drink",
];

export const CHIPS = [10, 20, 30, 40, 50, 60, 70, 80];
export const BASE_MAX = 360;

export const RAMPS = {
  0: {
    key: "sunday",
    label: "Kuiper Run",
    easy: 2,
    medium: 3,
    hard: 3,
    beforeAfter: 2,
  },
  1: { key: "monday", label: "Calm Space", easy: 5, medium: 2, hard: 1, beforeAfter: 1 },
  2: { key: "tuesday", label: "Inner Orbit", easy: 4, medium: 3, hard: 1, beforeAfter: 1 },
  3: { key: "wednesday", label: "Solar Wind", easy: 3, medium: 3, hard: 2, beforeAfter: 1 },
  4: { key: "thursday", label: "Asteroid Drift", easy: 2, medium: 4, hard: 2, beforeAfter: 1 },
  5: { key: "friday", label: "Gravity Well", easy: 2, medium: 3, hard: 3, beforeAfter: 1 },
  6: { key: "saturday", label: "Deep Black Hole", easy: 1, medium: 3, hard: 4, beforeAfter: 1 },
};

export function nyDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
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

export function weekdayIndex(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcNoon = Date.UTC(year, month - 1, day, 16, 0, 0);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
  }).format(new Date(utcNoon));
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[weekday];
}

export function formatDisplayDate(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcNoon = Date.UTC(year, month - 1, day, 16, 0, 0);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(new Date(utcNoon));
}

function difficultyDeck(ramp) {
  return [
    ...Array(ramp.easy).fill("easy"),
    ...Array(ramp.medium).fill("medium"),
    ...Array(ramp.hard).fill("hard"),
  ];
}

function categoryDeck(ramp, rng) {
  if (ramp.beforeAfter >= 2) {
    const others = shuffle(
      CATEGORIES.filter((category) => category !== "Before & After"),
      rng,
    ).slice(0, 6);
    return shuffle(["Before & After", "Before & After", ...others], rng);
  }
  return shuffle(CATEGORIES, rng);
}

function questionsFor(bank, category, difficulty, used) {
  return bank.filter(
    (question) =>
      question.category === category &&
      question.difficulty === difficulty &&
      !used.has(question.id),
  );
}

export function buildBoard({ date, bank, seedKey, weekday }) {
  const dow = weekday ?? weekdayIndex(date);
  const ramp = RAMPS[dow];
  const rng = mulberry32(hashString(seedKey || `daily-ante:${date}`));
  const categories = categoryDeck(ramp, rng);
  const difficulties = shuffle(difficultyDeck(ramp), rng);
  const used = new Set();
  const rounds = [];

  for (let i = 0; i < 8; i += 1) {
    const category = categories[i];
    const difficulty = difficulties[i];
    const pool = questionsFor(bank, category, difficulty, used);
    if (!pool.length) {
      throw new Error(`No questions left for ${category} / ${difficulty} on ${date}`);
    }
    const question = pick(pool, rng);
    used.add(question.id);
    rounds.push({
      index: i,
      category,
      difficulty,
      questionId: question.id,
      question,
    });
  }

  return {
    date,
    weekday: dow,
    ramp,
    categories,
    difficulties,
    rounds,
    remaining: {
      easy: ramp.easy,
      medium: ramp.medium,
      hard: ramp.hard,
    },
  };
}

export function remainingAfter(board, spunCount) {
  const remaining = { easy: 0, medium: 0, hard: 0 };
  for (let i = spunCount; i < board.difficulties.length; i += 1) {
    remaining[board.difficulties[i]] += 1;
  }
  return remaining;
}

export function scoreRound({ wager, correct, doubleDown }) {
  if (doubleDown) {
    return correct ? wager * 2 : -Math.round(wager * 0.5);
  }
  return correct ? wager : 0;
}

export function maxPossible(doubleDownWager) {
  return BASE_MAX + (doubleDownWager || 0);
}

export function wagerEfficiency(score, doubleDownWager) {
  const max = maxPossible(doubleDownWager);
  if (max <= 0) return 0;
  return Math.max(0, Math.round((score / max) * 1000) / 10);
}

export const PLANETS = [
  { name: "Earth", score: 0 },
  { name: "Mars", score: 50 },
  { name: "Jupiter", score: 110 },
  { name: "Saturn", score: 180 },
  { name: "Uranus", score: 240 },
  { name: "Neptune", score: 300 },
  { name: "Pluto", score: 360 },
];

export function planetReached(score) {
  if (score >= 361) return "Deep Space";
  let reached = PLANETS[0];
  for (const planet of PLANETS) {
    if (score >= planet.score) reached = planet;
  }
  return reached.name;
}

export function approachingPlanet(score) {
  if (score >= 361) return "Kuiper Belt";
  if (score >= 360) return "Pluto";
  const next = PLANETS.find((planet) => planet.score > score);
  return next ? next.name : "Pluto";
}

export function rankTitle(score) {
  const planet = planetReached(score);
  if (planet === "Deep Space") return "Deep Space";
  if (planet === "Pluto") return "Pluto Reached";
  if (planet === "Earth") return "Launchpad";
  return `Reached ${planet}`;
}

export function puzzleNumber(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const start = Date.UTC(2026, 0, 1);
  const current = Date.UTC(year, month - 1, day);
  return Math.max(1, Math.round((current - start) / 86400000) + 1);
}

export function practiceSeed(weekday, nonce) {
  return `practice:${weekday}:${nonce}`;
}
