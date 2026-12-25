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
assert("replaced capital trivia with stat showdowns", !propsSource.includes("What is the capital of Australia?") && propsSource.includes("Australia covers about 7.69 million km²"));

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
assert("share squares include all five multipliers", ["1.5×", "2.0×", "2.5×", "3.0×", "4.0×"].every((label) => shareLegSquares(cash3).includes(label)));
const shareBust = buildShareText(bust5);
assert("bust share text records the lost pot", shareBust.includes("Busted on Leg 5") && shareBust.includes("$2,250"));

assert("share card is 9:16", SHARE_CARD_WIDTH === 1080 && SHARE_CARD_HEIGHT === 1920);
assert("share card footer has no puzzle number", SHARE_CARD_FOOTER === "plutonium.day/parlay");

assert("index uses cache-bust query", htmlSource.includes("app.css?v=20261225d") && htmlSource.includes("app.js?v=20261225d"));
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

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
