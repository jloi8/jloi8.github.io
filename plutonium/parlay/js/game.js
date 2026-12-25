export const STARTING_STAKE = 100;
export const LEG_COUNT = 5;
export const MULTIPLIERS = [1.5, 2, 2.5, 3, 4];
export const POT_LADDER = [100, 150, 300, 750, 2250, 9000];

export const RANKS = [
  { min: 9000, title: "High Noon Legend" },
  { min: 2250, title: "Gold Rush Baron" },
  { min: 750, title: "Frontier Gambler" },
  { min: 300, title: "Card Sharp" },
  { min: 150, title: "Saloon Regular" },
  { min: 0, title: "Busted Drifter" },
];

export function formatGold(amount) {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  return `$${n.toLocaleString("en-US")}`;
}

export function multiplierLabel(mult) {
  const n = Number(mult);
  if (n === 2 || n === 3 || n === 4) return `${n}×`;
  return `${n}×`;
}

export function potAfterHit(legIndex, currentPot = STARTING_STAKE) {
  const mult = MULTIPLIERS[legIndex];
  if (!mult) return currentPot;
  return Math.round(currentPot * mult);
}

export function rankForPayout(payout) {
  const gold = Math.max(0, Number(payout) || 0);
  return RANKS.find((rank) => gold >= rank.min) || RANKS[RANKS.length - 1];
}

export function createRun({ mode = "daily", date, number, parlay }) {
  return {
    mode,
    date,
    number,
    parlay,
    phase: "launch",
    legIndex: 0,
    pot: STARTING_STAKE,
    peakPot: STARTING_STAKE,
    picks: [],
    hits: [],
    lastPick: null,
    lastHit: null,
    cashedOut: false,
    busted: false,
    completed: false,
    payout: 0,
    lostPot: 0,
  };
}

export function currentLeg(run) {
  return run?.parlay?.legs?.[run.legIndex] || null;
}

export function nextLeg(run) {
  return run?.parlay?.legs?.[run.legIndex + 1] || null;
}

export function startRun(run) {
  return { ...run, phase: "leg", legIndex: 0, pot: STARTING_STAKE, peakPot: STARTING_STAKE };
}

export function answerLeg(run, choice) {
  if (!run || run.phase !== "leg") return run;
  const leg = currentLeg(run);
  if (!leg) return run;
  const pick = Number(choice);
  const hit = pick === leg.answer;
  const next = {
    ...run,
    lastPick: pick,
    lastHit: hit,
    picks: [...run.picks, pick],
    hits: [...run.hits, hit],
    phase: "reveal",
  };
  if (hit) {
    const pot = potAfterHit(run.legIndex, run.pot);
    next.pot = pot;
    next.peakPot = Math.max(run.peakPot, pot);
  }
  return next;
}

export function continueAfterReveal(run) {
  if (!run || run.phase !== "reveal") return run;
  if (!run.lastHit) {
    return finishBust(run);
  }
  if (run.legIndex >= LEG_COUNT - 1) {
    return finishSweep(run);
  }
  return { ...run, phase: "standoff" };
}

export function cashOut(run) {
  if (!run || run.phase !== "standoff") return run;
  return {
    ...run,
    phase: "results",
    cashedOut: true,
    busted: false,
    completed: true,
    payout: run.pot,
    lostPot: 0,
  };
}

export function rideIt(run) {
  if (!run || run.phase !== "standoff") return run;
  return {
    ...run,
    phase: "leg",
    legIndex: run.legIndex + 1,
    lastPick: null,
    lastHit: null,
  };
}

export function finishSweep(run) {
  return {
    ...run,
    phase: "results",
    cashedOut: false,
    busted: false,
    completed: true,
    payout: run.pot,
    lostPot: 0,
  };
}

export function finishBust(run) {
  return {
    ...run,
    phase: "results",
    cashedOut: false,
    busted: true,
    completed: true,
    payout: 0,
    lostPot: run.peakPot,
    pot: 0,
  };
}

export function resultHeadline(run) {
  if (!run?.completed) return "";
  if (run.busted) {
    return `BUSTED ON LEG ${run.legIndex + 1} · Lost ${formatGold(run.lostPot)}`;
  }
  if (run.payout >= 9000) return `FULL PARLAY SWEEP · ${formatGold(run.payout)}`;
  return `CASHED OUT · ${formatGold(run.payout)}`;
}

export function previewNext(run) {
  const upcoming = nextLeg(run);
  if (!upcoming) return null;
  const nextIndex = run.legIndex + 1;
  return {
    category: upcoming.category,
    typeLabel: upcoming.typeLabel,
    multiplier: MULTIPLIERS[nextIndex],
    nextPot: potAfterHit(nextIndex, run.pot),
    currentPot: run.pot,
  };
}

export function simulateHits(parlay, hitCount, cashAfter = null) {
  let run = startRun(createRun({ mode: "daily", date: "test", number: 1, parlay }));
  for (let i = 0; i < LEG_COUNT; i += 1) {
    const leg = currentLeg(run);
    const shouldHit = i < hitCount;
    run = answerLeg(run, shouldHit ? leg.answer : 1 - leg.answer);
    run = continueAfterReveal(run);
    if (run.completed) return run;
    if (cashAfter !== null && i + 1 === cashAfter) return cashOut(run);
    run = rideIt(run);
  }
  return run;
}
