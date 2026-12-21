import { QUESTIONS } from "./questions.js";
import { resolveAnswer, timeoutAnswer } from "./grade.js";
import {
  CHIPS,
  RAMPS,
  approachingPlanet,
  buildBoard,
  formatDisplayDate,
  nyToday,
  planetReached,
  practiceSeed,
  puzzleNumber,
  remainingAfter,
} from "./board.js";
import { radarMarkup, signalDot } from "./icons.js";
import { launchpadSceneMarkup, launchRocketMarkup, liftoffFxMarkup } from "./launchpad.js";
import { applyFlightProgress, solarSystemMarkup } from "./planets.js";
import {
  chipSlam,
  hardwareClick,
  initAudio,
  isMuted,
  playFailure,
  playSuccess,
  reelLock,
  reelTick,
  rocketLiftoff,
  rocketThruster,
  setMuted,
  soundOnChime,
  thrusterDuration,
  timerTick,
  unlockAudio,
} from "./audio.js";
import {
  hapticChip,
  hapticLiftoff,
  hapticLock,
  hapticMiss,
  hapticTick,
  hapticWin,
  initHaptics,
} from "./haptics.js";

const STORAGE_KEY = "make-it-to-pluto-v1";
const PLAYER_KEY = "make-it-to-pluto-player";
const QUESTION_MS = Math.max(250, Number(globalThis.PLUTONIUM_QUESTION_MS) || 20000);
const SPIN_MS = 2000;

const els = {
  dayLabel: document.getElementById("day-label"),
  counts: document.getElementById("counts"),
  solarSvg: document.getElementById("solar-svg"),
  reelWindow: document.getElementById("reel-window"),
  reelStrip: document.getElementById("reel-strip"),
  roundLabel: document.getElementById("round-label"),
  scoreLabel: document.getElementById("score-label"),
  planetLabel: document.getElementById("planet-label"),
  stage: document.getElementById("stage"),
  tray: document.getElementById("chip-tray"),
  muteBtn: document.getElementById("mute-btn"),
  practiceBtn: document.getElementById("practice-btn"),
  practiceSheet: document.getElementById("practice-sheet"),
  dayGrid: document.getElementById("day-grid"),
  closePractice: document.getElementById("close-practice"),
  confetti: document.getElementById("confetti"),
  milestone: document.getElementById("milestone"),
  homeLogo: document.getElementById("home-logo"),
  launchpad: document.getElementById("launchpad"),
  launchScene: document.getElementById("launch-scene"),
  launchDate: document.getElementById("launch-date"),
  launchRocketLayer: document.getElementById("launch-rocket-layer"),
  liftoffBtn: document.getElementById("liftoff-btn"),
  liftoffFx: document.getElementById("liftoff-fx"),
};

const state = {
  mode: "daily",
  date: nyToday(),
  board: null,
  roundIndex: 0,
  phase: "category",
  selectedChip: null,
  usedChips: [],
  score: 0,
  displayScore: 0,
  hits: 0,
  results: [],
  spunCount: 0,
  timerId: null,
  deadline: 0,
  spinning: false,
  lockedDifficulty: null,
  shipAnim: null,
  thrusting: false,
  lastTimerSecond: null,
  lastTickBucket: null,
  solarLitScore: null,
  liftoffTimer: null,
  rocketFollowRaf: 0,
  answerLocked: false,
  questionStartedAt: 0,
};

function playerId() {
  let id = localStorage.getItem(PLAYER_KEY);
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
    localStorage.setItem(PLAYER_KEY, id);
  }
  return id;
}

function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveStore(patch) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadStore(), ...patch }));
}

function persistDailyProgress() {
  if (state.mode !== "daily" || !state.board) return;
  if (state.phase === "launchpad") return;
  const existing = loadStore();
  if (!existing.dailyStarted && state.phase !== "liftoff") return;
  if (state.phase === "liftoff") {
    saveStore({ dailyDate: state.date, dailyStarted: true });
    return;
  }
  const round = state.board.rounds?.[state.roundIndex];
  saveStore({
    dailyDate: state.date,
    dailyStarted: true,
    dailyProgress: {
      date: state.date,
      roundIndex: state.roundIndex,
      phase: state.phase === "spinning" ? "question" : state.phase,
      selectedChip: state.selectedChip,
      usedChips: state.usedChips,
      score: state.score,
      displayScore: state.displayScore,
      hits: state.hits,
      results: state.results,
      spunCount: state.spunCount,
      lockedDifficulty: state.lockedDifficulty || round?.difficulty || null,
      questionId: round?.question?.id || round?.questionId || null,
      questionStartedAt: state.questionStartedAt || 0,
    },
  });
}

function currentRound() {
  return state.board.rounds[state.roundIndex];
}

function setPhase(phase) {
  state.phase = phase;
  document.body.dataset.phase = phase;
}

function remainingCounts() {
  return remainingAfter(state.board, state.spunCount);
}

function weekdayName(index) {
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][index];
}

function renderCounts() {
  const left = remainingCounts();
  els.counts.innerHTML = `
    <span>${signalDot("easy")} ${left.easy}</span>
    <span>${signalDot("medium")} ${left.medium}</span>
    <span>${signalDot("hard")} ${left.hard}</span>
  `;
}

function flightStatus() {
  if (state.score <= 0) return "Ready for lift off";
  if (state.score >= 361) return "Deep Space";
  const reached = planetReached(state.score);
  const next = approachingPlanet(state.score);
  if (state.score >= 360) return reached;
  return `Approaching ${next}`;
}

function ensureSolar(litScore = state.score) {
  const needsDeep = litScore >= 361 || state.displayScore >= 361;
  if (state.solarLitScore === null || needsDeep !== (state.solarLitScore >= 361) || !els.solarSvg.querySelector("#orbit-path")) {
    els.solarSvg.innerHTML = solarSystemMarkup(Math.max(litScore, state.displayScore));
    state.solarLitScore = Math.max(litScore, state.displayScore);
  }
  applyFlightProgress(els.solarSvg, state.displayScore, { thrusting: state.thrusting });
}

function renderScoreHud() {
  const shown = Math.max(0, Math.round(state.score));
  els.scoreLabel.textContent = shown > 360 ? String(shown) : `${shown} / 360`;
}

function renderHeader() {
  const ramp = state.board.ramp;
  const dayName = weekdayName(state.board.weekday ?? 0);
  els.dayLabel.textContent =
    state.mode === "practice"
      ? `Practice · ${dayName} ${ramp.label}`
      : `${formatDisplayDate(state.date)} · ${ramp.label}`;
  els.roundLabel.textContent = `RUN ${Math.min(state.roundIndex + 1, 8)}/8`;
  renderScoreHud();
  els.planetLabel.textContent = flightStatus();
  renderCounts();
  ensureSolar(state.score);
}

function animateShip(from, to, points = 10) {
  if (state.shipAnim) cancelAnimationFrame(state.shipAnim);
  const start = performance.now();
  const duration = Math.round(thrusterDuration(points) * 1000);
  state.thrusting = to > from;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    state.displayScore = from + (to - from) * eased;
    applyFlightProgress(els.solarSvg, state.displayScore, { thrusting: state.thrusting && t < 1 });
    if (t < 1) state.shipAnim = requestAnimationFrame(step);
    else {
      state.displayScore = to;
      state.thrusting = false;
      state.solarLitScore = null;
      ensureSolar(state.score);
      renderScoreHud();
    }
  };
  state.shipAnim = requestAnimationFrame(step);
}

function showMilestone(text) {
  els.milestone.textContent = text;
  els.milestone.classList.remove("hidden");
  setTimeout(() => els.milestone.classList.add("hidden"), 1400);
}

function setReelLocked(locked) {
  els.reelWindow.classList.toggle("locked", locked);
}

function buildReelIdle() {
  state.lockedDifficulty = null;
  setReelLocked(true);
  els.reelStrip.style.transition = "none";
  els.reelStrip.style.transform = "translateY(0px)";
  els.reelStrip.innerHTML = `<div class="reel-symbol idle">${radarMarkup(null)}</div>`;
}

function lockReel(target) {
  state.lockedDifficulty = target;
  setReelLocked(true);
  els.reelStrip.style.transition = "none";
  els.reelStrip.style.transform = "translateY(0px)";
  els.reelStrip.innerHTML = `<div class="reel-symbol ${target}">${radarMarkup(target)}</div>`;
}

function renderTray(enabled) {
  els.tray.innerHTML = "";
  for (const value of CHIPS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fuel";
    btn.dataset.value = String(value);
    const result = state.results.find((row) => row.wager === value);
    btn.textContent = String(value);
    const used = state.usedChips.includes(value);
    btn.disabled = !enabled || used || state.spinning;
    if (used) btn.classList.add("used");
    if (result?.correct) btn.classList.add("won");
    if (result && !result.correct) btn.classList.add("lost");
    if (state.selectedChip === value && !used) btn.classList.add("selected");
    btn.addEventListener("click", () => placeBet(value));
    els.tray.appendChild(btn);
  }
}

function setKeyboardMode(on) {
  document.body.classList.toggle("keyboard-up", on);
}

function updateViewport() {
  const vv = window.visualViewport;
  const height = vv ? vv.height : window.innerHeight;
  const offset = vv ? vv.offsetTop : 0;
  document.documentElement.style.setProperty("--vvh", `${Math.round(height)}px`);
  document.documentElement.style.setProperty("--vv-top", `${Math.round(offset)}px`);
  const keyboardOpen = Boolean(vv && window.innerHeight - vv.height > 120);
  setKeyboardMode(keyboardOpen && state.phase === "question");
  if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
  placeLaunchRocket();
}

async function swapStage(html) {
  els.stage.classList.add("switching");
  await wait(120);
  els.stage.innerHTML = html;
  els.stage.classList.remove("switching");
}

function renderCategory() {
  const round = currentRound();
  setPhase("category");
  els.stage.classList.remove("switching");
  els.stage.innerHTML = `
    <p class="eyebrow">SECTOR ${state.roundIndex + 1}</p>
    <h1 class="sector-title">${round.category}</h1>
  `;
  renderTray(true);
  renderHeader();
}

function placeBet(value) {
  if (state.phase !== "category") return;
  if (state.usedChips.includes(value) || state.spinning) return;
  unlockAudio();
  chipSlam();
  hapticChip();
  state.selectedChip = value;
  persistDailyProgress();
  renderTray(false);
  spinReel();
}

function symbolHeight() {
  const symbol = document.querySelector(".reel-symbol");
  if (symbol) return symbol.getBoundingClientRect().height;
  return els.reelWindow?.clientHeight || 68;
}

function fillReelStrip() {
  const symbols = ["easy", "medium", "hard"];
  const cells = [];
  for (let i = 0; i < 28; i += 1) {
    const key = symbols[i % 3];
    cells.push(`<div class="reel-symbol ${key}">${radarMarkup(key)}</div>`);
  }
  els.reelStrip.innerHTML = cells.join("");
}

async function spinReel() {
  if (!state.selectedChip || state.spinning) return;
  state.spinning = true;
  setPhase("spinning");
  state.lockedDifficulty = currentRound().difficulty;
  persistDailyProgress();
  setReelLocked(false);
  renderTray(false);
  const round = currentRound();
  await swapStage(`
    <p class="eyebrow">SECTOR ${state.roundIndex + 1}</p>
    <h1 class="sector-title">${round.category}</h1>
  `);

  const target = round.difficulty;
  fillReelStrip();
  const h = symbolHeight();
  const order = { easy: 0, medium: 1, hard: 2 };
  const end = (18 + order[target]) * h;
  const duration = SPIN_MS;
  const startTime = performance.now();
  let lastStep = -1;

  await new Promise((resolve) => {
    function frame(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - t) ** 3;
      const y = end * eased;
      els.reelStrip.style.transform = `translateY(${-y}px)`;
      const step = Math.floor(y / h);
      if (step !== lastStep) {
        reelTick();
        hapticTick();
        lastStep = step;
      }
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });

  lockReel(target);
  reelLock();
  hapticLock();

  state.spinning = false;
  state.spunCount += 1;
  renderHeader();
  startQuestion();
}

async function startQuestion(remainingMs = QUESTION_MS) {
  unlockAudio();
  const round = currentRound();
  state.lockedDifficulty = round.difficulty;
  await swapStage(`
    <div class="meta-row">
      ${signalDot(round.difficulty, 8)}
      <span class="eyebrow" style="margin:0">${round.category.toUpperCase()}</span>
      <div class="timer" id="timer">${Math.max(1, Math.ceil(remainingMs / 1000))}s</div>
    </div>
    <div class="timer-bar" id="timer-bar"><i style="width:${Math.max(0, Math.min(100, (remainingMs / QUESTION_MS) * 100))}%"></i></div>
    <p class="prompt">${escapeHtml(round.question.prompt)}</p>
    <form id="answer-form">
      <input class="answer-input" id="answer-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Transmit answer" />
      <div class="action-row">
        <button class="skip-btn" id="skip-btn" type="button">Skip</button>
        <button class="primary-btn" type="submit">Submit</button>
      </div>
    </form>
  `);
  const input = document.getElementById("answer-input");
  document.getElementById("answer-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitAnswer(input.value, false);
  });
  document.getElementById("skip-btn").addEventListener("click", () => submitAnswer("", true));
  state.answerLocked = false;
  setPhase("question");
  try {
    input.focus({ preventScroll: true });
  } catch {
    input.focus();
  }
  startTimer(remainingMs);
  persistDailyProgress();
  updateViewport();
  renderTray(false);
}

function startTimer(remainingMs = QUESTION_MS) {
  stopTimer();
  const leftMs = Math.max(0, Number(remainingMs) || 0);
  state.deadline = performance.now() + leftMs;
  if (!state.questionStartedAt) state.questionStartedAt = Date.now() - (QUESTION_MS - leftMs);
  state.lastTimerSecond = null;
  state.lastTickBucket = null;
  const tick = () => {
    const left = Math.max(0, state.deadline - performance.now());
    const timer = document.getElementById("timer");
    const bar = document.querySelector("#timer-bar i");
    const barWrap = document.getElementById("timer-bar");
    if (!timer) return;
    if (left <= 0) {
      timer.textContent = "0s";
      const input = document.getElementById("answer-input");
      const typed = timeoutAnswer(input?.value);
      if (typed) submitAnswer(typed, false, true);
      else submitAnswer("", true, true);
      return;
    }
    const seconds = Math.max(1, Math.ceil(left / 1000));
    if (seconds !== state.lastTimerSecond) {
      timer.textContent = `${seconds}s`;
      state.lastTimerSecond = seconds;
    }
    if (bar) bar.style.width = `${(left / QUESTION_MS) * 100}%`;
    if (left < 8000) {
      timer.classList.add("urgent");
      barWrap?.classList.add("urgent");
      if (left < 5000 && Math.floor(left / 250) !== state.lastTickBucket) {
        state.lastTickBucket = Math.floor(left / 250);
        timerTick();
      }
    }
    state.timerId = requestAnimationFrame(tick);
  };
  state.timerId = requestAnimationFrame(tick);
}

function stopTimer() {
  if (state.timerId) cancelAnimationFrame(state.timerId);
  state.timerId = null;
}

function crossedPlanet(before, after) {
  const names = ["Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"];
  const scores = [50, 110, 180, 240, 300, 360];
  for (let i = scores.length - 1; i >= 0; i -= 1) {
    if (before < scores[i] && after >= scores[i]) {
      return scores[i] === 360 ? "PLUTO REACHED!" : `PASSED ${names[i].toUpperCase()}!`;
    }
  }
  if (before < 361 && after >= 361) return "DEEP SPACE!";
  return null;
}

function submitAnswer(raw, skipped, timedOut = false) {
  if (state.phase !== "question" || state.answerLocked) return;
  state.answerLocked = true;
  stopTimer();
  setKeyboardMode(false);
  const input = document.getElementById("answer-input");
  input?.blur();
  const round = currentRound();
  const graded = resolveAnswer({
    raw,
    skipped,
    timedOut,
    question: round.question,
    wager: state.selectedChip,
  });
  const before = state.score;
  state.score = Math.max(0, before + Math.max(0, graded.delta));
  if (graded.correct) state.hits += 1;
  state.usedChips.push(state.selectedChip);
  state.results.push({
    round: state.roundIndex + 1,
    category: round.category,
    difficulty: round.difficulty,
    wager: state.selectedChip,
    typed: graded.recorded,
    answer: round.question.answer,
    correct: graded.correct,
    fuzzy: graded.fuzzy,
    delta: graded.delta,
    funFact: round.question.funFact,
  });
  const milestone = crossedPlanet(before, state.score);
  renderScoreHud();
  if (state.score >= 361) {
    state.solarLitScore = null;
    ensureSolar(state.score);
  }
  if (graded.correct) animateShip(state.displayScore, Math.max(0, state.score), Math.max(10, graded.delta));
  else {
    state.displayScore = state.score;
    applyFlightProgress(els.solarSvg, state.displayScore, { thrusting: false });
  }
  persistDailyProgress();
  if (milestone) showMilestone(milestone);
  renderFeedback(milestone);
}

async function renderFeedback(milestone, { silent = false } = {}) {
  const result = state.results[state.results.length - 1];
  const big = result.correct && (result.difficulty === "hard" || result.wager >= 60);
  if (!silent) {
    if (result.correct) {
      playSuccess();
      rocketThruster(result.delta);
      hapticWin();
      if (big) burstConfetti();
    } else {
      playFailure();
      hapticMiss();
    }
  }
  const last = state.roundIndex >= 7;
  const headline = result.correct
    ? `+${result.delta}${milestone ? ` · ${milestone}` : ""}`
    : "Landed among the stars";
  await swapStage(`
    <div class="result-score ${result.correct ? "hit" : "miss"}">${headline}</div>
    ${result.fuzzy ? `<div class="badge">Close spelling accepted</div>` : ""}
    <p class="answer-line"><b>${escapeHtml(result.answer)}</b></p>
    <p class="fact"><b>Did You Know?</b> ${escapeHtml(result.funFact)}</p>
    <button class="primary-btn" id="next-btn" type="button">${last ? "FLIGHT LOG" : "NEXT SECTOR"}</button>
  `);
  setPhase("feedback");
  persistDailyProgress();
  document.getElementById("next-btn").addEventListener("click", nextRound);
  if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
  renderHeader();
  renderTray(false);
}

async function nextRound() {
  if (state.roundIndex >= 7) {
    finishGame();
    return;
  }
  state.roundIndex += 1;
  state.selectedChip = null;
  buildReelIdle();
  await swapStage("");
  renderCategory();
  persistDailyProgress();
}

async function finishGame() {
  setPhase("results");
  let stats = { players: 0, percentile: null, histogram: [] };

  if (state.mode === "daily" && !window.PLUTONIUM_STATIC) {
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: state.date,
          playerId: playerId(),
          score: state.score,
          hits: state.hits,
        }),
      });
      if (!res.ok) throw new Error("Run submit failed");
      stats = await res.json();
    } catch {
      try {
        const res = await fetch(`/api/stats?date=${state.date}&score=${state.score}`);
        if (!res.ok) throw new Error("Stats fetch failed");
        stats = await res.json();
      } catch {
        stats = { players: 1, percentile: 100, histogram: [] };
      }
    }
  } else if (state.mode === "daily") {
    stats = { players: 0, percentile: null, histogram: [] };
    saveStore({
      dailyDate: state.date,
      dailyStarted: true,
      dailyProgress: null,
      dailyResult: snapshotResult(stats),
    });
  }

  renderResults(stats);
}

function snapshotResult(stats) {
  return {
    score: state.score,
    hits: state.hits,
    results: state.results,
    stats,
    mode: state.mode,
    date: state.date,
    ramp: state.board.ramp,
    weekday: state.board.weekday,
  };
}

function topPercent(percentile) {
  if (percentile == null) return state.mode === "practice" ? "Practice" : "—";
  return `Top ${Math.max(1, Math.round(100 - percentile + 0.0001))}%`;
}

async function renderResults(stats) {
  const percentile =
    stats.percentile ?? (state.mode === "practice" || window.PLUTONIUM_STATIC ? null : 100);
  const hist = stats.histogram || [];
  const maxBar = Math.max(1, ...hist.map((b) => Math.max(b.count || 0, b.prior || 0)));
  const bars = hist
    .map((bucket) => {
      const priorH = Math.round(((bucket.prior || 0) / maxBar) * 100);
      const realH = Math.round(((bucket.count || 0) / maxBar) * 100);
      const you = state.score >= bucket.min && state.score <= bucket.max;
      return `<div class="bar ${you ? "you" : ""}" title="${bucket.label}" style="height:${Math.max(priorH, 4)}%"><div class="fill" style="height:${realH}%"></div></div>`;
    })
    .join("");

  const recap = state.results
    .map((row) => `
      <div class="recap-row">
        <b>${row.wager}</b>
        <span>${signalDot(row.difficulty, 7)} ${row.category}</span>
        <span>+${Math.max(0, row.delta)}</span>
      </div>
    `)
    .join("");

  const reached = planetReached(state.score);
  const badge = reached === "Deep Space" ? "DEEP SPACE" : reached === "Pluto" ? "PLUTO REACHED" : `REACHED ${reached.toUpperCase()}`;

  await swapStage(`
    <section class="flight-log">
      <p class="eyebrow">${state.mode === "practice" ? "PRACTICE LOG" : "FLIGHT LOG"}</p>
      <h2>${badge}</h2>
      <div class="metric-row">
        <div class="metric"><span>SCORE</span><b>${state.score}</b></div>
        <div class="metric"><span>LOCKS</span><b>${state.hits}/8</b></div>
        <div class="metric"><span>RANK</span><b>${topPercent(percentile)}</b></div>
      </div>
      ${bars ? `<p class="eyebrow">SCORE DISTRIBUTION</p><div class="hist">${bars}</div>` : ""}
      <div class="recap">${recap}</div>
      <button class="primary-btn" id="share-btn" type="button">Share Flight Log</button>
      <button class="text-btn" id="again-btn" type="button" style="display:block;margin:12px auto 0">Practice another flight</button>
    </section>
  `);
  setPhase("results");
  document.getElementById("share-btn").addEventListener("click", shareResult);
  document.getElementById("again-btn").addEventListener("click", () => {
    els.practiceSheet.classList.remove("hidden");
  });
  els.tray.innerHTML = "";
  renderHeader();
}

function shareText() {
  const reached = planetReached(state.score);
  const number = state.mode === "practice" ? "Practice" : `#${puzzleNumber(state.date)}`;
  const stats = loadStore().dailyResult?.stats;
  const percentile = stats?.percentile;
  const top = percentile == null ? "" : ` · Top ${Math.max(1, Math.round(100 - percentile))}%`;
  const scoreLabel = state.score > 360 ? String(state.score) : `${state.score}/360`;
  return [
    `🚀 Plutonium ${number} · Reached ${reached}! ${scoreLabel}${top}`,
    `${state.hits}/8 locks`,
    `${location.origin}${location.pathname}`.replace(/\/index\.html$/, "/"),
  ].join("\n");
}

async function shareResult() {
  const text = shareText();
  try {
    if (navigator.share) {
      await navigator.share({ title: "Plutonium", text });
      return;
    }
  } catch {
    // Fall through to clipboard.
  }
  try {
    await navigator.clipboard.writeText(text);
    document.getElementById("share-btn").textContent = "Copied";
  } catch {
    document.getElementById("share-btn").textContent = text;
  }
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function todayHasSavedRun(store = loadStore(), date = nyToday()) {
  if (store.dailyDate !== date) return false;
  if (store.dailyResult) return true;
  if (store.dailyStarted) return true;
  const progress = store.dailyProgress;
  if (progress?.date === date || progress?.started) return true;
  const results = progress?.results;
  return Array.isArray(results) && results.length > 0;
}

function markDailyStarted() {
  saveStore({ dailyDate: nyToday(), dailyStarted: true });
  persistDailyProgress();
}

function renderLaunchpadCopy() {
  const ramp = state.board?.ramp || RAMPS[0];
  els.launchDate.textContent = `${formatDisplayDate(state.date)} · ${ramp.label}`;
}

function stopRocketFollow() {
  if (state.rocketFollowRaf) {
    cancelAnimationFrame(state.rocketFollowRaf);
    state.rocketFollowRaf = 0;
  }
}

function placeLaunchRocket() {
  const slot = document.getElementById("launch-rocket-slot");
  const rocket = document.getElementById("launch-rocket");
  const layer = els.launchRocketLayer;
  if (!slot || !rocket || !layer || layer.classList.contains("hidden")) return;
  if (rocket.classList.contains("taking-off")) return;
  const slotBox = slot.getBoundingClientRect();
  const layerBox = layer.getBoundingClientRect();
  if (!slotBox.width || !layerBox.width) return;
  const plumeScale = 120 / 64;
  rocket.style.width = `${slotBox.width}px`;
  rocket.style.height = `${slotBox.height * plumeScale}px`;
  rocket.style.left = `${slotBox.left - layerBox.left}px`;
  rocket.style.top = `${slotBox.top - layerBox.top}px`;
  layer.style.setProperty("--rocket-left", `${slotBox.left - layerBox.left}px`);
  layer.style.setProperty("--rocket-top", `${slotBox.top - layerBox.top}px`);
  layer.style.setProperty("--rocket-w", `${slotBox.width}px`);
  layer.style.setProperty("--rocket-h", `${slotBox.height}px`);
}

function startRocketFollow() {
  stopRocketFollow();
  const tick = () => {
    placeLaunchRocket();
    state.rocketFollowRaf = requestAnimationFrame(tick);
  };
  tick();
}

function hideLaunchpad() {
  if (state.liftoffTimer) {
    clearTimeout(state.liftoffTimer);
    state.liftoffTimer = null;
  }
  stopRocketFollow();
  els.launchpad.classList.add("hidden");
  els.launchpad.classList.remove("lifting", "rumbling", "fading");
  els.launchRocketLayer.classList.add("hidden");
  els.launchRocketLayer.classList.remove("active", "fading");
  els.liftoffFx.classList.add("hidden");
  els.liftoffFx.classList.remove("active");
  els.liftoffFx.innerHTML = "";
  document.body.classList.remove("liftoff-active");
  const rocket = document.getElementById("launch-rocket");
  rocket?.classList.remove("ignited", "taking-off");
  els.liftoffBtn.disabled = false;
}

function showLaunchpad() {
  hideLaunchpad();
  if (!els.launchScene.innerHTML) {
    els.launchScene.innerHTML = launchpadSceneMarkup();
  }
  if (!els.launchRocketLayer.innerHTML) {
    els.launchRocketLayer.innerHTML = launchRocketMarkup();
  }
  renderLaunchpadCopy();
  els.launchpad.classList.remove("hidden");
  els.launchRocketLayer.classList.remove("hidden");
  setPhase("launchpad");
  requestAnimationFrame(() => {
    placeLaunchRocket();
    requestAnimationFrame(placeLaunchRocket);
  });
}

function finishLiftoff() {
  hideLaunchpad();
  setPhase("category");
  persistDailyProgress();
}

async function beginLiftoff() {
  if (state.phase === "liftoff" || els.launchpad.classList.contains("hidden")) return;
  unlockAudio();
  rocketLiftoff();
  hapticLiftoff();
  markDailyStarted();
  setPhase("liftoff");
  document.body.classList.add("liftoff-active");
  els.liftoffBtn.disabled = true;
  const rocket = document.getElementById("launch-rocket");
  rocket?.classList.add("ignited");
  els.launchRocketLayer.classList.add("active");
  placeLaunchRocket();

  if (prefersReducedMotion()) {
    els.launchpad.classList.add("fading");
    els.launchRocketLayer.classList.add("fading");
    await wait(160);
    finishLiftoff();
    return;
  }

  els.liftoffFx.innerHTML = liftoffFxMarkup();
  els.liftoffFx.classList.remove("hidden");
  els.liftoffFx.classList.add("active");
  els.launchpad.classList.add("rumbling");
  startRocketFollow();
  await wait(160);
  stopRocketFollow();
  placeLaunchRocket();
  els.launchpad.classList.remove("rumbling");
  els.launchpad.classList.add("lifting");
  rocket?.classList.add("taking-off");
  await wait(960);
  finishLiftoff();
}

function startDaily() {
  const store = loadStore();
  state.mode = "daily";
  state.date = nyToday();
  if (store.dailyDate === state.date && store.dailyResult) {
    hideLaunchpad();
    restoreFinished(store.dailyResult);
    return;
  }
  state.board = buildBoard({ date: state.date, bank: QUESTIONS });
  resetRun();
  buildReelIdle();
  renderCategory();
  if (store.dailyDate === state.date && store.dailyProgress) {
    hideLaunchpad();
    restoreDailyProgress(store.dailyProgress);
    return;
  }
  if (todayHasSavedRun(store, state.date)) hideLaunchpad();
  else showLaunchpad();
}

async function restoreDailyProgress(saved) {
  if (!saved || saved.date !== state.date) return;
  state.roundIndex = Math.max(0, Math.min(7, Number(saved.roundIndex) || 0));
  state.selectedChip = saved.selectedChip ?? null;
  state.usedChips = Array.isArray(saved.usedChips) ? saved.usedChips : [];
  state.score = Number(saved.score) || 0;
  state.displayScore = Number(saved.displayScore ?? saved.score) || 0;
  state.hits = Number(saved.hits) || 0;
  state.results = Array.isArray(saved.results) ? saved.results : [];
  state.spunCount = Number(saved.spunCount) || 0;
  state.lockedDifficulty = saved.lockedDifficulty || currentRound()?.difficulty || null;
  state.questionStartedAt = Number(saved.questionStartedAt) || 0;
  state.solarLitScore = null;
  ensureSolar(state.score);
  renderHeader();
  const phase = saved.phase || "category";
  if (phase === "feedback" && state.results.length) {
    if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
    await renderFeedback(null, { silent: true });
    return;
  }
  if (phase === "question" || phase === "spinning") {
    const elapsed = state.questionStartedAt ? Date.now() - state.questionStartedAt : 0;
    const remaining = Math.max(0, QUESTION_MS - elapsed);
    await startQuestion(remaining || 1);
    return;
  }
  renderCategory();
}

function startPractice(weekday) {
  state.mode = "practice";
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  state.board = buildBoard({
    date: state.date,
    bank: QUESTIONS,
    weekday,
    seedKey: practiceSeed(weekday, nonce),
  });
  resetRun();
  els.practiceSheet.classList.add("hidden");
  hideLaunchpad();
  buildReelIdle();
  renderCategory();
}

function restoreFinished(saved) {
  state.score = saved.score;
  state.displayScore = saved.score;
  state.hits = saved.hits;
  state.results = saved.results;
  state.board = {
    ramp: saved.ramp,
    weekday: saved.weekday,
    rounds: saved.results,
    difficulties: saved.results.map((r) => r.difficulty),
  };
  state.roundIndex = 7;
  state.spunCount = 8;
  state.solarLitScore = null;
  renderResults(saved.stats || {});
}

function resetRun() {
  if (state.shipAnim) cancelAnimationFrame(state.shipAnim);
  stopTimer();
  state.roundIndex = 0;
  setPhase("category");
  state.selectedChip = null;
  state.usedChips = [];
  state.score = 0;
  state.displayScore = 0;
  state.hits = 0;
  state.results = [];
  state.spunCount = 0;
  state.spinning = false;
  state.lockedDifficulty = null;
  state.thrusting = false;
  state.solarLitScore = null;
  state.shipAnim = null;
  state.answerLocked = false;
  state.questionStartedAt = 0;
}

function goHome() {
  els.practiceSheet.classList.add("hidden");
  els.milestone.classList.add("hidden");
  setKeyboardMode(false);
  hideLaunchpad();
  if (state.mode === "practice") {
    startDaily();
    return;
  }
  if (state.phase === "results") {
    renderHeader();
    return;
  }
  renderHeader();
}

function renderPracticeDays() {
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  els.dayGrid.innerHTML = names
    .map((name, idx) => `<button type="button" data-day="${idx}">${name}<br><small>${RAMPS[idx].label}</small></button>`)
    .join("");
  els.dayGrid.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => startPractice(Number(btn.dataset.day)));
  });
}

function burstConfetti() {
  const canvas = els.confetti;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const bits = Array.from({ length: 70 }, () => ({
    x: canvas.width / 2,
    y: canvas.height / 3,
    vx: (Math.random() - 0.5) * 9,
    vy: Math.random() * -7 - 2,
    color: ["#5ce1e6", "#52e396", "#ffd94a", "#ff6b9d", "#fff8e7", "#7c83fd"][Math.floor(Math.random() * 6)],
    size: 4 + Math.floor(Math.random() * 3) * 2,
    star: Math.random() > 0.55,
  }));
  let frames = 0;
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    bits.forEach((b) => {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.2;
      ctx.fillStyle = b.color;
      const s = b.size;
      const x = Math.round(b.x);
      const y = Math.round(b.y);
      if (b.star) {
        ctx.fillRect(x + s, y, s, s);
        ctx.fillRect(x, y + s, s * 3, s);
        ctx.fillRect(x + s, y + s * 2, s, s);
      } else {
        ctx.fillRect(x, y, s, s);
      }
    });
    frames += 1;
    if (frames < 64) requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  draw();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function syncMuteButton() {
  els.muteBtn.textContent = isMuted() ? "Muted" : "Sound";
  els.muteBtn.setAttribute("aria-pressed", isMuted() ? "true" : "false");
}

function bindChrome() {
  syncMuteButton();
  els.muteBtn.addEventListener("pointerdown", () => {
    unlockAudio();
  });
  els.muteBtn.addEventListener("click", () => {
    unlockAudio();
    const next = !isMuted();
    setMuted(next);
    if (!next) soundOnChime();
    syncMuteButton();
  });
  document.addEventListener("click", (event) => {
    const btn = event.target.closest("button");
    if (!btn || btn === els.muteBtn) return;
    if (btn.classList.contains("fuel") || btn.id === "liftoff-btn") return;
    hardwareClick();
  });
  els.liftoffBtn.addEventListener("pointerdown", () => {
    unlockAudio();
  });
  els.liftoffBtn.addEventListener("click", () => {
    beginLiftoff();
  });
  els.practiceBtn.addEventListener("click", () => {
    els.practiceSheet.classList.remove("hidden");
  });
  els.closePractice.addEventListener("click", () => {
    els.practiceSheet.classList.add("hidden");
    if (state.mode === "practice") startDaily();
  });
  els.homeLogo.addEventListener("click", goHome);
  window.addEventListener("resize", updateViewport);
  window.addEventListener("orientationchange", updateViewport);
  window.addEventListener("pagehide", persistDailyProgress);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persistDailyProgress();
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", updateViewport);
    window.visualViewport.addEventListener("scroll", updateViewport);
  }
  document.addEventListener("focusin", (event) => {
    if (event.target?.id === "answer-input") {
      updateViewport();
      window.scrollTo(0, 0);
    }
  });
  document.addEventListener("focusout", () => {
    setTimeout(updateViewport, 40);
    window.scrollTo(0, 0);
  });
}

initHaptics();
initAudio();
renderPracticeDays();
bindChrome();
updateViewport();
startDaily();
