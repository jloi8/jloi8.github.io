import { QUESTIONS } from "./questions.js";
import { resolveAnswer, timeoutAnswer } from "./grade.js";
import { sharePlanetIndex, sharePlanetTrack, shareWagerGrid } from "./share.js";
import {
  CHIPS,
  RAMPS,
  approachingPlanet,
  buildBoard,
  crossedMilestone,
  flightRank,
  formatDisplayDate,
  nyToday,
  PLANETS,
  planetReached,
  practiceSeed,
  puzzleNumber,
  questionLimitMs,
  remainingAfter,
} from "./board.js";
import { radarMarkup, signalDot, SIGNALS } from "./icons.js";
import { ascentRocketMarkup, launchpadSceneMarkup, launchRocketMarkup, liftoffFxMarkup } from "./launchpad.js";
import { applyFlightProgress, ascentPlanetMarkup, flightPortrait, planetBadgeMarkup, solarSystemMarkup } from "./planets.js";
import {
  chipSlam,
  hardwareClick,
  initAudio,
  isMuted,
  playFailure,
  playFanfare,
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
const FTUE_KEY = "plutonium_ftue_seen_v1";
const SPIN_MS = 2000;
const LAND_HOLD_MS = 750;
const VOICE_UNAVAILABLE = "Voice input unavailable on this browser";
const MIC_MARKUP = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><rect x="6" y="1" width="4" height="7" fill="currentColor"/><rect x="5" y="2" width="1" height="5" fill="currentColor"/><rect x="10" y="2" width="1" height="5" fill="currentColor"/><rect x="4" y="6" width="1" height="3" fill="currentColor"/><rect x="11" y="6" width="1" height="3" fill="currentColor"/><rect x="5" y="9" width="6" height="1" fill="currentColor"/><rect x="7" y="10" width="2" height="2" fill="currentColor"/><rect x="5" y="12" width="6" height="1" fill="currentColor"/></svg>`;
const FTUE_STEPS = [
  {
    target: ".stage",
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
    body: "Your wager spins the radar — Easy (25s), Medium (30s), or Hard (35s) — and launches the question.",
  },
];

const els = {
  dayLabel: document.getElementById("day-label"),
  counts: document.getElementById("counts"),
  reelWindow: document.getElementById("reel-window"),
  reelStrip: document.getElementById("reel-strip"),
  roundLabel: document.getElementById("round-label"),
  scoreLabel: document.getElementById("score-label"),
  planetLabel: document.getElementById("planet-label"),
  stage: document.getElementById("stage"),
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
  milestone: document.getElementById("milestone"),
  homeLogo: document.getElementById("home-logo"),
  launchpad: document.getElementById("launchpad"),
  launchScene: document.getElementById("launch-scene"),
  launchDate: document.getElementById("launch-date"),
  launchRocketLayer: document.getElementById("launch-rocket-layer"),
  liftoffBtn: document.getElementById("liftoff-btn"),
  liftoffFx: document.getElementById("liftoff-fx"),
  ascent: document.getElementById("ascent"),
  ascentSky: document.getElementById("ascent-sky"),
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
  ftueActive: false,
  ftueIndex: 0,
  milestoneTimer: null,
  recognition: null,
  listening: false,
  toastTimer: null,
  ascentAnim: null,
  ascentAborted: false,
  ascentFrameResolve: null,
  ascentContinue: null,
  finaleAnim: null,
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
      phase: state.phase === "spinning" ? "question" : state.phase === "ascent" ? "feedback" : state.phase,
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
      questionLimitMs: state.questionLimitMs || 0,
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

function solarSvg() {
  return document.getElementById("solar-svg");
}

function ensureSolar(litScore = state.score) {
  const svg = solarSvg();
  if (!svg) return;
  const needsDeep = litScore >= 361 || state.displayScore >= 361;
  if (state.solarLitScore === null || needsDeep !== (state.solarLitScore >= 361) || !svg.querySelector("#orbit-path")) {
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
  renderCounts();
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
  if (shown >= 361) return { pct: 100, label: "DEEP SPACE" };
  if (shown >= 360) return { pct: 100, label: "360 / 360 PLUTO" };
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
    const step = (now) => {
      if (state.ascentAborted) {
        state.ascentAnim = null;
        finish(false);
        return;
      }
      const t = duration <= 0 ? 1 : Math.min(1, (now - start) / duration);
      onFrame(t);
      if (t < 1) state.ascentAnim = requestAnimationFrame(step);
      else {
        state.ascentAnim = null;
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
  const frameResolve = state.ascentFrameResolve;
  state.ascentFrameResolve = null;
  frameResolve?.(false);
  cancelAscentContinue("cancelled");
  document.body.classList.remove("ascent-active", "ascent-crossfade");
  els.ascent?.classList.add("hidden");
  els.ascent?.classList.remove("leaving", "entering", "holding", "waiting", "miss");
  els.ascent?.setAttribute("aria-hidden", "true");
  setAscentBeat("idle");
  if (els.ascentSky) els.ascentSky.style.transform = "";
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
  renderAscentHud(from, climbing ? from : to, wager);
  els.ascent.classList.remove("hidden", "leaving", "holding", "waiting", "miss");
  els.ascent.classList.add("entering");
  els.ascent.setAttribute("aria-hidden", "false");
  document.body.classList.add("ascent-active");
  setPhase("ascent");
}

async function holdAscentCheckpoint(milestone) {
  setAscentBeat("hold");
  els.ascent.classList.add("holding");
  els.ascentRocket.classList.remove("climbing");
  els.ascentRocket.classList.add("cruising");
  if (milestone) {
    showAscentPlanet(milestone);
    showAscentMilestone(milestone);
    playFanfare();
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
    renderAscentHud(from, from + (to - from) * eased, wager);
  });
  if (!climbed || state.ascentAborted) return "cancelled";

  await holdAscentCheckpoint(milestone);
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

function showMilestone(milestone) {
  if (state.milestoneTimer) {
    clearTimeout(state.milestoneTimer);
    state.milestoneTimer = null;
  }
  if (!milestone) {
    els.milestone.classList.add("hidden");
    els.milestone.innerHTML = "";
    return;
  }
  els.milestone.innerHTML = `
    <div class="milestone-banner">
      ${planetBadgeMarkup(milestone.name)}
      <div class="milestone-copy">
        <span>CHECKPOINT</span>
        <strong>${escapeHtml(milestone.text)}</strong>
      </div>
      <i class="ms-spark s1" aria-hidden="true"></i>
      <i class="ms-spark s2" aria-hidden="true"></i>
      <i class="ms-spark s3" aria-hidden="true"></i>
    </div>
  `;
  els.milestone.classList.remove("hidden");
  state.milestoneTimer = setTimeout(() => {
    els.milestone.classList.add("hidden");
    state.milestoneTimer = null;
  }, 1700);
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
  const roundedHeight = Math.round(height);
  const roundedOffset = Math.round(offset);
  document.documentElement.style.setProperty("--vvh", `${roundedHeight}px`);
  document.documentElement.style.setProperty("--vv-top", `${roundedOffset}px`);
  document.documentElement.style.setProperty("--vv-height", `${roundedHeight}px`);
  document.documentElement.style.setProperty("--vv-offset-top", `${roundedOffset}px`);
  const keyboardDelta = Boolean(vv && window.innerHeight - vv.height > 80);
  const compactQuestion = state.phase === "question" && roundedHeight <= 500;
  const tightQuestion = state.phase === "question" && roundedHeight <= 400;
  document.body.classList.toggle("vv-compact", compactQuestion);
  document.body.classList.toggle("vv-tight", tightQuestion);
  setKeyboardMode((keyboardDelta || compactQuestion) && state.phase === "question");
  if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
  placeLaunchRocket();
  if (state.ftueActive) placeFtue();
  placeBeforeAfterHelp();
}

async function swapStage(html) {
  els.stage.classList.add("switching");
  await wait(120);
  els.stage.innerHTML = html;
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
  const heading = els.stage?.querySelector(".sector-heading");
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
  els.stage.innerHTML = categoryStageMarkup(round, { withHelp: true });
  bindBeforeAfterHelp();
  renderTray(true);
  renderHeader();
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
  state.lockedDifficulty = currentRound().difficulty;
  persistDailyProgress();
  setReelLocked(false);
  renderTray(false);
  const round = currentRound();
  closeBeforeAfterHelp();
  await swapStage(categoryStageMarkup(round));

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
      </div>
      <p class="listen-note hidden" id="listen-note">Listening...</p>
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

function startTimer(remainingMs, limitMs) {
  stopTimer();
  const limit = Math.max(250, Number(limitMs) || state.questionLimitMs || activeLimit(state.lockedDifficulty));
  const leftMs = Math.max(0, Number(remainingMs) || 0);
  state.questionLimitMs = limit;
  state.deadline = performance.now() + leftMs;
  if (!state.questionStartedAt) state.questionStartedAt = Date.now() - (limit - leftMs);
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
  state.timerId = requestAnimationFrame(tick);
}

function stopTimer() {
  if (state.timerId) cancelAnimationFrame(state.timerId);
  state.timerId = null;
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
        await renderFeedback(milestone, { silent: true });
        els.stage.classList.remove("focus-exit", "result-enter");
      }
      return;
    }
  } else {
    playFailure();
    hapticMiss();
    state.displayScore = state.score;
    await fadeOutQuestionCard();
    const missOutcome = await playMissDrift({ from: before });
    if (missOutcome === "cancelled") {
      if (state.phase === "ascent" && state.results.length) {
        state.displayScore = state.score;
        await renderFeedback(milestone, { silent: true });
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
  await renderFeedback(milestone, { silent: true });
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
  const headline = result.correct ? `+${result.delta}` : missResultHeadline(result);
  await swapStage(`
    <div class="result-score ${result.correct ? "hit" : "miss"}">${headline}</div>
    ${result.correct ? "" : `<div class="result-delta">+0 PTS</div>`}
    ${result.fuzzy ? `<div class="badge">Close spelling accepted</div>` : ""}
    <p class="answer-line"><b>${escapeHtml(result.answer)}</b></p>
    <p class="fact"><b>Did You Know?</b> ${escapeHtml(result.funFact)}</p>
    <button class="primary-btn" id="next-btn" type="button">${last ? "JOURNEY LOG" : "NEXT SECTOR"}</button>
  `);
  setPhase("feedback");
  restoreCockpit();
  if (milestone && !silent) {
    showMilestone(milestone);
    playFanfare();
    burstConfetti();
  } else if (milestone && silent) {
    showMilestone(milestone);
  }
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
  showMilestone(null);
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

async function renderResults(_stats) {
  const rank = flightRank(state.score);
  const reached = rank.planet;
  const planetLine = reached === "Earth" ? "Earth Orbit" : reached === "Deep Space" ? "Deep Space" : reached;
  const legs = Array.from({ length: 8 }, (_, i) => {
    const row = state.results[i];
    if (!row) return `<i class="leg empty" aria-hidden="true"></i>`;
    const kind = row.correct ? `hit ${row.difficulty}` : "miss";
    const label = `${row.category} ${row.correct ? `+${Math.max(0, row.delta)}` : "+0"}`;
    return `<i class="leg ${kind}" title="${escapeHtml(label)}" aria-label="Round ${i + 1}: ${escapeHtml(label)}"></i>`;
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
      <div class="journey" aria-label="Eight round journey">${legs}</div>
      <button class="primary-btn" id="share-btn" type="button">Share Journey Log</button>
      <button class="text-btn" id="again-btn" type="button" style="display:block;margin:12px auto 0">Practice another journey</button>
    </section>
  `);
  setPhase("results");
  document.getElementById("share-btn").addEventListener("click", shareResult);
  document.getElementById("again-btn").addEventListener("click", () => {
    els.practiceSheet.classList.remove("hidden");
  });
  els.tray.innerHTML = "";
  renderHeader();
  playFinaleFlight(state.score);
}

function shareText() {
  const rank = flightRank(state.score);
  const number = state.mode === "practice" ? "Practice" : `#${puzzleNumber(state.date)}`;
  return [
    `🔭 Plutonium ${number} · ${state.score}/360`,
    rank.title,
    sharePlanetTrack(sharePlanetIndex(state.score)),
    ...shareWagerGrid(state.results),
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
  if (todayHasSavedRun(store, state.date)) {
    hideLaunchpad();
    maybeStartFtue();
  } else showLaunchpad();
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
  state.questionLimitMs = Number(saved.questionLimitMs) || 0;
  state.solarLitScore = null;
  renderHeader();
  const phase = saved.phase || "category";
  if (phase === "feedback" && state.results.length) {
    if (state.lockedDifficulty) lockReel(state.lockedDifficulty);
    await renderFeedback(null, { silent: true });
    return;
  }
  if (phase === "question" || phase === "spinning") {
    const difficulty = state.lockedDifficulty || currentRound()?.difficulty;
    const limit = activeLimit(difficulty);
    const elapsed = state.questionStartedAt ? Date.now() - state.questionStartedAt : 0;
    const remaining = Math.max(0, limit - elapsed);
    await startQuestion(remaining || 1, { keepStart: true });
    return;
  }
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
  stopAscent();
  stopFinaleFlight();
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
  showMilestone(null);
}

function goHome() {
  els.practiceSheet.classList.add("hidden");
  closeHelp();
  closeBeforeAfterHelp();
  els.milestone.classList.add("hidden");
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

function openHelp() {
  closeBeforeAfterHelp();
  els.practiceSheet.classList.add("hidden");
  els.helpSheet.classList.remove("hidden");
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

function maybeStartFtue() {
  if (state.ftueActive || ftueSeen()) return;
  if (state.phase !== "category") return;
  if (!els.launchpad.classList.contains("hidden")) return;
  startFtue();
}

function startFtue() {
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
  els.ftueCopy.textContent = step.body;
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
  if (!target) return;
  target.scrollIntoView({ block: "nearest", inline: "nearest" });
  const rect = target.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 8;
  const pad = 5;
  let ringLeft = Math.max(margin, rect.left - pad);
  let ringTop = Math.max(margin, rect.top - pad);
  let ringRight = Math.min(vw - margin, rect.right + pad);
  let ringBottom = Math.min(vh - margin, rect.bottom + pad);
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
  const center = rect.left + rect.width / 2;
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
    if (state.phase === "launchpad" || state.phase === "liftoff" || state.phase === "question") return;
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
      let frames = 0;
      const followKeyboard = () => {
        updateViewport();
        frames += 1;
        if (frames < 24) requestAnimationFrame(followKeyboard);
      };
      requestAnimationFrame(followKeyboard);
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
