export const SIGNALS = {
  easy: { name: "CLEAR ORBIT", short: "EASY", color: "#52e396" },
  medium: { name: "ASTEROID BELT", short: "MEDIUM", color: "#ffd94a" },
  hard: { name: "BLACK HOLE", short: "HARD", color: "#ff6b9d" },
};

const SPLIT_LABELS = {
  easy: "EASY",
  medium: "MED",
  hard: "HARD",
};

export function signalDot(kind, size = 8) {
  const color = SIGNALS[kind]?.color || "#c9c2ff";
  return `<span class="signal-dot" style="width:${size}px;height:${size}px;background:${color};box-shadow:1px 1px 0 #0c0724"></span>`;
}

function remainingCount(value) {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

function remainingSplitMarkup(remaining) {
  const left = remaining || {};
  return ["easy", "medium", "hard"]
    .map((kind) => {
      const count = remainingCount(left[kind]);
      const zero = count === 0 ? " is-zero" : "";
      return `<span class="radar-split-item ${kind}${zero}">${signalDot(kind, 6)}<b>${SPLIT_LABELS[kind]}</b><em>${count}</em></span>`;
    })
    .join("");
}

export function radarMarkup(kind, remaining = null) {
  if (!kind) {
    const left = remaining || {};
    const easy = remainingCount(left.easy);
    const medium = remainingCount(left.medium);
    const hard = remainingCount(left.hard);
    return `<div class="radar-face idle" aria-label="Difficulty unknown. ${easy} Easy, ${medium} Medium, ${hard} Hard remaining"><strong>???</strong><span class="radar-split" aria-hidden="true">${remainingSplitMarkup({ easy, medium, hard })}</span></div>`;
  }
  const signal = SIGNALS[kind];
  return `<div class="radar-face ${kind}"><span class="radar-badge">${signal.short}</span></div>`;
}
