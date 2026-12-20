const MUTE_KEY = "plutonium-muted";

let ctx = null;
let master = null;
let compressor = null;
let muted = readMuted();
let unlocked = false;
let htmlUnlock = null;
let silentWavUrl = null;
const wavCache = new Map();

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

function thrusterWav(points = 10) {
  const t = Math.max(0, Math.min(1, (Number(points) - 10) / 70));
  const key = `thruster-${Math.round(t * 10)}`;
  return wavUrl(key, () => {
    const duration = 0.28 + t * 0.95;
    return encodeWav(
      synthSamples({
        duration,
        render: (time) => {
          const attack = Math.min(1, time / (0.03 + t * 0.03));
          const release = Math.max(0, 1 - time / duration);
          const env = attack * release * release;
          const rumble = Math.sin(2 * Math.PI * (72 - t * 24) * time);
          const noise = Math.random() * 2 - 1;
          return env * (rumble * (0.28 + t * 0.22) + noise * (0.18 + t * 0.2));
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

function playHtml(url, volume = 1) {
  if (muted) return;
  try {
    const el = new Audio(url);
    el.playsInline = true;
    el.setAttribute("playsinline", "true");
    el.volume = Math.max(0, Math.min(1, volume));
    const play = el.play();
    if (play && typeof play.catch === "function") play.catch(() => {});
  } catch {
    // HTML audio fallback is best-effort.
  }
}

function unlockHtmlAudio() {
  try {
    const el = ensureHtmlUnlock();
    el.currentTime = 0;
    const play = el.play();
    if (play && typeof play.catch === "function") play.catch(() => {});
  } catch {
    // Ignore unlock failures; Web Audio may still succeed.
  }
}

function ensureContext() {
  try {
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
    }
    return ctx;
  } catch {
    return null;
  }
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

function withAudio(webPlay, htmlFallback) {
  if (muted) return;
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
  if (out.ac.state === "running") {
    run();
    return;
  }
  try {
    const resume = out.ac.resume();
    if (resume && typeof resume.then === "function") {
      resume
        .then(() => {
          if (out.ac.state === "running") run();
          else htmlFallback?.();
        })
        .catch(() => htmlFallback?.());
      return;
    }
  } catch {
    htmlFallback?.();
    return;
  }
  run();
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
  setPlaybackSession();
  unlockHtmlAudio();
  const ac = ensureContext();
  if (!ac) {
    unlocked = true;
    return;
  }
  kickSilentBuffer(ac);
  resumeContext(ac);
  unlocked = true;
}

export function audioDebugState() {
  return {
    muted,
    unlocked,
    contextState: ctx ? ctx.state : "none",
    sessionType: navigator.audioSession?.type || null,
    masterGain: master ? master.gain.value : null,
  };
}

export function initAudio() {
  muted = readMuted();
  setPlaybackSession();
  const unlock = () => unlockAudio();
  const opts = { capture: true, passive: true };
  window.addEventListener("pointerdown", unlock, opts);
  window.addEventListener("touchstart", unlock, opts);
  window.addEventListener("touchend", unlock, opts);
  window.addEventListener("mousedown", unlock, opts);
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
  withAudio((ac, dest) => {
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = envGain(ac, dest, now, peak, attack, dur);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
    osc.connect(gain);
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
      click.start(now);
      click.stop(now + 0.04);

      const body = ac.createOscillator();
      body.type = "triangle";
      body.frequency.setValueAtTime(420, now);
      body.frequency.exponentialRampToValueAtTime(180, now + 0.04);
      const bodyGain = envGain(ac, dest, now, 0.18, 0.001, 0.045);
      body.connect(bodyGain);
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

export function reelTick(intensity = 1) {
  tone({ freq: 920 + intensity * 80, type: "square", dur: 0.028, peak: 0.08 + intensity * 0.03 });
  noiseBurst({ dur: 0.02, peak: 0.09, hp: 1800 });
}

export function reelLock() {
  tone({ freq: 90, type: "sine", dur: 0.22, peak: 0.28, slide: -30 });
  tone({ freq: 220, type: "triangle", dur: 0.12, peak: 0.16 });
  noiseBurst({ dur: 0.1, peak: 0.2, hp: 200 });
}

export function rocketThruster(points = 10) {
  if (muted) return;
  const t = Math.max(0, Math.min(1, (Number(points) - 10) / 70));
  withAudio(
    (ac, dest) => {
      const now = ac.currentTime;
      const dur = 0.28 + t * 0.95;
      const peak = 0.2 + t * 0.28;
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
      const rumbleGain = envGain(ac, dest, now, 0.12 + t * 0.18, 0.04, dur);
      rumble.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumble.start(now);
      rumble.stop(now + dur + 0.04);

      if (t > 0.28) {
        const body = ac.createOscillator();
        body.type = "triangle";
        body.frequency.setValueAtTime(110 + t * 30, now);
        body.frequency.exponentialRampToValueAtTime(70, now + dur);
        const bodyGain = envGain(ac, dest, now, 0.08 + t * 0.1, 0.05, dur * 0.9);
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
        const roarGain = envGain(ac, dest, now, 0.16, 0.08, dur);
        roar.connect(roarFilter);
        roarFilter.connect(roarGain);
        roar.start(now);
        roar.stop(now + dur + 0.04);
      }

      tone({ freq: 620 + t * 180, type: "triangle", dur: 0.08 + t * 0.05, peak: 0.08 + t * 0.04 });
    },
    () => playHtml(thrusterWav(points), 0.7 + t * 0.3),
  );
}

export function payoutChime(big = false) {
  rocketThruster(big ? 70 : 30);
}

export function missThud() {
  tone({ freq: 110, type: "sine", dur: 0.2, peak: 0.24, slide: -50 });
  noiseBurst({ dur: 0.08, peak: 0.16, hp: 150 });
}

export function timerTick() {
  tone({ freq: 740, type: "square", dur: 0.04, peak: 0.12 });
}

export function uiTap() {
  hardwareClick();
}
