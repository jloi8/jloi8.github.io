import { cowboySvg, coinStackSvg, logoSvg, mesaSvg, saloonDoorsSvg } from "./sprites.js";
import { buildDailyParlay, buildPracticeParlay, formatNyDate, nyToday, parlayNumber } from "./daily.js";
import {
  MULTIPLIERS,
  STARTING_STAKE,
  answerLeg,
  answerWhatIf,
  bustLostLabel,
  bustStamp,
  canPeekRemaining,
  canReorderLegs,
  cashOut,
  coinStackLevel,
  continueAfterReveal,
  continueWhatIf,
  createRun,
  currentLeg,
  formatGold,
  hitGain,
  hydrateRun,
  moveLeg,
  potBeforeHit,
  previewNext,
  rankForPayout,
  resultHeadline,
  rideIt,
  rideRiskCopy,
  slipLegs,
  slipTeaserLine,
  startRun,
  startWhatIf,
  whatIfCurrentLeg,
  whatIfVerdict,
  whatIfVerdictKind,
} from "./game.js";
import {
  addBankroll,
  nextParlayLabel,
  readBankroll,
  readStreak,
  recordDailyCompletion,
  streakLine,
} from "./streak.js";
import { studioFooterHtml } from "./studio.js";
import { buildShareText } from "./share.js";
import {
  challengeBanner,
  challengeVerdict,
  challengeVerdictKind,
  parseChallenge,
} from "./challenge.js";
import { SHARE_CARD_FILENAME, canvasToBlob, renderShareCard } from "./share-card.js";
import {
  PAYOUT_BARS,
  betterThanPercent,
  groupBucketsByPayout,
  loadDailyStats,
  payoutBarIndex,
  percentileHeadline,
  shareTopLine,
} from "./api.js";
import {
  bindAudioUnlock,
  isMuted,
  sfxBust,
  sfxCashout,
  sfxClick,
  sfxCoin,
  sfxSuspense,
  toggleMute,
  unlockAudio,
} from "./audio.js?v=20261230a";

const DAILY_KEY = "parlay_daily_v1";
const FTUE_KEY = "parlay_ftue_v1";
const SUSPENSE_MS = 500;

const els = {
  app: document.getElementById("app"),
  stage: document.getElementById("stage"),
  status: document.getElementById("status-line"),
  logo: document.getElementById("home-logo"),
  practiceBtn: document.getElementById("practice-btn"),
  muteBtn: document.getElementById("mute-btn"),
  infoBtn: document.getElementById("info-btn"),
  helpSheet: document.getElementById("help-sheet"),
  helpClose: document.getElementById("help-close"),
  practiceSheet: document.getElementById("practice-sheet"),
  practiceStart: document.getElementById("practice-start"),
  practiceClose: document.getElementById("close-practice"),
  toast: document.getElementById("toast"),
  ftue: document.getElementById("ftue"),
  ftueStep: document.getElementById("ftue-step"),
  ftueTitle: document.getElementById("ftue-title"),
  ftueCopy: document.getElementById("ftue-copy"),
  ftueNext: document.getElementById("ftue-next"),
  ftueSkip: document.getElementById("ftue-skip"),
  shareCanvas: document.getElementById("share-canvas"),
  brandMark: document.getElementById("brand-mark"),
  saloonFloor: document.getElementById("saloon-floor"),
  mesaSil: document.getElementById("mesa-sil"),
  saloonDoors: document.getElementById("saloon-doors"),
  coinStack: document.getElementById("coin-stack"),
};

const state = {
  mode: "daily",
  date: nyToday(),
  run: null,
  whatIf: null,
  practiceToken: 1,
  ftueStep: 0,
  ftueActive: false,
  revealTimer: 0,
  countdownTimer: 0,
  suspense: null,
  dailyStats: null,
  percentileToken: 0,
  percentileAnim: 0,
  challenge: null,
};

function loadDailyStore() {
  try {
    return JSON.parse(localStorage.getItem(DAILY_KEY) || "null");
  } catch {
    return null;
  }
}

function saveDailyStore(run) {
  if (!run || run.mode !== "daily") return;
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(run));
  } catch {
    // ignore
  }
}

function ftueDone() {
  try {
    return localStorage.getItem(FTUE_KEY) === "1";
  } catch {
    return false;
  }
}

function markFtueDone() {
  try {
    localStorage.setItem(FTUE_KEY, "1");
  } catch {
    // ignore
  }
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove("hidden");
  clearTimeout(toast.tid);
  toast.tid = setTimeout(() => els.toast.classList.add("hidden"), 1800);
}

function updateViewport() {
  const vv = window.visualViewport;
  const height = vv ? vv.height : window.innerHeight;
  const offset = vv ? vv.offsetTop : 0;
  document.documentElement.style.setProperty("--vvh", `${Math.round(height)}px`);
  document.documentElement.style.setProperty("--vv-height", `${Math.round(height)}px`);
  document.documentElement.style.setProperty("--vv-top", `${Math.round(offset)}px`);
  document.documentElement.style.setProperty("--vv-offset-top", `${Math.round(offset)}px`);
}

function setPhase(phase) {
  document.body.dataset.phase = phase;
}

function statusText(run) {
  if (state.whatIf?.active) {
    return `WHAT IF · PAYOUT LOCKED ${formatGold(run.payout)}`;
  }
  if (!run || run.phase === "launch") {
    return state.mode === "practice" ? "PRACTICE · $100 STAKE" : `PARLAY #${parlayNumber(state.date)} · $100 STAKE`;
  }
  if (run.phase === "results") {
    return run.busted ? `${bustStamp(run)} · ${bustLostLabel(run)}` : `PAID ${formatGold(run.payout)}`;
  }
  if (run.phase === "standoff") {
    return `POT ${formatGold(run.pot)} · STANDOFF · NEXT ${MULTIPLIERS[run.legIndex + 1]}×`;
  }
  if (run.phase === "reveal") {
    return run.lastHit ? `HIT · POT ${formatGold(run.pot)}` : `BUST · POT $0`;
  }
  const leg = Math.min(5, run.legIndex + 1);
  const mult = MULTIPLIERS[run.legIndex];
  return `POT ${formatGold(run.pot)} · LEG ${leg}/5 · ${mult}×`;
}

function persist() {
  if (state.run?.mode === "daily") saveDailyStore(state.run);
}

function freshDailyRun() {
  const parlay = buildDailyParlay(state.date);
  return createRun({ mode: "daily", date: state.date, number: parlay.number, parlay });
}

function restoreOrCreateDaily() {
  const saved = loadDailyStore();
  if (saved && saved.date === state.date && saved.parlay?.legs?.length === 5) {
    return hydrateRun(saved);
  }
  return freshDailyRun();
}

function whatIfDisplayRun() {
  const extra = state.whatIf?.hits || [];
  return {
    ...state.run,
    cashIndex: Number.isInteger(state.run.cashIndex) ? state.run.cashIndex : state.run.hits.length - 1,
    hits: [...state.run.hits, ...extra],
  };
}

function slipHtml(run, liveIndex = null, { reorder = false } = {}) {
  const legs = slipLegs(run);
  const canMove = reorder && canReorderLegs(run);
  const rows = legs
    .map((leg) => {
      const live = liveIndex === leg.index ? " live" : "";
      const arrows = canMove
        ? `<span class="slip-move">
            <button class="slip-arrow" data-index="${leg.index}" data-dir="-1" type="button" aria-label="Move ${leg.category} up" ${leg.index === 0 ? "disabled" : ""}>▲</button>
            <button class="slip-arrow" data-index="${leg.index}" data-dir="1" type="button" aria-label="Move ${leg.category} down" ${leg.index === legs.length - 1 ? "disabled" : ""}>▼</button>
          </span>`
        : "";
      return `<li class="slip-row ${leg.status}${live}${canMove ? " reorderable" : ""}"><span>${leg.label}</span><span>${leg.multiplier}</span><span>${leg.category}</span><span>${leg.mark}</span>${arrows}</li>`;
    })
    .join("");
  return `
    <aside class="slip-teaser${canMove ? " is-reorder" : ""}" id="slip-teaser" aria-label="Five-leg betting slip">
      <p class="slip-kicker">${canMove ? "Saloon slip · reorder legs" : "Saloon slip · 5 legs"}</p>
      <p class="slip-line" id="slip-line">${slipTeaserLine(run)}</p>
      <ol class="slip-ladder">${rows}</ol>
    </aside>
  `;
}

function bindSlipReorder() {
  els.stage.querySelectorAll(".slip-arrow").forEach((btn) => {
    btn.addEventListener("click", () => {
      sfxClick();
      state.run = moveLeg(state.run, Number(btn.dataset.index), Number(btn.dataset.dir));
      persist();
      render();
    });
  });
}

function liveSlipIndex(run) {
  if (!run || run.completed) return null;
  if (run.phase === "leg" || run.phase === "reveal") return run.legIndex;
  if (run.phase === "standoff") return run.legIndex + 1;
  return null;
}

function floorPot(run) {
  if (!run) return STARTING_STAKE;
  if (run.completed) return run.busted ? 0 : run.payout;
  return run.pot || STARTING_STAKE;
}

function renderSaloonFloor() {
  if (!els.saloonFloor) return;
  const pot = floorPot(state.run);
  if (els.mesaSil && !els.mesaSil.dataset.ready) {
    els.mesaSil.innerHTML = mesaSvg();
    els.mesaSil.dataset.ready = "1";
  }
  if (els.saloonDoors && !els.saloonDoors.dataset.ready) {
    els.saloonDoors.innerHTML = saloonDoorsSvg();
    els.saloonDoors.dataset.ready = "1";
  }
  if (els.coinStack) {
    els.coinStack.dataset.level = String(coinStackLevel(pot || STARTING_STAKE));
    els.coinStack.innerHTML = coinStackSvg(coinStackLevel(Math.max(pot, STARTING_STAKE)), 5);
    els.coinStack.setAttribute("aria-label", `Pot ${formatGold(pot)}`);
  }
}

function renderLaunch() {
  const run = state.run;
  const dateLabel = state.mode === "practice" ? "UNLIMITED PRACTICE" : formatNyDate(state.date);
  const resume = run.phase !== "launch" && !run.completed;
  const reorder = !resume && canReorderLegs(run);
  const challengeCopy = challengeBanner(state.challenge);
  const challengeBlock = challengeCopy
    ? `<p class="challenge-banner" id="challenge-banner">${challengeCopy}</p>`
    : "";
  els.stage.innerHTML = `
    <section class="launchpad">
      <p class="launch-kicker">High Noon · Press Your Luck</p>
      <h1 class="launch-title">PARLAY</h1>
      <p class="launch-date">${dateLabel}</p>
      ${challengeBlock}
      <div class="launch-scene">${cowboySvg(5)}</div>
      ${slipHtml(run, null, { reorder })}
      <p class="launch-copy">${reorder ? "Tap ▲▼ to put a shaky category on Leg 1.<br />Cash out, or ride the whole pot." : "Five saloon props. One gold stake.<br />Cash out, or ride the whole pot."}</p>
      <button class="deal-btn" id="deal-btn" type="button">${resume ? "BACK TO THE TABLE" : "DEAL ME IN"}</button>
    </section>
  `;
  document.getElementById("deal-btn").addEventListener("click", onDeal);
  bindSlipReorder();
}

function renderLeg() {
  const run = state.run;
  const leg = currentLeg(run);
  els.stage.innerHTML = `
    <section class="leg-card">
      ${slipHtml(run, liveSlipIndex(run))}
      <div class="cowboy-mini">${cowboySvg(3)}</div>
      <p class="leg-kicker">${leg.category} · ${leg.typeLabel}</p>
      <p class="leg-mult">${MULTIPLIERS[run.legIndex]}× TO ${formatGold(Math.round(run.pot * MULTIPLIERS[run.legIndex]))}</p>
      <div class="prop-card" id="prop-card">
        <p class="prop-prompt">${leg.prompt}</p>
      </div>
      <div class="bet-row">
        <button class="bet-btn${state.suspense?.choice === 0 ? " is-suspense" : ""}" data-choice="0" type="button"${state.suspense ? " disabled" : ""}>${leg.options[0]}</button>
        <button class="bet-btn${state.suspense?.choice === 1 ? " is-suspense" : ""}" data-choice="1" type="button"${state.suspense ? " disabled" : ""}>${leg.options[1]}</button>
      </div>
    </section>
  `;
  els.stage.querySelectorAll(".bet-btn").forEach((btn) => {
    btn.addEventListener("click", () => onPick(Number(btn.dataset.choice)));
  });
}

function renderReveal() {
  const run = state.run;
  const leg = currentLeg(run);
  const hit = run.lastHit;
  if (hit && run.legIndex >= 4) {
    els.stage.innerHTML = `
      <section class="leg-card reveal-card is-hit sweep-card">
        ${slipHtml(run, liveSlipIndex(run))}
        <p class="hit-banner" id="hit-banner">🏆 5/5 CLEAN SWEEP · ${formatGold(run.pot)}!</p>
        <p class="prop-fact sweep-fact">${leg.fact}</p>
        <p class="pot-ticker" id="pot-ticker">${formatGold(potBeforeHit(run.legIndex))} → ${formatGold(run.pot)}</p>
        <button class="deal-btn" id="continue-btn" type="button">FINAL TICKET</button>
      </section>
    `;
    document.getElementById("continue-btn").addEventListener("click", onContinueReveal);
    animatePotTicker(potBeforeHit(run.legIndex), run.pot);
    return;
  }
  els.stage.innerHTML = `
    <section class="leg-card reveal-card ${hit ? "is-hit" : "is-bust"}">
      ${slipHtml(run, liveSlipIndex(run))}
      <div class="cowboy-mini">${cowboySvg(3)}</div>
      <p class="leg-kicker">${hit ? "HIT" : "BUST"} · ${leg.category}</p>
      <div class="prop-card flipping" id="prop-card">
        <p class="prop-prompt">${hit ? "THE POT GROWS" : "THE CYLINDER CLICKS"}</p>
        <p class="prop-fact">${leg.fact}</p>
      </div>
      <p class="reveal-pot">${hit ? formatGold(run.pot) : "POT BUSTED"}</p>
      <button class="deal-btn" id="continue-btn" type="button">SEE THE POSTER</button>
    </section>
  `;
  document.getElementById("continue-btn").addEventListener("click", onContinueReveal);
}

function renderStandoff() {
  const run = state.run;
  const preview = previewNext(run);
  const fact = preview?.fact || currentLeg(run)?.fact || "";
  els.stage.innerHTML = `
    <section class="standoff-card hit-standoff">
      ${slipHtml(run, liveSlipIndex(run))}
      <p class="hit-banner" id="hit-banner">✓ HIT · +${formatGold(hitGain(run) || preview?.gain || 0)}</p>
      <div class="cowboy-mini">${cowboySvg(3)}</div>
      <p class="prop-fact hit-fact">${fact}</p>
      <p class="pot-ticker" id="pot-ticker">${formatGold(preview.previousPot)} → ${formatGold(preview.currentPot)}</p>
      <p class="ride-risk" id="ride-risk">${rideRiskCopy(preview)}</p>
      <button class="cash-btn" id="cash-btn" type="button">CASH OUT ${formatGold(preview.currentPot)}</button>
      <button class="ride-btn" id="ride-btn" type="button">
        <span>RIDE FOR ${formatGold(preview.nextPot)} (${Number(preview.multiplier).toFixed(1)}×)</span>
        <span class="ride-next">NEXT: ${String(preview.category || "").toUpperCase()} · ${Number(preview.multiplier).toFixed(1)}×</span>
      </button>
    </section>
  `;
  document.getElementById("cash-btn").addEventListener("click", onCashOut);
  document.getElementById("ride-btn").addEventListener("click", onRide);
  animatePotTicker(preview.previousPot, preview.currentPot);
}

function renderWhatIf() {
  const run = state.run;
  const whatIf = state.whatIf;
  if (whatIf.phase === "done") {
    els.stage.innerHTML = `
      <section class="whatif-card">
        ${slipHtml(whatIfDisplayRun())}
        <p class="whatif-kicker">What if peek</p>
        <div class="cowboy-mini">${cowboySvg(4)}</div>
        <p class="whatif-verdict ${whatIfVerdictKind(run, whatIf) === "genius" ? "is-genius" : "is-left"}" id="whatif-verdict">${whatIfVerdict(run, whatIf)}</p>
        <p class="whatif-copy">Locked payout stays ${formatGold(run.payout)}.</p>
        <button class="deal-btn" id="whatif-back" type="button">BACK TO SCORECARD</button>
      </section>
    `;
    document.getElementById("whatif-back").addEventListener("click", closeWhatIf);
    return;
  }
  const leg = whatIfCurrentLeg(run, whatIf);
  if (whatIf.phase === "reveal") {
    const hit = whatIf.lastHit;
    els.stage.innerHTML = `
      <section class="whatif-card reveal-card ${hit ? "is-hit" : "is-bust"}">
        ${slipHtml(whatIfDisplayRun())}
        <p class="whatif-kicker">WHAT IF · ${hit ? "HIT" : "BUST"}</p>
        <div class="prop-card flipping">
          <p class="prop-prompt">${hit ? "THE POT WOULD GROW" : "THE CYLINDER CLICKS"}</p>
          <p class="prop-fact">${leg.fact}</p>
        </div>
        <button class="deal-btn" id="whatif-continue" type="button">${hit && whatIf.legIndex < 4 ? "NEXT WHAT-IF LEG" : "STAMP THE VERDICT"}</button>
      </section>
    `;
    document.getElementById("whatif-continue").addEventListener("click", onWhatIfContinue);
    return;
  }
  els.stage.innerHTML = `
    <section class="whatif-card">
      ${slipHtml(run, whatIf.legIndex)}
      <p class="whatif-kicker">PEEK · LEG ${whatIf.legIndex + 1} · PAYOUT LOCKED</p>
      <div class="cowboy-mini">${cowboySvg(3)}</div>
      <p class="leg-kicker">${leg.category} · ${leg.typeLabel}</p>
      <div class="prop-card">
        <p class="prop-prompt">${leg.prompt}</p>
      </div>
      <div class="bet-row">
        <button class="bet-btn${state.suspense?.choice === 0 ? " is-suspense" : ""}" data-choice="0" type="button"${state.suspense ? " disabled" : ""}>${leg.options[0]}</button>
        <button class="bet-btn${state.suspense?.choice === 1 ? " is-suspense" : ""}" data-choice="1" type="button"${state.suspense ? " disabled" : ""}>${leg.options[1]}</button>
      </div>
    </section>
  `;
  els.stage.querySelectorAll(".bet-btn").forEach((btn) => {
    btn.addEventListener("click", () => onWhatIfPick(Number(btn.dataset.choice)));
  });
}

function percentileBarsMarkup(stats) {
  const counts = groupBucketsByPayout(stats?.buckets);
  const you = payoutBarIndex(stats?.score ?? state.run?.payout ?? 0);
  const peak = Math.max(1, ...counts);
  return PAYOUT_BARS.map((bar, index) => {
    const height = Math.max(10, Math.round((counts[index] / peak) * 100));
    const mine = index === you;
    return `<i class="daily-rank-bar${mine ? " you" : ""}" data-payout="${bar.score}" title="${bar.label}" style="--bar:${height}%"><b></b>${mine ? `<em class="daily-rank-marker" aria-hidden="true"></em>` : ""}<span>${bar.short}</span></i>`;
  }).join("");
}

function dailyRankHtml(stats) {
  if (!stats) return "";
  return `
    <aside class="daily-rank" id="daily-rank" aria-live="polite">
      <p class="daily-rank-headline" id="daily-rank-headline">${percentileHeadline(stats, 0)}</p>
      <div class="daily-rank-bars" id="daily-rank-bars" role="img" aria-label="Today's payout histogram">${percentileBarsMarkup(stats)}</div>
    </aside>
  `;
}

function renderResults() {
  const run = state.run;
  const rank = rankForPayout(run.payout).title;
  const streak = readStreak();
  const bankroll = readBankroll();
  const peek = canPeekRemaining(run)
    ? `<button class="peek-btn" id="peek-btn" type="button">PEEK REMAINING LEGS</button>
       <button class="text-btn" id="peek-alt-btn" type="button">SEE WHAT WOULD'VE HAPPENED</button>`
    : "";
  const verdictKind = run.whatIfKind || (String(run.whatIfLine || "").includes("GENIUS CASH OUT") ? "genius" : "left");
  const whatIfLine = run.whatIfLine
    ? `<p class="whatif-verdict ticket-verdict ${verdictKind === "genius" ? "is-genius" : "is-left"}" id="whatif-summary">${run.whatIfLine}</p>`
    : "";
  const bustBlock = run.busted
    ? `<p class="bust-stamp" id="bust-stamp">${bustStamp(run)}</p><p class="bust-lost" id="bust-lost">${bustLostLabel(run)}</p>`
    : `<h2 class="wanted-title">${resultHeadline(run)}</h2>`;
  const statsBlock = state.mode === "daily" ? dailyRankHtml(state.dailyStats) : "";
  const vsVerdict = challengeVerdict(run, state.challenge);
  const vsKind = challengeVerdictKind(run, state.challenge);
  const challengeBlock = vsVerdict
    ? `<p class="challenge-verdict is-${vsKind}" id="challenge-verdict">${vsVerdict}</p>`
    : "";
  els.stage.innerHTML = `
    <section class="wanted-card ${run.busted ? "is-bust" : "is-win"}">
      <p class="wanted-kicker">SALOON TICKET</p>
      <div class="cowboy-mini">${cowboySvg(4)}</div>
      ${bustBlock}
      <p class="wanted-rank">${rank}</p>
      ${challengeBlock}
      ${whatIfLine}
      ${slipHtml(run)}
      ${statsBlock}
      ${peek}
      <p class="wanted-meta">${streakLine(streak)} · BANK ${formatGold(bankroll)}</p>
      <p class="countdown" id="countdown">${state.mode === "daily" ? nextParlayLabel() : "PRACTICE NEVER CLOSES"}</p>
      <div class="share-row">
        <button class="deal-btn" id="copy-btn" type="button">COPY SHARE</button>
        <button class="ride-btn" id="card-btn" type="button">SAVE TICKET</button>
      </div>
      ${state.mode === "practice" ? `<button class="text-btn" id="again-btn" type="button">DEAL ANOTHER</button>` : ""}
      ${studioFooterHtml(state.mode === "daily" ? state.date : nyToday())}
    </section>
  `;
  document.getElementById("copy-btn").addEventListener("click", onCopyShare);
  document.getElementById("card-btn").addEventListener("click", onSaveCard);
  document.getElementById("again-btn")?.addEventListener("click", startPractice);
  document.getElementById("peek-btn")?.addEventListener("click", onPeek);
  document.getElementById("peek-alt-btn")?.addEventListener("click", onPeek);
  startCountdown();
  if (state.mode === "daily") revealDailyPercentile();
}

function startCountdown() {
  clearInterval(state.countdownTimer);
  state.countdownTimer = 0;
  if (state.mode !== "daily") return;
  if (document.hidden || document.visibilityState === "hidden") return;
  const tick = () => {
    const node = document.getElementById("countdown");
    if (node) node.textContent = nextParlayLabel();
  };
  tick();
  state.countdownTimer = setInterval(tick, 1000);
}

function pauseBackgroundWork() {
  document.body.classList.add("page-hidden");
  clearInterval(state.countdownTimer);
  state.countdownTimer = 0;
  if (state.percentileAnim) {
    cancelAnimationFrame(state.percentileAnim);
    state.percentileAnim = 0;
  }
}

function resumeBackgroundWork() {
  document.body.classList.remove("page-hidden");
  if (state.run?.phase === "results" || document.body.dataset.phase === "results") startCountdown();
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

function animatePotTicker(from, to) {
  const node = document.getElementById("pot-ticker");
  if (!node) return;
  if (prefersReducedMotion()) {
    node.textContent = `${formatGold(from)} → ${formatGold(to)}`;
    return;
  }
  const start = performance.now();
  const duration = 520;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const shown = Math.round(from + (to - from) * t);
    node.textContent = `${formatGold(from)} → ${formatGold(shown)}`;
    if (t < 1) requestAnimationFrame(step);
    else node.textContent = `${formatGold(from)} → ${formatGold(to)}`;
  };
  requestAnimationFrame(step);
}

function stopPercentileAnim() {
  if (state.percentileAnim) cancelAnimationFrame(state.percentileAnim);
  state.percentileAnim = 0;
}

function animatePercentileCard(stats) {
  const card = document.getElementById("daily-rank");
  const kicker = document.getElementById("daily-rank-headline");
  if (!card || !stats) return;
  stopPercentileAnim();
  const target = betterThanPercent(stats);
  card.classList.add("ready");
  if (prefersReducedMotion()) {
    if (kicker) kicker.textContent = percentileHeadline(stats, target);
    return;
  }
  const started = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - started) / 900);
    const shown = Math.round(target * t);
    if (kicker) kicker.textContent = percentileHeadline(stats, shown);
    if (t < 1) state.percentileAnim = requestAnimationFrame(step);
    else {
      state.percentileAnim = 0;
      if (kicker) kicker.textContent = percentileHeadline(stats, target);
    }
  };
  state.percentileAnim = requestAnimationFrame(step);
}

async function revealDailyPercentile() {
  if (state.mode !== "daily" || !state.run?.completed) return;
  const token = (state.percentileToken += 1);
  const date = state.date;
  const score = state.run.payout;
  let stats = state.dailyStats;
  if (!stats) {
    try {
      stats = await loadDailyStats(date, score);
    } catch {
      stats = null;
    }
  }
  if (token !== state.percentileToken || state.mode !== "daily" || state.run?.phase !== "results") return;
  if (!stats) {
    state.dailyStats = null;
    document.getElementById("daily-rank")?.remove();
    return;
  }
  state.dailyStats = stats;
  state.run.dailyStats = stats;
  persist();
  if (!document.getElementById("daily-rank")) {
    const card = document.createElement("div");
    card.innerHTML = dailyRankHtml(stats);
    const slip = document.getElementById("slip-teaser");
    if (slip) slip.after(card.firstElementChild);
    else document.querySelector(".wanted-card")?.appendChild(card.firstElementChild);
  }
  requestAnimationFrame(() => animatePercentileCard(stats));
}

function render() {
  const run = state.run;
  const phase = state.whatIf?.active ? "whatif" : run?.phase || "launch";
  setPhase(phase);
  els.status.textContent = statusText(run);
  els.practiceBtn.textContent = state.mode === "practice" ? "TODAY" : "PRACTICE";
  syncMuteUi();
  renderSaloonFloor();
  if (state.whatIf?.active) renderWhatIf();
  else if (phase === "launch") renderLaunch();
  else if (phase === "leg") renderLeg();
  else if (phase === "reveal") renderReveal();
  else if (phase === "standoff") renderStandoff();
  else renderResults();
  maybeStartFtue();
}

function onDeal() {
  unlockAudio();
  sfxClick();
  state.whatIf = null;
  if (state.run.completed) {
    render();
    return;
  }
  if (state.run.phase === "launch") {
    state.run = startRun(state.run);
    persist();
  }
  render();
}

function lockBetButtons(choice) {
  els.stage.querySelectorAll(".bet-btn").forEach((btn) => {
    btn.disabled = true;
    btn.classList.toggle("is-suspense", Number(btn.dataset.choice) === Number(choice));
  });
}

function onPick(choice) {
  if (state.run.phase !== "leg" || state.suspense) return;
  unlockAudio();
  state.suspense = { choice, source: "leg" };
  lockBetButtons(choice);
  sfxSuspense(state.run.legIndex);
  clearTimeout(state.revealTimer);
  state.revealTimer = setTimeout(() => {
    const pick = state.suspense?.choice;
    state.suspense = null;
    if (state.run.phase !== "leg" || pick === undefined) return;
    state.run = answerLeg(state.run, pick);
    persist();
    render();
    if (state.run.lastHit) sfxCoin();
    else sfxBust();
  }, SUSPENSE_MS);
}

function onContinueReveal() {
  sfxClick();
  state.run = continueAfterReveal(state.run);
  if (state.run.completed) settleRun();
  persist();
  render();
}

function onCashOut() {
  sfxCashout();
  state.run = cashOut(state.run);
  settleRun();
  persist();
  render();
}

function onRide() {
  sfxClick();
  state.run = rideIt(state.run);
  persist();
  render();
}

function onPeek() {
  sfxClick();
  state.whatIf = startWhatIf(state.run);
  render();
}

function onWhatIfPick(choice) {
  if (!state.whatIf || state.whatIf.phase !== "leg" || state.suspense) return;
  state.suspense = { choice, source: "whatif" };
  lockBetButtons(choice);
  sfxSuspense(state.whatIf.legIndex);
  clearTimeout(state.revealTimer);
  state.revealTimer = setTimeout(() => {
    const pick = state.suspense?.choice;
    state.suspense = null;
    if (!state.whatIf || state.whatIf.phase !== "leg" || pick === undefined) return;
    state.whatIf = answerWhatIf(state.run, state.whatIf, pick);
    render();
    if (state.whatIf.lastHit) sfxCoin();
    else sfxBust();
  }, SUSPENSE_MS);
}

function onWhatIfContinue() {
  sfxClick();
  state.whatIf = continueWhatIf(state.run, state.whatIf);
  if (state.whatIf?.done) {
    const line = whatIfVerdict(state.run, state.whatIf);
    state.run = { ...state.run, whatIfLine: line, whatIfKind: whatIfVerdictKind(state.run, state.whatIf) };
    persist();
  }
  if (state.whatIf?.done && state.whatIf.bustedAt) sfxBust();
  else if (state.whatIf?.done) sfxCoin();
  render();
}

function closeWhatIf() {
  sfxClick();
  state.whatIf = null;
  render();
}

function settleRun() {
  if (state.run.mode !== "daily") return;
  recordDailyCompletion({ mode: "daily", todayNY: state.date });
  if (!state.run.banked) {
    addBankroll(state.run.payout);
    state.run.banked = true;
  }
}

function shareExtras() {
  return {
    stats: state.dailyStats || state.run?.dailyStats,
    topLine: shareTopLine(state.dailyStats || state.run?.dailyStats),
    whatIfLine: state.run?.whatIfLine || "",
  };
}

async function onCopyShare() {
  const text = buildShareText(state.run, shareExtras());
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied spoiler-free share");
  } catch {
    toast(text.split("\n")[0]);
  }
}

async function onSaveCard() {
  try {
    await document.fonts?.ready;
  } catch {
    // Canvas can still draw with fallback fonts.
  }
  renderShareCard(els.shareCanvas, state.run, shareExtras());
  const blob = await canvasToBlob(els.shareCanvas);
  if (!blob) return;
  const file = new File([blob], SHARE_CARD_FILENAME, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Parlay", text: "plutonium.day/parlay" });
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
  toast("Saloon ticket saved");
}

function startPractice() {
  state.mode = "practice";
  state.practiceToken += 1;
  state.whatIf = null;
  state.suspense = null;
  clearTimeout(state.revealTimer);
  state.dailyStats = null;
  const parlay = buildPracticeParlay(`p${state.practiceToken}-${Date.now()}`);
  state.run = startRun(createRun({ mode: "practice", date: "practice", number: 0, parlay }));
  hideSheets();
  render();
}

function goDaily() {
  state.mode = "daily";
  state.date = nyToday();
  state.whatIf = null;
  state.suspense = null;
  clearTimeout(state.revealTimer);
  state.dailyStats = null;
  state.run = restoreOrCreateDaily();
  if (state.run?.dailyStats) state.dailyStats = state.run.dailyStats;
  hideSheets();
  render();
}

function hideSheets() {
  els.helpSheet.classList.add("hidden");
  els.practiceSheet.classList.add("hidden");
}

function syncMuteUi() {
  const muted = isMuted();
  document.querySelectorAll(".mute-btn").forEach((btn) => {
    btn.classList.toggle("muted", muted);
    btn.setAttribute("aria-pressed", muted ? "true" : "false");
    btn.querySelector(".speaker-on")?.classList.toggle("hidden", muted);
    btn.querySelector(".speaker-off")?.classList.toggle("hidden", !muted);
  });
}

const FTUE_STEPS = [
  { title: "Read the prop", copy: "Each leg is a two-sided saloon bet. The category and multiplier sit above the card." },
  { title: "Slap a side", copy: "Tap OVER/UNDER, a name, or EARLIER/LATER. A hit grows the gold pot." },
  { title: "Cash out or ride", copy: "After a hit you see the next category, not the question. Lock the gold, or risk it all." },
];

function maybeStartFtue() {
  if (ftueDone() || state.mode !== "daily" || state.whatIf?.active) {
    hideFtue();
    return;
  }
  if (state.run.phase !== "leg" || state.run.legIndex !== 0) {
    hideFtue();
    return;
  }
  state.ftueActive = true;
  state.ftueStep = Math.max(1, state.ftueStep || 1);
  showFtue();
}

function showFtue() {
  const step = FTUE_STEPS[state.ftueStep - 1];
  els.ftue.classList.remove("hidden");
  els.ftueStep.textContent = `Step ${state.ftueStep} of 3`;
  els.ftueTitle.textContent = step.title;
  els.ftueCopy.textContent = step.copy;
  els.ftueNext.textContent = state.ftueStep === 3 ? "Got it" : "Next";
}

function hideFtue() {
  state.ftueActive = false;
  els.ftue.classList.add("hidden");
}

function advanceFtue() {
  if (state.ftueStep >= 3) {
    markFtueDone();
    hideFtue();
    return;
  }
  state.ftueStep += 1;
  showFtue();
}

function bind() {
  els.brandMark.innerHTML = logoSvg();
  els.logo.addEventListener("click", () => {
    sfxClick();
    goDaily();
  });
  els.practiceBtn.addEventListener("click", () => {
    sfxClick();
    if (state.mode === "practice") goDaily();
    else els.practiceSheet.classList.remove("hidden");
  });
  els.practiceStart.addEventListener("click", startPractice);
  els.practiceClose.addEventListener("click", hideSheets);
  els.muteBtn.addEventListener("click", () => {
    toggleMute();
    syncMuteUi();
    sfxClick();
  });
  els.infoBtn.addEventListener("click", () => {
    sfxClick();
    els.helpSheet.classList.remove("hidden");
  });
  els.helpClose.addEventListener("click", hideSheets);
  els.ftueNext.addEventListener("click", advanceFtue);
  els.ftueSkip.addEventListener("click", () => {
    markFtueDone();
    hideFtue();
  });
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

function boot() {
  bindAudioUnlock();
  updateViewport();
  bind();
  const params = new URLSearchParams(location.search);
  state.challenge = parseChallenge(location.search);
  if (params.get("practice") === "1") {
    startPractice();
    return;
  }
  goDaily();
  if (params.get("skipftue") === "1") {
    markFtueDone();
    hideFtue();
  }
}

window.PARLAY = {
  getState: () => state,
  buildShareText: (run = state.run) => buildShareText(run, shareExtras()),
  renderShareCard: () => renderShareCard(els.shareCanvas, state.run, shareExtras()),
  slipTeaserLine: () => slipTeaserLine(state.run),
  studioFooterHtml,
  parseChallenge,
  challengeBanner,
  challengeVerdict,
};

boot();
