import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashString, mulberry32, shuffle } from "../js/rng.js";
import { SONG_BANK } from "../js/songs.js";
import { AUTOCOMPLETE_CATALOG } from "../js/catalog.js";
import {
  AUTOCOMPLETE_MIN_CHARS,
  autocompleteSongs,
  isCorrectGuess,
  normalizeText,
  titlesMatch,
} from "../js/matcher.js";
import {
  CLUE_VALUES,
  EPOCH,
  MAX_ELEVATION,
  MILESTONES,
  SONGS_PER_RUN,
  artistKey,
  canRevealClue,
  clueForStep,
  continueAfterReveal,
  createRun,
  crossedCheckpoint,
  dailySeed,
  dayIndexForDate,
  daysPerCycle,
  formatDisplayDate,
  formatLaunchDate,
  hydrateRun,
  nyToday,
  pickDailySongs,
  pickPracticeSongs,
  pointsForStep,
  puzzleNumber,
  rankForElevation,
  revealNextClue,
  serializeRun,
  skipSong,
  startRun,
  statusLine,
  submitGuess,
  unlockedClues,
} from "../js/game.js";
import { worldForDate } from "../js/terrain.js";
import {
  GAME_ID,
  betterThanPercent,
  groupBucketsByRank,
  normalizeDailyStats,
  percentileHeadline,
  shareTopPercent,
} from "../js/api.js";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextLineLabel,
  nyYesterday,
  readStreak,
  recordDailyCompletion,
} from "../js/streak.js";
import {
  SHARE_URL,
  buildShareText,
  challengeBannerText,
  challengeVerdict,
  parseChallengeScore,
  readChallengeScore,
  shareUrlForScore,
  squaresForPoints,
} from "../js/share.js";
import { SHARE_CARD_FOOTER, SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH } from "../js/share-card.js";
import {
  getCachedPreview,
  itunesSearchUrl,
  pickPreview,
  playPreparedPreview,
  prefetchPreview,
  resetPreviewCache,
} from "../js/preview.js";
import {
  PARLAY_DAILY_KEY,
  PLUTONIUM_STORE_KEY,
  PLUTONIUM_STREAK_KEY,
  SNOWLINE_DAILY_KEY,
  SNOWLINE_STREAK_KEY,
  STUDIO_GAMES,
  completedToday,
  recordSnowlineDailyCompletion,
  snowlineCompletedToday,
  studioCompletion,
  studioFooterGames,
  studioFooterHtml,
} from "../js/studio.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "index.html"), "utf8");
const css = readFileSync(join(root, "css/app.css"), "utf8");
const app = readFileSync(join(root, "js/app.js"), "utf8");
const previewSrc = readFileSync(join(root, "js/preview.js"), "utf8");
const apiSrc = readFileSync(join(root, "js/api.js"), "utf8");
const songsSrc = readFileSync(join(root, "js/songs.js"), "utf8");
const spritesSrc = readFileSync(join(root, "js/sprites.js"), "utf8");
const shareSrc = readFileSync(join(root, "js/share.js"), "utf8");
const studioSrc = readFileSync(join(root, "js/studio.js"), "utf8");
const audioSrc = readFileSync(join(root, "js/audio.js"), "utf8");
const catalogSrc = readFileSync(join(root, "js/catalog.js"), "utf8");
const lyricHtml = readFileSync(join(root, "../lyric/index.html"), "utf8");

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
assert("song ids are unique", new Set(SONG_BANK.map((song) => song.id)).size === SONG_BANK.length);
assert(
  "lyric clues are non-empty",
  SONG_BANK.every((song) => song.lyric1.trim().length > 3 && song.lyric2.trim().length > 3),
);

function lyricWordCount(lyric) {
  return String(lyric || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

assert(
  "every lyric1 has at least 4 words",
  SONG_BANK.every((song) => lyricWordCount(song.lyric1) >= 4),
  SONG_BANK.filter((song) => lyricWordCount(song.lyric1) < 4)
    .map((song) => `${song.id}:${lyricWordCount(song.lyric1)}`)
    .join(","),
);
assert(
  "As It Was summit lyric is the longer gravity line",
  SONG_BANK.find((song) => song.id === "as-it-was")?.lyric1 === "Holdin' me back, gravity's holdin' me back",
);
assert(
  "Take On Me summit lyric is the longer talking-away line",
  SONG_BANK.find((song) => song.id === "take-on-me")?.lyric1 === "We're talking away, I don't know what I'm to say",
);
assert(
  "SICKO MODE summit lyric is the freezing-cold line",
  SONG_BANK.find((song) => song.id === "sicko-mode")?.lyric1 === "Sun is down, freezin' cold",
);

function titleNeedles(song) {
  const raw = [song.title, song.title.replace(/\(.*\)/, ""), song.title.replace(/^\.+/, ""), ...(song.aliases || [])];
  const needles = new Set();
  for (const value of raw) {
    const normalized = normalizeText(String(value).replace(/4/g, "for"));
    if (normalized) needles.add(normalized);
    const compact = normalizeText(value).replace(/\s+/g, "");
    if (compact.length >= 5) needles.add(compact);
  }
  return [...needles];
}

function lyricSpoilsTitle(lyric, song) {
  const hay = normalizeText(String(lyric).replace(/4/g, "for"));
  const compact = hay.replace(/\s+/g, "");
  return titleNeedles(song).some((needle) => {
    if (needle.length <= 3) return new RegExp(`(?:^| )${needle}(?: |$)`).test(hay);
    return hay.includes(needle) || compact.includes(needle.replace(/\s+/g, ""));
  });
}

assert(
  "lyric1 never contains the song title",
  SONG_BANK.every((song) => !lyricSpoilsTitle(song.lyric1, song)),
  SONG_BANK.filter((song) => lyricSpoilsTitle(song.lyric1, song)).map((song) => song.id).join(","),
);
assert(
  "lyric2 is not an instant title giveaway",
  SONG_BANK.every((song) => !lyricSpoilsTitle(song.lyric2, song)),
  SONG_BANK.filter((song) => lyricSpoilsTitle(song.lyric2, song)).map((song) => song.id).join(","),
);
assert(
  "catalog spans pop hip-hop rock and r&b",
  ["Pop", "Hip-Hop", "Rock", "R&B"].every((genre) => SONG_BANK.some((song) => song.genre === genre)),
);

assert("hashString is deterministic", hashString("snowline:2026-12-25") === hashString("snowline:2026-12-25"));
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
assert("daily seed uses hashString", dailySeed("2026-12-25") === hashString("snowline:2026-12-25"));

let uniqueOk = true;
for (let i = 0; i < 40; i += 1) {
  const iso = `2026-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`;
  const picks = pickDailySongs(iso);
  if (new Set(picks.map((song) => song.id)).size !== 5) uniqueOk = false;
}
assert("daily runs never duplicate songs", uniqueOk);

function addUtcDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  const yyyy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(next.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

assert("song bank has 105 tracks", SONG_BANK.length === 105, `got ${SONG_BANK.length}`);
assert("deck cycle lasts 21 days", daysPerCycle() === 21);
assert("epoch dayIndex is 0", dayIndexForDate("2026-12-25") === 0);
assert("day before epoch is dayIndex -1", dayIndexForDate("2026-12-24") === -1);

const cycleIds = [];
for (let i = 0; i < 21; i += 1) {
  cycleIds.push(...pickDailySongs(addUtcDays("2026-12-25", i)).map((song) => song.id));
}
assert(
  "21 consecutive days from 2026-12-25 through 2027-01-14 use 105 unique song ids",
  cycleIds.length === 105 && new Set(cycleIds).size === 105,
  `got ${cycleIds.length} slots and ${new Set(cycleIds).size} unique ids`,
);

const cycle0Last = pickDailySongs("2027-01-14").map((song) => song.id);
const cycle1First = pickDailySongs("2027-01-15").map((song) => song.id);
assert(
  "cycle boundary has zero overlap between 2027-01-14 and 2027-01-15",
  cycle0Last.every((id) => !cycle1First.includes(id)),
  `${cycle0Last.join(",")} vs ${cycle1First.join(",")}`,
);

const againA = pickDailySongs("2026-12-25");
const againB = pickDailySongs("2026-12-25");
assert(
  "daily picker is deterministic for the same date",
  againA.map((song) => song.id).join() === againB.map((song) => song.id).join(),
);

const beforeEpoch = pickDailySongs("2026-12-24");
assert("negative dayIndex still returns 5 songs", beforeEpoch.length === SONGS_PER_RUN);
assert(
  "negative dayIndex songs are unique",
  new Set(beforeEpoch.map((song) => song.id)).size === 5,
);

const practiceA = pickPracticeSongs(99);
const practiceB = pickPracticeSongs(100);
assert("practice pick returns 5 songs", practiceA.length === SONGS_PER_RUN);
assert(
  "practice never duplicates artists",
  new Set(practiceA.map((song) => artistKey(song.artist))).size === 5,
);
assert(
  "practice draws stay independent of the daily deck",
  practiceA.map((song) => song.id).join() !== pickDailySongs("2026-12-25").map((song) => song.id).join() ||
    practiceB.map((song) => song.id).join() !== practiceA.map((song) => song.id).join(),
);

assert("launch epoch is Christmas 2026", EPOCH === "2026-12-25");
assert("puzzle number starts at epoch", puzzleNumber("2026-12-25") === 1);
assert("next day is Snowline #2", puzzleNumber("2026-12-26") === 2);
assert("nyToday returns ISO date", /^\d{4}-\d{2}-\d{2}$/.test(nyToday(new Date("2026-12-25T16:00:00Z"))));
assert("display date is human readable", formatDisplayDate("2026-12-25") === "Friday, Dec 25");
assert("launch date matches summit run framing", formatLaunchDate("2026-12-25") === "FRIDAY, DEC 25 · SUMMIT RUN");

const lights = SONG_BANK.find((song) => song.id === "blinding-lights");
assert("autocomplete catalog has 160+ songs", AUTOCOMPLETE_CATALOG.length >= 160, `got ${AUTOCOMPLETE_CATALOG.length}`);
assert("autocomplete stays closed under 2 characters", autocompleteSongs("b", AUTOCOMPLETE_CATALOG).length === 0 && autocompleteSongs(" ", AUTOCOMPLETE_CATALOG).length === 0);
assert("autocomplete min chars is 2", AUTOCOMPLETE_MIN_CHARS === 2);
assert("autocomplete finds title fragments", autocompleteSongs("blind", AUTOCOMPLETE_CATALOG).some((song) => song.id === "blinding-lights"));
assert("autocomplete finds artist fragments", autocompleteSongs("weeknd", AUTOCOMPLETE_CATALOG).some((song) => song.id === "blinding-lights"));
assert("common love query stays crowded", autocompleteSongs("love", AUTOCOMPLETE_CATALOG).length >= 4);
assert("stay query does not collapse to one song", autocompleteSongs("stay", AUTOCOMPLETE_CATALOG).length >= 3);
assert("feat punctuation does not block title match", titlesMatch("Uptown Funk", SONG_BANK.find((song) => song.id === "uptown-funk")));
assert("fuzzy typed title counts as a win", isCorrectGuess("blinding light", lights, SONG_BANK));
assert("exact title counts as a win", isCorrectGuess("Blinding Lights", lights, SONG_BANK));
assert("wrong song is not a win", !isCorrectGuess("Shape of You", lights, SONG_BANK));
assert("normalize strips feat clauses", normalizeText("Stay (feat. Justin Bieber)") === "stay");

assert("clue values are 100 75 50 25", CLUE_VALUES.join() === "100,75,50,25");
assert("max elevation is 500", MAX_ELEVATION === 500);
assert("opening clue is lyric 1", clueForStep(lights, 0).kind === "lyric1");
assert("second clue is lyric 2", clueForStep(lights, 1).kind === "lyric2" && clueForStep(lights, 1).text.includes(lights.lyric2));
assert("third clue is genre", clueForStep(lights, 2).kind === "genre" && clueForStep(lights, 2).text === "Pop");
assert("fourth clue is artist", clueForStep(lights, 3).kind === "artist" && clueForStep(lights, 3).text === "The Weeknd");
assert("unlocked clues grow with reveals", unlockedClues(lights, 2).length === 3);
assert("points follow the clue ladder", pointsForStep(0) === 100 && pointsForStep(1) === 75 && pointsForStep(2) === 50 && pointsForStep(3) === 25);

assert("rank Summit at 0", rankForElevation(0).name === "Summit");
assert("rank Summit at 75", rankForElevation(75).name === "Summit");
assert("rank Glacier at 100", rankForElevation(100).name === "Glacier");
assert("rank Ridge at 200", rankForElevation(200).name === "Ridge");
assert("rank Tree Line at 300", rankForElevation(300).name === "Tree Line");
assert("rank Lodge at 400", rankForElevation(400).name === "Lodge");
assert("rank Base Lodge at 500", rankForElevation(500).name === "Base Lodge");
assert("milestones descend the mountain", MILESTONES.map((row) => row.name).join("|") === "Summit|Glacier|Ridge|Tree Line|Lodge|Base Lodge");
assert("crossing 100 reaches Glacier", crossedCheckpoint(75, 175)?.name === "Glacier");
assert("a 25-pt hit can still cross a checkpoint", crossedCheckpoint(75, 100)?.name === "Glacier");
assert("crossing 500 reaches the Base Lodge finish", crossedCheckpoint(400, 500)?.name === "Base Lodge");
assert("no checkpoint without crossing 100", crossedCheckpoint(0, 75) == null);

assert(
  "every song has non-empty genre and artist",
  SONG_BANK.every((song) => String(song.genre || "").trim() && String(song.artist || "").trim()),
);
assert(
  "every song has a second lyric different from the first",
  SONG_BANK.every((song) => song.lyric2 && song.lyric2.trim() && song.lyric2.trim() !== song.lyric1.trim()),
);
assert(
  "genre hint never contains the song title",
  SONG_BANK.every((song) => !lyricSpoilsTitle(song.genre, song)),
  SONG_BANK.filter((song) => lyricSpoilsTitle(song.genre, song)).map((song) => song.id).join(","),
);
assert(
  "artist hint never contains the song title",
  SONG_BANK.every((song) => !lyricSpoilsTitle(song.artist, song)),
  SONG_BANK.filter((song) => lyricSpoilsTitle(song.artist, song)).map((song) => song.id).join(","),
);

const worldA = worldForDate("2026-12-25");
const worldA2 = worldForDate("2026-12-25");
const worldB = worldForDate("2026-12-26");
assert("terrain and time of day are deterministic", worldA.time.id === worldA2.time.id && worldA.terrain.id === worldA2.terrain.id);
assert("adjacent dates can change terrain or time of day", worldA.time.id !== worldB.time.id || worldA.terrain.id !== worldB.terrain.id);
assert(
  "each day gets its own winding trail shape",
  worldA.curve &&
    worldB.curve &&
    (worldA.curve.amp !== worldB.curve.amp || worldA.curve.freq !== worldB.curve.freq || worldA.curve.phase !== worldB.curve.phase),
);

let run = startRun(createRun({ mode: "daily", date: "2026-12-25" }));
assert("startRun enters play", run.phase === "play" && run.roundIndex === 0);
assert("status line shows song and points", statusLine(run).includes("SONG 1/5") && statusLine(run).includes("100"));
const first = SONG_BANK.find((song) => song.id === run.songs[0]);
assert("first song starts at clue step 0", run.rounds[0].clueStep === 0 && canRevealClue(run));
run = revealNextClue(run);
assert("first reveal unlocks lyric 2 and drops value to 75", run.rounds[0].clueStep === 1 && run.rounds[0].revealed.lyric2 && pointsForStep(1) === 75);
run = revealNextClue(run);
assert("second reveal unlocks genre and drops value to 50", run.rounds[0].clueStep === 2 && run.rounds[0].revealed.genre);
run = revealNextClue(run);
assert("third reveal unlocks artist and drops value to 25", run.rounds[0].clueStep === 3 && run.rounds[0].revealed.artist);
assert("clues cannot be revealed past artist", canRevealClue(run) === false && revealNextClue(run).rounds[0].clueStep === 3);
const persisted = hydrateRun(serializeRun(run));
assert("refresh restores revealed clues", persisted.rounds[0].clueStep === 3 && persisted.rounds[0].revealed.artist && persisted.songs[0] === run.songs[0]);
const hit = submitGuess(run, first.title, SONG_BANK);
assert("correct guess scores remaining clue value", hit.correct && hit.run.rounds[0].points === 25);
assert("correct guess reveals the song", hit.run.phase === "reveal");
assert("elevation adds song points", hit.run.elevation === 25);
run = continueAfterReveal(hit.run);
assert("continue advances to next song", run.phase === "play" && run.roundIndex === 1);

run = startRun(createRun({ mode: "daily", date: "2026-12-25" }));
const miss = submitGuess(run, "Definitely Not This Song", SONG_BANK);
assert("wrong guess is a wipeout worth 0", miss.correct === false && miss.run.phase === "reveal" && miss.run.rounds[0].points === 0);
run = startRun(createRun({ mode: "daily", date: "2026-12-25" }));
run = skipSong(run);
assert("skip is a wipeout reveal", run.phase === "reveal" && run.rounds[0].points === 0 && run.rounds[0].skipped);

run = startRun(createRun({ mode: "practice", date: "2026-12-25", seed: 99 }));
for (let i = 0; i < 5; i += 1) {
  const song = SONG_BANK.find((entry) => entry.id === run.songs[i]);
  run = submitGuess(run, song.title, SONG_BANK).run;
  run = continueAfterReveal(run);
}
assert("perfect run reaches results at 500", run.phase === "results" && run.elevation === 500);
assert("hydrated run restores songs", hydrateRun(run).songs.join() === run.songs.join());

run = startRun(createRun({ mode: "practice", date: "2026-12-25", seed: 7 }));
run = revealNextClue(run);
run = submitGuess(run, SONG_BANK.find((song) => song.id === run.songs[0]).title, SONG_BANK).run;
assert("75-pt solve is stored", run.rounds[0].points === 75 && run.elevation === 75);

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
assert("next line label includes countdown", nextLineLabel(new Date("2026-12-25T16:00:00Z")).startsWith("NEXT LINE IN "));
assert("ms until NY midnight is positive", msUntilNextNyMidnight(new Date("2026-12-25T16:00:00Z")) > 0);

const share = buildShareText({
  number: 1,
  elevation: 250,
  rounds: [{ points: 100 }, { points: 75 }, { points: 50 }, { points: 25 }, { points: 0 }],
});
assert("share text is branded Snowline #1", share.includes("🏔️ Snowline #1 · 250/500 · Ridge"));
const shareTop = buildShareText({
  number: 1,
  elevation: 400,
  rounds: [{ points: 100 }, { points: 75 }, { points: 75 }, { points: 75 }, { points: 75 }],
  topPercent: 8,
  totalPlayers: 40,
});
assert("share headline keeps checkpoint rank and Top X%", shareTop.split("\n")[0] === "🏔️ Snowline #1 · 400/500 · Lodge · Top 8%");
const shareRankTop = buildShareText({
  number: 1,
  elevation: 250,
  rounds: [{ points: 100 }, { points: 75 }, { points: 50 }, { points: 25 }, { points: 0 }],
  topPercent: 11,
  totalPlayers: 40,
});
assert("share never drops checkpoint rank when percentile is live", shareRankTop.split("\n")[0] === "🏔️ Snowline #1 · 250/500 · Ridge · Top 11%");
assert("share text includes the live URL", share.includes(SHARE_URL) && SHARE_URL === "https://plutonium.day/snowline");
assert("share text appends a Beat My Score challenge URL", share.includes("https://plutonium.day/snowline/?vs=250"));
assert("buildShareText includes the vs challenge URL", share.includes("https://plutonium.day/snowline/?vs="));
assert(
  "copied share URL is the vs challenge link, not the bare Snowline path",
  share.split("\n").at(-1) === "https://plutonium.day/snowline/?vs=250",
);
assert("share URL helper stamps vs scores", shareUrlForScore(250) === "https://plutonium.day/snowline/?vs=250" && shareUrlForScore(0) === "https://plutonium.day/snowline/?vs=0");
assert("challenge parser accepts 0 through 500", parseChallengeScore("0") === 0 && parseChallengeScore("250") === 250 && parseChallengeScore("420") === 420 && parseChallengeScore("500") === 500);
assert("challenge parser ignores malformed vs values", parseChallengeScore("abc") == null && parseChallengeScore("-1") == null && parseChallengeScore("501") == null && parseChallengeScore("420.5") == null && parseChallengeScore("") == null && parseChallengeScore("4e2") == null);
assert("challenge reader parses window search", readChallengeScore("?vs=250") === 250 && readChallengeScore("?date=2026-12-25&vs=75") === 75 && readChallengeScore("?vs=nope") == null && readChallengeScore("") == null);
assert("challenge banner copy names the friend score", challengeBannerText(250) === "YOUR FRIEND SCORED 250/500 — CAN YOU BEAT IT?");
assert("challenge verdict beats a lower friend score", challengeVerdict(275, 250).text === "✓ BEAT THE CHALLENGE" && challengeVerdict(275, 250).kind === "beat");
assert("challenge verdict ties an equal friend score", challengeVerdict(250, 250).text === "TIED THE CHALLENGE" && challengeVerdict(250, 250).kind === "tie");
assert("challenge verdict falls short of a higher friend score", challengeVerdict(225, 250).text === "FELL SHORT OF 250/500" && challengeVerdict(225, 250).kind === "short");
assert("share squares map 25-pt steps", squaresForPoints(100).includes("🟩") && squaresForPoints(75).includes("⬛") && squaresForPoints(0).includes("⬛"));
assert("share card is 9:16", SHARE_CARD_WIDTH === 1080 && SHARE_CARD_HEIGHT === 1920);
assert("share card footer has no puzzle number", SHARE_CARD_FOOTER === "plutonium.day/snowline");

assert(
  "itunes search url uses public song endpoint",
  itunesSearchUrl("Blinding Lights The Weeknd") ===
    "https://itunes.apple.com/search?term=Blinding%20Lights%20The%20Weeknd&entity=song&limit=5",
);
assert(
  "pickPreview prefers matching title and artist",
  pickPreview(
    {
      results: [
        { previewUrl: "https://example.com/other.m4a", trackName: "Other", artistName: "Nobody" },
        { previewUrl: "https://example.com/hit.m4a", trackName: "Blinding Lights", artistName: "The Weeknd", artworkUrl100: "https://example.com/100x100bb.jpg" },
      ],
    },
    lights,
  ).previewUrl === "https://example.com/hit.m4a",
);

resetPreviewCache();
class FakeAudio {
  constructor(src) {
    this.src = src;
    this.preload = "";
    this.playsInline = false;
    this.currentTime = 0;
    this.playCalls = 0;
  }
  setAttribute() {}
  load() {}
  play() {
    this.playCalls += 1;
    return Promise.resolve();
  }
  pause() {}
}
const fakeFetch = async () => ({
  ok: true,
  json: async () => ({
    results: [
      {
        previewUrl: "https://example.com/preview.m4a",
        trackName: "Blinding Lights",
        artistName: "The Weeknd",
        artworkUrl100: "https://example.com/100x100bb.jpg",
      },
    ],
  }),
});
const prepared = await prefetchPreview(lights, { fetch: fakeFetch, Audio: FakeAudio });
assert("prefetch helper stores preview url", prepared?.previewUrl === "https://example.com/preview.m4a");
assert("prefetch helper prepares an audio element", prepared?.audio instanceof FakeAudio && prepared.audio.preload === "auto");
assert("cached preview is reused", getCachedPreview(lights.id)?.previewUrl === prepared.previewUrl);
const playResult = playPreparedPreview(prepared, { muted: false });
assert("play helper starts audio synchronously", playResult.played === true && prepared.audio.playCalls === 1);
assert("muted preview does not autoplay", playPreparedPreview(prepared, { muted: true }).played === false);
assert("preview helper source mentions itunes search", previewSrc.includes("itunes.apple.com/search") && previewSrc.includes("prefetchPreview"));
assert("app prefetches on play and plays inside tap handlers", app.includes("prefetchPreview") && app.includes("playPreparedPreview") && app.includes("startRevealAudioSync"));

const studioStore = memoryStorage({
  plutonium_streak_v1: JSON.stringify({ lastCompletedDate: "2026-12-25" }),
  snowline_streak_v1: JSON.stringify({ lastCompletedDate: "2026-12-24" }),
  parlay_streak_v1: JSON.stringify({ lastCompletedDate: "2026-12-25" }),
});
assert("plutonium completion uses plutonium_streak_v1", completedToday("plutonium_streak_v1", "2026-12-25", studioStore));
assert("snowline incomplete yesterday is not checked", !completedToday("snowline_streak_v1", "2026-12-25", studioStore));
assert("parlay completion uses parlay_streak_v1", completedToday("parlay_streak_v1", "2026-12-25", studioStore));
const studio = studioCompletion("2026-12-25", studioStore);
assert("studio footer lists three games", STUDIO_GAMES.map((game) => game.name).join() === "Plutonium,Snowline,Parlay");
assert("studio completion marks plutonium and parlay", studio[0].done && !studio[1].done && studio[2].done);
const footer = studioFooterHtml("2026-12-25", studioStore);
assert("footer copy is More on plutonium.day", footer.includes("More on plutonium.day"));
assert("footer checkmarks completed games", (footer.match(/studio-check/g) || []).length === 2);
assert("footer links studio routes", footer.includes('href="/"') && footer.includes('href="/snowline/"') && footer.includes('href="/parlay/"'));
assert("footer marks Snowline active", footer.includes("is-active") && footer.includes("Snowline"));
const dailyStudioStore = memoryStorage();
recordSnowlineDailyCompletion({ date: "2026-12-25", elevation: 250, storage: dailyStudioStore });
assert("snowline daily key records completed runs", snowlineCompletedToday("2026-12-25", dailyStudioStore));
assert("shared snowline daily key matches parlay studio", SNOWLINE_DAILY_KEY === "snowline_daily_v1" && SNOWLINE_STREAK_KEY === "snowline_streak_v1");
assert("studio helper documents shared keys", studioSrc.includes(PLUTONIUM_STORE_KEY) && studioSrc.includes(PLUTONIUM_STREAK_KEY) && studioSrc.includes(PARLAY_DAILY_KEY));
const plutoniumDailyStore = memoryStorage({
  [PLUTONIUM_STORE_KEY]: JSON.stringify({ dailyResult: { date: "2026-12-25", score: 120 } }),
  [PARLAY_DAILY_KEY]: JSON.stringify({ date: "2026-12-25", completed: true }),
});
assert("studio reads plutonium dailyResult and parlay daily keys", studioFooterGames("2026-12-25", plutoniumDailyStore).filter((game) => game.done).length === 2);

assert("html cache-busts css and js", html.includes("app.css?v=20270101i") && html.includes("app.js?v=20270101i"));
assert("html is branded SNOWLINE", html.includes("<title>SNOWLINE") && html.includes("https://plutonium.day/snowline"));
assert(
  "html has OG and twitter tags",
  html.includes('property="og:image" content="https://plutonium.day/snowline/og-image.png?v=20270101i"') &&
    html.includes('name="twitter:image" content="https://plutonium.day/snowline/og-image.png?v=20270101i"') &&
    html.includes("twitter:card"),
);
assert(
  "html uses tight OG copy",
  html.includes("Guess 5 daily songs from their lyrics. Extra clues cost points — hear the track on every reveal."),
);
assert("html frames the alpine launch diorama", html.includes('id="launch-scene"') && html.includes('id="launch-diorama"') && html.includes("DROP IN"));
assert("html includes a splash challenge banner slot", html.includes('id="challenge-banner"') && html.includes("challenge-banner"));
assert("app parses vs challenge scores and stamps verdicts", app.includes("readChallengeScore") && app.includes("challengeBannerText") && app.includes("challengeVerdict") && app.includes("challenge-verdict"));
assert("css styles the 8-bit challenge banner and verdict", css.includes(".challenge-banner") && css.includes(".challenge-verdict.beat") && css.includes(".challenge-verdict.tie") && css.includes(".challenge-verdict.short"));
assert("css bumps splash challenge banner size and line-height", css.includes(".challenge-banner") && css.includes("font-size: 0.52rem") && css.includes("line-height: 1.75") && css.includes("font-size: 0.48rem"));
assert("css makes DROP IN a full-width gold CTA", css.includes("max-width: 340px") && css.includes(".launchpad .drop-in-btn"));
assert("css demotes skip wipeout", css.includes(".ghost-btn.skip") && css.includes("#24364c"));
assert("app renders pixel diorama and behind-skier canvas", app.includes("alpineDioramaSvg") && app.includes("createSlopeScene") && html.includes('id="descent-canvas"'));
assert("backdrop drops the stretched peak strip", !html.includes('id="peaks"') && !app.includes("backdropPeaksSvg") && html.includes("starfield") && html.includes("snow-floor"));
assert("css paints a starry alpine night and flat snow floor", css.includes(".starfield") && css.includes(".snow-floor") && css.includes("#f7fcff"));
assert("skier poses cover back lean tuck plant and wobble", spritesSrc.includes("SKIER_BACK_ROWS") && spritesSrc.includes("SKIER_BACK_LEFT_ROWS") && spritesSrc.includes("SKIER_BACK_TUCK_ROWS") && spritesSrc.includes("SKIER_BACK_PLANT_ROWS") && spritesSrc.includes("SKIER_BACK_WOBBLE_ROWS"));
assert("app animates carve and wobble transitions", app.includes("playCorrectTransition") && app.includes("playWrongTransition") && app.includes("playCarve"));
assert("playfield stays pinned when the keyboard opens", app.includes("pinToVisualViewport") && app.includes("visualViewport"));
assert("audio adds carve sparkle and snow thud", audioSrc.includes("sfxSparkle") && audioSrc.includes("sfxSnowThud") && audioSrc.includes("sfxCarve"));
assert("autocomplete uses the expanded catalog after 2 chars", app.includes("AUTOCOMPLETE_CATALOG") && catalogSrc.includes("AUTOCOMPLETE_DISTRACTORS"));
assert("results write the shared snowline daily key", app.includes("recordSnowlineDailyCompletion"));
assert("sprites draw stepped peaks pines and a summit flag", spritesSrc.includes("steppedPeak") && spritesSrc.includes("pixelPine") && spritesSrc.includes("summitFlag"));
assert("reveal badge is centered landed or wipeout", app.includes("✓ LANDED") && app.includes("✕ WIPEOUT") && app.includes("reveal-badge") && app.includes("snow-sparkle"));
assert("daily stats post snowline scores", apiSrc.includes('game: GAME_ID') && apiSrc.includes('GAME_ID = "snowline"') && apiSrc.includes("/api/score") && apiSrc.includes("game=${GAME_ID}"));
assert("practice never submits daily scores", app.includes('run.mode !== "daily"') && app.includes("loadDailyStats"));
assert("results histogram copy is runs today", app.includes("percentileHeadline") && apiSrc.includes("BETTER THAN ${n}% OF RUNS TODAY"));
assert("studio footer lists Plutonium Snowline and Parlay", studioSrc.includes('href: "/"') && studioSrc.includes('href: "/snowline/"') && studioSrc.includes('href: "/parlay/"'));
assert("share source keeps rank and Top X% on the headline", shareSrc.includes("Top ${Math.round(top)}%") && shareSrc.includes("${rank.name}") && shareSrc.includes("🏔️ Snowline #"));
assert("how to play describes the clue ladder", html.includes("second lyric (75)") && html.includes("genre (50)") && html.includes("artist (25)"));
assert("how to play describes the downhill finish", html.includes("Ski down from the Summit") && html.includes("Base Lodge"));
assert("reveal still shows cassette art and preview playback", app.includes('id="cassette"') && app.includes("artwork") && app.includes("play-btn") && app.includes("prefetchPreview"));
assert("dead descent mechanic is gone", !app.includes("dropLedge") && !app.includes("LEDGE_POINTS") && !html.includes("Drop a ledge"));
assert("html has practice speaker and help", html.includes("practice-btn") && html.includes("mute-btn") && html.includes("info-btn"));
assert("html keeps status outside wrapping header", html.includes('id="stage-status"') && html.includes('class="topbar"'));
assert("css uses visualViewport height", css.includes("--vv-height") && css.includes("--vv-offset-top") && css.includes("100dvh"));
assert("css keeps html from scrolling under the keyboard", css.includes("overscroll-behavior: none") && css.includes("position: fixed"));
assert("css keeps clues value and input above the keyboard", css.includes("body.keyboard-up .clue-stack") && css.includes("body.keyboard-up .value-meter") && css.includes("body.keyboard-up .guess-wrap"));
assert("css uses plutonium header button height", css.includes("--header-btn-h: 30px"));
assert("app wires visualViewport", app.includes("visualViewport") && app.includes("--vv-height"));
assert("app persists daily runs", app.includes("snowline_run_v1") || app.includes("RUN_STORE_KEY"));
assert("app renders studio footer", app.includes("studioFooterHtml"));
assert("lyric index redirects to snowline", lyricHtml.includes('content="0; url=/snowline/"') && lyricHtml.includes("window.location.replace('/snowline/')"));

const stats = normalizeDailyStats({
  ok: true,
  date: "2026-12-25",
  score: 250,
  totalPlayers: 40,
  percentile: 82,
  topPercent: 8,
  buckets: { 100: 4, 200: 8, 250: 3, 500: 1 },
});
assert("stats normalize live snowline payloads", stats?.totalPlayers === 40 && stats.topPercent === 8);
assert("better-than uses live percentile", betterThanPercent(stats) === 82);
assert("percentile headline says runs today", percentileHeadline(stats) === "BETTER THAN 82% OF RUNS TODAY");
assert("share top percent needs a live field", shareTopPercent(stats) === 8);
assert("empty player counts stay hidden", normalizeDailyStats({ ok: true, totalPlayers: 0, buckets: {} }) === null);
assert("rank buckets group snowline scores", groupBucketsByRank({ 75: 2, 400: 5 })[0] === 2 && groupBucketsByRank({ 75: 2, 400: 5 })[4] === 5);
assert("25-pt buckets still group into checkpoints", groupBucketsByRank({ 25: 1, 175: 2, 500: 3 })[0] === 1 && groupBucketsByRank({ 25: 1, 175: 2, 500: 3 })[1] === 2 && groupBucketsByRank({ 25: 1, 175: 2, 500: 3 })[5] === 3);
assert("game id is snowline", GAME_ID === "snowline");
assert("songs source no longer uses title-drop lyric2 for blinding lights", !songsSrc.includes("I'm blinded by the lights"));

const og = pngInfo(join(root, "og-image.png"));
assert("og-image.png exists and is a PNG", og.png && og.width === 1200 && og.height === 630, JSON.stringify(og));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
