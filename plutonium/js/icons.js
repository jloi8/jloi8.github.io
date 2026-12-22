export const SIGNALS = {
  easy: { name: "CLEAR ORBIT", short: "EASY", color: "#52e396" },
  medium: { name: "ASTEROID BELT", short: "MEDIUM", color: "#ffd94a" },
  hard: { name: "BLACK HOLE", short: "HARD", color: "#ff6b9d" },
};

export function signalDot(kind, size = 8) {
  const color = SIGNALS[kind]?.color || "#c9c2ff";
  return `<span class="signal-dot" style="width:${size}px;height:${size}px;background:${color};box-shadow:1px 1px 0 #0c0724"></span>`;
}

export function radarMarkup(kind) {
  if (!kind) {
    return `<div class="radar-face idle" aria-label="Difficulty unknown"><strong>???</strong></div>`;
  }
  const signal = SIGNALS[kind];
  return `<div class="radar-face ${kind}"><span class="radar-badge">${signal.short}</span></div>`;
}
