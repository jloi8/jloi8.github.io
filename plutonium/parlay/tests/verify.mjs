import { spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashString, mulberry32, shuffle } from "../js/rng.js";
import { CATEGORIES, KIND_LABELS, PROPS, propsByCategory } from "../js/props.js";
import {
  assertDailyShape,
  buildDailyParlay,
  buildParlay,
  buildPracticeParlay,
  dailySeed,
  daysBetween,
  nyToday,
  nyYesterday,
  parlayDayIndex,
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
  canReorderLegs,
  multiplierLabel,
  moveLeg,
  rideRiskCopy,
  hydrateRun,
  whatIfVerdictKind,
} from "../js/game.js";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextNyMidnightMs,
  recordDailyCompletion,
  emptyStreak,
} from "../js/streak.js";
import { SHARE_URL, buildShareText, shareLegSquares } from "../js/share.js";
import {
  challengeBanner,
  challengeShareUrl,
  challengeVerdict,
  parseChallenge,
} from "../js/challenge.js";
import { formatNyDate } from "../js/daily.js";
import {
  GAME_ID,
  betterThanPercent,
  clampScore,
  groupBucketsByPayout,
  loadDailyStats,
  normalizeDailyStats,
  percentileHeadline,
  shareTopLine,
} from "../js/api.js";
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
const propsSource = readFileSync(join(root, "js/props.js"), "utf8");
const audioSource = readFileSync(join(root, "js/audio.js"), "utf8");
const studioSource = readFileSync(join(root, "js/studio.js"), "utf8");
const apiSource = readFileSync(join(root, "js/api.js"), "utf8");
const shareSource = readFileSync(join(root, "js/share.js"), "utf8");
const challengeSource = readFileSync(join(root, "js/challenge.js"), "utf8");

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
const ouHlCount = PROPS.filter((p) => p.kind === "ou" || p.kind === "hl").length;
const abCount = PROPS.filter((p) => p.kind === "ab").length;
assert("prop mix has 70+ over/under and higher/lower showdowns", ouHlCount >= 70, `got ${ouHlCount}`);
assert("drier binary trivia is no longer the majority", abCount <= 60, `got ${abCount}`);
assert("replaced capital trivia with stat showdowns", !propsSource.includes("What is the capital of Australia?") && propsSource.includes("Australia's total area — Over or Under 7 million km²?"));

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
assert("epoch dayIndex is 0", parlayDayIndex("2026-12-25") === 0);
assert("day before epoch has negative dayIndex", parlayDayIndex("2026-12-24") === -1);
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
assert("hit on leg 1 opens the combined standoff", run.phase === "standoff" && run.lastHit === true && run.pot === 150);
assert("legacy hit reveal hydrates into the standoff", hydrateRun({ ...run, phase: "reveal" }).phase === "standoff");
const preview = previewNext(run);
assert("standoff preview hides the question", preview && preview.category && preview.typeLabel && preview.multiplier === 2 && !preview.prompt);
assert("standoff preview shows next pot", preview.nextPot === 300);
assert("ride copy names the dollar swing", rideRiskCopy(preview) === `RISK $150 ON ${preview.category.toUpperCase()} TO WIN $300`);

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
assert("cash-out share URL carries the payout challenge", shareCash.includes("https://plutonium.day/parlay/?vs=750"));
assert("share squares include all five multipliers", ["1.5×", "2.0×", "2.5×", "3.0×", "4.0×"].every((label) => shareLegSquares(cash3).includes(label)));
const shareBust = buildShareText(bust5);
assert("bust share text records the lost pot", shareBust.includes("Busted on Leg 5") && shareBust.includes("$2,250"));
assert("bust share URL carries the busted leg", shareBust.includes("https://plutonium.day/parlay/?vs=bust5"));

assert("share card is 9:16", SHARE_CARD_WIDTH === 1080 && SHARE_CARD_HEIGHT === 1920);
assert("share card footer has no puzzle number", SHARE_CARD_FOOTER === "plutonium.day/parlay");

assert("index uses cache-bust query", htmlSource.includes("app.css?v=20261230a") && htmlSource.includes("app.js?v=20261230a"));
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
assert("what-if bust stamps a genius cash out", smart.verdict === "GENIUS CASH OUT — DODGED A LEG 4 BUST", smart.verdict);
assert("what-if genius verdict kind is genius", whatIfVerdictKind(cash3, smart.whatIf) === "genius");
const greedy = simulateWhatIf(cash3, [true, true]);
assert("what-if sweep stamps money left on the table", greedy.verdict === "LEFT $8,250 ON THE TABLE 💀", greedy.verdict);
assert("what-if left verdict kind is left", whatIfVerdictKind(cash3, greedy.whatIf) === "left");
assert("what-if peek UI is on the cash-out scorecard", appSource.includes("PEEK REMAINING LEGS") && appSource.includes("SEE WHAT WOULD'VE HAPPENED") && appSource.includes("whatIfVerdict"));
assert("final ticket stamps the bold what-if verdict", appSource.includes("ticket-verdict") && cssSource.includes(".ticket-verdict.is-genius") && cssSource.includes(".ticket-verdict.is-left"));
const shareGenius = buildShareText({ ...cash3, whatIfLine: smart.verdict });
assert("share text includes the genius cash-out verdict", shareGenius.includes("GENIUS CASH OUT — DODGED A LEG 4 BUST"));
const shareLeft = buildShareText({ ...cash3, whatIfLine: greedy.verdict });
assert("share text includes the left-on-the-table verdict", shareLeft.includes("LEFT $8,250 ON THE TABLE 💀"));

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
assert("studio footer lists Plutonium, Snowline, and Parlay", footer.map((game) => game.href).join() === "/,/snowline/,/parlay/");
assert("studio footer checkmarks completed games", footer.find((game) => game.id === "plutonium").done && footer.find((game) => game.id === "parlay").done && !footer.find((game) => game.id === "snowline").done);
const lyricStore = memoryStorage({
  lyric_drop_streak_v1: JSON.stringify({ lastCompletedDate: "2026-12-25" }),
});
const snowlineStore = memoryStorage({
  snowline_streak_v1: JSON.stringify({ lastCompletedDate: "2026-12-25" }),
});
assert("Snowline checkmark uses today's NY streak date", studioFooterGames("2026-12-25", snowlineStore).find((game) => game.id === "snowline").done);
assert("studio footer markup includes More on plutonium.day", studioFooterHtml("2026-12-25", studioStore).includes("More on plutonium.day") && studioFooterHtml("2026-12-25", studioStore).includes("✓"));
assert("results render the studio cross-link footer", appSource.includes("studioFooterHtml") && cssSource.includes(".studio-footer"));
assert("studio helper documents Plutonium keys", studioSource.includes("make-it-to-pluto-v1") && studioSource.includes("plutonium_streak_v1"));

assert("CSS uses 2px pixel borders and hard shadows", cssSource.includes("border: 2px solid") && cssSource.includes("box-shadow: 3px 3px 0") && cssSource.includes("Press Start 2P"));
assert("desktop app shell stays borderless and centered", /#app \{[\s\S]*border:\s*0/.test(cssSource) && /#app \{[\s\S]*box-shadow:\s*none/.test(cssSource) && cssSource.includes("--app-col: min(430px, 100%)"));
assert("header controls share one pixel height", /--header-btn-h:\s*30px/.test(cssSource) && /\.top-actions \.chip-btn \{[\s\S]*height:\s*var\(--header-btn-h\)/.test(cssSource));
assert("sound and help buttons are identical squares", /\.info-btn,\s*\.mute-btn \{[\s\S]*width:\s*var\(--header-btn-h\)/.test(cssSource) && /\.info-btn,\s*\.mute-btn \{[\s\S]*height:\s*var\(--header-btn-h\)/.test(cssSource));
assert("status line stays a single uncluttered HUD row", cssSource.includes(".status-line") && cssSource.includes("white-space: nowrap") && htmlSource.includes('id="status-line"'));
assert("cowboy sprite appears on launch, play, and scorecard", appSource.includes("cowboySvg(5)") && appSource.includes("cowboySvg(3)") && appSource.includes("cowboySvg(4)"));

const orderRun = createRun({ mode: "daily", date: day, number: 1, parlay });
assert("intro slip can be reordered before the deal", canReorderLegs(orderRun));
const swapped = moveLeg(orderRun, 0, 1);
assert("moving leg 1 down swaps the first two categories", swapped.parlay.legs[0].category === orderRun.parlay.legs[1].category && swapped.parlay.legs[1].category === orderRun.parlay.legs[0].category);
assert("dealt runs lock the slip order", !canReorderLegs(startRun(swapped)) && moveLeg(startRun(swapped), 0, 1).parlay.legs[0].id === swapped.parlay.legs[0].id);

assert("hit standoff UI skips the extra continue click", appSource.includes("HIT · +") && appSource.includes("CASH OUT") && appSource.includes("RIDE FOR") && !appSource.includes("TO THE STANDOFF"));
assert("leg 5 sweep goes to the final ticket", appSource.includes("5/5 CLEAN SWEEP") && appSource.includes("FINAL TICKET"));
assert("ride button uses crystal-clear risk copy", appSource.includes("rideRiskCopy") && appSource.includes("ride-risk"));
assert("FTUE skip uses dark saloon ink", cssSource.includes("#ftue-skip") && cssSource.includes("#5e3422") && cssSource.includes("#1b100c"));
assert("header titles get a pixel drop shadow", cssSource.includes("text-shadow: 2px 2px 0 #1b100c"));
assert("splash hides the duplicate top header", cssSource.includes('body[data-phase="launch"] .topbar'));
assert("splash hides the practice sound help utility row", cssSource.includes('body[data-phase="launch"] .top-actions') && !appSource.includes("launch-tools") && !htmlSource.includes("launch-tools"));
assert("header sound icon is a centered 16px Plutonium speaker", htmlSource.includes('width="16" height="16"') && cssSource.includes(".speaker-icon") && cssSource.includes("width: 16px") && cssSource.includes("margin: 0 auto"));
assert("saloon floor frames mesa, doors, felt, and coin stack", htmlSource.includes("saloon-floor") && appSource.includes("coinStackSvg") && appSource.includes("mesaSvg") && appSource.includes("saloonDoorsSvg"));
assert("saloon floor has no duplicate cowboy", !htmlSource.includes("floor-cowboy") && !appSource.includes("floorCowboy"));
assert("final ticket keeps share buttons clear of the saloon floor", cssSource.includes("padding-bottom: 160px") && cssSource.includes('body[data-phase="results"] .saloon-floor'));
assert("every leg pick plays a 500ms suspense beat", appSource.includes("SUSPENSE_MS = 500") && appSource.includes("sfxSuspense") && appSource.includes("is-suspense") && audioSource.includes("export function sfxSuspense"));
assert("suspense pitch escalates on later legs", audioSource.includes("step >= 2") && audioSource.includes("(step - 1) * 90"));
assert("desktop sun square is removed", cssSource.includes(".sun-glow") && /\.sun-glow \{[\s\S]*display:\s*none/.test(cssSource));
assert("slip rows use readable pixel type and padding", cssSource.includes(".slip-row") && cssSource.includes("font-size: 0.42rem") && cssSource.includes("padding: 7px 8px"));
assert("intro slip exposes tap reorder arrows", appSource.includes("slip-arrow") && appSource.includes("moveLeg") && cssSource.includes(".slip-arrow"));

assert("parlay score API is namespaced", GAME_ID === "parlay" && apiSource.includes('game: GAME_ID') && apiSource.includes("game=${encodeURIComponent(GAME_ID)}"));
assert("scores clamp to the $0-$9000 bank", clampScore(-20) === 0 && clampScore(12000) === 9000 && clampScore(750) === 750);
assert("offline or empty stats stay hidden", normalizeDailyStats({ ok: true, totalPlayers: 0, buckets: {} }, 150) === null);
const liveStats = normalizeDailyStats({
  ok: true,
  date: day,
  score: 750,
  totalPlayers: 8,
  percentile: 62,
  topPercent: 38,
  buckets: { 0: 2, 150: 1, 300: 1, 750: 3, 2250: 1 },
}, 750);
assert("live stats normalize for the daily ticket", liveStats && liveStats.totalPlayers === 8 && betterThanPercent(liveStats) === 62);
assert("histogram groups parlay payouts", groupBucketsByPayout(liveStats.buckets).join() === "2,1,1,3,1,0");
assert("percentile headline talks about players today", percentileHeadline(liveStats) === "BETTER THAN 62% OF PLAYERS TODAY");
assert("share top line uses live percentile", shareTopLine(liveStats) === "Top 38%");
const shareTop = buildShareText(cash3, { stats: liveStats });
assert("share headline puts Top X% on line 1", shareTop.split("\n")[0].includes("Top 38%") && shareTop.split("\n")[0].includes("Cashed Out $750"));
assert("share card draws live Top X% when present", shareCardSource.includes("shareTopLine") && shareCardSource.includes("topLine"));
assert("practice never posts a daily score", appSource.includes('state.mode !== "daily"') && appSource.includes("loadDailyStats") && appSource.includes("revealDailyPercentile"));
assert("results render the daily histogram when stats arrive", appSource.includes("BETTER THAN") || apiSource.includes("BETTER THAN") && appSource.includes("daily-rank") && cssSource.includes(".daily-rank-bar.you"));
assert("studio source now lists Snowline", studioSource.includes('id: "snowline"') && studioSource.includes("/snowline/") && !studioSource.includes("Lyric Drop"));
assert("share helper keeps Top X% on the headline", shareSource.includes("line1") && shareSource.includes("topLine"));
assert("splash date is uppercase studio style", formatNyDate("2026-12-25") === "FRIDAY, DEC 25");
assert("challenge parser accepts payouts and busts", parseChallenge("?vs=1800")?.payout === 1800 && parseChallenge("vs=bust5")?.leg === 5 && parseChallenge("?vs=0")?.payout === 0);
assert("challenge parser ignores malformed values", parseChallenge("?vs=9001") === null && parseChallenge("?vs=bust6") === null && parseChallenge("?vs=-3") === null && parseChallenge("?vs=12.5") === null && parseChallenge("?vs=abc") === null);
assert("challenge banners match the three splash states", challengeBanner(parseChallenge("?vs=1800")) === "YOUR FRIEND CASHED OUT $1,800 — CAN YOU BEAT IT?" && challengeBanner(parseChallenge("?vs=bust5")) === "YOUR FRIEND BUSTED ON LEG 5 — DON'T CHOKE" && challengeBanner(parseChallenge("?vs=0")) === "YOUR FRIEND WALKED AWAY EMPTY — BEAT $0");
assert("cash-out challenge URL uses the public slash path", challengeShareUrl(cash3) === "https://plutonium.day/parlay/?vs=750");
assert("bust challenge URL names the failed leg", challengeShareUrl(bust5) === "https://plutonium.day/parlay/?vs=bust5");
assert("higher payout beats a numeric challenge", challengeVerdict(sweep, parseChallenge("?vs=1800")) === "✓ BEAT THE CHALLENGE");
assert("matching payout ties a numeric challenge", challengeVerdict(cash3, parseChallenge("?vs=750")) === "TIED THE CHALLENGE");
assert("lower payout falls short of the challenge", challengeVerdict(cash3, parseChallenge("?vs=1800")) === "FELL SHORT OF $1,800");
assert("any cash beats a busted friend", challengeVerdict(cash3, parseChallenge("?vs=bust5")) === "✓ BEAT THE CHALLENGE");
assert("two busts stamp the shared choke line", challengeVerdict(bust5, parseChallenge("?vs=bust2")) === "BUSTED TOO — TRY TOMORROW");
assert("splash and ticket render challenge UI", appSource.includes("challenge-banner") && appSource.includes("challenge-verdict") && cssSource.includes(".challenge-banner") && challengeSource.includes("parseChallenge"));

const OU_TRUTH = {
  "geo-canberra": [7.69, 7.692],
  "geo-africa-countries": [54],
  "geo-nile-continent": [6650],
  "geo-fuji": [3776],
  "geo-thames": [346],
  "spt-marathon": [26.2, 42.195],
  "spt-rim": [10],
  "spt-soccer-90": [90],
  "spt-stanley": [82],
  "spt-shot-clock": [24],
  "spt-golf-holes": [18],
  "spt-tour": [21],
  "spt-perfect-game": [27],
  "spt-world-cup": [4],
  "spt-olympic-pool": [50],
  "spt-cricket": [5],
  "spt-nba-minutes": [48],
  "mov-psycho": [194],
  "mov-casablanca": [2.92],
  "mov-godfather": [175],
  "mus-liverpool": [66],
  "mus-guitar": [6],
  "mus-piano": [88],
  "mus-reggae": [30],
  "mus-beethoven": [74],
  "mus-octave": [8],
  "mus-cd": [44.1, 44100],
  "mus-strings-bass": [4],
  "sci-boil": [100],
  "sci-mercury": [8],
  "sci-bones": [206],
  "sci-gold": [79],
  "sci-absolute-zero": [-273.15],
  "sci-light": [299792, 300000],
  "sci-circumference": [40075],
  "sci-h2o": [60],
  "sci-venus-day": [243, 225],
  "sci-oxygen-atomic": [8],
  "nat-cheetah": [100, 110],
  "nat-octopus-arms": [8],
  "nat-insect": [6],
  "nat-ostrich": [1.4],
  "tec-windows": [480],
  "tec-byte": [8],
  "tec-usb": [160, 144],
};

function numericTokens(text) {
  return [...String(text || "").replace(/,/g, "").matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => match[0]);
}

function promptLeaksTruth(prompt, truths) {
  const hay = String(prompt || "").replace(/,/g, "");
  return truths.some((truth) => {
    const token = String(truth);
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^0-9.])${escaped}([^0-9.]|$)`).test(hay);
  });
}

const ouProps = PROPS.filter((item) => item.kind === "ou");
const hlProps = PROPS.filter((item) => item.kind === "hl");
assert("rewrote the full spoiler-prone over/under bank", ouProps.length >= 45, `got ${ouProps.length}`);
assert(
  "zero ou or hl prompts use compared with",
  PROPS.filter((item) => item.kind === "ou" || item.kind === "hl").every((item) => !/compared with/i.test(item.prompt)),
);
assert(
  "every ou prop has a recorded truth value",
  ouProps.every((item) => Array.isArray(OU_TRUTH[item.id]) && OU_TRUTH[item.id].length > 0),
  ouProps.filter((item) => !OU_TRUTH[item.id]).map((item) => item.id).join(","),
);
assert(
  "zero ou prompts leak the true answer value",
  ouProps.every((item) => !promptLeaksTruth(item.prompt, OU_TRUTH[item.id] || [])),
  ouProps.filter((item) => promptLeaksTruth(item.prompt, OU_TRUTH[item.id] || [])).map((item) => `${item.id}: ${item.prompt}`).join(" | "),
);
assert(
  "ou answers still match OVER/UNDER against the posted line",
  ouProps.every((item) => {
    const lineMatch = String(item.prompt).replace(/,/g, "").replace(/−/g, "-").match(/Over or Under\s+\$?(-?\d+(?:\.\d+)?)/i);
    if (!lineMatch) return false;
    const line = Number(lineMatch[1]);
    const truth = OU_TRUTH[item.id][0];
    const shouldOver = truth > line;
    return item.a === "OVER" && item.b === "UNDER" && item.answer === (shouldOver ? 0 : 1);
  }),
  ouProps
    .filter((item) => {
      const lineMatch = String(item.prompt).replace(/,/g, "").replace(/−/g, "-").match(/Over or Under\s+\$?(-?\d+(?:\.\d+)?)/i);
      if (!lineMatch) return true;
      const line = Number(lineMatch[1]);
      const truth = OU_TRUTH[item.id]?.[0];
      return item.answer !== (truth > line ? 0 : 1);
    })
    .map((item) => item.id)
    .join(","),
);
assert(
  "hl prompts hide the measured totals",
  hlProps.every((item) => {
    const facts = numericTokens(item.fact).filter((token) => token.length >= 2 || token.includes("."));
    return facts.every((token) => !promptLeaksTruth(item.prompt, [token]));
  }),
  hlProps
    .filter((item) =>
      numericTokens(item.fact)
        .filter((token) => token.length >= 2 || token.includes("."))
        .some((token) => promptLeaksTruth(item.prompt, [token])),
    )
    .map((item) => item.id)
    .join(","),
);
assert(
  "hl options do not print the measured season lengths",
  hlProps.every((item) => !/\d+\s*games/i.test(`${item.a} ${item.b}`)),
);
assert(
  "every prop has valid id, cat, type, a, b, ans, and fact",
  PROPS.every(
    (item) =>
      item.id &&
      CATEGORIES.includes(item.category) &&
      KIND_LABELS[item.kind] &&
      item.a &&
      item.b &&
      (item.answer === 0 || item.answer === 1) &&
      typeof item.fact === "string" &&
      item.fact.trim().length > 0,
  ),
);

function fourDigitYears(text) {
  return [...String(text || "").matchAll(/\b\d{4}\b/g)].map((match) => match[0]);
}

function yearTokens(text) {
  return [...String(text || "").matchAll(/\b\d{3,4}\b/g)].map((match) => match[0]);
}

const elProps = PROPS.filter((item) => item.kind === "el");
const abProps = PROPS.filter((item) => item.kind === "ab");
assert("rewrote the full earlier/later bank", elProps.length >= 70, `got ${elProps.length}`);
assert(
  "zero el prompts contain more than one 4-digit year",
  elProps.every((item) => fourDigitYears(item.prompt).length <= 1),
  elProps
    .filter((item) => fourDigitYears(item.prompt).length > 1)
    .map((item) => `${item.id}: ${item.prompt}`)
    .join(" | "),
);
assert(
  "zero el prompts leak the true year from fact",
  elProps.every((item) => {
    const promptYears = new Set(yearTokens(item.prompt));
    const benchmarkYears = new Set(fourDigitYears(item.prompt));
    return yearTokens(item.fact).every((year) => benchmarkYears.has(year) || !promptYears.has(year));
  }),
  elProps
    .filter((item) => {
      const promptYears = new Set(yearTokens(item.prompt));
      const benchmarkYears = new Set(fourDigitYears(item.prompt));
      return yearTokens(item.fact).some((year) => !benchmarkYears.has(year) && promptYears.has(year));
    })
    .map((item) => `${item.id}: ${item.prompt}`)
    .join(" | "),
);
assert(
  "every el fact still states the true year for the reveal",
  elProps.every((item) => yearTokens(item.fact).length > 0 || /century|1300s/i.test(item.fact)),
  elProps.filter((item) => yearTokens(item.fact).length === 0 && !/century|1300s/i.test(item.fact)).map((item) => item.id).join(","),
);
assert(
  "zero ab prompts leak the correct option text",
  abProps.every((item) => {
    const answer = item.answer === 0 ? item.a : item.b;
    return !String(item.prompt).toLowerCase().includes(String(answer).toLowerCase());
  }),
  abProps
    .filter((item) => {
      const answer = item.answer === 0 ? item.a : item.b;
      return String(item.prompt).toLowerCase().includes(String(answer).toLowerCase());
    })
    .map((item) => `${item.id}: ${item.prompt}`)
    .join(" | "),
);

function isoFromUtcOffset(startIso, offsetDays) {
  const [year, month, day] = startIso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + offsetDays)).toISOString().slice(0, 10);
}

const twentyOneIds = [];
let twentyOneCatsOk = true;
let twentyOneShapeOk = true;
for (let i = 0; i < 21; i += 1) {
  const date = isoFromUtcOffset("2026-12-25", i);
  const board = buildDailyParlay(date);
  const again = buildDailyParlay(date);
  const boardShape = assertDailyShape(board);
  if (!boardShape.fiveLegs || !boardShape.uniqueCategories || !boardShape.uniqueProps || !boardShape.knownProps) {
    twentyOneShapeOk = false;
  }
  if (new Set(board.legs.map((leg) => leg.category)).size !== 5) twentyOneCatsOk = false;
  if (JSON.stringify(board.propIds) !== JSON.stringify(again.propIds) || JSON.stringify(board.legs) !== JSON.stringify(again.legs)) {
    twentyOneShapeOk = false;
  }
  twentyOneIds.push(...board.propIds);
}
assert("21 consecutive days keep 5 distinct categories", twentyOneCatsOk && twentyOneShapeOk);
assert(
  "21-day no-repeat window is 2026-12-25 through 2027-01-14",
  isoFromUtcOffset("2026-12-25", 0) === "2026-12-25" && isoFromUtcOffset("2026-12-25", 20) === "2027-01-14",
);
assert(
  "zero duplicate prop IDs across 21 consecutive days",
  twentyOneIds.length === 105 && new Set(twentyOneIds).size === 105,
  `got ${new Set(twentyOneIds).size} unique of ${twentyOneIds.length}`,
);
assert(
  "daily picker is deterministic for the same date",
  JSON.stringify(buildDailyParlay("2026-12-25").legs) === JSON.stringify(buildDailyParlay("2026-12-25").legs) &&
    JSON.stringify(buildDailyParlay("2027-01-14").propIds) === JSON.stringify(buildDailyParlay("2027-01-14").propIds),
);
const preEpoch = buildDailyParlay("2026-12-24");
const preEpochShape = assertDailyShape(preEpoch);
assert(
  "negative dayIndex still deals a valid 5-leg board",
  parlayDayIndex("2026-12-24") === -1 && preEpochShape.fiveLegs && preEpochShape.uniqueCategories && preEpochShape.uniqueProps && preEpochShape.knownProps,
);
const practiceA = buildPracticeParlay("practice-a");
const practiceB = buildPracticeParlay("practice-b");
assert(
  "practice mode still draws fresh 5-category slates",
  assertDailyShape(practiceA).uniqueCategories &&
    assertDailyShape(practiceB).uniqueCategories &&
    practiceA.propIds.join() !== practiceB.propIds.join(),
);

const weekBoards = [];
for (const date of ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]) {
  const board = buildDailyParlay(date);
  const boardShape = assertDailyShape(board);
  assert(`seeded board ${date} keeps five unique legs`, boardShape.fiveLegs && boardShape.uniqueCategories && boardShape.uniqueProps && boardShape.knownProps);
  weekBoards.push({
    date,
    number: board.number,
    legs: board.legs.map((leg) => `${leg.category} · ${leg.typeLabel} · ${leg.id} · ${leg.prompt}`),
  });
}
console.log("\nSEEDED DAILY BOARDS 2026-12-25 through 2026-12-31");
for (const board of weekBoards) {
  console.log(`Parlay #${board.number} · ${board.date}`);
  board.legs.forEach((line, index) => console.log(`  L${index + 1} ${line}`));
}

const posted = [];
const fakeFetch = async (url, options = {}) => {
  posted.push({ url: String(url), method: options.method || "GET", body: options.body || null });
  return {
    ok: true,
    json: async () => ({
      ok: true,
      date: day,
      score: 750,
      totalPlayers: 8,
      percentile: 62,
      topPercent: 38,
      buckets: { 750: 3 },
    }),
  };
};
const scoreStore = memoryStorage();
const firstLoad = await loadDailyStats(day, 750, { fetchImpl: fakeFetch, storage: scoreStore });
assert("first daily finish posts the parlay score once", firstLoad?.score === 750 && posted.filter((row) => row.method === "POST").length === 1 && posted[0].body.includes('"game":"parlay"'));
const secondLoad = await loadDailyStats(day, 750, { fetchImpl: fakeFetch, storage: scoreStore });
assert("refreshing the ticket fetches stats instead of posting again", secondLoad?.totalPlayers === 8 && posted.filter((row) => row.method === "POST").length === 1 && posted.some((row) => row.method === "GET" && row.url.includes("game=parlay")));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function chromePath() {
  return ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((path) => existsSync(path)) || "";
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
    assert("headless Chrome is available for challenge flow tests", false, "Chrome/Chromium not found");
    return;
  }
  const port = 9333 + Math.floor(Math.random() * 200);
  const chrome = spawn(executable, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=/tmp/parlay-verify-chrome-${port}`,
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
  }
}

async function openPage(port, url) {
  const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" }).then((res) => res.json());
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  let nextId = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Runtime.exceptionThrown") {
      errors.push(msg.params?.exceptionDetails?.text || "exception");
    }
    if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
      errors.push((msg.params.args || []).map((arg) => arg.value || arg.description || "").join(" "));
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
  await send("Page.navigate", { url });
  await new Promise((resolve) => setTimeout(resolve, 700));
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "evaluate failed");
    return result.result?.value;
  };
  return { send, evaluate, errors, close: () => ws.close() };
}

const staticServer = await startStaticServer();
const staticPort = staticServer.address().port;
try {
  await withChrome(async (port) => {
    const splash = await openPage(port, `http://127.0.0.1:${staticPort}/parlay/?skipftue=1`);
    const splashState = await splash.evaluate(`({
      date: document.querySelector(".launch-date")?.textContent || "",
      banner: document.getElementById("challenge-banner")?.textContent || "",
      errors: window.PARLAY ? 0 : 1
    })`);
    assert("headless splash loads with uppercase date and no challenge banner", splashState?.date === formatNyDate(nyToday()) && !splashState?.banner && splash.errors.length === 0, JSON.stringify({ splashState, errors: splash.errors }));
    splash.close();

    const cash = await openPage(port, `http://127.0.0.1:${staticPort}/parlay/?vs=1800&skipftue=1`);
    const cashBanner = await cash.evaluate(`document.getElementById("challenge-banner")?.textContent || ""`);
    assert("headless ?vs=1800 renders the cash-out challenge banner", cashBanner === "YOUR FRIEND CASHED OUT $1,800 — CAN YOU BEAT IT?" && cash.errors.length === 0, cashBanner);
    cash.close();

    const bust = await openPage(port, `http://127.0.0.1:${staticPort}/parlay/?vs=bust5&skipftue=1`);
    const bustBanner = await bust.evaluate(`document.getElementById("challenge-banner")?.textContent || ""`);
    assert("headless ?vs=bust5 renders the bust challenge banner", bustBanner === "YOUR FRIEND BUSTED ON LEG 5 — DON'T CHOKE" && bust.errors.length === 0, bustBanner);
    bust.close();

    const empty = await openPage(port, `http://127.0.0.1:${staticPort}/parlay/?vs=0&skipftue=1`);
    const emptyBanner = await empty.evaluate(`document.getElementById("challenge-banner")?.textContent || ""`);
    assert("headless ?vs=0 renders the empty-wallet banner", emptyBanner === "YOUR FRIEND WALKED AWAY EMPTY — BEAT $0" && empty.errors.length === 0, emptyBanner);
    empty.close();

    const bad = await openPage(port, `http://127.0.0.1:${staticPort}/parlay/?vs=bust9&skipftue=1`);
    const badBanner = await bad.evaluate(`document.getElementById("challenge-banner")?.textContent || ""`);
    assert("headless malformed vs is ignored", !badBanner && bad.errors.length === 0, badBanner);
    bad.close();

    const play = await openPage(port, `http://127.0.0.1:${staticPort}/parlay/?vs=150&skipftue=1`);
    await play.evaluate(`localStorage.clear()`);
    await play.send("Page.reload");
    await new Promise((resolve) => setTimeout(resolve, 700));
    await play.evaluate(`document.getElementById("deal-btn")?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const pick = await play.evaluate(`(() => {
      const state = window.PARLAY.getState();
      const answer = state.run.parlay.legs[0].answer;
      document.querySelector('.bet-btn[data-choice="' + answer + '"]')?.click();
      return answer;
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await play.evaluate(`document.getElementById("cash-btn")?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const ticket = await play.evaluate(`({
      verdict: document.getElementById("challenge-verdict")?.textContent || "",
      share: window.PARLAY.buildShareText(),
      phase: window.PARLAY.getState().run.phase
    })`);
    assert("headless cash-out ticket ties a $150 challenge", ticket?.phase === "results" && ticket?.verdict === "TIED THE CHALLENGE" && String(ticket?.share || "").includes("?vs=150") && play.errors.length === 0, JSON.stringify({ pick, ticket, errors: play.errors }));
    play.close();
  });
} finally {
  staticServer.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
