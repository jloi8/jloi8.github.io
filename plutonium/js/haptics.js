let switchEl = null;

export function initHaptics() {
  switchEl = document.getElementById("ios-haptic");
}

function iosTick() {
  if (!switchEl) return;
  try {
    switchEl.checked = !switchEl.checked;
    switchEl.dispatchEvent(new Event("change", { bubbles: true }));
  } catch {
    // iOS switch haptic is best-effort.
  }
}

export function haptic(pattern) {
  if (navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported vibrate.
    }
  }
  iosTick();
}

export function hapticTick() {
  haptic(8);
}

export function hapticLock() {
  haptic([18, 30, 40]);
}

export function hapticWin() {
  haptic([12, 24, 18]);
}

export function hapticMiss() {
  haptic([30, 40, 30]);
}

export function hapticChip() {
  haptic(14);
}

export function hapticLiftoff() {
  haptic([18, 24, 28, 24, 46]);
}
