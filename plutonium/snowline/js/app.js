import { SONG_BANK, songById } from "./songs.js?v=20261230a";
import { AUTOCOMPLETE_CATALOG } from "./catalog.js?v=20261230a";
import { autocompleteSongs } from "./matcher.js?v=20261230a";
import {
  CLUE_LABELS,
  FTUE_KEY,
  LEGACY_RUN_STORE_KEY,
  RUN_STORE_KEY,
  continueAfterReveal,
  createRun,
  currentRound,
  currentSong,
  dropLedge,
  formatLaunchDate,
  hydrateRun,
  nyToday,
  pointsForLedge,
  puzzleNumber,
  rankForElevation,
  serializeRun,
  skipSong,
  startRun,
  statusLine,
  submitGuess,
  unlockedClues,
} from "./game.js?v=20261230a";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextLineLabel,
  readStreak,
  recordDailyCompletion,
  streakLine,
} from "./streak.js?v=20261230a";
import { buildShareText, challengeBannerText, challengeVerdict, readChallengeScore } from "./share.js?v=20261230a";
import { SHARE_CARD_FILENAME, canvasToBlob, renderShareCard } from "./share-card.js?v=20261230a";
import {
  isMuted,
  setMuted,
  sfxCarve,
  sfxClick,
  sfxFanfare,
  sfxMiss,
  sfxSparkle,
  sfxWin,
  sfxWipeout,
  toggleMute,
  unlockAudio,
} from "./audio.js?v=20261230a";
import { getCachedPreview, pausePreparedPreview, playPreparedPreview, prefetchPreview } from "./preview.js?v=20261230a";
import { alpineDioramaSvg, skierSvg, slopeSceneSvg } from "./sprites.js?v=20261230a";
import { recordSnowlineDailyCompletion, studioFooterHtml } from "./studio.js?v=20261230a";
import {
  SCORE_BUCKETS,
  betterThanPercent,
  groupBucketsByRank,
  loadDailyStats,
  percentileHeadline,
  playerBucketIndex,
  shareTopPercent,
} from "./api.js?v=20261230a";

const params = new URLSearchParams(location.search);
const forcedDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") || "") ? params.get("date") : null;
const qa = params.get("qa") === "1" || Boolean(params.get("shot"));
const challengeScore = readChallengeScore(window.location.search);

const els = {
  body: document.body,
  stageBody: document.getElementById("stage-body"),
  status: document.getElementById("stage-status"),
  dayLabel: document.getElementById("day-label"),
  launchpad: document.getElementById("launchpad"),
  launchDate: document.getElementById("launch-date"),
  challengeBanner: document.getElementById("challenge-banner"),
  launchDiorama: document.getElementById("launch-diorama"),
  launchSnow: document.getElementById("launch-snow"),
  dropIn: document.getElementById("drop-in-btn"),
  practice: document.getElementById("practice-btn"),
  mute: document.getElementById("mute-btn"),
  info: document.getElementById("info-btn"),
  home: document.getElementById("home-logo"),
  help: document.getElementById("help-sheet"),
  helpClose: document.getElementById("help-close"),
  ftue: document.getElementById("ftue"),
  ftueStep: document.getElementById("ftue-step"),
  ftueTitle: document.getElementById("ftue-title"),
  ftueCopy: document.getElementById("ftue-copy"),
  ftueNext: document.getElementById("ftue-next"),
  ftueSkip: document.getElementById("ftue-skip"),
  ftueRing: document.getElementById("ftue-ring"),
  toast: document.getElementById("toast"),
  shareCanvas: document.getElementById("share-canvas"),
  snow: document.getElementById("snow"),
};

const FTUE_STEPS = [
  { title: "Summit lyric", copy: "Each song starts at 100 with one iconic line. Read it before you guess.", target: "#clue-now" },
  { title: "Guess or drop", copy: "Type or pick the song title. Drop a ledge to unlock the next clue for 20 pts.", target: "#guess-input" },
  { title: "Ride the snowline", copy: "Five songs make a 500-pt run. Earlier hits keep more of the mountain.", target: "#drop-btn" },
];

let today = forcedDate || nyToday();
let run = loadDailyRun() || createRun({ mode: "daily", date: today });
let activePreview = null;
let previewPlaying = false;
let countdownTimer = 0;
let ftueIndex = 0;
let toastTimer = 0;
let selectedSongId = "";
let waveTimer = 0;
let dailyStats = null;
let percentileAnim = 0;
let percentileToken = 0;
let skiBusy = false;

function todayKey() {
  return forcedDate || nyToday();
}

function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(RUN_STORE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveStore(patch) {
  try {
    localStorage.setItem(RUN_STORE_KEY, JSON.stringify({ ...loadStore(), ...patch }));
  } catch {
    // Private mode can block storage.
  }
}

function loadDailyRun() {
  const store = loadStore();
  const saved = hydrateRun(store.daily);
  if (saved && saved.mode === "daily" && saved.date === todayKey()) return saved;
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_RUN_STORE_KEY) || "{}");
    const migrated = hydrateRun(legacy.daily);
    if (migrated && migrated.mode === "daily" && migrated.date === todayKey()) return migrated;
  } catch {
    // Ignore a missing or blocked legacy store.
  }
  return null;
}

function persist() {
  if (run.mode !== "daily") return;
  saveStore({ daily: serializeRun(run) });
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 1800);
}

function updateViewport() {
  const vv = window.visualViewport;
  const height = vv ? vv.height : window.innerHeight;
  const offset = vv ? vv.offsetTop : 0;
  document.documentElement.style.setProperty("--vvh", `${Math.round(height)}px`);
  document.documentElement.style.setProperty("--vv-top", `${Math.round(offset)}px`);
  document.documentElement.style.setProperty("--vv-height", `${Math.round(height)}px`);
  document.documentElement.style.setProperty("--vv-offset-top", `${Math.round(offset)}px`);
  const keyboard = Boolean(vv && window.innerHeight - vv.height > 80);
  document.body.classList.toggle("keyboard-up", keyboard && run.phase === "play");
}

function syncMuteUi() {
  const muted = isMuted();
  els.mute.classList.toggle("muted", muted);
  els.mute.setAttribute("aria-pressed", muted ? "true" : "false");
  els.mute.querySelector(".speaker-on").classList.toggle("hidden", muted);
  els.mute.querySelector(".speaker-off").classList.toggle("hidden", !muted);
}

function setPhase(phase) {
  run.phase = phase;
  document.body.dataset.phase = phase;
  els.status.textContent = statusLine(run);
  els.dayLabel.textContent = run.mode === "practice" ? "Practice run" : `LINE #${puzzleNumber(run.date)}`;
  els.launchpad.classList.toggle("hidden", phase !== "launch");
}

function prefetchCurrentSong() {
  const song = currentSong(run);
  if (song) prefetchPreview(song);
}

function syncChallengeBanner() {
  const banner = els.challengeBanner;
  if (!banner) return;
  if (challengeScore == null) {
    banner.textContent = "";
    banner.classList.add("hidden");
    banner.hidden = true;
    return;
  }
  banner.textContent = challengeBannerText(challengeScore);
  banner.classList.remove("hidden");
  banner.hidden = false;
}

function challengeVerdictHtml() {
  if (challengeScore == null) return "";
  const verdict = challengeVerdict(run.elevation, challengeScore);
  return `<p class="challenge-verdict ${verdict.kind}" id="challenge-verdict">${escapeHtml(verdict.text)}</p>`;
}

function renderLaunch() {
  setPhase("launch");
  els.launchDate.textContent = formatLaunchDate(run.date);
  syncChallengeBanner();
  if (els.launchDiorama) els.launchDiorama.innerHTML = alpineDioramaSvg();
  document.body.dataset.phase = "launch";
  persist();
  resumeSnow();
}

function mountainHtml(ledge) {
  const top = 8 + ledge * 16;
  const ledges = [0, 1, 2, 3, 4]
    .map((i) => `<i class="ledge" style="top:${16 + i * 16}%"><b>${LEDGE_MARKS[i]}</b></i>`)
    .join("");
  return `<div class="mountain" id="mountain">
    <div class="slope-scene">${slopeSceneSvg()}</div>
    ${ledges}
    <div class="skier-wrap" id="skier" style="top:${top}%">${skierSvg(3)}</div>
    <div class="snow-puff hidden" id="snow-puff" aria-hidden="true"></div>
  </div>`;
}

const LEDGE_MARKS = ["100", "80", "60", "40", "20"];

function renderPlay() {
  stopPreview();
  setPhase("play");
  const song = currentSong(run);
  const round = currentRound(run);
  const clues = unlockedClues(song, round.ledge);
  const clueHtml = clues
    .map((clue, i) => {
      const current = i === clues.length - 1;
      return `<div class="clue-card ${current ? "" : "old"}" ${current ? 'id="clue-now"' : ""}>
        <p class="clue-kicker">${clue.label} · ${pointsForLedge(i)}</p>
        <p class="clue-text">${escapeHtml(clue.text)}</p>
      </div>`;
    })
    .join("");
  els.stageBody.innerHTML = `
    ${mountainHtml(round.ledge)}
    <div class="clue-stack">${clueHtml}</div>
    <div class="guess-wrap" id="guess-wrap">
      <input class="guess-input" id="guess-input" type="text" inputmode="search" autocomplete="off" placeholder="Guess the song" />
      <div class="song-list hidden" id="song-list"></div>
    </div>
    <div class="actions">
      <button class="primary-btn" id="guess-btn" type="button">SUBMIT</button>
      <button class="ghost-btn" id="drop-btn" type="button">DROP LEDGE</button>
      <button class="ghost-btn skip" id="skip-btn" type="button">SKIP · WIPEOUT</button>
    </div>
  `;
  bindPlay();
  persist();
  prefetchCurrentSong();
  maybeStartFtue();
}

function bindPlay() {
  const input = document.getElementById("guess-input");
  const list = document.getElementById("song-list");
  selectedSongId = "";
  input.addEventListener("input", () => {
    selectedSongId = "";
    const hits = autocompleteSongs(input.value, AUTOCOMPLETE_CATALOG, 7);
    if (!hits.length) {
      list.classList.add("hidden");
      list.innerHTML = "";
      return;
    }
    list.classList.remove("hidden");
    list.innerHTML = hits
      .map(
        (song) =>
          `<button class="song-option" type="button" data-id="${song.id}"><b>${escapeHtml(song.title)}</b><small>${escapeHtml(song.artist)}</small></button>`,
      )
      .join("");
  });
  list.addEventListener("click", (event) => {
    const btn = event.target.closest(".song-option");
    if (!btn) return;
    selectedSongId = btn.dataset.id;
    const song = songById(selectedSongId) || AUTOCOMPLETE_CATALOG.find((entry) => entry.id === selectedSongId);
    input.value = song ? song.title : input.value;
    list.classList.add("hidden");
  });
  input.addEventListener("focus", updateViewport);
  input.addEventListener("blur", () => {
    setTimeout(updateViewport, 50);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onGuess();
    }
  });
  document.getElementById("guess-btn").addEventListener("click", onGuess);
  document.getElementById("drop-btn").addEventListener("click", onDrop);
  document.getElementById("skip-btn").addEventListener("click", onSkip);
}

function currentGuessText() {
  if (selectedSongId) {
    const song = songById(selectedSongId) || AUTOCOMPLETE_CATALOG.find((entry) => entry.id === selectedSongId);
    if (song) return song.title;
  }
  return document.getElementById("guess-input")?.value || "";
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, prefersReducedMotion() ? 0 : ms));
}

function puffMarkup(count, spread) {
  return Array.from({ length: count }, (_, i) => {
    const dx = `${(i % 2 ? 1 : -1) * (8 + i * spread)}px`;
    const dy = `${-10 - (i % 4) * 6}px`;
    return `<i style="left:${10 + i * 8}px;top:${18 + (i % 3) * 6}px;--dx:${dx};--dy:${dy}"></i>`;
  }).join("");
}

function setSkierPose(pose) {
  const skier = document.getElementById("skier");
  if (skier) skier.innerHTML = skierSvg(3, pose);
}

function spawnPuff(kind = "puff") {
  const mountain = document.getElementById("mountain");
  const skier = document.getElementById("skier");
  if (!mountain || !skier) return;
  mountain.querySelectorAll(".snow-puff, .snow-spray").forEach((node) => node.remove());
  const puff = document.createElement("div");
  puff.className = kind === "spray" ? "snow-spray" : "snow-puff";
  puff.style.top = skier.style.top;
  puff.innerHTML = puffMarkup(kind === "spray" ? 12 : 7, kind === "spray" ? 6 : 4);
  mountain.appendChild(puff);
}

function keepMountainVisible() {
  document.getElementById("guess-input")?.blur();
  document.getElementById("song-list")?.classList.add("hidden");
  document.body.classList.remove("keyboard-up");
}

async function animateCarveDrop(nextLedge) {
  keepMountainVisible();
  const skier = document.getElementById("skier");
  if (!skier) return;
  setSkierPose("carve");
  skier.classList.add("is-carving");
  spawnPuff("puff");
  skier.style.top = `${8 + nextLedge * 16}%`;
  await waitMs(400);
  skier.classList.remove("is-carving");
  setSkierPose("idle");
}

async function animateSolve() {
  keepMountainVisible();
  const skier = document.getElementById("skier");
  if (!skier) return;
  setSkierPose("jump");
  skier.classList.add("is-jumping");
  spawnPuff("spray");
  await waitMs(640);
  skier.classList.remove("is-jumping");
}

async function animateWipeout() {
  keepMountainVisible();
  const skier = document.getElementById("skier");
  if (!skier) return;
  setSkierPose("tumble");
  skier.classList.add("is-tumbling");
  spawnPuff("puff");
  await waitMs(660);
  skier.classList.remove("is-tumbling");
}

function startRevealAudioSync() {
  unlockAudio();
  const song = currentSong(run);
  const prepared = song ? getCachedPreview(song.id) : null;
  activePreview = prepared;
  if (isMuted()) {
    sfxFanfare();
    return false;
  }
  const started = playPreparedPreview(prepared, { muted: false });
  if (started.played) {
    previewPlaying = true;
    started.promise.then((ok) => {
      previewPlaying = Boolean(ok);
      syncPlayButton();
      if (!ok) sfxFanfare();
    });
    return true;
  }
  sfxFanfare();
  return false;
}

async function onGuess() {
  if (skiBusy) return;
  sfxClick();
  const guess = currentGuessText();
  const result = submitGuess(run, guess, SONG_BANK);
  run = result.run;
  persist();
  if (result.correct) {
    skiBusy = true;
    startRevealAudioSync();
    sfxWin();
    sfxSparkle();
    await animateSolve();
    skiBusy = false;
    renderReveal();
    return;
  }
  if (result.reason === "empty") {
    showToast("Type a song title");
    return;
  }
  sfxMiss();
  if (run.phase === "reveal") {
    skiBusy = true;
    startRevealAudioSync();
    sfxWipeout();
    await animateWipeout();
    skiBusy = false;
    renderReveal();
    return;
  }
  skiBusy = true;
  sfxCarve();
  await animateCarveDrop(run.rounds[run.roundIndex].ledge);
  skiBusy = false;
  renderPlay();
  document.getElementById("guess-wrap")?.classList.add("shake");
  showToast("Not quite — dropped a ledge");
}

async function onDrop() {
  if (skiBusy) return;
  sfxCarve();
  run = dropLedge(run);
  persist();
  if (run.phase === "reveal") {
    skiBusy = true;
    startRevealAudioSync();
    sfxWipeout();
    await animateWipeout();
    skiBusy = false;
    renderReveal();
    return;
  }
  skiBusy = true;
  await animateCarveDrop(run.rounds[run.roundIndex].ledge);
  skiBusy = false;
  renderPlay();
}

async function onSkip() {
  if (skiBusy) return;
  skiBusy = true;
  startRevealAudioSync();
  sfxWipeout();
  run = skipSong(run);
  persist();
  await animateWipeout();
  skiBusy = false;
  renderReveal();
}

function waveformHtml() {
  return `<div class="waveform" id="waveform" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</div>`;
}

function renderReveal() {
  setPhase("reveal");
  hideFtue(false);
  const song = currentSong(run);
  const round = currentRound(run);
  const hit = round.solved;
  const preview = getCachedPreview(song.id);
  activePreview = preview || activePreview;
  const art = preview?.artwork
    ? `<img src="${escapeHtml(preview.artwork)}" alt="" />`
    : `<div class="art-fallback" id="art-fallback">${skierSvg(3)}</div>`;
  els.stageBody.innerHTML = `
    <div class="reveal-card">
      <p class="reveal-badge ${hit ? "hit" : "miss"}">${hit ? `✓ LANDED · +${round.points}` : "✕ WIPEOUT · +0"}</p>
      <div class="reveal-hero">${hit ? snowSparkleHtml() : ""}${skierSvg(5)}</div>
      <div class="cassette ${previewPlaying ? "playing" : ""}" id="cassette">
        ${art}
        <div class="cassette-meta">
          <h3>${escapeHtml(song.title)}</h3>
          <p>${escapeHtml(song.artist)} · ${song.year}</p>
          ${waveformHtml()}
        </div>
        <button class="play-btn" id="play-btn" type="button" aria-label="Play preview">${previewPlaying ? "❚❚" : "▶"}</button>
      </div>
      <p class="clue-text">“${escapeHtml(song.lyric1)}”</p>
      <button class="primary-btn" id="next-btn" type="button">${run.roundIndex >= 4 ? "SEE THE SUMMIT" : "NEXT SONG"}</button>
    </div>
  `;
  document.getElementById("next-btn").addEventListener("click", onNext);
  document.getElementById("play-btn").addEventListener("click", togglePreview);
  persist();
  startWaveform();
  if (!preview) {
    prefetchPreview(song).then((ready) => {
      if (run.phase !== "reveal" || !ready) return;
      activePreview = ready;
      const cassette = document.getElementById("cassette");
      if (ready.artwork && cassette) {
        const img = document.createElement("img");
        img.src = ready.artwork;
        img.alt = "";
        cassette.querySelector("img, .art-fallback")?.replaceWith(img);
      }
    });
  }
  if (activePreview?.audio) {
    activePreview.audio.addEventListener("ended", () => {
      previewPlaying = false;
      syncPlayButton();
    });
  }
}

function syncPlayButton() {
  const btn = document.getElementById("play-btn");
  const cassette = document.getElementById("cassette");
  if (btn) btn.textContent = previewPlaying ? "❚❚" : "▶";
  cassette?.classList.toggle("playing", previewPlaying);
}

function startWaveform() {
  clearInterval(waveTimer);
  waveTimer = 0;
  if (document.hidden || document.visibilityState === "hidden") return;
  waveTimer = setInterval(() => {
    if (document.hidden || document.visibilityState === "hidden") return;
    const bars = document.querySelectorAll("#waveform i");
    if (!bars.length) return;
    bars.forEach((bar, i) => {
      const h = previewPlaying ? 6 + ((Date.now() / 80 + i * 17) % 18) : 6;
      bar.style.height = `${Math.round(h)}px`;
    });
  }, 90);
}

function togglePreview() {
  unlockAudio();
  if (!activePreview?.audio) {
    sfxFanfare();
    return;
  }
  if (previewPlaying) {
    pausePreparedPreview(activePreview);
    previewPlaying = false;
    syncPlayButton();
    return;
  }
  const started = playPreparedPreview(activePreview, { muted: isMuted() });
  if (!started.played) {
    sfxFanfare();
    return;
  }
  previewPlaying = true;
  syncPlayButton();
  started.promise.then((ok) => {
    previewPlaying = Boolean(ok);
    syncPlayButton();
    if (!ok) sfxFanfare();
  });
}

function stopPreview() {
  pausePreparedPreview(activePreview);
  previewPlaying = false;
  clearInterval(waveTimer);
}

function onNext() {
  sfxClick();
  stopPreview();
  run = continueAfterReveal(run);
  persist();
  if (run.phase === "results") renderResults();
  else renderPlay();
}

function snowSparkleHtml() {
  return `<div class="snow-sparkle" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => {
    const dx = `${(i % 2 ? 1 : -1) * (12 + i * 5)}px`;
    const dy = `${-18 - (i % 4) * 8}px`;
    return `<i style="left:${18 + i * 7}%;top:${28 + (i % 3) * 12}%;--dx:${dx};--dy:${dy}"></i>`;
  }).join("")}</div>`;
}

function percentileBarsMarkup(stats) {
  const counts = groupBucketsByRank(stats?.buckets);
  if (counts.every((count) => count <= 0)) return "";
  const you = playerBucketIndex(stats?.score ?? run.elevation);
  const peak = Math.max(1, ...counts);
  return SCORE_BUCKETS.map((tier, index) => {
    const height = Math.max(8, Math.round((counts[index] / peak) * 100));
    const mine = index === you;
    return `<i class="daily-rank-bar${mine ? " you" : ""}" title="${tier.short}" style="--bar:${height}%;--tier:${tier.color}"><b></b>${mine ? `<em class="daily-rank-marker" aria-hidden="true"></em>` : ""}<span>${tier.short}</span></i>`;
  }).join("");
}

function mountPercentileCard(stats) {
  const cardRoot = document.querySelector(".score-card");
  if (!cardRoot || run.mode !== "daily" || !stats) return null;
  cardRoot.querySelector(".daily-rank")?.remove();
  const bars = percentileBarsMarkup(stats);
  const card = document.createElement("aside");
  card.className = "daily-rank";
  card.id = "daily-rank";
  card.setAttribute("aria-live", "polite");
  card.innerHTML = `
    <p class="daily-rank-headline" id="daily-rank-headline">${escapeHtml(percentileHeadline(stats, 0))}</p>
    ${bars ? `<div class="daily-rank-bars" id="daily-rank-bars" role="img" aria-label="Today's score histogram">${bars}</div>` : ""}
  `;
  const hero = cardRoot.querySelector(".score-hero");
  if (hero) hero.after(card);
  else cardRoot.prepend(card);
  return card;
}

function animatePercentileCard(card, stats) {
  if (!card || !stats) return;
  cancelAnimationFrame(percentileAnim);
  const kicker = card.querySelector("#daily-rank-headline");
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const target = betterThanPercent(stats);
  card.classList.add("ready");
  if (reduce) {
    if (kicker) kicker.textContent = percentileHeadline(stats, target);
    return;
  }
  const duration = 900;
  const started = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - started) / duration);
    const shown = Math.round(target * (1 - (1 - t) ** 3));
    if (kicker) kicker.textContent = percentileHeadline(stats, shown);
    if (t < 1) percentileAnim = requestAnimationFrame(step);
    else if (kicker) kicker.textContent = percentileHeadline(stats, target);
  };
  percentileAnim = requestAnimationFrame(step);
}

async function revealDailyPercentile() {
  if (run.mode !== "daily" || qa) return;
  const token = (percentileToken += 1);
  let stats = null;
  try {
    stats = await loadDailyStats(run.date, run.elevation);
  } catch {
    stats = null;
  }
  if (token !== percentileToken || run.mode !== "daily" || run.phase !== "results") return;
  dailyStats = stats;
  if (!stats) {
    document.getElementById("daily-rank")?.remove();
    return;
  }
  const card = mountPercentileCard(stats);
  requestAnimationFrame(() => animatePercentileCard(card, stats));
}

function renderResults() {
  setPhase("results");
  hideFtue(false);
  stopPreview();
  if (run.mode === "daily") {
    recordDailyCompletion({ mode: "daily", todayNY: run.date });
    recordSnowlineDailyCompletion({ date: run.date, elevation: run.elevation });
  }
  const rank = rankForElevation(run.elevation);
  const streak = readStreak();
  const rows = run.rounds
    .map((round, i) => {
      const song = songById(run.songs[i]);
      return `<div class="result-row"><span>${i + 1}. ${escapeHtml(song?.title || "Song")}</span><b>${round.points}</b></div>`;
    })
    .join("");
  els.stageBody.innerHTML = `
    <div class="score-card">
      <div class="score-hero">
        <div class="skier-wrap">${skierSvg(5)}</div>
        <strong>${run.elevation}/500</strong>
        <p>${escapeHtml(rank.name)}</p>
      </div>
      ${challengeVerdictHtml()}
      ${rows}
      <p class="streak">${streakLine(streak)}</p>
      <p class="countdown" id="countdown">${nextLineLabel()}</p>
      <button class="primary-btn" id="share-btn" type="button">SHARE RUN</button>
      <button class="ghost-btn" id="card-btn" type="button">SAVE 9:16 CARD</button>
      ${run.mode === "practice" ? '<button class="ghost-btn" id="again-btn" type="button">PRACTICE AGAIN</button>' : ""}
      ${studioFooterHtml(run.date)}
    </div>
  `;
  document.getElementById("share-btn").addEventListener("click", shareRun);
  document.getElementById("card-btn").addEventListener("click", saveShareCard);
  document.getElementById("again-btn")?.addEventListener("click", startPractice);
  startCountdown();
  persist();
  revealDailyPercentile();
}

function startCountdown() {
  clearInterval(countdownTimer);
  countdownTimer = 0;
  if (document.hidden || document.visibilityState === "hidden") return;
  const tick = () => {
    const node = document.getElementById("countdown");
    if (node) node.textContent = `NEXT LINE IN ${formatCountdown(msUntilNextNyMidnight())}`;
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

async function shareRun() {
  sfxClick();
  const text = buildShareText({
    number: puzzleNumber(run.date),
    elevation: run.elevation,
    rounds: run.rounds,
    topPercent: shareTopPercent(dailyStats),
    totalPlayers: dailyStats?.totalPlayers,
  });
  try {
    await navigator.clipboard.writeText(text);
    showToast("Copied share text");
  } catch {
    showToast(text.split("\n")[0]);
  }
}

async function saveShareCard() {
  sfxClick();
  try {
    await document.fonts.ready;
  } catch {
    // Continue with fallback fonts.
  }
  renderShareCard(els.shareCanvas, {
    elevation: run.elevation,
    rounds: run.rounds,
    rankName: rankForElevation(run.elevation).name,
    topPercent: shareTopPercent(dailyStats),
    totalPlayers: dailyStats?.totalPlayers,
  });
  const blob = await canvasToBlob(els.shareCanvas);
  if (!blob) return;
  const file = new File([blob], SHARE_CARD_FILENAME, { type: "image/png" });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "SNOWLINE" });
      return;
    } catch {
      // Fall through to download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = SHARE_CARD_FILENAME;
  a.click();
  URL.revokeObjectURL(url);
}

function startDaily() {
  today = todayKey();
  const saved = loadDailyRun();
  run = saved || createRun({ mode: "daily", date: today });
  document.body.dataset.phase = run.phase;
  if (run.phase === "launch") renderLaunch();
  else if (run.phase === "play") renderPlay();
  else if (run.phase === "reveal") renderReveal();
  else renderResults();
}

function startPractice() {
  stopPreview();
  run = startRun(createRun({ mode: "practice", date: todayKey(), seed: Date.now() }));
  renderPlay();
}

function maybeStartFtue() {
  if (run.mode !== "daily" || run.roundIndex !== 0 || run.phase !== "play") return;
  if (!qa && localStorage.getItem(FTUE_KEY) === "1") return;
  if (params.get("shot") && params.get("shot") !== "ftue") return;
  ftueIndex = 0;
  showFtue();
}

function showFtue() {
  const step = FTUE_STEPS[ftueIndex];
  els.ftue.classList.remove("hidden");
  document.body.classList.add("ftue-open");
  els.ftueStep.textContent = `Step ${ftueIndex + 1} of 3`;
  els.ftueTitle.textContent = step.title;
  els.ftueCopy.textContent = step.copy;
  els.ftueNext.textContent = ftueIndex === 2 ? "Ski" : "Next";
  placeFtue();
}

function placeFtue() {
  const step = FTUE_STEPS[ftueIndex];
  const target = document.querySelector(step.target);
  if (!target) return;
  const rect = target.getBoundingClientRect();
  els.ftueRing.style.left = `${rect.left - 4}px`;
  els.ftueRing.style.top = `${rect.top - 4}px`;
  els.ftueRing.style.width = `${rect.width + 8}px`;
  els.ftueRing.style.height = `${rect.height + 8}px`;
}

function hideFtue(markDone) {
  els.ftue.classList.add("hidden");
  document.body.classList.remove("ftue-open");
  if (markDone) {
    try {
      localStorage.setItem(FTUE_KEY, "1");
    } catch {
      // Ignore.
    }
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function startSnow() {
  paintSnow(els.snow, 42, () => ({ width: window.innerWidth, height: window.innerHeight }));
  paintSnow(els.launchSnow, 18, () => {
    const box = els.launchSnow?.getBoundingClientRect();
    return { width: Math.max(1, Math.round(box?.width || 320)), height: Math.max(1, Math.round(box?.height || 180)) };
  });
}

const snowLoops = [];

function paintSnow(canvas, count, sizeFn) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const flakes = Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    s: Math.random() * 2 + 1,
    v: Math.random() * 0.4 + 0.2,
  }));
  const loop = { raf: 0 };
  function resize() {
    const size = sizeFn();
    canvas.width = size.width;
    canvas.height = size.height;
  }
  function tick() {
    if (document.hidden || document.visibilityState === "hidden") {
      loop.raf = 0;
      return;
    }
    if (canvas === els.launchSnow && els.launchpad?.classList.contains("hidden")) {
      loop.raf = 0;
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f7fcff";
    flakes.forEach((flake) => {
      flake.y += flake.v / 80;
      flake.x += 0.0008;
      if (flake.y > 1) flake.y = 0;
      if (flake.x > 1) flake.x = 0;
      ctx.fillRect(Math.round(flake.x * canvas.width), Math.round(flake.y * canvas.height), flake.s, flake.s);
    });
    loop.raf = requestAnimationFrame(tick);
  }
  loop.start = () => {
    if (loop.raf || document.hidden || document.visibilityState === "hidden") return;
    loop.raf = requestAnimationFrame(tick);
  };
  loop.stop = () => {
    if (loop.raf) cancelAnimationFrame(loop.raf);
    loop.raf = 0;
  };
  snowLoops.push(loop);
  resize();
  window.addEventListener("resize", resize);
  loop.start();
}

function pauseSnow() {
  snowLoops.forEach((loop) => loop.stop());
}

function resumeSnow() {
  snowLoops.forEach((loop) => loop.start());
}

async function applyShot() {
  const shot = params.get("shot");
  if (!shot) return;
  try {
    await document.fonts.ready;
  } catch {
    // Fonts can fail offline; canvas still renders.
  }
  try {
    localStorage.removeItem(FTUE_KEY);
  } catch {
    // Ignore.
  }
  if (shot === "launch") {
    run = createRun({ mode: "daily", date: todayKey() });
    renderLaunch();
    return;
  }
  run = startRun(createRun({ mode: "daily", date: todayKey() }));
  if (shot === "play" || shot === "ftue") {
    renderPlay();
    if (shot === "ftue") showFtue();
    else hideFtue(false);
    return;
  }
  if (shot === "reveal") {
    const song = currentSong(run);
    prefetchPreview(song).finally(() => {
      run = submitGuess(run, song.title, SONG_BANK).run;
      renderReveal();
    });
    return;
  }
  if (shot === "results" || shot === "share") {
    run.rounds = run.songs.map((_, i) => ({
      ledge: i === 4 ? 4 : i,
      points: [100, 80, 80, 80, 80][i],
      solved: true,
      skipped: false,
      guesses: [],
    }));
    run.elevation = 420;
    run.phase = "results";
    renderResults();
    if (shot === "share") {
      renderShareCard(els.shareCanvas, {
        elevation: run.elevation,
        rounds: run.rounds,
        rankName: rankForElevation(run.elevation).name,
        topPercent: shareTopPercent(dailyStats),
        totalPlayers: dailyStats?.totalPlayers,
      });
      els.shareCanvas.classList.remove("hidden");
      els.shareCanvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;object-fit:contain;z-index:80;background:#12243f";
    }
  }
}

function bindChrome() {
  els.dropIn.addEventListener("click", () => {
    unlockAudio();
    sfxClick();
    run = startRun(run);
    persist();
    renderPlay();
  });
  els.practice.addEventListener("click", () => {
    unlockAudio();
    sfxClick();
    startPractice();
  });
  els.mute.addEventListener("click", () => {
    unlockAudio();
    toggleMute();
    syncMuteUi();
    sfxClick();
    if (isMuted()) stopPreview();
  });
  els.info.addEventListener("click", () => {
    sfxClick();
    els.help.classList.remove("hidden");
  });
  els.helpClose.addEventListener("click", () => els.help.classList.add("hidden"));
  els.help.addEventListener("click", (event) => {
    if (event.target === els.help) els.help.classList.add("hidden");
  });
  els.home.addEventListener("click", () => {
    sfxClick();
    stopPreview();
    startDaily();
  });
  els.ftueNext.addEventListener("click", () => {
    if (ftueIndex >= 2) hideFtue(true);
    else {
      ftueIndex += 1;
      showFtue();
    }
  });
  els.ftueSkip.addEventListener("click", () => hideFtue(true));
  document.addEventListener("pointerdown", () => unlockAudio(), { once: true });
  window.addEventListener("resize", updateViewport);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", updateViewport);
    window.visualViewport.addEventListener("scroll", updateViewport);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || document.visibilityState === "hidden") pauseBackgroundWork();
    else resumeBackgroundWork();
  });
  window.addEventListener("pagehide", pauseBackgroundWork);
  window.addEventListener("pageshow", resumeBackgroundWork);
}

function pauseBackgroundWork() {
  document.body.classList.add("page-hidden");
  pauseSnow();
  clearInterval(waveTimer);
  waveTimer = 0;
  clearInterval(countdownTimer);
  countdownTimer = 0;
  if (percentileAnim) {
    cancelAnimationFrame(percentileAnim);
    percentileAnim = 0;
  }
  if (previewPlaying) {
    pausePreparedPreview(activePreview);
    previewPlaying = false;
    syncPlayButton();
  }
}

function resumeBackgroundWork() {
  document.body.classList.remove("page-hidden");
  resumeSnow();
  if (run.phase === "reveal") startWaveform();
  if (run.phase === "results") startCountdown();
}

window.Snowline = {
  getRun: () => run,
  setRun: (next) => {
    run = next;
  },
  renderPlay,
  renderReveal,
  renderResults,
  renderLaunch,
  startPractice,
  prefetchPreview,
  playPreparedPreview,
};

syncMuteUi();
setMuted(isMuted());
updateViewport();
if (els.launchDiorama) els.launchDiorama.innerHTML = alpineDioramaSvg();
startSnow();
bindChrome();
if (params.get("shot")) applyShot();
else startDaily();
