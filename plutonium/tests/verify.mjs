import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { matchAnswer } from "../js/matcher.js";
import {
  BASE_MAX,
  maxPossible,
  scoreRound,
} from "../js/board.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(root, "js/app.js"), "utf8");
const audioSource = readFileSync(join(root, "js/audio.js"), "utf8");
const htmlSource = readFileSync(join(root, "index.html"), "utf8");
const cssSource = readFileSync(join(root, "css/app.css"), "utf8");
const planetsSource = readFileSync(join(root, "js/planets.js"), "utf8");
const boardSource = readFileSync(join(root, "js/board.js"), "utf8");
const launchpadSource = readFileSync(join(root, "js/launchpad.js"), "utf8");
const hapticsSource = readFileSync(join(root, "js/haptics.js"), "utf8");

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
assert("fuel efficiency helper is removed", !/wagerEfficiency/.test(boardSource) && !/wagerEfficiency/.test(appSource));
assert("flight log omits fuel efficiency", !/FUEL EFF/.test(appSource) && !/% fuel/.test(appSource));

console.log("\n== Timer, flow, and audio defaults ==");
assert("timeout miss awards 0", scoreRound({ wager: 40, correct: false }) === 0);
assert("timeout leaves score unchanged", 30 + scoreRound({ wager: 80, correct: false }) === 30);
assert("question timer is 20 seconds", /QUESTION_MS\s*=\s*20000/.test(appSource));
assert("question HUD starts at 20s", appSource.includes(">20s<") || appSource.includes('"20s"') || /id="timer">20s</.test(appSource));
assert("timer uses whole seconds", /Math\.ceil\(left \/ 1000\)/.test(appSource) && !appSource.includes("20.0s") && !appSource.includes("toFixed(1)"));
assert("legacy 30s timer removed", !appSource.includes("30000") && !appSource.includes("30.0s"));
assert("spin radar button removed", !/spin-btn|SPIN RADAR/i.test(appSource) && !/spin-btn|SPIN RADAR/i.test(htmlSource));
assert("launch button removed", !/launch-btn|>LAUNCH</i.test(appSource) && !/launch-btn|>LAUNCH</i.test(htmlSource));
assert("fuel selection auto-spins radar", /function placeBet[\s\S]*spinReel\(\)/.test(appSource));
assert("radar lock auto-starts the question", /function spinReel[\s\S]*startQuestion\(\)/.test(appSource));
assert("verbose how-to copy is removed", !/auto-spins/.test(appSource) && !/20 seconds/.test(appSource) && !/A miss has no penalty/.test(appSource));
assert("fuel cells omit checkmarks and X marks", !/result\.correct \? " ✓"/.test(appSource) && !/ " ×"/.test(appSource));
assert("miss headline is Landed among the stars", appSource.includes("Landed among the stars"));
assert("miss headline drops SIGNAL LOST and +0", !/SIGNAL LOST/.test(appSource) && !/SIGNAL LOST · \+0/.test(appSource) && !/Signal lost \+0/i.test(appSource));
assert("start status is Ready for lift off", appSource.includes("Ready for lift off") && htmlSource.includes("Ready for lift off"));
assert("score HUD uses integer state.score", /function renderScoreHud[\s\S]*state\.score/.test(appSource) && !/scoreLabel\.textContent = .*displayScore/.test(appSource));
assert("logo returns to today's round", /id="home-logo"/.test(htmlSource) && /function goHome/.test(appSource) && /homeLogo\.addEventListener\("click", goHome\)/.test(appSource));
assert("difficulty spin lasts about 2 seconds", /SPIN_MS\s*=\s*2000/.test(appSource));
assert("sound defaults on unless stored mute", /return localStorage.getItem\(MUTE_KEY\) === "1"/.test(audioSource));
assert("iOS playback audio session is requested", /audioSession\.type = "playback"/.test(audioSource));
assert("audio unlock listens for touch and pointer gestures", /touchstart/.test(audioSource) && /pointerdown/.test(audioSource));
assert("turning sound on plays a confirmation chime", /soundOnChime/.test(appSource) && /export function soundOnChime/.test(audioSource));
assert("HTML audio fallback exists for mobile playback", /playsInline/.test(audioSource) && /data:audio\/wav/.test(audioSource));
assert("spin uses mechanical ticker without pitch slide", /export function reelTick\(\)/.test(audioSource) && !/reelTick\(intensity/.test(audioSource) && !/920 \+ intensity/.test(audioSource));
assert("thruster duration scales from a deep 10-point burn", /export function thrusterDuration/.test(audioSource) && /0\.92 \+ t \* 0\.98/.test(audioSource));
assert("orbit progress uses curved SVG path dash", /orbit-trail/.test(planetsSource) && /strokeDashoffset/.test(planetsSource) && /getPointAtLength/.test(planetsSource));
assert("64-bit astronaut is in the flight deck", /id="astronaut"/.test(planetsSource) && /astronaut-bob/.test(cssSource));
assert("visualViewport pins the mobile layout", /visualViewport/.test(appSource) && /--vvh/.test(cssSource) && /--vv-top/.test(cssSource));

console.log("\n== Launchpad intro and liftoff ==");
assert("launchpad intro markup is present", /id="launchpad"/.test(htmlSource) && /id="liftoff-btn"/.test(htmlSource));
assert("intro title and tagline are cute and short", htmlSource.includes("PLUTONIUM") && htmlSource.includes("Make it to Pluto"));
assert("single intro CTA is READY FOR LIFT OFF", htmlSource.includes("READY FOR LIFT OFF") && /id="liftoff-btn"/.test(htmlSource));
assert("intro has no extra how-to paragraphs", !/auto-spins/.test(htmlSource) && !/20 seconds/.test(htmlSource) && !/how to play/i.test(htmlSource));
assert("fresh daily shows the launchpad intro", /function showLaunchpad/.test(appSource) && /showLaunchpad\(\)/.test(appSource) && /todayHasSavedRun/.test(appSource));
assert("returning daily runs skip the intro", /todayHasSavedRun/.test(appSource) && /dailyResult/.test(appSource) && /dailyStarted/.test(appSource));
assert("tapping READY FOR LIFT OFF starts the liftoff", /beginLiftoff/.test(appSource) && /liftoffBtn\.addEventListener\("click"/.test(appSource));
assert("liftoff unlocks audio on the user gesture", /function beginLiftoff[\s\S]*unlockAudio\(\)/.test(appSource) && /liftoffBtn\.addEventListener\("pointerdown"/.test(appSource));
assert("liftoff plays a deep retro rocket sound", /export function rocketLiftoff/.test(audioSource) && /rocketLiftoff\(\)/.test(appSource));
assert("liftoff rumble haptic exists", /export function hapticLiftoff/.test(hapticsSource) && /hapticLiftoff\(\)/.test(appSource));
assert("intro scene draws rocket, pad, astronaut, and Pluto", /launch-rocket/.test(launchpadSource) && /launch-pad/.test(launchpadSource) && /launch-astro/.test(launchpadSource) && /launch-pluto/.test(launchpadSource));
assert("liftoff fire and smoke erupt at the bottom", /id="liftoff-fx"/.test(htmlSource) && /pixel-flame/.test(cssSource) && /pixel-smoke/.test(cssSource) && /liftoffFxMarkup/.test(launchpadSource));
assert("intro lifts upward into the game", /launchpad-lift/.test(cssSource) && /translateY\(-112%\)/.test(cssSource) && /classList\.add\("lifting"\)/.test(appSource));
assert("liftoff lasts about 1.0 to 1.2 seconds", /wait\(160\)/.test(appSource) && /wait\(960\)/.test(appSource));
assert("reduced motion skips the liftoff travel", /prefers-reduced-motion/.test(cssSource) && /prefersReducedMotion/.test(appSource) && /launchpad\.fading/.test(cssSource));
assert("finished liftoff removes the overlay", /function finishLiftoff[\s\S]*hideLaunchpad\(\)/.test(appSource) && /function hideLaunchpad[\s\S]*classList\.add\("hidden"\)/.test(appSource));
assert("logo still returns to today's round after liftoff", /function goHome[\s\S]*hideLaunchpad\(\)/.test(appSource) && /homeLogo\.addEventListener\("click", goHome\)/.test(appSource));
assert("HUD still says Ready for lift off at Earth", appSource.includes("Ready for lift off") && htmlSource.includes("Ready for lift off"));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
