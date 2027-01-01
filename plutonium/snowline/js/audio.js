const MUTE_KEY = "snowline-muted";

let ctx = null;
let master = null;
let muted = readMuted();
let unlocked = false;
let htmlUnlock = null;
let silentWavUrl = null;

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
    // Storage can be unavailable.
  }
}

function setPlaybackSession() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
  } catch {
    // Older WebKit builds ignore audio session hints.
  }
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function encodeWav(samples, sampleRate = 22050) {
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeString = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clipped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true);
    offset += 2;
  }
  return `data:audio/wav;base64,${bytesToBase64(new Uint8Array(buffer))}`;
}

function silentUrl() {
  if (!silentWavUrl) {
    const samples = new Float32Array(Math.floor(22050 * 0.08));
    silentWavUrl = encodeWav(samples);
  }
  return silentWavUrl;
}

function ensureHtmlUnlock() {
  if (htmlUnlock) return htmlUnlock;
  htmlUnlock = new Audio(silentUrl());
  htmlUnlock.preload = "auto";
  htmlUnlock.setAttribute("playsinline", "true");
  htmlUnlock.playsInline = true;
  return htmlUnlock;
}

export function isMuted() {
  return muted;
}

export function setMuted(next) {
  muted = Boolean(next);
  persistMuted();
  if (master) master.gain.value = muted ? 0 : 0.9;
  return muted;
}

export function toggleMute() {
  return setMuted(!muted);
}

function ensureContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  master.connect(ctx.destination);
  return ctx;
}

export function unlockAudio() {
  setPlaybackSession();
  const audio = ensureContext();
  try {
    const tag = ensureHtmlUnlock();
    tag.muted = true;
    const playAttempt = tag.play();
    if (playAttempt && typeof playAttempt.then === "function") {
      playAttempt.then(() => {
        tag.pause();
        tag.currentTime = 0;
        tag.muted = false;
      }).catch(() => {});
    }
  } catch {
    // Gesture unlock can fail before first tap.
  }
  if (audio && audio.state !== "running") {
    try {
      const resumed = audio.resume();
      if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
    } catch {
      // Resume may still be blocked.
    }
  }
  unlocked = Boolean(audio && audio.state === "running") || unlocked;
  return unlocked;
}

function tone({ freq, dur, type = "square", gain = 0.08, slide = 0, delay = 0 }) {
  if (muted) return;
  const audio = ensureContext();
  if (!audio) return;
  const t0 = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const g = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.onended = () => {
    try { osc.disconnect(); g.disconnect(); } catch { /* already released */ }
  };
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst({ dur = 0.12, gain = 0.05, delay = 0, hp = 800 }) {
  if (muted) return;
  const audio = ensureContext();
  if (!audio) return;
  const t0 = audio.currentTime + delay;
  const length = Math.floor(audio.sampleRate * dur);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = hp;
  const g = audio.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.onended = () => {
    try { src.disconnect(); filter.disconnect(); g.disconnect(); } catch { /* already released */ }
  };
  src.start(t0);
}

export function sfxClick() {
  tone({ freq: 880, dur: 0.05, gain: 0.05 });
}

export function sfxCarve() {
  noiseBurst({ dur: 0.2, gain: 0.08, hp: 1400 });
  tone({ freq: 520, dur: 0.18, type: "triangle", gain: 0.055, slide: -240 });
  tone({ freq: 280, dur: 0.12, type: "square", gain: 0.03, slide: -80, delay: 0.04 });
}

export function sfxSparkle() {
  tone({ freq: 880, dur: 0.07, gain: 0.06 });
  tone({ freq: 1174, dur: 0.08, gain: 0.06, delay: 0.06 });
  tone({ freq: 1568, dur: 0.12, gain: 0.07, delay: 0.12 });
  noiseBurst({ dur: 0.1, gain: 0.035, hp: 2400, delay: 0.02 });
}

export function sfxSnowThud() {
  noiseBurst({ dur: 0.22, gain: 0.09, hp: 280 });
  tone({ freq: 110, dur: 0.18, type: "triangle", gain: 0.07, slide: -40 });
  tone({ freq: 72, dur: 0.16, type: "square", gain: 0.04, delay: 0.04 });
}

export function sfxWin() {
  tone({ freq: 523, dur: 0.09, gain: 0.07 });
  tone({ freq: 659, dur: 0.09, gain: 0.07, delay: 0.08 });
  tone({ freq: 784, dur: 0.14, gain: 0.08, delay: 0.16 });
}

export function sfxMiss() {
  tone({ freq: 196, dur: 0.12, type: "sawtooth", gain: 0.05, slide: -40 });
}

export function sfxWipeout() {
  sfxSnowThud();
  noiseBurst({ dur: 0.28, gain: 0.08, hp: 400 });
  tone({ freq: 140, dur: 0.3, type: "sawtooth", gain: 0.06, slide: -80 });
}

export function sfxFanfare() {
  const notes = [392, 523, 659, 784, 1046];
  notes.forEach((freq, i) => tone({ freq, dur: 0.16, gain: 0.07, delay: i * 0.1 }));
}

export function sfxMilestone(score = 100) {
  const tier = Math.max(1, Math.min(5, Math.round((Number(score) || 100) / 100)));
  const root = 392 + (tier - 1) * 36;
  const notes = [root, root * 1.25, root * 1.5, root * 2];
  notes.forEach((freq, i) => tone({ freq, dur: 0.14 + tier * 0.02, gain: 0.06 + tier * 0.008, delay: i * 0.09 }));
  if (tier >= 3) tone({ freq: root * 2.5, dur: 0.22, gain: 0.07, delay: 0.38 });
  if (tier >= 5) {
    tone({ freq: root * 3, dur: 0.28, gain: 0.08, delay: 0.52 });
    noiseBurst({ dur: 0.18, gain: 0.04, hp: 1800, delay: 0.2 });
  }
}

export function sfxWobble() {
  tone({ freq: 180, dur: 0.16, type: "sawtooth", gain: 0.05, slide: 40 });
  tone({ freq: 140, dur: 0.18, type: "triangle", gain: 0.04, delay: 0.12, slide: -30 });
  noiseBurst({ dur: 0.2, gain: 0.05, hp: 500 });
}

export function sfxDrop() {
  sfxCarve();
}
