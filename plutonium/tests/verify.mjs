import { spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { matchAnswer } from "../js/matcher.js";
import { resolveAnswer, timeoutAnswer } from "../js/grade.js";
import {
  BASE_MAX,
  BEFORE_AFTER_CATEGORY,
  CATEGORIES,
  REGULAR_CATEGORIES,
  DEEP_SPACE_SCORE,
  PLANETS,
  PLUTO_SCORE,
  QUESTION_SECONDS,
  RAMPS,
  approachingPlanet,
  beforeAfterEligibleDates,
  buildBoard,
  crossedMilestone,
  dailyIncludesBeforeAfter,
  flightRank,
  maxPossible,
  mondayOfNyWeek,
  planetReached,
  remainingAfter,
  nyToday,
  isSantaHatSeason,
  scheduledBeforeAfterDate,
  shouldWearSantaHat,
  santaHatOverride,
  practiceSeed,
  questionLimitMs,
  scoreRound,
  shiftIsoDate,
  weekdayIndex,
} from "../js/board.js";
import { QUESTIONS } from "../js/questions.js";
import {
  SHARE_HIT,
  SHARE_MISS,
  SHARE_PLANET_SCORES,
  SHARE_URL,
  buildShareText,
  sharePlanetIndex,
  sharePlanetTrack,
  shareRoundRow,
  shareSquareCount,
  shareTopPercentLine,
  shareWagerGrid,
} from "../js/share.js";
import {
  apiBase,
  betterThanFromBuckets,
  betterThanPercent,
  groupBucketsByPlanet,
  percentileHeadline,
  PLANET_TIERS,
  playerTierIndex,
  shareTopLine,
} from "../js/api.js";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextJourneyLabel,
  nyYesterday,
  readStreak,
  recordDailyCompletion,
  STREAK_STORE_KEY,
} from "../js/streak.js";
import {
  SHARE_CARD_FILENAME,
  SHARE_CARD_FOOTER,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
} from "../js/share-card.js";
import { spaceBand, spacePalette } from "../js/ascent-sky.js";
import { PLANET_FANFARE_ORDER, fanfareDuration, fanfareProfile } from "../js/audio.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(root, "js/app.js"), "utf8");
const audioSource = readFileSync(join(root, "js/audio.js"), "utf8");
const htmlSource = readFileSync(join(root, "index.html"), "utf8");
const cssSource = readFileSync(join(root, "css/app.css"), "utf8");
const planetsSource = readFileSync(join(root, "js/planets.js"), "utf8");
const boardSource = readFileSync(join(root, "js/board.js"), "utf8");
const shareSource = readFileSync(join(root, "js/share.js"), "utf8");
const shareCardSource = readFileSync(join(root, "js/share-card.js"), "utf8");
const launchpadSource = readFileSync(join(root, "js/launchpad.js"), "utf8");
const ascentSkySource = readFileSync(join(root, "js/ascent-sky.js"), "utf8");
const hapticsSource = readFileSync(join(root, "js/haptics.js"), "utf8");
const gradeSource = readFileSync(join(root, "js/grade.js"), "utf8");
const iconsSource = readFileSync(join(root, "js/icons.js"), "utf8");
const apiSource = readFileSync(join(root, "js/api.js"), "utf8");
const streakSource = readFileSync(join(root, "js/streak.js"), "utf8");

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

function pngInfo(filePath) {
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    return { exists: false, png: false, width: 0, height: 0, bytes: 0 };
  }
  const buf = readFileSync(filePath);
  const png =
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a &&
    buf.toString("ascii", 12, 16) === "IHDR";
  return {
    exists: true,
    png,
    width: png ? buf.readUInt32BE(16) : 0,
    height: png ? buf.readUInt32BE(20) : 0,
    bytes: buf.length,
  };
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

console.log("\n== Santa hat season ==");
assert(
  "Dec 25 23:59 NY still wears the Santa hat",
  isSantaHatSeason(new Date("2026-12-26T04:59:00.000Z")),
);
assert(
  "Dec 26 00:00 NY takes the Santa hat off",
  !isSantaHatSeason(new Date("2026-12-26T05:00:00.000Z")),
);
assert(
  "Dec 1 00:00 NY starts Santa hat season",
  isSantaHatSeason(new Date("2026-12-01T05:00:00.000Z")),
);
assert(
  "Nov 30 23:59 NY is before Santa hat season",
  !isSantaHatSeason(new Date("2026-12-01T04:59:00.000Z")),
);
assert(
  "UTC Dec 26 early morning is still Dec 25 evening in New York",
  isSantaHatSeason(new Date("2026-12-26T03:30:00.000Z")),
);
assert(
  "UTC Dec 1 early morning is still Nov 30 evening in New York",
  !isSantaHatSeason(new Date("2026-12-01T03:00:00.000Z")),
);
assert("July is outside Santa hat season", !isSantaHatSeason(new Date("2026-07-04T16:00:00.000Z")));
assert("hat=1 overrides the calendar and forces the hat on", shouldWearSantaHat(new Date("2026-07-04T16:00:00.000Z"), "?hat=1") && santaHatOverride("?hat=1") === true);
assert("hat=0 overrides the calendar and forces the hat off", !shouldWearSantaHat(new Date("2026-12-24T17:00:00.000Z"), "?hat=0") && santaHatOverride("hat=0") === false);
assert("Santa hat helper uses New York calendar dates", /timeZone: "America\/New_York"/.test(boardSource) && /export function isSantaHatSeason/.test(boardSource) && /month === "12"/.test(boardSource));
assert("index.html cache-busts CSS and JS", /href="\.\/css\/app\.css\?v=20270102a"/.test(htmlSource) && /src="\.\/js\/app\.js\?v=20270102a"/.test(htmlSource));
assert("app.js cache-busts the updated board module", /from "\.\/board\.js\?v=20270102a"/.test(appSource));
assert("app.js cache-busts the updated audio module", /from "\.\/audio\.js\?v=20270102a"/.test(appSource));
assert("question timer pauses in the background and resumes from wall-clock remaining", /function pauseGameplay/.test(appSource) && /function resumeGameplay/.test(appSource) && /function resumeQuestionTimer/.test(appSource) && /state\.deadline - Date\.now\(\)/.test(appSource) && /pagehide", pauseGameplay/.test(appSource) && /pageshow", resumeGameplay/.test(appSource));
assert("audio playback suspends while the page is hidden and reuses one HTML fallback player", /export function pauseAudio/.test(audioSource) && /export function resumeAudio/.test(audioSource) && /htmlPool/.test(audioSource) && /if \(audioBound\) return;/.test(audioSource));
assert("locked radar is not rebuilt on every viewport tick", /alreadyLocked/.test(appSource) && /children\.length === 1/.test(appSource));
assert("launchpad and portrait astronauts can wear the Santa hat", /astroSantaHatMarkup/.test(launchpadSource) && /astroSantaHatMarkup/.test(planetsSource) && /santa-hat/.test(launchpadSource));
assert("Santa hat is a slouchy brim with a side pom-pom", /#ef4444/.test(launchpadSource) && /#f8fafc/.test(launchpadSource) && /ASTRO_SANTA_HAT_BRIM_ROW/.test(launchpadSource) && /KWWWWWWWWWWK/.test(launchpadSource) && /KRRRRRDDDK/.test(launchpadSource) && /KWWWWK/.test(launchpadSource));
assert("rocket sprites never wear a Santa hat", !/rocketSantaHatMarkup/.test(launchpadSource) && !/rocketSantaHatMarkup/.test(planetsSource) && !/drawRocketSantaHat/.test(shareCardSource) && !/ROCKET_SANTA_HAT_ROWS/.test(launchpadSource));
assert("share card draws the chibi astronaut", /drawShareAstronaut/.test(shareCardSource) && /ASTRO_ROWS/.test(shareCardSource) && /drawAstroSantaHat/.test(shareCardSource));

console.log("\n== Share wager squares ==");
assert("share square count is one per 10 wagered points", [10, 20, 30, 40, 50, 60, 70, 80].every((wager) => shareSquareCount(wager) === wager / 10));
assert("share square count stays at least 1", shareSquareCount(0) === 1 && shareSquareCount(undefined) === 1);
assert("wager 80 hit is eight green squares", shareRoundRow({ wager: 80, correct: true, delta: 80 }) === SHARE_HIT.repeat(8));
assert("wager 20 miss is two red squares", shareRoundRow({ wager: 20, correct: false, delta: 0 }) === SHARE_MISS.repeat(2));
assert("skipped round uses red squares for the wager", shareRoundRow({ wager: 30, correct: false, delta: 0, typed: "(skipped)" }) === SHARE_MISS.repeat(3));
assert("timed-out round uses red squares for the wager", shareRoundRow({ wager: 40, correct: false, delta: 0, typed: "(timeout)" }) === SHARE_MISS.repeat(4));
assert("earned points count as a hit even without the correct flag", shareRoundRow({ wager: 50, delta: 50 }) === SHARE_HIT.repeat(5));
const sampleShareRows = shareWagerGrid([
  { wager: 80, correct: true, delta: 80 },
  { wager: 20, correct: false, delta: 0 },
  { wager: 10, correct: true, delta: 10 },
  { wager: 70, correct: false, delta: 0, typed: "(skipped)" },
  { wager: 40, correct: false, delta: 0, typed: "(timeout)" },
  { wager: 60, correct: true, delta: 60 },
  { wager: 30, correct: false, delta: 0 },
  { wager: 50, correct: true, delta: 50 },
]);
assert("share grid has one row per round", sampleShareRows.length === 8, String(sampleShareRows.length));
assert(
  "share grid rows match wager tens and hit or miss color",
  sampleShareRows.join("\n") ===
    [
      "🟩🟩🟩🟩🟩🟩🟩🟩",
      "🟥🟥",
      "🟩",
      "🟥🟥🟥🟥🟥🟥🟥",
      "🟥🟥🟥🟥",
      "🟩🟩🟩🟩🟩🟩",
      "🟥🟥🟥",
      "🟩🟩🟩🟩🟩",
    ].join("\n"),
  sampleShareRows.join(" | "),
);
assert("share text builder inserts the 8-row wager grid", /buildShareText\(/.test(appSource) && /from "\.\/share\.js/.test(appSource) && /shareWagerGrid\(results\)/.test(shareSource));
assert("share helper encodes wager tens as green or red squares", /Math\.max\(1, Math\.round\(\(Number\(wager\) \|\| 0\) \/ 10\)\)/.test(shareSource) && shareSource.includes("🟩") && shareSource.includes("🟥"));
const shareTextFn = shareSource.match(/export function buildShareText\([\s\S]*?\n\}/)?.[0] || "";
const shareHeaderLine = shareTextFn.match(/`🔭 Plutonium[^`]*`/)?.[0] || "";
assert("share text builder uses the telescope emoji", /🔭/.test(shareTextFn) && /🔭 Plutonium/.test(shareTextFn), shareTextFn);
assert("share header starts with the telescope and has no rocket", Boolean(shareHeaderLine) && shareHeaderLine.startsWith("`🔭") && !/🚀/.test(shareHeaderLine), shareHeaderLine);
assert("share text builder places the planet trajectory under the rank title", /rankTitle,/.test(shareTextFn) && /sharePlanetTrack\(sharePlanetIndex\(score\)\),\s*\.\.\.shareWagerGrid\(results\),\s*SHARE_URL/.test(shareTextFn), shareTextFn);
assert("plutonium page chrome has no rocket emoji", !/🚀/.test(appSource) && !/🚀/.test(htmlSource) && !/🚀/.test(cssSource));
assert("share planet scores match the coded checkpoints", SHARE_PLANET_SCORES.join(",") === PLANETS.map((planet) => planet.score).join(","));
const planetTracks = [
  "🚀🌑🌑🌑🌑🌑🌑",
  "🌍🚀🌑🌑🌑🌑🌑",
  "🌍✨🚀🌑🌑🌑🌑",
  "🌍✨✨🚀🌑🌑🌑",
  "🌍✨✨✨🚀🌑🌑",
  "🌍✨✨✨✨🚀🌑",
  "🌍✨✨✨✨✨🚀",
];
assert(
  "planet trajectory matches all 7 stops from Earth to Pluto",
  planetTracks.every((track, index) => sharePlanetTrack(index) === track) &&
    [0, 30, 70, 120, 180, 250, 320].every((score, index) => sharePlanetIndex(score) === index && sharePlanetTrack(sharePlanetIndex(score)) === planetTracks[index]) &&
    sharePlanetIndex(29) === 0 &&
    sharePlanetIndex(69) === 1 &&
    sharePlanetIndex(80) === 2 &&
    sharePlanetIndex(180) === 4 &&
    sharePlanetIndex(320) === 6 &&
    sharePlanetIndex(359) === 6 &&
    sharePlanetIndex(360) === 6,
  planetTracks.map((track, index) => `${index}:${sharePlanetTrack(index)}`).join(" | "),
);
assert("share text builder shows the score out of 360 and the rank title", /\$\{score\}\/360/.test(shareTextFn) && /rankTitle/.test(shareTextFn), shareTextFn);
assert("daily text share includes the Plutonium puzzle number", /🔭 Plutonium \$\{number\}/.test(shareTextFn) && /#\$\{puzzleNumber\(state\.date\)\}/.test(appSource));
assert("share text builder omits Reached planet copy", Boolean(shareTextFn) && !/Reached/.test(shareTextFn), shareTextFn);
assert("share text builder omits locks counts", Boolean(shareTextFn) && !/\/8 lock/.test(shareTextFn) && !/hits\}\/8/.test(shareTextFn) && !/locks/.test(shareTextFn), shareTextFn);
assert("share URL constant is the live Plutonium custom domain", SHARE_URL === "https://plutonium.day" && /export const SHARE_URL = "https:\/\/plutonium\.day"/.test(shareSource));
assert("share text can add a Top X% today line when enough players have launched", /Top \$\{Math\.round\(top\)\}% today/.test(shareSource) && /players >= 5/.test(shareSource));
assert(
  "copied share text includes Top X% today only with at least 5 launches",
  buildShareText({
    number: "#12",
    score: 280,
    rankTitle: "Neptune Navigator",
    results: sampleShareRows.map((row, index) => ({
      wager: [80, 20, 10, 70, 40, 60, 30, 50][index],
      correct: row.startsWith(SHARE_HIT),
      delta: row.startsWith(SHARE_HIT) ? [80, 20, 10, 70, 40, 60, 30, 50][index] : 0,
    })),
    topPercent: 12,
    totalPlayers: 42,
  }).includes("Top 12% today") &&
    !buildShareText({
      number: "#12",
      score: 280,
      rankTitle: "Neptune Navigator",
      results: [],
      topPercent: 12,
      totalPlayers: 4,
    }).includes("Top 12% today") &&
    shareTopPercentLine(12, 42) === "Top 12% today" &&
    shareTopPercentLine(12, 4) === "",
);
const sampleShareText = buildShareText({
  number: "#12",
  score: 280,
  rankTitle: "Neptune Navigator",
  results: sampleShareRows.map((row, index) => ({
    wager: [80, 20, 10, 70, 40, 60, 30, 50][index],
    correct: row.startsWith(SHARE_HIT),
    delta: row.startsWith(SHARE_HIT) ? [80, 20, 10, 70, 40, 60, 30, 50][index] : 0,
  })),
});
assert(
  "copied share text keeps the telescope header, rank, score, track, wager rows, and URL",
  sampleShareText.split("\n").length === 12 &&
    sampleShareText.startsWith("🔭 Plutonium #12 · 280/360\nNeptune Navigator\n") &&
    sampleShareText.includes("🌍✨✨✨✨🚀🌑") &&
    sampleShareText.trim().endsWith(SHARE_URL) &&
    sampleShareText.trim().endsWith("https://plutonium.day") &&
    !/jloi8\.github\.io\/plutonium/.test(sampleShareText) &&
    !/Reached/.test(sampleShareText) &&
    !/locks/.test(sampleShareText),
  sampleShareText,
);

console.log("\n== Daily percentile API helpers ==");
assert("API base is same-origin on plutonium.day and absolute elsewhere", apiBase("plutonium.day") === "" && apiBase("jloi8.github.io") === "https://plutonium.day" && apiBase("127.0.0.1", "http://127.0.0.1:9") === "http://127.0.0.1:9");
assert("live score client posts daily scores and refreshes with GET stats", /\/api\/score/.test(apiSource) && /\/api\/stats\?date=/.test(apiSource) && /submittedScoreDate|submitted: true/.test(apiSource) && /PLUTONIUM_API_BASE/.test(apiSource) && /hostname === "plutonium.day"/.test(apiSource));
assert("practice results never request daily percentiles", /async function revealDailyPercentile\(\) \{\s*if \(state\.mode !== "daily"\) return;/.test(appSource));
assert("Journey Log percentile UI is daily-only and omits itself on API failure", /daily-rank/.test(appSource) && /BETTER THAN \$\{n\}% OF JOURNEYS TODAY/.test(apiSource) && /if \(!stats\)/.test(appSource) && /daily-rank/.test(cssSource) && /TOP \$\{Math\.round\(topPercent\)\}% TODAY/.test(shareCardSource) && !/FIRST LAUNCH TODAY/.test(apiSource) && !/LAUNCHES TODAY/.test(apiSource) && !/daily-rank-meta/.test(appSource));
assert("frontend no longer posts funnel events", !/\/api\/event/.test(appSource) && !/trackDailyEvent\(/.test(appSource) && !/postDailyEvent\(/.test(appSource) && !/fetch\(apiUrl\("\/api\/event"\)/.test(apiSource) && /export function postDailyEvent\(\)/.test(apiSource));
assert("score and stats endpoints stay wired", /\/api\/score/.test(apiSource) && /\/api\/stats\?date=/.test(apiSource) && /loadDailyStats/.test(appSource));

console.log("\n== Daily streaks and NY midnight countdown ==");
function memoryStorage(seed = {}) {
  const data = { ...seed };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    dump() {
      return { ...data };
    },
  };
}
assert("NY yesterday uses the America/New_York calendar date", nyYesterday("2026-12-24") === "2026-12-23" && nyYesterday(new Date("2026-12-24T04:30:00.000Z")) === "2026-12-22");
{
  const storage = memoryStorage();
  const first = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-24", storage });
  assert("first daily completion starts a 1-day streak", first.currentStreak === 1 && first.bestStreak === 1 && first.lastCompletedDate === "2026-12-24", JSON.stringify(first));
  const again = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-24", storage });
  assert("same-day Journey Log restore is idempotent", again.currentStreak === 1 && again.bestStreak === 1 && again.lastCompletedDate === "2026-12-24", JSON.stringify(again));
  const next = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-25", storage });
  assert("consecutive NY day increments the streak", next.currentStreak === 2 && next.bestStreak === 2 && next.lastCompletedDate === "2026-12-25", JSON.stringify(next));
  const missed = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-27", storage });
  assert("a missed NY day resets the current streak", missed.currentStreak === 1 && missed.bestStreak === 2 && missed.lastCompletedDate === "2026-12-27", JSON.stringify(missed));
  const practice = recordDailyCompletion({ mode: "practice", todayNY: "2026-12-28", storage });
  assert("practice mode never updates streak state", practice.currentStreak === 1 && practice.bestStreak === 2 && practice.lastCompletedDate === "2026-12-27", JSON.stringify(practice));
  const stored = JSON.parse(storage.getItem(STREAK_STORE_KEY) || "{}");
  assert("streak state persists currentStreak, bestStreak, and lastCompletedDate", stored.currentStreak === 1 && stored.bestStreak === 2 && stored.lastCompletedDate === "2026-12-27", JSON.stringify(stored));
}
assert("countdown formats as HH:MM:SS", formatCountdown(0) === "00:00:00" && formatCountdown(7 * 3600 * 1000 + 42 * 60 * 1000 + 15 * 1000) === "07:42:15" && formatCountdown(1000) === "00:00:01");
{
  const evening = new Date("2026-12-24T21:17:45.000Z");
  const remaining = msUntilNextNyMidnight(evening);
  assert(
    "NY midnight countdown matches 07:42:15 at 16:17:45 America/New_York",
    formatCountdown(remaining) === "07:42:15" && nextJourneyLabel(evening) === "NEXT JOURNEY IN 07:42:15",
    JSON.stringify({ remaining, label: nextJourneyLabel(evening), formatted: formatCountdown(remaining) }),
  );
  const justBefore = new Date("2026-12-25T04:59:59.000Z");
  assert("one second before NY midnight counts down 00:00:01", formatCountdown(msUntilNextNyMidnight(justBefore)) === "00:00:01", formatCountdown(msUntilNextNyMidnight(justBefore)));
  const midnight = new Date("2026-12-25T05:00:00.000Z");
  assert("NY midnight starts a fresh 24-hour countdown", formatCountdown(msUntilNextNyMidnight(midnight)) === "24:00:00" || formatCountdown(msUntilNextNyMidnight(midnight)) === "23:59:59", formatCountdown(msUntilNextNyMidnight(midnight)));
}
assert("Journey Log streak helpers stay local-only", /plutonium_streak_v1/.test(streakSource) && /America\/New_York/.test(boardSource) && /recordDailyCompletion/.test(appSource) && /NEXT JOURNEY IN/.test(appSource) && !/flight/i.test(streakSource));
assert("planet-tier bars group Earth through Pluto/Deep Space", PLANET_TIERS.length === 7 && PLANET_TIERS[0].min === 0 && PLANET_TIERS[6].min === 320 && PLANET_TIERS[6].max === 360 && playerTierIndex(0) === 0 && playerTierIndex(80) === 2 && playerTierIndex(320) === 6 && playerTierIndex(360) === 6);
assert(
  "bucket maps collapse into planet-tier counts",
  groupBucketsByPlanet({ "0-20": 2, "30-69": 3, "80": 4, "180-249": 1, "320-360": 5 }).join(",") === "2,3,4,0,1,0,5",
  groupBucketsByPlanet({ "0-20": 2, "30-69": 3, "80": 4, "180-249": 1, "320-360": 5 }).join(","),
);
assert(
  "better-than copy uses percentile, first-player 100%, and bucket fallback",
  betterThanPercent({ totalPlayers: 1, percentile: 40 }) === 100 &&
    betterThanPercent({ totalPlayers: 0 }) === 100 &&
    betterThanPercent({ totalPlayers: 42, percentile: 88, topPercent: 12 }) === 88 &&
    betterThanPercent({ totalPlayers: 5, score: 200, buckets: { "0": 1, "50": 1, "100": 1, "200": 1, "300": 1 } }) === 75 &&
    betterThanFromBuckets({ totalPlayers: 5, score: 200, buckets: { "0": 1, "50": 1, "100": 1, "200": 1, "300": 1 } }) === 75 &&
    percentileHeadline({ totalPlayers: 1 }) === "BETTER THAN 100% OF JOURNEYS TODAY" &&
    percentileHeadline({ totalPlayers: 42, percentile: 88 }) === "BETTER THAN 88% OF JOURNEYS TODAY" &&
    percentileHeadline({ totalPlayers: 42, percentile: 88 }, 12) === "BETTER THAN 12% OF JOURNEYS TODAY" &&
    shareTopLine({ totalPlayers: 42, topPercent: 12 }) === "Top 12% today" &&
    shareTopLine({ totalPlayers: 4, topPercent: 12 }) === "",
);
assert("static kill-switch no longer blocks the live daily API", !/PLUTONIUM_STATIC/.test(htmlSource) && !/PLUTONIUM_STATIC/.test(appSource) && !/\/api\/runs/.test(appSource));

assert("max possible is 360", maxPossible() === BASE_MAX && BASE_MAX === 360);
assert("fuel efficiency helper is removed", !/wagerEfficiency/.test(boardSource) && !/wagerEfficiency/.test(appSource));
assert("flight log omits fuel efficiency", !/FUEL EFF/.test(appSource) && !/% fuel/.test(appSource));

console.log("\n== Timer, flow, and audio defaults ==");
assert("timeout miss awards 0", scoreRound({ wager: 40, correct: false }) === 0);
assert("timeout leaves score unchanged", 30 + scoreRound({ wager: 80, correct: false }) === 30);
assert("easy questions last 25 seconds", QUESTION_SECONDS.easy === 25 && questionLimitMs("easy") === 25000);
assert("medium questions last 30 seconds", QUESTION_SECONDS.medium === 30 && questionLimitMs("medium") === 30000);
assert("hard questions last 35 seconds", QUESTION_SECONDS.hard === 35 && questionLimitMs("hard") === 35000);
assert("question timer override still short-circuits difficulty", questionLimitMs("hard", 900) === 900);
assert("question HUD starts from the active remaining time", /id="timer">\$\{Math\.max\(1, Math\.ceil\(budget \/ 1000\)\)\}s</.test(appSource) && /questionLimitMs/.test(appSource));
assert("timer uses whole seconds", /Math\.ceil\(left \/ 1000\)/.test(appSource) && !appSource.includes("20.0s") && !appSource.includes("toFixed(1)"));
assert("timer bar uses the active question limit", /left \/ limit/.test(appSource) && /state\.questionLimitMs/.test(appSource));
assert("fixed 20 second question timer is gone", !/PLUTONIUM_QUESTION_MS\) \|\| 20000/.test(appSource) && !/QUESTION_MS\s*=\s*20000/.test(appSource));
assert("refresh restores the difficulty timer", /activeLimit\(difficulty\)/.test(appSource) && /keepStart: true/.test(appSource));
assert("spin radar button removed", !/spin-btn|SPIN RADAR/i.test(appSource) && !/spin-btn|SPIN RADAR/i.test(htmlSource));
assert("launch button removed", !/launch-btn|>LAUNCH</i.test(appSource) && !/launch-btn|>LAUNCH</i.test(htmlSource));
assert("fuel selection auto-spins radar", /function placeBet[\s\S]*spinReel\(\)/.test(appSource));
assert("radar lock auto-starts the question", /function spinReel[\s\S]*startQuestion\(\)/.test(appSource));
assert("verbose how-to copy is removed", !/auto-spins/.test(appSource) && !/20 seconds/.test(appSource) && !/A miss has no penalty/.test(appSource));
assert("fuel cells omit checkmarks and X marks", !/result\.correct \? " ✓"/.test(appSource) && !/ " ×"/.test(appSource));
assert("Landed among the stars lives on the intermediate miss screen", /function showAscentMiss/.test(appSource) && /Landed among the stars/.test(appSource) && /async function playMissDrift/.test(appSource));
assert("miss result card uses a concise header instead of Landed among the stars", /function missResultHeadline/.test(appSource) && /TIME'S UP/.test(appSource) && /SKIPPED/.test(appSource) && /OUT OF RANGE/.test(appSource) && /result-delta/.test(appSource) && !/headline = result\.correct \? `\+\$\{result\.delta\}` : "Landed among the stars"/.test(appSource));
assert("miss headline drops SIGNAL LOST and +0", !/SIGNAL LOST/.test(appSource) && !/SIGNAL LOST · \+0/.test(appSource) && !/Signal lost \+0/i.test(appSource));
assert("feedback omits close-spelling messaging", !/close[\s·—-]*spelling[\s·—-]*accepted/i.test(appSource + htmlSource + cssSource) && !/class="badge"/.test(appSource) && !/\.badge \{/.test(cssSource));
assert("start status is Ready for lift off", appSource.includes("Ready for lift off") && htmlSource.includes("Ready for lift off"));
assert("score HUD uses integer state.score", /function renderScoreHud[\s\S]*state\.score/.test(appSource) && !/scoreLabel\.textContent = .*displayScore/.test(appSource));
assert("logo returns to today's round", /id="home-logo"/.test(htmlSource) && /function goHome/.test(appSource) && /homeLogo\.addEventListener\("click", goHome\)/.test(appSource));
assert("difficulty spin lasts about 2 seconds", /SPIN_MS\s*=\s*2000/.test(appSource));
assert("landed difficulty holds for about 750ms before the question", /LAND_HOLD_MS\s*=\s*750/.test(appSource) && /await wait\(LAND_HOLD_MS\)/.test(appSource) && /function spinReel[\s\S]*lockReel\(target\)[\s\S]*await wait\(LAND_HOLD_MS\)[\s\S]*startQuestion\(\)/.test(appSource));
assert("wager buttons stay disabled through the spin and landed hold", /state\.spinning = true/.test(appSource) && /btn\.disabled = !enabled \|\| used \|\| state\.spinning/.test(appSource) && /function spinReel[\s\S]*await wait\(LAND_HOLD_MS\)[\s\S]*state\.spinning = false/.test(appSource));
assert("viewport updates leave the reel unlocked while it is spinning", /if \(state\.lockedDifficulty && !state\.spinning\) lockReel\(state\.lockedDifficulty\)/.test(appSource) && /function spinReel[\s\S]*fillReelStrip\(\);\s*setReelLocked\(false\)/.test(appSource) && !/function spinReel[\s\S]*state\.lockedDifficulty = currentRound\(\)\.difficulty/.test(appSource));
assert("reduced motion does not freeze the difficulty reel transform", !/prefers-reduced-motion: reduce[\s\S]{0,800}\.reel-strip/.test(cssSource) && !/prefers-reduced-motion: reduce[\s\S]{0,800}\.reel-window:not\(\.landed\)/.test(cssSource));
assert("idle radar shows unknown difficulty as ???", /radar-face idle[\s\S]*\?\?\?/.test(iconsSource) && !/RADAR/.test(iconsSource) && !/<strong>READY<\/strong>/.test(iconsSource) && !/RADAR READY/i.test(appSource + htmlSource + cssSource + iconsSource));
assert("idle radar markup shows remaining difficulty counts without round order", /radar-split/.test(iconsSource) && /\$\{easy\} easy, \$\{medium\} medium, \$\{hard\} hard remaining/.test(iconsSource) && /radarMarkup\(null, remainingCounts\(\)\)/.test(appSource) && !/SPLIT_LABELS/.test(iconsSource) && !/difficulties\.map/.test(iconsSource + appSource) && !/data-order/.test(iconsSource + htmlSource + appSource));
assert("locked radar still shows EASY MEDIUM HARD", /short: "EASY"/.test(iconsSource) && /short: "MEDIUM"/.test(iconsSource) && /short: "HARD"/.test(iconsSource));
assert("wager category header is centered and enlarged", /body\[data-phase="category"\] \.stage-body[\s\S]*text-align:\s*center/.test(cssSource) && /body\[data-phase="category"\] \.eyebrow[\s\S]*text-align:\s*center/.test(cssSource) && /\.sector-title \{[\s\S]*text-align:\s*center/.test(cssSource) && /\.sector-title \{[\s\S]*font-size:\s*clamp\(1\.08rem/.test(cssSource));
assert("sector eyebrow stays centered independently of launch and liftoff phases", /\.eyebrow \{[\s\S]*text-align:\s*center/.test(cssSource) && /\.eyebrow \{[\s\S]*width:\s*100%/.test(cssSource) && /\.eyebrow \{[\s\S]*padding-left:\s*0\.08em/.test(cssSource) && /\.eyebrow \{[\s\S]*letter-spacing:\s*0\.08em/.test(cssSource) && /\.sector-title \{[\s\S]*padding-left:\s*0\.02em/.test(cssSource) && /body\[data-phase="liftoff"\] \.eyebrow/.test(cssSource) && /body\[data-phase="launchpad"\] \.eyebrow/.test(cssSource));
assert("Before & After help matches the category case-insensitively", /function isBeforeAfterCategory/.test(appSource) && /before and after/.test(appSource) && /replace\(\/&\/g, "and"\)/.test(appSource));
assert("Before & After wager screen can render a contextual help button", /id="ba-help-btn"/.test(appSource) && /sector-help-btn/.test(appSource) && /withHelp: true/.test(appSource));
assert("Before & After help modal explains the mashup with Wheel of Fortune Cookie", /id="ba-help-sheet"/.test(htmlSource) && /shared overlapping word/.test(htmlSource) && /TV letter-spinning game show meets a crispy takeout treat/.test(htmlSource) && /Wheel of <mark class="ba-bridge">Fortune<\/mark>/.test(htmlSource) && /<mark class="ba-bridge">Fortune<\/mark> Cookie/.test(htmlSource) && /Wheel of <mark class="ba-bridge">Fortune<\/mark> Cookie/.test(htmlSource));
assert("Before & After help modal closes from Got it, backdrop, and Escape", /id="ba-help-close"/.test(htmlSource) && /event\.target === els\.baHelpSheet/.test(appSource) && /event\.key !== "Escape"/.test(appSource) && /closeBeforeAfterHelp\(\)/.test(appSource));
assert("difficulty spinner is taller with larger badges", /--reel-h:\s*46px/.test(cssSource) && /\.radar-badge \{[\s\S]*font-size:\s*0\.58rem/.test(cssSource) && /\.radar-face\.idle strong \{[\s\S]*font-size:\s*0\.88rem/.test(cssSource));
assert("idle spinner right-aligns numbered difficulty squares beside centered ???", /\.radar-split \{[\s\S]*position:\s*absolute/.test(cssSource) && /\.radar-split \{[\s\S]*right:\s*6px/.test(cssSource) && /\.radar-face\.idle \.radar-split-item \{[\s\S]*width:\s*18px/.test(cssSource) && /\.radar-face\.idle \.radar-split-item\.is-zero \{[\s\S]*opacity:\s*0\.38/.test(cssSource) && /\.diff-key-line \{[\s\S]*white-space:\s*nowrap/.test(cssSource));
assert("landed difficulty gets a locked-in highlight", /reel-window\.landed/.test(cssSource) && /classList\.add\("landed"\)/.test(appSource) && /@keyframes reel-land/.test(cssSource));
assert("sound defaults on unless stored mute", /return localStorage.getItem\(MUTE_KEY\) === "1"/.test(audioSource));
assert("iOS playback audio session is requested", /audioSession\.type = "playback"/.test(audioSource));
assert("audio unlock listens for touch and pointer gestures", /touchstart/.test(audioSource) && /pointerdown/.test(audioSource));
assert("turning sound on plays a confirmation chime", /soundOnChime/.test(appSource) && /export function soundOnChime/.test(audioSource));
assert("HTML audio fallback exists for mobile playback", /playsInline/.test(audioSource) && /data:audio\/wav/.test(audioSource));
assert("spin uses mechanical ticker without pitch slide", /export function reelTick\(\)/.test(audioSource) && !/reelTick\(intensity/.test(audioSource) && !/920 \+ intensity/.test(audioSource));
assert("thruster duration scales from a deep 10-point burn", /export function thrusterDuration/.test(audioSource) && /0\.92 \+ t \* 0\.98/.test(audioSource));
assert("orbit progress uses curved SVG path dash", /orbit-trail/.test(planetsSource) && /strokeDashoffset/.test(planetsSource) && /getPointAtLength/.test(planetsSource));
assert("finale solar map omits the top-left astronaut", !/id="astronaut"/.test(planetsSource) && !/astronautMarkup/.test(planetsSource) && !/class="astronaut"/.test(planetsSource));
assert("launchpad still bobs the pad astronaut", /astronaut-bob/.test(cssSource) && /launch-astro/.test(launchpadSource) && /astronaut-bob/.test(launchpadSource));
assert("visualViewport pins the mobile layout", /visualViewport/.test(appSource) && /--vvh/.test(cssSource) && /--vv-top/.test(cssSource));
assert("focus mode tracks visualViewport height and offset", /--vv-height/.test(appSource) && /--vv-offset-top/.test(appSource) && /--vv-height/.test(cssSource) && /--vv-offset-top/.test(cssSource));
assert("keyboard-open compact state triggers at a constrained visual viewport", /vv-compact/.test(appSource) && /roundedHeight <= 500/.test(appSource) && /body\.vv-compact\[data-phase="question"\]/.test(cssSource));
assert("viewport metrics ignore zero or oversized visualViewport heights", /function readViewportMetrics/.test(appSource) && /rawVisual > 1 \? rawVisual : layoutHeight/.test(appSource) && /Math\.min\(layoutHeight, usableVisual\)/.test(appSource));
assert("question focus locks html scrolling and keeps layout height on --vvh", /lockQuestionViewport/.test(appSource) && /html\.vv-locked/.test(cssSource) && /--vvh", `\$\{layoutHeight\}px`/.test(appSource) && /html:has\(> body\[data-phase="question"\]\)/.test(cssSource));

console.log("\n== Launchpad intro and liftoff ==");
assert("launchpad intro markup is present", /id="launchpad"/.test(htmlSource) && /id="liftoff-btn"/.test(htmlSource));
assert("intro title and tagline are cute and short", htmlSource.includes("PLUTONIUM") && htmlSource.includes("Make it to Pluto"));
assert("single intro CTA is READY FOR LIFT OFF", htmlSource.includes("READY FOR LIFT OFF") && /id="liftoff-btn"/.test(htmlSource));
const launchpadHtml = htmlSource.slice(htmlSource.indexOf('id="launchpad"'), htmlSource.indexOf('id="liftoff-fx"'));
assert("intro has no extra how-to paragraphs", !/auto-spins/.test(launchpadHtml) && !/20 seconds/.test(launchpadHtml) && !/how to play/i.test(launchpadHtml));
assert("fresh daily shows the launchpad intro", /function showLaunchpad/.test(appSource) && /showLaunchpad\(\)/.test(appSource) && /todayHasSavedRun/.test(appSource));
assert("returning daily runs skip the intro", /todayHasSavedRun/.test(appSource) && /dailyResult/.test(appSource) && /dailyStarted/.test(appSource));
assert("tapping READY FOR LIFT OFF starts the liftoff", /beginLiftoff/.test(appSource) && /liftoffBtn\.addEventListener\("click"/.test(appSource));
assert("liftoff unlocks audio on the user gesture", /function beginLiftoff[\s\S]*unlockAudio\(\)/.test(appSource) && /liftoffBtn\.addEventListener\("pointerdown"/.test(appSource));
assert("liftoff plays a deep retro rocket sound", /export function rocketLiftoff/.test(audioSource) && /rocketLiftoff\(\)/.test(appSource));
assert("liftoff rumble haptic exists", /export function hapticLiftoff/.test(hapticsSource) && /hapticLiftoff\(\)/.test(appSource));
assert("intro scene draws rocket, pad, astronaut, and Pluto", /launch-rocket/.test(launchpadSource) && /launch-pad/.test(launchpadSource) && /launch-astro/.test(launchpadSource) && /launch-pluto/.test(launchpadSource));
assert("launchpad rocket sits on an unclipped takeoff layer", /id="launch-rocket-layer"/.test(htmlSource) && /launchRocketMarkup/.test(launchpadSource) && /launch-rocket-slot/.test(launchpadSource) && /id="launchpad"[\s\S]*id="launch-rocket-layer"/.test(htmlSource) && /overflow:\s*visible/.test(cssSource));
assert("rocket ignites with a long pixel thruster flame", /launch-rocket\.ignited/.test(cssSource) && /rocket-ignite/.test(cssSource) && /pad-smoke/.test(cssSource) && /rocket-spark/.test(cssSource));
assert("rocket takeoff climbs upward off the pad", /rocket-takeoff/.test(cssSource) && /cubic-bezier\(0\.35, 0, 0\.75, 1\)/.test(cssSource) && /translate3d\(0, -120vh, 0\)/.test(cssSource) && /classList\.add\("taking-off"\)/.test(appSource) && /launchpad\.lifting[\s\S]*overflow:\s*visible/.test(cssSource));
assert("liftoff fire and smoke erupt at the bottom", /id="liftoff-fx"/.test(htmlSource) && /pixel-flame/.test(cssSource) && /pixel-smoke/.test(cssSource) && /liftoffFxMarkup/.test(launchpadSource));
assert("intro lifts upward into the game", /launchpad-lift/.test(cssSource) && /translateY\(-112%\)/.test(cssSource) && /classList\.add\("lifting"\)/.test(appSource));
assert("liftoff lasts about 1.0 to 1.2 seconds", /wait\(160\)/.test(appSource) && /wait\(960\)/.test(appSource));
assert("reduced motion skips the liftoff travel", /prefers-reduced-motion/.test(cssSource) && /prefersReducedMotion/.test(appSource) && /launchpad\.fading/.test(cssSource));
assert("finished liftoff removes the overlay", /function finishLiftoff[\s\S]*hideLaunchpad\(\)/.test(appSource) && /function hideLaunchpad[\s\S]*classList\.add\("hidden"\)/.test(appSource) && /launchRocketLayer\.classList\.add\("hidden"\)/.test(appSource));
assert("logo still returns to today's round after liftoff", /function goHome[\s\S]*hideLaunchpad\(\)/.test(appSource) && /homeLogo\.addEventListener\("click", goHome\)/.test(appSource));
assert("HUD still says Ready for lift off at Earth", appSource.includes("Ready for lift off") && htmlSource.includes("Ready for lift off"));
assert("correct answers play a rising 8-bit success jingle", /export function playSuccess/.test(audioSource) && /playSuccess\(\)/.test(appSource) && /square/.test(audioSource) && /successWav/.test(audioSource) && /\[523\.25, 659\.25, 783\.99, 1046\.5\]/.test(audioSource));
assert("wrong skip and timeout play a descending 8-bit failure sound", /export function playFailure/.test(audioSource) && /playFailure\(\)/.test(appSource) && /failureWav/.test(audioSource));
assert("success and failure sounds keep iOS WAV fallback", /playHtml\(successWav\(\)/.test(audioSource) && /playHtml\(failureWav\(\)/.test(audioSource));
assert("planet fanfare keeps iOS WAV fallback", /playHtml\(fanfareWav\(/.test(audioSource) && /planet-fanfare/.test(audioSource));
assert("Journey Log rocket uses the same nose-up 8-bit sprite as ascent", /ROCKET_ROWS/.test(planetsSource) && /ROCKET_PALETTE/.test(planetsSource) && /from "\.\/launchpad\.js/.test(planetsSource) && /KRRRRRRK/.test(launchpadSource) && /heading \+ 90/.test(planetsSource));
assert("launchpad rocket keeps a conical nose fins and nozzle", /KRRRRRRK/.test(launchpadSource) && /KRRRKWWWWKRRRK/.test(launchpadSource) && /KNNK/.test(launchpadSource));
assert("chibi astronaut helmet sits on the shoulders", !/"\.\.\.\.KWWWWWWK\.\.\.\.",\n  "\.\.\.KKWWWWWWKK\.\.\."/.test(planetsSource) && /KKWWWWWWWWKK/.test(planetsSource) && /KKWWWWWWWWKK/.test(launchpadSource));
assert("daily progress persists mid-run state", /function persistDailyProgress/.test(appSource) && /dailyProgress/.test(appSource) && /questionStartedAt/.test(appSource) && /questionId/.test(appSource));
assert("refresh restores the active daily question", /function restoreDailyProgress/.test(appSource) && /restoreDailyProgress\(progress\)/.test(appSource));
assert("daily saves flush on pagehide and visibilitychange", /addEventListener\("pagehide", persistDailyProgress\)/.test(appSource) && /visibilitychange/.test(appSource) && /persistDailyProgress\(\)/.test(appSource));
assert("same-day finished logs cannot clobber an in-progress daily run", /function sameDayResult/.test(appSource) && /sameDayResult\(store\.dailyResult, state\.date\)/.test(appSource) && /function normalizeDailyStore/.test(appSource));
assert("boot hydrating blocks a reset from wiping saved daily progress", /hydrating/.test(appSource) && /if \(state\.hydrating\) return;/.test(appSource));
assert("question restore keeps a remaining timer deadline", /questionDeadlineAt/.test(appSource) && /questionRemainingMs/.test(appSource) && /restoredQuestionRemaining/.test(appSource));
assert("answered rounds restore as feedback instead of reopening the question", /results\.length > state\.roundIndex/.test(appSource) && /answeredCurrent/.test(appSource));
assert("iOS audio recovers from interrupted and suspended states", /interrupted/.test(audioSource) && /suspended/.test(audioSource) && /recoverAudio/.test(audioSource) && /pageshow/.test(audioSource) && /visibilitychange/.test(audioSource) && /state === "suspended"/.test(audioSource));
assert("audio unlock hooks stay persistent and recreate a stuck context", /addEventListener\("touchstart"/.test(audioSource) && /addEventListener\("pointerdown"/.test(audioSource) && /addEventListener\("click"/.test(audioSource) && /destroyContext/.test(audioSource) && !/once:\s*true/.test(audioSource));
assert("leave and return mark audio for gesture recovery", /needsRecovery/.test(audioSource) && /pagehide/.test(audioSource) && /addEventListener\("blur"/.test(audioSource) && /pageshow/.test(audioSource));
assert("gesture recovery primes a silent one-sample buffer", /createBuffer\(1, 1, 22050\)/.test(audioSource) && /touchend/.test(audioSource) && /keydown/.test(audioSource));
assert("full-screen sky uses one seamless deep-space gradient", /--space-sky:\s*linear-gradient\(180deg, #312682 0%, #261d68 50%, #1b1448 100%\)/.test(cssSource) && /\.starfield \{[\s\S]*background:\s*var\(--space-sky\)/.test(cssSource) && /\.launchpad \{[\s\S]*background:\s*var\(--space-sky\)/.test(cssSource) && /background:\s*transparent/.test(cssSource));
const appShellCss = cssSource.slice(cssSource.indexOf("#app {"), cssSource.indexOf(".topbar {"));
assert("desktop app shell has no outer frame border", /box-shadow:\s*none/.test(appShellCss) && /border:\s*0/.test(appShellCss) && !/0 0 0 3px #fff8e7/.test(appShellCss));
assert("planet deck border blends into the full-screen sky", /\.hud-well \{[\s\S]*border:\s*0/.test(cssSource) && /\.hud-well \{[\s\S]*background:\s*transparent/.test(cssSource));
assert("reduced motion freezes the background stars", /prefers-reduced-motion/.test(cssSource) && /starfield \.twinkle-plus/.test(cssSource));

console.log("\n== Timer expiry auto-submit ==");
const mozzarella = { answer: "Mozzarella", acceptedAliases: ["buffalo mozzarella"] };
assert("timeout helper trims typed input", timeoutAnswer("  Mozzarella  ") === "Mozzarella");
assert("timeout helper treats whitespace as blank", timeoutAnswer("   ") === "");

const timeoutExact = resolveAnswer({
  raw: timeoutAnswer("Mozzarella"),
  skipped: false,
  timedOut: true,
  question: mozzarella,
  wager: 40,
});
assert("timer expiry with a correct typed answer auto-submits and scores points", timeoutExact.correct && timeoutExact.delta === 40 && timeoutExact.recorded === "Mozzarella");

const timeoutFuzzy = resolveAnswer({
  raw: timeoutAnswer("Mozzarela"),
  skipped: false,
  timedOut: true,
  question: mozzarella,
  wager: 30,
});
assert("timer expiry with a fuzzy typed answer auto-submits and scores points", timeoutFuzzy.correct && timeoutFuzzy.fuzzy && timeoutFuzzy.delta === 30);

const timeoutWrong = resolveAnswer({
  raw: timeoutAnswer("Cheddar"),
  skipped: false,
  timedOut: true,
  question: mozzarella,
  wager: 50,
});
assert("timer expiry with a wrong typed answer auto-submits as wrong", !timeoutWrong.correct && timeoutWrong.delta === 0 && timeoutWrong.recorded === "Cheddar");

const timeoutBlank = resolveAnswer({
  raw: timeoutAnswer("   "),
  skipped: true,
  timedOut: true,
  question: mozzarella,
  wager: 20,
});
assert("timer expiry with blank input treats it as a timeout/miss", timeoutBlank.unanswered && !timeoutBlank.correct && timeoutBlank.delta === 0 && timeoutBlank.recorded === "(timeout)");

assert("timer expiry reads the live answer input", /timeoutAnswer\(input\?\.value\)/.test(appSource) && /getElementById\("answer-input"\)/.test(appSource));
assert("timer expiry auto-submits typed text through submitAnswer", /if \(typed\) submitAnswer\(typed, false, true\)/.test(appSource));
assert("blank timer expiry still records a timeout miss", /else submitAnswer\("", true, true\)/.test(appSource));
assert("submit path locks against double submission", /state\.answerLocked/.test(appSource) && /if \(state\.phase !== "question" \|\| state\.answerLocked\) return/.test(appSource));
assert("grading helper uses the same matcher and scoring path", /matchAnswer/.test(gradeSource) && /scoreRound/.test(gradeSource));

console.log("\n== Unique daily categories ==");
assert("bank has 15 categories", CATEGORIES.length === 15);
assert("bank has 14 regular categories", REGULAR_CATEGORIES.length === 14);
assert("question bank has 540 questions", QUESTIONS.length === 540, `count=${QUESTIONS.length}`);
const questionIds = QUESTIONS.map((question) => question.id);
assert("all question IDs are unique", new Set(questionIds).size === questionIds.length);
for (const question of QUESTIONS) {
  assert(
    `${question.id} has prompt, answer, and acceptedAliases`,
    Boolean(question.prompt?.trim()) &&
      Boolean(question.answer?.trim()) &&
      Array.isArray(question.acceptedAliases),
  );
}
const regularAnswers = QUESTIONS.filter((question) => question.category !== BEFORE_AFTER_CATEGORY).map((question) =>
  question.answer.trim().toLowerCase(),
);
assert(
  "regular categories have no duplicate canonical answers",
  new Set(regularAnswers).size === regularAnswers.length,
  regularAnswers.filter((answer, index) => regularAnswers.indexOf(answer) !== index).join(", "),
);
for (const category of CATEGORIES) {
  const categoryQuestions = QUESTIONS.filter((question) => question.category === category);
  assert(`${category} has 36 questions`, categoryQuestions.length === 36, `count=${categoryQuestions.length}`);
  for (const difficulty of ["easy", "medium", "hard"]) {
    const count = categoryQuestions.filter((question) => question.difficulty === difficulty).length;
    assert(`${category} has 12 ${difficulty} questions`, count === 12, `count=${count}`);
  }
}

const easyQuestions = QUESTIONS.filter((question) => question.difficulty === "easy");
assert("Easy pool still has 180 questions", easyQuestions.length === 180, `count=${easyQuestions.length}`);
assert(
  "Easy pool no longer uses instant giveaways like the capital of France or insect legs",
  !easyQuestions.some((question) => /capital of France/i.test(question.prompt) || /how many legs does an insect have/i.test(question.prompt) || /pineapple under the sea/i.test(question.prompt)),
);
for (const question of easyQuestions) {
  assert(
    `${question.id} Easy answer has an alias list`,
    Array.isArray(question.acceptedAliases),
  );
  const canonical = matchAnswer(question.answer, question);
  assert(`${question.id} Easy canonical answer matches`, canonical.correct, `reason=${canonical.reason}`);
  for (const alias of question.acceptedAliases) {
    assert(
      `${question.id} Easy alias "${alias}" is a non-empty string`,
      typeof alias === "string" && Boolean(alias.trim()),
    );
    const matched = matchAnswer(alias, question);
    assert(
      `${question.id} Easy alias "${alias}" matches`,
      matched.correct,
      `reason=${matched.reason}`,
    );
  }
}

function shiftIso(iso, days) {
  return shiftIsoDate(iso, days);
}

function difficultyCounts(board) {
  const counts = { easy: 0, medium: 0, hard: 0 };
  for (const difficulty of board.difficulties) counts[difficulty] += 1;
  return counts;
}

const expectedRamps = {
  0: { easy: 4, medium: 3, hard: 1 },
  1: { easy: 6, medium: 2, hard: 0 },
  2: { easy: 5, medium: 3, hard: 0 },
  3: { easy: 4, medium: 3, hard: 1 },
  4: { easy: 3, medium: 4, hard: 1 },
  5: { easy: 3, medium: 3, hard: 2 },
  6: { easy: 2, medium: 4, hard: 2 },
};
for (const [weekday, expected] of Object.entries(expectedRamps)) {
  const ramp = RAMPS[weekday];
  assert(
    `weekday ${weekday} ramp is ${expected.easy} Easy / ${expected.medium} Medium / ${expected.hard} Hard`,
    ramp.easy === expected.easy && ramp.medium === expected.medium && ramp.hard === expected.hard,
    JSON.stringify(ramp),
  );
  assert(`weekday ${weekday} ramp still totals 8 questions`, ramp.easy + ramp.medium + ramp.hard === 8);
}
assert("Monday and Tuesday ramps have zero Hard questions", RAMPS[1].hard === 0 && RAMPS[2].hard === 0);
assert("Wednesday through Sunday ramps keep at least one Hard slot", [0, 3, 4, 5, 6].every((weekday) => RAMPS[weekday].hard >= 1));
assert("Before & After assignment requires a hard slot", /Before & After needs a hard slot/.test(boardSource) && /difficulty !== "hard"/.test(boardSource) && !/medium or hard slot/.test(boardSource));

const baHardCount = QUESTIONS.filter((question) => question.category === BEFORE_AFTER_CATEGORY && question.difficulty === "hard").length;
assert("Before & After has a healthy hard question pool", baHardCount >= 12, `count=${baHardCount}`);

for (let i = 0; i < 365; i += 1) {
  const date = shiftIso("2026-01-01", i);
  const board = buildBoard({ date, bank: QUESTIONS });
  const categories = board.rounds.map((round) => round.category);
  const counts = difficultyCounts(board);
  const expected = expectedRamps[board.weekday];
  const beforeAfterRound = board.rounds.find((round) => round.category === BEFORE_AFTER_CATEGORY);
  assert(
    `daily ${date} uses 8 unique categories`,
    categories.length === 8 && new Set(categories).size === 8,
    categories.join(", "),
  );
  assert(
    `daily ${date} matches the weekday Easy/Medium/Hard split`,
    counts.easy === expected.easy && counts.medium === expected.medium && counts.hard === expected.hard,
    JSON.stringify({ weekday: board.weekday, counts, expected }),
  );
  assert(
    `daily ${date} remaining counters start at the weekday split`,
    board.remaining.easy === expected.easy && board.remaining.medium === expected.medium && board.remaining.hard === expected.hard,
    JSON.stringify(board.remaining),
  );
  const leftover = remainingAfter(board, 0);
  assert(
    `daily ${date} remainingAfter handles a ${expected.hard}-Hard board`,
    leftover.easy === expected.easy && leftover.medium === expected.medium && leftover.hard === expected.hard,
    JSON.stringify(leftover),
  );
  assert(
    `daily ${date} Before & After is hard-only when present`,
    !beforeAfterRound || (beforeAfterRound.difficulty === "hard" && beforeAfterRound.question.difficulty === "hard"),
    beforeAfterRound ? `${beforeAfterRound.difficulty}/${beforeAfterRound.question.difficulty}` : "absent",
  );
  assert(
    `daily ${date} Before & After matches the weekly schedule`,
    Boolean(beforeAfterRound) === dailyIncludesBeforeAfter(date),
    beforeAfterRound ? "present" : "absent",
  );
}

assert("Sunday stays in the Monday-start New York week", mondayOfNyWeek("2026-01-04") === "2025-12-29" && weekdayIndex("2026-01-04") === 0);
assert("Monday starts its own New York week", mondayOfNyWeek("2026-01-05") === "2026-01-05");

const weekMondays = [];
for (let week = 0; week < 16; week += 1) {
  weekMondays.push(shiftIso("2025-12-29", week * 7));
}
for (const monday of weekMondays) {
  const eligible = beforeAfterEligibleDates(monday);
  const scheduled = scheduledBeforeAfterDate(monday);
  let baDays = 0;
  const weekDates = [];
  for (let day = 0; day < 7; day += 1) {
    const date = shiftIso(monday, day);
    weekDates.push(date);
    const board = buildBoard({ date, bank: QUESTIONS });
    const beforeAfterRound = board.rounds.find((round) => round.category === BEFORE_AFTER_CATEGORY);
    if (beforeAfterRound) {
      baDays += 1;
      assert(
        `week of ${monday} Before & After on ${date} is hard`,
        beforeAfterRound.difficulty === "hard" && beforeAfterRound.question.difficulty === "hard",
        beforeAfterRound.difficulty,
      );
    }
    if (board.weekday === 1 || board.weekday === 2) {
      assert(`week of ${monday} ${date} has 0 Hard questions`, board.remaining.hard === 0 && !beforeAfterRound, JSON.stringify(board.remaining));
    }
  }
  assert(
    `week of ${monday} schedules Before & After on exactly one Hard day`,
    baDays === 1 && eligible.includes(scheduled) && weekDates.includes(scheduled) && weekdayIndex(scheduled) !== 1 && weekdayIndex(scheduled) !== 2,
    JSON.stringify({ baDays, scheduled, eligible }),
  );
}

for (let weekday = 0; weekday < 7; weekday += 1) {
  for (let nonce = 0; nonce < 8; nonce += 1) {
    const board = buildBoard({
      date: "2026-06-15",
      bank: QUESTIONS,
      weekday,
      seedKey: practiceSeed(weekday, `verify-${nonce}`),
    });
    const categories = board.rounds.map((round) => round.category);
    const counts = difficultyCounts(board);
    const expected = expectedRamps[weekday];
    const beforeAfterRound = board.rounds.find((round) => round.category === BEFORE_AFTER_CATEGORY);
    assert(
      `practice weekday ${weekday} nonce ${nonce} uses 8 unique categories`,
      categories.length === 8 && new Set(categories).size === 8,
      categories.join(", "),
    );
    assert(
      `practice weekday ${weekday} nonce ${nonce} matches the Easy/Medium/Hard split`,
      counts.easy === expected.easy && counts.medium === expected.medium && counts.hard === expected.hard,
      JSON.stringify(counts),
    );
    assert(
      `practice weekday ${weekday} nonce ${nonce} keeps Before & After on hard only`,
      !beforeAfterRound || (beforeAfterRound.difficulty === "hard" && beforeAfterRound.question.difficulty === "hard"),
      beforeAfterRound ? beforeAfterRound.difficulty : "absent",
    );
    if (expected.hard === 0) {
      assert(
        `practice weekday ${weekday} nonce ${nonce} never includes Before & After on a zero-Hard day`,
        !beforeAfterRound,
        categories.join(", "),
      );
    }
  }
}
let practiceHardDayBeforeAfter = 0;
for (let nonce = 0; nonce < 40; nonce += 1) {
  const board = buildBoard({
    date: "2026-06-15",
    bank: QUESTIONS,
    weekday: 3,
    seedKey: practiceSeed(3, `ba-allow-${nonce}`),
  });
  if (board.rounds.some((round) => round.category === BEFORE_AFTER_CATEGORY && round.difficulty === "hard")) {
    practiceHardDayBeforeAfter += 1;
  }
}
assert(
  "practice Wednesday can still include a hard Before & After round",
  practiceHardDayBeforeAfter > 0,
  `days=${practiceHardDayBeforeAfter}`,
);
assert("round selector refuses a repeated category", /usedCategories/.test(boardSource) && /new Set\(CATEGORIES\)/.test(boardSource));

console.log("\n== Planet markers, milestones, and ranks ==");
assert(
  "planet checkpoints stay at the coded thresholds",
  PLANETS.map((planet) => planet.score).join(",") === "0,30,70,120,180,250,320" &&
    PLUTO_SCORE === 320 &&
    DEEP_SPACE_SCORE === 360,
);
assert("solar map draws a point marker for every planet", /planet-score/.test(planetsSource) && /data-score="\$\{planet\.score\}"/.test(planetsSource));
assert("reached markers light up", /planet-score/.test(planetsSource) && /\.planet-score\.lit/.test(cssSource) && /querySelectorAll\("\.planet-score"\)/.test(planetsSource));
assert("upcoming markers stay muted lavender", /\.planet-score \{[\s\S]*fill:\s*#9a93c9/.test(cssSource));
assert("crossing Mars celebrates the furthest new planet", crossedMilestone(20, 30)?.text === "YOU REACHED MARS!");
assert("a big wager celebrates the furthest planet crossed", crossedMilestone(30, 80)?.name === "Jupiter" && crossedMilestone(30, 80)?.text === "YOU REACHED JUPITER!");
assert("Saturn milestone uses the welcome line", crossedMilestone(110, 120)?.text === "WELCOME TO SATURN!");
assert("Pluto milestone fires at 320", crossedMilestone(250, 320)?.text === "YOU REACHED PLUTO!");
assert("Deep Space milestone fires only at a perfect 360", crossedMilestone(320, 360)?.text === "WELCOME TO DEEP SPACE!" && crossedMilestone(300, 360)?.name === "Deep Space" && crossedMilestone(320, 359) == null);
assert("a miss that stays put triggers no milestone", crossedMilestone(30, 30) == null);
assert("checkpoint fanfare still plays on the ascent celebration", /playFanfare\(milestone\.name\)/.test(appSource) && /export function playFanfare/.test(audioSource) && /showAscentMilestone/.test(appSource));
assert(
  "planet arrival fanfare is a distinct celebratory chiptune from the correct-answer chime",
  /PLANET_FANFARES/.test(audioSource) &&
    /Mars:/.test(audioSource) &&
    /Jupiter:/.test(audioSource) &&
    /Saturn:/.test(audioSource) &&
    /Uranus:/.test(audioSource) &&
    /Neptune:/.test(audioSource) &&
    /Pluto:/.test(audioSource) &&
    /"Deep Space":/.test(audioSource) &&
    /type: "triangle"/.test(audioSource) &&
    /freq: 523\.25, start: 0\.0/.test(audioSource) &&
    /export function fanfareDuration/.test(audioSource) &&
    /export function fanfareProfile/.test(audioSource) &&
    !/\[392, 523\.25, 659\.25, 783\.99, 1046\.5\]\.forEach/.test(audioSource),
);
assert("planet fanfare waits out a nearby correct-answer chime", /SUCCESS_HOLD_MS/.test(audioSource) && /fanfareDelaySec/.test(audioSource) && /successHoldUntil = Date\.now\(\) \+ SUCCESS_HOLD_MS/.test(audioSource));
assert("final-round planet arrival still plays the planet fanfare", /playFanfare\(milestone\.name\)/.test(appSource) && /await playAscent\(/.test(appSource) && /if \(state\.roundIndex >= 7\) \{\s*await finishGame\(\);/.test(appSource));
assert("fanfare playback never blocks gameplay and stays silent when muted", /export function playFanfare\(planet = "Mars"\) \{\s*if \(muted\) return;/.test(audioSource) && !/await playFanfare/.test(appSource) && /if \(muted\) return;/.test(audioSource));
assert(
  "Mars, Jupiter, and Saturn fanfares stay at most 1.0s",
  fanfareDuration("Mars") <= 1 && fanfareDuration("Jupiter") <= 1 && fanfareDuration("Saturn") <= 1,
  JSON.stringify({ mars: fanfareDuration("Mars"), jupiter: fanfareDuration("Jupiter"), saturn: fanfareDuration("Saturn") }),
);
assert(
  "later planet fanfares escalate in length without slowing early checkpoints",
  fanfareDuration("Uranus") >= 1 && fanfareDuration("Uranus") <= 2.5 &&
    fanfareDuration("Neptune") >= 1 && fanfareDuration("Neptune") <= 2.5 &&
    fanfareDuration("Pluto") >= 2 && fanfareDuration("Pluto") <= 3 &&
    fanfareDuration("Deep Space") >= 2 && fanfareDuration("Deep Space") <= 3 &&
    fanfareDuration("Deep Space") > fanfareDuration("Pluto") &&
    fanfareDuration("Saturn") > fanfareDuration("Mars"),
  JSON.stringify({
    uranus: fanfareDuration("Uranus"),
    neptune: fanfareDuration("Neptune"),
    pluto: fanfareDuration("Pluto"),
    deepSpace: fanfareDuration("Deep Space"),
  }),
);
const fanfareProfiles = PLANET_FANFARE_ORDER.map((planet) => fanfareProfile(planet));
assert(
  "every planet checkpoint maps to a distinct fanfare definition",
  fanfareProfiles.length === 7 &&
    new Set(fanfareProfiles.map((row) => row.signature)).size === 7 &&
    fanfareProfiles.every((row, index) => row.planet === PLANET_FANFARE_ORDER[index] && row.notes > 0),
  JSON.stringify(fanfareProfiles.map(({ signature, ...row }) => row)),
);
assert(
  "planet fanfare complexity is non-decreasing from Mars to Deep Space",
  fanfareProfiles.every((row, index) => {
    if (index === 0) return row.notes >= 2 && row.notes <= 3 && row.layers === 1;
    const prev = fanfareProfiles[index - 1];
    return row.notes >= prev.notes && row.layers >= prev.layers && row.root > prev.root && row.duration >= prev.duration;
  }) && fanfareProfiles.at(-1).notes > fanfareProfiles[0].notes && fanfareProfiles.at(-1).layers > fanfareProfiles[0].layers,
  JSON.stringify(fanfareProfiles.map(({ signature, ...row }) => row)),
);
assert("feedback screen no longer inserts a disappearing checkpoint banner", !/function showMilestone/.test(appSource) && !/id="milestone"/.test(htmlSource) && !/showMilestone\(/.test(appSource));
assert("temporary banners and toasts stay out of document flow", /\.toast \{[\s\S]*position:\s*fixed/.test(cssSource) && /\.listen-note \{[\s\S]*position:\s*absolute/.test(cssSource) && /\.ascent-milestone \{[\s\S]*position:\s*absolute/.test(cssSource) && !/id="milestone"/.test(htmlSource));
assert("Earth rank is Orbital Stargazer", flightRank(0).title === "Orbital Stargazer" && flightRank(29).title === "Orbital Stargazer");
assert("Mars rank is Mars Trailblazer", flightRank(30).title === "Mars Trailblazer" && flightRank(69).title === "Mars Trailblazer");
assert("Jupiter rank is Jupiter Voyager", flightRank(70).title === "Jupiter Voyager" && flightRank(119).title === "Jupiter Voyager");
assert("Saturn rank is Saturn Ring Hopper", flightRank(120).title === "Saturn Ring Hopper" && flightRank(179).title === "Saturn Ring Hopper");
assert("Uranus rank is Uranus Explorer", flightRank(180).title === "Uranus Explorer" && flightRank(249).title === "Uranus Explorer");
assert("Neptune rank is Neptune Navigator", flightRank(250).title === "Neptune Navigator" && flightRank(319).title === "Neptune Navigator");
assert("Pluto rank is Pluto Legend", flightRank(320).title === "Pluto Legend" && flightRank(359).title === "Pluto Legend" && planetReached(359) === "Pluto");
assert("Deep Space is the perfect 360 tier", planetReached(360) === "Deep Space" && flightRank(360).title === "Deep Space Legend" && approachingPlanet(320) === "Deep Space" && approachingPlanet(359) === "Deep Space");
assert("HUD approaches the next expanding checkpoint", approachingPlanet(0) === "Mars" && approachingPlanet(29) === "Mars" && approachingPlanet(30) === "Jupiter" && approachingPlanet(69) === "Jupiter" && approachingPlanet(70) === "Saturn" && approachingPlanet(120) === "Uranus" && approachingPlanet(180) === "Neptune" && approachingPlanet(250) === "Pluto" && approachingPlanet(319) === "Pluto");
assert("a small miss can still leave Pluto in reach", planetReached(280) === "Neptune" && planetReached(319) === "Neptune" && 320 - 40 === 280);

console.log("\n== Info modal, FTUE, voice, focus mode, and flight log ==");
assert("info button sits in the top bar", /id="info-btn"/.test(htmlSource) && /aria-label="How to play"/.test(htmlSource));
assert("mute control is an accessible 8-bit speaker icon", /id="mute-btn"/.test(htmlSource) && /aria-label="Mute sound"/.test(htmlSource) && /speaker-on/.test(htmlSource) && /speaker-off/.test(htmlSource) && /aria-label", muted \? "Unmute sound" : "Mute sound"/.test(appSource) && !/textContent = isMuted\(\) \? "Muted" : "Sound"/.test(appSource));
assert("header controls share one pixel height", /--header-btn-h:\s*30px/.test(cssSource) && /\.top-actions \.chip-btn \{[\s\S]*height:\s*var\(--header-btn-h\)/.test(cssSource) && /\.mute-btn/.test(cssSource));
assert("sound and help buttons are identical squares", /\.info-btn,\s*\.mute-btn \{[\s\S]*width:\s*var\(--header-btn-h\)/.test(cssSource) && /\.info-btn,\s*\.mute-btn \{[\s\S]*height:\s*var\(--header-btn-h\)/.test(cssSource) && /\.info-btn,\s*\.mute-btn \{[\s\S]*max-width:\s*var\(--header-btn-h\)/.test(cssSource));
assert("how-to modal lists the four numbered steps", /id="help-sheet"/.test(htmlSource) && /Pick a fuel wager \(10–80\)/.test(htmlSource) && /idle spinner shows remaining counts in colored squares/.test(htmlSource) && /Easy \(25s\) or Medium \(30s\) every day, plus Hard \(35s\) from Wednesday through Sunday/.test(htmlSource) && /Before &amp; After is a Hard category that appears once a week/.test(htmlSource) && /tap the mic to answer/.test(htmlSource) && /Reach Pluto \(320 pts\)/.test(htmlSource) && /perfect 360 for Deep Space/.test(htmlSource));
assert("how-to and tour show a one-line difficulty color key", /green = Easy/.test(htmlSource) && /gold = Medium/.test(htmlSource) && /coral = Hard/.test(htmlSource) && /diff-swatch easy/.test(htmlSource) && /green = Easy/.test(appSource) && /gold = Medium/.test(appSource) && /coral = Hard/.test(appSource) && /DIFFICULTY_KEY_MARKUP/.test(appSource));
assert("tour radar copy mentions remaining difficulty counts", /idle radar shows remaining counts in colored squares/.test(appSource));
assert("how-to and tour copy never place Before & After on Medium", !/Before & After[^\n]{0,80}Medium/.test(htmlSource + appSource) && !/medium or hard/.test(boardSource + htmlSource + appSource));
assert("how-to modal closes from Got it and the backdrop", /id="help-close"/.test(htmlSource) && /event\.target === els\.helpSheet/.test(appSource));
assert("replay tour button is present", /id="replay-tour"/.test(htmlSource) && /Replay Tour/.test(htmlSource));
assert("first-time tour uses the versioned storage key", /plutonium_ftue_seen_v1/.test(appSource) && /function maybeStartFtue/.test(appSource));
assert("tour covers category, wager, and radar", /Category Card/.test(appSource) && /Fuel Wager/.test(appSource) && /Radar Bar/.test(appSource) && /getBoundingClientRect/.test(appSource));
assert("tour launcher refuses every phase except the category wager screen", /function canStartFtue/.test(appSource) && /function startFtue\(\) \{\s*if \(!canStartFtue\(\)\) return;/.test(appSource) && /state\.phase !== "category"/.test(appSource));
assert("replay tour stays hidden unless the category wager screen is active", /function syncReplayTourButton/.test(appSource) && /replayTour\.hidden = !allowed/.test(appSource) && /id="replay-tour"[^>]*hidden/.test(htmlSource));
assert("FTUE overlay sits outside the centered app shell", /<\/div>\s*<div class="ftue hidden" id="ftue">/.test(htmlSource) && /els\.ftue\.getBoundingClientRect/.test(appSource));
assert("tour no longer targets a gameplay planet map", !/target: "#solar-svg"/.test(appSource) && !/title: "Planet Map"/.test(appSource) && /Step \$\{state\.ftueIndex \+ 1\} of 3/.test(appSource));
assert("tour mentions the finale planet journey replay", /full planet journey replay plays on the final summary screen/.test(appSource));
function withoutInternalFlightTokens(source) {
  return String(source)
    .replace(/flight-deck/gi, "")
    .replace(/flight-log/gi, "")
    .replace(/flight-portrait/gi, "")
    .replace(/\bflightRank\b/g, "")
    .replace(/\bflightStatus\b/g, "")
    .replace(/\bflightPortrait\b/g, "")
    .replace(/\bapplyFlightProgress\b/g, "")
    .replace(/\bplayFinaleFlight\b/g, "")
    .replace(/\bstopFinaleFlight\b/g, "")
    .replace(/\bFLIGHT_RANKS\b/g, "")
    .replace(/A flight needs 8 distinct categories/g, "")
    .replace(/Earhart completed the solo Atlantic flight in 1932\./g, "");
}
const questionCopy = QUESTIONS.map((question) =>
  [question.prompt, question.answer, question.funFact, ...(question.acceptedAliases || [])].join(" "),
).join("\n");
assert(
  "user-facing UI strings do not say flight",
  !/\bflights?\b/i.test(withoutInternalFlightTokens(htmlSource)) &&
    !/\bflights?\b/i.test(withoutInternalFlightTokens(appSource)) &&
    !/\bflights?\b/i.test(withoutInternalFlightTokens(boardSource)) &&
    !/\bflights?\b/i.test(withoutInternalFlightTokens(planetsSource)) &&
    !/\bflights?\b/i.test(withoutInternalFlightTokens(launchpadSource)) &&
    !/\bflights?\b/i.test(withoutInternalFlightTokens(shareCardSource)) &&
    !/\bflights?\b/i.test(withoutInternalFlightTokens(questionCopy)),
);
assert("final card uses journey wording", /Practice another journey/.test(appSource) && /Share Journey Log/.test(appSource) && /Share Card/.test(appSource) && /JOURNEY LOG/.test(appSource) && /Today's journey/.test(htmlSource) && /Practice journeys/.test(htmlSource) && /NEXT JOURNEY IN/.test(appSource) && /NEXT JOURNEY IN/.test(streakSource));
assert("share card is a 9:16 1080x1920 PNG with the site footer", SHARE_CARD_WIDTH === 1080 && SHARE_CARD_HEIGHT === 1920 && SHARE_CARD_WIDTH / SHARE_CARD_HEIGHT === 9 / 16 && SHARE_CARD_FILENAME === "plutonium-journey.png" && SHARE_CARD_FOOTER === "plutonium.day");
assert(
  "share card footer displays plutonium.day cleanly",
  SHARE_CARD_FOOTER === "plutonium.day" && /export const SHARE_CARD_FOOTER = "plutonium\.day"/.test(shareCardSource) && !/jloi8\.github\.io\/plutonium/.test(shareCardSource),
);
const ogImage = pngInfo(join(root, "og-image.png"));
assert(
  "Plutonium page has canonical, Open Graph, and Twitter Card metadata for plutonium.day",
  /<link rel="canonical" href="https:\/\/plutonium\.day\/" \/>/.test(htmlSource) &&
    /<meta name="description" content="Daily space-themed wagering trivia\. Wager your fuel across 8 rounds and make it to Pluto\." \/>/.test(htmlSource) &&
    /<meta property="og:type" content="website" \/>/.test(htmlSource) &&
    /<meta property="og:site_name" content="Plutonium" \/>/.test(htmlSource) &&
    /<meta property="og:url" content="https:\/\/plutonium\.day\/" \/>/.test(htmlSource) &&
    /<meta property="og:title" content="Plutonium — Make it to Pluto" \/>/.test(htmlSource) &&
    /<meta property="og:description" content="Daily space-themed wagering trivia\. Wager your fuel across 8 rounds and make it to Pluto\." \/>/.test(htmlSource) &&
    /<meta property="og:image" content="https:\/\/plutonium\.day\/og-image\.png" \/>/.test(htmlSource) &&
    /<meta property="og:image:width" content="1200" \/>/.test(htmlSource) &&
    /<meta property="og:image:height" content="630" \/>/.test(htmlSource) &&
    /<meta name="twitter:card" content="summary_large_image" \/>/.test(htmlSource) &&
    /<meta name="twitter:title" content="Plutonium — Make it to Pluto" \/>/.test(htmlSource) &&
    /<meta name="twitter:description" content="Daily space-themed wagering trivia\. Wager your fuel across 8 rounds and make it to Pluto\." \/>/.test(htmlSource) &&
    /<meta name="twitter:image" content="https:\/\/plutonium\.day\/og-image\.png" \/>/.test(htmlSource),
);
assert(
  "plutonium/og-image.png exists and is a valid 1200x630 PNG",
  ogImage.exists && ogImage.png && ogImage.width === 1200 && ogImage.height === 630 && ogImage.bytes > 1000,
  JSON.stringify(ogImage),
);
assert(
  "Plutonium user-facing sources no longer point at the GitHub Pages path",
  !/jloi8\.github\.io\/plutonium/.test(htmlSource + shareSource + shareCardSource + appSource),
);
assert("share card renderer draws the starfield, path, wager bars, and footer", /SHARE_CARD_WIDTH = 1080/.test(shareCardSource) && /SHARE_CARD_HEIGHT = 1920/.test(shareCardSource) && /PLUTONIUM/.test(shareCardSource) && /JOURNEY PATH/.test(shareCardSource) && /WAGER LOG/.test(shareCardSource) && /SHARE_CARD_FOOTER/.test(shareCardSource) && /Deep Space/.test(shareCardSource) && /navigator\.canShare\?\.\(\{ files: \[file\] \}\)/.test(shareCardSource) && /plutonium-journey\.png/.test(shareCardSource));
assert("share card path climbs from Earth at the bottom to Deep Space at the top", /const bottom = 1138/.test(shareCardSource) && /bottom - index \* gap/.test(shareCardSource) && /y - gap/.test(shareCardSource));
assert("share card omits the Daily puzzle-number header line", !/Daily #/.test(shareCardSource) && !/runLabel/.test(shareCardSource) && !/Daily \$\{shareNumber/.test(appSource));
assert("share card rocket uses the same pink-nose 8-bit sprite", /ROCKET_ROWS/.test(shareCardSource) && /ROCKET_PALETTE/.test(shareCardSource) && /from "\.\/launchpad\.js/.test(shareCardSource));
assert("Journey Log offers Share Card beside the text share", /id="share-card-btn"/.test(appSource) && /shareJourneyCard/.test(appSource) && /share-actions/.test(cssSource));
assert("tour can be skipped or finished", /ftue-skip/.test(htmlSource) && /ftue-next/.test(htmlSource) && /function endFtue/.test(appSource));
assert("voice input uses the browser speech recognizer", /SpeechRecognition \|\| window\.webkitSpeechRecognition/.test(appSource) && /interimResults = true/.test(appSource) && /continuous = false/.test(appSource) && /lang = "en-US"/.test(appSource));
assert("unsupported voice falls back cleanly", /Voice input unavailable on this browser/.test(appSource) && /btn\.disabled = true/.test(appSource));
assert("question screen includes a microphone button", /id="mic-btn"/.test(appSource) && /Listening\.\.\./.test(appSource));
assert("focus mode hides cockpit chrome during a question", /body\[data-phase="question"\] \.topbar/.test(cssSource) && /body\[data-phase="question"\] \.stage-status/.test(cssSource) && /body\[data-phase="question"\] \.radar/.test(cssSource) && /body\[data-phase="question"\] \.fuel-tray/.test(cssSource));
assert("question card omits the old signal-dot difficulty badge", !/signalDot\(round\.difficulty/.test(appSource) && /focus-timer/.test(appSource));
assert("focus question card renders a compact difficulty and wager badge", /id="focus-wager"/.test(appSource) && /class="focus-wager \$\{escapeHtml\(difficultyKey\)\}"/.test(appSource) && /PTS<\/span>/.test(appSource) && /focus-head/.test(appSource) && /\.focus-wager\.easy/.test(cssSource) && /\.focus-wager\.medium/.test(cssSource) && /\.focus-wager\.hard/.test(cssSource));
assert("focus wager badge uses Plutonium easy medium and hard colors", /\.focus-wager\.easy \{ background: var\(--mint\); \}/.test(cssSource) && /\.focus-wager\.medium \{ background: var\(--gold\); \}/.test(cssSource) && /\.focus-wager\.hard \{ background: var\(--crimson\); \}/.test(cssSource));
assert("finale hides the run score and approaching HUD", /body\[data-phase="results"\] \.stage-status/.test(cssSource) && /body\[data-phase="results"\] \.radar/.test(cssSource) && /body\[data-phase="results"\] \.fuel-tray/.test(cssSource));
assert("Journey Log card spaces sections across the viewport", /\.flight-log \{[\s\S]*display:\s*flex/.test(cssSource) && /\.flight-log \{[\s\S]*flex-direction:\s*column/.test(cssSource) && /\.flight-log \{[\s\S]*justify-content:\s*space-between/.test(cssSource) && /body\[data-phase="results"\] #app \{[\s\S]*height:\s*var\(--vv-height/.test(cssSource) && /clamp\(/.test(cssSource));
assert("flight log shows a portrait, rank, and journey strip", /flightPortrait/.test(appSource) && /rank-title/.test(appSource) && /class="journey"/.test(appSource) && /Orbital Stargazer/.test(boardSource));
assert("Journey Log squares show wager numbers with green hits and coral misses", /row\.correct \? "hit" : "miss"/.test(appSource) && /\$\{wager\}<\/i>/.test(appSource) && /\.leg\.hit \{ background: #52e396/.test(cssSource) && /\.leg\.miss \{ background: #ff6b5a/.test(cssSource) && !/\.leg\.hit\.easy/.test(cssSource) && !/\.leg\.hit\.medium/.test(cssSource) && !/\.leg\.hit\.hard/.test(cssSource) && !/\.leg\.hit::after/.test(cssSource));
assert("Journey Log answer review stores prompts and stays out of shares", /prompt: round\.question\.prompt/.test(appSource) && /answerReviewMarkup/.test(appSource) && /YOUR ANSWERS/.test(appSource) && /Your answers ↓/.test(appSource) && /Skipped/.test(appSource) && /No answer/.test(appSource) && /\.review-row\.hit \{ border-color: #52e396/.test(cssSource) && /\.review-row\.miss \{ border-color: #ff6b5a/.test(cssSource) && /body\[data-phase="results"\] \.stage-body \{[\s\S]*overflow-y:\s*auto/.test(cssSource) && !/prompt/.test(shareSource) && !/answer-review/.test(shareSource) && !/answer-review/.test(shareCardSource));
assert("finale rank title sits without the blue kicker eyebrow", !/rank-kicker/.test(appSource) && !/rank-kicker/.test(cssSource) && !/Red dust trail/.test(appSource));
assert("finale portrait pulls the astronaut and planet closer", /viewBox="0 0 148 80"/.test(planetsSource) && /transform="translate\(28 26\)"/.test(planetsSource) && /class="portrait-astro"/.test(planetsSource) && /planetArt\(planet, 96, 42, true\)/.test(planetsSource));
assert("finale astronaut floats around the planet", /@keyframes portrait-float/.test(cssSource) && /\.portrait-astro[\s\S]*animation:\s*portrait-float/.test(cssSource) && /translate\(4px, -5px\) rotate\(4deg\)/.test(cssSource));
assert("reduced motion freezes the finale astronaut float", /prefers-reduced-motion:\s*reduce[\s\S]*\.portrait-astro/.test(cssSource));

console.log("\n== Gameplay ascent and finale flight ==");
assert("ascent overlay markup is present", /id="ascent"/.test(htmlSource) && /id="ascent-sky"/.test(htmlSource) && /id="ascent-details"/.test(htmlSource) && /id="ascent-rocket"/.test(htmlSource) && /id="ascent-delta"/.test(htmlSource) && /id="ascent-progress-fill"/.test(htmlSource) && /id="ascent-planet"/.test(htmlSource) && /0 \/ 30 TO MARS/.test(htmlSource));
assert("ascent sky is a smooth progressive gradient without hard bands", /linear-gradient\(180deg, var\(--ascent-top\) 0%, var\(--ascent-mid\) 52%, var\(--ascent-bot\) 100%\)/.test(cssSource) && !/\.ascent \{[\s\S]*#312682 0 33%/.test(cssSource) && !/radial-gradient\(#fff8e7 1px/.test(cssSource));
assert("ascent starfield is organic mixed-size pixel stars", /ascentStarfieldMarkup/.test(ascentSkySource) && /size = sizeRoll < 0\.62 \? 1 : sizeRoll < 0\.9 \? 2 : 4/.test(ascentSkySource) && /ascent-sparkle/.test(ascentSkySource) && /ascent-stars/.test(cssSource));
assert("ascent space details appear farther from Earth", /ascentDetailsMarkup/.test(ascentSkySource) && /pixel-ufo/.test(ascentSkySource) && /pixel-alien/.test(ascentSkySource) && /pixel-comet/.test(ascentSkySource) && /shown >= 30/.test(ascentSkySource) && /shown >= 250/.test(ascentSkySource));
assert(
  "ascent backdrop grows darker from Earth to Pluto",
  spacePalette(0).luminance > spacePalette(70).luminance &&
    spacePalette(70).luminance > spacePalette(180).luminance &&
    spacePalette(180).luminance > spacePalette(320).luminance &&
    spacePalette(320).luminance > spacePalette(360).luminance &&
    spaceBand(0) === "early" &&
    spaceBand(70) === "mid" &&
    spaceBand(250) === "deep",
  JSON.stringify({ earth: spacePalette(0).luminance, jupiter: spacePalette(70).luminance, uranus: spacePalette(180).luminance, pluto: spacePalette(320).luminance, deep: spacePalette(360).luminance }),
);
assert("final question shows the same answer reveal before the Journey Log", /lastRound \? "CONTINUE" : "NEXT SECTOR"/.test(appSource) && /if \(state\.roundIndex >= 7\) \{\s*await finishGame\(\);/.test(appSource) && /await renderFeedback\(/.test(appSource) && !/if \(state\.roundIndex >= 7\) \{\s*await fadeOutQuestionCard\(\);\s*stopAscent\(\);/.test(appSource));
assert("answered last rounds persist as feedback instead of jumping to results", /if \(state\.results\.length > state\.roundIndex\) return "feedback";/.test(appSource) && !/state\.results\.length >= 8 \|\| state\.phase === "results"/.test(appSource));
assert("refresh on the last reveal restores feedback unless the Journey Log already finished", /if \(phase === "results"\) \{\s*await finishGame\(\);/.test(appSource) && /answeredCurrent \|\| \(\(phase === "feedback" \|\| phase === "ascent"\) && state\.results\.length\)/.test(appSource));
assert("ascent rocket is a conical nose-up sprite with pixel flame", /export function ascentRocketMarkup/.test(launchpadSource) && /ascent-plume/.test(launchpadSource) && /KRRRRRRK/.test(launchpadSource));
assert("correct answers play the vertical space-ascent", /async function playAscent/.test(appSource) && /await playAscent\(/.test(appSource) && /graded\.correct/.test(appSource));
assert("ascent climb scales gently with the wager", /function ascentClimbMs/.test(appSource) && /900 \+ t \* 300/.test(appSource));
assert("ascent holds on progress before the result card", /function ascentHoldMs/.test(appSource) && /milestone \? 900 : 650/.test(appSource) && /setAscentBeat\("hold"\)/.test(appSource));
assert("ascent choreography lasts about 2.2 to 2.7 seconds", /function ascentDurationMs/.test(appSource) && /200 \+ ascentClimbMs\(wager\) \+ ascentHoldMs\(milestone\) \+ 350/.test(appSource));
assert("checkpoint Continue button markup is present", /id="ascent-continue"/.test(htmlSource) && />CONTINUE</.test(htmlSource));
assert("checkpoint ascent waits for Continue instead of auto-advancing", /waitForAscentContinue/.test(appSource) && /if \(milestone\) \{\s*const outcome = await waitForAscentContinue\(\)/.test(appSource) && /setAscentBeat\("checkpoint"\)/.test(appSource));
assert("Continue accepts tap, Enter, and Space with a double-tap guard", /event\.key !== "Enter" && event\.key !== " "/.test(appSource) && /if \(locked \|\| state\.ascentAborted\) return/.test(appSource) && /hardwareClick\(\)/.test(appSource));
assert("non-checkpoint ascent still auto-advances after the hold", /if \(milestone\) \{\s*const outcome = await waitForAscentContinue\(\)/.test(appSource) && /ascentHoldMs\(milestone\)/.test(appSource));
assert("stopAscent cancels a pending Continue wait", /function stopAscent[\s\S]*cancelAscentContinue\("cancelled"\)/.test(appSource) && /function goHome[\s\S]*stopAscent\(\)/.test(appSource));
assert("reduced motion still presents a checkpoint Continue", /if \(prefersReducedMotion\(\)\) \{\s*if \(!milestone\)/.test(appSource) && /waitForAscentContinue\(\)/.test(appSource));
assert("question card fades out before the ascent stage", /async function fadeOutQuestionCard/.test(appSource) && /wait\(200\)/.test(appSource) && /focus-exit/.test(cssSource));
assert("ascent starfield and rocket travel upward with the wager", /ascentSky\.style\.transform/.test(appSource) && /ascentRocket\.style\.transform/.test(appSource) && /skyShift/.test(appSource) && /rocketLift/.test(appSource));
assert("ascent HUD shows counting score and next-planet progress", /→/.test(appSource) && /TO \$\{next\.name\.toUpperCase\(\)\}/.test(appSource) && /ascent-progress-label/.test(htmlSource));
assert("ascent planets stay tastefully small", /export function ascentPlanetMarkup/.test(planetsSource) && /Saturn" \? 58 : 52/.test(planetsSource) && /max-width:\s*58px/.test(cssSource));
assert("ascent crossfades into the result card", /ascent-crossfade/.test(appSource) && /classList\.add\("leaving"\)/.test(appSource) && /wait\(350\)/.test(appSource) && /\.ascent\.leaving/.test(cssSource));
assert("confetti waits until the result transition settles", /await wait\(350\)[\s\S]*stopAscent\(\)[\s\S]*burstConfetti\(\)/.test(appSource));
assert("misses play the intermediate drift with +0 and Landed among the stars", /async function playMissDrift/.test(appSource) && /showAscentMiss\(\)/.test(appSource) && /setAscentBeat\("miss"\)/.test(appSource) && /function missHoldMs/.test(appSource) && /1650/.test(appSource));
assert("miss intermediate holds briefly before the result crossfade", /playMissDrift\(\{ from: before \}\)/.test(appSource) && /wait\(350\)/.test(appSource));
assert("reduced motion skips the ascent travel on non-checkpoint hits", /async function playAscent[\s\S]*prefersReducedMotion\(\)/.test(appSource) && /if \(!milestone\) \{\s*state\.displayScore = to;/.test(appSource));
assert("planet milestone can pop during the ascent hold", /showAscentMilestone/.test(appSource) && /showAscentPlanet/.test(appSource) && /ascent-milestone/.test(htmlSource) && /REACHED \$\{/.test(appSource));
assert("finale flight uses ease-out rocket travel and a score ticker", /function playFinaleFlight/.test(appSource) && /function easeOutCubic/.test(appSource) && /function finaleDurationMs/.test(appSource) && /finale-score/.test(appSource) && /1100 \+ Math\.min\(1, value \/ 360\) \* 700/.test(appSource));
assert("zero-score finale stays on Earth without a flight loop", /if \(target <= 0 \|\| prefersReducedMotion\(\)\)/.test(appSource));
assert("reduced motion jumps the finale rocket to the final score", /prefersReducedMotion\(\)/.test(appSource) && /playFinaleFlight\(state\.score\)/.test(appSource));

console.log("\n== Compact mobile layout guards ==");
assert("stacked sections refuse to shrink", /\.radar \{[\s\S]*flex-shrink:\s*0/.test(cssSource) && /\.stage \{[\s\S]*flex-shrink:\s*0/.test(cssSource) && /\.fuel-tray \{[\s\S]*flex-shrink:\s*0/.test(cssSource));
assert("gameplay markup omits the solar-system planet map", !/id="solar-svg"/.test(htmlSource) && !/class="hud-well"/.test(htmlSource));
assert("gameplay markup drops the separate bordered telemetry HUD", !/class="telemetry"/.test(htmlSource) && !/class="flight-deck"/.test(htmlSource) && !/id="flight-deck"/.test(htmlSource));
assert("remaining difficulty counters live inside the idle spinner", /radar-split/.test(iconsSource) && /function remainingCounts/.test(appSource) && /remainingAfter\(state\.board, state\.spunCount\)/.test(appSource) && !/id="counts"/.test(htmlSource) && !/class="hazards"/.test(htmlSource));
assert("stage card owns the category, spinner, and wager buttons", /id="stage"[\s\S]*id="stage-body"[\s\S]*id="radar"[\s\S]*id="chip-tray"/.test(htmlSource) && /id="reel-window"/.test(htmlSource));
assert("run progress keeps a borderless live status line", /id="run-progress"[\s\S]*id="stage-status"[\s\S]*id="round-label"[\s\S]*id="score-label"[\s\S]*id="planet-label"/.test(htmlSource) && /\.stage-status \{[\s\S]*border:\s*0/.test(cssSource) && /\.stage-status \{[\s\S]*background:\s*transparent/.test(cssSource) && /0 \/ 360/.test(htmlSource));
assert("idle spinner remaining split stays on one unwrapped row", /\.radar-split \{[\s\S]*flex-wrap:\s*nowrap/.test(cssSource) && /\.radar-split \{[\s\S]*white-space:\s*nowrap/.test(cssSource));
assert("category restore keeps the reel idle instead of locking the current difficulty", /state\.lockedDifficulty = null;\s*renderCategory\(\);/.test(appSource) && /persistablePhase\(\) === "category" \? null/.test(appSource));
assert("live HUD ids still update round score and next planet", /roundLabel\.textContent = `RUN \$\{Math\.min\(state\.roundIndex \+ 1, 8\)\}\/8`/.test(appSource) && /scoreLabel\.textContent = shown > 360 \? String\(shown\) : `\$\{shown\} \/ 360`/.test(appSource) && /planetLabel\.textContent = flightStatus\(\)/.test(appSource) && /function setStageHtml/.test(appSource) && /stageBody/.test(appSource));
assert("mobile layout still pins to dynamic viewport height", /--vvh:\s*100dvh/.test(cssSource) && /height:\s*var\(--vv-height, var\(--vvh\)\)/.test(cssSource));
assert("finale flight log injects the solar-system planet map", /id="solar-svg"/.test(appSource) && /finale-map/.test(appSource) && /viewBox="0 0 360 128"/.test(appSource));
assert("planet svg uses a compact full-width viewBox", /viewBox="0 0 360 128"/.test(appSource) && /aspect-ratio:\s*360 \/ 128/.test(cssSource) && /height="128"/.test(planetsSource));
const stageRule = cssSource.match(/\.stage \{[^}]*\}/)?.[0] || "";
assert("question card is not a clipped inner scroller", /overflow:\s*visible/.test(stageRule) && !/overflow:\s*auto/.test(stageRule), stageRule);
assert("short viewports can use normal document scrolling", /overflow-y:\s*auto/.test(cssSource) && /min-height:\s*var\(--vvh\)/.test(cssSource));
assert(
  "in-round stage card grows to fill the mobile viewport",
  /body\[data-phase="category"\] \.stage,[\s\S]*body\[data-phase="spinning"\] \.stage,[\s\S]*body\[data-phase="feedback"\] \.stage \{[\s\S]*flex:\s*1 1 auto/.test(cssSource)
    && !/body\[data-phase="category"\] \.stage,\s*body\[data-phase="spinning"\] \.stage \{\s*flex:\s*0 0 auto/.test(cssSource),
);
assert(
  "wager, spinning, and feedback keep category then spinner then tray order",
  /id="stage-body"[\s\S]*id="radar"[\s\S]*id="chip-tray"/.test(htmlSource)
    && !/body\[data-phase="feedback"\] \.radar \{[^}]*order:\s*1/.test(cssSource)
    && !/body\[data-phase="feedback"\] \.stage-body \{[^}]*order:\s*2/.test(cssSource),
);
assert(
  "in-round main zone flexes above the spinner and wager tray",
  /body\[data-phase="category"\] \.stage-body,[\s\S]*body\[data-phase="spinning"\] \.stage-body,[\s\S]*body\[data-phase="feedback"\] \.stage-body \{[\s\S]*flex:\s*1 1 auto[\s\S]*justify-content:\s*center/.test(cssSource),
);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function fuzzyTypo(question) {
  if (!question?.answer) return "";
  const chars = [...question.answer];
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    if (!/[a-z]/i.test(chars[i])) continue;
    const next = chars[i].toLowerCase() === "a" ? "e" : "a";
    const guess = `${chars.slice(0, i).join("")}${next}${chars.slice(i + 1).join("")}`;
    const matched = matchAnswer(guess, question);
    if (matched.correct && matched.fuzzy) return guess;
  }
  return "";
}

function chromePath() {
  return [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/local/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((path) => path && existsSync(path));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createListenerBus(extra = {}) {
  const listeners = [];
  return {
    ...extra,
    addEventListener(type, fn) {
      listeners.push({ type, fn });
    },
    removeEventListener(type, fn) {
      const index = listeners.findIndex((row) => row.type === type && row.fn === fn);
      if (index >= 0) listeners.splice(index, 1);
    },
    dispatch(type, event = {}) {
      const payload = { type, persisted: false, ...event };
      for (const row of listeners) {
        if (row.type === type) row.fn(payload);
      }
    },
    listenerCount(type) {
      return listeners.filter((row) => row.type === type).length;
    },
  };
}

function createMemoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

async function runIosAudioReturnSimulation() {
  console.log("\n== iOS audio leave-and-return simulation ==");

  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    Audio: globalThis.Audio,
    AudioContext: globalThis.AudioContext,
    webkitAudioContext: globalThis.webkitAudioContext,
  };

  const sim = {
    contexts: [],
    htmlPlays: 0,
    htmlPlayFailures: 0,
    failNextHtmlPlay: false,
    zombieResumeAfterInterrupt: true,
  };

  class SimAudioContext {
    constructor() {
      sim.contexts.push(this);
      this.state = "suspended";
      this.destination = {};
      this.sampleRate = 22050;
      this.onstatechange = null;
      this._time = 0;
      this._runningSince = 0;
      this._frozen = false;
      this._wasInterrupted = false;
      this.nodeStarts = 0;
    }

    get currentTime() {
      if (this._frozen || this.state !== "running") return this._time;
      return this._time + (Date.now() - this._runningSince) / 1000;
    }

    set currentTime(value) {
      this._time = Number(value) || 0;
      this._runningSince = Date.now();
    }

    _setState(next) {
      if (this.state === "running" && next !== "running") this._time = this.currentTime;
      this.state = next;
      if (next === "running") this._runningSince = Date.now();
      this.onstatechange?.();
    }

    resume() {
      if (this.state === "closed") return Promise.reject(new Error("closed"));
      if (sim.zombieResumeAfterInterrupt && this._wasInterrupted) {
        this._frozen = true;
        this._setState("running");
        return Promise.resolve();
      }
      this._frozen = false;
      this._setState("running");
      return Promise.resolve();
    }

    close() {
      this._frozen = true;
      this._setState("closed");
      return Promise.resolve();
    }

    interrupt() {
      this._time = this.currentTime;
      this._wasInterrupted = true;
      this._frozen = true;
      this._setState("interrupted");
    }

    suspendForHide() {
      this._time = this.currentTime;
      this._wasInterrupted = true;
      this._frozen = true;
      this._setState("suspended");
    }

    freezeClockWhileRunning() {
      this._time = this.currentTime;
      this._wasInterrupted = true;
      this._frozen = true;
      if (this.state !== "running") this._setState("running");
    }

    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
          setTargetAtTime() {},
        },
        connect() {},
      };
    }

    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect() {},
      };
    }

    createBuffer(_channels, length) {
      return {
        getChannelData() {
          return new Float32Array(length);
        },
      };
    }

    createBufferSource() {
      const context = this;
      return {
        buffer: null,
        connect() {},
        start() {
          context.nodeStarts += 1;
        },
        stop() {},
      };
    }

    createOscillator() {
      const context = this;
      return {
        type: "sine",
        frequency: {
          value: 0,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        start() {
          context.nodeStarts += 1;
        },
        stop() {},
      };
    }

    createBiquadFilter() {
      return {
        type: "lowpass",
        frequency: {
          value: 0,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
  }

  class SimAudio {
    constructor(url) {
      this.src = url;
      this.volume = 1;
      this.preload = "auto";
      this.playsInline = false;
      this.currentTime = 0;
    }

    setAttribute() {}

    pause() {}

    play() {
      if (sim.failNextHtmlPlay) {
        sim.failNextHtmlPlay = false;
        sim.htmlPlayFailures += 1;
        return Promise.reject(new Error("NotAllowedError"));
      }
      sim.htmlPlays += 1;
      return Promise.resolve();
    }
  }

  const installEnv = (storageSeed = {}) => {
    sim.contexts = [];
    sim.htmlPlays = 0;
    sim.htmlPlayFailures = 0;
    sim.failNextHtmlPlay = false;
    const windowBus = createListenerBus();
    const documentBus = createListenerBus({
      hidden: false,
      visibilityState: "visible",
    });
    globalThis.window = windowBus;
    globalThis.document = documentBus;
    globalThis.localStorage = createMemoryStorage(storageSeed);
    globalThis.Audio = SimAudio;
    globalThis.AudioContext = SimAudioContext;
    globalThis.webkitAudioContext = SimAudioContext;
    windowBus.AudioContext = SimAudioContext;
    windowBus.webkitAudioContext = SimAudioContext;
    try {
      navigator.audioSession = { type: "auto" };
    } catch {
      Object.defineProperty(navigator, "audioSession", {
        configurable: true,
        writable: true,
        value: { type: "auto" },
      });
    }
    return { windowBus, documentBus };
  };

  const loadAudio = async (storageSeed = {}) => {
    const env = installEnv(storageSeed);
    const href = `${pathToFileURL(join(root, "js/audio.js")).href}?sim=${Date.now()}-${Math.random()}`;
    const audio = await import(href);
    audio.initAudio();
    return { audio, ...env };
  };

  const latestContext = () => sim.contexts[sim.contexts.length - 1] || null;

  const gesture = (windowBus, type = "pointerdown") => {
    windowBus.dispatch(type);
  };

  const leavePage = (documentBus, windowBus, mode = "interrupted") => {
    documentBus.hidden = true;
    documentBus.visibilityState = "hidden";
    documentBus.dispatch("visibilitychange");
    windowBus.dispatch("pagehide");
    windowBus.dispatch("blur");
    const ac = latestContext();
    if (!ac) return;
    if (mode === "suspended") ac.suspendForHide();
    else if (mode === "zombie") ac.freezeClockWhileRunning();
    else ac.interrupt();
  };

  const returnToPage = (documentBus, windowBus, persisted = true) => {
    documentBus.hidden = false;
    documentBus.visibilityState = "visible";
    documentBus.dispatch("visibilitychange");
    windowBus.dispatch("pageshow", { persisted });
    windowBus.dispatch("focus");
  };

  try {
    {
      const { audio } = await loadAudio();
      assert("sound is enabled by default when no mute preference is stored", audio.isMuted() === false);
      assert("default debug state keeps sound on", audio.audioDebugState().muted === false);
    }

    {
      const { audio } = await loadAudio({ "plutonium-muted": "0" });
      assert("stored sound-on preference keeps audio enabled", audio.isMuted() === false);
    }

    {
      const { audio, windowBus } = await loadAudio();
      gesture(windowBus);
      const before = latestContext()?.nodeStarts || 0;
      audio.playClick();
      const after = latestContext()?.nodeStarts || 0;
      assert("first gesture unlocks audio and a click plays", after > before && latestContext()?.state === "running", JSON.stringify(audio.audioDebugState()));
    }

    {
      const { audio, windowBus } = await loadAudio();
      gesture(windowBus);
      const beforeSuccess = latestContext()?.nodeStarts || 0;
      audio.playSuccess();
      const afterSuccess = latestContext()?.nodeStarts || 0;
      audio.playFanfare("Mars");
      const afterMars = latestContext()?.nodeStarts || 0;
      audio.playFanfare("Pluto");
      const afterFanfare = latestContext()?.nodeStarts || 0;
      assert("correct-answer chime starts a short square-wave phrase", afterSuccess - beforeSuccess >= 4, JSON.stringify({ beforeSuccess, afterSuccess }));
      assert("Mars fanfare starts a short square-wave blip", afterMars - afterSuccess >= 3 && afterMars - afterSuccess <= 4, JSON.stringify({ afterSuccess, afterMars }));
      assert("planet fanfare starts a longer layered chiptune phrase", afterFanfare - afterMars > afterMars - afterSuccess && afterFanfare - afterMars >= 12, JSON.stringify({ afterMars, afterFanfare }));
      audio.setMuted(true);
      const mutedStarts = latestContext()?.nodeStarts || 0;
      const htmlBefore = sim.htmlPlays;
      audio.playFanfare();
      audio.playSuccess();
      assert(
        "mute still silences both the correct-answer chime and planet fanfare",
        (latestContext()?.nodeStarts || 0) === mutedStarts && sim.htmlPlays === htmlBefore && audio.isMuted() === true,
      );
    }

    {
      const { audio, windowBus, documentBus } = await loadAudio();
      gesture(windowBus);
      audio.playClick();
      const firstContext = latestContext();
      await sleep(30);
      leavePage(documentBus, windowBus, "interrupted");
      assert("leaving the page marks recovery without muting sound", audio.isMuted() === false && audio.audioDebugState().needsRecovery === true);
      returnToPage(documentBus, windowBus, true);
      assert("returning from BFCache keeps sound enabled by default", audio.isMuted() === false);
      const htmlBefore = sim.htmlPlays;
      audio.playClick();
      assert(
        "a click immediately after return can still play through the WAV fallback",
        sim.htmlPlays > htmlBefore || (latestContext()?.nodeStarts || 0) > 0,
        JSON.stringify({ htmlPlays: sim.htmlPlays, debug: audio.audioDebugState() }),
      );
      gesture(windowBus, "touchstart");
      const recovered = latestContext();
      assert(
        "a later tap recreates an interrupted AudioContext",
        recovered && recovered !== firstContext && recovered.state === "running",
        JSON.stringify({ created: sim.contexts.length, debug: audio.audioDebugState() }),
      );
      const startsBefore = recovered.nodeStarts;
      audio.playClick();
      assert("sound plays again after interrupted leave-and-return", recovered.nodeStarts > startsBefore && audio.isMuted() === false);
    }

    {
      const { audio, windowBus, documentBus } = await loadAudio();
      gesture(windowBus);
      audio.playClick();
      await sleep(30);
      leavePage(documentBus, windowBus, "suspended");
      returnToPage(documentBus, windowBus, true);
      gesture(windowBus, "pointerdown");
      const recovered = latestContext();
      const startsBefore = recovered?.nodeStarts || 0;
      audio.playClick();
      assert(
        "suspended AudioContext recovers on the next gesture and plays",
        recovered?.state === "running" && recovered.nodeStarts > startsBefore && audio.isMuted() === false,
        JSON.stringify(audio.audioDebugState()),
      );
    }

    {
      const { audio, windowBus, documentBus } = await loadAudio();
      gesture(windowBus);
      audio.playClick();
      const firstContext = latestContext();
      await sleep(30);
      leavePage(documentBus, windowBus, "zombie");
      returnToPage(documentBus, windowBus, true);
      await sleep(30);
      gesture(windowBus, "touchend");
      const recovered = latestContext();
      assert(
        "zombie running context with stuck currentTime is replaced after return",
        recovered && recovered !== firstContext && recovered.state === "running" && audio.audioDebugState().needsRecovery === false,
        JSON.stringify({ created: sim.contexts.length, debug: audio.audioDebugState(), frozen: firstContext?._frozen }),
      );
      const startsBefore = recovered.nodeStarts;
      audio.playClick();
      assert("sound plays after replacing a zombie AudioContext", recovered.nodeStarts > startsBefore);
    }

    {
      const { audio, windowBus, documentBus } = await loadAudio();
      gesture(windowBus);
      audio.playClick();
      for (let cycle = 1; cycle <= 3; cycle += 1) {
        await sleep(30);
        leavePage(documentBus, windowBus, cycle === 2 ? "suspended" : "interrupted");
        returnToPage(documentBus, windowBus, true);
        gesture(windowBus, cycle === 3 ? "click" : "pointerdown");
        const recovered = latestContext();
        const startsBefore = recovered?.nodeStarts || 0;
        audio.playClick();
        assert(
          `leave-and-return cycle ${cycle} restores playback`,
          recovered?.state === "running" && recovered.nodeStarts > startsBefore && audio.isMuted() === false,
          JSON.stringify(audio.audioDebugState()),
        );
      }
      assert("repeated leave-and-return keeps persistent gesture listeners", windowBus.listenerCount("pointerdown") >= 1 && windowBus.listenerCount("touchstart") >= 1);
    }

    {
      const { audio, windowBus, documentBus } = await loadAudio();
      gesture(windowBus);
      audio.setMuted(true);
      assert("explicit mute turns sound off", audio.isMuted() === true);
      await sleep(30);
      leavePage(documentBus, windowBus, "interrupted");
      returnToPage(documentBus, windowBus, true);
      gesture(windowBus);
      const startsBefore = latestContext()?.nodeStarts || 0;
      const htmlBefore = sim.htmlPlays;
      audio.playClick();
      assert(
        "explicitly turning sound off stays off after returning to the page",
        audio.isMuted() === true && (latestContext()?.nodeStarts || 0) === startsBefore && sim.htmlPlays === htmlBefore,
        JSON.stringify(audio.audioDebugState()),
      );
    }

    {
      const { audio, windowBus, documentBus } = await loadAudio();
      gesture(windowBus);
      latestContext()?.interrupt();
      assert("interrupted statechange marks recovery while sound stays on", audio.audioDebugState().needsRecovery === true && audio.isMuted() === false);
      gesture(windowBus, "keydown");
      const recovered = latestContext();
      const startsBefore = recovered?.nodeStarts || 0;
      audio.playClick();
      assert("keydown after interruption recreates audio and plays", recovered?.state === "running" && recovered.nodeStarts > startsBefore);
      sim.failNextHtmlPlay = true;
      leavePage(documentBus, windowBus, "interrupted");
      returnToPage(documentBus, windowBus, true);
      audio.playSuccess();
      await sleep(0);
      gesture(windowBus);
      const afterFailure = latestContext();
      const startsAfter = afterFailure?.nodeStarts || 0;
      audio.playSuccess();
      assert(
        "a failed WAV fallback does not permanently silence later sounds",
        afterFailure?.state === "running" && afterFailure.nodeStarts > startsAfter && audio.isMuted() === false,
        JSON.stringify({ htmlPlayFailures: sim.htmlPlayFailures, debug: audio.audioDebugState() }),
      );
    }
  } catch (error) {
    assert("iOS audio leave-and-return simulation completes", false, error.stack || error.message);
  } finally {
    if (saved.window === undefined) delete globalThis.window;
    else globalThis.window = saved.window;
    if (saved.document === undefined) delete globalThis.document;
    else globalThis.document = saved.document;
    if (saved.localStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = saved.localStorage;
    if (saved.Audio === undefined) delete globalThis.Audio;
    else globalThis.Audio = saved.Audio;
    if (saved.AudioContext === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = saved.AudioContext;
    if (saved.webkitAudioContext === undefined) delete globalThis.webkitAudioContext;
    else globalThis.webkitAudioContext = saved.webkitAudioContext;
  }
}

function startMockApiServer({ fail = false, delayMs = 0, stats } = {}) {
  const calls = [];
  const payload = stats || {
    ok: true,
    date: nyToday(),
    score: 0,
    totalPlayers: 42,
    percentile: 88,
    topPercent: 12,
    averageScore: 215,
    buckets: { "0-29": 4, "30-69": 8, "70-119": 11, "120-179": 7, "180-249": 6, "250-319": 4, "320-360": 2 },
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "Content-Type",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "content-type": "application/json; charset=utf-8",
    };
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = raw;
    }
    calls.push({ method: req.method, path: url.pathname, search: url.search, body });
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (fail) {
      res.writeHead(500, cors);
      res.end(JSON.stringify({ ok: false, error: "offline" }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/event") {
      res.writeHead(200, cors);
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if ((req.method === "POST" && url.pathname === "/api/score") || (req.method === "GET" && url.pathname === "/api/stats")) {
      const score = req.method === "POST" ? Number(body?.score) || 0 : Number(url.searchParams.get("score")) || 0;
      const date = req.method === "POST" ? body?.date : url.searchParams.get("date");
      res.writeHead(200, cors);
      res.end(JSON.stringify({ ...payload, date: date || payload.date, score }));
      return;
    }
    res.writeHead(404, cors);
    res.end(JSON.stringify({ error: "not_found" }));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, calls, port: server.address().port }));
  });
}

function startStaticServer() {
  const siteRoot = join(root, "..");
  const server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    let filePath = join(siteRoot, decodeURIComponent(url.pathname));
    if (url.pathname.endsWith("/")) filePath = join(filePath, "index.html");
    if (!filePath.startsWith(siteRoot) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[extname(filePath)] || "application/octet-stream" });
    createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function withChrome(run) {
  const executable = chromePath();
  if (!executable) {
    assert("headless Chrome is available for timer flow tests", false, "Chrome/Chromium not found");
    return;
  }
  let port = 9222 + Math.floor(Math.random() * 200);
  if (port === 9399) port = 9401;
  const profile = `/tmp/plutonium-verify-chrome-${process.pid}-${port}-${Date.now()}`;
  const chrome = spawn(executable, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ], { stdio: "ignore" });
  try {
    let version;
    for (let i = 0; i < 40; i += 1) {
      try {
        version = await fetch(`http://127.0.0.1:${port}/json/version`).then((res) => res.json());
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    if (!version?.webSocketDebuggerUrl) throw new Error("Chrome debugger did not start");
    await run(port);
  } finally {
    chrome.kill("SIGKILL");
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 1500);
      chrome.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

async function openPage(port, url, questionMs, apiBase = "http://127.0.0.1:1") {
  const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" }).then((res) => res.json());
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  let nextId = 0;
  const pending = new Map();
  const loadWaiters = [];
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Page.loadEventFired") {
      loadWaiters.splice(0).forEach((resolve) => resolve());
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.PLUTONIUM_QUESTION_MS = ${Number(questionMs)}; window.PLUTONIUM_API_BASE = ${JSON.stringify(apiBase)};`,
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "evaluate failed");
    return result.result?.value;
  };
  const waitForLoad = (timeout = 5000) => new Promise((resolve) => {
    const timer = setTimeout(resolve, timeout);
    loadWaiters.push(() => {
      clearTimeout(timer);
      resolve();
    });
  });
  const waitForBoot = async (timeout = 5000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        const booted = await evaluate(
          `document.readyState === "complete" && (document.getElementById("day-grid")?.children.length || 0) > 0`,
        );
        if (booted) return;
      } catch {
        // Reload can destroy the execution context before the next document is ready.
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error("Plutonium page did not finish booting");
  };
  const sendAndWait = async (method, params = {}) => {
    const navigating = method === "Page.reload" || method === "Page.navigate";
    const loaded = navigating ? waitForLoad() : null;
    const result = await send(method, params);
    if (navigating) {
      await loaded;
      await waitForBoot();
    }
    return result;
  };
  await sendAndWait("Page.navigate", { url });
  return { send: sendAndWait, evaluate, close: () => ws.close() };
}

async function enterQuestion(page) {
  await page.evaluate(`localStorage.clear()`);
  await page.send("Page.reload", { ignoreCache: true });
  await new Promise((resolve) => setTimeout(resolve, 300));
  await page.evaluate(`localStorage.clear()`);
  await page.send("Page.reload", { ignoreCache: true });
  await new Promise((resolve) => setTimeout(resolve, 300));
  await page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const launch = document.getElementById("launchpad");
      if (launch && !launch.classList.contains("hidden")) {
        document.getElementById("liftoff-btn").click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(50);
      }
      document.getElementById("ftue-skip")?.click();
      const fuelStart = Date.now();
      let fuel = document.querySelector('.fuel[data-value="40"]');
      while ((!fuel || fuel.disabled) && Date.now() - fuelStart < 4000) {
        await wait(40);
        fuel = document.querySelector('.fuel[data-value="40"]');
      }
      fuel.click();
      const start = Date.now();
      while (document.body.dataset.phase !== "question" && Date.now() - start < 5000) await wait(50);
      return document.body.dataset.phase;
    })()
  `);
}

async function waitForFeedback(page, typed = null) {
  return page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const typed = ${JSON.stringify(typed)};
      if (typed !== null) {
        const input = document.getElementById("answer-input");
        if (input) input.value = typed;
      }
      const start = Date.now();
      while (document.body.dataset.phase !== "feedback" && Date.now() - start < 8000) {
        const cont = document.getElementById("ascent-continue");
        if (cont && !cont.classList.contains("hidden") && !cont.disabled) cont.click();
        await wait(40);
      }
      const settleStart = Date.now();
      while (
        (!(document.getElementById("ascent")?.classList.contains("hidden") ?? true) || !document.getElementById("next-btn"))
        && Date.now() - settleStart < 2000
      ) await wait(40);
      const score = document.getElementById("score-label")?.textContent || "";
      const headline = document.querySelector(".result-score")?.textContent || "";
      const answerLine = document.querySelector(".answer-line")?.textContent || "";
      const stageText = document.getElementById("stage")?.textContent || "";
      const badge = Boolean(document.querySelector("#stage .badge"));
      return { phase: document.body.dataset.phase, score, headline, answerLine, stageText, badge };
    })()
  `);
}

console.log("\n== Launchpad rocket takeoff browser flow ==");
const rocketServer = await startStaticServer();
const { port: rocketHttpPort } = rocketServer.address();
const rocketUrl = `http://127.0.0.1:${rocketHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, rocketUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 664,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const before = await page.evaluate(`
      (() => {
        const rocket = document.getElementById("launch-rocket");
        const layer = document.getElementById("launch-rocket-layer");
        const box = rocket?.getBoundingClientRect();
        return {
          phase: document.body.dataset.phase,
          hasRocket: Boolean(rocket),
          layerHidden: layer?.classList.contains("hidden") ?? true,
          top: box?.top ?? null,
          inSceneSvg: Boolean(document.querySelector(".launch-scene-svg #launch-rocket")),
        };
      })()
    `);
    assert("fresh launchpad shows the overlay rocket on the pad", before.phase === "launchpad" && before.hasRocket && !before.layerHidden && !before.inSceneSvg && before.top > 200, JSON.stringify(before));

    const flight = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const rocket = document.getElementById("launch-rocket");
        const startTop = rocket.getBoundingClientRect().top;
        document.getElementById("liftoff-btn").click();
        await wait(80);
        const ignited = rocket.classList.contains("ignited");
        await wait(420);
        const midTop = rocket.getBoundingClientRect().top;
        const takingOff = rocket.classList.contains("taking-off");
        const lifting = document.getElementById("launchpad").classList.contains("lifting");
        await wait(220);
        const laterTop = rocket.getBoundingClientRect().top;
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 2500) await wait(40);
        const layer = document.getElementById("launch-rocket-layer");
        const launch = document.getElementById("launchpad");
        return {
          ignited,
          takingOff,
          lifting,
          startTop,
          midTop,
          laterTop,
          climbed: laterTop < midTop && midTop < startTop - 24,
          phase: document.body.dataset.phase,
          overlayGone: launch.classList.contains("hidden") && layer.classList.contains("hidden"),
        };
      })()
    `);
    assert("rocket ignites and takes off upward during liftoff", flight.ignited && flight.takingOff && flight.lifting && flight.climbed, JSON.stringify(flight));
    assert("rocket takeoff overlay cleans up after the game is revealed", flight.phase === "category" && flight.overlayGone, JSON.stringify(flight));
    await page.close();
  });
} catch (error) {
  assert("launchpad rocket takeoff browser flow completes", false, error.message);
} finally {
  rocketServer.close();
}

console.log("\n== Mid-run refresh persistence ==");
const persistServer = await startStaticServer();
const { port: persistHttpPort } = persistServer.address();
const persistUrl = `http://127.0.0.1:${persistHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, persistUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 664,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("liftoff-btn").click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(50);
        document.getElementById("ftue-skip")?.click();
        document.querySelector('.fuel[data-value="40"]').click();
        const qStart = Date.now();
        while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(50);
      })()
    `);
    const beforeReload = await page.evaluate(`
      (() => ({
        phase: document.body.dataset.phase,
        prompt: document.querySelector(".prompt")?.textContent || "",
        score: document.getElementById("score-label")?.textContent || "",
        launchHidden: document.getElementById("launchpad")?.classList.contains("hidden") || false,
        store: JSON.parse(localStorage.getItem("make-it-to-pluto-v1") || "{}"),
      }))()
    `);
    assert("mid-question progress is written before refresh", beforeReload.phase === "question" && Boolean(beforeReload.prompt) && beforeReload.store?.dailyProgress?.phase === "question" && beforeReload.store?.dailyProgress?.selectedChip === 40, JSON.stringify(beforeReload));

    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 250));
    await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const start = Date.now();
        while (document.body.dataset.phase !== "question" && Date.now() - start < 2500) await wait(40);
      })()
    `);
    const afterReload = await page.evaluate(`
      (() => ({
        phase: document.body.dataset.phase,
        prompt: document.querySelector(".prompt")?.textContent || "",
        score: document.getElementById("score-label")?.textContent || "",
        launchHidden: document.getElementById("launchpad")?.classList.contains("hidden") || false,
        timer: document.getElementById("timer")?.textContent || "",
      }))()
    `);
    assert("refresh restores the same active question without replaying launchpad", afterReload.phase === "question" && afterReload.prompt === beforeReload.prompt && afterReload.launchHidden && afterReload.score === beforeReload.score, JSON.stringify({ beforeReload, afterReload }));

    await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const prompt = document.querySelector(".prompt")?.textContent || "";
        document.getElementById("skip-btn").click();
        const start = Date.now();
        while (document.body.dataset.phase !== "feedback" && Date.now() - start < 7000) await wait(40);
      })()
    `);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 250));
    await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const start = Date.now();
        while (document.body.dataset.phase !== "feedback" && Date.now() - start < 2500) await wait(40);
      })()
    `);
    const afterScoreReload = await page.evaluate(`
      (() => ({
        phase: document.body.dataset.phase,
        score: document.getElementById("score-label")?.textContent || "",
        launchHidden: document.getElementById("launchpad")?.classList.contains("hidden") || false,
        headline: document.querySelector(".result-score")?.textContent || "",
      }))()
    `);
    assert("refresh restores mid-run score and result screen", afterScoreReload.launchHidden && afterScoreReload.phase === "feedback" && afterScoreReload.score === beforeReload.score, JSON.stringify(afterScoreReload));
    await page.close();
  });
} catch (error) {
  assert("mid-run refresh persistence flow completes", false, error.message);
} finally {
  persistServer.close();
}

console.log("\n== Daily refresh restore across mid-run phases ==");
const restoreServer = await startStaticServer();
const { port: restoreHttpPort } = restoreServer.address();
const restoreUrl = `http://127.0.0.1:${restoreHttpPort}/plutonium/`;
const restoreDate = nyToday();
const restoreBoard = buildBoard({ date: restoreDate, bank: QUESTIONS });
const restoreSnapshot = `(() => ({
  phase: document.body.dataset.phase,
  launchHidden: document.getElementById("launchpad")?.classList.contains("hidden") || false,
  prompt: document.querySelector(".prompt")?.textContent || "",
  category: document.querySelector(".sector-title")?.textContent || "",
  round: document.getElementById("round-label")?.textContent || "",
  score: document.getElementById("score-label")?.textContent || "",
  timer: document.getElementById("timer")?.textContent || "",
  wager: document.getElementById("focus-wager")?.dataset?.wager || "",
  difficulty: document.getElementById("focus-wager")?.dataset?.difficulty || "",
  used: [...document.querySelectorAll(".fuel.used")].map((el) => el.dataset.value),
  remainingFuel: [...document.querySelectorAll(".fuel:not(.used)")].map((el) => el.dataset.value),
  headline: document.querySelector(".result-score")?.textContent || "",
  log: document.querySelector(".flight-log .eyebrow")?.textContent || "",
  store: JSON.parse(localStorage.getItem("make-it-to-pluto-v1") || "{}"),
}))()`;

async function waitForPhase(page, phase, timeout = 5000) {
  await page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const start = Date.now();
      while (document.body.dataset.phase !== ${JSON.stringify(phase)} && Date.now() - start < ${Number(timeout)}) await wait(40);
    })()
  `);
}

try {
  await withChrome(async (debugPort) => {
    const openFresh = async (questionMs = 20000) => {
      const page = await openPage(debugPort, restoreUrl, questionMs);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await page.evaluate(`localStorage.clear(); localStorage.setItem("plutonium_ftue_seen_v1", "1");`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 350));
      return page;
    };

    const reloadPage = async (page) => {
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 400));
    };

    {
      const page = await openFresh();
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
        })()
      `);
      const before = await page.evaluate(restoreSnapshot);
      await reloadPage(page);
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "refresh on round 1 wager selection restores the category instead of the launchpad",
        before.phase === "category" && after.phase === "category" && after.launchHidden && after.round === "RUN 1/8" && after.category === before.category,
        JSON.stringify({ before, after }),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.querySelector('.fuel[data-value="40"]')?.click();
        })()
      `);
      await new Promise((resolve) => setTimeout(resolve, 250));
      await reloadPage(page);
      await waitForPhase(page, "question");
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "refresh during the radar spin restores the same wagered question",
        after.phase === "question" && after.launchHidden && after.wager === "40" && Boolean(after.prompt) && after.store?.dailyProgress?.selectedChip === 40,
        JSON.stringify(after),
      );
      await page.close();
    }

    {
      const page = await openFresh(8000);
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.querySelector('.fuel[data-value="50"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          await wait(2200);
        })()
      `);
      const before = await page.evaluate(restoreSnapshot);
      await reloadPage(page);
      await waitForPhase(page, "question");
      const after = await page.evaluate(restoreSnapshot);
      const beforeSeconds = Number(String(before.timer).replace("s", ""));
      const afterSeconds = Number(String(after.timer).replace("s", ""));
      assert(
        "refresh mid-question keeps the active prompt, wager, difficulty, and remaining timer",
        after.phase === "question"
          && after.prompt === before.prompt
          && after.wager === "50"
          && after.difficulty === before.difficulty
          && afterSeconds > 0
          && afterSeconds <= beforeSeconds
          && afterSeconds < 8,
        JSON.stringify({ before, after, beforeSeconds, afterSeconds }),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      const answer = restoreBoard.rounds[0].question.answer;
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.querySelector('.fuel[data-value="80"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          const input = document.getElementById("answer-input");
          input.value = ${JSON.stringify(answer)};
          document.getElementById("answer-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
          const aStart = Date.now();
          while (document.body.dataset.phase !== "ascent" && document.body.dataset.phase !== "feedback" && Date.now() - aStart < 4000) await wait(20);
        })()
      `);
      const during = await page.evaluate(restoreSnapshot);
      await reloadPage(page);
      await waitForPhase(page, "feedback");
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "refresh during ascent or checkpoint restores the scored round instead of reopening the question",
        during.store?.dailyProgress?.results?.length === 1
          && after.phase === "feedback"
          && after.launchHidden
          && after.score === "80 / 360"
          && after.headline === "+80"
          && after.used.includes("80"),
        JSON.stringify({ during, after }),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      await page.evaluate(`
        (() => {
          localStorage.setItem("make-it-to-pluto-v1", JSON.stringify({
            dailyDate: ${JSON.stringify(restoreDate)},
            dailyStarted: true,
            dailyProgress: {
              date: ${JSON.stringify(restoreDate)},
              roundIndex: 0,
              phase: "question",
              selectedChip: 80,
              usedChips: [80],
              score: 80,
              displayScore: 0,
              hits: 1,
              results: [{
                round: 1,
                category: ${JSON.stringify(restoreBoard.rounds[0].category)},
                difficulty: ${JSON.stringify(restoreBoard.rounds[0].difficulty)},
                wager: 80,
                typed: ${JSON.stringify(restoreBoard.rounds[0].question.answer)},
                answer: ${JSON.stringify(restoreBoard.rounds[0].question.answer)},
                correct: true,
                fuzzy: false,
                delta: 80,
                skipped: false,
                timedOut: false,
                funFact: ${JSON.stringify(restoreBoard.rounds[0].question.funFact)},
              }],
              spunCount: 1,
              lockedDifficulty: ${JSON.stringify(restoreBoard.rounds[0].difficulty)},
              questionId: ${JSON.stringify(restoreBoard.rounds[0].questionId)},
              questionStartedAt: Date.now() - 1000,
              questionLimitMs: 20000,
            },
          }));
        })()
      `);
      await reloadPage(page);
      await waitForPhase(page, "feedback");
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "a saved answer with a stale question phase restores feedback and does not rescore",
        after.phase === "feedback" && after.score === "80 / 360" && after.headline === "+80" && after.store?.dailyProgress?.results?.length === 1,
        JSON.stringify(after),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.querySelector('.fuel[data-value="40"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("skip-btn")?.click();
          const fStart = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - fStart < 7000) await wait(40);
          document.getElementById("next-btn")?.click();
          const cStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - cStart < 4000) await wait(40);
        })()
      `);
      const before = await page.evaluate(restoreSnapshot);
      await reloadPage(page);
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "refresh on the next category restores round number, used wagers, and history",
        before.phase === "category"
          && after.phase === "category"
          && after.launchHidden
          && after.round === "RUN 2/8"
          && after.category === before.category
          && after.used.includes("40")
          && after.store?.dailyProgress?.results?.length === 1
          && after.store?.dailyProgress?.usedChips?.includes(40),
        JSON.stringify({ before, after }),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      const prior = restoreBoard.rounds.map((round, index) => ({
        round: index + 1,
        category: round.category,
        difficulty: round.difficulty,
        wager: [10, 20, 30, 40, 50, 60, 70, 80][index],
        typed: "(skipped)",
        answer: round.question.answer,
        correct: false,
        fuzzy: false,
        delta: 0,
        skipped: true,
        timedOut: false,
        funFact: round.question.funFact,
      }));
      await page.evaluate(`
        (() => {
          localStorage.setItem("plutonium_ftue_seen_v1", "1");
          localStorage.setItem("make-it-to-pluto-v1", JSON.stringify({
            dailyDate: ${JSON.stringify(restoreDate)},
            dailyStarted: true,
            dailyProgress: {
              date: ${JSON.stringify(restoreDate)},
              roundIndex: 7,
              phase: "results",
              selectedChip: 80,
              usedChips: [10, 20, 30, 40, 50, 60, 70, 80],
              score: 0,
              displayScore: 0,
              hits: 0,
              results: ${JSON.stringify(prior)},
              spunCount: 8,
            },
          }));
        })()
      `);
      await reloadPage(page);
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const start = Date.now();
          while (!document.querySelector(".flight-log .eyebrow") && Date.now() - start < 4000) await wait(40);
        })()
      `);
      const before = await page.evaluate(restoreSnapshot);
      await reloadPage(page);
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const start = Date.now();
          while (!document.querySelector(".flight-log .eyebrow") && Date.now() - start < 4000) await wait(40);
        })()
      `);
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "refresh on the completed Journey Log restores the finished daily run",
        before.log === "JOURNEY LOG" && after.log === "JOURNEY LOG" && after.launchHidden && after.phase === "results",
        JSON.stringify({ before, after }),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      await page.evaluate(`
        (() => {
          localStorage.setItem("make-it-to-pluto-v1", JSON.stringify({
            dailyDate: "2026-12-21",
            dailyStarted: true,
            dailyProgress: null,
            dailyResult: {
              score: 120,
              hits: 3,
              results: [{ round: 1, category: "Science", difficulty: "easy", wager: 40, typed: "x", answer: "y", correct: false, fuzzy: false, delta: 0, skipped: true, timedOut: false, funFact: "f" }],
              stats: {},
              mode: "daily",
              date: "2026-12-21",
              ramp: { label: "Calm Space" },
              weekday: 1,
            },
          }));
        })()
      `);
      await reloadPage(page);
      const freshDay = await page.evaluate(restoreSnapshot);
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.querySelector('.fuel[data-value="40"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
        })()
      `);
      const midToday = await page.evaluate(restoreSnapshot);
      await reloadPage(page);
      await waitForPhase(page, "question");
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "a new daily date resets cleanly to the launchpad",
        freshDay.phase === "launchpad" && !freshDay.log,
        JSON.stringify(freshDay),
      );
      assert(
        "yesterday's finished log cannot replace today's in-progress question after refresh",
        midToday.phase === "question"
          && after.phase === "question"
          && after.prompt === midToday.prompt
          && after.launchHidden
          && after.log !== "JOURNEY LOG"
          && after.store?.dailyProgress?.date === restoreDate
          && !after.store?.dailyResult,
        JSON.stringify({ midToday, after }),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.querySelector('.fuel[data-value="40"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
        })()
      `);
      const dailyBefore = await page.evaluate(restoreSnapshot);
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("practice-btn")?.click();
          document.querySelector('#day-grid button[data-day="1"]')?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.querySelector('.fuel[data-value="10"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
        })()
      `);
      const duringPractice = await page.evaluate(restoreSnapshot);
      await reloadPage(page);
      await waitForPhase(page, "question");
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "practice mode does not overwrite today's saved daily progress",
        duringPractice.store?.dailyProgress?.selectedChip === 40
          && duringPractice.store?.dailyProgress?.questionId === dailyBefore.store?.dailyProgress?.questionId
          && after.phase === "question"
          && after.prompt === dailyBefore.prompt
          && after.wager === "40",
        JSON.stringify({ dailyBefore, duringPractice, after }),
      );
      await page.close();
    }

    {
      const page = await openFresh();
      await page.evaluate(`
        (() => {
          localStorage.setItem("make-it-to-pluto-v1", JSON.stringify({
            dailyDate: ${JSON.stringify(restoreDate)},
            dailyStarted: true,
            dailyProgress: {
              date: ${JSON.stringify(restoreDate)},
              roundIndex: 0,
              phase: "question",
              selectedChip: 30,
              usedChips: [],
              score: 0,
              hits: 0,
              results: [],
              spunCount: 1,
              lockedDifficulty: ${JSON.stringify(restoreBoard.rounds[0].difficulty)},
              questionId: ${JSON.stringify(restoreBoard.rounds[0].questionId)},
              questionStartedAt: Date.now() - 1500,
              questionLimitMs: 20000,
              leftoverField: true,
            },
          }));
        })()
      `);
      await reloadPage(page);
      await waitForPhase(page, "question");
      const after = await page.evaluate(restoreSnapshot);
      assert(
        "legacy or extra saved fields still restore the same-day question",
        after.phase === "question" && after.launchHidden && after.wager === "30" && Boolean(after.prompt) && after.round === "RUN 1/8",
        JSON.stringify(after),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("daily refresh restore across mid-run phases completes", false, error.message);
} finally {
  restoreServer.close();
}

console.log("\n== iOS audio recovery ==");
assert("recoverAudio is exported for interrupted context repair", /export function recoverAudio/.test(audioSource) && /ctx\.state !== "running"/.test(audioSource));
assert("sound triggers recover a non-running context before playback", /function withAudio[\s\S]*recoverAudio\(\)/.test(audioSource) && /htmlFallback\?\.\(\)/.test(audioSource));
assert("recovery never silently mutes audio after an interruption", !/needsRecovery[\s\S]{0,80}muted\s*=\s*true/.test(audioSource) && /function readMuted[\s\S]*=== "1"/.test(audioSource));

await runIosAudioReturnSimulation();

console.log("\n== Timer expiry browser flow ==");
const server = await startStaticServer();
const { port: httpPort } = server.address();
const gameUrl = `http://127.0.0.1:${httpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, gameUrl, 1600);
    await enterQuestion(page);
    const answer = await page.evaluate(`
      (() => {
        const prompt = document.querySelector(".prompt")?.textContent || "";
        return { prompt, phase: document.body.dataset.phase };
      })()
    `);
    assert("flow reaches an active question", answer.phase === "question", JSON.stringify(answer));

    const prompt = await page.evaluate(`document.querySelector(".prompt")?.textContent || ""`);
    const current = QUESTIONS.find((row) => row.prompt === prompt);
    assert("flow can resolve the live question answer", Boolean(current?.answer), prompt);

    const correctFlow = await waitForFeedback(page, current.answer);
    const scoreAfterCorrect = Number(String(correctFlow.score).split("/")[0].trim());
    assert("timer expiry with a correct typed answer auto-submits and scores points in the game", correctFlow.phase === "feedback" && scoreAfterCorrect === 40 && /^\+40/.test(correctFlow.headline), JSON.stringify(correctFlow));

    await page.evaluate(`document.getElementById("next-btn")?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 250));
    await enterQuestion(page);
    const fuzzyPrompt = await page.evaluate(`document.querySelector(".prompt")?.textContent || ""`);
    const fuzzyQuestion = QUESTIONS.find((row) => row.prompt === fuzzyPrompt);
    const fuzzyGuess = fuzzyTypo(fuzzyQuestion);
    assert("flow can build a fuzzy guess", Boolean(fuzzyGuess), fuzzyPrompt);
    const fuzzyFlow = await waitForFeedback(page, fuzzyGuess);
    const fuzzyScore = Number(String(fuzzyFlow.score).split("/")[0].trim());
    assert("timer expiry with a fuzzy typed answer auto-submits and scores points in the game", fuzzyFlow.phase === "feedback" && fuzzyScore === 40 && /^\+40/.test(fuzzyFlow.headline), JSON.stringify({ fuzzyGuess, fuzzyFlow }));
    assert("fuzzy feedback omits close-spelling messaging", !/close[\s·—-]*spelling[\s·—-]*accepted/i.test(fuzzyFlow.stageText) && !fuzzyFlow.badge, JSON.stringify({ fuzzyGuess, fuzzyFlow }));

    await page.evaluate(`document.getElementById("next-btn")?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await enterQuestion(page);
    const wrongFlow = await waitForFeedback(page, "definitely-wrong-answer");
    await page.evaluate(`document.querySelector(".primary-btn")?.click()`);
    const afterDouble = await page.evaluate(`document.body.dataset.phase`);
    assert("timer expiry with a wrong typed answer auto-submits as wrong", wrongFlow.phase === "feedback" && wrongFlow.headline === "OUT OF RANGE" && !/Landed among the stars/.test(wrongFlow.headline), JSON.stringify(wrongFlow));
    assert("timer expiry does not double-submit after a wrong auto-submit", afterDouble === "feedback");

    await page.evaluate(`document.getElementById("next-btn")?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await enterQuestion(page);
    const blankFlow = await waitForFeedback(page, "   ");
    assert("timer expiry with blank input treats it as a timeout/miss in the game", blankFlow.phase === "feedback" && blankFlow.headline === "TIME'S UP" && !/Landed among the stars/.test(blankFlow.headline), JSON.stringify(blankFlow));
    await page.close();
  });
} catch (error) {
  assert("timer expiry browser flow completes", false, error.message);
} finally {
  server.close();
}

console.log("\n== Polish browser flow ==");
const polishServer = await startStaticServer();
const { port: polishHttpPort } = polishServer.address();
const polishUrl = `http://127.0.0.1:${polishHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, polishUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 664,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));

    const wager = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("liftoff-btn").click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
        await wait(80);
        const topbar = document.querySelector(".topbar");
        const info = document.getElementById("info-btn");
        const scores = [...document.querySelectorAll(".planet-score")].map((node) => node.textContent);
        const ftue = document.getElementById("ftue");
        const box = document.getElementById("ftue-box")?.getBoundingClientRect();
        const status = document.querySelector(".stage-status");
        const statusStyle = status ? getComputedStyle(status) : null;
        const split = document.querySelector(".radar-face.idle .radar-split");
        return {
          phase: document.body.dataset.phase,
          scores,
          solar: Boolean(document.getElementById("solar-svg")),
          hud: Boolean(status) && Boolean(document.getElementById("run-progress")?.contains(status)),
          hudVisible: Boolean(status && statusStyle && statusStyle.display !== "none" && statusStyle.visibility !== "hidden" && status.getBoundingClientRect().height > 0),
          telemetryGone: !document.querySelector(".telemetry") && !document.querySelector(".flight-deck"),
          countsInProgress: Boolean(split && document.getElementById("radar")?.contains(split) && !document.getElementById("counts")),
          roundLabel: document.getElementById("round-label")?.textContent || "",
          scoreLabel: document.getElementById("score-label")?.textContent || "",
          radar: Boolean(document.getElementById("radar")),
          fuels: document.querySelectorAll(".fuel").length,
          info: Boolean(info),
          topbarWrap: topbar ? topbar.scrollWidth > topbar.clientWidth + 1 : true,
          ftueOpen: ftue && !ftue.classList.contains("hidden"),
          step: document.getElementById("ftue-step")?.textContent || "",
          title: document.getElementById("ftue-title")?.textContent || "",
          copy: document.getElementById("ftue-copy")?.textContent || "",
          boxInside: box ? box.left >= 0 && box.right <= window.innerWidth + 1 && box.top >= 0 && box.bottom <= window.innerHeight + 1 : false,
        };
      })()
    `);
    assert("first visit shows the category card tour", wager.phase === "category" && wager.ftueOpen && wager.step === "Step 1 of 3" && wager.title === "Category Card", JSON.stringify(wager));
    assert("tour speech box stays on a 390x664 screen", wager.boxInside, JSON.stringify(wager));
    assert("tour mentions the finale planet journey replay", /final summary screen/.test(wager.copy) && /journey/.test(wager.copy) && !/flight/i.test(wager.copy), wager.copy);
    assert("wager screen stays free of the planet map", wager.scores.length === 0 && !wager.solar && wager.hud && wager.radar && wager.fuels === 8, JSON.stringify(wager));
    assert("gameplay keeps the run score HUD visible", wager.hudVisible && wager.telemetryGone && wager.countsInProgress && /^RUN [1-8]\/8$/.test(wager.roundLabel) && /\/ 360$/.test(wager.scoreLabel), JSON.stringify(wager));
    assert("top bar keeps the info button without wrapping", wager.info && !wager.topbarWrap, JSON.stringify(wager));

    await page.evaluate(`document.getElementById("ftue-skip").click()`);
    const seen = await page.evaluate(`localStorage.getItem("plutonium_ftue_seen_v1")`);
    assert("skipping the tour marks it seen", seen === "1", String(seen));

    const help = await page.evaluate(`
      (() => {
        document.getElementById("info-btn").click();
        const sheet = document.getElementById("help-sheet");
        const steps = [...document.querySelectorAll(".howto li")].map((node) => node.textContent.replace(/\\s+/g, " ").trim());
        return {
          open: sheet && !sheet.classList.contains("hidden"),
          steps: steps.length,
          gotIt: Boolean(document.getElementById("help-close")),
          replay: document.getElementById("replay-tour")?.textContent || "",
          copy: steps.join(" | "),
        };
      })()
    `);
    assert("info button opens the four-step how-to modal", help.open && help.steps === 4 && help.gotIt && /Replay Tour/.test(help.replay), JSON.stringify(help));
    assert("how-to modal explains wager, radar, clock, and Pluto", /10–80/.test(help.copy) && /25s/.test(help.copy) && /mic/.test(help.copy) && /320/.test(help.copy) && /360/.test(help.copy), help.copy);

    await page.evaluate(`document.getElementById("help-close").click()`);
    const question = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.querySelector('.fuel[data-value="80"]').click();
        const start = Date.now();
        while (document.body.dataset.phase !== "question" && Date.now() - start < 5000) await wait(40);
        const hidden = (selector) => {
          const node = document.querySelector(selector);
          return !node || getComputedStyle(node).display === "none";
        };
        const mic = document.getElementById("mic-btn");
        const speech = window.SpeechRecognition || window.webkitSpeechRecognition;
        return {
          phase: document.body.dataset.phase,
          headerHidden: hidden(".topbar"),
          mapHidden: hidden(".stage-status"),
          radarHidden: hidden(".radar"),
          fuelHidden: hidden(".fuel-tray"),
          timer: document.getElementById("timer")?.textContent || "",
          prompt: Boolean(document.querySelector(".prompt")?.textContent),
          input: Boolean(document.getElementById("answer-input")),
          mic: Boolean(mic),
          micDisabled: Boolean(mic?.disabled),
          micTitle: mic?.title || "",
          speech: Boolean(speech),
          skip: Boolean(document.getElementById("skip-btn")),
          submit: Boolean(document.querySelector("#answer-form .primary-btn")),
          badge: Boolean(document.querySelector("#stage .signal-dot")),
          wagerBadge: document.getElementById("focus-wager")?.textContent || "",
        };
      })()
    `);
    assert("active question enters focus mode", question.phase === "question" && question.headerHidden && question.mapHidden && question.radarHidden && question.fuelHidden, JSON.stringify(question));
    assert("focus card keeps timer, question, input, mic, skip, and submit", question.prompt && question.input && question.mic && question.skip && question.submit && !question.badge && /s$/.test(question.timer), JSON.stringify(question));
    assert("focus card shows the difficulty and 80-point wager badge", /^(EASY|MEDIUM|HARD) · 80 PTS$/.test(question.wagerBadge), JSON.stringify(question));
    assert(
      "voice button falls back when speech recognition is missing",
      question.speech || (question.micDisabled && question.micTitle === "Voice input unavailable on this browser"),
      JSON.stringify(question),
    );

    const prompt = await page.evaluate(`document.querySelector(".prompt")?.textContent || ""`);
    const current = QUESTIONS.find((row) => row.prompt === prompt);
    assert("polish flow can resolve the live answer", Boolean(current?.answer), prompt);
    await page.evaluate(`
      (() => {
        document.getElementById("answer-input").value = ${JSON.stringify(current?.answer || "")};
        document.getElementById("answer-form").requestSubmit();
      })()
    `);
    const result = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const start = Date.now();
        while (document.getElementById("ascent")?.dataset.beat !== "checkpoint" && Date.now() - start < 9000) await wait(40);
        const ascentBanner = document.querySelector("#ascent-milestone .milestone-banner strong")?.textContent || "";
        const cont = document.getElementById("ascent-continue");
        if (cont && !cont.classList.contains("hidden") && !cont.disabled) cont.click();
        const feedbackStart = Date.now();
        while (document.body.dataset.phase !== "feedback" && Date.now() - feedbackStart < 4000) await wait(40);
        const fadeStart = Date.now();
        while (!(document.getElementById("ascent")?.classList.contains("hidden")) && Date.now() - fadeStart < 1500) await wait(40);
        await wait(420);
        const next = document.getElementById("next-btn");
        const banner = document.querySelector("#stage .milestone-banner, #milestone .milestone-banner, .milestone .milestone-banner");
        const resultScore = document.querySelector(".result-score");
        const nextBox = next?.getBoundingClientRect();
        const scoreBox = resultScore?.getBoundingClientRect();
        await wait(1900);
        const nextBoxAfter = document.getElementById("next-btn")?.getBoundingClientRect();
        const scoreBoxAfter = document.querySelector(".result-score")?.getBoundingClientRect();
        return {
          phase: document.body.dataset.phase,
          ascentBanner,
          banner: banner?.textContent || "",
          inlineBanner: Boolean(banner),
          nextEnabled: Boolean(next) && !next.disabled,
          mapVisible: Boolean(document.getElementById("solar-svg")),
          score: document.getElementById("score-label")?.textContent || "",
          layoutShift: Boolean(nextBox && nextBoxAfter && Math.abs(nextBox.top - nextBoxAfter.top) > 1) || Boolean(scoreBox && scoreBoxAfter && Math.abs(scoreBox.top - scoreBoxAfter.top) > 1),
        };
      })()
    `);
    assert("an 80-point hit reaches Jupiter and celebrates on the ascent screen", result.ascentBanner === "REACHED JUPITER!" && result.phase === "feedback" && !result.inlineBanner && result.nextEnabled && !result.mapVisible && !result.layoutShift, JSON.stringify(result));

    const finale = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 7; i += 1) {
          document.getElementById("next-btn")?.click();
          const catStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
          const fuel = [...document.querySelectorAll(".fuel")].find((btn) => !btn.disabled);
          fuel?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("skip-btn")?.click();
          const fStart = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - fStart < 7000) await wait(40);
          if (i === 6) {
            document.getElementById("next-btn")?.click();
            const endWait = Date.now();
            while (document.body.dataset.phase !== "results" && Date.now() - endWait < 4000) await wait(40);
          }
        }
        const endStart = Date.now();
        while (!document.querySelector(".rank-title") && Date.now() - endStart < 4000) await wait(40);
        await wait(1600);
        const log = document.querySelector(".flight-log");
        const box = log?.getBoundingClientRect();
        const scores = [...document.querySelectorAll(".planet-score")].map((node) => node.textContent);
        const ship = document.getElementById("ship")?.getAttribute("transform") || "";
        let shared = "";
        const originalShare = navigator.share;
        const originalWrite = navigator.clipboard?.writeText?.bind(navigator.clipboard);
        try {
          navigator.share = async (payload) => {
            shared = String(payload?.text || "");
          };
          if (navigator.clipboard) {
            navigator.clipboard.writeText = async (text) => {
              shared = String(text || "");
            };
          }
          document.getElementById("share-btn")?.click();
          const shareStart = Date.now();
          while (!shared && Date.now() - shareStart < 1500) await wait(40);
        } finally {
          navigator.share = originalShare;
          if (navigator.clipboard && originalWrite) navigator.clipboard.writeText = originalWrite;
        }
        const shareLines = shared.split("\\n");
        const shareRows = shareLines.slice(3, 11);
        const shareUrl = shareLines[11] || "";
        return {
          phase: document.body.dataset.phase,
          title: document.querySelector(".rank-title")?.textContent || "",
          planet: document.querySelector(".metric b")?.parentElement?.textContent || "",
          portrait: Boolean(document.querySelector(".flight-portrait")),
          kicker: Boolean(document.querySelector(".rank-kicker")),
          portraitAstro: Boolean(document.querySelector(".portrait-astro")),
          legs: document.querySelectorAll(".journey .leg").length,
          legWagers: [...document.querySelectorAll(".journey .leg")].map((node) => node.textContent.trim()),
          legKinds: [...document.querySelectorAll(".journey .leg")].map((node) => (node.classList.contains("hit") ? "hit" : node.classList.contains("miss") ? "miss" : "other")),
          legColors: [...document.querySelectorAll(".journey .leg")].map((node) => getComputedStyle(node).backgroundColor),
          legInk: [...document.querySelectorAll(".journey .leg")].map((node) => getComputedStyle(node).color),
          share: Boolean(document.getElementById("share-btn")),
          shareLabel: document.getElementById("share-btn")?.textContent || "",
          practice: Boolean(document.getElementById("again-btn")),
          practiceLabel: document.getElementById("again-btn")?.textContent || "",
          logEyebrow: document.querySelector(".flight-log .eyebrow")?.textContent || "",
          dayLabel: document.getElementById("day-label")?.textContent || "",
          homeAria: document.getElementById("home-logo")?.getAttribute("aria-label") || "",
          practiceTitle: document.getElementById("practice-title")?.textContent || "",
          solar: Boolean(document.getElementById("solar-svg")),
          scores,
          ticker: document.getElementById("finale-score")?.textContent || "",
          ship,
          fits: box ? box.bottom <= window.innerHeight + 24 && box.left >= 0 : false,
          height: box?.height || 0,
          shared,
          shareHeader: shareLines[0] || "",
          shareRank: shareLines[1] || "",
          shareTrack: shareLines[2] || "",
          shareRows,
          shareUrl,
          shareLineCount: shareLines.length,
          shareCard: Boolean(document.getElementById("share-card-btn")),
          shareCardLabel: document.getElementById("share-card-btn")?.textContent || "",
        };
      })()
    `);
    assert("end of game shows a warm rank, portrait, journey, and actions", finale.phase === "results" && finale.title === "Jupiter Voyager" && finale.portrait && finale.portraitAstro && !finale.kicker && finale.legs === 8 && finale.share && finale.practice, JSON.stringify(finale));
    assert(
      "Journey Log squares show each wager with green hits and coral misses",
      finale.legWagers?.join(",") === "80,10,20,30,40,50,60,70" &&
        finale.legKinds?.join(",") === "hit,miss,miss,miss,miss,miss,miss,miss" &&
        finale.legColors?.[0] === "rgb(82, 227, 150)" &&
        finale.legColors?.slice(1).every((color) => color === "rgb(255, 107, 90)") &&
        finale.legInk?.every((color) => color === "rgb(14, 9, 41)"),
      JSON.stringify({ wagers: finale.legWagers, kinds: finale.legKinds, colors: finale.legColors, ink: finale.legInk }),
    );
    assert("finale actions and labels use journey wording", finale.shareLabel === "Share Journey Log" && finale.practiceLabel === "Practice another journey" && finale.logEyebrow === "JOURNEY LOG" && finale.homeAria === "Return to today's journey" && finale.practiceTitle === "Practice journeys" && !/flight/i.test(`${finale.shareLabel} ${finale.practiceLabel} ${finale.logEyebrow} ${finale.dayLabel} ${finale.homeAria} ${finale.practiceTitle}`), JSON.stringify(finale));
    assert("finale screen shows the solar-system map, markers, and settled rocket", finale.solar && finale.scores.join(",") === "0,30,70,120,180,250,320" && /80/.test(finale.ticker) && /translate\(/.test(finale.ship), JSON.stringify(finale));
    assert("finale screen offers a Share Card button", finale.shareCard && finale.shareCardLabel === "Share Card", JSON.stringify(finale));
    assert(
      "share text uses eight wager rows of green and red squares",
      finale.shareRows?.length === 8 &&
        finale.shareRows[0] === "🟩🟩🟩🟩🟩🟩🟩🟩" &&
        finale.shareRows.slice(1).join("\n") === ["🟥", "🟥🟥", "🟥🟥🟥", "🟥🟥🟥🟥", "🟥🟥🟥🟥🟥", "🟥🟥🟥🟥🟥🟥", "🟥🟥🟥🟥🟥🟥🟥"].join("\n") &&
        /^🔭 Plutonium #/.test(finale.shareHeader) &&
        !/🚀/.test(finale.shareHeader) &&
        /80\/360/.test(finale.shareHeader) &&
        finale.shareRank === "Jupiter Voyager" &&
        finale.shareTrack === "🌍✨🚀🌑🌑🌑🌑",
      JSON.stringify({ header: finale.shareHeader, rank: finale.shareRank, track: finale.shareTrack, rows: finale.shareRows, shared: finale.shared }),
    );
    assert(
      "share text keeps the telescope header, planet trajectory, and stamps the Plutonium URL",
      finale.shareLineCount === 12 &&
        /^🔭/.test(finale.shareHeader || "") &&
        !/🚀/.test(finale.shareHeader || "") &&
        finale.shareTrack === "🌍✨🚀🌑🌑🌑🌑" &&
        /🚀/.test(finale.shareTrack || "") &&
        !/Reached/.test(finale.shared || "") &&
        !/\/8 locks?/.test(finale.shared || "") &&
        finale.shareUrl === "https://plutonium.day",
      JSON.stringify({ lines: finale.shareLineCount, header: finale.shareHeader, track: finale.shareTrack, url: finale.shareUrl, shared: finale.shared }),
    );
    for (const viewport of [
      { width: 390, height: 664, mobile: true },
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ]) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      const finaleChrome = await page.evaluate(`
        (() => {
          const card = document.querySelector(".flight-log");
          const portrait = card?.querySelector(".flight-portrait");
          const portraitAstros = [...(card?.querySelectorAll(".portrait-astro") || [])];
          const mapAstros = [...(card?.querySelectorAll("#astronaut, .astronaut, #solar-svg .astronaut-bob") || [])];
          const status = document.querySelector(".stage-status");
          const statusStyle = status ? getComputedStyle(status) : null;
          const statusBox = status?.getBoundingClientRect();
          const hudText = [
            document.getElementById("round-label")?.textContent || "",
            document.getElementById("score-label")?.textContent || "",
            document.getElementById("planet-label")?.textContent || "",
          ].join(" ");
          const stage = document.getElementById("stage");
          const again = document.getElementById("again-btn");
          const share = document.getElementById("share-btn");
          const footer = document.querySelector(".studio-footer");
          const cardBox = card?.getBoundingClientRect();
          const stageBox = stage?.getBoundingClientRect();
          const againBox = again?.getBoundingClientRect();
          const shareBox = share?.getBoundingClientRect();
          const footerBox = footer?.getBoundingClientRect();
          const mapBox = document.getElementById("finale-map")?.getBoundingClientRect();
          const portraitBox = portrait?.getBoundingClientRect();
          return {
            phase: document.body.dataset.phase,
            card: Boolean(card),
            portraitAstros: portraitAstros.length,
            mapAstros: mapAstros.length,
            portraitHasAstro: Boolean(portrait && portraitAstros[0] && portrait.contains(portraitAstros[0])),
            hudHidden: !status || statusStyle.display === "none" || statusStyle.visibility === "hidden" || !statusBox || statusBox.height === 0,
            hudText,
            topbarVisible: (() => {
              const topbar = document.querySelector(".topbar");
              if (!topbar) return false;
              const style = getComputedStyle(topbar);
              return style.display !== "none" && style.visibility !== "hidden";
            })(),
            width: window.innerWidth,
            height: window.innerHeight,
            justify: card ? getComputedStyle(card).justifyContent : "",
            display: card ? getComputedStyle(card).display : "",
            bottomGap: stageBox && footerBox ? Math.round(stageBox.bottom - footerBox.bottom) : 999,
            topGap: stageBox && cardBox ? Math.round(cardBox.top - stageBox.top) : 999,
            clipped: Boolean(
              (againBox && againBox.bottom > window.innerHeight + 1) ||
              (shareBox && shareBox.bottom > window.innerHeight + 1) ||
              (footerBox && footerBox.bottom > window.innerHeight + 1) ||
              (mapBox && mapBox.top < -1) ||
              (portraitBox && portraitBox.bottom > window.innerHeight + 1)
            ),
            fillsCard: Boolean(stageBox && cardBox && cardBox.height >= stageBox.height - 48),
          };
        })()
      `);
      assert(
        `final card shows one astronaut in the center portrait at ${viewport.width}x${viewport.height}`,
        finaleChrome.phase === "results" &&
          finaleChrome.card &&
          finaleChrome.portraitAstros === 1 &&
          finaleChrome.mapAstros === 0 &&
          finaleChrome.portraitHasAstro,
        JSON.stringify(finaleChrome),
      );
      assert(
        `final card hides the run score approaching HUD at ${viewport.width}x${viewport.height}`,
        finaleChrome.phase === "results" && finaleChrome.hudHidden && finaleChrome.topbarVisible,
        JSON.stringify(finaleChrome),
      );
      assert(
        `Journey Log sections breathe without clipping at ${viewport.width}x${viewport.height}`,
        finaleChrome.phase === "results" &&
          finaleChrome.display === "flex" &&
          finaleChrome.justify === "space-between" &&
          finaleChrome.fillsCard &&
          !finaleChrome.clipped &&
          finaleChrome.bottomGap >= 0 &&
          finaleChrome.bottomGap <= 36,
        JSON.stringify(finaleChrome),
      );
    }
    await page.close();
  });
} catch (error) {
  assert("polish browser flow completes", false, error.message);
} finally {
  polishServer.close();
}

console.log("\n== Header control height and speaker icon ==");
const headerServer = await startStaticServer();
const { port: headerHttpPort } = headerServer.address();
const headerUrl = `http://127.0.0.1:${headerHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    for (const viewport of [
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ]) {
      const page = await openPage(debugPort, headerUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 350));
      const header = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          const practice = document.getElementById("practice-btn");
          const mute = document.getElementById("mute-btn");
          const info = document.getElementById("info-btn");
          const box = (node) => {
            const rect = node?.getBoundingClientRect();
            return { width: rect?.width || 0, height: rect?.height || 0 };
          };
          const practiceBox = box(practice);
          const muteBox = box(mute);
          const infoBox = box(info);
          const heights = [practiceBox.height, muteBox.height, infoBox.height];
          const before = {
            label: mute?.getAttribute("aria-label") || "",
            pressed: mute?.getAttribute("aria-pressed") || "",
            onVisible: !(mute?.querySelector(".speaker-on")?.classList.contains("hidden") ?? true),
            offHidden: mute?.querySelector(".speaker-off")?.classList.contains("hidden") ?? false,
            text: mute?.textContent?.trim() || "",
          };
          mute?.click();
          await wait(40);
          return {
            heights,
            practiceBox,
            muteBox,
            infoBox,
            delta: Math.max(...heights) - Math.min(...heights),
            squareDelta: Math.max(
              Math.abs(muteBox.width - muteBox.height),
              Math.abs(infoBox.width - infoBox.height),
              Math.abs(muteBox.width - infoBox.width),
              Math.abs(muteBox.height - infoBox.height),
            ),
            before,
            after: {
              label: mute?.getAttribute("aria-label") || "",
              pressed: mute?.getAttribute("aria-pressed") || "",
              onHidden: mute?.querySelector(".speaker-on")?.classList.contains("hidden") ?? false,
              offVisible: !(mute?.querySelector(".speaker-off")?.classList.contains("hidden") ?? true),
              mutedClass: mute?.classList.contains("muted") || false,
            },
          };
        })()
      `);
      assert(
        `header controls share one pixel height at ${viewport.width}x${viewport.height}`,
        header.heights?.length === 3 && header.heights.every((value) => value > 20) && header.delta <= 0.5,
        JSON.stringify(header),
      );
      assert(
        `sound and help buttons are identical squares at ${viewport.width}x${viewport.height}`,
        header.muteBox?.width > 20 &&
          header.infoBox?.width > 20 &&
          header.squareDelta <= 0.5 &&
          Math.abs((header.muteBox?.height || 0) - (header.practiceBox?.height || 0)) <= 0.5 &&
          Math.abs((header.infoBox?.height || 0) - (header.practiceBox?.height || 0)) <= 0.5,
        JSON.stringify(header),
      );
      assert(
        `speaker icon toggles mute state at ${viewport.width}x${viewport.height}`,
        header.before.label === "Mute sound" &&
          header.before.pressed === "false" &&
          header.before.onVisible &&
          header.before.offHidden &&
          !/sound|muted/i.test(header.before.text) &&
          header.after.label === "Unmute sound" &&
          header.after.pressed === "true" &&
          header.after.onHidden &&
          header.after.offVisible &&
          header.after.mutedClass,
        JSON.stringify(header),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("header control height and speaker icon flow completes", false, error.message);
} finally {
  headerServer.close();
}

console.log("\n== Ascent and miss browser flow ==");
const ascentServer = await startStaticServer();
const { port: ascentHttpPort } = ascentServer.address();
const ascentUrl = `http://127.0.0.1:${ascentHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, ascentUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("liftoff-btn").click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
        document.getElementById("ftue-skip")?.click();
      })()
    `);

    const miss = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.querySelector('.fuel[data-value="10"]').click();
        const qStart = Date.now();
        while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
        document.getElementById("skip-btn").click();
        const start = Date.now();
        while (document.body.dataset.phase !== "ascent" && Date.now() - start < 2500) await wait(20);
        await wait(280);
        const overlay = document.getElementById("ascent");
        const missCopy = document.querySelector("#ascent-milestone .ascent-miss strong")?.textContent || "";
        const delta = document.getElementById("ascent-delta")?.textContent || "";
        const scoreLine = document.getElementById("ascent-score")?.textContent || "";
        const rocketClimbing = document.getElementById("ascent-rocket")?.classList.contains("climbing") || false;
        const continueHidden = document.getElementById("ascent-continue")?.classList.contains("hidden") ?? true;
        const beat = overlay?.dataset.beat || "";
        const holdStart = Date.now();
        while (document.body.dataset.phase !== "feedback" && Date.now() - holdStart < 5000) await wait(40);
        const fadeStart = Date.now();
        while (!(document.getElementById("ascent")?.classList.contains("hidden")) && Date.now() - fadeStart < 1500) await wait(40);
        return {
          overlayVisible: Boolean(overlay && !overlay.classList.contains("hidden") || beat === "miss"),
          beat,
          missCopy,
          delta,
          scoreLine,
          rocketClimbing,
          continueHidden,
          phase: document.body.dataset.phase,
          headline: document.querySelector(".result-score")?.textContent || "",
          resultCopy: document.getElementById("stage")?.textContent || "",
          plusZero: document.querySelector(".result-delta")?.textContent || "",
          solar: Boolean(document.getElementById("solar-svg")),
        };
      })()
    `);
    assert("a skip enters the intermediate screen with +0 and Landed among the stars", miss.beat === "miss" && miss.missCopy === "Landed among the stars" && miss.delta === "+0" && /→/.test(miss.scoreLine) && !miss.rocketClimbing && miss.continueHidden, JSON.stringify(miss));
    assert("the miss result card stays concise and omits Landed among the stars", miss.phase === "feedback" && miss.headline === "SKIPPED" && miss.plusZero === "+0 PTS" && !/Landed among the stars/.test(miss.resultCopy) && !miss.solar, JSON.stringify(miss));

    await page.evaluate(`document.getElementById("next-btn")?.click()`);
    const hit = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const catStart = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
        document.querySelector('.fuel[data-value="20"]').click();
        const qStart = Date.now();
        while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
        return document.querySelector(".prompt")?.textContent || "";
      })()
    `);
    const hitQuestion = QUESTIONS.find((row) => row.prompt === hit);
    assert("ascent flow can resolve the live answer", Boolean(hitQuestion?.answer), hit);
    const ascent = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("answer-input").value = ${JSON.stringify(hitQuestion?.answer || "")};
        document.getElementById("answer-form").requestSubmit();
        const start = Date.now();
        while (document.body.dataset.phase !== "ascent" && Date.now() - start < 2500) await wait(20);
        await wait(280);
        const overlay = document.getElementById("ascent");
        const sky = document.getElementById("ascent-sky");
        const rocket = document.getElementById("ascent-rocket");
        const phaseSeen = Boolean(overlay && !overlay.classList.contains("hidden"));
        const skyTransform = sky?.style.transform || "";
        const rocketTransform = rocket?.style.transform || "";
        const rocketBox = rocket?.getBoundingClientRect();
        const laterStart = Date.now();
        await wait(220);
        const laterRocket = rocket?.getBoundingClientRect();
        const holdStart = Date.now();
        while (document.getElementById("ascent")?.dataset.beat !== "hold" && Date.now() - holdStart < 2500) await wait(20);
        const holdBeat = document.getElementById("ascent")?.dataset.beat || "";
        const continueHidden = document.getElementById("ascent-continue")?.classList.contains("hidden") ?? true;
        const hud = document.querySelector(".ascent-hud")?.getBoundingClientRect();
        const planet = document.getElementById("ascent-planet");
        const planetBox = planet && !planet.classList.contains("hidden") ? planet.getBoundingClientRect() : null;
        const holdRocket = rocket?.getBoundingClientRect();
        const progress = document.getElementById("ascent-progress-label")?.textContent || "";
        const scoreLine = document.getElementById("ascent-score")?.textContent || "";
        const overlap = (a, b) => Boolean(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
        while (document.body.dataset.phase !== "feedback" && Date.now() - laterStart < 8000) await wait(40);
        const fadeStart = Date.now();
        while (!(document.getElementById("ascent")?.classList.contains("hidden")) && Date.now() - fadeStart < 1500) await wait(40);
        return {
          phaseSeen,
          skyTransform,
          rocketTransform,
          climbed: laterRocket && rocketBox ? laterRocket.top < rocketBox.top - 4 : false,
          holdBeat,
          continueHidden,
          progress,
          scoreLine,
          planetWidth: planetBox?.width || 0,
          hudPlanetOverlap: overlap(hud, planetBox),
          hudRocketOverlap: overlap(hud, holdRocket),
          planetRocketOverlap: overlap(planetBox, holdRocket),
          delta: document.getElementById("ascent-delta")?.textContent || "",
          phase: document.body.dataset.phase,
          headline: document.querySelector(".result-score")?.textContent || "",
          overlayGone: document.getElementById("ascent")?.classList.contains("hidden") ?? false,
        };
      })()
    `);
    assert("a correct answer launches the vertical space-ascent", ascent.phaseSeen && /translate3d\(0(?:px)?,/.test(ascent.skyTransform) && /translate3d\(-50%/.test(ascent.rocketTransform), JSON.stringify(ascent));
    assert("the ascent rocket climbs and the round result follows", ascent.climbed && ascent.phase === "feedback" && /^\+20/.test(ascent.headline) && ascent.overlayGone, JSON.stringify(ascent));
    assert("a non-checkpoint hit auto-advances without a Continue button", ascent.continueHidden && ascent.phase === "feedback" && ascent.overlayGone, JSON.stringify(ascent));
    assert("ascent hold shows progress toward the next planet", ascent.holdBeat === "hold" && /→/.test(ascent.scoreLine) && /TO /.test(ascent.progress), JSON.stringify(ascent));
    assert("ascent HUD and rocket stay clear of each other", !ascent.hudRocketOverlap, JSON.stringify(ascent));
    await page.close();
  });
} catch (error) {
  assert("ascent and miss browser flow completes", false, error.message);
} finally {
  ascentServer.close();
}

console.log("\n== Checkpoint Continue browser flow ==");
const checkpointServer = await startStaticServer();
const { port: checkpointHttpPort } = checkpointServer.address();
const checkpointUrl = `http://127.0.0.1:${checkpointHttpPort}/plutonium/`;

async function reachCheckpoint(page, wager = "80") {
  return page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      document.getElementById("liftoff-btn")?.click();
      const start = Date.now();
      while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
      document.getElementById("ftue-skip")?.click();
      document.querySelector('.fuel[data-value="${wager}"]')?.click();
      const qStart = Date.now();
      while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
      return document.querySelector(".prompt")?.textContent || "";
    })()
  `);
}

try {
  await withChrome(async (debugPort) => {
    const viewports = [
      { width: 390, height: 664, mobile: true },
      { width: 390, height: 844, mobile: true },
      { width: 375, height: 667, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ];

    for (const viewport of viewports) {
      const page = await openPage(debugPort, checkpointUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 350));
      const prompt = await reachCheckpoint(page, "80");
      const question = QUESTIONS.find((row) => row.prompt === prompt);
      assert(`checkpoint flow can resolve the live answer at ${viewport.width}x${viewport.height}`, Boolean(question?.answer), prompt);
      const layout = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("answer-input").value = ${JSON.stringify(question?.answer || "")};
          document.getElementById("answer-form").requestSubmit();
          const start = Date.now();
          while (document.getElementById("ascent")?.dataset.beat !== "checkpoint" && Date.now() - start < 5000) await wait(20);
          await wait(360);
          const overlay = document.getElementById("ascent");
          const btn = document.getElementById("ascent-continue");
          const hud = document.querySelector(".ascent-hud");
          const planet = document.getElementById("ascent-planet");
          const rocket = document.getElementById("ascent-rocket");
          const banner = document.querySelector("#ascent-milestone .milestone-banner strong");
          const box = (node) => node?.getBoundingClientRect();
          const inside = (rect) => Boolean(rect && rect.top >= -0.5 && rect.left >= -0.5 && rect.bottom <= window.innerHeight + 0.5 && rect.right <= window.innerWidth + 0.5 && rect.width > 0 && rect.height > 0);
          const overlap = (a, b) => Boolean(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
          const hudBox = box(hud);
          const planetBox = planet && !planet.classList.contains("hidden") ? box(planet) : null;
          const rocketBox = box(rocket);
          const bannerBox = box(document.querySelector("#ascent-milestone .milestone-banner"));
          const btnBox = box(btn);
          const rocketTopBefore = rocketBox?.top || 0;
          await wait(420);
          const rocketTopAfter = rocket?.getBoundingClientRect().top || 0;
          return {
            phase: document.body.dataset.phase,
            beat: overlay?.dataset.beat || "",
            waiting: overlay?.classList.contains("waiting") || false,
            overlayVisible: Boolean(overlay && !overlay.classList.contains("hidden")),
            banner: banner?.textContent || "",
            continueLabel: btn?.textContent || "",
            continueVisible: Boolean(btn && !btn.classList.contains("hidden")),
            stillAscent: document.body.dataset.phase === "ascent",
            hudInside: inside(hudBox),
            planetInside: inside(planetBox),
            rocketInside: inside(rocketBox),
            bannerInside: inside(bannerBox),
            continueInside: inside(btnBox),
            hudPlanet: overlap(hudBox, planetBox),
            hudRocket: overlap(hudBox, rocketBox),
            hudBanner: overlap(hudBox, bannerBox),
            hudContinue: overlap(hudBox, btnBox),
            planetRocket: overlap(planetBox, rocketBox),
            planetBanner: overlap(planetBox, bannerBox),
            planetContinue: overlap(planetBox, btnBox),
            rocketBanner: overlap(rocketBox, bannerBox),
            rocketContinue: overlap(rocketBox, btnBox),
            bannerContinue: overlap(bannerBox, btnBox),
            planetWidth: planetBox?.width || 0,
            rocketHover: Math.abs(rocketTopAfter - rocketTopBefore) >= 0.5,
            continueBottom: btnBox?.bottom || 0,
            vh: window.innerHeight,
            vw: window.innerWidth,
          };
        })()
      `);
      const noOverlap = !layout.hudPlanet && !layout.hudRocket && !layout.hudBanner && !layout.hudContinue
        && !layout.planetRocket && !layout.planetBanner && !layout.planetContinue
        && !layout.rocketBanner && !layout.rocketContinue && !layout.bannerContinue;
      assert(
        `checkpoint Continue layout stays clear at ${viewport.width}x${viewport.height}`,
        layout.phase === "ascent" && layout.beat === "checkpoint" && layout.waiting && layout.overlayVisible
          && layout.banner === "REACHED JUPITER!" && layout.continueLabel === "CONTINUE" && layout.continueVisible && layout.stillAscent
          && layout.hudInside && layout.planetInside && layout.rocketInside && layout.bannerInside && layout.continueInside
          && noOverlap && layout.planetWidth >= 44 && layout.planetWidth <= 58,
        JSON.stringify(layout),
      );
      await page.close();
    }

    const page = await openPage(debugPort, checkpointUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const prompt = await reachCheckpoint(page, "80");
    const question = QUESTIONS.find((row) => row.prompt === prompt);
    assert("checkpoint continue flow can resolve the live answer", Boolean(question?.answer), prompt);
    const paused = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("answer-input").value = ${JSON.stringify(question?.answer || "")};
        document.getElementById("answer-form").requestSubmit();
        const start = Date.now();
        while (document.getElementById("ascent")?.dataset.beat !== "checkpoint" && Date.now() - start < 5000) await wait(20);
        await wait(1200);
        return {
          phase: document.body.dataset.phase,
          beat: document.getElementById("ascent")?.dataset.beat || "",
          continueVisible: !(document.getElementById("ascent-continue")?.classList.contains("hidden") ?? true),
          banner: document.querySelector("#ascent-milestone .milestone-banner strong")?.textContent || "",
          cruising: document.getElementById("ascent-rocket")?.classList.contains("cruising") || false,
        };
      })()
    `);
    assert("checkpoint ascent pauses on Continue instead of auto-advancing", paused.phase === "ascent" && paused.beat === "checkpoint" && paused.continueVisible && paused.banner === "REACHED JUPITER!" && paused.cruising, JSON.stringify(paused));

    const continued = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const btn = document.getElementById("ascent-continue");
        btn.click();
        btn.click();
        const start = Date.now();
        while (document.body.dataset.phase !== "feedback" && Date.now() - start < 4000) await wait(40);
        const fadeStart = Date.now();
        while (!(document.getElementById("ascent")?.classList.contains("hidden")) && Date.now() - fadeStart < 1500) await wait(40);
        return {
          phase: document.body.dataset.phase,
          headline: document.querySelector(".result-score")?.textContent || "",
          overlayGone: document.getElementById("ascent")?.classList.contains("hidden") ?? false,
          continueHidden: document.getElementById("ascent-continue")?.classList.contains("hidden") ?? false,
          nextEnabled: Boolean(document.getElementById("next-btn")) && !document.getElementById("next-btn").disabled,
        };
      })()
    `);
    assert("Continue advances the checkpoint into the result card", continued.phase === "feedback" && /^\+80/.test(continued.headline) && continued.overlayGone && continued.continueHidden && continued.nextEnabled, JSON.stringify(continued));
    await page.close();

    const keyPage = await openPage(debugPort, checkpointUrl, 20000);
    await keyPage.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await keyPage.evaluate(`localStorage.clear()`);
    await keyPage.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const keyPrompt = await reachCheckpoint(keyPage, "80");
    const keyQuestion = QUESTIONS.find((row) => row.prompt === keyPrompt);
    assert("checkpoint keyboard flow can resolve the live answer", Boolean(keyQuestion?.answer), keyPrompt);
    const keyed = await keyPage.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("answer-input").value = ${JSON.stringify(keyQuestion?.answer || "")};
        document.getElementById("answer-form").requestSubmit();
        const start = Date.now();
        while (document.getElementById("ascent")?.dataset.beat !== "checkpoint" && Date.now() - start < 5000) await wait(20);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        const done = Date.now();
        while (document.body.dataset.phase !== "feedback" && Date.now() - done < 4000) await wait(40);
        return {
          phase: document.body.dataset.phase,
          headline: document.querySelector(".result-score")?.textContent || "",
        };
      })()
    `);
    assert("Enter continues from the checkpoint celebration", keyed.phase === "feedback" && /^\+80/.test(keyed.headline), JSON.stringify(keyed));
    await keyPage.close();

    const cleanupPage = await openPage(debugPort, checkpointUrl, 20000);
    await cleanupPage.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cleanupPage.evaluate(`localStorage.clear()`);
    await cleanupPage.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const cleanupPrompt = await reachCheckpoint(cleanupPage, "80");
    const cleanupQuestion = QUESTIONS.find((row) => row.prompt === cleanupPrompt);
    assert("checkpoint cleanup flow can resolve the live answer", Boolean(cleanupQuestion?.answer), cleanupPrompt);
    const cleaned = await cleanupPage.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("answer-input").value = ${JSON.stringify(cleanupQuestion?.answer || "")};
        document.getElementById("answer-form").requestSubmit();
        const start = Date.now();
        while (document.getElementById("ascent")?.dataset.beat !== "checkpoint" && Date.now() - start < 5000) await wait(20);
        document.getElementById("home-logo")?.click();
        const settle = Date.now();
        while (document.body.dataset.phase === "ascent" && Date.now() - settle < 2500) await wait(40);
        const overlayHidden = document.getElementById("ascent")?.classList.contains("hidden") ?? false;
        const continueHidden = document.getElementById("ascent-continue")?.classList.contains("hidden") ?? false;
        const phase = document.body.dataset.phase;
        const next = document.getElementById("next-btn");
        next?.click();
        const catStart = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
        return {
          overlayHidden,
          continueHidden,
          phaseAfterHome: phase,
          recovered: document.body.dataset.phase === "category" || document.body.dataset.phase === "feedback",
          phase: document.body.dataset.phase,
        };
      })()
    `);
    assert("leaving a checkpoint wait cleans up Continue and never sticks", cleaned.overlayHidden && cleaned.continueHidden && cleaned.phaseAfterHome !== "ascent" && cleaned.recovered, JSON.stringify(cleaned));
    await cleanupPage.close();

    const motionPage = await openPage(debugPort, checkpointUrl, 20000);
    await motionPage.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await motionPage.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await motionPage.evaluate(`localStorage.clear()`);
    await motionPage.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const motionPrompt = await reachCheckpoint(motionPage, "80");
    const motionQuestion = QUESTIONS.find((row) => row.prompt === motionPrompt);
    assert("reduced-motion checkpoint flow can resolve the live answer", Boolean(motionQuestion?.answer), motionPrompt);
    const reduced = await motionPage.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("answer-input").value = ${JSON.stringify(motionQuestion?.answer || "")};
        document.getElementById("answer-form").requestSubmit();
        const start = Date.now();
        while (document.getElementById("ascent")?.dataset.beat !== "checkpoint" && Date.now() - start < 4000) await wait(20);
        const btn = document.getElementById("ascent-continue");
        const planet = document.getElementById("ascent-planet");
        const snapshot = {
          phase: document.body.dataset.phase,
          beat: document.getElementById("ascent")?.dataset.beat || "",
          banner: document.querySelector("#ascent-milestone .milestone-banner strong")?.textContent || "",
          continueVisible: Boolean(btn && !btn.classList.contains("hidden")),
          planetVisible: Boolean(planet && !planet.classList.contains("hidden")),
          reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        };
        btn?.click();
        const done = Date.now();
        while (document.body.dataset.phase !== "feedback" && Date.now() - done < 4000) await wait(40);
        return {
          ...snapshot,
          afterPhase: document.body.dataset.phase,
          headline: document.querySelector(".result-score")?.textContent || "",
        };
      })()
    `);
    assert("reduced motion still shows the checkpoint and Continue", reduced.reduced && reduced.phase === "ascent" && reduced.continueVisible && reduced.planetVisible && reduced.banner === "REACHED JUPITER!", JSON.stringify(reduced));
    assert("reduced-motion Continue still reaches the result card", reduced.afterPhase === "feedback" && /^\+80/.test(reduced.headline), JSON.stringify(reduced));
    await motionPage.close();
  });
} catch (error) {
  assert("checkpoint Continue browser flow completes", false, error.message);
} finally {
  checkpointServer.close();
}

console.log("\n== Miss intermediate layout ==");
const missServer = await startStaticServer();
const { port: missHttpPort } = missServer.address();
const missUrl = `http://127.0.0.1:${missHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const viewports = [
      { width: 390, height: 664, mobile: true },
      { width: 390, height: 844, mobile: true },
      { width: 375, height: 667, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ];
    for (const viewport of viewports) {
      const page = await openPage(debugPort, missUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 350));
      const layout = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          document.querySelector('.fuel[data-value="10"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("skip-btn")?.click();
          const missStart = Date.now();
          while (document.getElementById("ascent")?.dataset.beat !== "miss" && Date.now() - missStart < 4000) await wait(20);
          await wait(220);
          const box = (node) => node?.getBoundingClientRect();
          const inside = (rect) => Boolean(rect && rect.top >= -0.5 && rect.left >= -0.5 && rect.bottom <= window.innerHeight + 0.5 && rect.right <= window.innerWidth + 0.5 && rect.width > 0 && rect.height > 0);
          const overlap = (a, b) => Boolean(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
          const hudBox = box(document.querySelector(".ascent-hud"));
          const rocketBox = box(document.getElementById("ascent-rocket"));
          const bannerBox = box(document.querySelector("#ascent-milestone .ascent-miss"));
          const continueBtn = document.getElementById("ascent-continue");
          return {
            phase: document.body.dataset.phase,
            beat: document.getElementById("ascent")?.dataset.beat || "",
            delta: document.getElementById("ascent-delta")?.textContent || "",
            copy: document.querySelector("#ascent-milestone .ascent-miss strong")?.textContent || "",
            continueHidden: continueBtn?.classList.contains("hidden") ?? true,
            hudInside: inside(hudBox),
            rocketInside: inside(rocketBox),
            bannerInside: inside(bannerBox),
            hudRocket: overlap(hudBox, rocketBox),
            hudBanner: overlap(hudBox, bannerBox),
            rocketBanner: overlap(rocketBox, bannerBox),
            scoreLine: document.getElementById("ascent-score")?.textContent || "",
          };
        })()
      `);
      assert(
        `miss intermediate layout stays clear at ${viewport.width}x${viewport.height}`,
        layout.phase === "ascent" && layout.beat === "miss" && layout.delta === "+0" && layout.copy === "Landed among the stars"
          && layout.continueHidden && layout.hudInside && layout.rocketInside && layout.bannerInside
          && !layout.hudRocket && !layout.hudBanner && !layout.rocketBanner && /0 → 0/.test(layout.scoreLine),
        JSON.stringify(layout),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("miss intermediate layout completes", false, error.message);
} finally {
  missServer.close();
}

console.log("\n== Focus keyboard visualViewport layout ==");
const keyboardServer = await startStaticServer();
const { port: keyboardHttpPort } = keyboardServer.address();
const keyboardUrl = `http://127.0.0.1:${keyboardHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    for (const height of [420, 400, 380, 664, 844]) {
      const page = await openPage(debugPort, keyboardUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const layout = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          document.querySelector('.fuel[data-value="40"]').click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("answer-input")?.focus();
          await wait(80);
          const stage = document.getElementById("stage");
          const skip = document.getElementById("skip-btn");
          const submit = document.querySelector("#answer-form .primary-btn");
          const stageBox = stage.getBoundingClientRect();
          const skipBox = skip.getBoundingClientRect();
          const submitBox = submit.getBoundingClientRect();
          const vh = window.visualViewport?.height || window.innerHeight;
          const inside = (box) => box.top >= -0.5 && box.bottom <= vh + 0.5 && box.left >= -0.5 && box.right <= window.innerWidth + 0.5;
          return {
            height: ${height},
            phase: document.body.dataset.phase,
            compact: document.body.classList.contains("vv-compact") || document.body.classList.contains("keyboard-up"),
            vvHeight: getComputedStyle(document.documentElement).getPropertyValue("--vv-height").trim(),
            stageBottom: stageBox.bottom,
            skipBottom: skipBox.bottom,
            submitBottom: submitBox.bottom,
            stageInside: inside(stageBox),
            skipInside: inside(skipBox),
            submitInside: inside(submitBox),
            bottomRoom: vh - Math.max(stageBox.bottom, skipBox.bottom, submitBox.bottom),
            vh,
          };
        })()
      `);
      const needsCompact = height <= 500;
      assert(
        `focus question card stays fully visible at 390x${height}`,
        layout.phase === "question" && layout.stageInside && layout.skipInside && layout.submitInside && layout.bottomRoom >= 6 && (!needsCompact || layout.compact),
        JSON.stringify(layout),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("focus keyboard visualViewport layout completes", false, error.message);
} finally {
  keyboardServer.close();
}

console.log("\n== iOS visualViewport keyboard pan ==");
const iosKeyboardServer = await startStaticServer();
const { port: iosKeyboardPort } = iosKeyboardServer.address();
const iosKeyboardUrl = `http://127.0.0.1:${iosKeyboardPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const profiles = [
      { width: 390, height: 844, visual: 508, offset: 0 },
      { width: 390, height: 844, visual: 508, offset: 180 },
      { width: 390, height: 844, visual: 508, offset: 336 },
      { width: 375, height: 667, visual: 407, offset: 200 },
      { width: 430, height: 932, visual: 586, offset: 220 },
      { width: 390, height: 664, visual: 364, offset: 160 },
    ];
    for (const profile of profiles) {
      const page = await openPage(debugPort, iosKeyboardUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: profile.width,
        height: profile.height,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const layout = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          document.querySelector('.fuel[data-value="40"]').click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          const input = document.getElementById("answer-input");
          input?.focus();
          const native = window.visualViewport;
          const override = { height: ${profile.visual}, offsetTop: ${profile.offset}, width: ${profile.width} };
          Object.defineProperty(native, "height", { configurable: true, get: () => override.height });
          Object.defineProperty(native, "offsetTop", { configurable: true, get: () => override.offsetTop });
          native.dispatchEvent(new Event("resize"));
          native.dispatchEvent(new Event("scroll"));
          window.scrollTo(0, ${profile.offset});
          await wait(80);
          const visTop = override.offsetTop;
          const visBottom = override.offsetTop + override.height;
          const box = (sel) => document.querySelector(sel).getBoundingClientRect();
          const fully = (sel) => {
            const rect = box(sel);
            return rect.top >= visTop - 1.5 && rect.bottom <= visBottom + 1.5;
          };
          const afterOpen = {
            phase: document.body.dataset.phase,
            locked: document.documentElement.classList.contains("vv-locked"),
            htmlOverflow: getComputedStyle(document.documentElement).overflowY,
            scrollY: window.scrollY,
            vvh: getComputedStyle(document.documentElement).getPropertyValue("--vvh").trim(),
            vvHeight: getComputedStyle(document.documentElement).getPropertyValue("--vv-height").trim(),
            vvOffset: getComputedStyle(document.documentElement).getPropertyValue("--vv-offset-top").trim(),
            prompt: fully(".prompt"),
            timer: fully("#timer"),
            input: fully("#answer-input"),
            mic: fully("#mic-btn"),
            head: fully(".focus-head"),
            appTop: getComputedStyle(document.getElementById("app")).top,
          };
          override.height = 0;
          override.offsetTop = 0;
          native.dispatchEvent(new Event("resize"));
          await wait(40);
          const zeroHeight = getComputedStyle(document.documentElement).getPropertyValue("--vv-height").trim();
          const zeroApp = document.getElementById("app").getBoundingClientRect().height;
          override.height = ${profile.height};
          override.offsetTop = 0;
          native.dispatchEvent(new Event("resize"));
          input?.blur();
          await wait(80);
          return {
            ...afterOpen,
            zeroHeight,
            zeroApp,
            closedHeight: getComputedStyle(document.documentElement).getPropertyValue("--vv-height").trim(),
            closedOffset: getComputedStyle(document.documentElement).getPropertyValue("--vv-offset-top").trim(),
            closedPhase: document.body.dataset.phase,
          };
        })()
      `);
      assert(
        `iOS keyboard pan keeps the question visible at ${profile.width}x${profile.height} offset ${profile.offset}`,
        layout.phase === "question"
          && layout.locked
          && layout.htmlOverflow === "hidden"
          && layout.scrollY === 0
          && layout.vvh === `${profile.height}px`
          && layout.vvHeight === `${profile.visual}px`
          && layout.vvOffset === `${profile.offset}px`
          && layout.prompt && layout.timer && layout.input && layout.mic && layout.head
          && layout.zeroHeight === `${profile.height}px`
          && layout.zeroApp > 100
          && layout.closedPhase === "question",
        JSON.stringify(layout),
      );
      await page.close();
    }

    const desktop = await openPage(debugPort, iosKeyboardUrl, 20000);
    await desktop.send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await desktop.evaluate(`localStorage.clear()`);
    await desktop.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const desktopLayout = await desktop.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("liftoff-btn")?.click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
        document.getElementById("ftue-skip")?.click();
        document.querySelector('.fuel[data-value="40"]').click();
        const qStart = Date.now();
        while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
        document.getElementById("answer-input")?.focus();
        await wait(80);
        const app = document.getElementById("app").getBoundingClientRect();
        const input = document.getElementById("answer-input").getBoundingClientRect();
        return {
          phase: document.body.dataset.phase,
          locked: document.documentElement.classList.contains("vv-locked"),
          appTop: app.top,
          inputVisible: input.top >= 0 && input.bottom <= window.innerHeight,
          promptVisible: document.querySelector(".prompt").getBoundingClientRect().top >= 0,
          mic: Boolean(document.getElementById("mic-btn")),
        };
      })()
    `);
    assert(
      "desktop question layout stays visible with the mic button",
      desktopLayout.phase === "question" && desktopLayout.inputVisible && desktopLayout.promptVisible && desktopLayout.mic && desktopLayout.appTop >= -0.5,
      JSON.stringify(desktopLayout),
    );
    await desktop.close();
  });
} catch (error) {
  assert("iOS visualViewport keyboard pan completes", false, error.message);
} finally {
  iosKeyboardServer.close();
}

console.log("\n== Wager screen category, radar, and landed hold ==");
const wagerUiServer = await startStaticServer();
const { port: wagerUiHttpPort } = wagerUiServer.address();
const wagerUiUrl = `http://127.0.0.1:${wagerUiHttpPort}/plutonium/`;
const wagerViewports = [
  { width: 320, height: 568, mobile: true },
  { width: 390, height: 664, mobile: true },
  { width: 390, height: 844, mobile: true },
  { width: 375, height: 667, mobile: true },
  { width: 430, height: 932, mobile: true },
  { width: 1280, height: 800, mobile: false },
];
try {
  await withChrome(async (debugPort) => {
    for (const viewport of wagerViewports) {
      const page = await openPage(debugPort, wagerUiUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const layout = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          await wait(80);
          const stage = document.getElementById("stage");
          const eyebrow = document.querySelector(".eyebrow");
          const title = document.querySelector(".sector-title");
          const radar = document.getElementById("radar");
          const tray = document.getElementById("chip-tray");
          const reel = document.getElementById("reel-window");
          const bezel = document.querySelector(".reel-bezel");
          const split = document.querySelector(".radar-split");
          const status = document.getElementById("stage-status");
          const idle = document.querySelector(".radar-face.idle strong");
          const vh = window.visualViewport?.height || window.innerHeight;
          const vw = window.innerWidth;
          const box = (node) => node.getBoundingClientRect();
          const inside = (node) => {
            const rect = box(node);
            return rect.left >= -0.5 && rect.right <= vw + 0.5 && rect.top >= -0.5 && rect.bottom <= vh + 0.5;
          };
          const overflows = (node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1;
          const titleStyle = getComputedStyle(title);
          const eyebrowStyle = getComputedStyle(eyebrow);
          const originalTitle = title.textContent;
          const longNames = ["SCIENCE & TECH", "WORLD HISTORY", "POP CULTURE", "GEOGRAPHY", "BEFORE & AFTER", "MOVIES & TV"];
          const longFits = longNames.map((name) => {
            title.textContent = name;
            const rect = box(title);
            return {
              name,
              fits: rect.left >= box(stage).left - 0.5 && rect.right <= box(stage).right + 0.5 && !overflows(title),
              width: rect.width,
              height: rect.height,
            };
          });
          title.textContent = originalTitle;
          const inkCenter = (node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const rect = range.getBoundingClientRect();
            return (rect.left + rect.right) / 2;
          };
          const titleBox = box(title);
          const eyebrowInkCenter = inkCenter(eyebrow);
          const titleInkCenter = inkCenter(title);
          const stageBox = box(stage);
          const radarBox = box(radar);
          const trayBox = box(tray);
          const reelBox = box(reel);
          const bezelBox = bezel ? box(bezel) : null;
          const splitBox = split ? box(split) : null;
          const statusBox = status ? box(status) : null;
          const statusStyle = status ? getComputedStyle(status) : null;
          const splitStyle = split ? getComputedStyle(split) : null;
          const bezelStyle = bezel ? getComputedStyle(bezel) : null;
          const splitCounts = {
            easy: Number(document.querySelector(".radar-split-item.easy em")?.textContent),
            medium: Number(document.querySelector(".radar-split-item.medium em")?.textContent),
            hard: Number(document.querySelector(".radar-split-item.hard em")?.textContent),
          };
          const hardZero = document.querySelector(".radar-split-item.hard")?.classList.contains("is-zero") || false;
          const radarHtml = document.getElementById("radar")?.innerHTML || "";
          const leakAttrs = [...document.querySelectorAll("#radar [data-difficulty], #radar [data-round], #radar [data-order], #stage [data-difficulty]")].map((node) => node.outerHTML);
          const progress = document.getElementById("run-progress");
          const progressBox = progress ? box(progress) : null;
          const stackedBoxes = [...document.querySelectorAll("#app > .run-progress, #app > .stage")];
          const bodyBox = box(document.getElementById("stage-body"));
          const fuelHeights = [...document.querySelectorAll(".fuel")].map((node) => box(node).height);
          const availableBelowHeader = Math.max(1, vh - (progressBox ? progressBox.bottom : 0));
          return {
            phase: document.body.dataset.phase,
            category: originalTitle,
            stageTop: stageBox.top,
            stageBottom: stageBox.bottom,
            stageHeight: stageBox.height,
            fillBelowHeader: stageBox.height / availableBelowHeader,
            bottomGap: vh - stageBox.bottom,
            trayTop: trayBox.top,
            trayInLowerHalf: trayBox.top >= vh * 0.52,
            minFuelHeight: fuelHeights.length ? Math.min(...fuelHeights) : 0,
            bodyAboveRadar: bodyBox.bottom <= radarBox.top + 1,
            spinnerBelowContent: bodyBox.bottom <= radarBox.top + 1 && radarBox.bottom <= trayBox.top + 1,
            eyebrow: eyebrow?.textContent || "",
            titleAlign: titleStyle.textAlign,
            eyebrowAlign: eyebrowStyle.textAlign,
            titleSize: parseFloat(titleStyle.fontSize),
            titleCentered: Math.abs((titleBox.left + titleBox.right) / 2 - (stageBox.left + stageBox.right) / 2) <= 2,
            eyebrowTitleDelta: Math.abs(eyebrowInkCenter - titleInkCenter),
            eyebrowCenteredOnTitle: Math.abs(eyebrowInkCenter - titleInkCenter) <= 1,
            idleText: idle?.textContent || "",
            idleCentered: idle ? Math.abs((box(idle).left + box(idle).right) / 2 - (reelBox.left + reelBox.right) / 2) <= 3 : false,
            radarReadyGone: !/RADAR READY/i.test(document.body.innerText),
            reelHeight: reelBox.height,
            badgeSize: parseFloat(getComputedStyle(document.querySelector(".radar-badge") || idle).fontSize) || 0,
            idleSize: idle ? parseFloat(getComputedStyle(idle).fontSize) : 0,
            splitCounts,
            hardZero,
            splitInside: Boolean(splitBox && splitBox.left >= reelBox.left - 0.5 && splitBox.right <= reelBox.right + 0.5 && splitBox.top >= reelBox.top - 0.5 && splitBox.bottom <= reelBox.bottom + 0.5),
            splitUnclipped: Boolean(split && split.scrollWidth <= split.clientWidth + 1 && reel.scrollWidth <= reel.clientWidth + 1),
            splitSingleRow: Boolean(splitBox && splitBox.height <= 22),
            splitRightAligned: Boolean(splitBox && reelBox && Math.abs(reelBox.right - splitBox.right) <= 10 && splitBox.left > (reelBox.left + reelBox.right) / 2),
            splitClearOfIdle: Boolean(idle && splitBox && box(idle).right <= splitBox.left - 2),
            splitHasNoWords: !/EASY|MED|HARD/.test(split?.textContent || ""),
            leakAttrs,
            radarHasOrderList: /easy,\s*easy|medium,\s*medium|hard,\s*hard/.test(radarHtml) || /data-difficulty=/.test(radarHtml),
            stageInside: inside(stage),
            radarInside: inside(radar) && stage.contains(radar),
            trayInside: inside(tray) && stage.contains(tray),
            titleInside: inside(title),
            noHorizontalOverflow: document.documentElement.scrollWidth <= vw + 1 && document.body.scrollWidth <= vw + 1,
            noVerticalScroll: document.documentElement.scrollHeight <= vh + 1,
            categoryAboveRadar: titleBox.bottom <= radarBox.top + 1,
            radarAboveTray: radarBox.bottom <= trayBox.top + 1,
            telemetryGone: !document.querySelector(".telemetry") && !document.querySelector(".flight-deck"),
            oneStageCard: stackedBoxes.length === 2 && progressBox && progressBox.bottom <= stageBox.top + 1,
            countsGoneFromProgress: !document.getElementById("counts") && !progress?.querySelector(".hazards"),
            spinnerNoWrap: bezelStyle?.flexWrap === "nowrap" && splitStyle?.flexWrap === "nowrap",
            progressUnclipped: Boolean(progress && progress.scrollWidth <= progress.clientWidth + 1),
            statusInProgress: Boolean(status && progress?.contains(status)),
            statusBorderless: Boolean(statusStyle && statusStyle.borderTopWidth === "0px" && statusStyle.backgroundColor === "rgba(0, 0, 0, 0)" && statusBox && progressBox && statusBox.top >= progressBox.top - 1 && statusBox.bottom <= stageBox.top + 1),
            statusText: status?.textContent.replace(/\\s+/g, " ").trim() || "",
            longFits,
            vh,
            vw,
          };
        })()
      `);
      const label = `${viewport.width}x${viewport.height}`;
      assert(`wager category is centered and prominent at ${label}`, layout.phase === "category" && layout.titleAlign === "center" && layout.eyebrowAlign === "center" && layout.titleCentered && layout.eyebrowCenteredOnTitle && layout.titleSize >= 16, JSON.stringify(layout));
      const todaySplit = RAMPS[weekdayIndex(nyToday())];
      assert(`idle radar shows ??? instead of RADAR READY at ${label}`, layout.idleText === "???" && layout.idleCentered && layout.radarReadyGone && layout.idleSize >= 12, JSON.stringify(layout));
      assert(`idle spinner shows today's remaining difficulty counts at ${label}`, layout.splitCounts.easy === todaySplit.easy && layout.splitCounts.medium === todaySplit.medium && layout.splitCounts.hard === todaySplit.hard && layout.splitInside && layout.splitUnclipped && layout.splitSingleRow && layout.splitRightAligned && layout.splitClearOfIdle && layout.splitHasNoWords && layout.hardZero === (todaySplit.hard === 0) && !layout.radarHasOrderList && layout.leakAttrs.length === 0, JSON.stringify({ layout, todaySplit }));
      assert(`difficulty spinner sits below the category and above the wager grid at ${label}`, layout.reelHeight >= 40 && layout.categoryAboveRadar && layout.radarAboveTray && layout.radarInside && layout.trayInside, JSON.stringify(layout));
      assert(`wager layout stays unclipped without overflow at ${label}`, layout.stageInside && layout.titleInside && layout.noHorizontalOverflow && layout.longFits.every((row) => row.fits), JSON.stringify(layout));
      assert(`gameplay keeps run progress above one stage card at ${label}`, layout.telemetryGone && layout.oneStageCard && layout.statusInProgress, JSON.stringify(layout));
      assert(`idle spinner keeps remaining counts on one crisp row at ${label}`, layout.countsGoneFromProgress && layout.spinnerNoWrap && layout.progressUnclipped && layout.splitUnclipped, JSON.stringify(layout));
      assert(`run progress line stays lightweight and live at ${label}`, layout.statusBorderless && /RUN [1-8]\/8/.test(layout.statusText) && /\/ 360/.test(layout.statusText), JSON.stringify(layout));
      if (viewport.width === 390 && viewport.height === 664) {
        assert("390x664 wager buttons stay above the fold without scrolling", layout.trayInside && layout.stageInside && layout.noVerticalScroll && layout.reelHeight <= 42, JSON.stringify(layout));
        assert("390x664 wager stage fills the compact viewport without clipping", layout.fillBelowHeader >= 0.8 && layout.bottomGap <= 16 && layout.spinnerBelowContent && layout.minFuelHeight >= 40, JSON.stringify(layout));
      }
      if (viewport.width === 390 && viewport.height === 844) {
        assert("390x844 wager stage fills the tall mobile viewport", layout.fillBelowHeader >= 0.8 && layout.stageHeight / layout.vh >= 0.75 && layout.bottomGap <= 20 && layout.bottomGap >= 0, JSON.stringify(layout));
        assert("390x844 wager buttons sit in the lower thumb zone without overflow", layout.trayInside && layout.trayInLowerHalf && layout.noVerticalScroll && layout.minFuelHeight >= 48 && layout.spinnerBelowContent, JSON.stringify(layout));
      }
      if (viewport.width === 1280 && viewport.height === 800) {
        assert("1280x800 wager stage stays a full-height centered column", layout.fillBelowHeader >= 0.75 && layout.bottomGap <= 20 && layout.spinnerBelowContent && layout.stageInside, JSON.stringify(layout));
      }
      await page.close();
    }

    for (const viewport of [
      { width: 390, height: 664, mobile: true },
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ]) {
      const page = await openPage(debugPort, wagerUiUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const feedback = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          const wagerStage = document.getElementById("stage").getBoundingClientRect();
          document.querySelector('.fuel[data-value="40"]').click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("skip-btn")?.click();
          const fStart = Date.now();
          while (Date.now() - fStart < 9000) {
            const ascent = document.getElementById("ascent");
            const cont = document.getElementById("ascent-continue");
            if (cont && !cont.classList.contains("hidden") && !cont.disabled) cont.click();
            if (document.body.dataset.phase === "feedback" && (ascent?.classList.contains("hidden") ?? true) && document.getElementById("next-btn")) break;
            await wait(40);
          }
          await wait(180);
          const box = (node) => node.getBoundingClientRect();
          const stage = document.getElementById("stage");
          const body = document.getElementById("stage-body");
          const radar = document.getElementById("radar");
          const tray = document.getElementById("chip-tray");
          const stageBox = box(stage);
          const bodyBox = box(body);
          const radarBox = box(radar);
          const trayBox = box(tray);
          const vh = window.visualViewport?.height || window.innerHeight;
          return {
            phase: document.body.dataset.phase,
            headline: document.querySelector(".result-score")?.textContent || "",
            wagerStageTop: wagerStage.top,
            wagerStageBottom: wagerStage.bottom,
            wagerStageHeight: wagerStage.height,
            stageTop: stageBox.top,
            stageBottom: stageBox.bottom,
            stageHeight: stageBox.height,
            sameCardHeight: Math.abs(stageBox.height - wagerStage.height) <= 2 && Math.abs(stageBox.top - wagerStage.top) <= 2 && Math.abs(stageBox.bottom - wagerStage.bottom) <= 2,
            bodyAboveRadar: bodyBox.bottom <= radarBox.top + 1,
            radarAboveTray: radarBox.bottom <= trayBox.top + 1,
            spinnerBelowContent: bodyBox.bottom <= radarBox.top + 1 && radarBox.bottom <= trayBox.top + 1,
            fillRatio: stageBox.height / vh,
            bottomGap: vh - stageBox.bottom,
            trayInside: trayBox.bottom <= vh + 1 && trayBox.top >= 0,
            noVerticalScroll: document.documentElement.scrollHeight <= vh + 1,
            vh,
          };
        })()
      `);
      const label = `${viewport.width}x${viewport.height}`;
      assert(
        `feedback stage matches the wager card geometry at ${label}`,
        feedback.phase === "feedback" && /SKIPPED/.test(feedback.headline) && feedback.sameCardHeight && feedback.fillRatio >= 0.75 && feedback.bottomGap <= 20,
        JSON.stringify(feedback),
      );
      assert(
        `feedback spinner stays below the result and above the wager tray at ${label}`,
        feedback.spinnerBelowContent && feedback.bodyAboveRadar && feedback.radarAboveTray && feedback.trayInside && feedback.noVerticalScroll,
        JSON.stringify(feedback),
      );
      await page.close();
    }

    const holdPage = await openPage(debugPort, wagerUiUrl, 20000);
    await holdPage.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 664,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await holdPage.evaluate(`localStorage.clear()`);
    await holdPage.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const hold = await holdPage.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("liftoff-btn")?.click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
        document.getElementById("ftue-skip")?.click();
        document.querySelector('.fuel[data-value="40"]').click();
        const spinStart = Date.now();
        while (!document.querySelector(".reel-window.landed") && Date.now() - spinStart < 4000) await wait(20);
        const landedAt = Date.now();
        const landedBadge = document.querySelector(".radar-badge")?.textContent || "";
        const landedPhase = document.body.dataset.phase;
        const fuelsDisabled = [...document.querySelectorAll(".fuel")].every((btn) => btn.disabled);
        const highlighted = document.getElementById("reel-window")?.classList.contains("landed") || false;
        while (document.body.dataset.phase !== "question" && Date.now() - landedAt < 2500) await wait(20);
        const questionAt = Date.now();
        return {
          landedBadge,
          landedPhase,
          fuelsDisabled,
          highlighted,
          holdMs: questionAt - landedAt,
          questionPhase: document.body.dataset.phase,
        };
      })()
    `);
    assert("spin lands on EASY MEDIUM or HARD with a locked-in highlight", /^(EASY|MEDIUM|HARD)$/.test(hold.landedBadge) && hold.landedPhase === "spinning" && hold.highlighted, JSON.stringify(hold));
    assert("landed difficulty holds about 750ms before the question", hold.questionPhase === "question" && hold.holdMs >= 650 && hold.holdMs <= 1100, JSON.stringify(hold));
    assert("wager buttons stay disabled during the landed hold", hold.fuelsDisabled, JSON.stringify(hold));
    await holdPage.close();

    const spinViewports = [
      { width: 1280, height: 800, mobile: false, reducedMotion: false },
      { width: 390, height: 664, mobile: true, reducedMotion: false },
      { width: 390, height: 844, mobile: true, reducedMotion: false },
      { width: 1280, height: 800, mobile: false, reducedMotion: true },
    ];
    for (const viewport of spinViewports) {
      const spinPage = await openPage(debugPort, wagerUiUrl, 20000);
      await spinPage.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      if (viewport.reducedMotion) {
        await spinPage.send("Emulation.setEmulatedMedia", {
          features: [{ name: "prefers-reduced-motion", value: "reduce" }],
        });
      }
      await spinPage.evaluate(`localStorage.clear()`);
      await spinPage.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 300));
      await spinPage.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          await wait(80);
        })()
      `);
      const fuelBox = await spinPage.evaluate(`
        (() => {
          const btn = document.querySelector('.fuel[data-value="40"]');
          const box = btn.getBoundingClientRect();
          return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        })()
      `);
      await spinPage.send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: fuelBox.x,
        y: fuelBox.y,
        button: "left",
        clickCount: 1,
      });
      await spinPage.send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: fuelBox.x,
        y: fuelBox.y,
        button: "left",
        clickCount: 1,
      });
      const spin = await spinPage.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const read = () => {
            const strip = document.getElementById("reel-strip");
            const win = document.getElementById("reel-window");
            const style = strip ? getComputedStyle(strip) : null;
            const winBox = win?.getBoundingClientRect();
            const symbols = [...(strip?.querySelectorAll(".reel-symbol") || [])];
            let visible = "";
            let offset = 0;
            const matrix = style?.transform || "none";
            const match = /matrix\\(([^)]+)\\)/.exec(matrix);
            if (match) offset = Number(match[1].split(",")[5]) || 0;
            if (winBox) {
              for (const symbol of symbols) {
                const box = symbol.getBoundingClientRect();
                const overlap = Math.min(box.bottom, winBox.bottom) - Math.max(box.top, winBox.top);
                if (overlap > winBox.height * 0.45) {
                  visible = symbol.querySelector(".radar-badge, strong")?.textContent || "";
                  break;
                }
              }
            }
            return {
              phase: document.body.dataset.phase,
              locked: Boolean(win?.classList.contains("locked")),
              landed: Boolean(win?.classList.contains("landed")),
              symbolCount: symbols.length,
              offset,
              computed: matrix,
              visible,
              reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
            };
          };
          const samples = [];
          const start = Date.now();
          while (Date.now() - start < 3800) {
            samples.push({ t: Date.now() - start, ...read() });
            if (document.body.dataset.phase === "question" && samples.length > 10) break;
            await wait(50);
          }
          const mid = samples.filter((row) => row.phase === "spinning" && !row.landed && row.symbolCount >= 20 && row.t >= 180 && row.t <= 1600);
          const offsets = [...new Set(mid.map((row) => Math.round(row.offset)))];
          const visibles = [...new Set(mid.map((row) => row.visible).filter(Boolean))];
          const unlocked = mid.length > 0 && mid.every((row) => !row.locked && row.computed !== "none");
          const landed = samples.find((row) => row.landed);
          const question = samples.find((row) => row.phase === "question");
          return {
            reduced: samples[0]?.reduced || false,
            midCount: mid.length,
            offsets,
            visibles,
            unlocked,
            landedBadge: landed?.visible || "",
            landedPhase: landed?.phase || "",
            questionPhase: question?.phase || document.body.dataset.phase,
            firstMid: mid[0] || null,
            laterMid: mid[Math.min(4, mid.length - 1)] || null,
          };
        })()
      `);
      const label = `${viewport.width}x${viewport.height}${viewport.reducedMotion ? " reduced-motion" : ""}`;
      assert(
        `difficulty reel visibly cycles through multiple positions at ${label}`,
        spin.midCount >= 6 && spin.unlocked && spin.offsets.length >= 4 && spin.visibles.length >= 2 && spin.visibles.every((value) => /^(EASY|MEDIUM|HARD)$/.test(value)),
        JSON.stringify(spin),
      );
      assert(
        `difficulty reel lands and starts the question at ${label}`,
        /^(EASY|MEDIUM|HARD)$/.test(spin.landedBadge) && spin.landedPhase === "spinning" && spin.questionPhase === "question",
        JSON.stringify(spin),
      );
      if (viewport.reducedMotion) {
        assert(`reduced-motion users still see the difficulty reel spin at ${label}`, spin.reduced && spin.unlocked && spin.visibles.length >= 2, JSON.stringify(spin));
      } else {
        assert(`normal motion stays enabled for the difficulty reel at ${label}`, spin.reduced === false, JSON.stringify(spin));
      }
      await spinPage.close();
    }
  });
} catch (error) {
  assert("wager screen category and radar browser flow completes", false, error.message);
} finally {
  wagerUiServer.close();
}

console.log("\n== Focus difficulty and wager badge ==");
const badgeServer = await startStaticServer();
const { port: badgeHttpPort } = badgeServer.address();
const badgeUrl = `http://127.0.0.1:${badgeHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, badgeUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("liftoff-btn")?.click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
        document.getElementById("ftue-skip")?.click();
      })()
    `);

    const seen = { easy: false, medium: false, hard: false };
    const wagers = [10, 20, 30, 40, 50, 60, 70, 80];
    for (let round = 0; round < 8; round += 1) {
      const snapshot = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const catStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
          const fuel = document.querySelector('.fuel[data-value="${wagers[round]}"]');
          fuel?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          const badge = document.getElementById("focus-wager");
          const timer = document.getElementById("timer");
          const prompt = document.querySelector(".prompt");
          const skip = document.getElementById("skip-btn");
          const submit = document.querySelector("#answer-form .primary-btn");
          const stage = document.getElementById("stage");
          const box = (node) => node?.getBoundingClientRect();
          const overlap = (a, b) => Boolean(a && b && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5);
          const badgeBox = box(badge);
          const timerBox = box(timer);
          const promptBox = box(prompt);
          const skipBox = box(skip);
          const submitBox = box(submit);
          const stageBox = box(stage);
          const headBox = box(document.querySelector(".focus-head"));
          return {
            phase: document.body.dataset.phase,
            prompt: prompt?.textContent || "",
            text: badge?.textContent || "",
            difficulty: badge?.dataset.difficulty || "",
            wager: Number(badge?.dataset.wager || 0),
            className: badge?.className || "",
            visible: Boolean(badgeBox && badgeBox.width > 8 && badgeBox.height > 8),
            inTopRight: Boolean(badgeBox && stageBox && badgeBox.right <= stageBox.right + 1 && badgeBox.top >= stageBox.top - 1 && badgeBox.left > stageBox.left + stageBox.width * 0.45),
            sameRow: Boolean(badgeBox && timerBox && Math.abs((badgeBox.top + badgeBox.bottom) / 2 - (timerBox.top + timerBox.bottom) / 2) <= 8),
            headHeight: headBox?.height || 0,
            timerHeight: timerBox?.height || 0,
            overlapTimer: overlap(badgeBox, timerBox),
            overlapPrompt: overlap(badgeBox, promptBox),
            overlapSkip: overlap(badgeBox, skipBox),
            overlapSubmit: overlap(badgeBox, submitBox),
            skipInside: Boolean(skipBox && skipBox.bottom <= (window.visualViewport?.height || window.innerHeight) + 0.5),
            submitInside: Boolean(submitBox && submitBox.bottom <= (window.visualViewport?.height || window.innerHeight) + 0.5),
          };
        })()
      `);
      const live = QUESTIONS.find((row) => row.prompt === snapshot.prompt);
      const expectedDifficulty = live?.difficulty || "";
      const expectedText = `${String(expectedDifficulty).toUpperCase()} · ${wagers[round]} PTS`;
      assert(
        `round ${round + 1} focus badge shows ${expectedText}`,
        snapshot.phase === "question" && snapshot.text === expectedText && snapshot.difficulty === expectedDifficulty && snapshot.wager === wagers[round] && snapshot.className.includes(expectedDifficulty),
        JSON.stringify({ snapshot, expectedDifficulty, expectedText }),
      );
      assert(
        `round ${round + 1} focus badge stays visible with zero overlap`,
        snapshot.visible && snapshot.inTopRight && snapshot.sameRow && !snapshot.overlapTimer && !snapshot.overlapPrompt && !snapshot.overlapSkip && !snapshot.overlapSubmit && snapshot.skipInside && snapshot.submitInside && snapshot.headHeight <= snapshot.timerHeight + 10,
        JSON.stringify(snapshot),
      );
      if (expectedDifficulty === "easy" || expectedDifficulty === "medium" || expectedDifficulty === "hard") {
        seen[expectedDifficulty] = true;
      }
      await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("skip-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - start < 7000) await wait(40);
          document.getElementById("next-btn")?.click();
          if (${round} >= 7) {
            const endWait = Date.now();
            while (document.body.dataset.phase !== "results" && Date.now() - endWait < 4000) await wait(40);
          }
        })()
      `);
    }
    const todayBoard = buildBoard({ date: nyToday(), bank: QUESTIONS });
    const todayHasHard = todayBoard.difficulties.includes("hard");
    assert(
      "focus badge appears for every difficulty on today's board",
      seen.easy && seen.medium && (!todayHasHard || seen.hard) && (todayHasHard || !seen.hard),
      JSON.stringify({ seen, todayHasHard, difficulties: todayBoard.difficulties }),
    );
    await page.close();

    const viewports = [
      { width: 390, height: 380, mobile: true },
      { width: 390, height: 400, mobile: true },
      { width: 390, height: 664, mobile: true },
      { width: 390, height: 844, mobile: true },
      { width: 1280, height: 800, mobile: false },
    ];
    for (const viewport of viewports) {
      const layoutPage = await openPage(debugPort, badgeUrl, 20000);
      await layoutPage.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      await layoutPage.evaluate(`localStorage.clear()`);
      await layoutPage.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const layout = await layoutPage.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          document.getElementById("ftue-skip")?.click();
          document.querySelector('.fuel[data-value="60"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("answer-input")?.focus();
          await wait(80);
          const badge = document.getElementById("focus-wager");
          const timer = document.getElementById("timer");
          const prompt = document.querySelector(".prompt");
          const skip = document.getElementById("skip-btn");
          const submit = document.querySelector("#answer-form .primary-btn");
          const stage = document.getElementById("stage");
          const box = (node) => node?.getBoundingClientRect();
          const overlap = (a, b) => Boolean(a && b && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5);
          const badgeBox = box(badge);
          const timerBox = box(timer);
          const promptBox = box(prompt);
          const skipBox = box(skip);
          const submitBox = box(submit);
          const stageBox = box(stage);
          const vh = window.visualViewport?.height || window.innerHeight;
          const inside = (rect) => Boolean(rect && rect.top >= -0.5 && rect.bottom <= vh + 0.5 && rect.left >= -0.5 && rect.right <= window.innerWidth + 0.5);
          return {
            phase: document.body.dataset.phase,
            text: badge?.textContent || "",
            difficulty: badge?.dataset.difficulty || "",
            wager: Number(badge?.dataset.wager || 0),
            badgeInside: inside(badgeBox),
            timerInside: inside(timerBox),
            promptInside: inside(promptBox),
            skipInside: inside(skipBox),
            submitInside: inside(submitBox),
            stageInside: inside(stageBox),
            inTopRight: Boolean(badgeBox && stageBox && badgeBox.right <= stageBox.right + 1 && badgeBox.left > stageBox.left + stageBox.width * 0.42),
            sameRow: Boolean(badgeBox && timerBox && Math.abs((badgeBox.top + badgeBox.bottom) / 2 - (timerBox.top + timerBox.bottom) / 2) <= 8),
            overlapTimer: overlap(badgeBox, timerBox),
            overlapPrompt: overlap(badgeBox, promptBox),
            overlapSkip: overlap(badgeBox, skipBox),
            overlapSubmit: overlap(badgeBox, submitBox),
            badgeClipped: Boolean(badge && (badge.scrollWidth > badge.clientWidth + 1 || badge.scrollHeight > badge.clientHeight + 1)),
            bottomRoom: vh - Math.max(stageBox?.bottom || 0, skipBox?.bottom || 0, submitBox?.bottom || 0),
            vh,
          };
        })()
      `);
      const label = `${viewport.width}x${viewport.height}`;
      assert(
        `focus difficulty badge stays compact and unclipped at ${label}`,
        layout.phase === "question" && /^(EASY|MEDIUM|HARD) · 60 PTS$/.test(layout.text) && layout.wager === 60 && layout.badgeInside && layout.timerInside && layout.promptInside && layout.skipInside && layout.submitInside && layout.stageInside && layout.inTopRight && layout.sameRow && !layout.overlapTimer && !layout.overlapPrompt && !layout.overlapSkip && !layout.overlapSubmit && !layout.badgeClipped && layout.bottomRoom >= 6,
        JSON.stringify(layout),
      );
      await layoutPage.close();
    }
  });
} catch (error) {
  assert("focus difficulty and wager badge flow completes", false, error.message);
} finally {
  badgeServer.close();
}

console.log("\n== Final question answer reveal ==");
const finaleSkipServer = await startStaticServer();
const { port: finaleSkipPort } = finaleSkipServer.address();
const finaleSkipUrl = `http://127.0.0.1:${finaleSkipPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const date = nyToday();
    const board = buildBoard({ date, bank: QUESTIONS });
    const prior = board.rounds.slice(0, 7).map((round, index) => ({
      round: index + 1,
      category: round.category,
      difficulty: round.difficulty,
      wager: [10, 20, 30, 40, 50, 60, 70][index],
      typed: "(skipped)",
      answer: round.question.answer,
      correct: false,
      fuzzy: false,
      delta: 0,
      skipped: true,
      timedOut: false,
      funFact: round.question.funFact,
    }));
    const lastQuestion = board.rounds[7].question;

    async function seedLastRound(page) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await page.evaluate(`location.href = ${JSON.stringify(`http://127.0.0.1:${finaleSkipPort}/`)}`);
      await new Promise((resolve) => setTimeout(resolve, 400));
      await page.evaluate(`
        (() => {
          localStorage.clear();
          localStorage.setItem("plutonium_ftue_seen_v1", "1");
          localStorage.setItem("make-it-to-pluto-v1", JSON.stringify({
            dailyDate: ${JSON.stringify(date)},
            dailyStarted: true,
            dailyProgress: {
              date: ${JSON.stringify(date)},
              roundIndex: 7,
              phase: "category",
              selectedChip: null,
              usedChips: [10, 20, 30, 40, 50, 60, 70],
              score: 0,
              displayScore: 0,
              hits: 0,
              results: ${JSON.stringify(prior)},
              spunCount: 7,
              lockedDifficulty: null,
              questionId: null,
              questionStartedAt: 0,
              questionLimitMs: 0,
            },
          }));
        })()
      `);
      await page.send("Page.navigate", { url: finaleSkipUrl });
      await new Promise((resolve) => setTimeout(resolve, 350));
    }

    const readReveal = `({
        phase: document.body.dataset.phase,
        headline: document.querySelector(".result-score")?.textContent || "",
        plusZero: document.querySelector(".result-delta")?.textContent || "",
        answer: document.querySelector(".answer-line b")?.textContent || "",
        fact: document.querySelector(".fact")?.textContent || "",
        button: document.getElementById("next-btn")?.textContent || "",
        log: document.querySelector(".flight-log .eyebrow")?.textContent || "",
        closeSpelling: /close[\\s·—-]*spelling[\\s·—-]*accepted/i.test(document.body.innerText || ""),
        store: JSON.parse(localStorage.getItem("make-it-to-pluto-v1") || "{}"),
        scorePosted: JSON.parse(localStorage.getItem("plutonium_daily_score_v1") || "{}"),
        streak: JSON.parse(localStorage.getItem("plutonium_streak_v1") || "{}"),
      })`;

    {
      const page = await openPage(debugPort, finaleSkipUrl, 20000);
      await seedLastRound(page);
      const skipped = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("ftue-skip")?.click();
          const catStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
          document.querySelector('.fuel[data-value="80"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("skip-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - start < 7000) await wait(40);
          const fadeStart = Date.now();
          while (!(document.getElementById("ascent")?.classList.contains("hidden") ?? true) && Date.now() - fadeStart < 1500) await wait(40);
          return ${readReveal};
        })()
      `);
      assert(
        "the eighth question shows the answer reveal with CONTINUE instead of jumping to the Journey Log",
        skipped.phase === "feedback"
          && skipped.headline === "SKIPPED"
          && skipped.plusZero === "+0 PTS"
          && skipped.answer === lastQuestion.answer
          && skipped.button === "CONTINUE"
          && !skipped.log
          && !skipped.closeSpelling
          && skipped.store?.dailyProgress?.phase === "feedback"
          && skipped.store?.dailyProgress?.results?.length === 8
          && !skipped.store?.dailyResult
          && !(skipped.streak?.currentStreak > 0),
        JSON.stringify(skipped),
      );

      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 400));
      const refreshed = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const start = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - start < 5000) await wait(40);
          return ${readReveal};
        })()
      `);
      assert(
        "refresh on the last reveal restores that page instead of losing the run or skipping ahead",
        refreshed.phase === "feedback"
          && refreshed.headline === "SKIPPED"
          && refreshed.answer === lastQuestion.answer
          && refreshed.button === "CONTINUE"
          && !refreshed.log
          && refreshed.store?.dailyProgress?.results?.length === 8
          && !refreshed.store?.dailyResult,
        JSON.stringify(refreshed),
      );

      const continued = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("next-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "results" && Date.now() - start < 5000) await wait(40);
          await wait(400);
          return {
            phase: document.body.dataset.phase,
            log: document.querySelector(".flight-log .eyebrow")?.textContent || "",
            ship: Boolean(document.getElementById("ship")),
            map: Boolean(document.getElementById("solar-svg")),
            nextBtn: Boolean(document.getElementById("next-btn")),
            store: JSON.parse(localStorage.getItem("make-it-to-pluto-v1") || "{}"),
            streak: JSON.parse(localStorage.getItem("plutonium_streak_v1") || "{}"),
          };
        })()
      `);
      assert(
        "tapping CONTINUE after the last reveal opens the Journey Log once",
        continued.phase === "results"
          && continued.log === "JOURNEY LOG"
          && continued.ship
          && continued.map
          && !continued.nextBtn
          && continued.store?.dailyResult?.results?.length === 8
          && continued.streak?.currentStreak === 1,
        JSON.stringify(continued),
      );
      await seedLastRound(page);
      const hit = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("ftue-skip")?.click();
          const catStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
          document.querySelector('.fuel[data-value="80"]')?.click();
          const qStart = Date.now();
          while ((document.body.dataset.phase !== "question" || !document.getElementById("answer-input")) && Date.now() - qStart < 6000) await wait(40);
          const input = document.getElementById("answer-input");
          if (!input) throw new Error("last-question answer input missing: " + document.body.dataset.phase);
          input.value = ${JSON.stringify(lastQuestion.answer)};
          document.getElementById("answer-form").requestSubmit();
          const start = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - start < 8000) {
            const cont = document.getElementById("ascent-continue");
            if (cont && !cont.classList.contains("hidden") && !cont.disabled) cont.click();
            await wait(40);
          }
          return ${readReveal};
        })()
      `);
      assert(
        "a correct last answer shows the green points reveal and CONTINUE",
        hit.phase === "feedback" && hit.headline === "+80" && hit.answer === lastQuestion.answer && hit.button === "CONTINUE" && !hit.log && !hit.closeSpelling,
        JSON.stringify(hit),
      );
      await seedLastRound(page);
      await page.evaluate(`window.PLUTONIUM_QUESTION_MS = 900`);
      const timed = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("ftue-skip")?.click();
          const catStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
          document.querySelector('.fuel[data-value="80"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          const start = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - start < 8000) await wait(40);
          return ${readReveal};
        })()
      `);
      assert(
        "timer auto-submit on the last question still shows the answer reveal",
        timed.phase === "feedback" && timed.headline === "TIME'S UP" && timed.answer === lastQuestion.answer && timed.button === "CONTINUE" && !timed.log,
        JSON.stringify(timed),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("final question answer reveal flow completes", false, error.message);
} finally {
  finaleSkipServer.close();
}

console.log("\n== Desktop layout, FTUE alignment, and tour gating ==");
const layoutServer = await startStaticServer();
const { port: layoutHttpPort } = layoutServer.address();
const layoutUrl = `http://127.0.0.1:${layoutHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const viewports = [
      { width: 1280, height: 800, mobile: false },
      { width: 390, height: 664, mobile: true },
    ];
    for (const viewport of viewports) {
      const page = await openPage(debugPort, layoutUrl, 80);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.mobile ? 2 : 1,
        mobile: viewport.mobile,
      });
      await page.evaluate(`localStorage.clear()`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 350));

      const launch = await page.evaluate(`
        (() => {
          const app = document.getElementById("app");
          const pad = document.getElementById("launchpad");
          const star = document.querySelector(".starfield");
          const appStyle = getComputedStyle(app);
          const padStyle = getComputedStyle(pad);
          const starStyle = getComputedStyle(star);
          const bodyStyle = getComputedStyle(document.body);
          const padBox = pad.getBoundingClientRect();
          const appBox = app.getBoundingClientRect();
          return {
            phase: document.body.dataset.phase,
            appShadow: appStyle.boxShadow,
            appBorderLeft: appStyle.borderLeftWidth,
            appBorderRight: appStyle.borderRightWidth,
            padShadow: padStyle.boxShadow,
            padBorderLeft: padStyle.borderLeftWidth,
            padBorderRight: padStyle.borderRightWidth,
            padWidth: padBox.width,
            padLeft: padBox.left,
            appWidth: appBox.width,
            appLeft: appBox.left,
            vw: window.innerWidth,
            starBg: starStyle.backgroundImage,
            padBg: padStyle.backgroundImage,
            bodyBg: bodyStyle.backgroundImage,
            appBg: appStyle.backgroundColor,
          };
        })()
      `);
      const noFrame = (shadow) => !shadow || shadow === "none";
      assert(
        `launchpad shell has no outer side borders at ${viewport.width}x${viewport.height}`,
        launch.phase === "launchpad"
          && noFrame(launch.appShadow)
          && noFrame(launch.padShadow)
          && launch.appBorderLeft === "0px"
          && launch.appBorderRight === "0px"
          && launch.padBorderLeft === "0px"
          && launch.padBorderRight === "0px",
        JSON.stringify(launch),
      );
      if (!viewport.mobile) {
        assert(
          "desktop launchpad keeps a centered gameplay column with open gutters",
          launch.appWidth <= 430.5 && launch.appLeft > 80 && launch.vw - (launch.appLeft + launch.appWidth) > 80,
          JSON.stringify(launch),
        );
        assert(
          "desktop launchpad background covers the full viewport",
          launch.padWidth >= launch.vw - 1 && launch.padLeft <= 0.5,
          JSON.stringify(launch),
        );
      }
      assert(
        `launchpad sky matches the full-viewport starfield at ${viewport.width}x${viewport.height}`,
        /linear-gradient/.test(launch.starBg)
          && launch.starBg === launch.padBg
          && launch.starBg === launch.bodyBg
          && /rgba\(0, 0, 0, 0\)|transparent/.test(launch.appBg),
        JSON.stringify(launch),
      );

      const helpOnLaunch = await page.evaluate(`
        (() => {
          document.getElementById("info-btn")?.click();
          const replay = document.getElementById("replay-tour");
          const style = replay ? getComputedStyle(replay) : null;
          return {
            hidden: Boolean(replay?.hidden || replay?.classList.contains("hidden") || style?.display === "none"),
          };
        })()
      `);
      assert(
        `Replay Tour stays unavailable on the launchpad at ${viewport.width}x${viewport.height}`,
        helpOnLaunch.hidden,
        JSON.stringify(helpOnLaunch),
      );
      await page.evaluate(`document.getElementById("help-close")?.click()`);

      const tour = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          await wait(120);
          const box = (node) => {
            const rect = node.getBoundingClientRect();
            return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
          };
          const aligned = (ring, target) => {
            const pad = 5;
            const tol = 12;
            return Math.abs(ring.left - Math.max(8, target.left - pad)) <= tol
              && Math.abs(ring.top - Math.max(8, target.top - pad)) <= tol
              && Math.abs(ring.right - Math.min(window.innerWidth - 8, target.right + pad)) <= tol
              && Math.abs(ring.bottom - Math.min(window.innerHeight - 8, target.bottom + pad)) <= tol
              && ring.left <= target.left + 1
              && ring.top <= target.top + 1
              && ring.right >= target.right - 1
              && ring.bottom >= target.bottom - 1;
          };
          const steps = [];
          const targets = ["#stage-body", "#chip-tray", "#radar"];
          for (let i = 0; i < 3; i += 1) {
            await wait(80);
            const ring = box(document.getElementById("ftue-ring"));
            const target = box(document.querySelector(targets[i]));
            const tooltip = box(document.getElementById("ftue-box"));
            steps.push({
              step: document.getElementById("ftue-step")?.textContent || "",
              title: document.getElementById("ftue-title")?.textContent || "",
              ring,
              target,
              tooltip,
              aligned: aligned(ring, target),
              tooltipNear: tooltip.left < target.right + 40 && tooltip.right > target.left - 40,
              ftueParent: document.getElementById("ftue")?.parentElement?.tagName || "",
            });
            if (i < 2) document.getElementById("ftue-next")?.click();
          }
          document.getElementById("ftue-skip")?.click();
          return {
            phase: document.body.dataset.phase,
            steps,
          };
        })()
      `);
      assert(
        `FTUE steps spotlight the category, wager, and radar targets at ${viewport.width}x${viewport.height}`,
        tour.phase === "category"
          && tour.steps.length === 3
          && tour.steps.every((step) => step.aligned && step.ftueParent === "BODY")
          && tour.steps[0].title === "Category Card"
          && tour.steps[1].title === "Fuel Wager"
          && tour.steps[2].title === "Radar Bar",
        JSON.stringify(tour),
      );

      if (!viewport.mobile) {
        await page.send("Emulation.setDeviceMetricsOverride", {
          width: 1100,
          height: 760,
          deviceScaleFactor: 1,
          mobile: false,
        });
        const resized = await page.evaluate(`
          (async () => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            document.getElementById("info-btn")?.click();
            const replay = document.getElementById("replay-tour");
            const visible = Boolean(replay && !replay.hidden && !replay.classList.contains("hidden") && getComputedStyle(replay).display !== "none");
            replay?.click();
            await wait(120);
            const ring = document.getElementById("ftue-ring")?.getBoundingClientRect();
            const stage = document.getElementById("stage-body")?.getBoundingClientRect();
            document.getElementById("ftue-skip")?.click();
            return {
              visible,
              open: !document.getElementById("ftue")?.classList.contains("hidden"),
              aligned: Boolean(ring && stage && ring.left <= stage.left + 1 && ring.right >= stage.right - 1 && Math.abs(ring.left - Math.max(8, stage.left - 5)) <= 12),
            };
          })()
        `);
        assert("Replay Tour is available on the category screen and stays aligned after resize", resized.visible && resized.aligned, JSON.stringify(resized));
        await page.send("Emulation.setDeviceMetricsOverride", {
          width: viewport.width,
          height: viewport.height,
          deviceScaleFactor: 1,
          mobile: false,
        });
      } else {
        const categoryHelp = await page.evaluate(`
          (() => {
            document.getElementById("info-btn")?.click();
            const replay = document.getElementById("replay-tour");
            return {
              visible: Boolean(replay && !replay.hidden && !replay.classList.contains("hidden") && getComputedStyle(replay).display !== "none"),
            };
          })()
        `);
        assert("Replay Tour is available on the mobile category screen", categoryHelp.visible, JSON.stringify(categoryHelp));
        await page.evaluate(`document.getElementById("help-close")?.click()`);
      }

      const gameplay = await page.evaluate(`
        (() => {
          const app = document.getElementById("app");
          const star = document.querySelector(".starfield");
          const appStyle = getComputedStyle(app);
          return {
            phase: document.body.dataset.phase,
            appShadow: appStyle.boxShadow,
            appBorderLeft: appStyle.borderLeftWidth,
            appBorderRight: appStyle.borderRightWidth,
            starBg: getComputedStyle(star).backgroundImage,
            bodyBg: getComputedStyle(document.body).backgroundImage,
            appBg: appStyle.backgroundColor,
            starWidth: star.getBoundingClientRect().width,
            vw: window.innerWidth,
          };
        })()
      `);
      assert(
        `gameplay shell has no outer side borders and a full-viewport sky at ${viewport.width}x${viewport.height}`,
        gameplay.phase === "category"
          && (!gameplay.appShadow || gameplay.appShadow === "none")
          && gameplay.appBorderLeft === "0px"
          && gameplay.appBorderRight === "0px"
          && gameplay.starBg === gameplay.bodyBg
          && gameplay.starWidth >= gameplay.vw - 1
          && /rgba\(0, 0, 0, 0\)|transparent/.test(gameplay.appBg),
        JSON.stringify(gameplay),
      );

      const summary = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          for (let round = 0; round < 8; round += 1) {
            const fuelStart = Date.now();
            let fuel = document.querySelector(".fuel:not(.used)");
            while ((!fuel || fuel.disabled) && Date.now() - fuelStart < 4000) {
              await wait(40);
              fuel = document.querySelector(".fuel:not(.used)");
            }
            fuel?.click();
            const qStart = Date.now();
            while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
            document.getElementById("skip-btn")?.click();
            const nextStart = Date.now();
            while (
              document.body.dataset.phase !== "category"
              && document.body.dataset.phase !== "results"
              && Date.now() - nextStart < 8000
            ) {
              document.getElementById("ascent-continue")?.click();
              document.getElementById("next-btn")?.click();
              await wait(40);
            }
          }
          const logStart = Date.now();
          while (document.body.dataset.phase !== "results" && Date.now() - logStart < 5000) await wait(40);
          document.getElementById("info-btn")?.click();
          const replay = document.getElementById("replay-tour");
          const hidden = Boolean(replay?.hidden || replay?.classList.contains("hidden") || getComputedStyle(replay).display === "none");
          replay?.removeAttribute("hidden");
          replay?.classList.remove("hidden");
          replay?.click();
          await wait(80);
          const app = document.getElementById("app");
          const star = document.querySelector(".starfield");
          return {
            phase: document.body.dataset.phase,
            hidden,
            ftueOpen: !document.getElementById("ftue")?.classList.contains("hidden"),
            appShadow: getComputedStyle(app).boxShadow,
            appBorderLeft: getComputedStyle(app).borderLeftWidth,
            appBorderRight: getComputedStyle(app).borderRightWidth,
            starBg: getComputedStyle(star).backgroundImage,
            bodyBg: getComputedStyle(document.body).backgroundImage,
            starWidth: star.getBoundingClientRect().width,
            vw: window.innerWidth,
            log: document.querySelector(".flight-log .eyebrow")?.textContent || "",
          };
        })()
      `);
      assert(
        `Replay Tour is hidden and blocked on the Journey Log at ${viewport.width}x${viewport.height}`,
        summary.phase === "results" && summary.log === "JOURNEY LOG" && summary.hidden && !summary.ftueOpen,
        JSON.stringify(summary),
      );
      assert(
        `Journey Log keeps a borderless shell and full-viewport sky at ${viewport.width}x${viewport.height}`,
        (!summary.appShadow || summary.appShadow === "none")
          && summary.appBorderLeft === "0px"
          && summary.appBorderRight === "0px"
          && summary.starBg === summary.bodyBg
          && summary.starWidth >= summary.vw - 1,
        JSON.stringify(summary),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("desktop layout and FTUE gating flow completes", false, error.message);
} finally {
  layoutServer.close();
}

console.log("\n== 9:16 share card canvas ==");
const cardServer = await startStaticServer();
const { port: cardHttpPort } = cardServer.address();
const cardUrl = `http://127.0.0.1:${cardHttpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, cardUrl, 20000);
    const card = await page.evaluate(`
      (async () => {
        const mod = await import("./js/share-card.js");
        const results = [
          { wager: 80, correct: true, delta: 80 },
          { wager: 20, correct: false, delta: 0 },
          { wager: 70, correct: true, delta: 70 },
          { wager: 10, correct: false, delta: 0, typed: "(skipped)" },
          { wager: 60, correct: true, delta: 60 },
          { wager: 40, correct: false, delta: 0 },
          { wager: 50, correct: true, delta: 50 },
          { wager: 30, correct: true, delta: 30 },
        ];
        const canvas = document.createElement("canvas");
        mod.renderShareCard(canvas, {
          score: 320,
          rankTitle: "Pluto Legend",
          dateLabel: "Tuesday, Dec 22",
          results,
        });
        const perfect = document.createElement("canvas");
        mod.renderShareCard(perfect, {
          score: 360,
          rankTitle: "Deep Space Legend",
          dateLabel: "Tuesday, Dec 22",
          results: results.map((row) => ({ ...row, correct: true, delta: row.wager })),
        });
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        const perfectBlob = await new Promise((resolve) => perfect.toBlob(resolve, "image/png"));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const ctx = canvas.getContext("2d");
        const footer = ctx.getImageData(200, 1830, 680, 40).data;
        let footerInk = 0;
        for (let i = 0; i < footer.length; i += 4) {
          if (footer[i] > 180 && footer[i + 1] > 160) footerInk += 1;
        }
        const sample = (x, y) => {
          const pixel = ctx.getImageData(x, y, 1, 1).data;
          return [pixel[0], pixel[1], pixel[2]];
        };
        const earthBand = sample(250, 1138);
        const deepBand = sample(250, 508);
        return {
          earthY: 1138,
          deepY: 508,
          earthBand,
          deepBand,
          earthBelowDeep: 1138 > 508,
          width: canvas.width,
          height: canvas.height,
          perfectWidth: perfect.width,
          perfectHeight: perfect.height,
          type: blob?.type || "",
          bytes: bytes.length,
          png: bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71,
          perfectBytes: perfectBlob?.size || 0,
          footerInk,
          filename: mod.SHARE_CARD_FILENAME,
          footer: mod.SHARE_CARD_FOOTER,
          canShareType: typeof navigator.canShare,
        };
      })()
    `);
    assert(
      "share card canvas exports a 1080x1920 PNG",
      card.width === 1080 && card.height === 1920 && card.perfectWidth === 1080 && card.perfectHeight === 1920 && card.png && card.type === "image/png" && card.bytes > 8000 && card.perfectBytes > 8000,
      JSON.stringify(card),
    );
    assert(
      "share card stamps the Plutonium URL footer",
      card.filename === "plutonium-journey.png" && card.footer === "plutonium.day" && card.footerInk > 40,
      JSON.stringify(card),
    );
    assert(
      "share card canvas puts Earth below Deep Space",
      card.earthBelowDeep && card.earthBand?.[2] > card.earthBand?.[0] && card.deepBand?.[0] > 160,
      JSON.stringify(card),
    );
    await page.close();
  });
} catch (error) {
  assert("share card canvas flow completes", false, error.message);
} finally {
  cardServer.close();
}

console.log("\n== Daily percentile API and Journey Log ==");
const percentileServer = await startStaticServer();
const { port: percentileHttpPort } = percentileServer.address();
const percentileUrl = `http://127.0.0.1:${percentileHttpPort}/plutonium/`;
const percentileDate = nyToday();
const percentileBoard = buildBoard({ date: percentileDate, bank: QUESTIONS });
const priorMisses = percentileBoard.rounds.slice(0, 7).map((round, index) => ({
  round: index + 1,
  category: round.category,
  difficulty: round.difficulty,
  wager: [10, 20, 30, 40, 50, 60, 70][index],
  typed: "(skipped)",
  answer: round.question.answer,
  correct: false,
  fuzzy: false,
  delta: 0,
  skipped: true,
  timedOut: false,
  funFact: round.question.funFact,
}));

async function seedFinalDailyRound(page) {
  await page.evaluate(`
    (() => {
      localStorage.clear();
      localStorage.setItem("plutonium_ftue_seen_v1", "1");
      localStorage.setItem("make-it-to-pluto-v1", JSON.stringify({
        dailyDate: ${JSON.stringify(percentileDate)},
        dailyStarted: true,
        dailyProgress: {
          date: ${JSON.stringify(percentileDate)},
          roundIndex: 7,
          phase: "category",
          selectedChip: null,
          usedChips: [10, 20, 30, 40, 50, 60, 70],
          score: 0,
          displayScore: 0,
          hits: 0,
          results: ${JSON.stringify(priorMisses)},
          spunCount: 7,
        },
      }));
    })()
  `);
  await page.send("Page.reload", { ignoreCache: true });
  await new Promise((resolve) => setTimeout(resolve, 350));
}

async function finishSeededDaily(page) {
  return page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      document.getElementById("ftue-skip")?.click();
      const catStart = Date.now();
      while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
      document.querySelector('.fuel[data-value="80"]')?.click();
      const qStart = Date.now();
      while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
      document.getElementById("skip-btn")?.click();
      const revealStart = Date.now();
      while (document.body.dataset.phase !== "feedback" && Date.now() - revealStart < 7000) await wait(40);
      document.getElementById("next-btn")?.click();
      const endStart = Date.now();
      while (!document.querySelector(".flight-log .eyebrow") && Date.now() - endStart < 6000) await wait(40);
      const rankStart = Date.now();
      while (!document.getElementById("daily-rank") && Date.now() - rankStart < 5000) await wait(40);
      await wait(1100);
      const card = document.getElementById("daily-rank");
      const log = document.querySelector(".flight-log");
      const box = log?.getBoundingClientRect();
      let shared = "";
      const originalShare = navigator.share;
      const originalWrite = navigator.clipboard?.writeText?.bind(navigator.clipboard);
      try {
        navigator.share = async (payload) => { shared = String(payload?.text || ""); };
        if (navigator.clipboard) navigator.clipboard.writeText = async (text) => { shared = String(text || ""); };
        document.getElementById("share-btn")?.click();
        const shareStart = Date.now();
        while (!shared && Date.now() - shareStart < 1500) await wait(40);
      } finally {
        navigator.share = originalShare;
        if (navigator.clipboard && originalWrite) navigator.clipboard.writeText = originalWrite;
      }
      return {
        phase: document.body.dataset.phase,
        log: document.querySelector(".flight-log .eyebrow")?.textContent || "",
        kicker: document.getElementById("daily-rank-headline")?.textContent || "",
        meta: document.getElementById("daily-rank-meta")?.textContent || "",
        cardText: card?.textContent || "",
        bars: document.querySelectorAll(".daily-rank-bar").length,
        you: document.querySelectorAll(".daily-rank-bar.you").length,
        youGold: (() => {
          const bar = document.querySelector(".daily-rank-bar.you b");
          if (!bar) return false;
          const color = getComputedStyle(bar).backgroundColor;
          return color === "rgb(255, 217, 74)";
        })(),
        marker: Boolean(document.querySelector(".daily-rank-marker")),
        error: /error|failed|offline|unavailable/i.test(card?.textContent || ""),
        placeholder: Boolean(document.querySelector(".daily-rank-placeholder, .daily-rank-error")),
        fits: box ? box.bottom <= window.innerHeight + 2 && box.top >= -1 : false,
        overflow: document.documentElement.scrollHeight > window.innerHeight + 2,
        headlineFits: (() => {
          const headline = document.getElementById("daily-rank-headline");
          const rank = document.getElementById("daily-rank");
          if (!headline || !rank) return false;
          const h = headline.getBoundingClientRect();
          const r = rank.getBoundingClientRect();
          return h.left >= r.left - 1 && h.right <= r.right + 1 && h.width > 0 && headline.scrollWidth <= headline.clientWidth + 2;
        })(),
        shared,
        scorePosted: JSON.parse(localStorage.getItem("plutonium_daily_score_v1") || "{}"),
        streak: JSON.parse(localStorage.getItem("plutonium_streak_v1") || "{}"),
        streakLine: document.getElementById("streak-line")?.textContent || "",
        countdown: document.getElementById("next-journey")?.textContent || "",
        metaFits: (() => {
          const meta = document.getElementById("journey-meta");
          const streak = document.getElementById("streak-line");
          const next = document.getElementById("next-journey");
          if (!meta || !streak || !next) return false;
          const m = meta.getBoundingClientRect();
          return m.left >= -1 && m.right <= window.innerWidth + 1 && m.bottom <= window.innerHeight + 2 && streak.scrollWidth <= streak.clientWidth + 2 && next.scrollWidth <= next.clientWidth + 2;
        })(),
      };
    })()
  `);
}

try {
  const mock = await startMockApiServer();
  const apiBaseUrl = `http://127.0.0.1:${mock.port}`;
  try {
    await withChrome(async (debugPort) => {
      const page = await openPage(debugPort, percentileUrl, 20000, apiBaseUrl);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        mobile: true,
        deviceScaleFactor: 2,
      });
      await seedFinalDailyRound(page);
      const first = await finishSeededDaily(page);
      const scorePosts = mock.calls.filter((row) => row.method === "POST" && row.path === "/api/score");
      const statsGets = mock.calls.filter((row) => row.method === "GET" && row.path === "/api/stats");
      const eventPosts = mock.calls.filter((row) => row.method === "POST" && row.path === "/api/event");
      assert(
        "daily run completion posts POST /api/score once and shows BETTER THAN N% with a highlighted histogram",
        first.phase === "results" &&
          first.log === "JOURNEY LOG" &&
          scorePosts.length === 1 &&
          statsGets.length === 0 &&
          eventPosts.length === 0 &&
          first.kicker === "BETTER THAN 88% OF JOURNEYS TODAY" &&
          !/LAUNCHES/.test(first.cardText) &&
          !/FIRST LAUNCH TODAY/.test(first.cardText) &&
          first.bars === 7 &&
          first.you === 1 &&
          first.youGold &&
          first.marker &&
          !first.error &&
          first.fits &&
          first.headlineFits &&
          first.streak?.currentStreak === 1 &&
          first.streakLine === "STREAK 1 · BEST 1" &&
          /^NEXT JOURNEY IN \d{2}:\d{2}:\d{2}$/.test(first.countdown) &&
          first.metaFits &&
          /Top 12% today/.test(first.shared),
        JSON.stringify({ first, scorePosts, statsGets, eventPosts, calls: mock.calls }),
      );

      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 400));
      const refreshed = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const start = Date.now();
          while (!document.getElementById("daily-rank") && Date.now() - start < 5000) await wait(40);
          await wait(900);
          return {
            phase: document.body.dataset.phase,
            log: document.querySelector(".flight-log .eyebrow")?.textContent || "",
            kicker: document.getElementById("daily-rank-headline")?.textContent || "",
            bars: document.querySelectorAll(".daily-rank-bar").length,
            you: document.querySelectorAll(".daily-rank-bar.you").length,
            streak: JSON.parse(localStorage.getItem("plutonium_streak_v1") || "{}"),
            streakLine: document.getElementById("streak-line")?.textContent || "",
            countdown: document.getElementById("next-journey")?.textContent || "",
          };
        })()
      `);
      const scorePostsAfter = mock.calls.filter((row) => row.method === "POST" && row.path === "/api/score");
      const statsGetsAfter = mock.calls.filter((row) => row.method === "GET" && row.path === "/api/stats");
      const eventPostsAfter = mock.calls.filter((row) => row.method === "POST" && row.path === "/api/event");
      assert(
        "refreshing the finished Journey Log calls GET /api/stats instead of posting the score again",
        refreshed.phase === "results" &&
          refreshed.log === "JOURNEY LOG" &&
          refreshed.kicker === "BETTER THAN 88% OF JOURNEYS TODAY" &&
          refreshed.bars === 7 &&
          refreshed.you === 1 &&
          refreshed.streak?.currentStreak === 1 &&
          refreshed.streakLine === "STREAK 1 · BEST 1" &&
          /^NEXT JOURNEY IN \d{2}:\d{2}:\d{2}$/.test(refreshed.countdown) &&
          scorePostsAfter.length === 1 &&
          statsGetsAfter.length >= 1 &&
          eventPostsAfter.length === 0,
        JSON.stringify({ refreshed, scorePostsAfter, statsGetsAfter, eventPostsAfter, calls: mock.calls }),
      );

      const viewports = [
        { width: 390, height: 664, mobile: true },
        { width: 390, height: 844, mobile: true },
        { width: 402, height: 687, mobile: true },
        { width: 1280, height: 800, mobile: false },
      ];
      for (const viewport of viewports) {
        await page.send("Emulation.setDeviceMetricsOverride", {
          width: viewport.width,
          height: viewport.height,
          mobile: viewport.mobile,
          deviceScaleFactor: viewport.mobile ? 2 : 1,
        });
        await new Promise((resolve) => setTimeout(resolve, 200));
        const fitted = await page.evaluate(`
          (() => {
            const log = document.querySelector(".flight-log");
            const box = log?.getBoundingClientRect();
            const headline = document.getElementById("daily-rank-headline");
            const rank = document.getElementById("daily-rank");
            const h = headline?.getBoundingClientRect();
            const r = rank?.getBoundingClientRect();
            return {
              kicker: headline?.textContent || "",
              bars: document.querySelectorAll(".daily-rank-bar").length,
              you: document.querySelectorAll(".daily-rank-bar.you").length,
              fits: box ? box.bottom <= window.innerHeight + 2 && box.top >= -1 : false,
              overflow: document.documentElement.scrollHeight > window.innerHeight + 2,
              headlineFits: Boolean(h && r && h.left >= r.left - 1 && h.right <= r.right + 1 && headline.scrollWidth <= headline.clientWidth + 2),
              rankFits: Boolean(r && r.left >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 2),
              streakLine: document.getElementById("streak-line")?.textContent || "",
              countdown: document.getElementById("next-journey")?.textContent || "",
              metaFits: (() => {
                const meta = document.getElementById("journey-meta");
                if (!meta) return false;
                const m = meta.getBoundingClientRect();
                return m.left >= -1 && m.right <= window.innerWidth + 1 && m.bottom <= window.innerHeight + 2;
              })(),
            };
          })()
        `);
        assert(
          `Journey Log histogram fits ${viewport.width}x${viewport.height}`,
          fitted.kicker === "BETTER THAN 88% OF JOURNEYS TODAY" &&
            fitted.bars === 7 &&
            fitted.you === 1 &&
            fitted.fits &&
            fitted.headlineFits &&
            fitted.rankFits &&
            fitted.metaFits &&
            fitted.streakLine === "STREAK 1 · BEST 1" &&
            /^NEXT JOURNEY IN \d{2}:\d{2}:\d{2}$/.test(fitted.countdown) &&
            !fitted.overflow,
          JSON.stringify({ viewport, fitted }),
        );
      }
      await page.close();

      const practicePage = await openPage(debugPort, percentileUrl, 20000, apiBaseUrl);
      await practicePage.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          localStorage.clear();
          localStorage.setItem("plutonium_ftue_seen_v1", "1");
          document.getElementById("practice-btn")?.click();
          document.querySelector('#day-grid button[data-day="1"]')?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          for (let i = 0; i < 8; i += 1) {
            document.getElementById("ftue-skip")?.click();
            const fuel = [...document.querySelectorAll(".fuel")].find((btn) => !btn.disabled);
            fuel?.click();
            const qStart = Date.now();
            while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
            document.getElementById("skip-btn")?.click();
            const last = i === 7;
            const nextStart = Date.now();
            while (document.body.dataset.phase !== "feedback" && Date.now() - nextStart < 7000) await wait(40);
            document.getElementById("next-btn")?.click();
            if (last) {
              const endWait = Date.now();
              while (document.body.dataset.phase !== "results" && Date.now() - endWait < 4000) await wait(40);
            }
            const catStart = Date.now();
            if (!last) while (document.body.dataset.phase !== "category" && Date.now() - catStart < 4000) await wait(40);
          }
          await wait(1600);
        })()
      `);
      const practice = await practicePage.evaluate(`
        (() => ({
          phase: document.body.dataset.phase,
          log: document.querySelector(".flight-log .eyebrow")?.textContent || "",
          rank: Boolean(document.getElementById("daily-rank")),
          kicker: document.getElementById("daily-rank-headline")?.textContent || "",
          streak: JSON.parse(localStorage.getItem("plutonium_streak_v1") || "{}"),
          streakLine: document.getElementById("streak-line")?.textContent || "",
          countdown: document.getElementById("next-journey")?.textContent || "",
        }))()
      `);
      const practiceScorePosts = mock.calls.filter((row) => row.method === "POST" && row.path === "/api/score");
      const practiceEventPosts = mock.calls.filter((row) => row.method === "POST" && row.path === "/api/event");
      assert(
        "practice mode never calls /api/score and hides the daily percentile block",
        practice.phase === "results" &&
          practice.log === "PRACTICE LOG" &&
          !practice.rank &&
          !practice.kicker &&
          !practice.streakLine &&
          !practice.countdown &&
          (practice.streak?.currentStreak || 0) === 0 &&
          practiceScorePosts.length === 1 &&
          practiceEventPosts.length === 0,
        JSON.stringify({ practice, practiceScorePosts: practiceScorePosts.length, practiceEventPosts: practiceEventPosts.length, calls: mock.calls }),
      );
      await practicePage.close();
    });
  } finally {
    mock.server.close();
  }

  const firstPlayer = await startMockApiServer({
    stats: {
      ok: true,
      date: nyToday(),
      score: 0,
      totalPlayers: 1,
      percentile: 100,
      topPercent: 1,
      averageScore: 0,
      buckets: { "0": 1 },
    },
  });
  try {
    await withChrome(async (debugPort) => {
      const viewports = [
        { width: 390, height: 664, mobile: true },
        { width: 1280, height: 800, mobile: false },
      ];
      for (const viewport of viewports) {
        const page = await openPage(debugPort, percentileUrl, 20000, `http://127.0.0.1:${firstPlayer.port}`);
        await page.send("Emulation.setDeviceMetricsOverride", {
          width: viewport.width,
          height: viewport.height,
          mobile: viewport.mobile,
          deviceScaleFactor: viewport.mobile ? 2 : 1,
        });
        await seedFinalDailyRound(page);
        const first = await finishSeededDaily(page);
        assert(
          `first player of the day shows a highlighted histogram and BETTER THAN 100% at ${viewport.width}x${viewport.height}`,
          first.phase === "results" &&
            first.log === "JOURNEY LOG" &&
            first.kicker === "BETTER THAN 100% OF JOURNEYS TODAY" &&
            !/FIRST LAUNCH TODAY/.test(first.cardText) &&
            !/LAUNCHES/.test(first.cardText) &&
            first.bars === 7 &&
            first.you === 1 &&
            first.youGold &&
            first.marker &&
            !first.error &&
            first.fits &&
            first.headlineFits &&
            !first.overflow,
          JSON.stringify({ viewport, first, calls: firstPlayer.calls }),
        );
        await page.close();
      }
    });
  } finally {
    firstPlayer.server.close();
  }

  const failing = await startMockApiServer({ fail: true });
  try {
    await withChrome(async (debugPort) => {
      const page = await openPage(debugPort, percentileUrl, 20000, `http://127.0.0.1:${failing.port}`);
      await seedFinalDailyRound(page);
      const failedUi = await finishSeededDaily(page);
      assert(
        "API failure degrades cleanly with no broken percentile UI",
        failedUi.phase === "results" &&
          failedUi.log === "JOURNEY LOG" &&
          !failedUi.kicker &&
          failedUi.bars === 0 &&
          !failedUi.error &&
          !failedUi.placeholder &&
          !/Top \d+% today/.test(failedUi.shared) &&
          failedUi.fits,
        JSON.stringify({ failedUi, calls: failing.calls }),
      );
      await page.close();
    });
  } finally {
    failing.server.close();
  }
} catch (error) {
  assert("daily percentile browser flow completes", false, error.message);
} finally {
  percentileServer.close();
}

console.log("\n== Before & After contextual help ==");
const baHelpServer = await startStaticServer();
const { port: baHelpHttpPort } = baHelpServer.address();
const baHelpUrl = `http://127.0.0.1:${baHelpHttpPort}/plutonium/`;
function findBeforeAfterDate(startIso) {
  for (let i = 0; i < 21; i += 1) {
    const date = shiftIsoDate(startIso, i);
    const board = buildBoard({ date, bank: QUESTIONS });
    if (board.rounds.some((round) => round.category === BEFORE_AFTER_CATEGORY)) return date;
  }
  throw new Error(`No Before & After board found after ${startIso}`);
}
const baHelpDate = findBeforeAfterDate("2026-12-21");
const baHelpBoard = buildBoard({ date: baHelpDate, bank: QUESTIONS });
const baHelpViewports = [
  { width: 390, height: 844, mobile: true },
  { width: 402, height: 687, mobile: true },
  { width: 1280, height: 800, mobile: false },
];
const baRoundIndex = baHelpBoard.rounds.findIndex((round) => /before\s*(?:&|and)\s*after/i.test(round.category));
const otherRoundIndex = baHelpBoard.rounds.findIndex((round) => !/before\s*(?:&|and)\s*after/i.test(round.category));
assert("a Before & After board includes a Before & After round", baRoundIndex >= 0, JSON.stringify(baHelpBoard.categories));
assert("a Before & After board includes a non Before & After round", otherRoundIndex >= 0, JSON.stringify(baHelpBoard.categories));
assert("the Before & After help board uses a hard Before & After question", baHelpBoard.rounds[baRoundIndex]?.difficulty === "hard" && baHelpBoard.rounds[baRoundIndex]?.question?.difficulty === "hard", JSON.stringify(baHelpBoard.rounds[baRoundIndex]));

const freezeBaDate = `
  (() => {
    const FIXED = Date.parse("${baHelpDate}T17:00:00.000Z");
    const RealDate = Date;
    class FakeDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) super(FIXED);
        else super(...args);
      }
      static now() { return RealDate.now(); }
    }
    FakeDate.parse = RealDate.parse.bind(RealDate);
    FakeDate.UTC = RealDate.UTC.bind(RealDate);
    window.Date = FakeDate;
  })();
`;

async function openBaPage(debugPort, viewport) {
  const page = await openPage(debugPort, baHelpUrl, 20000);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: freezeBaDate });
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: viewport.mobile ? 2 : 1,
    mobile: viewport.mobile,
  });
  await page.evaluate(`localStorage.clear()`);
  await page.send("Page.reload", { ignoreCache: true });
  await new Promise((resolve) => setTimeout(resolve, 350));
  await page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      document.getElementById("liftoff-btn")?.click();
      const start = Date.now();
      while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
      document.getElementById("ftue-skip")?.click();
      if (document.fonts?.ready) await document.fonts.ready;
      await wait(80);
    })()
  `);
  return page;
}

async function skipToNextWager(page) {
  await page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const fuel = [...document.querySelectorAll(".fuel")].find((btn) => !btn.disabled);
      fuel?.click();
      const questionStart = Date.now();
      while (document.body.dataset.phase !== "question" && Date.now() - questionStart < 6000) await wait(40);
      document.getElementById("skip-btn")?.click();
      const feedbackStart = Date.now();
      while (
        (
          document.body.dataset.phase !== "feedback"
          || !document.getElementById("next-btn")
          || !(document.getElementById("ascent")?.classList.contains("hidden") ?? true)
        )
        && Date.now() - feedbackStart < 8000
      ) await wait(40);
      document.getElementById("next-btn")?.click();
      const nextStart = Date.now();
      while (document.body.dataset.phase !== "category" && Date.now() - nextStart < 4000) await wait(40);
      if (document.fonts?.ready) await document.fonts.ready;
      await wait(80);
    })()
  `);
}

async function advanceToBeforeAfter(page) {
  for (let i = 0; i < 8; i += 1) {
    const category = await page.evaluate(`document.querySelector(".sector-title")?.textContent || ""`);
    if (/before\s*(?:&|and)\s*after/i.test(category)) return category;
    await skipToNextWager(page);
  }
  return page.evaluate(`document.querySelector(".sector-title")?.textContent || ""`);
}

async function ensureOtherCategory(page) {
  const category = await page.evaluate(`document.querySelector(".sector-title")?.textContent || ""`);
  if (/before\s*(?:&|and)\s*after/i.test(category)) await skipToNextWager(page);
}

try {
  await withChrome(async (debugPort) => {
    const otherPage = await openBaPage(debugPort, { width: 390, height: 844, mobile: true });
    await ensureOtherCategory(otherPage);
    const other = await otherPage.evaluate(`
      (() => {
        const btn = document.getElementById("ba-help-btn");
        const sheet = document.getElementById("ba-help-sheet");
        return {
          phase: document.body.dataset.phase,
          category: document.querySelector(".sector-title")?.textContent || "",
          helpBtn: Boolean(btn),
          sheetHidden: !sheet || sheet.classList.contains("hidden"),
        };
      })()
    `);
    assert(
      "Before & After help button is hidden for other categories",
      other.phase === "category" && !/before\s*(?:&|and)\s*after/i.test(other.category) && !other.helpBtn && other.sheetHidden,
      JSON.stringify(other),
    );
    await otherPage.close();

    const helpPage = await openBaPage(debugPort, { width: 390, height: 844, mobile: true });
    await advanceToBeforeAfter(helpPage);
    const shown = await helpPage.evaluate(`
      (() => {
        const btn = document.getElementById("ba-help-btn");
        const title = document.querySelector(".sector-title");
        const stage = document.getElementById("stage");
        const btnBox = btn?.getBoundingClientRect();
        const titleBox = title?.getBoundingClientRect();
        const stageBox = stage?.getBoundingClientRect();
        return {
          phase: document.body.dataset.phase,
          category: title?.textContent || "",
          helpBtn: Boolean(btn),
          btnText: btn?.textContent || "",
          nextToTitle: Boolean(btnBox && titleBox && btnBox.left >= titleBox.left && btnBox.top < titleBox.bottom + 8 && btnBox.bottom > titleBox.top - 8),
          titleCentered: Boolean(titleBox && stageBox && Math.abs((titleBox.left + titleBox.right) / 2 - (stageBox.left + stageBox.right) / 2) <= 2),
        };
      })()
    `);
    assert(
      "Before & After help button appears on the wager screen",
      shown.phase === "category" && /before\s*(?:&|and)\s*after/i.test(shown.category) && shown.helpBtn && shown.btnText === "?" && shown.nextToTitle && shown.titleCentered,
      JSON.stringify(shown),
    );

    const opened = await helpPage.evaluate(`
      (() => {
        document.getElementById("ba-help-btn").click();
        const sheet = document.getElementById("ba-help-sheet");
        const copy = sheet?.innerText || "";
        return {
          phase: document.body.dataset.phase,
          open: Boolean(sheet && !sheet.classList.contains("hidden")),
          copy,
          spinning: document.body.dataset.phase !== "category",
          timer: Boolean(document.getElementById("timer")),
        };
      })()
    `);
    assert(
      "clicking ? opens the Before & After explanation without starting the question",
      opened.open && opened.phase === "category" && !opened.timer && /shared overlapping word/i.test(opened.copy) && /TV letter-spinning game show meets a crispy takeout treat/.test(opened.copy) && /Wheel of Fortune/.test(opened.copy) && /Fortune Cookie/.test(opened.copy) && /Wheel of Fortune Cookie/.test(opened.copy),
      JSON.stringify(opened),
    );

    const closed = await helpPage.evaluate(`
      (() => {
        document.getElementById("ba-help-close").click();
        const sheet = document.getElementById("ba-help-sheet");
        return {
          phase: document.body.dataset.phase,
          closed: Boolean(sheet && sheet.classList.contains("hidden")),
          helpBtn: Boolean(document.getElementById("ba-help-btn")),
          timer: Boolean(document.getElementById("timer")),
          fuels: document.querySelectorAll(".fuel:not(:disabled)").length,
          tray: document.querySelectorAll(".fuel").length,
        };
      })()
    `);
    assert(
      "Got it closes the Before & After modal and leaves the wager screen ready",
      closed.closed && closed.phase === "category" && closed.helpBtn && !closed.timer && closed.tray === 8 && closed.fuels > 0,
      JSON.stringify(closed),
    );

    const escaped = await helpPage.evaluate(`
      (() => {
        document.getElementById("ba-help-btn").click();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        const sheet = document.getElementById("ba-help-sheet");
        return {
          phase: document.body.dataset.phase,
          closed: Boolean(sheet && sheet.classList.contains("hidden")),
        };
      })()
    `);
    assert("Escape closes the Before & After modal without starting the question", escaped.closed && escaped.phase === "category", JSON.stringify(escaped));

    const backdrop = await helpPage.evaluate(`
      (() => {
        document.getElementById("ba-help-btn").click();
        document.getElementById("ba-help-sheet").click();
        const sheet = document.getElementById("ba-help-sheet");
        return {
          phase: document.body.dataset.phase,
          closed: Boolean(sheet && sheet.classList.contains("hidden")),
        };
      })()
    `);
    assert("backdrop click closes the Before & After modal without starting the question", backdrop.closed && backdrop.phase === "category", JSON.stringify(backdrop));
    await helpPage.close();

    for (const viewport of baHelpViewports) {
      const page = await openBaPage(debugPort, viewport);
      await advanceToBeforeAfter(page);
      const layout = await page.evaluate(`
        (() => {
          const stage = document.getElementById("stage");
          const title = document.querySelector(".sector-title");
          const btn = document.getElementById("ba-help-btn");
          const heading = document.querySelector(".sector-heading");
          const vh = window.visualViewport?.height || window.innerHeight;
          const vw = window.innerWidth;
          const box = (node) => node.getBoundingClientRect();
          const inside = (node) => {
            const rect = box(node);
            return rect.left >= -0.5 && rect.right <= vw + 0.5 && rect.top >= -0.5 && rect.bottom <= vh + 0.5;
          };
          const overflows = (node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1;
          const titleBox = box(title);
          const stageBox = box(stage);
          const btnBox = box(btn);
          document.getElementById("ba-help-btn").click();
          const card = document.querySelector(".ba-help-card");
          const sheet = document.getElementById("ba-help-sheet");
          const cardBox = card.getBoundingClientRect();
          const copy = sheet.innerText || "";
          document.getElementById("ba-help-close").click();
          return {
            phase: document.body.dataset.phase,
            category: title.textContent,
            titleAlign: getComputedStyle(title).textAlign,
            titleCentered: Math.abs((titleBox.left + titleBox.right) / 2 - (stageBox.left + stageBox.right) / 2) <= 2,
            titleInside: inside(title),
            btnInside: inside(btn),
            headingInside: inside(heading),
            stageInside: inside(stage),
            titleOverflow: overflows(title),
            btnOverflow: overflows(btn),
            noHorizontalOverflow: document.documentElement.scrollWidth <= vw + 1 && document.body.scrollWidth <= vw + 1,
            btnNextToTitle: btnBox.left >= titleBox.left && btnBox.right <= stageBox.right + 1 && Math.abs((btnBox.top + btnBox.bottom) / 2 - (titleBox.top + titleBox.bottom) / 2) <= 16,
            modalFits: cardBox.left >= -0.5 && cardBox.right <= vw + 0.5 && cardBox.top >= -0.5 && cardBox.bottom <= vh + 0.5,
            modalHasExample: /Wheel of Fortune Cookie/.test(copy) && /Fortune/.test(copy),
            closedAfter: sheet.classList.contains("hidden") && document.body.dataset.phase === "category",
          };
        })()
      `);
      const label = `${viewport.width}x${viewport.height}`;
      assert(
        `Before & After help stays centered and unclipped at ${label}`,
        layout.phase === "category" && /before\s*(?:&|and)\s*after/i.test(layout.category) && layout.titleAlign === "center" && layout.titleCentered && layout.titleInside && layout.btnInside && layout.headingInside && layout.stageInside && !layout.titleOverflow && !layout.btnOverflow && layout.noHorizontalOverflow && layout.btnNextToTitle && layout.modalFits && layout.modalHasExample && layout.closedAfter,
        JSON.stringify(layout),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("Before & After help browser flow completes", false, error.message);
} finally {
  baHelpServer.close();
}

console.log("\n== Background hide/show loop teardown ==");
const hideServer = await startStaticServer();
const { port: hidePort } = hideServer.address();
const hideUrl = `http://127.0.0.1:${hidePort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, hideUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true,
    });
    await page.evaluate(`
      (() => {
        localStorage.clear();
        localStorage.setItem("plutonium_ftue_seen_v1", "1");
        window.__loops = { rafLive: 0, intervalsLive: 0, listeners: 0 };
        const liveRaf = new Set();
        const origRaf = window.requestAnimationFrame.bind(window);
        const origCaf = window.cancelAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) => {
          const id = origRaf((t) => { liveRaf.delete(id); window.__loops.rafLive = liveRaf.size; cb(t); window.__loops.rafLive = liveRaf.size; });
          liveRaf.add(id);
          window.__loops.rafLive = liveRaf.size;
          return id;
        };
        window.cancelAnimationFrame = (id) => { liveRaf.delete(id); window.__loops.rafLive = liveRaf.size; return origCaf(id); };
        const liveInt = new Set();
        const origSI = window.setInterval.bind(window);
        const origCI = window.clearInterval.bind(window);
        window.setInterval = (fn, ms, ...rest) => { const id = origSI(fn, ms, ...rest); liveInt.add(id); window.__loops.intervalsLive = liveInt.size; return id; };
        window.clearInterval = (id) => { liveInt.delete(id); window.__loops.intervalsLive = liveInt.size; return origCI(id); };
        const origAdd = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function(type, listener, options) {
          window.__loops.listeners += 1;
          return origAdd.call(this, type, listener, options);
        };
      })()
    `);
    await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.getElementById("liftoff-btn")?.click();
        const start = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - start < 5000) await wait(40);
        document.querySelector('.fuel[data-value="40"]')?.click();
        const q = Date.now();
        while (document.body.dataset.phase !== "question" && Date.now() - q < 8000) await wait(40);
      })()
    `);
    const before = await page.evaluate(`({
      phase: document.body.dataset.phase,
      timer: document.getElementById("timer")?.textContent || "",
      rafLive: window.__loops.rafLive,
      intervalsLive: window.__loops.intervalsLive,
      listeners: window.__loops.listeners,
    })`);
    assert("hide/show probe starts on the active question", before.phase === "question" && /s$/.test(before.timer), JSON.stringify(before));

    const hidden = await page.evaluate(`
      (() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        return {
          hiddenClass: document.body.classList.contains("page-hidden"),
          rafLive: window.__loops.rafLive,
          timer: document.getElementById("timer")?.textContent || "",
        };
      })()
    `);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const hiddenLater = await page.evaluate(`({ rafLive: window.__loops.rafLive, timer: document.getElementById("timer")?.textContent || "" })`);
    assert("backgrounding pauses the question animation loop", hidden.hiddenClass && hiddenLater.rafLive === 0, JSON.stringify({ hidden, hiddenLater }));

    await page.evaluate(`
      (() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        window.dispatchEvent(new Event("focus"));
      })()
    `);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const resumed = await page.evaluate(`({
      phase: document.body.dataset.phase,
      timer: document.getElementById("timer")?.textContent || "",
      rafLive: window.__loops.rafLive,
      hiddenClass: document.body.classList.contains("page-hidden"),
    })`);
    assert("returning to the page resumes exactly one question timer loop", resumed.phase === "question" && !resumed.hiddenClass && resumed.rafLive === 1 && /s$/.test(resumed.timer), JSON.stringify(resumed));

    for (let i = 0; i < 10; i += 1) {
      await page.evaluate(`
        (() => {
          Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
          document.dispatchEvent(new Event("visibilitychange"));
          window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
          window.dispatchEvent(new Event("blur"));
        })()
      `);
      await page.evaluate(`
        (() => {
          Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
          document.dispatchEvent(new Event("visibilitychange"));
          window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
          window.dispatchEvent(new Event("focus"));
          window.visualViewport?.dispatchEvent(new Event("resize"));
        })()
      `);
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
    const after = await page.evaluate(`({
      phase: document.body.dataset.phase,
      timer: document.getElementById("timer")?.textContent || "",
      rafLive: window.__loops.rafLive,
      intervalsLive: window.__loops.intervalsLive,
      listeners: window.__loops.listeners,
    })`);
    const beforeSeconds = Number(String(before.timer).replace("s", ""));
    const afterSeconds = Number(String(after.timer).replace("s", ""));
    assert(
      "ten hide/show cycles keep one timer loop and do not stack listeners or intervals",
      after.phase === "question" && after.rafLive === 1 && after.intervalsLive === 0 && after.listeners === before.listeners,
      JSON.stringify({ before, after }),
    );
    assert(
      "question timer keeps counting down from wall-clock time across hide/show",
      afterSeconds > 0 && afterSeconds <= beforeSeconds,
      JSON.stringify({ before, after, beforeSeconds, afterSeconds }),
    );
    await page.close();
  });
} catch (error) {
  assert("background hide/show loop teardown completes", false, error.message);
} finally {
  hideServer.close();
}

console.log("\n== Journey Log answer review ==");
const reviewShareProbe = buildShareText({
  number: "#1",
  score: 40,
  rankTitle: "Mars Trailblazer",
  results: [
    {
      wager: 40,
      correct: true,
      typed: "secret typed answer",
      prompt: "Secret spoiler prompt?",
      answer: "Secret correct answer",
    },
  ],
});
assert(
  "share text stays free of answer-review spoilers",
  !/secret typed answer/i.test(reviewShareProbe) &&
    !/Secret spoiler prompt/.test(reviewShareProbe) &&
    !/Secret correct answer/.test(reviewShareProbe) &&
    !/YOUR ANSWERS/.test(reviewShareProbe) &&
    !/Skipped/.test(reviewShareProbe),
  reviewShareProbe,
);

const reviewServer = await startStaticServer();
const { port: reviewPort } = reviewServer.address();
const reviewUrl = `http://127.0.0.1:${reviewPort}/plutonium/`;
const reviewDate = nyToday();
const reviewBoard = buildBoard({ date: reviewDate, bank: QUESTIONS });
const reviewResults = reviewBoard.rounds.map((round, index) => {
  const wager = [10, 20, 30, 40, 50, 60, 70, 80][index];
  if (index === 1) {
    return {
      round: index + 1,
      category: round.category,
      difficulty: round.difficulty,
      wager,
      typed: "(skipped)",
      prompt: round.question.prompt,
      answer: round.question.answer,
      correct: false,
      fuzzy: false,
      delta: 0,
      skipped: true,
      timedOut: false,
      funFact: round.question.funFact,
    };
  }
  if (index === 2) {
    return {
      round: index + 1,
      category: round.category,
      difficulty: round.difficulty,
      wager,
      typed: "(timeout)",
      prompt: round.question.prompt,
      answer: round.question.answer,
      correct: false,
      fuzzy: false,
      delta: 0,
      skipped: false,
      timedOut: true,
      funFact: round.question.funFact,
    };
  }
  if (index === 3) {
    return {
      round: index + 1,
      category: round.category,
      difficulty: round.difficulty,
      wager,
      typed: "wrong guess",
      prompt: round.question.prompt,
      answer: round.question.answer,
      correct: false,
      fuzzy: false,
      delta: 0,
      skipped: false,
      timedOut: false,
      funFact: round.question.funFact,
    };
  }
  return {
    round: index + 1,
    category: round.category,
    difficulty: round.difficulty,
    wager,
    typed: index === 4 ? `${round.question.answer}x` : round.question.answer,
    prompt: round.question.prompt,
    answer: round.question.answer,
    correct: true,
    fuzzy: index === 4,
    delta: wager,
    skipped: false,
    timedOut: false,
    funFact: round.question.funFact,
  };
});
const reviewScore = reviewResults.reduce((sum, row) => sum + row.delta, 0);
const reviewHits = reviewResults.filter((row) => row.correct).length;

async function readAnswerReview(page) {
  return page.evaluate(`
    (() => {
      const rows = [...document.querySelectorAll(".review-row")].map((row) => ({
        round: row.dataset.round,
        kind: row.classList.contains("hit") ? "hit" : row.classList.contains("miss") ? "miss" : "",
        meta: row.querySelector(".review-meta")?.textContent.replace(/\\s+/g, " ").trim() || "",
        prompt: row.querySelector(".review-prompt")?.textContent || "",
        player: row.querySelector(".review-answer")?.textContent.replace(/\\s+/g, " ").trim() || "",
        correct: row.querySelector(".review-correct")?.textContent.replace(/\\s+/g, " ").trim() || "",
      }));
      const stageBody = document.querySelector(".stage-body");
      const stageStyle = stageBody ? getComputedStyle(stageBody) : null;
      return {
        phase: document.body.dataset.phase,
        hint: document.getElementById("answers-hint")?.textContent || "",
        rows,
        canScroll: Boolean(stageBody && stageBody.scrollHeight > stageBody.clientHeight + 8),
        overflowY: stageStyle?.overflowY || "",
        shareHasReview: /YOUR ANSWERS|answer-review/.test(document.getElementById("share-btn")?.textContent || ""),
      };
    })()
  `);
}

function reviewRowsMatch(view) {
  if (!view || view.rows.length !== 8) return false;
  return reviewResults.every((row, index) => {
    const got = view.rows[index];
    const player = row.skipped ? "Skipped" : row.timedOut ? "No answer" : row.typed;
    return (
      got.round === String(index + 1) &&
      got.kind === (row.correct ? "hit" : "miss") &&
      got.meta.includes(`ROUND ${index + 1}`) &&
      got.meta.includes(row.category) &&
      got.meta.includes(String(row.difficulty).toUpperCase()) &&
      got.meta.includes(String(row.wager)) &&
      got.prompt === row.prompt &&
      got.player.includes(player) &&
      got.correct.includes(row.answer)
    );
  });
}

try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, reviewUrl, 20000);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.evaluate(`
      (() => {
        localStorage.clear();
        localStorage.setItem("plutonium_ftue_seen_v1", "1");
        localStorage.setItem("make-it-to-pluto-v1", JSON.stringify({
          dailyDate: ${JSON.stringify(reviewDate)},
          dailyStarted: true,
          dailyProgress: null,
          dailyResult: {
            date: ${JSON.stringify(reviewDate)},
            score: ${reviewScore},
            hits: ${reviewHits},
            results: ${JSON.stringify(reviewResults)},
            mode: "daily",
            ramp: ${JSON.stringify(reviewBoard.ramp)},
            weekday: ${JSON.stringify(reviewBoard.weekday)},
          },
        }));
      })()
    `);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 400));
    const first = await readAnswerReview(page);
    assert(
      "finished Journey Log restores an 8-row answer review with correct data",
      first.phase === "results" && first.hint === "Your answers ↓" && first.canScroll && first.overflowY === "auto" && reviewRowsMatch(first),
      JSON.stringify(first),
    );
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 400));
    const refreshed = await readAnswerReview(page);
    assert(
      "refresh restore keeps the same 8-row answer review",
      refreshed.phase === "results" && reviewRowsMatch(refreshed),
      JSON.stringify(refreshed),
    );

    await page.evaluate(`localStorage.clear()`);
    await page.send("Page.reload", { ignoreCache: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const played = await page.evaluate(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        localStorage.setItem("plutonium_ftue_seen_v1", "1");
        document.getElementById("liftoff-btn")?.click();
        const launchStart = Date.now();
        while (document.body.dataset.phase !== "category" && Date.now() - launchStart < 5000) await wait(40);
        document.getElementById("ftue-skip")?.click();
        const chips = [10, 20, 30, 40, 50, 60, 70, 80];
        for (let i = 0; i < 8; i += 1) {
          const catStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - catStart < 5000) await wait(40);
          document.querySelector('.fuel[data-value="' + chips[i] + '"]')?.click();
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 6000) await wait(40);
          if (i === 1) document.getElementById("skip-btn")?.click();
          else {
            const input = document.getElementById("answer-input");
            if (input) input.value = "definitely wrong " + i;
            document.getElementById("answer-form")?.requestSubmit();
          }
          const nextStart = Date.now();
          while (document.body.dataset.phase !== "feedback" && document.body.dataset.phase !== "results" && Date.now() - nextStart < 8000) {
            const cont = document.getElementById("ascent-continue");
            if (cont && !cont.classList.contains("hidden") && !cont.disabled) cont.click();
            await wait(40);
          }
          if (document.body.dataset.phase === "feedback") document.getElementById("next-btn")?.click();
        }
        const endStart = Date.now();
        while (!document.querySelector(".review-row") && Date.now() - endStart < 6000) await wait(40);
        const store = JSON.parse(localStorage.getItem("make-it-to-pluto-v1") || "{}");
        return {
          phase: document.body.dataset.phase,
          rows: document.querySelectorAll(".review-row").length,
          stored: store.dailyResult?.results?.map((row) => ({ typed: row.typed, prompt: row.prompt, skipped: row.skipped })) || [],
        };
      })()
    `);
    const afterPlay = await readAnswerReview(page);
    assert(
      "a full run renders 8 review rows and saves typed answers plus prompts",
      played.phase === "results" &&
        played.rows === 8 &&
        afterPlay.rows.length === 8 &&
        played.stored.length === 8 &&
        played.stored.every((row) => row.prompt && row.typed) &&
        played.stored[1].skipped === true &&
        afterPlay.rows[1].player.includes("Skipped") &&
        afterPlay.rows[0].player.includes("definitely wrong 0"),
      JSON.stringify({ played, afterPlay }),
    );
    await page.close();
  });
} catch (error) {
  assert("Journey Log answer review completes", false, error.message);
} finally {
  reviewServer.close();
}

console.log("\n== Idle spinner remaining difficulty split ==");
const splitServer = await startStaticServer();
const { port: splitHttpPort } = splitServer.address();
const splitUrl = `http://127.0.0.1:${splitHttpPort}/plutonium/`;
const splitToday = nyToday();
const splitTodayBoard = buildBoard({ date: splitToday, bank: QUESTIONS });
const readIdleSplit = `(() => {
  const items = ["easy", "medium", "hard"].map((kind) => {
    const node = document.querySelector(".radar-split-item." + kind);
    return {
      kind,
      count: Number(node?.querySelector("em")?.textContent),
      zero: Boolean(node?.classList.contains("is-zero")),
      visible: Boolean(node),
    };
  });
  const radar = document.getElementById("radar");
  const labels = [...(radar?.querySelectorAll("[aria-label]") || [])].map((node) => node.getAttribute("aria-label") || "");
  const html = radar?.innerHTML || "";
  return {
    phase: document.body.dataset.phase,
    idle: document.querySelector(".radar-face.idle strong")?.textContent || "",
    splitText: document.querySelector(".radar-split")?.textContent || "",
    badge: document.querySelector(".radar-badge")?.textContent || "",
    easy: items[0].count,
    medium: items[1].count,
    hard: items[2].count,
    hardZero: items[2].zero,
    itemsVisible: items.every((item) => item.visible),
    labels,
    leak: /data-difficulty|data-round|data-order/.test(html) || labels.some((label) => /round\\s*\\d|sector\\s*\\d|order/i.test(label)),
    countsGone: !document.getElementById("counts"),
    splitFits: (() => {
      const split = document.querySelector(".radar-split");
      const reel = document.getElementById("reel-window");
      if (!split || !reel) return false;
      const splitBox = split.getBoundingClientRect();
      const reelBox = reel.getBoundingClientRect();
      return splitBox.left >= reelBox.left - 0.5 && splitBox.right <= reelBox.right + 0.5 && split.scrollWidth <= split.clientWidth + 1;
    })(),
  };
})()`;

try {
  await withChrome(async (debugPort) => {
    const openSplitPage = async () => {
      const page = await openPage(debugPort, splitUrl, 20000);
      await page.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await page.evaluate(`localStorage.clear(); localStorage.setItem("plutonium_ftue_seen_v1", "1");`);
      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 300));
      return page;
    };

    for (const weekday of [1, 2, 3, 4, 5]) {
      const page = await openSplitPage();
      const expected = RAMPS[weekday];
      const idle = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("practice-btn")?.click();
          document.querySelector('#day-grid button[data-day="${weekday}"]')?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          await wait(80);
          return ${readIdleSplit};
        })()
      `);
      assert(
        `practice weekday ${weekday} idle spinner shows remaining ${expected.easy}/${expected.medium}/${expected.hard}`,
        idle.phase === "category"
          && idle.idle === "???"
          && idle.easy === expected.easy
          && idle.medium === expected.medium
          && idle.hard === expected.hard
          && idle.itemsVisible
          && idle.hardZero === (expected.hard === 0)
          && idle.countsGone
          && idle.splitFits
          && !idle.leak
          && idle.labels.some((label) => label.toLowerCase().includes(`${expected.easy} easy`) && label.toLowerCase().includes(`${expected.hard} hard remaining`))
          && !/EASY|MED|HARD/.test(idle.splitText || ""),
        JSON.stringify({ idle, expected }),
      );
      await page.close();
    }

    {
      const page = await openSplitPage();
      const afterRound = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.getElementById("liftoff-btn")?.click();
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          const before = ${readIdleSplit};
          document.querySelector('.fuel[data-value="40"]')?.click();
          const spinStart = Date.now();
          while (!document.querySelector(".reel-window.landed") && Date.now() - spinStart < 4000) await wait(20);
          const landed = document.querySelector(".radar-badge")?.textContent || "";
          const qStart = Date.now();
          while (document.body.dataset.phase !== "question" && Date.now() - qStart < 5000) await wait(40);
          document.getElementById("skip-btn")?.click();
          const fStart = Date.now();
          while (document.body.dataset.phase !== "feedback" && Date.now() - fStart < 8000) await wait(40);
          const feedbackBadge = document.querySelector(".radar-badge")?.textContent || "";
          const feedbackIdle = document.querySelector(".radar-face.idle");
          document.getElementById("next-btn")?.click();
          const cStart = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - cStart < 4000) await wait(40);
          await wait(80);
          return { before, landed, feedbackBadge, feedbackIdle: Boolean(feedbackIdle), after: ${readIdleSplit} };
        })()
      `);
      const landedKey = String(afterRound.landed || "").toLowerCase();
      const expectedAfter = remainingAfter(splitTodayBoard, 1);
      assert(
        "idle spinner remaining counts decrement after a used difficulty",
        afterRound.before.easy === splitTodayBoard.remaining.easy
          && afterRound.before.medium === splitTodayBoard.remaining.medium
          && afterRound.before.hard === splitTodayBoard.remaining.hard
          && /^(EASY|MEDIUM|HARD)$/.test(afterRound.landed)
          && afterRound.feedbackBadge === afterRound.landed
          && afterRound.feedbackIdle === false
          && afterRound.after.phase === "category"
          && afterRound.after.idle === "???"
          && afterRound.after.easy === expectedAfter.easy
          && afterRound.after.medium === expectedAfter.medium
          && afterRound.after.hard === expectedAfter.hard
          && afterRound.after[landedKey] === afterRound.before[landedKey] - 1
          && !afterRound.after.leak,
        JSON.stringify({ afterRound, expectedAfter, landedKey }),
      );

      await page.send("Page.reload", { ignoreCache: true });
      await new Promise((resolve) => setTimeout(resolve, 400));
      const restored = await page.evaluate(`
        (async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const start = Date.now();
          while (document.body.dataset.phase !== "category" && Date.now() - start < 4000) await wait(40);
          await wait(80);
          return ${readIdleSplit};
        })()
      `);
      assert(
        "refresh restore keeps idle spinner remaining counts in sync",
        restored.phase === "category"
          && restored.idle === "???"
          && restored.easy === expectedAfter.easy
          && restored.medium === expectedAfter.medium
          && restored.hard === expectedAfter.hard
          && restored.badge === ""
          && !restored.leak,
        JSON.stringify({ restored, expectedAfter }),
      );
      await page.close();
    }
  });
} catch (error) {
  assert("idle spinner remaining split flow completes", false, error.message);
} finally {
  splitServer.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
