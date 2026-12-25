import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashString, mulberry32, shuffle } from "../js/rng.js";
import { SONG_BANK } from "../js/songs.js";
import {
  autocompleteSongs,
  isCorrectGuess,
  normalizeText,
  titlesMatch,
} from "../js/matcher.js";
import {
  LEDGE_POINTS,
  MAX_ELEVATION,
  MILESTONES,
  SONGS_PER_RUN,
  artistKey,
  clueForLedge,
  continueAfterReveal,
  createRun,
  dailySeed,
  dropLedge,
  hydrateRun,
  maskedTitle,
  nyToday,
  pickDailySongs,
  pointsForLedge,
  puzzleNumber,
  rankForElevation,
  skipSong,
  startRun,
  statusLine,
  submitGuess,
  unlockedClues,
} from "../js/game.js";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextDropLabel,
  nyYesterday,
  readStreak,
  recordDailyCompletion,
} from "../js/streak.js";
import { SHARE_URL, buildShareText, squaresForPoints } from "../js/share.js";
import { SHARE_CARD_FOOTER, SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH } from "../js/share-card.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "index.html"), "utf8");
const css = readFileSync(join(root, "css/app.css"), "utf8");
const app = readFileSync(join(root, "js/app.js"), "utf8");

let passed = 0;
let failed = 0;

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
    return { exists: false, png: false, width: 0, height: 0 };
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

assert("song bank has 80+ tracks", SONG_BANK.length >= 80, `got ${SONG_BANK.length}`);
assert(
  "every song has required fields",
  SONG_BANK.every(
    (song) =>
      song.id &&
      song.title &&
      song.artist &&
      song.year &&
      song.genre &&
      song.vibe &&
      song.lyric1 &&
      song.lyric2 &&
      song.search,
  ),
);
assert(
  "song ids are unique",
  new Set(SONG_BANK.map((song) => song.id)).size === SONG_BANK.length,
);
assert(
  "lyric clues are non-empty",
  SONG_BANK.every((song) => song.lyric1.trim().length > 3 && song.lyric2.trim().length > 3),
);
assert(
  "catalog spans pop hip-hop rock and r&b",
  ["Pop", "Hip-Hop", "Rock", "R&B"].every((genre) => SONG_BANK.some((song) => song.genre === genre)),
);

assert("hashString is deterministic", hashString("lyric-drop:2026-12-25") === hashString("lyric-drop:2026-12-25"));
assert("mulberry32 is deterministic", mulberry32(42)() === mulberry32(42)());
assert("shuffle keeps length", shuffle([1, 2, 3, 4], mulberry32(7)).length === 4);

const dayA = pickDailySongs("2026-12-25");
const dayA2 = pickDailySongs("2026-12-25");
const dayB = pickDailySongs("2026-12-26");
assert("daily pick returns 5 songs", dayA.length === SONGS_PER_RUN);
assert(
  "same NY date yields the same mountain",
  dayA.map((song) => song.id).join() === dayA2.map((song) => song.id).join(),
);
assert(
  "adjacent dates can change the mountain",
  dayA.map((song) => song.id).join() !== dayB.map((song) => song.id).join(),
);
assert("daily seed uses hashString", dailySeed("2026-12-25") === hashString("lyric-drop:2026-12-25"));

let uniqueOk = true;
let artistOk = true;
for (let i = 0; i < 40; i += 1) {
  const iso = `2026-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`;
  const picks = pickDailySongs(iso);
  if (new Set(picks.map((song) => song.id)).size !== 5) uniqueOk = false;
  if (new Set(picks.map((song) => artistKey(song.artist))).size !== 5) artistOk = false;
}
assert("daily runs never duplicate songs", uniqueOk);
assert("daily runs never duplicate artists", artistOk);

assert("puzzle number starts at epoch", puzzleNumber("2026-01-01") === 1);
assert("nyToday returns ISO date", /^\d{4}-\d{2}-\d{2}$/.test(nyToday(new Date("2026-12-25T16:00:00Z"))));

const lights = SONG_BANK.find((song) => song.id === "blinding-lights");
assert("autocomplete finds title fragments", autocompleteSongs("blind", SONG_BANK).some((song) => song.id === "blinding-lights"));
assert("autocomplete finds artist fragments", autocompleteSongs("weeknd", SONG_BANK).some((song) => song.id === "blinding-lights"));
assert("feat punctuation does not block title match", titlesMatch("Uptown Funk", SONG_BANK.find((song) => song.id === "uptown-funk")));
assert("fuzzy typed title counts as a win", isCorrectGuess("blinding light", lights, SONG_BANK));
assert("exact title counts as a win", isCorrectGuess("Blinding Lights", lights, SONG_BANK));
assert("wrong song is not a win", !isCorrectGuess("Shape of You", lights, SONG_BANK));
assert("normalize strips feat clauses", normalizeText("Stay (feat. Justin Bieber)") === "stay");

assert("ledge points descend by 20", LEDGE_POINTS.join() === "100,80,60,40,20");
assert("max elevation is 500", MAX_ELEVATION === 500);
assert("masked title keeps first letters", maskedTitle("Blinding Lights") === "B_______ L_____");
assert("summit clue is lyric 1", clueForLedge(lights, 0).kind === "lyric1");
assert("second ledge is lyric 2", clueForLedge(lights, 1).kind === "lyric2");
assert("third ledge is year genre vibe", clueForLedge(lights, 2).text.includes("2019"));
assert("fourth ledge is artist", clueForLedge(lights, 3).text === "The Weeknd");
assert("fifth ledge is masked title", clueForLedge(lights, 4).kind === "mask");
assert("unlocked clues grow with drops", unlockedClues(lights, 2).length === 3);

assert("rank Base Camp", rankForElevation(0).name === "Base Camp");
assert("rank Pine Ridge", rankForElevation(80).name === "Pine Ridge");
assert("rank Frost Pass", rankForElevation(160).name === "Frost Pass");
assert("rank Timberline", rankForElevation(250).name === "Timberline");
assert("rank Glacier Wall", rankForElevation(340).name === "Glacier Wall");
assert("rank Summit Crown", rankForElevation(420).name === "Summit Crown");
assert("rank Pure Powder", rankForElevation(500).name === "Pure Powder");
assert("milestones are front-loaded across 0-500", MILESTONES[0].min === 0 && MILESTONES.at(-1).min === 500);

let run = startRun(createRun({ mode: "daily", date: "2026-12-25" }));
assert("startRun enters play", run.phase === "play" && run.roundIndex === 0);
assert("status line shows song and elevation", statusLine(run).includes("SONG 1/5") && statusLine(run).includes("100m"));
const first = SONG_BANK.find((song) => song.id === run.songs[0]);
const miss = submitGuess(run, "Definitely Not This Song", SONG_BANK);
assert("wrong guess drops a ledge", miss.correct === false && miss.run.rounds[0].ledge === 1);
assert("wrong guess stays in play", miss.run.phase === "play");
run = miss.run;
const hit = submitGuess(run, first.title, SONG_BANK);
assert("correct guess scores remaining ledge points", hit.correct && hit.run.rounds[0].points === 80);
assert("correct guess reveals the song", hit.run.phase === "reveal");
assert("elevation adds song points", hit.run.elevation === 80);
run = continueAfterReveal(hit.run);
assert("continue advances to next song", run.phase === "play" && run.roundIndex === 1);

run = startRun(createRun({ mode: "daily", date: "2026-12-25" }));
run = dropLedge(run);
run = dropLedge(run);
assert("drop ledge unlocks later clues", run.rounds[0].ledge === 2 && pointsForLedge(2) === 60);
run = skipSong(run);
assert("skip is a wipeout reveal", run.phase === "reveal" && run.rounds[0].points === 0 && run.rounds[0].skipped);

run = startRun(createRun({ mode: "practice", date: "2026-12-25", seed: 99 }));
for (let i = 0; i < 5; i += 1) {
  const song = SONG_BANK.find((entry) => entry.id === run.songs[i]);
  run = submitGuess(run, song.title, SONG_BANK).run;
  run = continueAfterReveal(run);
}
assert("perfect run reaches results at 500m", run.phase === "results" && run.elevation === 500);
assert("hydrated run restores songs", hydrateRun(run).songs.join() === run.songs.join());

const store = memoryStorage();
recordDailyCompletion({ mode: "practice", todayNY: "2026-12-25", storage: store });
assert("practice does not write streak", readStreak(store).currentStreak === 0);
recordDailyCompletion({ mode: "daily", todayNY: "2026-12-24", yesterdayNY: "2026-12-23", storage: store });
recordDailyCompletion({ mode: "daily", todayNY: "2026-12-25", yesterdayNY: "2026-12-24", storage: store });
assert("consecutive daily clears grow streak", readStreak(store).currentStreak === 2);
assert("best streak tracks the peak", readStreak(store).bestStreak === 2);
recordDailyCompletion({ mode: "daily", todayNY: "2026-12-25", yesterdayNY: "2026-12-24", storage: store });
assert("same-day completion does not double count", readStreak(store).currentStreak === 2);
assert("nyYesterday rolls the calendar", nyYesterday("2026-03-01") === "2026-02-28");
assert("countdown formats HH:MM:SS", formatCountdown(3661000) === "01:01:01");
assert("next drop label includes countdown", nextDropLabel(new Date("2026-12-25T16:00:00Z")).startsWith("NEXT DROP IN "));
assert("ms until NY midnight is positive", msUntilNextNyMidnight(new Date("2026-12-25T16:00:00Z")) > 0);

const share = buildShareText({
  number: 359,
  elevation: 420,
  rounds: [{ points: 100 }, { points: 80 }, { points: 60 }, { points: 40 }, { points: 0 }],
});
assert("share text is spoiler free and scored", share.includes("Lyric Drop #359") && share.includes("420/500m") && share.includes("Summit Crown"));
assert("share text includes the live URL", share.includes(SHARE_URL) && SHARE_URL === "https://plutonium.day/lyric");
assert("share squares map elevations", squaresForPoints(100).length === 10 && squaresForPoints(0).includes("⬛"));
assert("share card is 9:16", SHARE_CARD_WIDTH === 1080 && SHARE_CARD_HEIGHT === 1920);
assert("share card footer has no puzzle number", SHARE_CARD_FOOTER === "plutonium.day/lyric");

assert("html cache-busts css and js", html.includes("app.css?v=20261225a") && html.includes("app.js?v=20261225a"));
assert("html has OG and twitter tags", html.includes("og:image") && html.includes("twitter:card") && html.includes("https://plutonium.day/lyric"));
assert("html has practice speaker and help", html.includes("practice-btn") && html.includes("mute-btn") && html.includes("info-btn"));
assert("css uses visualViewport height", css.includes("--vv-height") && css.includes("100dvh"));
assert("app wires visualViewport", app.includes("visualViewport") && app.includes("--vv-height"));
assert("app persists daily runs", app.includes("lyric_drop_run_v1") || app.includes("RUN_STORE_KEY"));
assert("itunes preview search is used", readFileSync(join(root, "js/preview.js"), "utf8").includes("itunes.apple.com/search"));

const og = pngInfo(join(root, "og-image.png"));
assert("og-image.png exists and is a PNG", og.png && og.width >= 1200 && og.height >= 630, JSON.stringify(og));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
