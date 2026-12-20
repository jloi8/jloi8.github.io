import { matchAnswer } from "../js/matcher.js";
import {
  BASE_MAX,
  maxPossible,
  scoreRound,
  wagerEfficiency,
} from "../js/board.js";

let failed = 0;
let passed = 0;

function assert(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
    return;
  }
  failed += 1;
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
}

function expectMatch(question, guess, correct, label) {
  const result = matchAnswer(guess, question);
  assert(
    label || `${correct ? "accept" : "reject"} "${guess}" for "${question.answer}"`,
    result.correct === correct,
    `got correct=${result.correct} reason=${result.reason}`,
  );
  return result;
}

const titanic = { answer: "Titanic", acceptedAliases: ["the titanic"] };
const paris = { answer: "Paris", acceptedAliases: [] };
const nile = { answer: "Nile", acceptedAliases: ["nile river", "the nile"] };
const mars = { answer: "Mars", acceptedAliases: [] };
const gravity = { answer: "Gravity", acceptedAliases: ["gravitational force"] };
const carbon = { answer: "Carbon dioxide", acceptedAliases: ["co2", "carbon dioxide gas"] };
const pacific = { answer: "Pacific Ocean", acceptedAliases: ["pacific", "the pacific"] };
const water = { answer: "H2O", acceptedAliases: ["h2o", "h 2 o"] };
const six = { answer: "6", acceptedAliases: ["six"] };
const dna = { answer: "DNA", acceptedAliases: [] };
const ledger = { answer: "Heath Ledger", acceptedAliases: ["ledger"], person: true };
const cookie = {
  answer: "Wheel of Fortune Cookie",
  acceptedAliases: ["wheel of fortune cookie"],
  format: "before_after",
};
const onion = {
  answer: "The Lord of the Onion Rings",
  acceptedAliases: ["the lord of the onion rings", "lord of the onion rings"],
  format: "before_after",
};
const spider = {
  answer: "Spider-Man of Steel",
  acceptedAliases: ["spiderman of steel", "spider man of steel"],
  format: "before_after",
};
const peace = {
  answer: "Star Wars and Peace",
  acceptedAliases: ["star wars and peace"],
  format: "before_after",
};
const waterworld = {
  answer: "The Shape of Waterworld",
  acceptedAliases: ["shape of waterworld", "the shape of water world", "shape of water world"],
  format: "before_after",
};
const ferris = {
  answer: "Ferris Bueller's Day Off the Grid",
  acceptedAliases: ["ferris buellers day off the grid", "day off the grid"],
  format: "before_after",
};
const nye = {
  answer: "Kill Bill Nye",
  acceptedAliases: ["kill bill nye"],
  person: true,
  format: "before_after",
};

console.log("\n== Fuzzy matching ==");
expectMatch(titanic, "Titanic", true, "exact match");
expectMatch(titanic, "titanic", true, "case-insensitive match");
expectMatch(titanic, "  The  Titanic! ", true, "articles, spaces, and punctuation");
expectMatch(titanic, "Titanicc", true, "1-char typo on longer answer");
expectMatch(titanic, "Titanik", true, "1-char substitution on longer answer");
expectMatch(titanic, "Olympic", false, "clearly wrong longer answer");
expectMatch(paris, "paris", true, "exact short-city match");
expectMatch(paris, "Parris", true, "1-char typo on 5-letter answer");
expectMatch(paris, "London", false, "clearly wrong city");
expectMatch(paris, "Pair", false, "clearly wrong short fragment");
expectMatch(nile, "Nile", true, "exact 4-letter answer");
expectMatch(nile, "the Nile", true, "leading article on short answer");
expectMatch(nile, "Mile", false, "clearly wrong 4-letter neighbor");
expectMatch(mars, "Wars", false, "clearly wrong 4-letter neighbor");
expectMatch(gravity, "graviti", true, "1-char typo on Gravity");
expectMatch(gravity, "gravityy", true, "extra letter on Gravity");
expectMatch(gravity, "activity", false, "clearly wrong Gravity neighbor");
expectMatch(carbon, "carbon dioxide", true, "normalized multi-word answer");
expectMatch(carbon, "carbon dioxde", true, "1-char typo on longer phrase");
expectMatch(carbon, "carbon monoxide", false, "related but wrong science answer");
expectMatch(pacific, "the pacific ocean", true, "article + filler geography");
expectMatch(pacific, "ocean", false, "filler-only geography guess");
expectMatch(water, "H2O", true, "chemical formula exact");
expectMatch(water, "h 2 o", true, "chemical formula spacing");
expectMatch(water, "CO2", false, "wrong chemical formula");
expectMatch(six, "six", true, "number word");
expectMatch(six, "7", false, "wrong number");
expectMatch(dna, "DNA", true, "short acronym exact");
expectMatch(dna, "RNA", false, "wrong short acronym");
expectMatch(ledger, "ledger", true, "explicit person last name");
expectMatch(ledger, "Heath Ledgr", true, "person name typo");

const fuzzyTitanic = matchAnswer("Titanik", titanic);
assert("typo is flagged fuzzy", fuzzyTitanic.correct && fuzzyTitanic.fuzzy);

console.log("\n== Before & After ==");
expectMatch(cookie, "Wheel of Fortune Cookie", true, "BA exact");
expectMatch(cookie, "wheeloffortunecookie", true, "BA compacted spacing");
expectMatch(cookie, "Wheel  of   Fortune   Cookie", true, "BA extra spaces");
expectMatch(cookie, "Wheel of Fortune-Cookie", true, "BA hyphen variation");
expectMatch(cookie, "fortune cookie", false, "BA partial overlap rejected");
expectMatch(cookie, "cookie", false, "BA last-word overlap rejected");
expectMatch(onion, "Lord of the Onion Rings", true, "BA leading article omitted");
expectMatch(onion, "a lord of the onion rings", true, "BA leading article swapped");
expectMatch(spider, "Spiderman of Steel", true, "BA hyphen collapsed");
expectMatch(spider, "Spider Man of Steel", true, "BA hyphen spaced");
expectMatch(peace, "Star Wars & Peace", true, "BA ampersand variation");
expectMatch(waterworld, "Shape of Water World", true, "BA overlap spacing variation");
expectMatch(ferris, "Ferris Buellers Day Off the Grid", true, "BA missing apostrophe");
expectMatch(nye, "Kill Bill Nye", true, "BA person exact");
expectMatch(nye, "Kill Bill", false, "BA person partial rejected");
expectMatch(cookie, "Wheel of Fortune Cooki", true, "BA 1-char typo on long phrase");
expectMatch(cookie, "Breaking Bad Boys", false, "BA clearly wrong phrase");

console.log("\n== Scoring ==");
assert("correct 10 awards 10", scoreRound({ wager: 10, correct: true }) === 10);
assert("correct 80 awards 80", scoreRound({ wager: 80, correct: true }) === 80);
assert("wrong 10 awards 0", scoreRound({ wager: 10, correct: false }) === 0);
assert("wrong 80 awards 0", scoreRound({ wager: 80, correct: false }) === 0);
assert("wrong never negative", scoreRound({ wager: 50, correct: false }) >= 0);
assert("legacy doubleDown flag ignored on hit", scoreRound({ wager: 40, correct: true, doubleDown: true }) === 40);
assert("legacy doubleDown flag ignored on miss", scoreRound({ wager: 40, correct: false, doubleDown: true }) === 0);

let score = 0;
score += scoreRound({ wager: 30, correct: true });
assert("score after hit is 30", score === 30);
score += scoreRound({ wager: 80, correct: false });
assert("wrong answer leaves score unchanged", score === 30);
score = Math.max(0, score + scoreRound({ wager: 20, correct: false }));
assert("score never drops below previous total", score === 30);

assert("max possible is 360", maxPossible() === BASE_MAX && BASE_MAX === 360);
assert("perfect efficiency is 100", wagerEfficiency(360) === 100);
assert("zero efficiency is 0", wagerEfficiency(0) === 0);
assert("efficiency ignores leftover double-down args", wagerEfficiency(180, 80) === 50);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
