import { CHECKPOINTS } from "./game.js";
import { worldForDate } from "./terrain.js";
import {
  SKIER_BACK_LEFT_ROWS,
  SKIER_BACK_RIGHT_ROWS,
  SKIER_BACK_ROWS,
  SKIER_BACK_WOBBLE_ROWS,
  SKIER_PALETTE,
  drawPixelSprite,
} from "./sprites.js";

export const SLOPE_W = 160;
export const SLOPE_H = 240;

function px(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoother(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function hash2(seed, n) {
  let h = (seed ^ Math.imul(n + 1, 374761393)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawPine(ctx, x, y, scale, time) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x + 2 * s, y, 2 * s, s, "#f7fcff");
  px(ctx, x + s, y + s, 4 * s, 2 * s, time.pine);
  px(ctx, x, y + 3 * s, 6 * s, 2 * s, time.pine);
  px(ctx, x, y + 3 * s, s, 2 * s, time.pineDark);
  px(ctx, x + 2 * s, y + 5 * s, 2 * s, 2 * s, "#6b3f24");
}

function drawLodge(ctx, x, y, scale) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y + 4 * s, 10 * s, 6 * s, "#6b3f24");
  px(ctx, x - s, y + 2 * s, 12 * s, 3 * s, "#e85d4c");
  px(ctx, x + 4 * s, y + 6 * s, 2 * s, 4 * s, "#ffd27a");
  px(ctx, x + 2 * s, y + 6 * s, 2 * s, 2 * s, "#7ee7f2");
}

function drawLift(ctx, x, y, scale) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y, s, 10 * s, "#8aa0b8");
  px(ctx, x - 4 * s, y + 2 * s, 10 * s, s, "#8aa0b8");
  px(ctx, x - 2 * s, y + 3 * s, 3 * s, 2 * s, "#e85d4c");
}

function drawFlag(ctx, x, y, scale, wave) {
  const s = Math.max(1, Math.round(scale));
  px(ctx, x, y, s, 12 * s, "#102033");
  const flap = wave ? s : 0;
  px(ctx, x + s, y, 7 * s + flap, 2 * s, "#e85d4c");
  px(ctx, x + s, y + 2 * s, 6 * s, 2 * s, "#ffb347");
  px(ctx, x + s, y + 4 * s, 5 * s, s, "#f7fcff");
}

function skierRows(pose) {
  if (pose === "left") return SKIER_BACK_LEFT_ROWS;
  if (pose === "right") return SKIER_BACK_RIGHT_ROWS;
  if (pose === "wobble") return SKIER_BACK_WOBBLE_ROWS;
  return SKIER_BACK_ROWS;
}

export function createSlopeScene() {
  const state = {
    canvas: null,
    ctx: null,
    world: worldForDate("2026-12-25"),
    mode: "idle",
    elevation: 0,
    from: 0,
    to: 0,
    points: 0,
    t: 0,
    distance: 0,
    lean: 0,
    skierX: 0,
    wobble: 0,
    spray: [],
    reduced: false,
    frozen: false,
    raf: 0,
    running: false,
    last: 0,
    onFrame: null,
  };

  function resizeCanvas(canvas) {
    const dpr = Math.max(1, Math.round(globalThis.devicePixelRatio || 1));
    const cssW = Math.max(1, canvas.clientWidth || SLOPE_W);
    const cssH = Math.max(1, canvas.clientHeight || SLOPE_H);
    const scale = Math.max(1, Math.floor(Math.min(cssW / SLOPE_W, cssH / SLOPE_H) * dpr) || 1);
    canvas.width = SLOPE_W * scale;
    canvas.height = SLOPE_H * scale;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    state.ctx = ctx;
    canvas.style.imageRendering = "pixelated";
  }

  function attach(canvas) {
    state.canvas = canvas;
    if (canvas) resizeCanvas(canvas);
  }

  function setWorld(date) {
    state.world = worldForDate(date);
    return state.world;
  }

  function paintSky(ctx, time, dist) {
    const g = ctx.createLinearGradient(0, 0, 0, 110);
    g.addColorStop(0, time.skyTop);
    g.addColorStop(0.55, time.skyMid);
    g.addColorStop(1, time.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SLOPE_W, 118);

    if (time.stars) {
      for (let i = 0; i < 28; i += 1) {
        const x = Math.round(hash2(state.world.seed, i) * SLOPE_W);
        const y = Math.round(hash2(state.world.seed, i + 40) * 70);
        px(ctx, x, y, 1, 1, i % 4 ? "#f7fcff" : "#7ee7f2");
      }
    }
    if (time.aurora) {
      for (let i = 0; i < 18; i += 1) {
        const x = 8 + i * 8;
        const y = 18 + Math.round(Math.sin(i * 0.6 + dist * 0.01) * 4);
        px(ctx, x, y, 7, 3, i % 2 ? "#3dd6c6" : "#7ee7f2");
        px(ctx, x + 2, y + 3, 5, 2, "#9b7bff");
      }
    }

    const sunX = time.moon ? 124 : 28;
    const sunY = Math.round(18 + time.sunY * 50);
    px(ctx, sunX, sunY, 10, 10, time.sun);
    px(ctx, sunX + 2, sunY - 2, 6, 2, time.sun);
    px(ctx, sunX + 2, sunY + 10, 6, 2, time.sun);
    px(ctx, sunX - 2, sunY + 2, 2, 6, time.sun);
    px(ctx, sunX + 10, sunY + 2, 2, 6, time.sun);
    if (time.moon) px(ctx, sunX + 3, sunY + 2, 4, 4, time.skyTop);
  }

  function paintPeaks(ctx, time, dist, layer, color, base, amp) {
    const shift = (dist * layer) % 80;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 118);
    for (let x = 0; x <= SLOPE_W; x += 8) {
      const n = Math.sin((x + shift) * 0.07) * amp + Math.sin((x + shift) * 0.19) * (amp * 0.4);
      ctx.lineTo(x, base - n);
    }
    ctx.lineTo(SLOPE_W, 118);
    ctx.closePath();
    ctx.fill();
    for (let x = 4; x < SLOPE_W; x += 18) {
      const n = Math.sin((x + shift) * 0.07) * amp;
      px(ctx, x, base - n - 2, 6, 3, time.snow);
    }
  }

  function paintSlope(ctx, time, dist, terrain) {
    const horizon = 108;
    for (let y = horizon; y < SLOPE_H; y += 1) {
      const z = (y - horizon) / (SLOPE_H - horizon);
      const persp = z * z;
      const half = 10 + persp * 78;
      const cx = SLOPE_W / 2 + Math.sin(dist * 0.035 + z * 2.2) * (6 + persp * 10);
      const band = Math.floor((y + dist * (0.4 + persp)) / 4) % 2;
      px(ctx, 0, y, SLOPE_W, 1, band ? time.snowShade : time.snow);
      px(ctx, cx - half, y, half * 2, 1, band ? time.snow : "#ffffff");
      if (terrain.ice && y % 7 === 0) px(ctx, cx - half + 4, y, 3, 1, "#b9e4f2");
      px(ctx, cx - half, y, 2, 1, "#8aa0b8");
      px(ctx, cx + half - 2, y, 2, 1, "#8aa0b8");
    }

    const pineCount = Math.round(10 * terrain.pines);
    for (let i = 0; i < pineCount; i += 1) {
      const side = i % 2 ? 1 : -1;
      const lane = 0.18 + hash2(state.world.seed, i + 9) * 0.7;
      const z = ((lane + dist * 0.012) % 1);
      const y = 112 + z * z * 120;
      const scale = 1 + z * 3.2;
      const x = SLOPE_W / 2 + side * (18 + z * 62) - 3 * scale;
      drawPine(ctx, x, y - 8 * scale, scale, time);
    }

    if (terrain.lodge && dist < 80) drawLodge(ctx, 18, 150, 2);
    if (terrain.lift) drawLift(ctx, 128, 126, 2);

    CHECKPOINTS.forEach((mark) => {
      const ahead = mark.score - state.elevation;
      if (ahead < -20 || ahead > 140) return;
      const z = clamp(1 - ahead / 140, 0.08, 1);
      const y = 112 + z * z * 70;
      const x = SLOPE_W / 2 + 28 * z;
      drawFlag(ctx, x, y, 1 + z * 1.6, Math.floor(dist / 6) % 2 === 0);
    });
  }

  function paintSpray(ctx) {
    state.spray.forEach((p) => {
      px(ctx, p.x, p.y, p.s, p.s, "#f7fcff");
    });
  }

  function spawnSpray(count, dir) {
    if (state.reduced) return;
    for (let i = 0; i < count; i += 1) {
      state.spray.push({
        x: SLOPE_W / 2 + state.skierX + dir * (6 + i),
        y: 198 + (i % 3),
        vx: dir * (0.6 + (i % 3) * 0.3),
        vy: -0.4 - (i % 4) * 0.2,
        life: 10 + (i % 6),
        s: i % 2 ? 2 : 1,
      });
    }
    if (state.spray.length > 48) state.spray.splice(0, state.spray.length - 48);
  }

  function stepSpray() {
    state.spray = state.spray
      .map((p) => ({ ...p, x: p.x + p.vx, y: p.y + p.vy, life: p.life - 1, vy: p.vy + 0.08 }))
      .filter((p) => p.life > 0);
  }

  function paintSkier(ctx) {
    let pose = "idle";
    if (state.mode === "wobble") pose = "wobble";
    else if (state.lean < -0.28) pose = "left";
    else if (state.lean > 0.28) pose = "right";
    const scale = 4;
    const x = Math.round(SLOPE_W / 2 - 8 * scale + state.skierX);
    const y = Math.round(158 + state.wobble);
    drawPixelSprite(ctx, skierRows(pose), SKIER_PALETTE, x, y, scale);
    px(ctx, x + 4, y + 42, 10, 2, "#d5eef8");
    px(ctx, x + 28, y + 42, 10, 2, "#d5eef8");
  }

  function paintMap(ctx) {
    const time = state.world.time;
    paintSky(ctx, time, 0);
    paintPeaks(ctx, time, 0, 0.2, time.far, 78, 16);
    paintPeaks(ctx, time, 0, 0.4, time.mid, 96, 12);
    px(ctx, 0, 108, SLOPE_W, 132, time.snowShade);
    ctx.fillStyle = time.snow;
    ctx.beginPath();
    ctx.moveTo(8, 228);
    ctx.lineTo(46, 176);
    ctx.lineTo(74, 138);
    ctx.lineTo(102, 100);
    ctx.lineTo(138, 52);
    ctx.lineTo(156, 228);
    ctx.closePath();
    ctx.fill();
    px(ctx, 0, 220, SLOPE_W, 20, time.snow);
    ctx.strokeStyle = "#8aa0b8";
    ctx.beginPath();
    ctx.moveTo(40, 210);
    ctx.lineTo(70, 160);
    ctx.lineTo(92, 124);
    ctx.lineTo(112, 88);
    ctx.lineTo(128, 62);
    ctx.stroke();

    const marks = [{ score: 0, name: "TOP" }, ...CHECKPOINTS];
    marks.forEach((mark, i) => {
      const t = mark.score / 500;
      const x = 40 + t * 88;
      const y = 210 - t * 148;
      drawFlag(ctx, x, y - 10, 1, false);
      px(ctx, x - 1, y, 3, 3, mark.score <= state.elevation ? "#ffb347" : "#8aa0b8");
    });

    const t = clamp(state.elevation / 500, 0, 1);
    const sx = 40 + t * 88;
    const sy = 210 - t * 148;
    px(ctx, sx - 3, sy - 8, 6, 6, "#e85d4c");
    px(ctx, sx - 4, sy - 2, 8, 5, "#2f6fbf");
    px(ctx, sx - 5, sy + 3, 10, 2, "#f7fcff");
  }

  function draw() {
    const ctx = state.ctx;
    const canvas = state.canvas;
    if (!ctx || !canvas) return;
    ctx.imageSmoothingEnabled = false;
    if (state.mode === "map") {
      paintMap(ctx);
      return;
    }
    const time = state.world.time;
    const dist = state.distance;
    paintSky(ctx, time, dist);
    paintPeaks(ctx, time, dist, 0.18, time.far, 74, 18);
    paintPeaks(ctx, time, dist, 0.42, time.mid, 98, 12);
    paintSlope(ctx, time, dist, state.world.terrain);
    paintSpray(ctx);
    paintSkier(ctx);
  }

  function tick(now) {
    state.raf = 0;
    if (!state.running) return;
    if (globalThis.document?.hidden || globalThis.document?.visibilityState === "hidden") {
      state.running = false;
      return;
    }
    const dt = state.last ? Math.min(32, now - state.last) : 16;
    state.last = now;
    if (!state.frozen) {
      if (state.mode === "idle") {
        if (!state.reduced) state.distance += dt * 0.012;
        state.lean = Math.sin(state.distance * 0.08) * 0.15;
        state.skierX = Math.sin(state.distance * 0.08) * 3;
      }
      stepSpray();
    }
    draw();
    state.onFrame?.(state);
    if (state.running) state.raf = requestAnimationFrame(tick);
  }

  function start() {
    if (state.raf || globalThis.document?.hidden || globalThis.document?.visibilityState === "hidden") return;
    state.running = true;
    state.last = 0;
    state.raf = requestAnimationFrame(tick);
  }

  function stop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  function pause() {
    stop();
  }

  function resume() {
    start();
  }

  function setIdle(elevation) {
    state.mode = "idle";
    state.elevation = elevation;
    state.wobble = 0;
    state.frozen = false;
    draw();
    start();
  }

  function setMap(elevation) {
    state.mode = "map";
    state.elevation = elevation;
    state.frozen = true;
    stop();
    draw();
  }

  function snapshot() {
    return {
      mode: state.mode,
      lean: state.lean,
      skierX: state.skierX,
      elevation: state.elevation,
      t: state.t,
      pose: state.mode === "wobble" ? "wobble" : state.lean < -0.28 ? "left" : state.lean > 0.28 ? "right" : "idle",
    };
  }

  function playCarve({ from, to, points, reduced = false, duration = 2400, freezeAt = null }) {
    state.reduced = reduced;
    state.mode = "carve";
    state.from = from;
    state.to = to;
    state.points = points;
    state.elevation = from;
    state.spray = [];
    state.frozen = false;
    const travel = 80 + (Math.max(0, points) / 100) * 160;
    const ms = reduced ? 280 : duration;
    start();
    return new Promise((resolve) => {
      const started = performance.now();
      const step = (now) => {
        if (globalThis.document?.hidden) {
          requestAnimationFrame(step);
          return;
        }
        const raw = clamp((now - started) / ms, 0, 1);
        const t = freezeAt == null ? raw : freezeAt;
        const eased = smoother(t);
        const speed = 0.35 + Math.sin(Math.min(1, t / 0.25) * Math.PI * 0.5) * 0.65;
        state.t = t;
        state.distance = state.distance + 0; // keep continuity via eased travel below
        const base = from * 1.6;
        state.distance = base + eased * travel * (reduced ? 0.35 : 1);
        const carve = Math.sin(eased * Math.PI * 3.2);
        state.lean = reduced ? carve * 0.35 : carve * 1.15;
        state.skierX = (reduced ? 6 : 22) * carve;
        state.elevation = from + (to - from) * eased;
        if (!reduced && t > 0.08 && t < 0.92 && Math.floor(now / 50) !== Math.floor((now - 16) / 50)) {
          spawnSpray(3, carve >= 0 ? -1 : 1);
        }
        if (freezeAt != null) {
          state.frozen = true;
          draw();
          resolve(snapshot());
          return;
        }
        if (raw < 1) requestAnimationFrame(step);
        else {
          state.elevation = to;
          state.mode = "idle";
          resolve(snapshot());
        }
      };
      requestAnimationFrame(step);
    });
  }

  function playWobble({ reduced = false, duration = 1000, freezeAt = null } = {}) {
    state.reduced = reduced;
    state.mode = "wobble";
    state.frozen = false;
    const ms = reduced ? 240 : duration;
    start();
    return new Promise((resolve) => {
      const started = performance.now();
      const step = (now) => {
        if (globalThis.document?.hidden) {
          requestAnimationFrame(step);
          return;
        }
        const raw = clamp((now - started) / ms, 0, 1);
        const t = freezeAt == null ? raw : freezeAt;
        const damp = 1 - t;
        state.t = t;
        state.skierX = Math.sin(t * Math.PI * 8) * 10 * damp;
        state.wobble = Math.abs(Math.sin(t * Math.PI * 6)) * 4 * damp;
        state.lean = Math.sin(t * Math.PI * 8) * damp;
        if (!reduced && t < 0.7) spawnSpray(2, state.lean >= 0 ? 1 : -1);
        if (freezeAt != null) {
          state.frozen = true;
          draw();
          resolve(snapshot());
          return;
        }
        if (raw < 1) requestAnimationFrame(step);
        else {
          state.mode = "idle";
          state.wobble = 0;
          state.skierX = 0;
          resolve(snapshot());
        }
      };
      requestAnimationFrame(step);
    });
  }

  return {
    attach,
    setWorld,
    setIdle,
    setMap,
    playCarve,
    playWobble,
    start,
    stop,
    pause,
    resume,
    draw,
    snapshot,
    resize: () => {
      if (!state.canvas) return;
      resizeCanvas(state.canvas);
      draw();
    },
    getWorld: () => state.world,
  };
}

export function carveDurationMs(points, reduced = false) {
  if (reduced) return 280;
  const extra = (Math.max(25, points) / 100) * 400;
  return Math.round(2200 + extra);
}
