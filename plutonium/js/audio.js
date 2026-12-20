const MUTE_KEY = "plutonium-muted";

let ctx = null;
let master = null;
let muted = readMuted();
let unlocked = false;

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function persistMuted() {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

function audio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") {
      const resume = ctx.resume();
      if (resume && typeof resume.catch === "function") resume.catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

function output() {
  const ac = audio();
  if (!ac || !master) return null;
  return { ac, dest: master };
}

export function setMuted(value) {
  muted = Boolean(value);
  persistMuted();
  if (master) {
    try {
      master.gain.setTargetAtTime(muted ? 0 : 1, master.context.currentTime, 0.015);
    } catch {
      master.gain.value = muted ? 0 : 1;
    }
  }
}

export function isMuted() {
  return muted;
}

export function unlockAudio() {
  const ac = audio();
  if (!ac) return;
  unlocked = true;
  if (ac.state === "suspended") {
    const resume = ac.resume();
    if (resume && typeof resume.catch === "function") resume.catch(() => {});
  }
}

export function initAudio() {
  muted = readMuted();
  const unlock = () => unlockAudio();
  const opts = { capture: true, passive: true };
  window.addEventListener("pointerdown", unlock, opts);
  window.addEventListener("touchstart", unlock, opts);
  window.addEventListener("keydown", unlock, opts);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && unlocked) unlockAudio();
  });
}

function envGain(ac, dest, start, peak, attack, release) {
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + release);
  gain.connect(dest);
  return gain;
}

function tone({ freq, type = "sine", dur = 0.12, peak = 0.08, attack = 0.005, slide = 0 }) {
  if (muted) return;
  const out = output();
  if (!out) return;
  try {
    const { ac, dest } = out;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = envGain(ac, dest, now, peak, attack, dur);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  } catch {
    // Ignore audio graph errors on locked mobile contexts.
  }
}

function noiseBuffer(ac, dur) {
  const buffer = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * dur)), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function noiseBurst({ dur = 0.08, peak = 0.12, hp = 800, lp = 0 }) {
  if (muted) return;
  const out = output();
  if (!out) return;
  try {
    const { ac, dest } = out;
    const now = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer(ac, dur);
    const filter = ac.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = hp;
    const gain = envGain(ac, dest, now, peak, 0.002, dur);
    src.connect(filter);
    if (lp) {
      const low = ac.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.value = lp;
      filter.connect(low);
      low.connect(gain);
    } else {
      filter.connect(gain);
    }
    src.start(now);
  } catch {
    // Ignore audio graph errors on locked mobile contexts.
  }
}

export function hardwareClick() {
  if (muted) return;
  tone({ freq: 1860, type: "square", dur: 0.018, peak: 0.028, attack: 0.001 });
  tone({ freq: 420, type: "triangle", dur: 0.03, peak: 0.035, attack: 0.001, slide: -180 });
  noiseBurst({ dur: 0.018, peak: 0.045, hp: 2400 });
}

export function chipSlam() {
  hardwareClick();
  tone({ freq: 180, type: "triangle", dur: 0.09, peak: 0.1, slide: -80 });
  noiseBurst({ dur: 0.05, peak: 0.07, hp: 400 });
}

export function reelTick(intensity = 1) {
  tone({ freq: 920 + intensity * 80, type: "square", dur: 0.028, peak: 0.035 + intensity * 0.01 });
  noiseBurst({ dur: 0.02, peak: 0.04, hp: 1800 });
}

export function reelLock() {
  tone({ freq: 90, type: "sine", dur: 0.22, peak: 0.18, slide: -30 });
  tone({ freq: 220, type: "triangle", dur: 0.12, peak: 0.08 });
  noiseBurst({ dur: 0.1, peak: 0.14, hp: 200 });
}

export function rocketThruster(points = 10) {
  if (muted) return;
  const out = output();
  if (!out) return;
  try {
    const { ac, dest } = out;
    const now = ac.currentTime;
    const t = Math.max(0, Math.min(1, (Number(points) - 10) / 70));
    const dur = 0.2 + t * 0.95;
    const peak = 0.07 + t * 0.16;
    const rumbleHz = 78 - t * 28;

    const noise = ac.createBufferSource();
    noise.buffer = noiseBuffer(ac, dur + 0.08);
    const low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.setValueAtTime(420 + t * 280, now);
    low.frequency.exponentialRampToValueAtTime(180 + t * 520, now + dur * 0.35);
    low.frequency.exponentialRampToValueAtTime(90 + t * 80, now + dur);
    const high = ac.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 70 + t * 40;
    const noiseGain = ac.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(peak, now + 0.03 + t * 0.04);
    noiseGain.gain.exponentialRampToValueAtTime(peak * 0.72, now + dur * 0.55);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(high);
    high.connect(low);
    low.connect(noiseGain);
    noiseGain.connect(dest);
    noise.start(now);
    noise.stop(now + dur + 0.05);

    const rumble = ac.createOscillator();
    rumble.type = "sawtooth";
    rumble.frequency.setValueAtTime(rumbleHz, now);
    rumble.frequency.exponentialRampToValueAtTime(Math.max(36, rumbleHz - 18 - t * 10), now + dur);
    const rumbleFilter = ac.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 180 + t * 90;
    const rumbleGain = envGain(ac, dest, now, 0.04 + t * 0.1, 0.04, dur);
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumble.start(now);
    rumble.stop(now + dur + 0.04);

    if (t > 0.28) {
      const body = ac.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(110 + t * 30, now);
      body.frequency.exponentialRampToValueAtTime(70, now + dur);
      const bodyGain = envGain(ac, dest, now, 0.03 + t * 0.05, 0.05, dur * 0.9);
      body.connect(bodyGain);
      body.start(now);
      body.stop(now + dur + 0.03);
    }

    if (t > 0.62) {
      const roar = ac.createOscillator();
      roar.type = "sawtooth";
      roar.frequency.setValueAtTime(48, now);
      const roarFilter = ac.createBiquadFilter();
      roarFilter.type = "lowpass";
      roarFilter.frequency.value = 140;
      const roarGain = envGain(ac, dest, now, 0.08, 0.08, dur);
      roar.connect(roarFilter);
      roarFilter.connect(roarGain);
      roar.start(now);
      roar.stop(now + dur + 0.04);
    }

    tone({ freq: 620 + t * 180, type: "triangle", dur: 0.08 + t * 0.05, peak: 0.035 + t * 0.02 });
  } catch {
    // Ignore audio graph errors on locked mobile contexts.
  }
}

export function payoutChime(big = false) {
  rocketThruster(big ? 70 : 30);
}

export function missThud() {
  tone({ freq: 110, type: "sine", dur: 0.2, peak: 0.14, slide: -50 });
  noiseBurst({ dur: 0.08, peak: 0.08, hp: 150 });
}

export function timerTick() {
  tone({ freq: 740, type: "square", dur: 0.04, peak: 0.05 });
}

export function uiTap() {
  hardwareClick();
}
