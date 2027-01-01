import { SONG_BANK, songById } from "./songs.js?v=20270101i";
import { AUTOCOMPLETE_CATALOG } from "./catalog.js?v=20270101i";
import { autocompleteSongs } from "./matcher.js?v=20270101i";
import {
  CLUE_LABELS,
  CLUE_VALUES,
  FTUE_KEY,
  LEGACY_RUN_STORE_KEY,
  MAX_CLUE_STEP,
  RUN_STORE_KEY,
  canRevealClue,
  continueAfterReveal,
  createRun,
  crossedCheckpoint,
  currentRound,
  currentSong,
  formatLaunchDate,
  hydrateRun,
  nextClueLabel,
  nyToday,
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
} from "./game.js?v=20270101i";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextLineLabel,
  readStreak,
  recordDailyCompletion,
  streakLine,
} from "./streak.js?v=20270101i";
import { buildShareText, challengeBannerText, challengeVerdict, readChallengeScore } from "./share.js?v=20270101i";
import { SHARE_CARD_FILENAME, canvasToBlob, renderShareCard } from "./share-card.js?v=20270101i";
import {
  isMuted,
  setMuted,
  sfxCarve,
  sfxClick,
  sfxFanfare,
  sfxMilestone,
  sfxMiss,
  sfxSparkle,
  sfxWin,
  sfxWipeout,
  sfxWobble,
  toggleMute,
  unlockAudio,
} from "./audio.js?v=20270101i";
import { getCachedPreview, pausePreparedPreview, playPreparedPreview, prefetchPreview } from "./preview.js?v=20270101i";
import { alpineDioramaSvg, skierSvg } from "./sprites.js?v=20270101i";
import { recordSnowlineDailyCompletion, studioFooterHtml } from "./studio.js?v=20270101i";
import {
  SCORE_BUCKETS,
  betterThanPercent,
  groupBucketsByRank,
  loadDailyStats,
  percentileHeadline,
  playerBucketIndex,
  shareTopPercent,
} from "./api.js?v=20270101i";
import { applyWorldPalette, worldForDate } from "./terrain.js?v=20270101i";
import { carveDurationMs, createSlopeScene } from "./slope.js?v=20270101i";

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
  descent: document.getElementById("descent"),
  descentCanvas: document.getElementById("descent-canvas"),
  descentDelta: document.getElementById("descent-delta"),
  descentScore: document.getElementById("descent-score"),
  descentMilestone: document.getElementById("descent-milestone"),
  descentContinue: document.getElementById("descent-continue"),
};

const FTUE_STEPS = [
  { title: "Opening lyric", copy: "Each song starts at 100 with one opening line. Read it before you guess.", target: "#clue-now" },
  { title: "Spend a clue", copy: "Reveal the next clue in order: second lyric, then genre, then artist. The song drops 100 → 75 → 50 → 25.", target: "#reveal-btn" },
  { title: "Ski downhill", copy: "A correct guess scores the song's current value and carves that far down from the Summit. Glacier, Ridge, Tree Line, and Lodge come every 100. A perfect 500 finishes at the Base Lodge.", target: "#guess-input" },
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
let world = worldForDate(today);
const playSlope = createSlopeScene();
const descentSlope = createSlopeScene();
let descentContinueWait = null;

function todayKey() {
  return forcedDate || nyToday();
}

function paintWorld(date = run?.date || todayKey()) {
  world = worldForDate(date);
  applyWorldPalette(world);
  playSlope.setWorld(date);
  descentSlope.setWorld(date);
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

function pinToVisualViewport() {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

function updateViewport() {
  const vv = window.visualViewport;
  const height = vv ? vv.height : window.innerHeight;
  const offsetTop = vv ? vv.offsetTop : 0;
  const offsetLeft = vv ? vv.offsetLeft : 0;
  document.documentElement.style.setProperty("--vvh", `${Math.round(height)}px`);
  document.documentElement.style.setProperty("--vv-top", `${Math.round(offsetTop)}px`);
  document.documentElement.style.setProperty("--vv-height", `${Math.round(height)}px`);
  document.documentElement.style.setProperty("--vv-offset-top", `${Math.round(offsetTop)}px`);
  document.documentElement.style.setProperty("--vv-offset-left", `${Math.round(offsetLeft)}px`);
  const occluded = vv ? window.innerHeight - vv.height - vv.offsetTop : 0;
  const keyboard = Boolean(vv && (window.innerHeight - vv.height > 80 || occluded > 80 || vv.offsetTop > 40));
  document.body.classList.toggle("keyboard-up", keyboard && run.phase === "play");
  pinToVisualViewport();
  playSlope.resize();
  descentSlope.resize();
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
  paintWorld(run.date);
  els.launchDate.textContent = formatLaunchDate(run.date);
  syncChallengeBanner();
  if (els.launchDiorama) els.launchDiorama.innerHTML = alpineDioramaSvg();
  document.body.dataset.phase = "launch";
  persist();
  resumeSnow();
}

function valueMeterHtml(step) {
  return `<div class="value-meter" id="value-meter" aria-label="Song value ${pointsForStep(step)}">
    ${CLUE_VALUES.map((value, i) => `<b class="${i === step ? "now" : i < step ? "spent" : ""}">${value}</b>`).join("<i>→</i>")}
  </div>`;
}

function renderPlay() {
  stopPreview();
  hideDescent();
  setPhase("play");
  paintWorld(run.date);
  const song = currentSong(run);
  const round = currentRound(run);
  const clues = unlockedClues(song, round.clueStep);
  const clueHtml = clues
    .map((clue, i) => {
      const current = i === clues.length - 1;
      return `<div class="clue-card ${current ? "" : "old"}" ${current ? 'id="clue-now"' : ""}>
        <p class="clue-kicker">${clue.label}</p>
        <p class="clue-text">${escapeHtml(clue.text)}</p>
      </div>`;
    })
    .join("");
  const revealLabel = canRevealClue(run)
    ? `REVEAL ${nextClueLabel(round.clueStep).toUpperCase()} · ${pointsForStep(round.clueStep + 1)}`
    : "NO MORE CLUES";
  els.stageBody.innerHTML = `
    <div class="slope-stage" id="slope-stage">
      <canvas id="slope-canvas" class="slope-canvas" aria-hidden="true"></canvas>
    </div>
    ${valueMeterHtml(round.clueStep)}
    <div class="clue-stack" id="clue-stack">${clueHtml}</div>
    <div class="guess-wrap" id="guess-wrap">
      <input class="guess-input" id="guess-input" type="text" inputmode="search" autocomplete="off" placeholder="Guess the song" />
      <div class="song-list hidden" id="song-list"></div>
    </div>
    <div class="actions">
      <button class="primary-btn" id="guess-btn" type="button">SUBMIT</button>
      <button class="ghost-btn" id="reveal-btn" type="button" ${canRevealClue(run) ? "" : "disabled"}>${revealLabel}</button>
      <button class="ghost-btn skip" id="skip-btn" type="button">SKIP · WIPEOUT</button>
    </div>
  `;
  const canvas = document.getElementById("slope-canvas");
  playSlope.attach(canvas);
  playSlope.setIdle(run.elevation);
  bindPlay();
  persist();
  prefetchCurrentSong();
  maybeStartFtue();
  updateViewport();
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
  list.addEventListener("pointerdown", (event) => {
    event.preventDefault();
  });
  list.addEventListener("click", (event) => {
    const btn = event.target.closest(".song-option");
    if (!btn) return;
    selectedSongId = btn.dataset.id;
    const song = songById(selectedSongId) || AUTOCOMPLETE_CATALOG.find((entry) => entry.id === selectedSongId);
    input.value = song ? song.title : input.value;
    list.classList.add("hidden");
  });
  input.addEventListener("focus", () => {
    updateViewport();
    pinToVisualViewport();
  });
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
  document.getElementById("reveal-btn").addEventListener("click", onReveal);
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

function keepPlayfieldStable() {
  document.getElementById("guess-input")?.blur();
  document.getElementById("song-list")?.classList.add("hidden");
  document.body.classList.remove("keyboard-up");
  pinToVisualViewport();
}

function showDescent() {
  els.descent?.classList.remove("hidden");
  els.descent?.setAttribute("aria-hidden", "false");
  document.body.classList.add("descent-active");
  descentSlope.attach(els.descentCanvas);
  descentSlope.setWorld(run.date);
}

function hideDescent() {
  els.descent?.classList.add("hidden");
  els.descent?.classList.remove("waiting");
  els.descent?.setAttribute("aria-hidden", "true");
  document.body.classList.remove("descent-active");
  els.descentMilestone?.classList.add("hidden");
  els.descentContinue?.classList.add("hidden");
  descentSlope.stop();
}

function renderDescentHud(from, shown, gained) {
  if (els.descentDelta) els.descentDelta.textContent = `+${Math.max(0, Math.round(gained))}`;
  if (els.descentScore) els.descentScore.textContent = `${Math.round(from)} → ${Math.round(shown)}`;
}

function waitForDescentContinue() {
  return new Promise((resolve) => {
    const btn = els.descentContinue;
    if (!btn) {
      resolve();
      return;
    }
    btn.classList.remove("hidden");
    els.descent?.classList.add("waiting");
    const finish = () => {
      btn.classList.add("hidden");
      els.descent?.classList.remove("waiting");
      btn.removeEventListener("click", finish);
      descentContinueWait = null;
      resolve();
    };
    descentContinueWait = finish;
    btn.addEventListener("click", finish);
  });
}

async function playCorrectTransition(from, points) {
  keepPlayfieldStable();
  const to = from + points;
  const mark = crossedCheckpoint(from, to);
  showDescent();
  descentSlope.setIdle(from);
  renderDescentHud(from, from, 0);
  sfxCarve();
  const freezeAt =
    params.get("shot") === "carve" || params.get("shot") === "straight"
      ? params.get("shot") === "straight"
        ? 0.55
        : 0.28
      : params.get("shot") === "carveleft"
        ? 0.45
        : params.get("shot") === "milestone"
          ? 0.92
          : null;
  await descentSlope.playCarve({
    from,
    to,
    points,
    reduced: prefersReducedMotion(),
    duration: carveDurationMs(points, prefersReducedMotion()),
    freezeAt,
  });
  renderDescentHud(from, to, points);
  if (freezeAt != null) {
    if (params.get("shot") === "milestone" && els.descentMilestone) {
      els.descentMilestone.innerHTML = `<div class="milestone-banner" data-tier="1"><span>CHECKPOINT</span><strong>GLACIER</strong><i class="flag-whip" aria-hidden="true"></i></div>`;
      els.descentMilestone.classList.remove("hidden");
    }
    return;
  }
  if (mark) {
    if (els.descentMilestone) {
      const finish = mark.score >= 500;
      const tier = Math.max(1, Math.round(mark.score / 100));
      els.descentMilestone.innerHTML = `<div class="milestone-banner" data-tier="${tier}"><span>${finish ? "FINISH" : "CHECKPOINT"}</span><strong>${escapeHtml(finish ? "BASE LODGE" : mark.name.toUpperCase())}</strong><i class="flag-whip" aria-hidden="true"></i></div>`;
      els.descentMilestone.classList.remove("hidden");
    }
    descentSlope.whipFlag?.();
    sfxMilestone(mark.score);
    if (!qa) await waitForDescentContinue();
  } else if (!prefersReducedMotion()) {
    await new Promise((resolve) => setTimeout(resolve, 280));
  }
}

async function playWrongTransition() {
  keepPlayfieldStable();
  showDescent();
  descentSlope.setIdle(run.elevation);
  renderDescentHud(run.elevation, run.elevation, 0);
  sfxWobble();
  const freezeAt = params.get("shot") === "wobble" ? 0.35 : null;
  await descentSlope.playWobble({
    reduced: prefersReducedMotion(),
    freezeAt,
  });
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
  const before = run.elevation;
  const result = submitGuess(run, currentGuessText(), SONG_BANK);
  run = result.run;
  persist();
  if (result.reason === "empty") {
    showToast("Type a song title");
    return;
  }
  skiBusy = true;
  if (result.correct) {
    startRevealAudioSync();
    sfxWin();
    sfxSparkle();
    await playCorrectTransition(before, run.rounds[run.roundIndex].points);
    skiBusy = false;
    if (params.get("shot") === "carve" || params.get("shot") === "carveleft" || params.get("shot") === "straight" || params.get("shot") === "milestone") return;
    hideDescent();
    renderReveal();
    return;
  }
  sfxMiss();
  startRevealAudioSync();
  sfxWipeout();
  await playWrongTransition();
  skiBusy = false;
  if (params.get("shot") === "wobble") return;
  hideDescent();
  renderReveal();
}

function onReveal() {
  if (skiBusy || !canRevealClue(run)) return;
  sfxClick();
  run = revealNextClue(run);
  persist();
  renderPlay();
}

async function onSkip() {
  if (skiBusy) return;
  skiBusy = true;
  startRevealAudioSync();
  sfxWipeout();
  run = skipSong(run);
  persist();
  await playWrongTransition();
  skiBusy = false;
  hideDescent();
  renderReveal();
}

function waveformHtml() {
  return `<div class="waveform" id="waveform" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join("")}</div>`;
}

function renderReveal() {
  setPhase("reveal");
  hideFtue(false);
  hideDescent();
  playSlope.stop();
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
          <p>${escapeHtml(song.artist)} · ${song.year} · ${escapeHtml(song.genre)}</p>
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
  hideDescent();
  stopPreview();
  playSlope.stop();
  paintWorld(run.date);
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
      <div class="route-map" id="route-map">
        <canvas id="route-canvas" class="slope-canvas" aria-label="Mountain route"></canvas>
      </div>
      <div class="score-hero">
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
  const canvas = document.getElementById("route-canvas");
  playSlope.attach(canvas);
  playSlope.setMap(run.elevation);
  requestAnimationFrame(() => {
    playSlope.resize();
    playSlope.setMap(run.elevation);
  });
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
  paintWorld(run.date);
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
    localStorage.setItem(FTUE_KEY, "1");
  } catch {
    // Ignore.
  }
  hideFtue(false);
  if (shot === "launch") {
    run = createRun({ mode: "daily", date: todayKey() });
    renderLaunch();
    return;
  }
  run = startRun(createRun({ mode: "daily", date: todayKey() }));
  if (shot === "play" || shot === "ftue" || shot === "keyboard") {
    renderPlay();
    hideFtue(false);
    if (shot === "ftue") showFtue();
    return;
  }
  if (shot === "lyric2" || shot === "genre" || shot === "artist") {
    const steps = shot === "lyric2" ? 1 : shot === "genre" ? 2 : 3;
    for (let i = 0; i < steps; i += 1) run = revealNextClue(run);
    renderPlay();
    hideFtue(false);
    return;
  }
  if (shot === "run") {
    renderPlay();
    hideFtue(false);
    const song = currentSong(run);
    const before = run.elevation;
    run = submitGuess(run, song.title, SONG_BANK).run;
    await playCorrectTransition(before, run.rounds[0].points);
    hideDescent();
    renderReveal();
    return;
  }
  if (shot === "carve" || shot === "carveleft" || shot === "straight" || shot === "wobble" || shot === "milestone") {
    renderPlay();
    hideFtue(false);
    const song = currentSong(run);
    if (shot === "wobble") {
      run = submitGuess(run, "Definitely Not This Song", SONG_BANK).run;
      await playWrongTransition();
      return;
    }
    if (shot === "milestone") {
      run.elevation = 75;
    }
    const before = run.elevation;
    run = submitGuess(run, song.title, SONG_BANK).run;
    await playCorrectTransition(before, run.rounds[0].points);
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
      clueStep: i === 4 ? 3 : i % 4,
      points: [100, 75, 50, 25, 0][i],
      solved: i < 4,
      skipped: i === 4,
      guesses: [],
      revealed: { lyric2: i >= 1, genre: i >= 2, artist: i >= 3 },
    }));
    run.elevation = 250;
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
  window.addEventListener("orientationchange", () => setTimeout(updateViewport, 50));
  window.addEventListener("scroll", pinToVisualViewport, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", updateViewport);
    window.visualViewport.addEventListener("scroll", updateViewport);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || document.visibilityState === "hidden") pauseBackgroundWork();
    else resumeBackgroundWork();
  });
  window.addEventListener("pagehide", pauseBackgroundWork);
  window.addEventListener("pageshow", () => {
    resumeBackgroundWork();
    updateViewport();
  });
}

function pauseBackgroundWork() {
  document.body.classList.add("page-hidden");
  pauseSnow();
  playSlope.pause();
  descentSlope.pause();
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
  playSlope.resume();
  if (document.body.classList.contains("descent-active")) descentSlope.resume();
  if (run.phase === "reveal") startWaveform();
  if (run.phase === "results") startCountdown();
  updateViewport();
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
  updateViewport,
  playSlope,
  descentSlope,
};

syncMuteUi();
setMuted(isMuted());
paintWorld(today);
updateViewport();
if (els.launchDiorama) els.launchDiorama.innerHTML = alpineDioramaSvg();
startSnow();
bindChrome();
if (params.get("shot")) applyShot();
else startDaily();
