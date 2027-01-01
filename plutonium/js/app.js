import { QUESTIONS } from "./questions.js?v=20270101b";
import { resolveAnswer, timeoutAnswer } from "./grade.js?v=20270101b";
import { buildShareText } from "./share.js?v=20270101b";
import { downloadShareCard, renderShareCardBlob, shareJourneyCard } from "./share-card.js?v=20270101b";
import {
  betterThanPercent,
  groupBucketsByPlanet,
  loadDailyStats,
  percentileHeadline,
  PLANET_TIERS,
  playerTierIndex,
} from "./api.js?v=20270101b";
import {
  formatCountdown,
  msUntilNextNyMidnight,
  readStreak,
  recordDailyCompletion,
  streakLine,
} from "./streak.js?v=20270101b";
import {
  CHIPS,
  DEEP_SPACE_SCORE,
  RAMPS,
  approachingPlanet,
  buildBoard,
  crossedMilestone,
  flightRank,
  formatDisplayDate,
  nyToday,
  PLANETS,
  PLUTO_SCORE,
  practiceSeed,
  puzzleNumber,
  questionLimitMs,
  remainingAfter,
} from "./board.js?v=20270101b";
import { radarMarkup, SIGNALS } from "./icons.js?v=20270101b";
import { ascentRocketMarkup, launchpadSceneMarkup, launchRocketMarkup, liftoffFxMarkup } from "./launchpad.js?v=20270101b";
import { applyFlightProgress, ascentPlanetMarkup, flightPortrait, solarSystemMarkup } from "./planets.js?v=20270101b";
import { ascentDetailsMarkup, ascentStarfieldMarkup, spacePalette } from "./ascent-sky.js?v=20270101b";
import {
  chipSlam,
  hardwareClick,
  initAudio,
  isMuted,
  pauseAudio,
  playFailure,
  playFanfare,
  playSuccess,
  reelLock,
  reelTick,
  resumeAudio,
  rocketLiftoff,
  rocketThruster,
  setMuted,
  soundOnChime,
  thrusterDuration,
  timerTick,
  unlockAudio,
} from "./audio.js?v=20270101b";
import {
  hapticChip,
  hapticLiftoff,
  hapticLock,
  hapticMiss,
  hapticTick,
  hapticWin,
  initHaptics,
} from "./haptics.js?v=20270101b";

const STORAGE_KEY = "make-it-to-pluto-v1";
const FTUE_KEY = "plutonium_ftue_seen_v1";
const PLUTONIUM_STREAK_KEY = "plutonium_streak_v1";
const SNOWLINE_STREAK_KEY = "snowline_streak_v1";
const SNOWLINE_RUN_KEY = "snowline_run_v1";
const SNOWLINE_DAILY_KEY = "snowline_daily_v1";
const PARLAY_STREAK_KEY = "parlay_streak_v1";
const PARLAY_DAILY_KEY = "parlay_daily_v1";
const STUDIO_GAMES = [
  { id: "plutonium", name: "Plutonium", href: "https://plutonium.day/", current: true },
  { id: "snowline", name: "Snowline", href: "https://plutonium.day/snowline/" },
  { id: "parlay", name: "Parlay", href: "https://plutonium.day/parlay/" },
];
const SPIN_MS = 2000;
const LAND_HOLD_MS = 750;
const VOICE_UNAVAILABLE = "Voice input unavailable on this browser";
const MIC_MARKUP = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="6" y="1" width="4" height="7" fill="currentColor"/><rect x="5" y="2" width="1" height="5" fill="currentColor"/><rect x="10" y="2" width="1" height="5" fill="currentColor"/><rect x="4" y="6" width="1" height="3" fill="currentColor"/><rect x="11" y="6" width="1" height="3" fill="currentColor"/><rect x="5" y="9" width="6" height="1" fill="currentColor"/><rect x="7" y="10" width="2" height="2" fill="currentColor"/><rect x="5" y="12" width="6" height="1" fill="currentColor"/></svg>`;
const FTUE_STEPS = [
  {
    target: "#stage-body",
    title: "Category Card",
    body: "Every round shows a fresh category. A category never repeats on the same day. The full planet journey replay plays on the final summary screen.",
  },
  {
    target: "#chip-tray",
    title: "Fuel Wager",
    body: "Pick 10–80 fuel. Each number can be used only once in this 8-round run, so bet high on categories you know.",
  },
  {
    target: "#radar",
    title: "Radar Bar",
    body: "The idle radar shows remaining counts in colored squares. Your wager spins it to reveal this round — Easy (25s) or Medium (30s) every day, plus Hard (35s) from Wednesday through Sunday — and launches the question.",
    key: true,
  },
];

const DIFFICULTY_KEY_MARKUP = `<span class="diff-key-line"><i class="diff-swatch easy" aria-hidden="true"></i> green = Easy · <i class="diff-swatch medium" aria-hidden="true"></i> gold = Medium · <i class="diff-swatch hard" aria-hidden="true"></i> coral = Hard</span>`;

const els = {
  dayLabel: document.getElementById("day-label"),
  reelWindow: document.getElementById("reel-window"),
  reelStrip: document.getElementById("reel-strip"),
  roundLabel: document.getElementById("round-label"),
  scoreLabel: document.getElementById("score-label"),
  planetLabel: document.getElementById("planet-label"),
  stage: document.getElementById("stage"),
  stageBody: document.getElementById("stage-body"),
  tray: document.getElementById("chip-tray"),
  muteBtn: document.getElementById("mute-btn"),
  practiceBtn: document.getElementById("practice-btn"),
  infoBtn: document.getElementById("info-btn"),
  helpSheet: document.getElementById("help-sheet"),
  helpClose: document.getElementById("help-close"),
  baHelpSheet: document.getElementById("ba-help-sheet"),
  baHelpClose: document.getElementById("ba-help-close"),
  replayTour: document.getElementById("replay-tour"),
  ftue: document.getElementById("ftue"),
  ftueRing: document.getElementById("ftue-ring"),
  ftueArrow: document.getElementById("ftue-arrow"),
  ftueBox: document.getElementById("ftue-box"),
  ftueStep: document.getElementById("ftue-step"),
  ftueTitle: document.getElementById("ftue-title"),
  ftueCopy: document.getElementById("ftue-copy"),
  ftueNext: document.getElementById("ftue-next"),
  ftueSkip: document.getElementById("ftue-skip"),
  toast: document.getElementById("toast"),
  practiceSheet: document.getElementById("practice-sheet"),
  dayGrid: document.getElementById("day-grid"),
  closePractice: document.getElementById("close-practice"),
  confetti: document.getElementById("confetti"),
  homeLogo: document.getElementById("home-logo"),
  launchpad: document.getElementById("launchpad"),
  launchScene: document.getElementById("launch-scene"),
  launchDate: document.getElementById("launch-date"),
  launchRocketLayer: document.getElementById("launch-rocket-layer"),
  liftoffBtn: document.getElementById("liftoff-btn"),
  liftoffFx: document.getElementById("liftoff-fx"),
  ascent: document.getElementById("ascent"),
  ascentSky: document.getElementById("ascent-sky"),
  ascentDetails: document.getElementById("ascent-details"),
  ascentRocket: document.getElementById("ascent-rocket"),
  ascentPlanet: document.getElementById("ascent-planet"),
  ascentDelta: document.getElementById("ascent-delta"),
  ascentScore: document.getElementById("ascent-score"),
  ascentProgressFill: document.getElementById("ascent-progress-fill"),
  ascentProgressLabel: document.getElementById("ascent-progress-label"),
  ascentMilestone: document.getElementById("ascent-milestone"),
  ascentContinue: document.getElementById("ascent-continue"),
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
  questionLimitMs: 0,
  hydrating: false,
  ftueActive: false,
  ftueIndex: 0,
  recognition: null,
  listening: false,
  toastTimer: null,
  ascentAnim: null,
  ascentAborted: false,
  ascentFrameResolve: null,
  ascentContinue: null,
  finaleAnim: null,
  dailyStats: null,
  percentileAnim: null,
  percentileToken: 0,
  countdownTimer: null,
  finalePaused: false,
  pageHidden: false,
  timerPaused: false,
  questionDeadlineAt: 0,
  confettiRaf: 0,
  viewportRaf: 0,
  keyboardFollowGen: 0,
  ascentPaused: null,
  spinPaused: null,
};

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function loadStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveStore(patch) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadStore(), ...patch }));
}

function sameDayResult(result, date = nyToday()) {
  return isPlainObject(result) && result.date === date && Array.isArray(result.results);
}

function readStudioJson(key, storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function streakDoneToday(key, today, storage = globalThis.localStorage) {
  const streak = readStudioJson(key, storage);
  return Boolean(streak && streak.lastCompletedDate === today);
}

function plutoniumCompletedToday(today = nyToday(), storage = globalThis.localStorage) {
  if (streakDoneToday(PLUTONIUM_STREAK_KEY, today, storage)) return true;
  const store = readStudioJson(STORAGE_KEY, storage);
  return Boolean(store?.dailyResult && store.dailyResult.date === today);
}

function snowlineCompletedToday(today = nyToday(), storage = globalThis.localStorage) {
  if (streakDoneToday(SNOWLINE_STREAK_KEY, today, storage)) return true;
  const dailyFlag = readStudioJson(SNOWLINE_DAILY_KEY, storage);
  if (dailyFlag && dailyFlag.date === today && (dailyFlag.completed || dailyFlag.finished)) return true;
  const runStore = readStudioJson(SNOWLINE_RUN_KEY, storage);
  const daily = runStore?.daily;
  return Boolean(daily && daily.date === today && daily.phase === "results");
}

function parlayCompletedToday(today = nyToday(), storage = globalThis.localStorage) {
  if (streakDoneToday(PARLAY_STREAK_KEY, today, storage)) return true;
  const daily = readStudioJson(PARLAY_DAILY_KEY, storage);
  return Boolean(daily && daily.date === today && daily.completed);
}

function studioGameDone(id, today = nyToday(), storage = globalThis.localStorage) {
  if (id === "plutonium") return plutoniumCompletedToday(today, storage);
  if (id === "snowline") return snowlineCompletedToday(today, storage);
  if (id === "parlay") return parlayCompletedToday(today, storage);
  return false;
}

function studioFooterHtml(today = nyToday(), storage = globalThis.localStorage) {
  const links = STUDIO_GAMES.map((game) => {
    const done = studioGameDone(game.id, today, storage);
    const check = done ? `<span class="studio-check" aria-label="Completed today">✓</span>` : "";
    const current = game.current ? ` aria-current="page"` : "";
    const classes = ["studio-link", done ? "is-done" : "", game.current ? "is-active" : ""].filter(Boolean).join(" ");
    return `<a class="${classes}" href="${game.href}"${current}>${game.name}${check}</a>`;
  }).join("");
  return `<nav class="studio-footer" aria-label="More on plutonium.day"><p class="studio-kicker">More on plutonium.day</p><div class="studio-links">${links}</div></nav>`;
}

function sameDayProgress(progress, date = nyToday()) {
  if (!isPlainObject(progress)) return null;
  if (progress.date && progress.date !== date) return null;
  return progress;
}

function normalizeDailyStore(store = loadStore(), date = nyToday()) {
  const next = isPlainObject(store) ? { ...store } : {};
  if (next.dailyDate && next.dailyDate !== date) {
    next.dailyDate = date;
    next.dailyStarted = false;
    next.dailyProgress = null;
    next.dailyResult = null;
    return next;
  }
  if (next.dailyResult && !sameDayResult(next.dailyResult, date)) next.dailyResult = null;
  if (next.dailyProgress && !sameDayProgress(next.dailyProgress, date)) next.dailyProgress = null;
  return next;
}

function loadDailyStore(date = nyToday()) {
  const raw = loadStore();
  const normalized = normalizeDailyStore(raw, date);
  try {
    if (JSON.stringify(raw) !== JSON.stringify(normalized)) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Private mode can block storage; boot still uses the in-memory snapshot.
  }
  return normalized;
}

function persistablePhase() {
  if (state.results.length >= 8 || state.phase === "results") return "results";
  if (state.results.length > state.roundIndex) return "feedback";
  if (state.phase === "ascent") return "feedback";
  if (state.phase === "liftoff") return "category";
  if (state.phase === "spinning") return "spinning";
  return state.phase || "category";
}

function questionRemainingMs() {
  if (state.phase !== "question" && state.phase !== "spinning") {
    return Math.max(0, Number(state.questionLimitMs) || 0);
  }
  if (state.deadline) return Math.max(0, state.deadline - Date.now());
  if (state.questionStartedAt && state.questionLimitMs) {
    return Math.max(0, state.questionLimitMs - (Date.now() - state.questionStartedAt));
  }
  return Math.max(0, Number(state.questionLimitMs) || 0);
}

function persistDailyProgress() {
  if (state.hydrating) return;
  if (state.mode !== "daily" || !state.board) return;
  if (state.phase === "launchpad") return;
  const existing = loadDailyStore(state.date);
  if (!existing.dailyStarted && state.phase !== "liftoff") return;
  if (state.phase === "liftoff") {
    saveStore({
      dailyDate: state.date,
      dailyStarted: true,
      dailyResult: sameDayResult(existing.dailyResult, state.date) ? existing.dailyResult : null,
    });
    return;
  }
  const round = state.board.rounds?.[state.roundIndex];
  const remaining = questionRemainingMs();
  const usedCategories = state.results.map((row) => row.category).filter(Boolean);
  saveStore({
    dailyDate: state.date,
    dailyStarted: true,
    dailyResult: persistablePhase() === "results" && sameDayResult(existing.dailyResult, state.date)
      ? existing.dailyResult
      : null,
    dailyProgress: {
      version: 2,
      date: state.date,
      roundIndex: state.roundIndex,
      phase: persistablePhase(),
      selectedChip: state.selectedChip,
      usedChips: state.usedChips,
      usedCategories,
      score: state.score,
      displayScore: state.displayScore,
      hits: state.hits,
      results: state.results,
      spunCount: state.spunCount,
      lockedDifficulty: persistablePhase() === "category" ? null : (state.lockedDifficulty || round?.difficulty || null),
      questionId: round?.question?.id || round?.questionId || null,
      questionStartedAt: state.questionStartedAt || 0,
      questionLimitMs: state.questionLimitMs || 0,
      questionRemainingMs: remaining,
      questionDeadlineAt: remaining > 0 ? (state.questionDeadlineAt || Date.now() + remaining) : 0,
    },
  });
}

function currentRound() {
  return state.board.rounds[state.roundIndex];
}

function setPhase(phase) {
  state.phase = phase;
  document.body.dataset.phase = phase;
  syncReplayTourButton();
  updateViewport();
}

function remainingCounts() {
  if (!state.board?.difficulties) return { easy: 0, medium: 0, hard: 0 };
  return remainingAfter(state.board, state.spunCount);
}

function weekdayName(index) {
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][index];
}

function idleReelActive() {
  return !state.spinning && !state.lockedDifficulty && (state.phase === "category" || state.phase === "liftoff");
}

function refreshIdleReel() {
  if (!idleReelActive()) return;
  buildReelIdle();
}

function flightStatus() {
  if (state.score <= 0) return "Ready for lift off";
  if (state.score >= DEEP_SPACE_SCORE) return "Deep Space";
  const next = approachingPlanet(state.score);
  return `Approaching ${next}`;
}

function solarSvg() {
  return document.getElementById("solar-svg");
}

function ensureSolar(litScore = state.score) {
  const svg = solarSvg();
  if (!svg) return;
  const needsDeep = litScore >= DEEP_SPACE_SCORE || state.displayScore >= DEEP_SPACE_SCORE;
  if (state.solarLitScore === null || needsDeep !== (state.solarLitScore >= DEEP_SPACE_SCORE) || !svg.querySelector("#orbit-path")) {
    svg.innerHTML = solarSystemMarkup(Math.max(litScore, state.displayScore));
    state.solarLitScore = Math.max(litScore, state.displayScore);
  }
  applyFlightProgress(svg, state.displayScore, { thrusting: state.thrusting });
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
  refreshIdleReel();
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function ascentClimbMs(wager) {
  const t = Math.max(0, Math.min(1, (Number(wager) - 10) / 70));
  return Math.round(900 + t * 300);
}

function ascentHoldMs(milestone) {
  return milestone ? 900 : 650;
}

function ascentDurationMs(wager, milestone = false) {
  return 200 + ascentClimbMs(wager) + ascentHoldMs(milestone) + 350;
}

function planetProgress(score) {
  const shown = Math.max(0, Math.round(score));
  if (shown >= DEEP_SPACE_SCORE) return { pct: 100, label: "360 / 360 DEEP SPACE" };
  if (shown >= PLUTO_SCORE) {
    const span = Math.max(1, DEEP_SPACE_SCORE - PLUTO_SCORE);
    const pct = Math.max(0, Math.min(100, ((shown - PLUTO_SCORE) / span) * 100));
    return { pct, label: `${shown} / ${DEEP_SPACE_SCORE} TO DEEP SPACE` };
  }
  const next = PLANETS.find((planet) => planet.score > shown) || PLANETS[PLANETS.length - 1];
  const prev = [...PLANETS].reverse().find((planet) => planet.score <= shown) || PLANETS[0];
  const span = Math.max(1, next.score - prev.score);
  const pct = Math.max(0, Math.min(100, ((shown - prev.score) / span) * 100));
  return { pct, label: `${shown} / ${next.score} TO ${next.name.toUpperCase()}` };
}

function setAscentBeat(beat) {
  if (!els.ascent) return;
  els.ascent.dataset.beat = beat;
}

function paintAscentSky(score, { rebuild = false } = {}) {
  const palette = spacePalette(score);
  if (els.ascent) {
    els.ascent.dataset.band = palette.band;
    els.ascent.dataset.depth = palette.depth.toFixed(3);
    els.ascent.style.setProperty("--ascent-top", palette.top);
    els.ascent.style.setProperty("--ascent-mid", palette.mid);
    els.ascent.style.setProperty("--ascent-bot", palette.bot);
  }
  if (els.ascentSky && (rebuild || !els.ascentSky.querySelector(".ascent-stars"))) {
    els.ascentSky.innerHTML = ascentStarfieldMarkup(score, `${state.date}:${state.roundIndex}`);
  }
  if (els.ascentDetails && (rebuild || !els.ascentDetails.childElementCount)) {
    els.ascentDetails.innerHTML = ascentDetailsMarkup(score);
    els.ascentDetails.dataset.band = palette.band;
  }
}

function renderAscentHud(from, shown, wager) {
  const total = Math.max(0, Math.round(shown));
  const gained = Math.max(0, Math.round(total - from));
  const progress = planetProgress(total);
  if (els.ascentDelta) els.ascentDelta.textContent = `+${Math.min(wager, gained)}`;
  if (els.ascentScore) els.ascentScore.textContent = `${Math.round(from)} → ${total}`;
  if (els.ascentProgressFill) els.ascentProgressFill.style.width = `${progress.pct}%`;
  if (els.ascentProgressLabel) els.ascentProgressLabel.textContent = progress.label;
}

function missHoldMs() {
  return prefersReducedMotion() ? 1200 : 1650;
}

function missResultHeadline(result) {
  const typed = String(result?.typed || "");
  if (typed && typed !== "(timeout)" && typed !== "(skipped)") return "OUT OF RANGE";
  if (result?.timedOut || typed === "(timeout)") return "TIME'S UP";
  return "SKIPPED";
}

function showAscentMiss() {
  if (!els.ascentMilestone) return;
  els.ascentMilestone.innerHTML = `
    <div class="milestone-banner ascent-miss">
      <div class="milestone-copy">
        <span>+0</span>
        <strong>Landed among the stars</strong>
      </div>
      <i class="ms-spark s1" aria-hidden="true"></i>
      <i class="ms-spark s2" aria-hidden="true"></i>
      <i class="ms-spark s3" aria-hidden="true"></i>
    </div>
  `;
  els.ascentMilestone.classList.remove("hidden");
}

function finaleDurationMs(score) {
  const value = Math.max(0, Number(score) || 0);
  if (value <= 0) return 0;
  return Math.round(1100 + Math.min(1, value / 360) * 700);
}

function hideAscentContinue() {
  const btn = els.ascentContinue;
  if (!btn) return;
  btn.classList.add("hidden");
  btn.classList.remove("reveal");
  btn.disabled = false;
  btn.setAttribute("aria-hidden", "true");
}

function cancelAscentContinue(result = "cancelled") {
  const pending = state.ascentContinue;
  state.ascentContinue = null;
  pending?.cleanup();
  hideAscentContinue();
  pending?.resolve(result);
}

function revealAscentContinue() {
  const btn = els.ascentContinue;
  if (!btn) return;
  btn.disabled = false;
  btn.classList.remove("hidden");
  btn.classList.add("reveal");
  btn.setAttribute("aria-hidden", "false");
  try {
    btn.focus({ preventScroll: true });
  } catch {
    btn.focus();
  }
}

function waitForAscentContinue() {
  cancelAscentContinue("cancelled");
  if (state.ascentAborted) return Promise.resolve("cancelled");
  revealAscentContinue();
  setAscentBeat("checkpoint");
  els.ascent?.classList.add("waiting");
  return new Promise((resolve) => {
    let locked = false;
    const finish = () => {
      if (locked || state.ascentAborted) return;
      locked = true;
      if (els.ascentContinue) els.ascentContinue.disabled = true;
      unlockAudio();
      hardwareClick();
      cancelAscentContinue("continue");
    };
    const onClick = (event) => {
      event.preventDefault();
      finish();
    };
    const onKey = (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (event.repeat) return;
      event.preventDefault();
      finish();
    };
    els.ascentContinue?.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    state.ascentContinue = {
      resolve,
      cleanup() {
        els.ascentContinue?.removeEventListener("click", onClick);
        document.removeEventListener("keydown", onKey);
      },
    };
  });
}

function runAscentTween(duration, onFrame) {
  return new Promise((resolve) => {
    if (state.ascentAborted) {
      resolve(false);
      return;
    }
    const start = performance.now();
    const finish = (ok) => {
      if (state.ascentFrameResolve === finish) state.ascentFrameResolve = null;
      resolve(ok);
    };
    state.ascentFrameResolve = finish;
    let elapsed = 0;
    let last = start;
    const step = (now) => {
      if (state.ascentAborted) {
        state.ascentAnim = null;
        state.ascentPaused = null;
        finish(false);
        return;
      }
      if (state.pageHidden) {
        state.ascentAnim = null;
        state.ascentPaused = () => {
          last = performance.now();
          state.ascentAnim = requestAnimationFrame(step);
        };
        return;
      }
      elapsed += Math.max(0, now - last);
      last = now;
      const t = duration <= 0 ? 1 : Math.min(1, elapsed / duration);
      onFrame(t);
      if (t < 1) state.ascentAnim = requestAnimationFrame(step);
      else {
        state.ascentAnim = null;
        state.ascentPaused = null;
        finish(true);
      }
    };
    state.ascentAnim = requestAnimationFrame(step);
  });
}

function stopAscent() {
  state.ascentAborted = true;
  if (state.ascentAnim) cancelAnimationFrame(state.ascentAnim);
  state.ascentAnim = null;
  state.ascentPaused = null;
  const frameResolve = state.ascentFrameResolve;
  state.ascentFrameResolve = null;
  frameResolve?.(false);
  cancelAscentContinue("cancelled");
  document.body.classList.remove("ascent-active", "ascent-crossfade");
  els.ascent?.classList.add("hidden");
  els.ascent?.classList.remove("leaving", "entering", "holding", "waiting", "miss");
  els.ascent?.setAttribute("aria-hidden", "true");
  setAscentBeat("idle");
  if (els.ascentSky) {
    els.ascentSky.style.transform = "";
    els.ascentSky.innerHTML = "";
  }
  if (els.ascentDetails) {
    els.ascentDetails.innerHTML = "";
    delete els.ascentDetails.dataset.band;
  }
  if (els.ascent) {
    delete els.ascent.dataset.band;
    delete els.ascent.dataset.depth;
  }
  if (els.ascentRocket) {
    els.ascentRocket.style.transform = "";
    els.ascentRocket.classList.remove("climbing", "cruising");
  }
  if (els.ascentPlanet) {
    els.ascentPlanet.classList.add("hidden");
    els.ascentPlanet.classList.remove("arrive", "sparkle");
    els.ascentPlanet.innerHTML = "";
  }
  if (els.ascentMilestone) {
    els.ascentMilestone.classList.add("hidden");
    els.ascentMilestone.innerHTML = "";
  }
}

function stopFinaleFlight() {
  if (state.finaleAnim) cancelAnimationFrame(state.finaleAnim);
  state.finaleAnim = null;
}

function stopPercentileAnim() {
  if (state.percentileAnim) cancelAnimationFrame(state.percentileAnim);
  state.percentileAnim = null;
}

function waitForFinaleFlight() {
  if (!state.finaleAnim) return Promise.resolve();
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (!state.finaleAnim || Date.now() - started > 2600) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function dailyShareStats() {
  if (state.mode !== "daily") return null;
  return state.dailyStats;
}

function setFinaleTicker(score) {
  const ticker = document.getElementById("finale-score");
  if (!ticker) return;
  const shown = Math.max(0, Math.round(score));
  ticker.textContent = shown > 360 ? String(shown) : `${shown} / 360`;
}

function playFinaleFlight(finalScore) {
  stopFinaleFlight();
  const svg = solarSvg();
  const target = Math.max(0, Number(finalScore) || 0);
  state.displayScore = 0;
  state.solarLitScore = null;
  ensureSolar(0);
  setFinaleTicker(0);
  if (!svg) return;

  if (target <= 0 || prefersReducedMotion()) {
    state.displayScore = target;
    applyFlightProgress(svg, target, { thrusting: false });
    setFinaleTicker(target);
    return;
  }

  const duration = finaleDurationMs(target);
  const start = performance.now();
  state.thrusting = true;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = easeOutCubic(t);
    state.displayScore = target * eased;
    applyFlightProgress(svg, state.displayScore, { thrusting: t < 1 });
    setFinaleTicker(state.displayScore);
    if (t < 1) state.finaleAnim = requestAnimationFrame(step);
    else {
      state.displayScore = target;
      state.thrusting = false;
      state.finaleAnim = null;
      state.solarLitScore = null;
      ensureSolar(target);
      setFinaleTicker(target);
    }
  };
  state.finaleAnim = requestAnimationFrame(step);
}

function showAscentMilestone(milestone) {
  if (!milestone || !els.ascentMilestone) return;
  const reached = milestone.name === "Deep Space" ? "DEEP SPACE!" : `REACHED ${String(milestone.name).toUpperCase()}!`;
  els.ascentMilestone.innerHTML = `
    <div class="milestone-banner ascent-reach">
      <div class="milestone-copy">
        <span>CHECKPOINT</span>
        <strong>${escapeHtml(reached)}</strong>
      </div>
      <i class="ms-spark s1" aria-hidden="true"></i>
      <i class="ms-spark s2" aria-hidden="true"></i>
      <i class="ms-spark s3" aria-hidden="true"></i>
    </div>
  `;
  els.ascentMilestone.classList.remove("hidden");
}

function showAscentPlanet(milestone) {
  if (!milestone || !els.ascentPlanet) return;
  els.ascentPlanet.innerHTML = `
    <i class="ascent-planet-halo" aria-hidden="true"></i>
    ${ascentPlanetMarkup(milestone.name)}
  `;
  els.ascentPlanet.classList.remove("hidden");
  els.ascentPlanet.classList.add("arrive", "sparkle");
}

async function fadeOutQuestionCard() {
  if (prefersReducedMotion()) return;
  els.stage.classList.add("focus-exit");
  await wait(200);
}

function presentAscentStage({ from, to, wager, climbing }) {
  els.ascentRocket.innerHTML = ascentRocketMarkup();
  els.ascentRocket.classList.toggle("climbing", climbing);
  els.ascentRocket.classList.toggle("cruising", !climbing);
  paintAscentSky(climbing ? from : to, { rebuild: true });
  renderAscentHud(from, climbing ? from : to, wager);
  els.ascent.classList.remove("hidden", "leaving", "holding", "waiting", "miss");
  els.ascent.classList.add("entering");
  els.ascent.setAttribute("aria-hidden", "false");
  document.body.classList.add("ascent-active");
  setPhase("ascent");
  persistDailyProgress();
}

async function holdAscentCheckpoint(milestone) {
  setAscentBeat("hold");
  els.ascent.classList.add("holding");
  els.ascentRocket.classList.remove("climbing");
  els.ascentRocket.classList.add("cruising");
  if (milestone) {
    showAscentPlanet(milestone);
    showAscentMilestone(milestone);
    playFanfare(milestone.name);
  }
}

async function playAscent({ from, to, wager, milestone }) {
  stopAscent();
  state.ascentAborted = false;
  if (!els.ascent || !els.ascentRocket) {
    state.displayScore = to;
    return "done";
  }

  const climb = Math.max(0.16, Math.min(1, (Number(wager) - 10) / 70));
  const skyTravel = 70 + climb * 90;
  const rocketTravel = 16 + climb * 12;

  if (prefersReducedMotion()) {
    if (!milestone) {
      state.displayScore = to;
      return "done";
    }
    presentAscentStage({ from, to, wager, climbing: false });
    els.ascentSky.style.transform = `translate3d(0, ${skyTravel + 8}vh, 0)`;
    els.ascentRocket.style.transform = `translate3d(-50%, ${-rocketTravel}vh, 0)`;
    await holdAscentCheckpoint(milestone);
    renderAscentHud(from, to, wager);
    const outcome = await waitForAscentContinue();
    if (outcome !== "continue" || state.ascentAborted) return "cancelled";
    setAscentBeat("crossfade");
    state.displayScore = to;
    return "done";
  }

  const climbMs = ascentClimbMs(wager);
  const holdMs = ascentHoldMs(milestone);
  presentAscentStage({ from, to, wager, climbing: true });
  setAscentBeat("climb");

  const climbed = await runAscentTween(climbMs, (t) => {
    const eased = 1 - (1 - t) ** 2;
    const skyShift = eased * skyTravel;
    const rocketLift = eased * rocketTravel;
    els.ascentSky.style.transform = `translate3d(0, ${skyShift}vh, 0)`;
    els.ascentRocket.style.transform = `translate3d(-50%, ${-rocketLift}vh, 0)`;
    const shown = from + (to - from) * eased;
    paintAscentSky(shown);
    renderAscentHud(from, shown, wager);
  });
  if (!climbed || state.ascentAborted) return "cancelled";

  await holdAscentCheckpoint(milestone);
  paintAscentSky(to);
  renderAscentHud(from, to, wager);

  const held = await runAscentTween(holdMs, (t) => {
    const eased = easeOutCubic(t);
    const skyShift = skyTravel + eased * 8;
    els.ascentSky.style.transform = `translate3d(0, ${skyShift}vh, 0)`;
  });
  if (!held || state.ascentAborted) return "cancelled";

  if (milestone) {
    const outcome = await waitForAscentContinue();
    if (outcome !== "continue" || state.ascentAborted) return "cancelled";
  }

  setAscentBeat("crossfade");
  state.displayScore = to;
  return "done";
}

async function playMissDrift({ from }) {
  stopAscent();
  state.ascentAborted = false;
  state.displayScore = from;
  if (!els.ascent || !els.ascentRocket) return "done";

  presentAscentStage({ from, to: from, wager: 0, climbing: false });
  paintAscentSky(from, { rebuild: true });
  els.ascent.classList.add("holding", "miss");
  els.ascentRocket.style.transform = "translate3d(-50%, 0, 0)";
  renderAscentHud(from, from, 0);
  showAscentMiss();
  setAscentBeat("miss");

  if (!prefersReducedMotion()) {
    const drifted = await runAscentTween(missHoldMs(), (t) => {
      const eased = easeOutCubic(t);
      els.ascentSky.style.transform = `translate3d(0, ${eased * 6}vh, 0)`;
    });
    if (!drifted || state.ascentAborted) return "cancelled";
  } else {
    const held = await runAscentTween(missHoldMs(), () => {});
    if (!held || state.ascentAborted) return "cancelled";
  }

  setAscentBeat("crossfade");
  state.displayScore = from;
  return "done";
}

function showToast(message) {
  if (!els.toast) return;
  els.toast.textContent = message;
  els.toast.classList.remove("hidden");
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    els.toast.classList.add("hidden");
    state.toastTimer = null;
  }, 2200);
}

function speechCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function syncMic() {
  const btn = document.getElementById("mic-btn");
  const note = document.getElementById("listen-note");
  const input = document.getElementById("answer-input");
  if (!btn) return;
  btn.classList.toggle("live", state.listening);
  btn.setAttribute("aria-pressed", state.listening ? "true" : "false");
  if (note) note.classList.toggle("hidden", !state.listening);
  if (input) input.placeholder = state.listening ? "Listening..." : "Transmit answer";
}

function stopVoice() {
  state.listening = false;
  const rec = state.recognition;
  state.recognition = null;
  if (rec) {
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.stop();
    } catch {
      // Recognition may already be idle.
    }
  }
  syncMic();
}

function toggleVoice() {
  const Ctor = speechCtor();
  if (!Ctor) {
    showToast(VOICE_UNAVAILABLE);
    return;
  }
  if (state.listening) {
    stopVoice();
    return;
  }
  try {
    const rec = new Ctor();
    rec.interimResults = true;
    rec.continuous = false;
    rec.lang = "en-US";
    rec.onresult = (event) => {
      let text = "";
      for (let i = 0; i < event.results.length; i += 1) {
        text += event.results[i][0]?.transcript || "";
      }
      const input = document.getElementById("answer-input");
      if (input && state.phase === "question") input.value = text.replace(/\s+/g, " ").trim();
    };
    rec.onerror = (event) => {
      const code = event?.error || "";
      state.listening = false;
      syncMic();
      if (code === "not-allowed" || code === "service-not-allowed" || code === "audio-capture") {
        showToast(VOICE_UNAVAILABLE);
      }
    };
    rec.onend = () => {
      if (state.recognition === rec) state.recognition = null;
      state.listening = false;
      syncMic();
    };
    state.recognition = rec;
    state.listening = true;
    rec.start();
    syncMic();
  } catch {
    state.listening = false;
    state.recognition = null;
    syncMic();
    showToast(VOICE_UNAVAILABLE);
  }
}

function bindMic() {
  const btn = document.getElementById("mic-btn");
  if (!btn) return;
  if (!speechCtor()) {
    btn.disabled = true;
    btn.title = VOICE_UNAVAILABLE;
    btn.setAttribute("aria-label", VOICE_UNAVAILABLE);
    return;
  }
  btn.title = "Speak your answer";
  btn.addEventListener("click", toggleVoice);
}

function restoreCockpit() {
  document.body.classList.remove("cockpit-return");
  void document.body.offsetWidth;
  document.body.classList.add("cockpit-return");
  setTimeout(() => document.body.classList.remove("cockpit-return"), 240);
}

function setReelLocked(locked) {
  els.reelWindow.classList.toggle("locked", locked);
}

function buildReelIdle() {
  state.lockedDifficulty = null;
  setReelLocked(true);
  els.reelWindow.classList.remove("landed");
  els.reelStrip.style.transition = "none";
  els.reelStrip.style.transform = "translateY(0px)";
  els.reelStrip.innerHTML = `<div class="reel-symbol idle">${radarMarkup(null, remainingCounts())}</div>`;
}

function lockReel(target) {
  const face = els.reelStrip?.querySelector(".reel-symbol");
  const alreadyLocked = state.lockedDifficulty === target
    && els.reelStrip?.children.length === 1
    && face?.classList.contains(target)
    && els.reelWindow?.classList.contains("locked");
  state.lockedDifficulty = target;
  setReelLocked(true);
  if (alreadyLocked) return;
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

function readViewportMetrics() {
  const vv = window.visualViewport;
  const layoutHeight = Math.max(
    1,
    Math.round(window.innerHeight || document.documentElement.clientHeight || 0),
  );
  const rawVisual = vv && Number.isFinite(vv.height) ? vv.height : layoutHeight;
  // iOS can briefly report 0 or a stale oversized visual viewport; never size the
  // focus layout from those values or the question lands below the fold.
  const usableVisual = rawVisual > 1 ? rawVisual : layoutHeight;
  const roundedHeight = Math.max(1, Math.round(Math.min(layoutHeight, usableVisual)));
  const rawOffset = vv && Number.isFinite(vv.offsetTop) ? vv.offsetTop : 0;
  const maxOffset = Math.max(0, layoutHeight - roundedHeight);
  const roundedOffset = Math.round(Math.min(Math.max(0, rawOffset), maxOffset));
  return { layoutHeight, roundedHeight, roundedOffset };
}

function lockQuestionViewport(lock) {
  document.documentElement.classList.toggle("vv-locked", lock);
  if (!lock) return;
  if (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop) {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }
}

function updateViewport() {
  const { layoutHeight, roundedHeight, roundedOffset } = readViewportMetrics();
  document.documentElement.style.setProperty("--vvh", `${layoutHeight}px`);
  document.documentElement.style.setProperty("--vv-top", `${roundedOffset}px`);
  document.documentElement.style.setProperty("--vv-height", `${roundedHeight}px`);
  document.documentElement.style.setProperty("--vv-offset-top", `${roundedOffset}px`);
  const keyboardDelta = layoutHeight - roundedHeight > 80;
  const compactQuestion = state.phase === "question" && roundedHeight <= 500;
  const tightQuestion = state.phase === "question" && roundedHeight <= 400;
  document.body.classList.toggle("vv-compact", compactQuestion);
  document.body.classList.toggle("vv-tight", tightQuestion);
  setKeyboardMode((keyboardDelta || compactQuestion) && state.phase === "question");
  lockQuestionViewport(state.phase === "question");
  if (state.lockedDifficulty && !state.spinning) lockReel(state.lockedDifficulty);
  if (!els.launchpad?.classList.contains("hidden")) placeLaunchRocket();
  if (state.ftueActive) placeFtue();
  if (document.getElementById("ba-help-btn")) placeBeforeAfterHelp();
}

function scheduleViewport() {
  if (state.pageHidden || state.viewportRaf) return;
  state.viewportRaf = requestAnimationFrame(() => {
    state.viewportRaf = 0;
    updateViewport();
  });
}

function setStageHtml(html) {
  (els.stageBody || els.stage).innerHTML = html;
}

async function swapStage(html) {
  els.stage.classList.add("switching");
  await wait(120);
  setStageHtml(html);
  els.stage.classList.remove("switching");
}

function isBeforeAfterCategory(category) {
  const key = String(category || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\s+/g, " ")
    .trim();
  return key === "before and after";
}

function categoryStageMarkup(round, { withHelp = false } = {}) {
  const title = `<h1 class="sector-title">${escapeHtml(round.category)}</h1>`;
  if (!withHelp || !isBeforeAfterCategory(round.category)) {
    return `
    <p class="eyebrow">SECTOR ${state.roundIndex + 1}</p>
    ${title}
  `;
  }
  return `
    <p class="eyebrow">SECTOR ${state.roundIndex + 1}</p>
    <div class="sector-heading">
      ${title}
      <button class="sector-help-btn" id="ba-help-btn" type="button" aria-label="What is Before and After?" aria-haspopup="dialog" aria-controls="ba-help-sheet">?</button>
    </div>
  `;
}

function placeBeforeAfterHelp() {
  const heading = (els.stageBody || els.stage)?.querySelector(".sector-heading");
  const title = heading?.querySelector(".sector-title");
  const btn = heading?.querySelector(".sector-help-btn");
  if (!heading || !title || !btn) return;
  const range = document.createRange();
  range.selectNodeContents(title);
  const text = range.getBoundingClientRect();
  const wrap = heading.getBoundingClientRect();
  const stage = els.stage.getBoundingClientRect();
  const gap = 6;
  const pad = 4;
  let left = text.right - wrap.left + gap;
  const maxLeft = stage.right - pad - wrap.left - btn.offsetWidth;
  if (left > maxLeft) left = Math.max(0, maxLeft);
  const top = text.top - wrap.top + (text.height - btn.offsetHeight) / 2;
  btn.style.left = `${Math.round(left)}px`;
  btn.style.top = `${Math.round(top)}px`;
}

function bindBeforeAfterHelp() {
  const btn = document.getElementById("ba-help-btn");
  if (!btn) return;
  btn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openBeforeAfterHelp();
  });
  placeBeforeAfterHelp();
  requestAnimationFrame(placeBeforeAfterHelp);
  document.fonts?.ready?.then(placeBeforeAfterHelp).catch(() => {});
}

function renderCategory() {
  const round = currentRound();
  setPhase("category");
  closeBeforeAfterHelp();
  els.stage.classList.remove("switching");
  setStageHtml(categoryStageMarkup(round, { withHelp: true }));
  bindBeforeAfterHelp();
  renderTray(true);
  state.lockedDifficulty = null;
  buildReelIdle();
  renderHeader();
  persistDailyProgress();
}

function placeBet(value) {
  if (state.phase !== "category") return;
  if (state.usedChips.includes(value) || state.spinning) return;
  if (els.baHelpSheet && !els.baHelpSheet.classList.contains("hidden")) return;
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
  persistDailyProgress();
  setReelLocked(false);
  renderTray(false);
  const round = currentRound();
  closeBeforeAfterHelp();
  await swapStage(categoryStageMarkup(round));

  const target = round.difficulty;
  fillReelStrip();
  setReelLocked(false);
  const h = symbolHeight();
  const order = { easy: 0, medium: 1, hard: 2 };
  const end = (18 + order[target]) * h;
  const duration = SPIN_MS;
  const startTime = performance.now();
  let lastStep = -1;

  await new Promise((resolve) => {
    let elapsed = 0;
    let last = startTime;
    function frame(now) {
      if (state.pageHidden) {
        state.spinPaused = () => {
          last = performance.now();
          requestAnimationFrame(frame);
        };
        return;
      }
      elapsed += Math.max(0, now - last);
      last = now;
      const t = Math.min(1, elapsed / duration);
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
      else {
        state.spinPaused = null;
        resolve();
      }
    }
    requestAnimationFrame(frame);
  });

  lockReel(target);
  reelLock();
  hapticLock();
  els.reelWindow.classList.add("landed");
  await wait(LAND_HOLD_MS);
  els.reelWindow.classList.remove("landed");

  state.spinning = false;
  state.spunCount += 1;
  renderHeader();
  startQuestion();
}

function activeLimit(difficulty) {
  return questionLimitMs(difficulty);
}

async function startQuestion(remainingMs, { keepStart = false } = {}) {
  unlockAudio();
  stopVoice();
  const round = currentRound();
  const limit = activeLimit(round.difficulty);
  const budget = remainingMs == null ? limit : remainingMs;
  state.questionLimitMs = limit;
  if (!keepStart) state.questionStartedAt = 0;
  state.lockedDifficulty = round.difficulty;
  const difficultyKey = round.difficulty;
  const difficultyShort = SIGNALS[difficultyKey]?.short || String(difficultyKey || "").toUpperCase();
  const wagerPoints = Number(state.selectedChip) || 0;
  await swapStage(`
    <div class="focus-head">
      <div class="focus-timer">
        <div class="timer" id="timer">${Math.max(1, Math.ceil(budget / 1000))}s</div>
      </div>
      <span class="focus-wager ${escapeHtml(difficultyKey)}" id="focus-wager" data-difficulty="${escapeHtml(difficultyKey)}" data-wager="${wagerPoints}" aria-label="${escapeHtml(difficultyShort)} difficulty, ${wagerPoints} points">${escapeHtml(difficultyShort)} · ${wagerPoints} PTS</span>
    </div>
    <div class="timer-bar" id="timer-bar"><i style="width:${Math.max(0, Math.min(100, (budget / limit) * 100))}%"></i></div>
    <p class="prompt">${escapeHtml(round.question.prompt)}</p>
    <form id="answer-form">
      <div class="answer-field">
        <input class="answer-input" id="answer-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Transmit answer" />
        <button class="mic-btn" id="mic-btn" type="button" aria-label="Speak your answer" aria-pressed="false">${MIC_MARKUP}</button>
        <p class="listen-note hidden" id="listen-note">Listening...</p>
      </div>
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
  bindMic();
  state.answerLocked = false;
  setPhase("question");
  try {
    input.focus({ preventScroll: true });
  } catch {
    input.focus();
  }
  startTimer(budget, limit);
  persistDailyProgress();
  updateViewport();
  renderTray(false);
}

function expireQuestionTimer() {
  const timer = document.getElementById("timer");
  if (timer) timer.textContent = "0s";
  const input = document.getElementById("answer-input");
  const typed = timeoutAnswer(input?.value);
  if (typed) submitAnswer(typed, false, true);
  else submitAnswer("", true, true);
}

function startTimer(remainingMs, limitMs) {
  stopTimer();
  const limit = Math.max(250, Number(limitMs) || state.questionLimitMs || activeLimit(state.lockedDifficulty));
  const leftMs = Math.max(0, Number(remainingMs) || 0);
  state.questionLimitMs = limit;
  state.deadline = Date.now() + leftMs;
  state.questionDeadlineAt = state.deadline;
  if (!state.questionStartedAt) state.questionStartedAt = Date.now() - (limit - leftMs);
  state.lastTimerSecond = null;
  state.lastTickBucket = null;
  state.timerPaused = false;
  const timer = document.getElementById("timer");
  const bar = document.querySelector("#timer-bar i");
  const barWrap = document.getElementById("timer-bar");
  const tick = () => {
    if (state.pageHidden) {
      state.timerId = null;
      state.timerPaused = true;
      return;
    }
    const left = Math.max(0, state.deadline - Date.now());
    if (!timer || !timer.isConnected) {
      stopTimer();
      return;
    }
    if (left <= 0) {
      expireQuestionTimer();
      return;
    }
    const seconds = Math.max(1, Math.ceil(left / 1000));
    if (seconds !== state.lastTimerSecond) {
      timer.textContent = `${seconds}s`;
      state.lastTimerSecond = seconds;
    }
    if (bar) bar.style.width = `${(left / limit) * 100}%`;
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
  if (state.pageHidden) {
    state.timerPaused = true;
    return;
  }
  state.timerId = requestAnimationFrame(tick);
}

function stopTimer() {
  if (state.timerId) cancelAnimationFrame(state.timerId);
  state.timerId = null;
  state.timerPaused = false;
}

function resumeQuestionTimer() {
  if (state.phase !== "question" || state.answerLocked || !state.deadline) return;
  const left = Math.max(0, state.deadline - Date.now());
  if (left <= 0) {
    expireQuestionTimer();
    return;
  }
  startTimer(left, state.questionLimitMs);
}

async function submitAnswer(raw, skipped, timedOut = false) {
  if (state.phase !== "question" || state.answerLocked) return;
  state.answerLocked = true;
  stopTimer();
  stopVoice();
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
    prompt: round.question.prompt,
    answer: round.question.answer,
    correct: graded.correct,
    fuzzy: graded.fuzzy,
    delta: graded.delta,
    skipped: Boolean(skipped),
    timedOut: Boolean(timedOut),
    funFact: round.question.funFact,
  });
  const milestone = crossedMilestone(before, state.score);
  renderScoreHud();
  persistDailyProgress();
  const bigHit = graded.correct && (round.difficulty === "hard" || state.selectedChip >= 60);
  if (graded.correct) {
    playSuccess();
    rocketThruster(Math.max(10, graded.delta));
    hapticWin();
  } else {
    playFailure();
    hapticMiss();
    state.displayScore = state.score;
  }
  if (state.roundIndex >= 7) {
    await fadeOutQuestionCard();
    stopAscent();
    els.stage.classList.remove("focus-exit", "result-enter");
    if (milestone && graded.correct) playFanfare(milestone.name);
    await finishGame();
    return;
  }
  if (graded.correct) {
    await fadeOutQuestionCard();
    const ascentOutcome = await playAscent({
      from: before,
      to: Math.max(0, state.score),
      wager: Math.max(10, graded.delta),
      milestone,
    });
    if (ascentOutcome === "cancelled") {
      if (state.phase === "ascent" && state.results.length) {
        state.displayScore = state.score;
        await renderFeedback({ silent: true });
        els.stage.classList.remove("focus-exit", "result-enter");
      }
      return;
    }
  } else {
    await fadeOutQuestionCard();
    const missOutcome = await playMissDrift({ from: before });
    if (missOutcome === "cancelled") {
      if (state.phase === "ascent" && state.results.length) {
        state.displayScore = state.score;
        await renderFeedback({ silent: true });
        els.stage.classList.remove("focus-exit", "result-enter");
      }
      return;
    }
  }
  if (els.ascent && !els.ascent.classList.contains("hidden")) {
    document.body.classList.add("ascent-crossfade");
    els.ascent.classList.add("leaving");
    els.stage.classList.add("result-enter");
  }
  await renderFeedback({ silent: true });
  if (els.ascent && !els.ascent.classList.contains("hidden")) {
    await wait(350);
    stopAscent();
    els.stage.classList.remove("focus-exit", "result-enter");
    await wait(80);
  } else {
    stopAscent();
    els.stage.classList.remove("focus-exit", "result-enter");
  }
  if (bigHit || (milestone && graded.correct)) burstConfetti();
}

async function renderFeedback({ silent = false } = {}) {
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
  const headline = result.correct ? `+${result.delta}` : missResultHeadline(result);
  await swapStage(`
    <div class="result-score ${result.correct ? "hit" : "miss"}">${headline}</div>
    ${result.correct ? "" : `<div class="result-delta">+0 PTS</div>`}
    <p class="answer-line"><b>${escapeHtml(result.answer)}</b></p>
    <p class="fact"><b>Did You Know?</b> ${escapeHtml(result.funFact)}</p>
    <button class="primary-btn" id="next-btn" type="button">NEXT SECTOR</button>
  `);
  setPhase("feedback");
  restoreCockpit();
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
  if (state.mode === "daily") {
    recordDailyCompletion({ mode: "daily", todayNY: state.date || nyToday() });
    saveStore({
      dailyDate: state.date,
      dailyStarted: true,
      dailyProgress: null,
      dailyResult: snapshotResult(state.dailyStats),
    });
  }
  await renderResults();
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

function percentileBarsMarkup(stats) {
  const counts = groupBucketsByPlanet(stats?.buckets);
  const you = playerTierIndex(stats?.score ?? state.score);
  if (counts.every((count) => count <= 0)) counts[you] = 1;
  const peak = Math.max(1, ...counts);
  return PLANET_TIERS.map((tier, index) => {
    const height = Math.max(8, Math.round((counts[index] / peak) * 100));
    const mine = index === you;
    return `<i class="daily-rank-bar${mine ? " you" : ""}" data-tier="${tier.id}" title="${tier.name}" style="--bar:${height}%;--tier:${tier.color}"><b></b>${mine ? `<em class="daily-rank-marker" aria-hidden="true"></em>` : ""}<span>${tier.short}</span></i>`;
  }).join("");
}

function mountPercentileCard(stats) {
  const log = document.querySelector(".flight-log");
  if (!log || state.mode !== "daily" || !stats) return null;
  log.querySelector(".daily-rank")?.remove();
  const card = document.createElement("aside");
  card.className = "daily-rank";
  card.id = "daily-rank";
  card.setAttribute("aria-live", "polite");
  card.innerHTML = `
    <div class="daily-rank-copy">
      <p class="daily-rank-headline" id="daily-rank-headline">${escapeHtml(percentileHeadline(stats, 0))}</p>
    </div>
    <div class="daily-rank-bars" id="daily-rank-bars" role="img" aria-label="Today's score histogram">${percentileBarsMarkup(stats)}</div>
  `;
  const metrics = log.querySelector(".metric-row");
  if (metrics) metrics.after(card);
  else log.appendChild(card);
  log.classList.add("has-percentile");
  return card;
}

function animatePercentileCard(card, stats) {
  if (!card || !stats) return;
  stopPercentileAnim();
  const kicker = card.querySelector("#daily-rank-headline");
  const reduce = prefersReducedMotion();
  const target = betterThanPercent(stats);
  const celebrate = target >= 75;
  card.classList.add("ready");
  if (reduce) {
    if (kicker) kicker.textContent = percentileHeadline(stats, target);
    if (celebrate) card.classList.add("celebrate");
    return;
  }
  const startValue = 0;
  const duration = 900;
  const started = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - started) / duration);
    const eased = easeOutCubic(t);
    const shown = Math.round(startValue + (target - startValue) * eased);
    if (kicker) kicker.textContent = percentileHeadline(stats, shown);
    if (t < 1) state.percentileAnim = requestAnimationFrame(step);
    else {
      state.percentileAnim = null;
      if (kicker) kicker.textContent = percentileHeadline(stats, target);
      if (celebrate) card.classList.add("celebrate");
    }
  };
  state.percentileAnim = requestAnimationFrame(step);
}

async function revealDailyPercentile() {
  if (state.mode !== "daily") return;
  const token = (state.percentileToken += 1);
  const date = state.date;
  const score = state.score;
  let stats = null;
  try {
    stats = await loadDailyStats(date, score);
  } catch {
    stats = null;
  }
  if (token !== state.percentileToken || state.mode !== "daily" || state.phase !== "results") return;
  if (!stats) {
    state.dailyStats = null;
    document.querySelector(".flight-log")?.classList.remove("has-percentile");
    document.getElementById("daily-rank")?.remove();
    return;
  }
  state.dailyStats = stats;
  if (state.mode === "daily") {
    saveStore({
      dailyDate: state.date,
      dailyStarted: true,
      dailyProgress: null,
      dailyResult: snapshotResult(stats),
    });
  }
  await waitForFinaleFlight();
  if (token !== state.percentileToken || state.phase !== "results") return;
  const card = mountPercentileCard(stats);
  requestAnimationFrame(() => animatePercentileCard(card, stats));
}

async function renderResults() {
  stopPercentileAnim();
  const rank = flightRank(state.score);
  const reached = rank.planet;
  const planetLine = reached === "Earth" ? "Earth Orbit" : reached === "Deep Space" ? "Deep Space" : reached;
  const legs = Array.from({ length: 8 }, (_, i) => {
    const row = state.results[i];
    if (!row) return `<i class="leg empty" aria-hidden="true"></i>`;
    const kind = row.correct ? "hit" : "miss";
    const wager = Math.max(10, Math.min(80, Number(row.wager) || 10));
    const label = `${row.category} ${wager} ${row.correct ? "hit" : "miss"}`;
    return `<i class="leg ${kind}" title="${escapeHtml(label)}" aria-label="Round ${i + 1}: ${escapeHtml(label)}">${wager}</i>`;
  }).join("");

  await swapStage(`
    <section class="flight-log">
      <p class="eyebrow">${state.mode === "practice" ? "PRACTICE LOG" : "JOURNEY LOG"}</p>
      <div class="finale-map hud-well" id="finale-map">
        <svg id="solar-svg" viewBox="0 0 360 128" role="img" aria-label="Solar system trajectory" shape-rendering="crispEdges" preserveAspectRatio="xMidYMid meet"></svg>
        <p class="finale-score" id="finale-score">0 / 360</p>
      </div>
      ${flightPortrait(reached)}
      <h2 class="rank-title">${escapeHtml(rank.title)}</h2>
      <p class="rank-cheer">${escapeHtml(rank.cheer)}</p>
      <div class="metric-row">
        <div class="metric"><span>SCORE</span><b>${state.score}</b></div>
        <div class="metric"><span>PLANET</span><b>${escapeHtml(planetLine)}</b></div>
        <div class="metric"><span>LOCKS</span><b>${state.hits}/8</b></div>
      </div>
      ${state.mode === "daily" ? journeyMetaMarkup() : ""}
      <div class="journey" aria-label="Eight round journey">${legs}</div>
      <div class="share-actions">
        <button class="primary-btn" id="share-btn" type="button">Share Journey Log</button>
        <button class="primary-btn share-card-btn" id="share-card-btn" type="button">Share Card</button>
      </div>
      <button class="text-btn" id="again-btn" type="button">Practice another journey</button>
      ${studioFooterHtml(nyToday())}
    </section>
    <button class="answers-hint" id="answers-hint" type="button">Your answers ↓</button>
    ${answerReviewMarkup()}
  `);
  setPhase("results");
  document.getElementById("share-btn").addEventListener("click", shareResult);
  document.getElementById("share-card-btn").addEventListener("click", shareCardResult);
  document.getElementById("again-btn").addEventListener("click", () => {
    els.practiceSheet.classList.remove("hidden");
  });
  document.getElementById("answers-hint")?.addEventListener("click", () => {
    document.getElementById("answer-review")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  els.tray.innerHTML = "";
  renderHeader();
  playFinaleFlight(state.score);
  startJourneyCountdown();
  revealDailyPercentile();
}

function reviewPrompt(row, index) {
  if (row?.prompt) return row.prompt;
  const round = state.board?.rounds?.[index];
  if (round?.question?.prompt && (!row?.category || round.category === row.category)) {
    return round.question.prompt;
  }
  return "";
}

function reviewPlayerAnswer(row) {
  const typed = String(row?.typed || "").trim();
  if (row?.skipped || typed === "(skipped)") return "Skipped";
  if (row?.timedOut || typed === "(timeout)" || !typed) return "No answer";
  return typed;
}

function answerReviewMarkup() {
  const rows = Array.from({ length: 8 }, (_, index) => {
    const row = state.results[index] || {};
    const hit = Boolean(row.correct);
    const difficulty = String(row.difficulty || "").toUpperCase();
    const wager = Math.max(10, Math.min(80, Number(row.wager) || 10));
    return `
      <article class="review-row ${hit ? "hit" : "miss"}" data-round="${index + 1}">
        <header class="review-head">
          <span class="review-mark" aria-hidden="true">${hit ? "✓" : "×"}</span>
          <p class="review-meta">ROUND ${index + 1} · ${escapeHtml(row.category || "")} · ${escapeHtml(difficulty)} · ${wager}</p>
        </header>
        <p class="review-prompt">${escapeHtml(reviewPrompt(row, index))}</p>
        <p class="review-answer"><span>YOU</span> ${escapeHtml(reviewPlayerAnswer(row))}</p>
        <p class="review-correct"><span>ANSWER</span> ${escapeHtml(row.answer || "")}</p>
      </article>
    `;
  }).join("");
  return `
    <section class="answer-review" id="answer-review" aria-label="Your answers">
      <p class="eyebrow">YOUR ANSWERS</p>
      ${rows}
    </section>
  `;
}

function shareNumber() {
  return state.mode === "practice" ? "Practice" : `#${puzzleNumber(state.date)}`;
}

function shareText() {
  const rank = flightRank(state.score);
  const stats = dailyShareStats();
  return buildShareText({
    number: shareNumber(),
    score: state.score,
    rankTitle: rank.title,
    results: state.results,
    topPercent: stats?.topPercent,
    totalPlayers: stats?.totalPlayers,
  });
}

function shareCardData() {
  const rank = flightRank(state.score);
  const stats = dailyShareStats();
  return {
    score: state.score,
    rankTitle: rank.title,
    dateLabel: formatDisplayDate(state.date),
    results: state.results,
    topPercent: stats?.topPercent,
    totalPlayers: stats?.totalPlayers,
  };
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

async function shareCardResult() {
  const btn = document.getElementById("share-card-btn");
  try {
    const outcome = await shareJourneyCard(shareCardData());
    if (btn && outcome === "downloaded") btn.textContent = "Saved";
    if (btn && outcome === "shared") btn.textContent = "Shared";
  } catch {
    if (btn) btn.textContent = "Save Card";
    try {
      const { blob } = await renderShareCardBlob(shareCardData());
      downloadShareCard(blob);
      if (btn) btn.textContent = "Saved";
    } catch {
      showToast("Share card unavailable");
    }
  }
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function todayHasSavedRun(store = loadDailyStore(), date = nyToday()) {
  const normalized = normalizeDailyStore(store, date);
  if (normalized.dailyDate && normalized.dailyDate !== date) return false;
  if (sameDayResult(normalized.dailyResult, date)) return true;
  if (normalized.dailyStarted && (!normalized.dailyDate || normalized.dailyDate === date)) return true;
  const progress = sameDayProgress(normalized.dailyProgress, date);
  if (progress?.date === date || progress?.started) return true;
  const results = progress?.results;
  return Array.isArray(results) && results.length > 0;
}

function markDailyStarted() {
  const date = nyToday();
  const existing = loadDailyStore(date);
  saveStore({
    dailyDate: date,
    dailyStarted: true,
    dailyResult: sameDayResult(existing.dailyResult, date) ? existing.dailyResult : null,
    dailyProgress: sameDayProgress(existing.dailyProgress, date),
  });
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
    if (state.pageHidden) {
      state.rocketFollowRaf = 0;
      return;
    }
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
  syncReplayTourButton();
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
  setPhase("category");
  hideLaunchpad();
  persistDailyProgress();
  maybeStartFtue();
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

function restoredQuestionRemaining(saved) {
  const difficulty = state.lockedDifficulty || currentRound()?.difficulty;
  const limit = Number(saved?.questionLimitMs) || activeLimit(difficulty);
  const deadlineAt = Number(saved?.questionDeadlineAt) || 0;
  if (deadlineAt > 0) return Math.max(0, deadlineAt - Date.now());
  if (Number.isFinite(Number(saved?.questionRemainingMs)) && saved.questionRemainingMs !== "") {
    const snap = Math.max(0, Number(saved.questionRemainingMs) || 0);
    if (saved.questionStartedAt) return snap;
  }
  const elapsed = state.questionStartedAt ? Date.now() - state.questionStartedAt : 0;
  if (!state.questionStartedAt && (saved?.phase === "spinning" || !saved?.questionStartedAt)) return limit;
  return Math.max(0, limit - elapsed);
}

function startDaily() {
  state.hydrating = true;
  const store = loadDailyStore();
  state.mode = "daily";
  state.date = nyToday();
  if (sameDayResult(store.dailyResult, state.date)) {
    hideLaunchpad();
    restoreFinished(store.dailyResult);
    state.hydrating = false;
    return;
  }
  state.board = buildBoard({ date: state.date, bank: QUESTIONS });
  resetRun();
  buildReelIdle();
  const progress = sameDayProgress(store.dailyProgress, state.date);
  if (progress && (store.dailyStarted || (Array.isArray(progress.results) && progress.results.length) || progress.phase)) {
    hideLaunchpad();
    restoreDailyProgress(progress).finally(() => {
      state.hydrating = false;
      persistDailyProgress();
    });
    return;
  }
  renderCategory();
  state.hydrating = false;
  if (todayHasSavedRun(store, state.date)) {
    hideLaunchpad();
    persistDailyProgress();
    maybeStartFtue();
  } else showLaunchpad();
}

async function restoreDailyProgress(saved) {
  const progress = sameDayProgress(saved, state.date);
  if (!progress) {
    renderCategory();
    maybeStartFtue();
    return;
  }
  state.roundIndex = Math.max(0, Math.min(7, Number(progress.roundIndex) || 0));
  state.selectedChip = progress.selectedChip ?? null;
  state.usedChips = Array.isArray(progress.usedChips) ? progress.usedChips : [];
  state.score = Number(progress.score) || 0;
  state.displayScore = Number(progress.displayScore ?? progress.score) || 0;
  state.hits = Number(progress.hits) || 0;
  state.results = Array.isArray(progress.results) ? progress.results : [];
  state.spunCount = Number(progress.spunCount) || 0;
  state.lockedDifficulty = progress.lockedDifficulty || null;
  state.questionStartedAt = Number(progress.questionStartedAt) || 0;
  state.questionLimitMs = Number(progress.questionLimitMs) || 0;
  state.solarLitScore = null;
  renderHeader();
  const phase = progress.phase || "category";
  const answeredCurrent = state.results.length > state.roundIndex;
  if (state.results.length >= 8 || phase === "results") {
    await finishGame();
    return;
  }
  if (answeredCurrent || ((phase === "feedback" || phase === "ascent") && state.results.length)) {
    state.displayScore = state.score;
    if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
    await renderFeedback({ silent: true });
    return;
  }
  if (phase === "question" || phase === "spinning") {
    if (state.selectedChip == null && state.results.length === state.roundIndex) {
      state.lockedDifficulty = null;
      renderCategory();
      maybeStartFtue();
      return;
    }
    if (state.spunCount <= state.roundIndex) state.spunCount = state.roundIndex + 1;
    if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
    const remaining = restoredQuestionRemaining(progress);
    await startQuestion(remaining, { keepStart: true });
    return;
  }
  state.lockedDifficulty = null;
  renderCategory();
  maybeStartFtue();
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
  maybeStartFtue();
}

function restoreFinished(saved) {
  if (!sameDayResult(saved, state.date)) {
    state.board = buildBoard({ date: state.date, bank: QUESTIONS });
    resetRun();
    buildReelIdle();
    renderCategory();
    showLaunchpad();
    return;
  }
  state.score = saved.score;
  state.displayScore = saved.score;
  state.hits = saved.hits;
  state.results = saved.results;
  state.board = buildBoard({ date: state.date, bank: QUESTIONS });
  state.roundIndex = 7;
  state.spunCount = 8;
  state.solarLitScore = null;
  state.dailyStats = saved.stats && saved.stats.totalPlayers ? saved.stats : null;
  recordDailyCompletion({ mode: "daily", todayNY: state.date || nyToday() });
  renderResults();
}

function resetRun() {
  if (state.shipAnim) cancelAnimationFrame(state.shipAnim);
  stopAscent();
  stopFinaleFlight();
  stopPercentileAnim();
  stopJourneyCountdown();
  state.percentileToken += 1;
  state.dailyStats = null;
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
  state.questionLimitMs = 0;
  stopVoice();
}

function goHome() {
  els.practiceSheet.classList.add("hidden");
  closeHelp();
  closeBeforeAfterHelp();
  stopAscent();
  setKeyboardMode(false);
  hideLaunchpad();
  stopVoice();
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
  if (state.confettiRaf) cancelAnimationFrame(state.confettiRaf);
  function draw() {
    if (state.pageHidden) {
      state.confettiRaf = 0;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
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
    if (frames < 64) state.confettiRaf = requestAnimationFrame(draw);
    else {
      state.confettiRaf = 0;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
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
  const muted = isMuted();
  els.muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
  els.muteBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
  els.muteBtn.classList.toggle("muted", muted);
  els.muteBtn.querySelector(".speaker-on")?.classList.toggle("hidden", muted);
  els.muteBtn.querySelector(".speaker-off")?.classList.toggle("hidden", !muted);
}

function ftueSeen() {
  try {
    return localStorage.getItem(FTUE_KEY) === "1";
  } catch {
    return true;
  }
}

function markFtueSeen() {
  try {
    localStorage.setItem(FTUE_KEY, "1");
  } catch {
    // Private mode can block storage; the tour still closes.
  }
}

function closeHelp() {
  els.helpSheet?.classList.add("hidden");
}

function closeBeforeAfterHelp() {
  els.baHelpSheet?.classList.add("hidden");
}

function openBeforeAfterHelp() {
  if (state.phase !== "category") return;
  closeHelp();
  els.practiceSheet.classList.add("hidden");
  els.baHelpSheet?.classList.remove("hidden");
}

function journeyMetaMarkup() {
  const streak = readStreak();
  return `
      <div class="journey-meta" id="journey-meta">
        <p class="streak-line" id="streak-line">${escapeHtml(streakLine(streak))}</p>
        <p class="next-journey" id="next-journey">NEXT JOURNEY IN ${formatCountdown(msUntilNextNyMidnight())}</p>
      </div>
  `;
}

function stopJourneyCountdown() {
  if (state.countdownTimer) {
    clearInterval(state.countdownTimer);
    state.countdownTimer = null;
  }
}

function tickJourneyCountdown() {
  const node = document.getElementById("next-journey");
  if (!node) {
    stopJourneyCountdown();
    return;
  }
  node.textContent = `NEXT JOURNEY IN ${formatCountdown(msUntilNextNyMidnight())}`;
}

function startJourneyCountdown() {
  stopJourneyCountdown();
  if (state.mode !== "daily" || state.phase !== "results") return;
  tickJourneyCountdown();
  state.countdownTimer = setInterval(tickJourneyCountdown, 1000);
}

function ftueTargetVisible(node) {
  if (!node) return false;
  const style = getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = node.getBoundingClientRect();
  return rect.width > 8 && rect.height > 8;
}

function canStartFtue() {
  if (state.phase !== "category") return false;
  if (!els.launchpad?.classList.contains("hidden")) return false;
  return ftueTargetVisible(els.stage)
    && ftueTargetVisible(document.getElementById("radar"))
    && ftueTargetVisible(els.tray);
}

function syncReplayTourButton() {
  if (!els.replayTour) return;
  const allowed = canStartFtue();
  els.replayTour.hidden = !allowed;
  els.replayTour.classList.toggle("hidden", !allowed);
}

function openHelp() {
  closeBeforeAfterHelp();
  els.practiceSheet.classList.add("hidden");
  syncReplayTourButton();
  els.helpSheet.classList.remove("hidden");
}

function maybeStartFtue() {
  if (state.ftueActive || ftueSeen()) return;
  if (!canStartFtue()) return;
  startFtue();
}

function startFtue() {
  if (!canStartFtue()) return;
  closeHelp();
  closeBeforeAfterHelp();
  state.ftueActive = true;
  state.ftueIndex = 0;
  document.body.classList.add("ftue-active");
  if (!els.tray.children.length) renderTray(false);
  els.ftue.classList.remove("hidden");
  renderFtueStep();
}

function endFtue() {
  state.ftueActive = false;
  document.body.classList.remove("ftue-active");
  els.ftue.classList.add("hidden");
  markFtueSeen();
}

function renderFtueStep() {
  const step = FTUE_STEPS[state.ftueIndex];
  if (!step) {
    endFtue();
    return;
  }
  els.ftueStep.textContent = `Step ${state.ftueIndex + 1} of 3`;
  els.ftueTitle.textContent = step.title;
  els.ftueCopy.innerHTML = step.key
    ? `${escapeHtml(step.body)} ${DIFFICULTY_KEY_MARKUP}`
    : escapeHtml(step.body);
  els.ftueNext.textContent = state.ftueIndex >= FTUE_STEPS.length - 1 ? "Done" : "Next";
  requestAnimationFrame(() => {
    placeFtue();
    requestAnimationFrame(placeFtue);
  });
}

function placeFtue() {
  if (!state.ftueActive) return;
  const step = FTUE_STEPS[state.ftueIndex];
  const target = step ? document.querySelector(step.target) : null;
  if (!target || !els.ftue) return;
  target.scrollIntoView({ block: "nearest", inline: "nearest" });
  const rect = target.getBoundingClientRect();
  const root = els.ftue.getBoundingClientRect();
  const originLeft = root.left;
  const originTop = root.top;
  const vw = root.width || window.innerWidth;
  const vh = root.height || window.innerHeight;
  const localLeft = rect.left - originLeft;
  const localTop = rect.top - originTop;
  const localRight = rect.right - originLeft;
  const localBottom = rect.bottom - originTop;
  const margin = 8;
  const pad = 5;
  let ringLeft = Math.max(margin, localLeft - pad);
  let ringTop = Math.max(margin, localTop - pad);
  let ringRight = Math.min(vw - margin, localRight + pad);
  let ringBottom = Math.min(vh - margin, localBottom + pad);
  if (ringRight - ringLeft < 24) ringRight = Math.min(vw - margin, ringLeft + 24);
  if (ringBottom - ringTop < 24) ringBottom = Math.min(vh - margin, ringTop + 24);

  els.ftueRing.style.left = `${ringLeft}px`;
  els.ftueRing.style.top = `${ringTop}px`;
  els.ftueRing.style.width = `${Math.max(24, ringRight - ringLeft)}px`;
  els.ftueRing.style.height = `${Math.max(24, ringBottom - ringTop)}px`;

  const boxW = Math.min(336, vw - margin * 2);
  els.ftueBox.style.width = `${boxW}px`;
  const boxH = els.ftueBox.offsetHeight || 150;
  const gap = 14;
  const spaceBelow = vh - ringBottom - gap;
  const spaceAbove = ringTop - gap;
  const placeBelow = spaceBelow >= boxH || spaceBelow >= spaceAbove;
  let boxTop = placeBelow ? ringBottom + gap : ringTop - gap - boxH;
  boxTop = Math.max(margin, Math.min(vh - boxH - margin, boxTop));
  const center = localLeft + rect.width / 2;
  let boxLeft = center - boxW / 2;
  boxLeft = Math.max(margin, Math.min(vw - boxW - margin, boxLeft));
  els.ftueBox.style.left = `${boxLeft}px`;
  els.ftueBox.style.top = `${boxTop}px`;

  const arrowX = Math.max(margin + 12, Math.min(vw - margin - 12, center));
  els.ftueArrow.classList.toggle("up", placeBelow);
  els.ftueArrow.classList.toggle("down", !placeBelow);
  els.ftueArrow.style.left = `${arrowX - 8}px`;
  els.ftueArrow.style.top = placeBelow ? `${ringBottom + 2}px` : `${Math.max(margin, ringTop - 12)}px`;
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
    if (btn.classList.contains("fuel") || btn.id === "liftoff-btn" || btn.id === "ascent-continue") return;
    hardwareClick();
  });
  els.liftoffBtn.addEventListener("pointerdown", () => {
    unlockAudio();
  });
  els.liftoffBtn.addEventListener("click", () => {
    beginLiftoff();
  });
  els.practiceBtn.addEventListener("click", () => {
    closeHelp();
    closeBeforeAfterHelp();
    els.practiceSheet.classList.remove("hidden");
  });
  els.closePractice.addEventListener("click", () => {
    els.practiceSheet.classList.add("hidden");
    if (state.mode === "practice") startDaily();
  });
  els.infoBtn.addEventListener("click", openHelp);
  els.helpClose.addEventListener("click", closeHelp);
  els.helpSheet.addEventListener("click", (event) => {
    if (event.target === els.helpSheet) closeHelp();
  });
  els.baHelpClose?.addEventListener("click", closeBeforeAfterHelp);
  els.baHelpSheet?.addEventListener("click", (event) => {
    if (event.target === els.baHelpSheet) closeBeforeAfterHelp();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (els.baHelpSheet && !els.baHelpSheet.classList.contains("hidden")) {
      closeBeforeAfterHelp();
    }
  });
  els.replayTour.addEventListener("click", () => {
    closeHelp();
    startFtue();
  });
  els.ftueNext.addEventListener("click", () => {
    if (state.ftueIndex >= FTUE_STEPS.length - 1) endFtue();
    else {
      state.ftueIndex += 1;
      renderFtueStep();
    }
  });
  els.ftueSkip.addEventListener("click", endFtue);
  els.homeLogo.addEventListener("click", goHome);
  window.addEventListener("resize", () => {
    scheduleViewport();
    if (state.ftueActive) placeFtue();
  });
  window.addEventListener("orientationchange", scheduleViewport);
  window.addEventListener("scroll", () => {
    if (state.phase === "question") lockQuestionViewport(true);
  }, { passive: true });
  window.addEventListener("pagehide", persistDailyProgress);
  window.addEventListener("pagehide", pauseGameplay);
  window.addEventListener("beforeunload", persistDailyProgress);
  window.addEventListener("pageshow", resumeGameplay);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      persistDailyProgress();
      pauseGameplay();
    } else {
      resumeGameplay();
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleViewport);
    window.visualViewport.addEventListener("scroll", scheduleViewport);
  }
  document.addEventListener("focusin", (event) => {
    if (event.target?.id === "answer-input") {
      updateViewport();
      lockQuestionViewport(true);
      const gen = (state.keyboardFollowGen += 1);
      let frames = 0;
      const followKeyboard = () => {
        if (gen !== state.keyboardFollowGen || state.pageHidden) return;
        updateViewport();
        frames += 1;
        if (frames < 24) requestAnimationFrame(followKeyboard);
      };
      requestAnimationFrame(followKeyboard);
    }
  });
  document.addEventListener("focusout", () => {
    setTimeout(updateViewport, 40);
    lockQuestionViewport(state.phase === "question");
  });
}

function pauseGameplay() {
  if (state.pageHidden) return;
  state.pageHidden = true;
  document.body.classList.add("page-hidden");
  pauseAudio();
  if (state.timerId) {
    cancelAnimationFrame(state.timerId);
    state.timerId = null;
    state.timerPaused = state.phase === "question";
  }
  if (state.ascentAnim) {
    cancelAnimationFrame(state.ascentAnim);
    state.ascentAnim = null;
  }
  if (state.finaleAnim) {
    cancelAnimationFrame(state.finaleAnim);
    state.finaleAnim = null;
    state.finalePaused = true;
  }
  if (state.rocketFollowRaf) stopRocketFollow();
  if (state.confettiRaf) {
    cancelAnimationFrame(state.confettiRaf);
    state.confettiRaf = 0;
  }
  if (state.viewportRaf) {
    cancelAnimationFrame(state.viewportRaf);
    state.viewportRaf = 0;
  }
  state.keyboardFollowGen += 1;
}

function resumeGameplay() {
  const wasHidden = state.pageHidden;
  state.pageHidden = false;
  document.body.classList.remove("page-hidden");
  resumeAudio();
  if (!wasHidden && !state.timerPaused) {
    updateViewport();
    return;
  }
  if (state.timerPaused || (state.phase === "question" && !state.timerId && !state.answerLocked)) {
    resumeQuestionTimer();
  }
  if (state.ascentPaused) {
    const resume = state.ascentPaused;
    state.ascentPaused = null;
    resume();
  }
  if (state.spinPaused) {
    const resume = state.spinPaused;
    state.spinPaused = null;
    resume();
  }
  if (state.finalePaused && state.phase === "results") {
    state.finalePaused = false;
    state.displayScore = state.score;
    state.thrusting = false;
    const svg = solarSvg();
    if (svg) applyFlightProgress(svg, state.score, { thrusting: false });
    setFinaleTicker(state.score);
  }
  updateViewport();
}

initHaptics();
initAudio();
renderPracticeDays();
bindChrome();
updateViewport();
syncReplayTourButton();
startDaily();
