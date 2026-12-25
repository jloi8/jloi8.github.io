import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashString, mulberry32, shuffle } from "../js/rng.js";
import { CATEGORIES, KIND_LABELS, PROPS, propsByCategory } from "../js/props.js";
import {
  assertDailyShape,
  buildDailyParlay,
  buildParlay,
  dailySeed,
  daysBetween,
  nyToday,
  nyYesterday,
  parlayNumber,
} from "../js/daily.js";
import {
  LEG_COUNT,
  MULTIPLIERS,
  POT_LADDER,
  STARTING_STAKE,
  answerLeg,
  cashOut,
  continueAfterReveal,
  createRun,
  currentLeg,
  formatGold,
  potAfterHit,
  previewNext,
  rankForPayout,
  rideIt,
  simulateHits,
  simulateWhatIf,
  slipLegs,
  slipTeaserLine,
  startRun,
  startWhatIf,
  bustStamp,
  bustLostLabel,
  canPeekRemaining,
  multiplierLabel,
} from "../js/game.js";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextNyMidnightMs,
  recordDailyCompletion,
  emptyStreak,
} from "../js/streak.js";
import { SHARE_URL, buildShareText, shareLegSquares } from "../js/share.js";
import { SHARE_CARD_FOOTER, SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH, shareCardHasPuzzleNumber } from "../js/share-card.js";
import {
  PLUTONIUM_STORE_KEY,
  PLUTONIUM_STREAK_KEY,
  PARLAY_DAILY_KEY,
  PARLAY_STREAK_KEY,
  studioFooterGames,
  studioFooterHtml,
  plutoniumCompletedToday,
  parlayCompletedToday,
} from "../js/studio.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const htmlSource = readFileSync(join(root, "index.html"), "utf8");
const cssSource = readFileSync(join(root, "css/app.css"), "utf8");
const appSource = readFileSync(join(root, "js/app.js"), "utf8");
const shareCardSource = readFileSync(join(root, "js/share-card.js"), "utf8");
const studioSource = readFileSync(join(root, "js/studio.js"), "utf8");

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
    buf.toString("ascii", 12, 16) === "IHDR";
  return {
    exists: true,
    png,
    width: png ? buf.readUInt32BE(16) : 0,
    height: png ? buf.readUInt32BE(20) : 0,
    bytes: buf.length,
  };
}

function memoryStorage(seed = {}) {
  const data = { ...seed };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
}

assert("hashString is deterministic", hashString("parlay:2026-12-25") === hashString("parlay:2026-12-25"));
assert("hashString changes with input", hashString("a") !== hashString("b"));
const rngA = mulberry32(12345);
const rngB = mulberry32(12345);
assert("mulberry32 is deterministic", rngA() === rngB() && rngA() === rngB());
assert("shuffle keeps length", shuffle([1, 2, 3, 4], mulberry32(9)).length === 4);

assert("prop bank has 180+ props", PROPS.length >= 180, `got ${PROPS.length}`);
assert("at least 10 categories", CATEGORIES.length >= 10, `got ${CATEGORIES.length}`);
assert("every category has props", CATEGORIES.every((cat) => propsByCategory(cat).length >= 12));
assert("prop ids are unique", new Set(PROPS.map((p) => p.id)).size === PROPS.length);
assert(
  "every prop has a valid answer index",
  PROPS.every((p) => p.answer === 0 || p.answer === 1),
);
assert(
  "every prop has two distinct options",
  PROPS.every((p) => p.a && p.b && p.a !== p.b),
);
assert(
  "every prop has a non-empty explanation",
  PROPS.every((p) => typeof p.fact === "string" && p.fact.trim().length >= 12),
);
assert(
  "every prop has a prompt and category",
  PROPS.every((p) => p.prompt && CATEGORIES.includes(p.category) && KIND_LABELS[p.kind]),
);
assert("36 days of 5-leg parlays fit in the bank", PROPS.length >= 36 * 5);

const day = "2026-12-25";
const dailyA = buildDailyParlay(day);
const dailyB = buildDailyParlay(day);
assert("daily seeding is deterministic", JSON.stringify(dailyA.propIds) === JSON.stringify(dailyB.propIds));
assert("daily seed uses hashString", dailySeed(day) === hashString(`parlay:${day}`));
const shape = assertDailyShape(dailyA);
assert("daily has 5 legs", shape.fiveLegs);
assert("daily has zero duplicate categories", shape.uniqueCategories);
assert("daily has zero duplicate props", shape.uniqueProps);
assert("daily props exist in the bank", shape.knownProps);
assert("parlay #1 is the epoch date", parlayNumber("2026-12-25") === 1);
assert("parlay number advances by day", parlayNumber("2026-12-26") === 2);
assert("daysBetween counts calendar days", daysBetween("2026-12-25", "2026-12-31") === 6);
assert("nyYesterday steps back one NY date", nyYesterday("2026-12-25") === "2026-12-24");
assert("nyToday returns YYYY-MM-DD", /^\d{4}-\d{2}-\d{2}$/.test(nyToday()));

let uniqueAcrossDays = true;
const seenCats = [];
for (let i = 0; i < 40; i += 1) {
  const date = new Date(Date.UTC(2026, 11, 25 + i));
  const iso = date.toISOString().slice(0, 10);
  const parlay = buildDailyParlay(iso);
  const dayShape = assertDailyShape(parlay);
  if (!dayShape.fiveLegs || !dayShape.uniqueCategories || !dayShape.uniqueProps) uniqueAcrossDays = false;
  seenCats.push(parlay.categories.join(","));
}
assert("40 consecutive days keep unique categories and props", uniqueAcrossDays);
assert("different dates can produce different parlays", new Set(seenCats).size > 1);

const other = buildParlay(dailySeed("2026-12-26"));
assert("next day is not a clone of day 1", other.propIds.join() !== dailyA.propIds.join());

assert("starting stake is $100", STARTING_STAKE === 100);
assert("five escalating multipliers", MULTIPLIERS.join() === "1.5,2,2.5,3,4");
assert("leg 1 pays $150", potAfterHit(0, 100) === 150);
assert("leg 2 pays $300", potAfterHit(1, 150) === 300);
assert("leg 3 pays $750", potAfterHit(2, 300) === 750);
assert("leg 4 pays $2,250", potAfterHit(3, 750) === 2250);
assert("leg 5 pays $9,000", potAfterHit(4, 2250) === 9000);
assert("pot ladder matches cash-out ranks", POT_LADDER.join() === "100,150,300,750,2250,9000");
assert("formatGold uses thousands separators", formatGold(2250) === "$2,250");

assert("rank $0 is Busted Drifter", rankForPayout(0).title === "Busted Drifter");
assert("rank $150 is Saloon Regular", rankForPayout(150).title === "Saloon Regular");
assert("rank $300 is Card Sharp", rankForPayout(300).title === "Card Sharp");
assert("rank $750 is Frontier Gambler", rankForPayout(750).title === "Frontier Gambler");
assert("rank $2250 is Gold Rush Baron", rankForPayout(2250).title === "Gold Rush Baron");
assert("rank $9000 is High Noon Legend", rankForPayout(9000).title === "High Noon Legend");

const parlay = buildDailyParlay(day);
let run = startRun(createRun({ mode: "daily", date: day, number: 1, parlay }));
assert("startRun opens leg 1", run.phase === "leg" && run.legIndex === 0 && run.pot === 100);

const first = currentLeg(run);
run = answerLeg(run, first.answer);
assert("hit reveal keeps the grown pot", run.phase === "reveal" && run.lastHit === true && run.pot === 150);
run = continueAfterReveal(run);
assert("hit on leg 1 opens the standoff", run.phase === "standoff");
const preview = previewNext(run);
assert("standoff preview hides the question", preview && preview.category && preview.typeLabel && preview.multiplier === 2 && !preview.prompt);
assert("standoff preview shows next pot", preview.nextPot === 300);

const cashed = cashOut(run);
assert("cash out after leg 1 locks $150", cashed.completed && cashed.cashedOut && cashed.payout === 150 && cashed.phase === "results");

const rode = rideIt(run);
assert("ride it advances to leg 2", rode.phase === "leg" && rode.legIndex === 1 && rode.pot === 150);

let miss = startRun(createRun({ mode: "daily", date: day, number: 1, parlay }));
miss = answerLeg(miss, 1 - currentLeg(miss).answer);
miss = continueAfterReveal(miss);
assert("missing leg 1 busts to $0", miss.busted && miss.payout === 0 && miss.lostPot === 100);

const cash3 = simulateHits(parlay, 3, 3);
assert("cash out after leg 3 locks $750", cash3.payout === 750 && cash3.cashedOut && rankForPayout(cash3.payout).title === "Frontier Gambler");

const bust5 = simulateHits(parlay, 4, null);
assert("riding four hits then missing leg 5 busts", bust5.busted && bust5.legIndex === 4 && bust5.lostPot === 2250 && bust5.payout === 0);

const sweep = simulateHits(parlay, 5, null);
assert("five hits sweep to $9,000", sweep.payout === 9000 && !sweep.busted && sweep.completed);

const storage = memoryStorage();
const firstStreak = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-25", yesterdayNY: "2026-12-24", storage });
assert("first daily completion starts a streak", firstStreak.currentStreak === 1 && firstStreak.bestStreak === 1);
const again = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-25", yesterdayNY: "2026-12-24", storage });
assert("same-day completion does not double-count", again.currentStreak === 1);
const nextDay = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-26", yesterdayNY: "2026-12-25", storage });
assert("consecutive day extends the streak", nextDay.currentStreak === 2 && nextDay.bestStreak === 2);
const skipped = recordDailyCompletion({ mode: "daily", todayNY: "2026-12-28", yesterdayNY: "2026-12-27", storage });
assert("a missed day resets the current streak", skipped.currentStreak === 1 && skipped.bestStreak === 2);
const practice = recordDailyCompletion({ mode: "practice", todayNY: "2026-12-29", yesterdayNY: "2026-12-28", storage });
assert("practice does not change the streak", practice.currentStreak === 1);
assert("empty streak starts at zero", emptyStreak().currentStreak === 0);

assert("countdown formats HH:MM:SS", formatCountdown(3661000) === "01:01:01");
const noonNy = new Date("2026-12-25T17:00:00Z");
const remain = msUntilNextNyMidnight(noonNy);
assert("countdown to NY midnight is within 24h", remain > 0 && remain <= 24 * 60 * 60 * 1000);
assert("next NY midnight is after now", nextNyMidnightMs(noonNy) > noonNy.getTime());
assert("NY midnight lands on the next NY date", nyToday(new Date(nextNyMidnightMs(noonNy))) === "2026-12-26");

const shareCash = buildShareText(cash3);
assert("cash-out share text is spoiler-free", shareCash.includes("Cashed Out $750") && shareCash.includes("Frontier Gambler") && !shareCash.includes(parlay.legs[0].prompt));
assert("share text includes the public URL", shareCash.includes(SHARE_URL));
assert("share squares include all five multipliers", ["1.5×", "2.0×", "2.5×", "3.0×", "4.0×"].every((label) => shareLegSquares(cash3).includes(label)));
const shareBust = buildShareText(bust5);
assert("bust share text records the lost pot", shareBust.includes("Busted on Leg 5") && shareBust.includes("$2,250"));

assert("share card is 9:16", SHARE_CARD_WIDTH === 1080 && SHARE_CARD_HEIGHT === 1920);
assert("share card footer has no puzzle number", SHARE_CARD_FOOTER === "plutonium.day/parlay");

assert("index uses cache-bust query", htmlSource.includes("app.css?v=20261225b") && htmlSource.includes("app.js?v=20261225b"));
assert("OG tags point at plutonium.day/parlay", htmlSource.includes("https://plutonium.day/parlay") && htmlSource.includes("og-image.png"));
assert("Twitter card tags are present", htmlSource.includes("twitter:card") && htmlSource.includes("summary_large_image"));
assert("viewport uses dvh-friendly mobile meta", htmlSource.includes("viewport-fit=cover"));
assert("CSS sets visualViewport height vars", cssSource.includes("--vv-height") && cssSource.includes("100dvh"));
assert("CSS keeps a full-height stage", cssSource.includes(".stage") && cssSource.includes("min-height: 0"));
assert("app updates visualViewport height", appSource.includes("visualViewport") && appSource.includes("--vv-height"));
assert("sound defaults on", !appSource.includes("muted = true"));
assert("practice mode exists", htmlSource.includes("PRACTICE") && appSource.includes("startPractice"));
assert("FTUE is gated to leg 1", appSource.includes("legIndex !== 0") && appSource.includes("phase !== \"leg\""));
assert("results never start FTUE", appSource.includes("maybeStartFtue"));

const og = pngInfo(join(root, "og-image.png"));
assert("og-image.png exists", og.exists && og.png, JSON.stringify(og));
assert("og-image.png is 1200x630", og.width === 1200 && og.height === 630, `${og.width}x${og.height}`);

assert("LEG_COUNT is 5", LEG_COUNT === 5);

const teaserRun = createRun({ mode: "daily", date: day, number: 1, parlay });
const teaser = slipTeaserLine(teaserRun);
assert("upfront slip teaser lists all five legs", slipLegs(teaserRun).length === 5);
assert(
  "upfront slip teaser shows categories and one-decimal multipliers",
  parlay.legs.every((leg, index) => teaser.includes(`L${index + 1} ${multiplierLabel(MULTIPLIERS[index])} ${leg.category}`)),
  teaser,
);
assert("slip teaser uses the compact middot ladder", teaser.includes(" · ") && teaser.startsWith("L1 1.5×"));
assert("launch and live play render the 5-leg slip", appSource.includes("slipHtml(run)") && appSource.includes("slip-teaser") && cssSource.includes(".slip-teaser"));

const liveHit = startRun(createRun({ mode: "daily", date: day, number: 1, parlay }));
const afterHit = answerLeg(liveHit, currentLeg(liveHit).answer);
assert("hit updates the slip with a check mark", slipLegs(afterHit)[0].mark === "✅" && slipLegs(afterHit)[0].status === "hit");
assert("cash-out marks the locked leg with a money bag", slipLegs(cash3)[2].mark === "💰" && slipLegs(cash3)[2].status === "cash");
assert("later legs stay blank after a cash-out", slipLegs(cash3)[3].mark === "" && slipLegs(cash3)[4].status === "ahead");
assert("bust marks the missed leg with a skull", slipLegs(bust5)[4].mark === "💀" && slipLegs(bust5)[4].status === "bust");

assert("cash-out after leg 3 can peek remaining legs", canPeekRemaining(cash3) && startWhatIf(cash3)?.legIndex === 3);
assert("a sweep cannot peek remaining legs", !canPeekRemaining(sweep));
assert("a bust cannot peek remaining legs", !canPeekRemaining(bust5));
const lockedPayout = cash3.payout;
const smart = simulateWhatIf(cash3, [false]);
assert("what-if peek does not change the locked payout", smart.payout === lockedPayout && cash3.payout === 750);
assert("what-if bust stamps SMART CALL", smart.verdict === "SMART CALL — Would've busted on Leg 4!", smart.verdict);
const greedy = simulateWhatIf(cash3, [true, true]);
assert("what-if sweep stamps LEFT ON THE TABLE", greedy.verdict === "LEFT $8,250 ON THE TABLE!", greedy.verdict);
assert("what-if peek UI is on the cash-out scorecard", appSource.includes("PEEK REMAINING LEGS") && appSource.includes("SEE WHAT WOULD'VE HAPPENED") && appSource.includes("whatIfVerdict"));

assert("leg 5 bust stamp is iconic", bustStamp(bust5) === "💀 BUSTED ON LEG 5");
assert("leg 5 bust records the peak pot lost", bustLostLabel(bust5) === "-$2,250");
assert("results screen renders the bust stamp", appSource.includes("bust-stamp") && appSource.includes("bustStamp(run)"));
assert("share card draws the leg 5 bust stamp", shareCardSource.includes("bustStamp(run)") && shareCardSource.includes("bustLostLabel(run)"));
assert("share card is a saloon ticket with cowboy and ticket ladder", shareCardSource.includes("SALOON PARLAY") && shareCardSource.includes("COWBOY_ROWS") && shareCardSource.includes("slipLegs"));
assert("share card footer has no puzzle number", SHARE_CARD_FOOTER === "plutonium.day/parlay" && !shareCardHasPuzzleNumber(SHARE_CARD_FOOTER) && !shareCardSource.includes("Parlay #"));

assert("Plutonium daily store key matches make-it-to-pluto-v1", PLUTONIUM_STORE_KEY === "make-it-to-pluto-v1");
assert("Plutonium streak key matches plutonium_streak_v1", PLUTONIUM_STREAK_KEY === "plutonium_streak_v1");
const studioStore = memoryStorage({
  [PLUTONIUM_STREAK_KEY]: JSON.stringify({ lastCompletedDate: "2026-12-25" }),
  [PARLAY_DAILY_KEY]: JSON.stringify({ date: "2026-12-25", completed: true }),
});
assert("Plutonium checkmark uses today's NY streak date", plutoniumCompletedToday("2026-12-25", studioStore));
assert("Parlay checkmark uses today's completed daily", parlayCompletedToday("2026-12-25", studioStore));
const plutoniumStoreOnly = memoryStorage({
  [PLUTONIUM_STORE_KEY]: JSON.stringify({ dailyResult: { date: "2026-12-25", score: 120 } }),
});
assert("Plutonium checkmark also reads the dailyResult store", plutoniumCompletedToday("2026-12-25", plutoniumStoreOnly));
assert("yesterday's Plutonium finish does not earn today's check", !plutoniumCompletedToday("2026-12-26", studioStore));
const footer = studioFooterGames("2026-12-25", studioStore);
assert("studio footer lists Plutonium, Lyric Drop, and Parlay", footer.map((game) => game.href).join() === "/,/lyric/,/parlay/");
assert("studio footer checkmarks completed games", footer.find((game) => game.id === "plutonium").done && footer.find((game) => game.id === "parlay").done && !footer.find((game) => game.id === "lyric").done);
const lyricStore = memoryStorage({
  lyric_drop_streak_v1: JSON.stringify({ lastCompletedDate: "2026-12-25" }),
});
assert("Lyric Drop checkmark uses today's NY streak date", studioFooterGames("2026-12-25", lyricStore).find((game) => game.id === "lyric").done);
assert("studio footer markup includes More on plutonium.day", studioFooterHtml("2026-12-25", studioStore).includes("More on plutonium.day") && studioFooterHtml("2026-12-25", studioStore).includes("✓"));
assert("results render the studio cross-link footer", appSource.includes("studioFooterHtml") && cssSource.includes(".studio-footer"));
assert("studio helper documents Plutonium keys", studioSource.includes("make-it-to-pluto-v1") && studioSource.includes("plutonium_streak_v1"));

assert("CSS uses 2px pixel borders and hard shadows", cssSource.includes("border: 2px solid") && cssSource.includes("box-shadow: 3px 3px 0") && cssSource.includes("Press Start 2P"));
assert("desktop app shell stays borderless and centered", /#app \{[\s\S]*border:\s*0/.test(cssSource) && /#app \{[\s\S]*box-shadow:\s*none/.test(cssSource) && cssSource.includes("--app-col: min(430px, 100%)"));
assert("header controls share one pixel height", /--header-btn-h:\s*30px/.test(cssSource) && /\.top-actions \.chip-btn \{[\s\S]*height:\s*var\(--header-btn-h\)/.test(cssSource));
assert("sound and help buttons are identical squares", /\.info-btn,\s*\.mute-btn \{[\s\S]*width:\s*var\(--header-btn-h\)/.test(cssSource) && /\.info-btn,\s*\.mute-btn \{[\s\S]*height:\s*var\(--header-btn-h\)/.test(cssSource));
assert("status line stays a single uncluttered HUD row", cssSource.includes(".status-line") && cssSource.includes("white-space: nowrap") && htmlSource.includes('id="status-line"'));
assert("cowboy sprite appears on launch, play, and scorecard", appSource.includes("cowboySvg(5)") && appSource.includes("cowboySvg(3)") && appSource.includes("cowboySvg(4)"));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
