import { hashString, mulberry32, pick, shuffle } from "./rng.js?v=20261229d";

export const BEFORE_AFTER_CATEGORY = "Before & After";
export const BEFORE_AFTER_CHANCE = 0.25;

export const CATEGORIES = [
  "Movies & TV",
  "Before & After",
  "Science",
  "History",
  "Sports",
  "Music",
  "Geography",
  "Food & Drink",
  "Tech & Gaming",
  "Books & Literature",
  "Nature & Animals",
  "Business & Brands",
  "Art & Architecture",
  "Mythology & Folklore",
  "Pop Culture & Internet",
];

export const REGULAR_CATEGORIES = CATEGORIES.filter((category) => category !== BEFORE_AFTER_CATEGORY);

export const CHIPS = [10, 20, 30, 40, 50, 60, 70, 80];
export const BASE_MAX = 360;
export const QUESTION_SECONDS = { easy: 25, medium: 30, hard: 35 };

export function questionLimitMs(difficulty, override = globalThis.PLUTONIUM_QUESTION_MS) {
  const custom = Number(override);
  if (Number.isFinite(custom) && custom > 0) return Math.max(250, custom);
  const seconds = QUESTION_SECONDS[difficulty] || QUESTION_SECONDS.medium;
  return seconds * 1000;
}

export const RAMPS = {
  0: { key: "sunday", label: "Kuiper Run", easy: 4, medium: 3, hard: 1, beforeAfter: 1 },
  1: { key: "monday", label: "Calm Space", easy: 6, medium: 2, hard: 0, beforeAfter: 0 },
  2: { key: "tuesday", label: "Inner Orbit", easy: 5, medium: 3, hard: 0, beforeAfter: 0 },
  3: { key: "wednesday", label: "Solar Wind", easy: 4, medium: 3, hard: 1, beforeAfter: 1 },
  4: { key: "thursday", label: "Asteroid Drift", easy: 3, medium: 4, hard: 1, beforeAfter: 1 },
  5: { key: "friday", label: "Gravity Well", easy: 3, medium: 3, hard: 2, beforeAfter: 1 },
  6: { key: "saturday", label: "Deep Black Hole", easy: 2, medium: 4, hard: 2, beforeAfter: 1 },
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

export function santaHatOverride(search = globalThis.location?.search || "") {
  const params = new URLSearchParams(String(search).replace(/^\?/, ""));
  const hat = params.get("hat");
  if (hat === "1") return true;
  if (hat === "0") return false;
  return null;
}

export function isSantaHatSeason(date = new Date()) {
  const { month, day } = nyDateParts(date);
  return month === "12" && Number(day) >= 1 && Number(day) <= 25;
}

export function shouldWearSantaHat(date = new Date(), search) {
  const override = santaHatOverride(search ?? globalThis.location?.search ?? "");
  if (override !== null) return override;
  return isSantaHatSeason(date);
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

export function shiftIsoDate(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function mondayOfNyWeek(isoDate) {
  const dow = weekdayIndex(isoDate);
  const daysFromMonday = dow === 0 ? 6 : dow - 1;
  return shiftIsoDate(isoDate, -daysFromMonday);
}

export function beforeAfterEligibleDates(mondayIso) {
  const dates = [];
  for (let i = 0; i < 7; i += 1) {
    const date = shiftIsoDate(mondayIso, i);
    if ((RAMPS[weekdayIndex(date)]?.hard || 0) > 0) dates.push(date);
  }
  return dates;
}

export function scheduledBeforeAfterDate(isoDate) {
  const monday = mondayOfNyWeek(isoDate);
  const eligible = beforeAfterEligibleDates(monday);
  if (!eligible.length) return null;
  const rng = mulberry32(hashString(`plutonium-ba-week:${monday}`));
  return pick(eligible, rng);
}

export function dailyIncludesBeforeAfter(isoDate) {
  return scheduledBeforeAfterDate(isoDate) === isoDate;
}

function isPracticeSeed(seedKey) {
  return String(seedKey || "").startsWith("practice:");
}

function shouldIncludeBeforeAfter({ date, seedKey, ramp, rng }) {
  if ((ramp?.hard || 0) <= 0) return false;
  if (isPracticeSeed(seedKey)) return rng() < BEFORE_AFTER_CHANCE;
  return dailyIncludesBeforeAfter(date);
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

function categoryDeck(_ramp, rng, includeBeforeAfter) {
  const unique = [...new Set(CATEGORIES)];
  const regular = unique.filter((category) => category !== BEFORE_AFTER_CATEGORY);
  if (unique.length < 8 || regular.length < 8) {
    throw new Error("A flight needs 8 distinct categories");
  }
  const shuffledRegular = shuffle(regular, rng);
  if (!includeBeforeAfter) return shuffledRegular.slice(0, 8);
  return shuffle([BEFORE_AFTER_CATEGORY, ...shuffledRegular.slice(0, 7)], rng);
}

function assignCategoriesToDifficulties(categories, difficulties, rng) {
  const assigned = categories.slice();
  const beforeAfterIndex = assigned.indexOf(BEFORE_AFTER_CATEGORY);
  if (beforeAfterIndex === -1 || difficulties[beforeAfterIndex] === "hard") return assigned;
  const eligible = [];
  for (let i = 0; i < difficulties.length; i += 1) {
    if (i !== beforeAfterIndex && difficulties[i] === "hard") eligible.push(i);
  }
  if (!eligible.length) {
    throw new Error("Before & After needs a hard slot");
  }
  const swapIndex = eligible[Math.floor(rng() * eligible.length)];
  [assigned[beforeAfterIndex], assigned[swapIndex]] = [assigned[swapIndex], assigned[beforeAfterIndex]];
  return assigned;
}

function pickRoundQuestion(bank, preferred, difficulty, usedIds, usedCategories, rng, allowBeforeAfter) {
  const order = [preferred, ...shuffle(CATEGORIES.filter((category) => category !== preferred), rng)];
  for (const category of order) {
    if (!category || usedCategories.has(category)) continue;
    if (category === BEFORE_AFTER_CATEGORY && (!allowBeforeAfter || difficulty !== "hard")) continue;
    const pool = questionsFor(bank, category, difficulty, usedIds);
    if (!pool.length) continue;
    return { category, question: pick(pool, rng) };
  }
  return null;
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
  const difficulties = shuffle(difficultyDeck(ramp), rng);
  const includeBeforeAfter = shouldIncludeBeforeAfter({ date, seedKey, ramp, rng });
  const categories = assignCategoriesToDifficulties(
    categoryDeck(ramp, rng, includeBeforeAfter),
    difficulties,
    rng,
  );
  const used = new Set();
  const usedCategories = new Set();
  const rounds = [];
  const chosenCategories = [];

  for (let i = 0; i < 8; i += 1) {
    const preferred = categories[i];
    const difficulty = difficulties[i];
    const picked = pickRoundQuestion(
      bank,
      preferred,
      difficulty,
      used,
      usedCategories,
      rng,
      includeBeforeAfter,
    );
    if (!picked) {
      throw new Error(`No unique category left for ${difficulty} on ${date}`);
    }
    used.add(picked.question.id);
    usedCategories.add(picked.category);
    chosenCategories.push(picked.category);
    rounds.push({
      index: i,
      category: picked.category,
      difficulty,
      questionId: picked.question.id,
      question: picked.question,
    });
  }

  return {
    date,
    weekday: dow,
    ramp,
    categories: chosenCategories,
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

export function scoreRound({ wager, correct }) {
  const points = Number(wager) || 0;
  return correct ? points : 0;
}

export function maxPossible() {
  return BASE_MAX;
}

export const PLUTO_SCORE = 320;
export const DEEP_SPACE_SCORE = 360;

export const PLANETS = [
  { name: "Earth", score: 0 },
  { name: "Mars", score: 30 },
  { name: "Jupiter", score: 70 },
  { name: "Saturn", score: 120 },
  { name: "Uranus", score: 180 },
  { name: "Neptune", score: 250 },
  { name: "Pluto", score: PLUTO_SCORE },
];

export function planetReached(score) {
  if (score >= DEEP_SPACE_SCORE) return "Deep Space";
  let reached = PLANETS[0];
  for (const planet of PLANETS) {
    if (score >= planet.score) reached = planet;
  }
  return reached.name;
}

export function approachingPlanet(score) {
  if (score >= DEEP_SPACE_SCORE) return "Deep Space";
  if (score >= PLUTO_SCORE) return "Deep Space";
  const next = PLANETS.find((planet) => planet.score > score);
  return next ? next.name : "Pluto";
}

const FLIGHT_RANKS = {
  Earth: {
    title: "Orbital Stargazer",
    kicker: "Launch Crew",
    cheer: "Earth Orbit looks good on you. The Launch Crew is already cheering.",
  },
  Mars: {
    title: "Mars Trailblazer",
    kicker: "Red dust trail",
    cheer: "You kicked up red dust and kept the rocket climbing.",
  },
  Jupiter: {
    title: "Jupiter Voyager",
    kicker: "Storm rider",
    cheer: "The big planet threw a storm in your honor.",
  },
  Saturn: {
    title: "Saturn Ring Hopper",
    kicker: "Ring runner",
    cheer: "You threaded Saturn's rings with style.",
  },
  Uranus: {
    title: "Uranus Explorer",
    kicker: "Ice giant skies",
    cheer: "Those ice-giant skies are yours now.",
  },
  Neptune: {
    title: "Neptune Navigator",
    kicker: "Deep blue",
    cheer: "Deep blue never looked so welcoming.",
  },
  Pluto: {
    title: "Pluto Legend",
    kicker: "Kuiper arrival",
    cheer: "You made it to Pluto. The Kuiper Belt is cheering.",
  },
  "Deep Space": {
    title: "Deep Space Legend",
    kicker: "Beyond Pluto",
    cheer: "A perfect 360. Past Pluto and into Deep Space.",
  },
};

export function flightRank(score) {
  const planet = planetReached(score);
  const rank = FLIGHT_RANKS[planet] || FLIGHT_RANKS.Earth;
  return { planet, ...rank };
}

export function rankTitle(score) {
  return flightRank(score).title;
}

const MILESTONE_LINES = {
  Mars: "YOU REACHED MARS!",
  Jupiter: "YOU REACHED JUPITER!",
  Saturn: "WELCOME TO SATURN!",
  Uranus: "YOU REACHED URANUS!",
  Neptune: "YOU REACHED NEPTUNE!",
  Pluto: "YOU REACHED PLUTO!",
  "Deep Space": "WELCOME TO DEEP SPACE!",
};

export function crossedMilestone(before, after) {
  if (before < DEEP_SPACE_SCORE && after >= DEEP_SPACE_SCORE) {
    return { name: "Deep Space", score: DEEP_SPACE_SCORE, text: MILESTONE_LINES["Deep Space"] };
  }
  const goals = PLANETS.filter((planet) => planet.score > 0).slice().reverse();
  for (const planet of goals) {
    if (before < planet.score && after >= planet.score) {
      return {
        name: planet.name,
        score: planet.score,
        text: MILESTONE_LINES[planet.name],
      };
    }
  }
  return null;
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
