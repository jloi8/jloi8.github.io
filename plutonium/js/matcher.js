const ARTICLES = new Set(["the", "a", "an"]);
const FILLERS = new Set([
  "bone",
  "cheese",
  "river",
  "mount",
  "mountain",
  "ocean",
  "sea",
  "movie",
  "film",
  "book",
  "song",
  "band",
]);

const NUMBER_WORDS = {
  zero: "0",
  oh: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  thirteen: "13",
  fourteen: "14",
  fifteen: "15",
  sixteen: "16",
  seventeen: "17",
  eighteen: "18",
  nineteen: "19",
  twenty: "20",
  thirty: "30",
  forty: "40",
  fifty: "50",
  sixty: "60",
  seventy: "70",
  eighty: "80",
  ninety: "90",
  hundred: "100",
  thousand: "1000",
  first: "1",
  second: "2",
  third: "3",
  fourth: "4",
  fifth: "5",
  sixth: "6",
  seventh: "7",
  eighth: "8",
  ninth: "9",
  tenth: "10",
};

const SMALL_NUMBERS = {
  0: "zero",
  1: "one",
  2: "two",
  3: "three",
  4: "four",
  5: "five",
  6: "six",
  7: "seven",
  8: "eight",
  9: "nine",
  10: "ten",
  11: "eleven",
  12: "twelve",
  13: "thirteen",
  14: "fourteen",
  15: "fifteen",
  16: "sixteen",
  17: "seventeen",
  18: "eighteen",
  19: "nineteen",
  20: "twenty",
};

export function stripAccents(value) {
  return String(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function expandNumberWords(tokens) {
  return tokens.map((token) => NUMBER_WORDS[token] ?? token);
}

function digitsToWords(tokens) {
  return tokens.map((token) => SMALL_NUMBERS[token] ?? token);
}

export function normalizeText(raw) {
  let text = stripAccents(String(raw ?? "")).toLowerCase();
  text = text.replace(/&/g, " and ");
  text = text.replace(/['’`]/g, "");
  text = text.replace(/\bst\b\.?/g, "saint");
  text = text.replace(/\bmt\b\.?/g, "mount");
  text = text.replace(/[^a-z0-9\s]/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  if (!text) return "";
  const tokens = expandNumberWords(text.split(" "));
  return tokens.join(" ");
}

function stripEdgeArticles(text) {
  const parts = text.split(" ").filter(Boolean);
  while (parts.length > 1 && ARTICLES.has(parts[0])) parts.shift();
  while (parts.length > 1 && ARTICLES.has(parts[parts.length - 1])) parts.pop();
  return parts.join(" ");
}

function stripFillers(text) {
  const parts = text.split(" ").filter(Boolean);
  const kept = parts.filter((word) => !FILLERS.has(word));
  return kept.length ? kept.join(" ") : text;
}

function compact(text) {
  return text.replace(/\s+/g, "");
}

function isPureNumber(text) {
  return /^\d+$/.test(compact(text));
}

function allowedDistance(answerForm) {
  if (isPureNumber(answerForm)) return 0;
  const len = compact(answerForm).length;
  if (len >= 8) return 2;
  if (len >= 4) return 1;
  return 0;
}

function looksLikePerson(answer) {
  const words = stripEdgeArticles(normalizeText(answer))
    .split(" ")
    .filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  if (words.some((word) => /\d/.test(word))) return false;
  const blocked = new Set([
    "war",
    "wars",
    "game",
    "games",
    "king",
    "queen",
    "city",
    "river",
    "mount",
    "lake",
    "sea",
    "ocean",
    "united",
    "states",
    "north",
    "south",
    "east",
    "west",
    "new",
    "york",
    "star",
    "wars",
  ]);
  if (blocked.has(words[0]) || blocked.has(words[words.length - 1])) return false;
  return words.every((word) => /^[a-z]+$/.test(word) && word.length >= 2);
}

function lastNameOf(answer) {
  const words = stripEdgeArticles(normalizeText(answer))
    .split(" ")
    .filter(Boolean);
  return words[words.length - 1] || "";
}

export function answerForms(text, { person = false } = {}) {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  const forms = new Set();
  const variants = [
    normalized,
    stripEdgeArticles(normalized),
    stripFillers(normalized),
    stripFillers(stripEdgeArticles(normalized)),
    digitsToWords(normalized.split(" ")).join(" "),
    digitsToWords(stripEdgeArticles(normalized).split(" ")).join(" "),
  ];
  for (const variant of variants) {
    if (!variant) continue;
    forms.add(variant);
    forms.add(stripEdgeArticles(variant));
    forms.add(stripFillers(stripEdgeArticles(variant)));
    forms.add(compact(variant));
  }
  if (person || looksLikePerson(text)) {
    const last = lastNameOf(text);
    if (last && last.length >= 3) forms.add(last);
  }
  return [...forms].filter(Boolean);
}

function collectTargets(question) {
  const person = Boolean(question.person) || looksLikePerson(question.answer);
  const sources = [question.answer, ...(question.acceptedAliases || [])];
  const forms = new Set();
  for (const source of sources) {
    for (const form of answerForms(source, { person })) forms.add(form);
  }
  return [...forms];
}

export function matchAnswer(guess, question) {
  const rawGuess = String(guess ?? "").trim();
  if (!rawGuess) return { correct: false, fuzzy: false, reason: "empty" };

  const guessForms = answerForms(rawGuess, {
    person: Boolean(question.person) || looksLikePerson(question.answer),
  });
  const targets = collectTargets(question);

  for (const g of guessForms) {
    for (const t of targets) {
      if (g === t) return { correct: true, fuzzy: false, reason: "exact" };
    }
  }

  let bestFuzzy = null;
  for (const g of guessForms) {
    for (const t of targets) {
      if (isPureNumber(t) || isPureNumber(g)) continue;
      const allowed = allowedDistance(t);
      if (allowed <= 0) continue;
      const dist = levenshtein(compact(g), compact(t));
      if (dist > 0 && dist <= allowed) {
        if (!bestFuzzy || dist < bestFuzzy.dist) {
          bestFuzzy = { dist, guess: g, target: t };
        }
      }
    }
  }

  if (bestFuzzy) {
    return { correct: true, fuzzy: true, reason: "fuzzy" };
  }
  return { correct: false, fuzzy: false, reason: "miss" };
}
