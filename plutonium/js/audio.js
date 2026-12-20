let ctx = null;
let muted = false;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function setMuted(value) {
  muted = Boolean(value);
}

export function isMuted() {
  return muted;
}

export function unlockAudio() {
  audio();
}

function envGain(ac, start, peak, attack, release) {
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + release);
  return gain;
}

function tone({ freq, type = "sine", dur = 0.12, peak = 0.08, attack = 0.005, slide = 0 }) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = envGain(ac, now, peak, attack, dur);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + dur + 0.03);
}

function noiseBurst({ dur = 0.08, peak = 0.12, hp = 800 }) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = hp;
  const gain = envGain(ac, now, peak, 0.002, dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ac.destination);
  src.start(now);
}

export function chipSlam() {
  tone({ freq: 180, type: "triangle", dur: 0.09, peak: 0.12, slide: -80 });
  noiseBurst({ dur: 0.05, peak: 0.08, hp: 400 });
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

export function payoutChime(big = false) {
  const notes = big ? [523, 659, 784, 1046, 1318] : [523, 659, 784];
  notes.forEach((freq, i) => {
    setTimeout(() => tone({ freq, type: "triangle", dur: big ? 0.22 : 0.16, peak: 0.09 }), i * 70);
  });
}

export function missThud() {
  tone({ freq: 110, type: "sine", dur: 0.2, peak: 0.14, slide: -50 });
  noiseBurst({ dur: 0.08, peak: 0.08, hp: 150 });
}

export function timerTick() {
  tone({ freq: 740, type: "square", dur: 0.04, peak: 0.05 });
}

export function uiTap() {
  tone({ freq: 480, type: "triangle", dur: 0.05, peak: 0.04 });
}
