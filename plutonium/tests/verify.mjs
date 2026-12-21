import { spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { matchAnswer } from "../js/matcher.js";
import { resolveAnswer, timeoutAnswer } from "../js/grade.js";
import {
  BASE_MAX,
  maxPossible,
  scoreRound,
} from "../js/board.js";
import { QUESTIONS } from "../js/questions.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(join(root, "js/app.js"), "utf8");
const audioSource = readFileSync(join(root, "js/audio.js"), "utf8");
const htmlSource = readFileSync(join(root, "index.html"), "utf8");
const cssSource = readFileSync(join(root, "css/app.css"), "utf8");
const planetsSource = readFileSync(join(root, "js/planets.js"), "utf8");
const boardSource = readFileSync(join(root, "js/board.js"), "utf8");
const launchpadSource = readFileSync(join(root, "js/launchpad.js"), "utf8");
const hapticsSource = readFileSync(join(root, "js/haptics.js"), "utf8");
const gradeSource = readFileSync(join(root, "js/grade.js"), "utf8");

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
assert("question timer is 20 seconds", /PLUTONIUM_QUESTION_MS\) \|\| 20000/.test(appSource) || /QUESTION_MS\s*=\s*20000/.test(appSource));
assert("question HUD starts at 20s", /id="timer">\$\{Math\.max\(1, Math\.ceil\(remainingMs \/ 1000\)\)\}s</.test(appSource) && /QUESTION_MS/.test(appSource));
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
assert("correct answers play a rising 8-bit success jingle", /export function playSuccess/.test(audioSource) && /playSuccess\(\)/.test(appSource) && /square/.test(audioSource) && /successWav/.test(audioSource));
assert("wrong skip and timeout play a descending 8-bit failure sound", /export function playFailure/.test(audioSource) && /playFailure\(\)/.test(appSource) && /failureWav/.test(audioSource));
assert("success and failure sounds keep iOS WAV fallback", /playHtml\(successWav\(\)/.test(audioSource) && /playHtml\(failureWav\(\)/.test(audioSource));
assert("starfield rocket is a conical nose-right sprite", /KKNNNNKWWWWCSSWK/.test(planetsSource) && /\.\.\.\.\.\.\.\.\.\.\.\.\.\.KK/.test(planetsSource));
assert("launchpad rocket keeps a conical nose fins and nozzle", /KRRRRRRK/.test(launchpadSource) && /KRRRKWWWWKRRRK/.test(launchpadSource) && /KNNK/.test(launchpadSource));
assert("chibi astronaut helmet sits on the shoulders", !/"\.\.\.\.KWWWWWWK\.\.\.\.",\n  "\.\.\.KKWWWWWWKK\.\.\."/.test(planetsSource) && /KKWWWWWWWWKK/.test(planetsSource) && /KKWWWWWWWWKK/.test(launchpadSource));
assert("daily progress persists mid-run state", /function persistDailyProgress/.test(appSource) && /dailyProgress/.test(appSource) && /questionStartedAt/.test(appSource) && /questionId/.test(appSource));
assert("refresh restores the active daily question", /function restoreDailyProgress/.test(appSource) && /restoreDailyProgress\(store\.dailyProgress\)/.test(appSource));
assert("iOS audio recovers from interrupted and suspended states", /interrupted/.test(audioSource) && /suspended/.test(audioSource) && /recoverAudio/.test(audioSource) && /pageshow/.test(audioSource) && /visibilitychange/.test(audioSource) && /state === "suspended"/.test(audioSource));
assert("audio unlock hooks stay persistent and recreate a stuck context", /addEventListener\("touchstart"/.test(audioSource) && /addEventListener\("pointerdown"/.test(audioSource) && /addEventListener\("click"/.test(audioSource) && /destroyContext/.test(audioSource) && !/once:\s*true/.test(audioSource));
assert("full-screen sky matches the planet deck stepped space bands", /#312682 0 33%/.test(cssSource) && /#261d68 33% 67%/.test(cssSource) && /#1b1448 67% 100%/.test(cssSource) && /background:\s*transparent/.test(cssSource));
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

console.log("\n== Compact mobile layout guards ==");
assert("stacked sections refuse to shrink", /\.flight-deck \{[\s\S]*flex-shrink:\s*0/.test(cssSource) && /\.radar \{[\s\S]*flex-shrink:\s*0/.test(cssSource) && /\.stage \{[\s\S]*flex-shrink:\s*0/.test(cssSource) && /\.fuel-tray \{[\s\S]*flex-shrink:\s*0/.test(cssSource) && /\.telemetry \{[\s\S]*flex-shrink:\s*0/.test(cssSource));
assert("planet svg uses a compact full-width viewBox", /viewBox="0 0 360 128"/.test(htmlSource) && /aspect-ratio:\s*360 \/ 128/.test(cssSource) && /height="128"/.test(planetsSource));
assert("question card is not a clipped inner scroller", /\.stage \{[\s\S]*overflow:\s*visible/.test(cssSource) && !/\.stage \{[\s\S]*overflow:\s*auto/.test(cssSource));
assert("short viewports can use normal document scrolling", /overflow-y:\s*auto/.test(cssSource) && /min-height:\s*var\(--vvh\)/.test(cssSource));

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
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((path) => path && existsSync(path));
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
  const port = 9222 + Math.floor(Math.random() * 200);
  const chrome = spawn(executable, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--remote-debugging-port=${port}`,
    "--user-data-dir=/tmp/plutonium-verify-chrome",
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

async function openPage(port, url, questionMs) {
  const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" }).then((res) => res.json());
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  let nextId = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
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
    source: `window.PLUTONIUM_QUESTION_MS = ${Number(questionMs)};`,
  });
  await send("Page.navigate", { url });
  await send("Page.loadEventFired").catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 250));
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "evaluate failed");
    return result.result?.value;
  };
  return { send, evaluate, close: () => ws.close() };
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
      document.querySelector('.fuel[data-value="40"]').click();
      const start = Date.now();
      while (document.body.dataset.phase !== "question" && Date.now() - start < 5000) await wait(50);
      return document.body.dataset.phase;
    })()
  `);
}

async function waitForFeedback(page) {
  return page.evaluate(`
    (async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const start = Date.now();
      while (document.body.dataset.phase !== "feedback" && Date.now() - start < 4000) await wait(40);
      const score = document.getElementById("score-label")?.textContent || "";
      const headline = document.querySelector(".result-score")?.textContent || "";
      const answerLine = document.querySelector(".answer-line")?.textContent || "";
      return { phase: document.body.dataset.phase, score, headline, answerLine };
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
        while (document.body.dataset.phase !== "feedback" && Date.now() - start < 4000) await wait(40);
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

console.log("\n== iOS audio recovery ==");
assert("recoverAudio is exported for interrupted context repair", /export function recoverAudio/.test(audioSource) && /ctx\.state !== "running"/.test(audioSource));
assert("sound triggers recover a non-running context before playback", /function withAudio[\s\S]*recoverAudio\(\)/.test(audioSource) && /htmlFallback\?\.\(\)/.test(audioSource));

console.log("\n== Timer expiry browser flow ==");
const server = await startStaticServer();
const { port: httpPort } = server.address();
const gameUrl = `http://127.0.0.1:${httpPort}/plutonium/`;
try {
  await withChrome(async (debugPort) => {
    const page = await openPage(debugPort, gameUrl, 900);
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

    await page.evaluate(`document.getElementById("answer-input").value = ${JSON.stringify(current.answer)}`);
    const correctFlow = await waitForFeedback(page);
    const scoreAfterCorrect = Number(String(correctFlow.score).split("/")[0].trim());
    assert("timer expiry with a correct typed answer auto-submits and scores points in the game", correctFlow.phase === "feedback" && scoreAfterCorrect === 40 && /^\+40/.test(correctFlow.headline), JSON.stringify(correctFlow));

    await page.evaluate(`document.getElementById("next-btn").click()`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await enterQuestion(page);
    const fuzzyPrompt = await page.evaluate(`document.querySelector(".prompt")?.textContent || ""`);
    const fuzzyQuestion = QUESTIONS.find((row) => row.prompt === fuzzyPrompt);
    const fuzzyGuess = fuzzyTypo(fuzzyQuestion);
    assert("flow can build a fuzzy guess", Boolean(fuzzyGuess), fuzzyPrompt);
    await page.evaluate(`document.getElementById("answer-input").value = ${JSON.stringify(fuzzyGuess)}`);
    const fuzzyFlow = await waitForFeedback(page);
    const fuzzyScore = Number(String(fuzzyFlow.score).split("/")[0].trim());
    assert("timer expiry with a fuzzy typed answer auto-submits and scores points in the game", fuzzyFlow.phase === "feedback" && fuzzyScore === 40 && /^\+40/.test(fuzzyFlow.headline), JSON.stringify({ fuzzyGuess, fuzzyFlow }));

    await page.evaluate(`document.getElementById("next-btn")?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await enterQuestion(page);
    await page.evaluate(`document.getElementById("answer-input").value = "definitely-wrong-answer"`);
    const wrongFlow = await waitForFeedback(page);
    await page.evaluate(`document.querySelector(".primary-btn")?.click()`);
    const afterDouble = await page.evaluate(`document.body.dataset.phase`);
    assert("timer expiry with a wrong typed answer auto-submits as wrong", wrongFlow.phase === "feedback" && wrongFlow.headline === "Landed among the stars", JSON.stringify(wrongFlow));
    assert("timer expiry does not double-submit after a wrong auto-submit", afterDouble === "feedback");

    await page.evaluate(`document.getElementById("next-btn")?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await enterQuestion(page);
    await page.evaluate(`document.getElementById("answer-input").value = "   "`);
    const blankFlow = await waitForFeedback(page);
    assert("timer expiry with blank input treats it as a timeout/miss in the game", blankFlow.phase === "feedback" && blankFlow.headline === "Landed among the stars", JSON.stringify(blankFlow));
    await page.close();
  });
} catch (error) {
  assert("timer expiry browser flow completes", false, error.message);
} finally {
  server.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
