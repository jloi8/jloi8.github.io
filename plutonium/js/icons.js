export const SIGNALS = {
  easy: { name: "CLEAR ORBIT", short: "EASY", color: "#34D399" },
  medium: { name: "ASTEROID BELT", short: "MED", color: "#FBBF24" },
  hard: { name: "BLACK HOLE", short: "HARD", color: "#FB7185" },
};

export function signalDot(kind, size = 8) {
  const color = SIGNALS[kind]?.color || "#94A3B8";
  return `<span class="signal-dot" style="width:${size}px;height:${size}px;background:${color};box-shadow:0 0 10px ${color}"></span>`;
}

export function radarMarkup(kind) {
  if (!kind) {
    return `<div class="radar-face idle"><span>RADAR</span><strong>READY</strong></div>`;
  }
  const signal = SIGNALS[kind];
  return `<div class="radar-face ${kind}">${signalDot(kind, 10)}<strong>${signal.name} · ${signal.short}</strong></div>`;
}
