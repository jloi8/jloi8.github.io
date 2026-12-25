import { cowboySvg, logoSvg } from "./sprites.js";
import { buildDailyParlay, buildPracticeParlay, formatNyDate, nyToday, parlayNumber } from "./daily.js";
import {
  MULTIPLIERS,
  STARTING_STAKE,
  answerLeg,
  answerWhatIf,
  bustLostLabel,
  bustStamp,
  canPeekRemaining,
  cashOut,
  continueAfterReveal,
  continueWhatIf,
  createRun,
  currentLeg,
  formatGold,
  previewNext,
  rankForPayout,
  resultHeadline,
  rideIt,
  slipLegs,
  slipTeaserLine,
  startRun,
  startWhatIf,
  whatIfCurrentLeg,
  whatIfVerdict,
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
import { SHARE_CARD_FILENAME, canvasToBlob, renderShareCard } from "./share-card.js";
import {
  bindAudioUnlock,
  isMuted,
  sfxBust,
  sfxCashout,
  sfxClick,
  sfxCoin,
  sfxFlip,
  toggleMute,
  unlockAudio,
} from "./audio.js";

const DAILY_KEY = "parlay_daily_v1";
const FTUE_KEY = "parlay_ftue_v1";
const REVEAL_MS = 600;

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
    return saved;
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

function slipHtml(run, liveIndex = null) {
  const legs = slipLegs(run);
  const rows = legs
    .map((leg) => {
      const live = liveIndex === leg.index ? " live" : "";
      return `<li class="slip-row ${leg.status}${live}"><span>${leg.label}</span><span>${leg.multiplier}</span><span>${leg.category}</span><span>${leg.mark}</span></li>`;
    })
    .join("");
  return `
    <aside class="slip-teaser" id="slip-teaser" aria-label="Five-leg betting slip">
      <p class="slip-kicker">Saloon slip · 5 legs</p>
      <p class="slip-line" id="slip-line">${slipTeaserLine(run)}</p>
      <ol class="slip-ladder">${rows}</ol>
    </aside>
  `;
}

function liveSlipIndex(run) {
  if (!run || run.completed) return null;
  if (run.phase === "leg" || run.phase === "reveal") return run.legIndex;
  if (run.phase === "standoff") return run.legIndex + 1;
  return null;
}

function renderLaunch() {
  const run = state.run;
  const dateLabel = state.mode === "practice" ? "Unlimited practice" : formatNyDate(state.date);
  const resume = run.phase !== "launch" && !run.completed;
  els.stage.innerHTML = `
    <section class="launchpad">
      <p class="launch-kicker">High Noon · Press Your Luck</p>
      <h1 class="launch-title">PARLAY</h1>
      <p class="launch-date">${dateLabel}</p>
      <div class="launch-scene">${cowboySvg(5)}</div>
      ${slipHtml(run)}
      <p class="launch-copy">Five saloon props. One gold stake.<br />Cash out, or ride the whole pot.</p>
      <button class="deal-btn" id="deal-btn" type="button">${resume ? "BACK TO THE TABLE" : "DEAL ME IN"}</button>
    </section>
  `;
  document.getElementById("deal-btn").addEventListener("click", onDeal);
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
        <button class="bet-btn" data-choice="0" type="button">${leg.options[0]}</button>
        <button class="bet-btn" data-choice="1" type="button">${leg.options[1]}</button>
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
      <button class="deal-btn" id="continue-btn" type="button">${hit && run.legIndex < 4 ? "TO THE STANDOFF" : "SEE THE POSTER"}</button>
    </section>
  `;
  document.getElementById("continue-btn").addEventListener("click", onContinueReveal);
}

function renderStandoff() {
  const preview = previewNext(state.run);
  els.stage.innerHTML = `
    <section class="standoff-card">
      ${slipHtml(state.run, liveSlipIndex(state.run))}
      <p class="leg-kicker">THE STANDOFF</p>
      <div class="cowboy-mini">${cowboySvg(4)}</div>
      <p class="standoff-pot">POT ${formatGold(preview.currentPot)}</p>
      <div class="preview-card">
        <p class="preview-label">NEXT LEG</p>
        <p class="preview-cat">${preview.category}</p>
        <p class="preview-type">${preview.typeLabel}</p>
        <p class="preview-mult">${preview.multiplier}× → ${formatGold(preview.nextPot)}</p>
      </div>
      <button class="cash-btn" id="cash-btn" type="button">💰 CASH OUT (${formatGold(preview.currentPot)})</button>
      <button class="ride-btn" id="ride-btn" type="button">🤠 RIDE IT (Risk ${formatGold(preview.currentPot)} for ${formatGold(preview.nextPot)})</button>
    </section>
  `;
  document.getElementById("cash-btn").addEventListener("click", onCashOut);
  document.getElementById("ride-btn").addEventListener("click", onRide);
}

function ladderHtml(run) {
  return slipLegs(run)
    .map((leg) => {
      const mark = leg.status === "hit" ? "HIT" : leg.status === "cash" ? "CASH" : leg.status === "bust" ? "BUST" : "—";
      return `<li class="ladder-row ${leg.status}"><span>LEG ${leg.index + 1}</span><span>${leg.multiplier}</span><span>${mark}</span></li>`;
    })
    .reverse()
    .join("");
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
        <p class="whatif-verdict" id="whatif-verdict">${whatIfVerdict(run, whatIf)}</p>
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
        <button class="bet-btn" data-choice="0" type="button">${leg.options[0]}</button>
        <button class="bet-btn" data-choice="1" type="button">${leg.options[1]}</button>
      </div>
    </section>
  `;
  els.stage.querySelectorAll(".bet-btn").forEach((btn) => {
    btn.addEventListener("click", () => onWhatIfPick(Number(btn.dataset.choice)));
  });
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
  const bustBlock = run.busted
    ? `<p class="bust-stamp" id="bust-stamp">${bustStamp(run)}</p><p class="bust-lost" id="bust-lost">${bustLostLabel(run)}</p>`
    : `<h2 class="wanted-title">${resultHeadline(run)}</h2>`;
  els.stage.innerHTML = `
    <section class="wanted-card ${run.busted ? "is-bust" : "is-win"}">
      <p class="wanted-kicker">SALOON TICKET</p>
      <div class="cowboy-mini">${cowboySvg(4)}</div>
      ${bustBlock}
      <p class="wanted-rank">${rank}</p>
      ${slipHtml(run)}
      <ol class="ladder">${ladderHtml(run)}</ol>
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
}

function startCountdown() {
  clearInterval(state.countdownTimer);
  if (state.mode !== "daily") return;
  const tick = () => {
    const node = document.getElementById("countdown");
    if (node) node.textContent = nextParlayLabel();
  };
  tick();
  state.countdownTimer = setInterval(tick, 1000);
}

function render() {
  const run = state.run;
  const phase = state.whatIf?.active ? "whatif" : run?.phase || "launch";
  setPhase(phase);
  els.status.textContent = statusText(run);
  els.practiceBtn.textContent = state.mode === "practice" ? "TODAY" : "PRACTICE";
  syncMuteUi();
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

function onPick(choice) {
  if (state.run.phase !== "leg") return;
  unlockAudio();
  sfxFlip();
  state.run = answerLeg(state.run, choice);
  persist();
  render();
  clearTimeout(state.revealTimer);
  state.revealTimer = setTimeout(() => {
    if (state.run.lastHit) sfxCoin();
    else sfxBust();
  }, REVEAL_MS);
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
  if (!state.whatIf || state.whatIf.phase !== "leg") return;
  sfxFlip();
  state.whatIf = answerWhatIf(state.run, state.whatIf, choice);
  render();
}

function onWhatIfContinue() {
  sfxClick();
  state.whatIf = continueWhatIf(state.run, state.whatIf);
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

async function onCopyShare() {
  const text = buildShareText(state.run);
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
  renderShareCard(els.shareCanvas, state.run);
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
  const parlay = buildPracticeParlay(`p${state.practiceToken}-${Date.now()}`);
  state.run = startRun(createRun({ mode: "practice", date: "practice", number: 0, parlay }));
  hideSheets();
  render();
}

function goDaily() {
  state.mode = "daily";
  state.date = nyToday();
  state.whatIf = null;
  state.run = restoreOrCreateDaily();
  hideSheets();
  render();
}

function hideSheets() {
  els.helpSheet.classList.add("hidden");
  els.practiceSheet.classList.add("hidden");
}

function syncMuteUi() {
  const muted = isMuted();
  els.muteBtn.classList.toggle("muted", muted);
  els.muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
  els.muteBtn.querySelector(".speaker-on").classList.toggle("hidden", muted);
  els.muteBtn.querySelector(".speaker-off").classList.toggle("hidden", !muted);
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
}

function boot() {
  bindAudioUnlock();
  updateViewport();
  bind();
  const params = new URLSearchParams(location.search);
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
  buildShareText,
  renderShareCard: () => renderShareCard(els.shareCanvas, state.run),
  slipTeaserLine: () => slipTeaserLine(state.run),
  studioFooterHtml,
};

boot();
