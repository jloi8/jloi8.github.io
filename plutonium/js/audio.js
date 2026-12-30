const MUTE_KEY = "plutonium-muted";

let ctx = null;
let master = null;
let compressor = null;
let muted = readMuted();
let unlocked = false;
let htmlUnlock = null;
let silentWavUrl = null;
let needsRecovery = false;
let timeAtHide = -1;
let hiddenAtMs = 0;
let lastGestureMs = 0;
let audioBound = false;
let lastRecoverAt = 0;
let pageHidden = false;
const wavCache = new Map();
const htmlPool = new Map();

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

function setPlaybackSession() {
  try {
    if (navigator.audioSession) {
      navigator.audioSession.type = "playback";
    }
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

function synthSamples({ duration, sampleRate = 22050, render }) {
  const length = Math.max(1, Math.floor(sampleRate * duration));
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i += 1) samples[i] = render(i / sampleRate, i, sampleRate);
  return samples;
}

function wavUrl(key, factory) {
  if (!wavCache.has(key)) wavCache.set(key, factory());
  return wavCache.get(key);
}

function silentUrl() {
  if (!silentWavUrl) {
    silentWavUrl = encodeWav(synthSamples({ duration: 0.08, render: () => 0 }));
  }
  return silentWavUrl;
}

function clickWav() {
  return wavUrl("click", () =>
    encodeWav(
      synthSamples({
        duration: 0.07,
        render: (t) => {
          const env = Math.exp(-t * 48);
          return env * (Math.sin(2 * Math.PI * 1680 * t) * 0.42 + Math.sin(2 * Math.PI * 420 * t) * 0.28);
        },
      }),
    ),
  );
}

function chimeWav() {
  return wavUrl("chime", () =>
    encodeWav(
      synthSamples({
        duration: 0.32,
        render: (t) => {
          const first = t < 0.16 ? Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 10) : 0;
          const secondT = Math.max(0, t - 0.09);
          const second = t >= 0.09 ? Math.sin(2 * Math.PI * 1318 * secondT) * Math.exp(-secondT * 9) : 0;
          return (first * 0.38 + second * 0.42);
        },
      }),
    ),
  );
}

function squareAt(t, freq) {
  return Math.sin(2 * Math.PI * freq * t) >= 0 ? 1 : -1;
}

function triangleAt(t, freq) {
  const phase = (t * freq) % 1;
  return phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4;
}

const SUCCESS_HOLD_MS = 420;
let successHoldUntil = 0;

function fanfareDelaySec() {
  return Math.max(0, (successHoldUntil - Date.now()) / 1000);
}

export const PLANET_FANFARE_ORDER = ["Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto", "Deep Space"];

const PLANET_FANFARES = {
  Mars: {
    duration: 0.36,
    root: 261.63,
    vibrato: 0,
    lead: [
      { freq: 523.25, start: 0.0, dur: 0.08, peak: 0.13 },
      { freq: 659.25, start: 0.09, dur: 0.08, peak: 0.135 },
      { freq: 783.99, start: 0.18, dur: 0.14, peak: 0.14 },
    ],
    bass: [],
    harmony: [],
    shimmer: [],
    drums: [],
    echo: [],
  },
  Jupiter: {
    duration: 0.68,
    root: 293.66,
    vibrato: 0,
    lead: [
      { freq: 587.33, start: 0.0, dur: 0.1, peak: 0.125 },
      { freq: 739.99, start: 0.11, dur: 0.1, peak: 0.13 },
      { freq: 880.0, start: 0.22, dur: 0.1, peak: 0.13 },
      { freq: 1174.66, start: 0.34, dur: 0.24, peak: 0.135 },
    ],
    bass: [
      { freq: 146.83, start: 0.0, dur: 0.32, peak: 0.075 },
      { freq: 220.0, start: 0.34, dur: 0.26, peak: 0.07 },
    ],
    harmony: [],
    shimmer: [],
    drums: [],
    echo: [],
  },
  Saturn: {
    duration: 0.96,
    root: 329.63,
    vibrato: 0,
    lead: [
      { freq: 659.25, start: 0.0, dur: 0.09, peak: 0.12 },
      { freq: 830.61, start: 0.1, dur: 0.09, peak: 0.125 },
      { freq: 987.77, start: 0.2, dur: 0.1, peak: 0.125 },
      { freq: 1318.51, start: 0.32, dur: 0.28, peak: 0.13 },
    ],
    bass: [
      { freq: 164.81, start: 0.0, dur: 0.3, peak: 0.07 },
      { freq: 246.94, start: 0.32, dur: 0.42, peak: 0.068 },
    ],
    harmony: [
      { freq: 415.3, start: 0.0, dur: 0.28, peak: 0.055 },
      { freq: 493.88, start: 0.32, dur: 0.4, peak: 0.055 },
    ],
    shimmer: [
      { freq: 1318.51, start: 0.42, dur: 0.07, peak: 0.04 },
      { freq: 1661.22, start: 0.5, dur: 0.07, peak: 0.04 },
      { freq: 1975.53, start: 0.58, dur: 0.07, peak: 0.042 },
      { freq: 2637.02, start: 0.66, dur: 0.16, peak: 0.038 },
    ],
    drums: [],
    echo: [],
  },
  Uranus: {
    duration: 1.28,
    root: 349.23,
    vibrato: 0,
    lead: [
      { freq: 698.46, start: 0.0, dur: 0.09, peak: 0.118 },
      { freq: 880.0, start: 0.1, dur: 0.09, peak: 0.122 },
      { freq: 1046.5, start: 0.2, dur: 0.09, peak: 0.124 },
      { freq: 1396.91, start: 0.3, dur: 0.12, peak: 0.126 },
      { freq: 1760.0, start: 0.44, dur: 0.42, peak: 0.12 },
    ],
    bass: [
      { freq: 174.61, start: 0.0, dur: 0.28, peak: 0.068 },
      { freq: 261.63, start: 0.3, dur: 0.34, peak: 0.066 },
      { freq: 349.23, start: 0.44, dur: 0.52, peak: 0.064 },
    ],
    harmony: [
      { freq: 440.0, start: 0.0, dur: 0.28, peak: 0.052 },
      { freq: 523.25, start: 0.3, dur: 0.32, peak: 0.052 },
      { freq: 698.46, start: 0.44, dur: 0.5, peak: 0.05 },
    ],
    shimmer: [
      { freq: 1396.91, start: 0.5, dur: 0.08, peak: 0.038 },
      { freq: 1760.0, start: 0.6, dur: 0.08, peak: 0.038 },
      { freq: 2093.0, start: 0.7, dur: 0.08, peak: 0.04 },
      { freq: 2793.83, start: 0.8, dur: 0.22, peak: 0.036 },
    ],
    drums: [],
    echo: [],
  },
  Neptune: {
    duration: 1.62,
    root: 392.0,
    vibrato: 7.5,
    lead: [
      { freq: 783.99, start: 0.0, dur: 0.1, peak: 0.115 },
      { freq: 987.77, start: 0.11, dur: 0.1, peak: 0.118 },
      { freq: 1174.66, start: 0.22, dur: 0.1, peak: 0.12 },
      { freq: 1567.98, start: 0.34, dur: 0.12, peak: 0.122 },
      { freq: 1975.53, start: 0.48, dur: 0.16, peak: 0.118 },
      { freq: 1567.98, start: 0.68, dur: 0.52, peak: 0.112 },
    ],
    bass: [
      { freq: 196.0, start: 0.0, dur: 0.32, peak: 0.066 },
      { freq: 293.66, start: 0.34, dur: 0.32, peak: 0.064 },
      { freq: 392.0, start: 0.68, dur: 0.62, peak: 0.062 },
    ],
    harmony: [
      { freq: 493.88, start: 0.0, dur: 0.3, peak: 0.05 },
      { freq: 587.33, start: 0.34, dur: 0.32, peak: 0.05 },
      { freq: 783.99, start: 0.68, dur: 0.58, peak: 0.048 },
    ],
    shimmer: [
      { freq: 1567.98, start: 0.56, dur: 0.09, peak: 0.036 },
      { freq: 1975.53, start: 0.68, dur: 0.09, peak: 0.036 },
      { freq: 2349.32, start: 0.8, dur: 0.1, peak: 0.038 },
      { freq: 3135.96, start: 0.94, dur: 0.28, peak: 0.034 },
    ],
    drums: [
      { kind: "kick", start: 0.0, dur: 0.08, peak: 0.07 },
      { kind: "hat", start: 0.34, dur: 0.04, peak: 0.035 },
      { kind: "snare", start: 0.68, dur: 0.08, peak: 0.045 },
    ],
    echo: [],
  },
  Pluto: {
    duration: 2.32,
    root: 440.0,
    vibrato: 0,
    lead: [
      { freq: 880.0, start: 0.0, dur: 0.1, peak: 0.112 },
      { freq: 1108.73, start: 0.11, dur: 0.1, peak: 0.116 },
      { freq: 1318.51, start: 0.22, dur: 0.1, peak: 0.118 },
      { freq: 1760.0, start: 0.34, dur: 0.12, peak: 0.12 },
      { freq: 1318.51, start: 0.48, dur: 0.1, peak: 0.116 },
      { freq: 1760.0, start: 0.6, dur: 0.12, peak: 0.12 },
      { freq: 2093.0, start: 0.76, dur: 0.86, peak: 0.118 },
    ],
    bass: [
      { freq: 220.0, start: 0.0, dur: 0.32, peak: 0.064 },
      { freq: 277.18, start: 0.34, dur: 0.32, peak: 0.062 },
      { freq: 329.63, start: 0.6, dur: 0.28, peak: 0.062 },
      { freq: 440.0, start: 0.76, dur: 1.05, peak: 0.06 },
    ],
    harmony: [
      { freq: 554.37, start: 0.0, dur: 0.3, peak: 0.048 },
      { freq: 659.25, start: 0.34, dur: 0.3, peak: 0.048 },
      { freq: 880.0, start: 0.6, dur: 0.28, peak: 0.046 },
      { freq: 1108.73, start: 0.76, dur: 0.9, peak: 0.046 },
    ],
    shimmer: [
      { freq: 1760.0, start: 0.84, dur: 0.1, peak: 0.034 },
      { freq: 2217.46, start: 0.96, dur: 0.1, peak: 0.034 },
      { freq: 2637.02, start: 1.08, dur: 0.1, peak: 0.036 },
      { freq: 3520.0, start: 1.2, dur: 0.36, peak: 0.032 },
    ],
    drums: [
      { kind: "kick", start: 0.0, dur: 0.08, peak: 0.068 },
      { kind: "hat", start: 0.22, dur: 0.035, peak: 0.032 },
      { kind: "snare", start: 0.48, dur: 0.08, peak: 0.044 },
      { kind: "hat", start: 0.6, dur: 0.035, peak: 0.03 },
      { kind: "kick", start: 0.76, dur: 0.1, peak: 0.07 },
    ],
    echo: [
      { freq: 1760.0, start: 1.18, dur: 0.16, peak: 0.04 },
      { freq: 2093.0, start: 1.38, dur: 0.18, peak: 0.038 },
      { freq: 1760.0, start: 1.6, dur: 0.2, peak: 0.032 },
      { freq: 2093.0, start: 1.84, dur: 0.28, peak: 0.028 },
    ],
  },
  "Deep Space": {
    duration: 2.72,
    root: 523.25,
    vibrato: 4.2,
    lead: [
      { freq: 1046.5, start: 0.0, dur: 0.09, peak: 0.11 },
      { freq: 1318.51, start: 0.1, dur: 0.09, peak: 0.114 },
      { freq: 1567.98, start: 0.2, dur: 0.09, peak: 0.116 },
      { freq: 2093.0, start: 0.3, dur: 0.1, peak: 0.118 },
      { freq: 1567.98, start: 0.42, dur: 0.09, peak: 0.114 },
      { freq: 2093.0, start: 0.54, dur: 0.1, peak: 0.118 },
      { freq: 2637.02, start: 0.68, dur: 0.14, peak: 0.112 },
      { freq: 2093.0, start: 0.86, dur: 0.92, peak: 0.11 },
    ],
    bass: [
      { freq: 261.63, start: 0.0, dur: 0.28, peak: 0.06 },
      { freq: 329.63, start: 0.3, dur: 0.28, peak: 0.058 },
      { freq: 392.0, start: 0.54, dur: 0.28, peak: 0.058 },
      { freq: 523.25, start: 0.86, dur: 1.2, peak: 0.056 },
    ],
    harmony: [
      { freq: 659.25, start: 0.0, dur: 0.28, peak: 0.046 },
      { freq: 783.99, start: 0.3, dur: 0.28, peak: 0.046 },
      { freq: 1046.5, start: 0.54, dur: 0.28, peak: 0.044 },
      { freq: 1318.51, start: 0.86, dur: 0.96, peak: 0.044 },
    ],
    shimmer: [
      { freq: 2093.0, start: 0.92, dur: 0.09, peak: 0.032 },
      { freq: 2637.02, start: 1.04, dur: 0.09, peak: 0.032 },
      { freq: 3135.96, start: 1.16, dur: 0.1, peak: 0.034 },
      { freq: 4186.01, start: 1.3, dur: 0.12, peak: 0.03 },
      { freq: 3135.96, start: 1.48, dur: 0.14, peak: 0.028 },
      { freq: 4186.01, start: 1.68, dur: 0.42, peak: 0.026 },
    ],
    drums: [
      { kind: "kick", start: 0.0, dur: 0.08, peak: 0.064 },
      { kind: "hat", start: 0.2, dur: 0.03, peak: 0.03 },
      { kind: "snare", start: 0.42, dur: 0.07, peak: 0.042 },
      { kind: "hat", start: 0.54, dur: 0.03, peak: 0.028 },
      { kind: "kick", start: 0.68, dur: 0.08, peak: 0.064 },
      { kind: "snare", start: 0.86, dur: 0.1, peak: 0.044 },
    ],
    echo: [
      { freq: 2093.0, start: 1.22, dur: 0.14, peak: 0.036 },
      { freq: 2637.02, start: 1.4, dur: 0.14, peak: 0.034 },
      { freq: 3135.96, start: 1.58, dur: 0.16, peak: 0.03 },
      { freq: 2093.0, start: 1.8, dur: 0.18, peak: 0.028 },
      { freq: 2637.02, start: 2.02, dur: 0.2, peak: 0.024 },
      { freq: 4186.01, start: 2.26, dur: 0.28, peak: 0.022 },
    ],
  },
};

function fanfareScore(planet) {
  return PLANET_FANFARES[planet] || PLANET_FANFARES.Mars;
}

function fanfareLayerNames(score) {
  return ["lead", "bass", "harmony", "shimmer", "drums", "echo"].filter((layer) => (score[layer] || []).length > 0);
}

function fanfareNoteCount(score) {
  return fanfareLayerNames(score).reduce((sum, layer) => sum + score[layer].length, 0);
}

export function fanfareDuration(planet = "Mars") {
  return fanfareScore(planet).duration;
}

export function fanfareProfile(planet = "Mars") {
  const score = fanfareScore(planet);
  const layers = fanfareLayerNames(score);
  return {
    planet,
    duration: score.duration,
    root: score.root,
    vibrato: score.vibrato || 0,
    notes: fanfareNoteCount(score),
    layers: layers.length,
    layerNames: layers,
    signature: JSON.stringify(score),
  };
}

function leadWave(local, freq, vibrato) {
  const modulated = vibrato ? freq * (1 + 0.012 * Math.sin(2 * Math.PI * vibrato * local)) : freq;
  return squareAt(local, modulated);
}

function drumSample(kind, local) {
  if (kind === "kick") {
    const freq = 92 * Math.exp(-local * 18);
    return Math.sin(2 * Math.PI * freq * local) * Math.exp(-local * 22);
  }
  const noise = Math.sin(local * 43758.5453) * 43758.5453;
  const hashed = noise - Math.floor(noise);
  const grit = hashed * 2 - 1;
  if (kind === "hat") return grit * Math.exp(-local * 70);
  return grit * Math.exp(-local * 28);
}

function renderFanfareSample(score, t) {
  let sample = 0;
  const paint = (notes, wave, decay, tail) => {
    (notes || []).forEach((note) => {
      if (t < note.start) return;
      const local = t - note.start;
      if (local > note.dur + tail) return;
      const env = Math.exp(-local * decay);
      sample += wave(local, note.freq) * env * note.peak;
    });
  };
  paint(score.lead, (local, freq) => leadWave(local, freq, score.vibrato), 6.2, 0.08);
  paint(score.bass, triangleAt, 4.2, 0.1);
  paint(score.harmony, triangleAt, 4.6, 0.1);
  paint(score.shimmer, triangleAt, 8.5, 0.08);
  paint(score.echo, (local, freq) => leadWave(local, freq, score.vibrato), 7.4, 0.08);
  (score.drums || []).forEach((hit) => {
    if (t < hit.start) return;
    const local = t - hit.start;
    if (local > hit.dur + 0.04) return;
    sample += drumSample(hit.kind, local) * hit.peak;
  });
  return Math.max(-0.92, Math.min(0.92, sample));
}

function successWav() {
  return wavUrl("success", () =>
    encodeWav(
      synthSamples({
        duration: 0.42,
        render: (t) => {
          const notes = [523.25, 659.25, 783.99, 1046.5];
          let sample = 0;
          notes.forEach((freq, i) => {
            const start = i * 0.07;
            if (t < start) return;
            const local = t - start;
            const env = Math.exp(-local * 9);
            sample += squareAt(local, freq) * env * 0.16;
          });
          return sample;
        },
      }),
    ),
  );
}

function fanfareWav(planet = "Mars") {
  const score = fanfareScore(planet);
  return wavUrl(`planet-fanfare-${planet}`, () =>
    encodeWav(
      synthSamples({
        duration: score.duration,
        render: (t) => renderFanfareSample(score, t),
      }),
    ),
  );
}

function failureWav() {
  return wavUrl("failure", () =>
    encodeWav(
      synthSamples({
        duration: 0.46,
        render: (t) => {
          const notes = [392, 311.13, 246.94];
          let sample = 0;
          notes.forEach((freq, i) => {
            const start = i * 0.12;
            if (t < start) return;
            const local = t - start;
            const env = Math.exp(-local * 7);
            const wave = i === 2 ? Math.sin(2 * Math.PI * freq * local) : squareAt(local, freq);
            sample += wave * env * 0.18;
          });
          return sample;
        },
      }),
    ),
  );
}

function tickerWav() {
  return wavUrl("ticker", () =>
    encodeWav(
      synthSamples({
        duration: 0.045,
        render: (t) => {
          const env = Math.exp(-t * 92);
          return env * (Math.sin(2 * Math.PI * 2140 * t) * 0.38 + Math.sin(2 * Math.PI * 980 * t) * 0.22);
        },
      }),
    ),
  );
}

function lockWav() {
  return wavUrl("lock", () =>
    encodeWav(
      synthSamples({
        duration: 0.09,
        render: (t) => {
          const env = Math.exp(-t * 38);
          return env * (Math.sin(2 * Math.PI * 420 * t) * 0.42 + Math.sin(2 * Math.PI * 1680 * t) * 0.18);
        },
      }),
    ),
  );
}

export function thrusterDuration(points = 10) {
  const t = Math.max(0, Math.min(1, (Number(points) - 10) / 70));
  return 0.92 + t * 0.98;
}

function liftoffWav() {
  return wavUrl("liftoff", () =>
    encodeWav(
      synthSamples({
        duration: 1.12,
        render: (time) => {
          const attack = Math.min(1, time / 0.08);
          const release = Math.max(0, 1 - time / 1.12);
          const env = attack * release * release;
          const rumble = Math.sin(2 * Math.PI * 38 * time);
          const sub = Math.sin(2 * Math.PI * 24 * time);
          const crackle = (Math.random() * 2 - 1) * (time < 0.18 ? 0.28 : 0.12);
          return env * (rumble * 0.42 + sub * 0.34 + crackle);
        },
      }),
    ),
  );
}

function thrusterWav(points = 10) {
  const t = Math.max(0, Math.min(1, (Number(points) - 10) / 70));
  const key = `thruster-deep-${Math.round(t * 10)}`;
  return wavUrl(key, () => {
    const duration = thrusterDuration(points);
    return encodeWav(
      synthSamples({
        duration,
        render: (time) => {
          const attack = Math.min(1, time / (0.05 + t * 0.04));
          const release = Math.max(0, 1 - time / duration);
          const env = attack * release * release;
          const rumble = Math.sin(2 * Math.PI * (46 - t * 12) * time);
          const sub = Math.sin(2 * Math.PI * (28 - t * 6) * time);
          const noise = Math.random() * 2 - 1;
          return env * (rumble * (0.38 + t * 0.18) + sub * (0.28 + t * 0.16) + noise * (0.12 + t * 0.14));
        },
      }),
    );
  });
}

function ensureHtmlUnlock() {
  if (htmlUnlock) return htmlUnlock;
  htmlUnlock = new Audio(silentUrl());
  htmlUnlock.preload = "auto";
  htmlUnlock.playsInline = true;
  htmlUnlock.setAttribute("playsinline", "true");
  htmlUnlock.setAttribute("webkit-playsinline", "true");
  htmlUnlock.volume = 0.01;
  return htmlUnlock;
}

function htmlPlayer(url) {
  let el = htmlPool.get(url);
  if (el) return el;
  el = new Audio(url);
  el.playsInline = true;
  el.setAttribute("playsinline", "true");
  el.setAttribute("webkit-playsinline", "true");
  el.preload = "auto";
  htmlPool.set(url, el);
  return el;
}

function playHtml(url, volume = 1) {
  if (muted || pageHidden) return false;
  try {
    const el = htmlPlayer(url);
    el.volume = Math.max(0, Math.min(1, volume));
    try {
      el.currentTime = 0;
    } catch {
      // Some WebKit builds reject currentTime before metadata lands.
    }
    const play = el.play();
    if (play && typeof play.catch === "function") {
      play.catch(() => {
        try {
          unlockHtmlAudio();
          const retry = el.play();
          if (retry && typeof retry.catch === "function") retry.catch(() => {});
        } catch {
          // HTML audio fallback is best-effort.
        }
      });
    }
    return true;
  } catch {
    // HTML audio fallback is best-effort.
    return false;
  }
}

function pauseHtmlPlayers() {
  try {
    htmlUnlock?.pause?.();
  } catch {
    // Unlock element pause is best-effort.
  }
  htmlPool.forEach((el) => {
    try {
      el.pause();
    } catch {
      // Pooled fallback players are best-effort.
    }
  });
}

function resetHtmlUnlock() {
  try {
    htmlUnlock?.pause?.();
  } catch {
    // A stuck unlock element is discarded below.
  }
  htmlUnlock = null;
}

function unlockHtmlAudio() {
  try {
    const el = ensureHtmlUnlock();
    el.currentTime = 0;
    const play = el.play();
    if (play && typeof play.catch === "function") play.catch(() => {});
  } catch {
    // Ignore unlock failures; Web Audio may still succeed.
    resetHtmlUnlock();
  }
}

function gestureIsLive() {
  return Date.now() - lastGestureMs < 1200;
}

function markNeedsRecovery() {
  needsRecovery = true;
  hiddenAtMs = Date.now();
  if (!ctx) {
    timeAtHide = -1;
    return;
  }
  try {
    timeAtHide = ctx.currentTime;
  } catch {
    timeAtHide = -1;
  }
}

function clockLooksFrozen(ac) {
  if (!ac) return true;
  try {
    const now = ac.currentTime;
    if (!Number.isFinite(now)) return true;
    if (!needsRecovery || timeAtHide < 0) return false;
    const wallMs = Date.now() - hiddenAtMs;
    return ac.state === "running" && wallMs >= 20 && now <= timeAtHide;
  } catch {
    return true;
  }
}

function destroyContext() {
  try {
    ctx?.close();
  } catch {
    // Closing a stuck iOS context is best-effort.
  }
  ctx = null;
  master = null;
  compressor = null;
  timeAtHide = -1;
}

function bindContextRecovery(ac) {
  if (!ac || ac.__plutoniumBound) return;
  ac.__plutoniumBound = true;
  ac.onstatechange = () => {
    if (ac.state === "interrupted" || ac.state === "suspended" || ac.state === "closed") {
      needsRecovery = true;
    }
  };
}

function ensureContext() {
  try {
    if (ctx && ctx.state === "closed") destroyContext();
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.92;
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 10;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.16;
      master.connect(compressor);
      compressor.connect(ctx.destination);
      bindContextRecovery(ctx);
    }
    return ctx;
  } catch {
    return null;
  }
}

function contextNeedsRebuild(ac) {
  if (!ac) return false;
  if (ac.state === "closed" || ac.state === "interrupted") return true;
  if (needsRecovery && ac.state !== "running") return true;
  if (needsRecovery && clockLooksFrozen(ac)) return true;
  return false;
}

function resumeOnReturn() {
  setPlaybackSession();
  pageHidden = false;
  if (!unlocked || !ctx) return ctx;
  if (ctx.state === "closed" || ctx.state === "interrupted") {
    needsRecovery = true;
    return ctx;
  }
  if (ctx.state === "suspended" || ctx.state !== "running") {
    resumeContext(ctx);
  }
  needsRecovery = true;
  return ctx;
}

function recoverFromGesture() {
  setPlaybackSession();
  pageHidden = false;
  unlockHtmlAudio();
  if (ctx && contextNeedsRebuild(ctx)) destroyContext();
  const ac = ensureContext();
  if (!ac) {
    unlocked = true;
    needsRecovery = true;
    return null;
  }
  kickSilentBuffer(ac);
  if (ac.state === "suspended" || ac.state === "interrupted" || ac.state !== "running") {
    try {
      const resume = ac.resume();
      if (resume && typeof resume.then === "function") {
        resume
          .then(() => {
            if (ctx && ctx.state === "running" && !clockLooksFrozen(ctx)) {
              needsRecovery = false;
              return;
            }
            if (!gestureIsLive()) {
              needsRecovery = true;
              return;
            }
            destroyContext();
            const rebuilt = ensureContext();
            if (rebuilt) {
              kickSilentBuffer(rebuilt);
              resumeContext(rebuilt);
              if (rebuilt.state === "running") needsRecovery = false;
            }
          })
          .catch(() => {
            needsRecovery = true;
            if (!gestureIsLive()) return;
            destroyContext();
            const rebuilt = ensureContext();
            if (rebuilt) {
              kickSilentBuffer(rebuilt);
              resumeContext(rebuilt);
              if (rebuilt.state === "running") needsRecovery = false;
            }
          });
      }
    } catch {
      destroyContext();
      const rebuilt = ensureContext();
      if (rebuilt) {
        kickSilentBuffer(rebuilt);
        resumeContext(rebuilt);
      }
    }
  }
  if (ctx && ctx.state === "running" && !clockLooksFrozen(ctx)) {
    needsRecovery = false;
  } else {
    needsRecovery = true;
  }
  unlocked = true;
  return ctx;
}

export function recoverAudio() {
  if (gestureIsLive()) return recoverFromGesture();
  return resumeOnReturn();
}

function kickSilentBuffer(ac) {
  try {
    const buffer = ac.createBuffer(1, 1, 22050);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.connect(ac.destination);
    src.start(0);
  } catch {
    // Some locked contexts reject graph work until resume completes.
  }
}

function resumeContext(ac) {
  if (!ac || ac.state === "running") return;
  try {
    const resume = ac.resume();
    if (resume && typeof resume.catch === "function") resume.catch(() => {});
  } catch {
    // Resume can throw if called outside a gesture on older iOS.
  }
}

function audio() {
  const ac = ensureContext();
  if (!ac) return null;
  resumeContext(ac);
  return ac;
}

function output() {
  const ac = audio();
  if (!ac || !master) return null;
  return { ac, dest: master };
}

function releaseWhenEnded(source, nodes = []) {
  if (!source) return;
  source.onended = () => {
    try {
      source.disconnect();
    } catch {
      // Node may already be disconnected.
    }
    nodes.forEach((node) => {
      try {
        node?.disconnect?.();
      } catch {
        // Extra nodes are released with the source.
      }
    });
  };
}

function withAudio(webPlay, htmlFallback) {
  if (muted || pageHidden) return;
  recoverAudio();
  const out = output();
  if (!out) {
    htmlFallback?.();
    return;
  }
  const run = () => {
    try {
      webPlay(out.ac, out.dest);
    } catch {
      htmlFallback?.();
    }
  };
  if (out.ac.state === "running" && !clockLooksFrozen(out.ac)) {
    run();
    return;
  }
  htmlFallback?.();
  if (gestureIsLive() && contextNeedsRebuild(out.ac)) {
    recoverFromGesture();
    const rebuilt = output();
    if (rebuilt && rebuilt.ac.state === "running" && !clockLooksFrozen(rebuilt.ac)) {
      try {
        webPlay(rebuilt.ac, rebuilt.dest);
        return;
      } catch {
        htmlFallback?.();
      }
    }
  }
  resumeContext(out.ac);
}

export function setMuted(value) {
  muted = Boolean(value);
  persistMuted();
  if (master) {
    try {
      master.gain.setTargetAtTime(muted ? 0 : 0.92, master.context.currentTime, 0.015);
    } catch {
      master.gain.value = muted ? 0 : 0.92;
    }
  }
}

export function isMuted() {
  return muted;
}

export function unlockAudio() {
  recoverAudio();
}

export function audioDebugState() {
  return {
    muted,
    unlocked,
    needsRecovery,
    contextState: ctx ? ctx.state : "none",
    currentTime: ctx ? ctx.currentTime : 0,
    sessionType: navigator.audioSession?.type || null,
    masterGain: master ? master.gain.value : null,
  };
}

export function pauseAudio() {
  pageHidden = true;
  markNeedsRecovery();
  pauseHtmlPlayers();
  try {
    if (ctx && ctx.state === "running" && typeof ctx.suspend === "function") {
      const suspended = ctx.suspend();
      if (suspended && typeof suspended.catch === "function") suspended.catch(() => {});
    }
  } catch {
    // Suspending a locked iOS context is best-effort.
  }
}

export function resumeAudio() {
  pageHidden = false;
  resumeOnReturn();
}

export function initAudio() {
  if (audioBound) return;
  audioBound = true;
  muted = readMuted();
  setPlaybackSession();
  const unlock = () => {
    lastGestureMs = Date.now();
    if (
      Date.now() - lastRecoverAt < 40
      && ctx
      && ctx.state === "running"
      && !needsRecovery
    ) {
      return;
    }
    lastRecoverAt = Date.now();
    recoverFromGesture();
  };
  const opts = { capture: true, passive: true };
  window.addEventListener("pointerdown", unlock, opts);
  window.addEventListener("touchstart", unlock, opts);
  window.addEventListener("touchend", unlock, opts);
  window.addEventListener("mousedown", unlock, opts);
  window.addEventListener("click", unlock, opts);
  window.addEventListener("keydown", unlock, opts);
  const hide = () => {
    pauseAudio();
  };
  const show = () => {
    resumeAudio();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || document.visibilityState === "hidden") hide();
    else show();
  });
  window.addEventListener("pagehide", hide);
  window.addEventListener("blur", () => {
    markNeedsRecovery();
  });
  window.addEventListener("pageshow", show);
  window.addEventListener("focus", show);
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
  withAudio((ac, dest) => {
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = envGain(ac, dest, now, peak, attack, dur);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
    osc.connect(gain);
    releaseWhenEnded(osc, [gain]);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  });
}

function noiseBuffer(ac, dur) {
  const buffer = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * dur)), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function noiseBurst({ dur = 0.08, peak = 0.12, hp = 800, lp = 0 }) {
  withAudio((ac, dest) => {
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
  });
}

export function hardwareClick() {
  if (muted) return;
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      const click = ac.createOscillator();
      click.type = "square";
      click.frequency.setValueAtTime(1760, now);
      const clickGain = envGain(ac, dest, now, 0.16, 0.001, 0.028);
      click.connect(clickGain);
      releaseWhenEnded(click, [clickGain]);
      click.start(now);
      click.stop(now + 0.04);

      const body = ac.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(420, now);
      body.frequency.exponentialRampToValueAtTime(180, now + 0.04);
      const bodyGain = envGain(ac, dest, now, 0.18, 0.001, 0.045);
      body.connect(bodyGain);
      releaseWhenEnded(body, [bodyGain]);
      body.start(now);
      body.stop(now + 0.06);

      const src = ac.createBufferSource();
      src.buffer = noiseBuffer(ac, 0.03);
      const filter = ac.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 2200;
      const noiseGain = envGain(ac, dest, now, 0.14, 0.001, 0.024);
      src.connect(filter);
      filter.connect(noiseGain);
      releaseWhenEnded(src, [filter, noiseGain]);
      src.start(now);
    },
    () => playHtml(clickWav(), 0.95),
  );
}

export function soundOnChime() {
  if (muted) return;
  unlockAudio();
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      [880, 1318].forEach((freq, i) => {
        const start = now + i * 0.09;
        const osc = ac.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, start);
        const gain = envGain(ac, dest, start, 0.32, 0.008, 0.18);
        osc.connect(gain);
        releaseWhenEnded(osc, [gain]);
        osc.start(start);
        osc.stop(start + 0.22);
      });
    },
    () => playHtml(chimeWav(), 1),
  );
}

export function chipSlam() {
  hardwareClick();
  tone({ freq: 180, type: "triangle", dur: 0.1, peak: 0.24, slide: -80 });
  noiseBurst({ dur: 0.06, peak: 0.16, hp: 400 });
}

export function reelTick() {
  if (muted) return;
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      const click = ac.createOscillator();
      click.type = "square";
      click.frequency.setValueAtTime(2140, now);
      const clickGain = envGain(ac, dest, now, 0.11, 0.001, 0.018);
      click.connect(clickGain);
      releaseWhenEnded(click, [clickGain]);
      click.start(now);
      click.stop(now + 0.03);

      const body = ac.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(980, now);
      const bodyGain = envGain(ac, dest, now, 0.08, 0.001, 0.022);
      body.connect(bodyGain);
      releaseWhenEnded(body, [bodyGain]);
      body.start(now);
      body.stop(now + 0.03);

      const src = ac.createBufferSource();
      src.buffer = noiseBuffer(ac, 0.02);
      const filter = ac.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 2400;
      const noiseGain = envGain(ac, dest, now, 0.1, 0.001, 0.016);
      src.connect(filter);
      filter.connect(noiseGain);
      releaseWhenEnded(src, [filter, noiseGain]);
      src.start(now);
    },
    () => playHtml(tickerWav(), 0.9),
  );
}

export function reelLock() {
  if (muted) return;
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      const detent = ac.createOscillator();
      detent.type = "square";
      detent.frequency.setValueAtTime(1680, now);
      const detentGain = envGain(ac, dest, now, 0.14, 0.001, 0.03);
      detent.connect(detentGain);
      detent.start(now);
      detent.stop(now + 0.04);

      const body = ac.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(420, now);
      const bodyGain = envGain(ac, dest, now, 0.2, 0.001, 0.07);
      body.connect(bodyGain);
      body.start(now);
      body.stop(now + 0.09);

      const src = ac.createBufferSource();
      src.buffer = noiseBuffer(ac, 0.04);
      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1400;
      const noiseGain = envGain(ac, dest, now, 0.12, 0.001, 0.035);
      src.connect(filter);
      filter.connect(noiseGain);
      src.start(now);
    },
    () => playHtml(lockWav(), 1),
  );
}

export function rocketThruster(points = 10) {
  if (muted) return;
  const t = Math.max(0, Math.min(1, (Number(points) - 10) / 70));
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      const dur = thrusterDuration(points);
      const peak = 0.26 + t * 0.28;
      const rumbleHz = 48 - t * 12;

      const noise = ac.createBufferSource();
      noise.buffer = noiseBuffer(ac, dur + 0.1);
      const low = ac.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.setValueAtTime(240 + t * 160, now);
      low.frequency.exponentialRampToValueAtTime(140 + t * 220, now + dur * 0.4);
      low.frequency.exponentialRampToValueAtTime(70 + t * 50, now + dur);
      const high = ac.createBiquadFilter();
      high.type = "highpass";
      high.frequency.value = 36 + t * 18;
      const noiseGain = ac.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.exponentialRampToValueAtTime(peak, now + 0.05 + t * 0.04);
      noiseGain.gain.exponentialRampToValueAtTime(peak * 0.74, now + dur * 0.58);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      noise.connect(high);
      high.connect(low);
      low.connect(noiseGain);
      noiseGain.connect(dest);
      noise.start(now);
      noise.stop(now + dur + 0.06);

      const rumble = ac.createOscillator();
      rumble.type = "sawtooth";
      rumble.frequency.setValueAtTime(rumbleHz, now);
      rumble.frequency.exponentialRampToValueAtTime(Math.max(28, rumbleHz - 10 - t * 6), now + dur);
      const rumbleFilter = ac.createBiquadFilter();
      rumbleFilter.type = "lowpass";
      rumbleFilter.frequency.value = 120 + t * 50;
      const rumbleGain = envGain(ac, dest, now, 0.18 + t * 0.2, 0.06, dur);
      rumble.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumble.start(now);
      rumble.stop(now + dur + 0.05);

      const sub = ac.createOscillator();
      sub.type = "sine";
      sub.frequency.setValueAtTime(32 - t * 4, now);
      const subGain = envGain(ac, dest, now, 0.16 + t * 0.16, 0.07, dur);
      sub.connect(subGain);
      sub.start(now);
      sub.stop(now + dur + 0.04);

      const body = ac.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(72 + t * 16, now);
      body.frequency.exponentialRampToValueAtTime(48, now + dur);
      const bodyGain = envGain(ac, dest, now, 0.1 + t * 0.12, 0.06, dur * 0.92);
      body.connect(bodyGain);
      body.start(now);
      body.stop(now + dur + 0.04);
    },
    () => playHtml(thrusterWav(points), 0.78 + t * 0.22),
  );
}

export function rocketLiftoff() {
  if (muted) return;
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      const dur = 1.12;

      const noise = ac.createBufferSource();
      noise.buffer = noiseBuffer(ac, dur + 0.08);
      const low = ac.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.setValueAtTime(180, now);
      low.frequency.exponentialRampToValueAtTime(420, now + 0.16);
      low.frequency.exponentialRampToValueAtTime(90, now + dur);
      const high = ac.createBiquadFilter();
      high.type = "highpass";
      high.frequency.value = 28;
      const noiseGain = ac.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.46, now + 0.07);
      noiseGain.gain.exponentialRampToValueAtTime(0.34, now + 0.42);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      noise.connect(high);
      high.connect(low);
      low.connect(noiseGain);
      noiseGain.connect(dest);
      noise.start(now);
      noise.stop(now + dur + 0.04);

      const rumble = ac.createOscillator();
      rumble.type = "sawtooth";
      rumble.frequency.setValueAtTime(42, now);
      rumble.frequency.exponentialRampToValueAtTime(26, now + dur);
      const rumbleFilter = ac.createBiquadFilter();
      rumbleFilter.type = "lowpass";
      rumbleFilter.frequency.value = 110;
      const rumbleGain = envGain(ac, dest, now, 0.34, 0.05, dur);
      rumble.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumble.start(now);
      rumble.stop(now + dur + 0.04);

      const sub = ac.createOscillator();
      sub.type = "sine";
      sub.frequency.setValueAtTime(28, now);
      const subGain = envGain(ac, dest, now, 0.3, 0.06, dur);
      sub.connect(subGain);
      sub.start(now);
      sub.stop(now + dur + 0.03);

      const crackle = ac.createBufferSource();
      crackle.buffer = noiseBuffer(ac, 0.2);
      const crackleFilter = ac.createBiquadFilter();
      crackleFilter.type = "bandpass";
      crackleFilter.frequency.value = 980;
      const crackleGain = envGain(ac, dest, now, 0.18, 0.004, 0.16);
      crackle.connect(crackleFilter);
      crackleFilter.connect(crackleGain);
      crackle.start(now);
    },
    () => playHtml(liftoffWav(), 1),
  );
}

export function payoutChime(big = false) {
  rocketThruster(big ? 70 : 30);
}

function scheduleChipNote(ac, dest, { freq, type, start, dur, peak, attack = 0.006, vibrato = 0 }) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (vibrato) {
    const lfo = ac.createOscillator();
    const depth = ac.createGain();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(vibrato, start);
    depth.gain.setValueAtTime(Math.max(1.2, freq * 0.012), start);
    lfo.connect(depth);
    depth.connect(osc.frequency);
    lfo.start(start);
    lfo.stop(start + dur + 0.04);
  }
  const gain = envGain(ac, dest, start, peak, attack, dur);
  osc.connect(gain);
  releaseWhenEnded(osc, [gain]);
  osc.start(start);
  osc.stop(start + dur + 0.04);
}

function scheduleFanfareDrum(ac, dest, hit, start) {
  if (hit.kind === "kick") {
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(92, start);
    osc.frequency.exponentialRampToValueAtTime(42, start + hit.dur);
    const gain = envGain(ac, dest, start, hit.peak, 0.002, hit.dur);
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + hit.dur + 0.03);
    return;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, hit.dur + 0.02);
  const filter = ac.createBiquadFilter();
  filter.type = hit.kind === "hat" ? "highpass" : "bandpass";
  filter.frequency.value = hit.kind === "hat" ? 4200 : 1400;
  const gain = envGain(ac, dest, start, hit.peak, 0.001, hit.dur);
  src.connect(filter);
  filter.connect(gain);
  src.start(start);
}

export function playSuccess() {
  if (muted) return;
  successHoldUntil = Date.now() + SUCCESS_HOLD_MS;
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const start = now + i * 0.07;
        const osc = ac.createOscillator();
        osc.type = "square";
        osc.frequency.setValueAtTime(freq, start);
        const gain = envGain(ac, dest, start, 0.16, 0.004, 0.12);
        osc.connect(gain);
        releaseWhenEnded(osc, [gain]);
        osc.start(start);
        osc.stop(start + 0.14);
      });
    },
    () => playHtml(successWav(), 1),
  );
}

export function playFanfare(planet = "Mars") {
  if (muted) return;
  const score = fanfareScore(planet);
  const delay = fanfareDelaySec();
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime + delay;
      score.lead.forEach((note) => {
        scheduleChipNote(ac, dest, {
          freq: note.freq,
          type: "square",
          start: now + note.start,
          dur: note.dur,
          peak: note.peak,
          attack: 0.008,
          vibrato: score.vibrato,
        });
      });
      score.bass.forEach((note) => {
        scheduleChipNote(ac, dest, {
          freq: note.freq,
          type: "triangle",
          start: now + note.start,
          dur: note.dur,
          peak: note.peak,
          attack: 0.016,
        });
      });
      score.harmony.forEach((note) => {
        scheduleChipNote(ac, dest, {
          freq: note.freq,
          type: "triangle",
          start: now + note.start,
          dur: note.dur,
          peak: note.peak,
          attack: 0.02,
        });
      });
      score.shimmer.forEach((note) => {
        scheduleChipNote(ac, dest, {
          freq: note.freq,
          type: "triangle",
          start: now + note.start,
          dur: note.dur,
          peak: note.peak,
          attack: 0.004,
        });
      });
      score.echo.forEach((note) => {
        scheduleChipNote(ac, dest, {
          freq: note.freq,
          type: "square",
          start: now + note.start,
          dur: note.dur,
          peak: note.peak,
          attack: 0.006,
          vibrato: score.vibrato,
        });
      });
      score.drums.forEach((hit) => {
        scheduleFanfareDrum(ac, dest, hit, now + hit.start);
      });
    },
    () => {
      if (delay > 0.02) {
        setTimeout(() => playHtml(fanfareWav(planet), 0.92), Math.round(delay * 1000));
        return;
      }
      playHtml(fanfareWav(planet), 0.92);
    },
  );
}

export function playFailure() {
  if (muted) return;
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      [392, 311.13, 246.94].forEach((freq, i) => {
        const start = now + i * 0.12;
        const osc = ac.createOscillator();
        osc.type = i === 2 ? "triangle" : "square";
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.92), start + 0.16);
        const gain = envGain(ac, dest, start, 0.18, 0.006, 0.16);
        osc.connect(gain);
        releaseWhenEnded(osc, [gain]);
        osc.start(start);
        osc.stop(start + 0.18);
      });
    },
    () => playHtml(failureWav(), 1),
  );
}

export function playClick() {
  hardwareClick();
}

export function playTick() {
  reelTick();
}

export function playRocket(points = 10) {
  rocketThruster(points);
}

export function playLiftoff() {
  rocketLiftoff();
}

export function missThud() {
  playFailure();
}

export function timerTick() {
  tone({ freq: 740, type: "square", dur: 0.04, peak: 0.12 });
}

export function uiTap() {
  hardwareClick();
}
