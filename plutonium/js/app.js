import { QUESTIONS } from "./questions.js";
import { matchAnswer } from "./matcher.js";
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
  scoreRound,
  wagerEfficiency,
} from "./board.js";
import { radarMarkup, signalDot, SIGNALS } from "./icons.js";
import { solarSystemMarkup } from "./planets.js";
import {
  chipSlam,
  isMuted,
  missThud,
  payoutChime,
  reelLock,
  reelTick,
  setMuted,
  timerTick,
  uiTap,
  unlockAudio,
} from "./audio.js";
import {
  hapticChip,
  hapticLock,
  hapticMiss,
  hapticTick,
  hapticWin,
  initHaptics,
} from "./haptics.js";

const STORAGE_KEY = "make-it-to-pluto-v1";
const PLAYER_KEY = "make-it-to-pluto-player";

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
  doubleDownLeft: true,
  doubleDownWager: 0,
  results: [],
  spunCount: 0,
  timerId: null,
  deadline: 0,
  spinning: false,
  lockedDifficulty: null,
  shipAnim: null,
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

function renderSolar(score = state.displayScore) {
  els.solarSvg.innerHTML = solarSystemMarkup(score, state.score);
}

function renderHeader() {
  const ramp = state.board.ramp;
  const dayName = weekdayName(state.board.weekday ?? 0);
  els.dayLabel.textContent =
    state.mode === "practice"
      ? `Practice · ${dayName} ${ramp.label}`
      : `${formatDisplayDate(state.date)} · ${ramp.label}`;
  els.roundLabel.textContent = `RUN ${Math.min(state.roundIndex + 1, 8)}/8`;
  els.scoreLabel.textContent = state.score > 360 ? String(state.score) : `${state.score} / 360`;
  const reached = planetReached(state.score);
  const next = approachingPlanet(state.score);
  els.planetLabel.textContent =
    state.score >= 360 ? reached : reached === "Earth" && state.score === 0 ? "Earth" : `Approaching ${next}`;
  renderCounts();
  renderSolar();
}

function animateShip(from, to) {
  if (state.shipAnim) cancelAnimationFrame(state.shipAnim);
  const start = performance.now();
  const duration = 700;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    state.displayScore = from + (to - from) * eased;
    renderSolar(state.displayScore);
    if (t < 1) state.shipAnim = requestAnimationFrame(step);
    else state.displayScore = to;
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
    btn.textContent = result ? `${value}${result.correct ? " ✓" : " ×"}` : String(value);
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
  document.documentElement.style.setProperty("--vvh", `${height}px`);
  const keyboardOpen = Boolean(vv && window.innerHeight - vv.height > 120);
  setKeyboardMode(keyboardOpen && state.phase === "question");
  if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
}

function renderCategory() {
  const round = currentRound();
  setPhase("category");
  els.stage.innerHTML = `
    <p class="eyebrow">SECTOR ${state.roundIndex + 1} · ${round.category.toUpperCase()}</p>
    <h1 class="sector-title">${round.category}</h1>
    <button class="thrust" id="spin-btn" type="button" disabled>SPIN RADAR</button>
  `;
  document.getElementById("spin-btn").addEventListener("click", spinReel);
  renderTray(true);
  renderHeader();
}

function placeBet(value) {
  if (state.phase !== "category" && state.phase !== "bet") return;
  if (state.usedChips.includes(value) || state.spinning) return;
  unlockAudio();
  chipSlam();
  hapticChip();
  state.selectedChip = value;
  setPhase("bet");
  renderTray(true);
  const spinBtn = document.getElementById("spin-btn");
  if (spinBtn) spinBtn.disabled = false;
}

function symbolHeight() {
  const symbol = document.querySelector(".reel-symbol");
  if (symbol) return symbol.getBoundingClientRect().height;
  return els.reelWindow?.clientHeight || 68;
}

function fillReelStrip() {
  const symbols = ["easy", "medium", "hard"];
  const cells = [];
  for (let i = 0; i < 24; i += 1) {
    const key = symbols[i % 3];
    cells.push(`<div class="reel-symbol ${key}">${radarMarkup(key)}</div>`);
  }
  els.reelStrip.innerHTML = cells.join("");
}

async function spinReel() {
  if (state.phase !== "bet" || !state.selectedChip || state.spinning) return;
  state.spinning = true;
  setPhase("spinning");
  state.lockedDifficulty = null;
  setReelLocked(false);
  renderTray(false);
  const spinBtn = document.getElementById("spin-btn");
  if (spinBtn) spinBtn.disabled = true;

  const target = currentRound().difficulty;
  fillReelStrip();
  const h = symbolHeight();
  const order = { easy: 0, medium: 1, hard: 2 };
  const end = (18 + order[target]) * h;
  const duration = 2800;
  const startTime = performance.now();
  let lastTickAt = 0;

  await new Promise((resolve) => {
    function frame(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - t) ** 3;
      els.reelStrip.style.transform = `translateY(${-(end * eased)}px)`;
      const interval = 50 + t * 180;
      if (now - lastTickAt > interval) {
        reelTick(1 - t);
        hapticTick();
        lastTickAt = now;
      }
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });

  els.reelStrip.style.transform = `translateY(${-(end + h * 0.28)}px)`;
  await wait(140);
  lockReel(target);
  reelLock();
  hapticLock();

  state.spinning = false;
  state.spunCount += 1;
  renderHeader();
  renderDecision();
}

function renderDecision() {
  setPhase("choice");
  const warp = state.doubleDownLeft
    ? `<button class="warp-btn" id="warp-btn" type="button">⚡ WARP 2×<small>2× hit · −½ miss</small></button>`
    : `<button class="warp-btn" type="button" disabled>WARP USED</button>`;
  els.stage.innerHTML = `
    <div class="decision">
      <button class="launch-btn" id="launch-btn" type="button">LAUNCH</button>
      ${warp}
    </div>
  `;
  document.getElementById("launch-btn").addEventListener("click", () => startQuestion(false));
  const warpBtn = document.getElementById("warp-btn");
  if (warpBtn) warpBtn.addEventListener("click", () => startQuestion(true));
  renderTray(false);
}

function startQuestion(useWarp) {
  unlockAudio();
  uiTap();
  if (useWarp) {
    if (!state.doubleDownLeft) return;
    state.doubleDownLeft = false;
    state.doubleDownWager = state.selectedChip;
    state.usingDouble = true;
  } else {
    state.usingDouble = false;
  }
  setPhase("question");
  const round = currentRound();
  els.stage.innerHTML = `
    <div class="meta-row">
      ${signalDot(round.difficulty, 8)}
      <span class="eyebrow" style="margin:0">${round.category.toUpperCase()}${state.usingDouble ? " · WARP 2×" : ""}</span>
      <div class="timer" id="timer">30.0s</div>
    </div>
    <div class="timer-bar" id="timer-bar"><i></i></div>
    <p class="prompt">${escapeHtml(round.question.prompt)}</p>
    <form id="answer-form">
      <input class="answer-input" id="answer-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Transmit answer" />
      <div class="action-row">
        <button class="skip-btn" id="skip-btn" type="button">Skip</button>
        <button class="primary-btn" type="submit">Submit</button>
      </div>
    </form>
  `;
  const input = document.getElementById("answer-input");
  document.getElementById("answer-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitAnswer(input.value, false);
  });
  document.getElementById("skip-btn").addEventListener("click", () => submitAnswer("", true));
  input.focus();
  startTimer();
  updateViewport();
  renderTray(false);
}

function startTimer() {
  stopTimer();
  state.deadline = performance.now() + 30000;
  const tick = () => {
    const left = Math.max(0, state.deadline - performance.now());
    const timer = document.getElementById("timer");
    const bar = document.querySelector("#timer-bar i");
    const barWrap = document.getElementById("timer-bar");
    if (!timer) return;
    if (left <= 0) {
      timer.textContent = "0.0s";
      submitAnswer("", true, true);
      return;
    }
    timer.textContent = `${(left / 1000).toFixed(1)}s`;
    if (bar) bar.style.width = `${(left / 30000) * 100}%`;
    if (left < 10000) {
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
  if (state.phase !== "question") return;
  stopTimer();
  setKeyboardMode(false);
  const round = currentRound();
  const typed = String(raw || "").trim();
  const match = skipped || !typed ? { correct: false, fuzzy: false } : matchAnswer(typed, round.question);
  const delta = scoreRound({
    wager: state.selectedChip,
    correct: match.correct,
    doubleDown: state.usingDouble,
  });
  const before = state.score;
  state.score += delta;
  if (match.correct) state.hits += 1;
  state.usedChips.push(state.selectedChip);
  state.results.push({
    round: state.roundIndex + 1,
    category: round.category,
    difficulty: round.difficulty,
    wager: state.selectedChip,
    typed: typed || (timedOut ? "(timeout)" : "(skipped)"),
    answer: round.question.answer,
    correct: match.correct,
    fuzzy: match.fuzzy,
    doubleDown: Boolean(state.usingDouble),
    delta,
    funFact: round.question.funFact,
  });
  const milestone = crossedPlanet(before, state.score);
  animateShip(state.displayScore, Math.max(0, state.score));
  if (milestone) showMilestone(milestone);
  renderFeedback(milestone);
}

function renderFeedback(milestone) {
  const result = state.results[state.results.length - 1];
  setPhase("feedback");
  const big = result.correct && (result.difficulty === "hard" || result.wager >= 60 || result.doubleDown);
  if (result.correct) {
    payoutChime(big);
    hapticWin();
    if (big) burstConfetti();
  } else {
    missThud();
    hapticMiss();
  }
  const last = state.roundIndex >= 7;
  const headline = result.correct
    ? `+${result.delta}${milestone ? ` · ${milestone}` : ""}`
    : result.doubleDown
      ? `SIGNAL LOST · ${result.delta}`
      : "SIGNAL LOST · 0";
  els.stage.innerHTML = `
    <p class="result-kicker">${result.correct ? "LOCK CONFIRMED" : "SIGNAL LOST"}${result.doubleDown ? " · WARP 2×" : ""}</p>
    <div class="result-score ${result.correct ? "hit" : "miss"}">${headline}</div>
    ${result.fuzzy ? `<div class="badge">Close spelling accepted</div>` : ""}
    <p class="answer-line">${result.correct ? `<b>${escapeHtml(result.answer)}</b>` : `<b>${escapeHtml(result.answer)}</b> · you sent ${escapeHtml(result.typed)}`}</p>
    <p class="fact"><b>Did You Know?</b> ${escapeHtml(result.funFact)}</p>
    <button class="primary-btn" id="next-btn" type="button">${last ? "FLIGHT LOG" : "NEXT SECTOR →"}</button>
  `;
  document.getElementById("next-btn").addEventListener("click", nextRound);
  if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
  renderHeader();
  renderTray(false);
}

function nextRound() {
  uiTap();
  if (state.roundIndex >= 7) {
    finishGame();
    return;
  }
  state.roundIndex += 1;
  state.selectedChip = null;
  state.usingDouble = false;
  buildReelIdle();
  renderCategory();
}

async function finishGame() {
  setPhase("results");
  const efficiency = wagerEfficiency(state.score, state.doubleDownWager);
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
          wagerEfficiency: efficiency,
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
      dailyResult: snapshotResult(efficiency, stats),
    });
  }

  renderResults(efficiency, stats);
}

function snapshotResult(efficiency, stats) {
  return {
    score: state.score,
    hits: state.hits,
    efficiency,
    results: state.results,
    doubleDownWager: state.doubleDownWager,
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

function renderResults(efficiency, stats) {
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
        <b>${row.wager}${row.doubleDown ? " 2×" : ""}</b>
        <span>${signalDot(row.difficulty, 7)} ${row.category}</span>
        <span>${row.correct ? "+" : ""}${row.delta}</span>
      </div>
    `)
    .join("");

  const reached = planetReached(state.score);
  const badge = reached === "Deep Space" ? "DEEP SPACE" : reached === "Pluto" ? "PLUTO REACHED" : `REACHED ${reached.toUpperCase()}`;

  setPhase("results");
  els.stage.innerHTML = `
    <section class="flight-log">
      <p class="eyebrow">${state.mode === "practice" ? "PRACTICE LOG" : "FLIGHT LOG"}</p>
      <h2>${badge}</h2>
      <div class="metric-row">
        <div class="metric"><span>SCORE</span><b>${state.score}</b></div>
        <div class="metric"><span>FUEL EFF.</span><b>${efficiency}%</b></div>
        <div class="metric"><span>RANK</span><b>${topPercent(percentile)}</b></div>
      </div>
      <p class="eyebrow">SCORE DISTRIBUTION</p>
      <div class="hist">${bars}</div>
      <div class="recap">${recap}</div>
      <button class="primary-btn" id="share-btn" type="button">Share Flight Log</button>
      <button class="text-btn" id="again-btn" type="button" style="display:block;margin:12px auto 0">Practice another flight</button>
    </section>
  `;
  document.getElementById("share-btn").addEventListener("click", shareResult);
  document.getElementById("again-btn").addEventListener("click", () => {
    els.practiceSheet.classList.remove("hidden");
  });
  els.tray.innerHTML = "";
  renderHeader();
}

function shareText() {
  const efficiency = wagerEfficiency(state.score, state.doubleDownWager);
  const reached = planetReached(state.score);
  const number = state.mode === "practice" ? "Practice" : `#${puzzleNumber(state.date)}`;
  const stats = loadStore().dailyResult?.stats;
  const percentile = stats?.percentile;
  const top = percentile == null ? "" : ` · Top ${Math.max(1, Math.round(100 - percentile))}%`;
  const scoreLabel = state.score > 360 ? String(state.score) : `${state.score}/360`;
  return [
    `🚀 Plutonium ${number} · Reached ${reached}! ${scoreLabel}${top}`,
    `${state.hits}/8 locks · ${efficiency}% fuel`,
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

function startDaily() {
  const store = loadStore();
  state.mode = "daily";
  state.date = nyToday();
  if (store.dailyDate === state.date && store.dailyResult) {
    restoreFinished(store.dailyResult);
    return;
  }
  state.board = buildBoard({ date: state.date, bank: QUESTIONS });
  resetRun();
  buildReelIdle();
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
  buildReelIdle();
  renderCategory();
}

function restoreFinished(saved) {
  state.score = saved.score;
  state.displayScore = saved.score;
  state.hits = saved.hits;
  state.results = saved.results;
  state.doubleDownWager = saved.doubleDownWager;
  state.board = {
    ramp: saved.ramp,
    weekday: saved.weekday,
    rounds: saved.results,
    difficulties: saved.results.map((r) => r.difficulty),
  };
  state.roundIndex = 7;
  state.spunCount = 8;
  renderResults(saved.efficiency, saved.stats || {});
}

function resetRun() {
  state.roundIndex = 0;
  setPhase("category");
  state.selectedChip = null;
  state.usedChips = [];
  state.score = 0;
  state.displayScore = 0;
  state.hits = 0;
  state.doubleDownLeft = true;
  state.doubleDownWager = 0;
  state.results = [];
  state.spunCount = 0;
  state.usingDouble = false;
  state.spinning = false;
  state.lockedDifficulty = null;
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
    color: ["#A78BFA", "#34D399", "#FBBF24", "#FB7185", "#F4F7FF"][Math.floor(Math.random() * 5)],
    size: 3 + Math.random() * 3,
  }));
  let frames = 0;
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    bits.forEach((b) => {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.2;
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, b.y, b.size, b.size);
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

function bindChrome() {
  els.muteBtn.addEventListener("click", () => {
    const next = !isMuted();
    setMuted(next);
    els.muteBtn.textContent = next ? "Muted" : "Sound";
  });
  els.practiceBtn.addEventListener("click", () => {
    uiTap();
    els.practiceSheet.classList.remove("hidden");
  });
  els.closePractice.addEventListener("click", () => {
    els.practiceSheet.classList.add("hidden");
    if (state.mode === "practice") startDaily();
  });
  window.addEventListener("resize", updateViewport);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", updateViewport);
    window.visualViewport.addEventListener("scroll", updateViewport);
  }
}

initHaptics();
renderPracticeDays();
bindChrome();
updateViewport();
startDaily();
