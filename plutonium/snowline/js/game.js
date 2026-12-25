import { hashString, mulberry32, shuffle } from "./rng.js";
import { SONG_BANK, songById } from "./songs.js";
import { isCorrectGuess } from "./matcher.js";

export const TIMEZONE = "America/New_York";
export const EPOCH = "2026-12-25";
export const SONGS_PER_RUN = 5;
export const LEDGE_POINTS = [100, 80, 60, 40, 20];
export const MAX_ELEVATION = 500;
export const RUN_STORE_KEY = "snowline_run_v1";
export const FTUE_KEY = "snowline_ftue_v1";
export const LEGACY_RUN_STORE_KEY = "lyric_drop_run_v1";

export const MILESTONES = [
  { min: 0, max: 99, name: "Bunny Hill", short: "BUNNY HILL" },
  { min: 100, max: 199, name: "Green Circle", short: "GREEN CIRCLE" },
  { min: 200, max: 299, name: "Blue Square", short: "BLUE SQUARE" },
  { min: 300, max: 399, name: "Black Diamond", short: "BLACK DIAMOND" },
  { min: 400, max: 449, name: "Double Black", short: "DOUBLE BLACK" },
  { min: 450, max: 499, name: "Backcountry", short: "BACKCOUNTRY" },
  { min: 500, max: 500, name: "First Tracks", short: "FIRST TRACKS" },
];

export const CLUE_LABELS = [
  "Lyric Line 1",
  "Lyric Line 2",
  "Year · Genre · Vibe",
  "Artist",
  "Masked Title",
];

export function nyDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    iso: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday,
    year: parts.year,
    month: parts.month,
    day: parts.day,
  };
}

export function nyToday(date = new Date()) {
  return nyDateParts(date).iso;
}

export function puzzleNumber(isoDate) {
  const [year, month, day] = String(isoDate).split("-").map(Number);
  const [ey, em, ed] = EPOCH.split("-").map(Number);
  const start = Date.UTC(ey, em - 1, ed);
  const current = Date.UTC(year, month - 1, day);
  return Math.max(1, Math.round((current - start) / 86400000) + 1);
}

export function formatDisplayDate(isoDate) {
  const [year, month, day] = String(isoDate).split("-").map(Number);
  const utcNoon = Date.UTC(year, month - 1, day, 16, 0, 0);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(new Date(utcNoon));
}

export function formatLaunchDate(isoDate) {
  return `${formatDisplayDate(isoDate).toUpperCase()} · GLACIER DESCENT`;
}

export function dailySeed(isoDate) {
  return hashString(`snowline:${isoDate}`);
}

export function practiceSeed(nonce = Date.now()) {
  return hashString(`snowline-practice:${nonce}`);
}

export function cycleSeed(cycle) {
  return hashString(`snowline-cycle:${cycle}`);
}

export function dayIndexForDate(isoDate) {
  const [year, month, day] = String(isoDate).split("-").map(Number);
  const [ey, em, ed] = EPOCH.split("-").map(Number);
  const start = Date.UTC(ey, em - 1, ed);
  const current = Date.UTC(year, month - 1, day);
  return Math.round((current - start) / 86400000);
}

export function daysPerCycle(catalog = SONG_BANK, count = SONGS_PER_RUN) {
  return Math.max(1, Math.floor(catalog.length / count));
}

export function cycleAndSlot(dayIndex, cycleLength) {
  const length = Math.max(1, cycleLength);
  const cycle = Math.floor(dayIndex / length);
  const slot = dayIndex - cycle * length;
  return { cycle, slot };
}

export function artistKey(artist) {
  return String(artist || "")
    .toLowerCase()
    .replace(/\s+(ft\.?|feat\.?|featuring)\s+.+$/i, "")
    .replace(/\s+&\s+.+$/i, "")
    .trim();
}

function avoidCycleBoundaryOverlap(deck, previousLastIds, count) {
  const forbidden = new Set(previousLastIds);
  const next = deck.slice();
  const replacements = [];
  for (let i = count; i < next.length; i += 1) {
    if (!forbidden.has(next[i].id)) replacements.push(i);
  }
  let replacementIndex = 0;
  for (let i = 0; i < count; i += 1) {
    if (!forbidden.has(next[i].id)) continue;
    const swapWith = replacements[replacementIndex];
    replacementIndex += 1;
    if (swapWith == null) break;
    [next[i], next[swapWith]] = [next[swapWith], next[i]];
  }
  return next;
}

const cycleDeckCache = new Map();

export function shuffledCycleDeck(cycle, catalog = SONG_BANK, count = SONGS_PER_RUN) {
  const cacheKey = `${cycle}:${count}:${catalog.length}:${catalog[0]?.id || ""}:${catalog[catalog.length - 1]?.id || ""}`;
  if (cycleDeckCache.has(cacheKey)) return cycleDeckCache.get(cacheKey);
  const rng = mulberry32(cycleSeed(cycle));
  let deck = shuffle(catalog, rng);
  if (cycle > 0) {
    const previous = shuffledCycleDeck(cycle - 1, catalog, count);
    const cycleLength = daysPerCycle(catalog, count);
    const previousLast = previous.slice((cycleLength - 1) * count, cycleLength * count);
    deck = avoidCycleBoundaryOverlap(
      deck,
      previousLast.map((song) => song.id),
      count,
    );
  }
  cycleDeckCache.set(cacheKey, deck);
  return deck;
}

export function pickDailySongs(isoDate, catalog = SONG_BANK, count = SONGS_PER_RUN) {
  const cycleLength = daysPerCycle(catalog, count);
  const { cycle, slot } = cycleAndSlot(dayIndexForDate(isoDate), cycleLength);
  const deck = shuffledCycleDeck(cycle, catalog, count);
  return deck.slice(slot * count, slot * count + count);
}

export function pickPracticeSongs(seed, catalog = SONG_BANK, count = SONGS_PER_RUN) {
  const rng = mulberry32(typeof seed === "number" ? seed : practiceSeed(seed));
  return pickUniqueArtistSongs(catalog, rng, count);
}

export function pickUniqueArtistSongs(catalog, rng, count) {
  const shuffled = shuffle(catalog, rng);
  const picked = [];
  const artists = new Set();
  const ids = new Set();
  for (const song of shuffled) {
    const key = artistKey(song.artist);
    if (ids.has(song.id) || artists.has(key)) continue;
    picked.push(song);
    ids.add(song.id);
    artists.add(key);
    if (picked.length >= count) break;
  }
  return picked;
}

export function maskedTitle(title) {
  return String(title || "")
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part)) return part;
      const chars = [...part];
      return chars
        .map((ch, i) => {
          if (!/[A-Za-z0-9]/.test(ch)) return ch;
          if (i === 0) return ch.toUpperCase();
          return "_";
        })
        .join("");
    })
    .join("");
}

export function clueForLedge(song, ledge) {
  const step = Math.max(0, Math.min(4, Number(ledge) || 0));
  if (step === 0) return { kind: "lyric1", label: CLUE_LABELS[0], text: `“${song.lyric1}”` };
  if (step === 1) return { kind: "lyric2", label: CLUE_LABELS[1], text: `“${song.lyric2}”` };
  if (step === 2) {
    return {
      kind: "meta",
      label: CLUE_LABELS[2],
      text: `${song.year} · ${song.genre} · ${song.vibe}`,
    };
  }
  if (step === 3) return { kind: "artist", label: CLUE_LABELS[3], text: song.artist };
  return { kind: "mask", label: CLUE_LABELS[4], text: maskedTitle(song.title) };
}

export function unlockedClues(song, ledge) {
  const max = Math.max(0, Math.min(4, Number(ledge) || 0));
  return Array.from({ length: max + 1 }, (_, i) => clueForLedge(song, i));
}

export function pointsForLedge(ledge) {
  const step = Math.max(0, Math.min(4, Number(ledge) || 0));
  return LEDGE_POINTS[step];
}

export function rankForElevation(elevation) {
  const value = Math.max(0, Math.min(MAX_ELEVATION, Number(elevation) || 0));
  if (value >= 500) return MILESTONES[6];
  if (value >= 450) return MILESTONES[5];
  if (value >= 400) return MILESTONES[4];
  if (value >= 300) return MILESTONES[3];
  if (value >= 200) return MILESTONES[2];
  if (value >= 100) return MILESTONES[1];
  return MILESTONES[0];
}

export function emptyRound() {
  return {
    ledge: 0,
    points: 0,
    solved: false,
    skipped: false,
    guesses: [],
  };
}

export function createRun({
  mode = "daily",
  date = nyToday(),
  seed,
  catalog = SONG_BANK,
} = {}) {
  const songs =
    mode === "practice"
      ? pickPracticeSongs(seed ?? Date.now(), catalog)
      : pickDailySongs(date, catalog);
  return {
    mode,
    date,
    seed: mode === "practice" ? seed ?? Date.now() : dailySeed(date),
    phase: "launch",
    roundIndex: 0,
    elevation: 0,
    songs: songs.map((song) => song.id),
    rounds: songs.map(() => emptyRound()),
    startedAt: Date.now(),
  };
}

export function currentSong(run, catalog = SONG_BANK) {
  const id = run?.songs?.[run.roundIndex];
  return songById(id) || catalog.find((song) => song.id === id) || null;
}

export function currentRound(run) {
  return run?.rounds?.[run.roundIndex] || emptyRound();
}

export function dropLedge(run) {
  const next = cloneRun(run);
  if (next.phase !== "play") return next;
  const round = next.rounds[next.roundIndex];
  if (round.solved || round.skipped) return next;
  if (round.ledge >= 4) {
    return skipSong(next);
  }
  round.ledge += 1;
  return next;
}

export function skipSong(run) {
  const next = cloneRun(run);
  if (next.phase !== "play") return next;
  const round = next.rounds[next.roundIndex];
  round.skipped = true;
  round.solved = false;
  round.points = 0;
  next.phase = "reveal";
  return next;
}

export function submitGuess(run, guess, catalog = SONG_BANK) {
  const next = cloneRun(run);
  if (next.phase !== "play") return { run: next, correct: false, reason: "not-playing" };
  const song = currentSong(next, catalog);
  const round = next.rounds[next.roundIndex];
  const text = String(guess || "").trim();
  if (!text) return { run: next, correct: false, reason: "empty" };
  round.guesses.push(text);
  if (isCorrectGuess(text, song, catalog)) {
    round.solved = true;
    round.skipped = false;
    round.points = pointsForLedge(round.ledge);
    next.elevation += round.points;
    next.phase = "reveal";
    return { run: next, correct: true, reason: "hit" };
  }
  if (round.ledge >= 4) {
    round.skipped = true;
    round.points = 0;
    next.phase = "reveal";
    return { run: next, correct: false, reason: "wipeout" };
  }
  round.ledge += 1;
  return { run: next, correct: false, reason: "miss" };
}

export function continueAfterReveal(run) {
  const next = cloneRun(run);
  if (next.phase !== "reveal") return next;
  if (next.roundIndex >= SONGS_PER_RUN - 1) {
    next.phase = "results";
    return next;
  }
  next.roundIndex += 1;
  next.phase = "play";
  return next;
}

export function startRun(run) {
  const next = cloneRun(run);
  next.phase = "play";
  next.roundIndex = 0;
  return next;
}

export function cloneRun(run) {
  return JSON.parse(JSON.stringify(run));
}

export function serializeRun(run) {
  return {
    mode: run.mode,
    date: run.date,
    seed: run.seed,
    phase: run.phase,
    roundIndex: run.roundIndex,
    elevation: run.elevation,
    songs: run.songs,
    rounds: run.rounds,
    startedAt: run.startedAt,
  };
}

export function hydrateRun(raw, catalog = SONG_BANK) {
  if (!raw || !Array.isArray(raw.songs) || raw.songs.length !== SONGS_PER_RUN) return null;
  const songs = raw.songs.map((id) => catalog.find((song) => song.id === id)).filter(Boolean);
  if (songs.length !== SONGS_PER_RUN) return null;
  const rounds = Array.isArray(raw.rounds) ? raw.rounds.slice(0, SONGS_PER_RUN) : [];
  while (rounds.length < SONGS_PER_RUN) rounds.push(emptyRound());
  return {
    mode: raw.mode === "practice" ? "practice" : "daily",
    date: raw.date,
    seed: raw.seed,
    phase: ["launch", "play", "reveal", "results"].includes(raw.phase) ? raw.phase : "launch",
    roundIndex: Math.max(0, Math.min(SONGS_PER_RUN - 1, Number(raw.roundIndex) || 0)),
    elevation: Math.max(0, Number(raw.elevation) || 0),
    songs: raw.songs,
    rounds: rounds.map((round) => ({
      ledge: Math.max(0, Math.min(4, Number(round?.ledge) || 0)),
      points: Math.max(0, Number(round?.points) || 0),
      solved: Boolean(round?.solved),
      skipped: Boolean(round?.skipped),
      guesses: Array.isArray(round?.guesses) ? round.guesses.map(String) : [],
    })),
    startedAt: Number(raw.startedAt) || Date.now(),
  };
}

export function statusLine(run) {
  if (!run || run.phase === "launch") return "READY AT THE SUMMIT";
  if (run.phase === "results") {
    return `${run.elevation}/500 · ${rankForElevation(run.elevation).short}`;
  }
  const round = currentRound(run);
  if (run.phase === "reveal") {
    return round.solved
      ? `SONG ${run.roundIndex + 1}/5 · +${round.points} · CLEAN LINE`
      : `SONG ${run.roundIndex + 1}/5 · 0 · WIPEOUT`;
  }
  const pts = pointsForLedge(round.ledge);
  return `SONG ${run.roundIndex + 1}/5 · ${pts} PTS · ${CLUE_LABELS[round.ledge].toUpperCase()}`;
}
