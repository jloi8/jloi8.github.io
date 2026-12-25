import { SONG_BANK, songById } from "./songs.js?v=20261225a";
import { autocompleteSongs } from "./matcher.js?v=20261225a";
import {
  CLUE_LABELS,
  FTUE_KEY,
  RUN_STORE_KEY,
  continueAfterReveal,
  createRun,
  currentRound,
  currentSong,
  dropLedge,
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
} from "./game.js?v=20261225a";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  nextDropLabel,
  readStreak,
  recordDailyCompletion,
  streakLine,
} from "./streak.js?v=20261225a";
import { buildShareText } from "./share.js?v=20261225a";
import { SHARE_CARD_FILENAME, canvasToBlob, renderShareCard } from "./share-card.js?v=20261225a";
import {
  isMuted,
  setMuted,
  sfxCarve,
  sfxClick,
  sfxFanfare,
  sfxMiss,
  sfxWin,
  sfxWipeout,
  toggleMute,
  unlockAudio,
} from "./audio.js?v=20261225a";
import { fetchPreview } from "./preview.js?v=20261225a";
import { skierSvg } from "./sprites.js?v=20261225a";

const params = new URLSearchParams(location.search);
const forcedDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") || "") ? params.get("date") : null;
const qa = params.get("qa") === "1" || Boolean(params.get("shot"));

const els = {
  body: document.body,
  stageBody: document.getElementById("stage-body"),
  status: document.getElementById("stage-status"),
  dayLabel: document.getElementById("day-label"),
  launchpad: document.getElementById("launchpad"),
  launchDate: document.getElementById("launch-date"),
  launchSkier: document.getElementById("launch-skier"),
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
  { title: "Summit lyric", copy: "Each song starts at 100m with one iconic line. Read it before you guess.", target: "#clue-now" },
  { title: "Guess or drop", copy: "Type or pick the song title. Drop a ledge to unlock the next clue for 20m.", target: "#guess-input" },
  { title: "Climb the glacier", copy: "Five songs make a 500m run. Earlier hits keep more elevation.", target: "#drop-btn" },
];

let today = forcedDate || nyToday();
let run = loadDailyRun() || createRun({ mode: "daily", date: today });
let previewAudio = null;
let previewPlaying = false;
let countdownTimer = 0;
let ftueIndex = 0;
let toastTimer = 0;
let selectedSongId = "";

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
  els.dayLabel.textContent = run.mode === "practice" ? "Practice run" : `Drop #${puzzleNumber(run.date)}`;
  els.launchpad.classList.toggle("hidden", phase !== "launch");
}

function renderLaunch() {
  setPhase("launch");
  els.launchDate.textContent = `${run.date} · Glacier Descent`;
  els.launchSkier.innerHTML = skierSvg(6);
  document.body.dataset.phase = "launch";
  persist();
}

function mountainHtml(ledge) {
  const top = 8 + ledge * 16;
  const ledges = [0, 1, 2, 3, 4]
    .map((i) => `<i class="ledge" style="top:${16 + i * 16}%"><b>${LEDGE_MARKS[i]}</b></i>`)
    .join("");
  return `<div class="mountain" id="mountain">
    <i class="mtn-peak left"></i><i class="mtn-peak right"></i>
    <i class="pine p1"></i><i class="pine p2"></i><i class="pine p3"></i>
    ${ledges}
    <div class="skier-wrap" id="skier" style="top:${top}%">${skierSvg(3)}</div>
  </div>`;
}

const LEDGE_MARKS = ["100", "80", "60", "40", "20"];

function renderPlay() {
  setPhase("play");
  const song = currentSong(run);
  const round = currentRound(run);
  const clues = unlockedClues(song, round.ledge);
  const clueHtml = clues
    .map((clue, i) => {
      const current = i === clues.length - 1;
      return `<div class="clue-card ${current ? "" : "old"}" ${current ? 'id="clue-now"' : ""}>
        <p class="clue-kicker">${clue.label} · ${pointsForLedge(i)}m</p>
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
      <button class="primary-btn" id="guess-btn" type="button">GUESS</button>
      <button class="ghost-btn" id="drop-btn" type="button">DROP LEDGE</button>
      <button class="ghost-btn skip" id="skip-btn" type="button">SKIP · WIPEOUT</button>
    </div>
  `;
  bindPlay();
  persist();
  maybeStartFtue();
}

function bindPlay() {
  const input = document.getElementById("guess-input");
  const list = document.getElementById("song-list");
  selectedSongId = "";
  input.addEventListener("input", () => {
    selectedSongId = "";
    const hits = autocompleteSongs(input.value, SONG_BANK, 7);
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
    const song = songById(selectedSongId);
    input.value = song ? song.title : input.value;
    list.classList.add("hidden");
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
    const song = songById(selectedSongId);
    if (song) return song.title;
  }
  return document.getElementById("guess-input")?.value || "";
}

async function onGuess() {
  await unlockAudio();
  sfxClick();
  const guess = currentGuessText();
  const result = submitGuess(run, guess, SONG_BANK);
  run = result.run;
  persist();
  if (result.correct) {
    sfxWin();
    renderReveal();
    return;
  }
  if (result.reason === "empty") {
    showToast("Type a song title");
    return;
  }
  sfxMiss();
  if (run.phase === "reveal") {
    sfxWipeout();
    renderReveal();
    return;
  }
  renderPlay();
  document.getElementById("guess-wrap")?.classList.add("shake");
  showToast("Not quite — dropped a ledge");
}

async function onDrop() {
  await unlockAudio();
  sfxCarve();
  run = dropLedge(run);
  persist();
  if (run.phase === "reveal") {
    sfxWipeout();
    renderReveal();
    return;
  }
  renderPlay();
}

async function onSkip() {
  await unlockAudio();
  sfxWipeout();
  run = skipSong(run);
  persist();
  renderReveal();
}

async function renderReveal() {
  setPhase("reveal");
  hideFtue(false);
  const song = currentSong(run);
  const round = currentRound(run);
  const hit = round.solved;
  els.stageBody.innerHTML = `
    <div class="reveal-card">
      <p class="clue-kicker ${hit ? "hit" : "miss"}">${hit ? `CLEAN LINE · +${round.points}m` : "WIPEOUT · 0m"}</p>
      <div class="cassette" id="cassette">
        <div class="art-fallback" id="art-fallback">${skierSvg(3)}</div>
        <div>
          <h3>${escapeHtml(song.title)}</h3>
          <p>${escapeHtml(song.artist)} · ${song.year}</p>
        </div>
        <button class="play-btn" id="play-btn" type="button" aria-label="Play preview">▶</button>
      </div>
      <p class="clue-text">“${escapeHtml(song.lyric1)}”</p>
      <button class="primary-btn" id="next-btn" type="button">${run.roundIndex >= 4 ? "SEE THE SUMMIT" : "NEXT SONG"}</button>
    </div>
  `;
  document.getElementById("next-btn").addEventListener("click", onNext);
  document.getElementById("play-btn").addEventListener("click", togglePreview);
  persist();
  const preview = await fetchPreview(song);
  if (run.phase !== "reveal") return;
  if (preview?.artwork) {
    const img = document.createElement("img");
    img.src = preview.artwork;
    img.alt = "";
    document.getElementById("art-fallback")?.replaceWith(img);
  }
  if (preview?.previewUrl) {
    previewAudio = new Audio(preview.previewUrl);
    previewAudio.preload = "auto";
    previewAudio.setAttribute("playsinline", "true");
    previewAudio.addEventListener("ended", () => {
      previewPlaying = false;
      const btn = document.getElementById("play-btn");
      if (btn) btn.textContent = "▶";
    });
    if (!isMuted()) {
      try {
        await previewAudio.play();
        previewPlaying = true;
        const btn = document.getElementById("play-btn");
        if (btn) btn.textContent = "❚❚";
      } catch {
        sfxFanfare();
      }
    }
  } else {
    sfxFanfare();
  }
}

async function togglePreview() {
  await unlockAudio();
  if (!previewAudio) {
    sfxFanfare();
    return;
  }
  if (previewPlaying) {
    previewAudio.pause();
    previewPlaying = false;
    document.getElementById("play-btn").textContent = "▶";
  } else {
    try {
      await previewAudio.play();
      previewPlaying = true;
      document.getElementById("play-btn").textContent = "❚❚";
    } catch {
      sfxFanfare();
    }
  }
}

function stopPreview() {
  if (previewAudio) {
    previewAudio.pause();
    previewAudio = null;
  }
  previewPlaying = false;
}

function onNext() {
  sfxClick();
  stopPreview();
  run = continueAfterReveal(run);
  persist();
  if (run.phase === "results") renderResults();
  else renderPlay();
}

function renderResults() {
  setPhase("results");
  hideFtue(false);
  if (run.mode === "daily") recordDailyCompletion({ mode: "daily", todayNY: run.date });
  const rank = rankForElevation(run.elevation);
  const streak = readStreak();
  const rows = run.rounds
    .map((round, i) => {
      const song = songById(run.songs[i]);
      return `<div class="result-row"><span>${i + 1}. ${escapeHtml(song?.title || "Song")}</span><b>${round.points}m</b></div>`;
    })
    .join("");
  els.stageBody.innerHTML = `
    <div class="score-card">
      <div class="score-hero">
        <div class="skier-wrap">${skierSvg(5)}</div>
        <strong>${run.elevation}/500m</strong>
        <p>${escapeHtml(rank.name)}</p>
      </div>
      ${rows}
      <p class="streak">${streakLine(streak)}</p>
      <p class="countdown" id="countdown">${nextDropLabel()}</p>
      <button class="primary-btn" id="share-btn" type="button">SHARE RUN</button>
      <button class="ghost-btn" id="card-btn" type="button">SAVE 9:16 CARD</button>
      ${run.mode === "practice" ? '<button class="ghost-btn" id="again-btn" type="button">PRACTICE AGAIN</button>' : ""}
    </div>
  `;
  document.getElementById("share-btn").addEventListener("click", shareRun);
  document.getElementById("card-btn").addEventListener("click", saveShareCard);
  document.getElementById("again-btn")?.addEventListener("click", startPractice);
  startCountdown();
  persist();
}

function startCountdown() {
  clearInterval(countdownTimer);
  const tick = () => {
    const node = document.getElementById("countdown");
    if (node) node.textContent = `NEXT DROP IN ${formatCountdown(msUntilNextNyMidnight())}`;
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
  renderShareCard(els.shareCanvas, {
    elevation: run.elevation,
    rounds: run.rounds,
    rankName: rankForElevation(run.elevation).name,
  });
  const blob = await canvasToBlob(els.shareCanvas);
  if (!blob) return;
  const file = new File([blob], SHARE_CARD_FILENAME, { type: "image/png" });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Lyric Drop" });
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
  const canvas = els.snow;
  const ctx = canvas.getContext("2d");
  const flakes = Array.from({ length: 42 }, () => ({
    x: Math.random(),
    y: Math.random(),
    s: Math.random() * 2 + 1,
    v: Math.random() * 0.4 + 0.2,
  }));
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f4fbff";
    flakes.forEach((flake) => {
      flake.y += flake.v / 80;
      flake.x += 0.0008;
      if (flake.y > 1) flake.y = 0;
      if (flake.x > 1) flake.x = 0;
      ctx.fillRect(Math.round(flake.x * canvas.width), Math.round(flake.y * canvas.height), flake.s, flake.s);
    });
    requestAnimationFrame(tick);
  }
  resize();
  window.addEventListener("resize", resize);
  tick();
}

function applyShot() {
  const shot = params.get("shot");
  if (!shot) return;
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
    run = submitGuess(run, song.title, SONG_BANK).run;
    renderReveal();
    return;
  }
  if (shot === "results" || shot === "share") {
    run.rounds = run.songs.map((_, i) => ({
      ledge: i === 4 ? 4 : i,
      points: [100, 80, 60, 40, 20][i],
      solved: true,
      skipped: false,
      guesses: [],
    }));
    run.elevation = 300;
    run.phase = "results";
    renderResults();
    if (shot === "share") {
      renderShareCard(els.shareCanvas, {
        elevation: run.elevation,
        rounds: run.rounds,
        rankName: rankForElevation(run.elevation).name,
      });
      els.shareCanvas.classList.remove("hidden");
      els.shareCanvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;object-fit:contain;z-index:80;background:#1b2a4a";
    }
  }
}

function bindChrome() {
  els.dropIn.addEventListener("click", async () => {
    await unlockAudio();
    sfxClick();
    run = startRun(run);
    persist();
    renderPlay();
  });
  els.practice.addEventListener("click", async () => {
    await unlockAudio();
    sfxClick();
    startPractice();
  });
  els.mute.addEventListener("click", async () => {
    await unlockAudio();
    toggleMute();
    syncMuteUi();
    sfxClick();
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
}

window.LyricDrop = {
  getRun: () => run,
  setRun: (next) => {
    run = next;
  },
  renderPlay,
  renderReveal,
  renderResults,
  renderLaunch,
  startPractice,
};

syncMuteUi();
setMuted(isMuted());
updateViewport();
startSnow();
bindChrome();
if (params.get("shot")) applyShot();
else startDaily();
