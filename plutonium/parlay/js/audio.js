const MUTE_KEY = "parlay-muted";

let ctx = null;
let master = null;
let muted = readMuted();
let unlocked = false;
let htmlUnlock = null;
let audioBound = false;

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
    // ignore
  }
}

function setPlaybackSession() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
  } catch {
    // Older WebKit builds ignore audio session hints.
  }
}

function ensureContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.22;
    master.connect(ctx.destination);
  }
  return ctx;
}

function silentHtmlUnlock() {
  if (htmlUnlock) return;
  try {
    htmlUnlock = new Audio(
      "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=",
    );
    htmlUnlock.preload = "auto";
    htmlUnlock.playsInline = true;
  } catch {
    htmlUnlock = null;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(next) {
  muted = Boolean(next);
  persistMuted();
  if (master) master.gain.value = muted ? 0 : 0.22;
  return muted;
}

export function toggleMute() {
  return setMuted(!muted);
}

export async function unlockAudio() {
  setPlaybackSession();
  silentHtmlUnlock();
  try {
    await htmlUnlock?.play();
    htmlUnlock.pause();
    htmlUnlock.currentTime = 0;
  } catch {
    // Gesture may still be required.
  }
  const audio = ensureContext();
  if (!audio) return false;
  if (audio.state === "suspended") {
    try {
      await audio.resume();
    } catch {
      return false;
    }
  }
  unlocked = audio.state === "running";
  return unlocked;
}

function tone({ freq, duration, type = "square", gain = 0.18, slide = 0, delay = 0 }) {
  if (muted) return;
  const audio = ensureContext();
  if (!audio || audio.state !== "running") return;
  const t0 = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + duration);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(amp);
  amp.connect(master);
  osc.onended = () => {
    try { osc.disconnect(); amp.disconnect(); } catch { /* already released */ }
  };
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export function sfxClick() {
  tone({ freq: 420, duration: 0.06, type: "square", gain: 0.12 });
  tone({ freq: 180, duration: 0.05, type: "triangle", gain: 0.08, delay: 0.01 });
}

export function sfxFlip() {
  tone({ freq: 220, duration: 0.08, type: "square", gain: 0.1 });
  tone({ freq: 330, duration: 0.08, type: "square", gain: 0.1, delay: 0.08 });
  tone({ freq: 440, duration: 0.1, type: "square", gain: 0.12, delay: 0.16 });
  tone({ freq: 180, duration: 0.18, type: "sawtooth", gain: 0.06, delay: 0.28, slide: 80 });
}

export function sfxSuspense(legIndex = 0) {
  const step = Math.max(0, Math.min(4, Number(legIndex) || 0));
  const lift = step >= 2 ? (step - 1) * 90 : 0;
  const tick = 260 + lift;
  tone({ freq: tick, duration: 0.07, type: "square", gain: 0.11 });
  tone({ freq: tick + 80, duration: 0.07, type: "square", gain: 0.11, delay: 0.12 });
  tone({ freq: tick + 160, duration: 0.08, type: "square", gain: 0.12, delay: 0.24 });
  tone({ freq: 740 + lift, duration: 0.16, type: "triangle", gain: 0.1, delay: 0.34 });
  tone({ freq: 1180 + lift, duration: 0.12, type: "triangle", gain: 0.07, delay: 0.38 });
}

export function sfxCoin() {
  tone({ freq: 880, duration: 0.08, type: "square", gain: 0.12 });
  tone({ freq: 1320, duration: 0.1, type: "square", gain: 0.12, delay: 0.07 });
  tone({ freq: 1760, duration: 0.14, type: "triangle", gain: 0.1, delay: 0.14 });
}

export function sfxCashout() {
  tone({ freq: 523, duration: 0.1, type: "square", gain: 0.12 });
  tone({ freq: 659, duration: 0.1, type: "square", gain: 0.12, delay: 0.1 });
  tone({ freq: 784, duration: 0.12, type: "square", gain: 0.12, delay: 0.2 });
  tone({ freq: 1046, duration: 0.22, type: "triangle", gain: 0.14, delay: 0.32 });
}

export function sfxBust() {
  tone({ freq: 196, duration: 0.18, type: "sawtooth", gain: 0.14 });
  tone({ freq: 155, duration: 0.22, type: "sawtooth", gain: 0.12, delay: 0.12 });
  tone({ freq: 98, duration: 0.36, type: "square", gain: 0.16, delay: 0.26, slide: -30 });
}

export function pauseAudio() {
  try {
    htmlUnlock?.pause?.();
  } catch {
    // Unlock pause is best-effort.
  }
  try {
    if (ctx && ctx.state === "running" && typeof ctx.suspend === "function") {
      const suspended = ctx.suspend();
      if (suspended && typeof suspended.catch === "function") suspended.catch(() => {});
    }
  } catch {
    // Suspending is best-effort.
  }
}

export function bindAudioUnlock() {
  if (audioBound) return;
  audioBound = true;
  const kick = () => {
    unlockAudio();
  };
  ["pointerdown", "touchend", "keydown"].forEach((event) => {
    window.addEventListener(event, kick, { passive: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") pauseAudio();
    else unlockAudio();
  });
  window.addEventListener("pagehide", pauseAudio);
  window.addEventListener("pageshow", () => unlockAudio());
}
